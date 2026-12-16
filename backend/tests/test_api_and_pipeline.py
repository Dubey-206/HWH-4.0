from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.ai.llm import GroqJSONClient
from app.config import REPO_ROOT, set_demo_mode
from app.db import reset_engine_for_tests
from app.main import app
from app.memory.hindsight_client import hindsight_memory
from app.schemas import StatelessLLMOutput


@pytest.fixture()
def client(tmp_path: Path):
    reset_engine_for_tests(tmp_path / "test_ui_meta.db")
    set_demo_mode("cached")
    hindsight_memory.clear_cached_session()
    with TestClient(app) as tc:
        yield tc
    hindsight_memory.clear_cached_session()


def test_hindsight_sdk_isolated_to_single_file() -> None:
    """Enforce that ONLY backend/app/memory/hindsight_client.py imports hindsight_client."""
    offenders: list[str] = []
    for folder in [REPO_ROOT / "backend" / "app", REPO_ROOT / "demo"]:
        for py_file in folder.rglob("*.py"):
            if ".venv" in py_file.parts:
                continue
            rel = py_file.relative_to(REPO_ROOT).as_posix()
            text = py_file.read_text(encoding="utf-8")
            for line in text.splitlines():
                stripped = line.strip()
                if stripped.startswith("#"):
                    continue
                if "import hindsight_client" in stripped or "from hindsight_client" in stripped:
                    if rel != "backend/app/memory/hindsight_client.py":
                        offenders.append(f"{rel}: {stripped}")
    assert offenders == [], f"Unauthorized hindsight_client imports: {offenders}"


def test_demo_alerts_runbook_and_mode_switch(client: TestClient) -> None:
    alerts_resp = client.get("/demo/alerts")
    assert alerts_resp.status_code == 200
    alerts = alerts_resp.json()
    assert len(alerts) == 2
    assert {a["id"] for a in alerts} == {"ALERT-LIVE-001", "ALERT-LIVE-002"}

    rb_resp = client.get("/demo/runbook")
    assert rb_resp.status_code == 200
    assert rb_resp.json()["runbook_id"] == "RUNBOOK-CHK-04"
    assert "kubectl rollout restart" in rb_resp.json()["content"]

    status_resp = client.get("/demo/status")
    assert status_resp.status_code == 200
    status = status_resp.json()
    assert status["mode"] == "cached"
    assert status["cache_ready"] is True
    assert "service:checkout-api" in status["banks"]
    assert "postmortem_playbook" in status["banks"]

    mode_resp = client.post("/demo/mode", json={"mode": "live"})
    assert mode_resp.status_code == 200
    assert mode_resp.json()["mode"] == "live"

    mode_back = client.post("/demo/mode", json={"mode": "cached"})
    assert mode_back.status_code == 200
    assert mode_back.json()["mode"] == "cached"


def test_compare_cached_exact_hits_and_outcome_learning(client: TestClient) -> None:
    alerts = {a["id"]: a for a in client.get("/demo/alerts").json()}

    for alert_id in ["ALERT-LIVE-001", "ALERT-LIVE-002"]:
        alert = alerts[alert_id]
        resp = client.post(
            "/incidents/compare",
            json={
                "service": alert["service"],
                "alert_id": alert["id"],
                "runbook_id": alert["runbook_id"],
                "log_text": alert["log_text"],
            },
        )
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert data["mode"] == "cached"
        assert data["stateless"]["cache_hit"] is True
        assert data["hindsight"]["cache_hit"] is True
        assert len(data["hindsight"]["blocked_actions"]) >= 2
        assert len(data["hindsight"]["verified_fix"]["commands"]) >= 1
        banks_cited = {c["bank_id"] for c in data["memory_citations"]}
        assert "service:checkout-api" in banks_cited
        assert "postmortem_playbook" in banks_cited

    # Verify live outcome retention updates session citations and shows up on subsequent compare
    outcome_resp = client.post(
        "/incidents/outcome",
        json={
            "alert_id": "ALERT-LIVE-001",
            "service": "checkout-api",
            "action_taken": "kubectl set env deployment/checkout-api FF_CART_CACHE_DEGRADE=true",
            "outcome": "worked",
            "resolution_minutes": 3,
            "notes": "p99 latency dropped from 4920ms to 180ms",
        },
    )
    assert outcome_resp.status_code == 200, outcome_resp.text
    out_data = outcome_resp.json()
    assert len(out_data["new_citations"]) == 2
    assert out_data["memory_citations"][0]["just_learned"] is True

    compare_after = client.post(
        "/incidents/compare",
        json={
            "service": "checkout-api",
            "alert_id": "ALERT-LIVE-001",
            "log_text": alerts["ALERT-LIVE-001"]["log_text"],
        },
    )
    assert compare_after.status_code == 200
    after_data = compare_after.json()
    assert any(c["just_learned"] for c in after_data["memory_citations"])


