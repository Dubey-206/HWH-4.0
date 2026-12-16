from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.ai.llm import CacheMissError, llm_client
from app.db import init_db
from app.debug.queue import debug_investigation_queue
from app.memory.hindsight_client import hindsight_memory
from app.routes import debug, incidents, runbook

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("runbookdrift")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    await debug_investigation_queue.start()
    yield
    await debug_investigation_queue.stop()
    await hindsight_memory.close()
    await llm_client.close()


app = FastAPI(
    title="RunbookDrift API",
    version="0.1.0",
    description="Hindsight-Powered SRE Incident Response & Runbook Drift Agent",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(CacheMissError)
async def cache_miss_handler(_request: Request, exc: CacheMissError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"detail": str(exc), "error_type": "CacheMissError"},
    )


@app.exception_handler(RuntimeError)
async def runtime_error_handler(_request: Request, exc: RuntimeError) -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={"detail": str(exc), "error_type": "ConfigurationOrUpstreamError"},
    )


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error during request")
    return JSONResponse(
        status_code=500,
        content={
            "detail": f"Internal server error: {exc}",
            "error_type": type(exc).__name__,
        },
    )


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(incidents.router)
app.include_router(runbook.router)
app.include_router(debug.router)
