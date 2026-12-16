from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import time
from dataclasses import dataclass
from typing import Any, Optional, Type, TypeVar

from groq import AsyncGroq, BadRequestError, RateLimitError
from pydantic import BaseModel, ValidationError

from app.config import get_demo_mode, get_llm_cache_path, settings

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


class CacheMissError(RuntimeError):
    """Raised when DEMO_MODE=cached has no matching entry for a prompt."""


@dataclass
class LLMCallResult:
    parsed: BaseModel
    model_used: str
    latency_ms: int
    cache_hit: bool
    prompt_hash: str


def compute_prompt_hash(task_type: str, system_prompt: str, user_prompt: str) -> str:
    """Compute a deterministic SHA-256 hash independent of model fallback selection."""
    payload = f"{task_type.strip()}\n---\n{system_prompt.strip()}\n---\n{user_prompt.strip()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _strip_reasoning_and_fences(raw_text: str) -> str:
    text = THINK_BLOCK_RE.sub("", raw_text or "").strip()
    text = FENCE_RE.sub("", text).strip()
    # If text contains prose before/after JSON object, extract outermost JSON object.
    if not text.startswith("{"):
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            text = text[start : end + 1]
    return text


def _load_llm_cache() -> dict[str, Any]:
    path = get_llm_cache_path()
    if not path.exists():
        return {"entries": {}, "aliases": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        data.setdefault("entries", {})
        data.setdefault("aliases", {})
        return data
    except Exception as exc:
        logger.warning("Failed to read llm_cache.json: %s", exc)
        return {"entries": {}, "aliases": {}}


def save_llm_cache_entry(
    *,
    prompt_hash: str,
    task_type: str,
    model_used: str,
    payload: dict[str, Any],
    alias: Optional[str] = None,
) -> None:
    """Persist a live LLM JSON response into demo/llm_cache.json."""
    path = get_llm_cache_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    cache = _load_llm_cache()
    cache["entries"][prompt_hash] = {
        "task_type": task_type,
        "model_used": model_used,
        "payload": payload,
    }
    if alias:
        cache["aliases"][alias] = prompt_hash
    path.write_text(json.dumps(cache, indent=2), encoding="utf-8")


class GroqJSONClient:
    """Async Groq JSON client with 1 repair retry, fallback model, and prompt-hash cache."""

    def __init__(self) -> None:
        self._client: Optional[AsyncGroq] = None

    def _require_client(self) -> AsyncGroq:
        if not settings.groq_configured:
            raise RuntimeError(
                "GROQ_API_KEY is not configured. Set it in .env or switch to DEMO_MODE=cached."
            )
        if self._client is None:
            self._client = AsyncGroq(api_key=settings.groq_api_key.strip(), timeout=60.0)
        return self._client

    async def close(self) -> None:
        if self._client is not None:
            await self._client.close()
            self._client = None

    async def _raw_json_completion(
        self,
        *,
        model: str,
        messages: list[dict[str, str]],
        temperature: float,
        max_tokens: int = 2200,
    ) -> str:
        client = self._require_client()
        kwargs: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "response_format": {"type": "json_object"},
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        # Reasoning models support reasoning_format="parsed" or "hidden" with JSON mode.
        # If a specific model rejects reasoning_format, retry without it cleanly.
        if "gpt-oss" in model or "qwen3" in model:
            kwargs["reasoning_format"] = "parsed"
        if "gpt-oss" in model:
            kwargs["reasoning_effort"] = "low"

        for attempt in range(2):
            try:
                resp = await client.chat.completions.create(**kwargs)
                break
            except BadRequestError as exc:
                msg = str(exc).lower()
                if "reasoning_format" in msg or "reasoning_effort" in msg:
                    kwargs.pop("reasoning_format", None)
                    kwargs.pop("reasoning_effort", None)
                    resp = await client.chat.completions.create(**kwargs)
                    break
                raise
            except RateLimitError as exc:
                if attempt == 1:
                    raise
                match = re.search(r"try again in ([0-9.]+)s", str(exc), re.IGNORECASE)
                delay = min(12.0, float(match.group(1)) + 0.5) if match else 3.5
                logger.warning("Rate limited on %s; waiting %.1fs before retry", model, delay)
                await asyncio.sleep(delay)

        content = resp.choices[0].message.content or ""
        return _strip_reasoning_and_fences(content)

    def _parse_and_validate(self, raw_json: str, response_model: Type[T]) -> T:
        data = json.loads(raw_json)
        return response_model.model_validate(data)

    async def _call_model_with_repair(
        self,
        *,
        model: str,
        system_prompt: str,
        user_prompt: str,
        response_model: Type[T],
        temperature: float,
        max_tokens: int = 2200,
    ) -> T:
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
        raw = await self._raw_json_completion(
            model=model,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        try:
            return self._parse_and_validate(raw, response_model)
        except (json.JSONDecodeError, ValidationError) as err:
            logger.warning("Malformed JSON/schema from %s (%s); attempting 1 repair retry", model, err)
            schema_json = json.dumps(response_model.model_json_schema(), indent=2)
            repair_messages = [
                {
                    "role": "system",
                    "content": "You fix malformed JSON outputs into valid JSON matching the target schema. Output ONLY valid JSON.",
                },
                {
                    "role": "user",
                    "content": (
                        f"Your previous JSON failed validation with error:\n{err}\n\n"
                        f"Target JSON Schema:\n{schema_json}\n\n"
                        f"Malformed output:\n{raw}\n\n"
                        "Return ONLY a valid JSON object matching the schema."
                    ),
                },
            ]
            repaired_raw = await self._raw_json_completion(
                model=model,
                messages=repair_messages,
                temperature=0.0,
                max_tokens=max_tokens,
            )
            return self._parse_and_validate(repaired_raw, response_model)

    async def complete_json(
        self,
        *,
        task_type: str,
        system_prompt: str,
        user_prompt: str,
        response_model: Type[T],
        cache_alias: Optional[str] = None,
        temperature: float = 0.2,
        max_tokens: int = 2200,
        persist_cache: bool = False,
    ) -> LLMCallResult:
        """Execute structured JSON LLM completion, honoring DEMO_MODE=cached and fallback model."""
        t0 = time.perf_counter()
        prompt_hash = compute_prompt_hash(task_type, system_prompt, user_prompt)

        if get_demo_mode() == "cached":
            cache = _load_llm_cache()
            entries = cache.get("entries", {})
            entry = entries.get(prompt_hash)
            if entry is None and cache_alias:
                alias_hash = cache.get("aliases", {}).get(cache_alias)
                if alias_hash:
                    entry = entries.get(alias_hash)
            if entry is None:
                raise CacheMissError(
                    f"No cached LLM response found for task '{task_type}' (alias={cache_alias}). "
                    "Switch DEMO_MODE to 'live' or run `make freeze-demo`."
                )
            validated = response_model.model_validate(entry["payload"])
            elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
            return LLMCallResult(
                parsed=validated,
                model_used=f"{entry.get('model_used', settings.groq_model)} (cached)",
                latency_ms=elapsed_ms,
                cache_hit=True,
                prompt_hash=prompt_hash,
            )

        candidates: list[str] = []
        for m in [settings.groq_model, settings.groq_fallback_model, "qwen/qwen3.8-27b", "openai/gpt-oss-20b"]:
            if m and m not in candidates:
                candidates.append(m)

        used_model = candidates[0]
        parsed: Optional[T] = None
        last_exc: Optional[Exception] = None
        for idx, candidate in enumerate(candidates):
            try:
                used_model = candidate
                parsed = await self._call_model_with_repair(
                    model=candidate,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    response_model=response_model,
                    temperature=temperature,
                    max_tokens=max_tokens,
                )
                break
            except Exception as exc:
                last_exc = exc
                if idx + 1 < len(candidates):
                    logger.warning(
                        "Model %s failed (%s); falling back to %s",
                        candidate,
                        exc,
                        candidates[idx + 1],
                    )
                else:
                    raise last_exc
        assert parsed is not None

        elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
        if persist_cache:
            save_llm_cache_entry(
                prompt_hash=prompt_hash,
                task_type=task_type,
                model_used=used_model,
                payload=parsed.model_dump(),
                alias=cache_alias,
            )

        return LLMCallResult(
            parsed=parsed,
            model_used=used_model,
            latency_ms=elapsed_ms,
            cache_hit=False,
            prompt_hash=prompt_hash,
        )


llm_client = GroqJSONClient()