def test_runbook_drift_diff_generation(client: TestClient) -> None:
    resp = client.post("/runbook/drift", json={"service": "checkout-api", "runbook_id": "RUNBOOK-CHK-04"})
    assert resp.status_code == 200, resp.text
    drift = resp.json()
    assert drift["drift_score"] >= 80
    assert drift["drift_severity"] == "critical"
    assert len(drift["stale_sections"]) >= 3
    assert any(row["left_type"] == "removed" for row in drift["diff_rows"])
    assert any(row["right_type"] == "added" for row in drift["diff_rows"])
    assert len(drift["citations"]) >= 2


@pytest.mark.asyncio
async def test_groq_json_repair_and_fallback_model(monkeypatch: pytest.MonkeyPatch) -> None:
    set_demo_mode("live")
    monkeypatch.setattr("app.ai.llm.settings.groq_api_key", "gsk_test_mock_key_123")
    monkeypatch.setattr("app.ai.llm.settings.groq_model", "openai/gpt-oss-120b")
    monkeypatch.setattr("app.ai.llm.settings.groq_fallback_model", "qwen/qwen3-32b")

    calls: list[str] = []

    class FakeCompletions:
        async def create(self, **kwargs):
            model = kwargs["model"]
            calls.append(model)
            if model == "openai/gpt-oss-120b":
                if len([c for c in calls if c == model]) == 1:
                    # 1st attempt: malformed JSON triggers 1 repair retry
                    return SimpleNamespace(
                        choices=[SimpleNamespace(message=SimpleNamespace(content="{bad json"))]
                    )
                # Repair attempt raises upstream error -> triggers fallback model
                raise RuntimeError("Upstream 503 during repair")
            # Fallback model returns wrapped JSON with <think> block
            valid_payload = {
                "diagnosis": "Pool leak on coupon endpoint",
                "recommended_actions": ["Enable PgBouncer"],
                "risk_level": "high",
                "confidence": 0.9,
                "reasoning": "Fallback succeeded cleanly.",
            }
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(
                            content=f"<think>reasoning</think>\n```json\n{json.dumps(valid_payload)}\n```"
                        )
                    )
                ]
            )

    fake_client = SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions()))
    wrapper = GroqJSONClient()
    wrapper._client = fake_client  # type: ignore[assignment]

    res = await wrapper.complete_json(
        task_type="test_repair",
        system_prompt="Return JSON",
        user_prompt="Test",
        response_model=StatelessLLMOutput,
    )
    assert calls == ["openai/gpt-oss-120b", "openai/gpt-oss-120b", "qwen/qwen3-32b"]
    assert res.model_used == "qwen/qwen3-32b"
    assert res.parsed.diagnosis == "Pool leak on coupon endpoint"
    set_demo_mode("cached")


def test_real_postmortems_and_cached_live_feed(client: TestClient) -> None:
    real_path = REPO_ROOT / "demo" / "seed_data" / "real_postmortems.json"
    real_items = json.loads(real_path.read_text(encoding="utf-8"))
    assert len(real_items) >= 6
    for item in real_items:
        assert item["source_url"].startswith("https://")
        assert item["source_org"]

    feed_resp = client.get("/live-feed/incidents")
    assert feed_resp.status_code == 200, feed_resp.text
    feed_data = feed_resp.json()
    assert feed_data["mode"] == "cached"
    assert len(feed_data["incidents"]) >= 1

    first_inc = feed_data["incidents"][0]
    ingest_resp = client.post("/live-feed/ingest", json={"incidents": [first_inc]})
    assert ingest_resp.status_code == 200, ingest_resp.text
    ingested = ingest_resp.json()
    assert ingested["ingested_count"] == 1
    assert len(ingested["new_citations"]) == 2
    assert ingested["new_citations"][0]["source_org"] == first_inc["provider"]
