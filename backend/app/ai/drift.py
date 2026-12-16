from __future__ import annotations

import difflib
from datetime import datetime, timezone

from app.ai.compare import load_runbook_document
from app.ai.llm import llm_client
from app.config import get_demo_mode
from app.memory.hindsight_client import hindsight_memory
from app.schemas import DiffRow, DriftLLMOutput, DriftRequest, RunbookDriftResponse


def compute_side_by_side_diff(original_text: str, patched_text: str) -> list[DiffRow]:
    """Build deterministic side-by-side red/green diff rows via difflib."""
    left_lines = original_text.splitlines()
    right_lines = patched_text.splitlines()
    matcher = difflib.SequenceMatcher(None, left_lines, right_lines)
    rows: list[DiffRow] = []

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for offset in range(i2 - i1):
                rows.append(
                    DiffRow(
                        left_line_no=i1 + offset + 1,
                        left_text=left_lines[i1 + offset],
                        left_type="context",
                        right_line_no=j1 + offset + 1,
                        right_text=right_lines[j1 + offset],
                        right_type="context",
                    )
                )
        elif tag == "replace":
            span = max(i2 - i1, j2 - j1)
            for offset in range(span):
                has_left = (i1 + offset) < i2
                has_right = (j1 + offset) < j2
                rows.append(
                    DiffRow(
                        left_line_no=(i1 + offset + 1) if has_left else None,
                        left_text=left_lines[i1 + offset] if has_left else "",
                        left_type="removed" if has_left else "empty",
                        right_line_no=(j1 + offset + 1) if has_right else None,
                        right_text=right_lines[j1 + offset] if has_right else "",
                        right_type="added" if has_right else "empty",
                    )
                )
        elif tag == "delete":
            for offset in range(i2 - i1):
                rows.append(
                    DiffRow(
                        left_line_no=i1 + offset + 1,
                        left_text=left_lines[i1 + offset],
                        left_type="removed",
                        right_line_no=None,
                        right_text="",
                        right_type="empty",
                    )
                )
        elif tag == "insert":
            for offset in range(j2 - j1):
                rows.append(
                    DiffRow(
                        left_line_no=None,
                        left_text="",
                        left_type="empty",
                        right_line_no=j1 + offset + 1,
                        right_text=right_lines[j1 + offset],
                        right_type="added",
                    )
                )
    return rows


async def detect_runbook_drift(
    req: DriftRequest,
    *,
    persist_cache: bool = False,
) -> RunbookDriftResponse:
    """Compare the static company runbook against Hindsight reflect() and produce a patch diff."""
    runbook = load_runbook_document()
    reflect_summary, citations = await hindsight_memory.reflect_runbook_drift(
        service=req.service,
        runbook_markdown=runbook.content,
    )

    system_prompt = (
        "You are RunbookDrift's Runbook Auditing Engine.\n"
        "Compare the static company runbook against live Hindsight reflect() findings.\n"
        "Identify every dangerous, stale, or contradicted instruction and produce a complete, production-ready replacement markdown runbook.\n"
        "Preserve untouched header/structure where sensible, replace dangerous commands with verified safe commands, and mark blocked commands explicitly.\n"
        "Return strictly valid JSON with keys:\n"
        "- drift_score (integer 0-100, where 100 means severely dangerous drift)\n"
        "- drift_severity ('critical' | 'high' | 'moderate' | 'aligned')\n"
        "- summary (string)\n"
        "- stale_sections (array of {section_title, old_guidance, why_dangerous, contradicting_incidents, new_guidance})\n"
        "- patched_markdown (complete updated markdown string)"
    )

    citation_block = "\n".join(
        f"- [{c.bank_id}] {c.incident_id} ({c.date}, {c.outcome}): {c.summary}"
        for c in citations
    )
    user_prompt = (
        f"RUNBOOK ID: {runbook.runbook_id}\n"
        f"SERVICE: {req.service}\n\n"
        f"STATIC RUNBOOK MARKDOWN:\n{runbook.content}\n\n"
        f"HINDSIGHT REFLECT() SYNTHESIS:\n{reflect_summary}\n\n"
        f"CITED INCIDENT FACTS:\n{citation_block}\n\n"
        "Generate the Runbook Drift report and complete patched markdown in strict JSON."
    )

    res = await llm_client.complete_json(
        task_type="runbook_drift",
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        response_model=DriftLLMOutput,
        cache_alias=f"drift:{req.service}:{runbook.runbook_id}",
        temperature=0.1,
        max_tokens=2800,
        persist_cache=persist_cache,
    )
    parsed = DriftLLMOutput.model_validate(res.parsed)
    diff_rows = compute_side_by_side_diff(runbook.content, parsed.patched_markdown)
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    return RunbookDriftResponse(
        runbook_id=runbook.runbook_id,
        service=req.service,
        mode=get_demo_mode(),
        drift_score=parsed.drift_score,
        drift_severity=parsed.drift_severity,
        summary=parsed.summary,
        stale_sections=parsed.stale_sections,
        original_markdown=runbook.content,
        patched_markdown=parsed.patched_markdown,
        diff_rows=diff_rows,
        reflect_summary=reflect_summary,
        citations=citations,
        model_used=res.model_used,
        cache_hit=res.cache_hit,
        generated_at=now_iso,
    )
