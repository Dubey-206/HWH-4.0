/**
 * Independent Sample Payment API for RunbookDrift Live Debug Intelligence Demo.
 *
 * Zero external npm dependencies (uses Node.js built-in http/fs/path/crypto).
 * Writes structured JSON + stack trace error events to `./logs/app.log`.
 *
 * Usage:
 *   node server.js
 *
 * Fault Injection Modes:
 *   POST /admin/fault  {"fault": "pool_exhausted" | "null_metadata" | "redis_timeout" | "none"}
 *   POST /pay?fail=pool_exhausted
 */

"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT || 4100);
const HOST = process.env.HOST || "127.0.0.1";
const LOG_DIR = path.join(__dirname, "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");

fs.mkdirSync(LOG_DIR, { recursive: true });
if (!fs.existsSync(LOG_FILE)) {
  fs.writeFileSync(LOG_FILE, "", "utf8");
}

let activeFault = process.env.INITIAL_FAULT || "none";
let requestSeq = 0;

function writeLog(entry) {
  const line = JSON.stringify(entry);
  fs.appendFileSync(LOG_FILE, `${line}\n`, "utf8");
}

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function buildControlledError(faultMode, traceId) {
  if (faultMode === "pool_exhausted") {
    const err = new Error(
      `QueuePoolExhaustedError: Timeout of 30.0s exceeded obtaining PostgreSQL connection from checkout_primary (active=64/64, waiting=128) trace=${traceId}`
    );
    err.name = "QueuePoolExhaustedError";
    return { err, status: 503, latencyMs: 4820 };
  }
  if (faultMode === "redis_timeout") {
    const err = new Error(
      `RedisTimeoutException: Connection pool exhausted on redis-checkout-cluster:6379 while reading cart upsell cache trace=${traceId}`
    );
    err.name = "RedisTimeoutException";
    return { err, status: 504, latencyMs: 5140 };
  }
  const err = new TypeError(
    `Cannot read properties of undefined (reading 'currency') in handlePaymentCharge trace=${traceId}`
  );
  err.name = "TypeError";
  return { err, status: 500, latencyMs: 910 };
}

function handlePaymentCharge(reqUrl, body, traceId) {
  const requestedFault = reqUrl.searchParams.get("fail") || activeFault;
  if (requestedFault && requestedFault !== "none") {
    const { err, status, latencyMs } = buildControlledError(requestedFault, traceId);
    writeLog({
      timestamp: new Date().toISOString(),
      level: "ERROR",
      service: "checkout-api",
      application: "sample-payment-api",
      environment: "dev",
      trace_id: traceId,
      latency_ms: latencyMs,
      exception_type: err.name,
      message: err.message,
      stack_trace: err.stack,
      source_file: "sample_app/server.js",
      line_number: 82,
    });
    return { status, body: { error: err.name, message: err.message, trace_id: traceId } };
  }

  const amount = Number(body.amount || 49.0);
  const currency = String(body.currency || "USD");
  return {
    status: 200,
    body: {
      status: "authorized",
      payment_id: `pay_${crypto.randomBytes(4).toString("hex")}`,
      amount,
      currency,
      trace_id: traceId,
    },
  };
}

const server = http.createServer(async (req, res) => {
  requestSeq += 1;
  const traceId = req.headers["x-trace-id"] || `tr-sample-${requestSeq}-${Date.now()}`;
  const reqUrl = new URL(req.url || "/", `http://${HOST}:${PORT}`);

  if (req.method === "GET" && reqUrl.pathname === "/health") {
    sendJson(res, 200, {
      status: "ok",
      service: "sample-payment-api",
      active_fault: activeFault,
      log_file: LOG_FILE,
    });
    return;
  }

  if (req.method === "POST" && reqUrl.pathname === "/admin/fault") {
    const body = await readJsonBody(req);
    const nextFault = String(body.fault || reqUrl.searchParams.get("fault") || "none");
    if (!["none", "pool_exhausted", "redis_timeout", "null_metadata"].includes(nextFault)) {
      sendJson(res, 400, { error: "Unsupported fault mode" });
      return;
    }
    activeFault = nextFault;
    sendJson(res, 200, { active_fault: activeFault, updated_at: new Date().toISOString() });
    return;
  }

  if ((req.method === "POST" || req.method === "GET") && reqUrl.pathname === "/pay") {
    const body = req.method === "POST" ? await readJsonBody(req) : {};
    const result = handlePaymentCharge(reqUrl, body, String(traceId));
    sendJson(res, result.status, result.body);
    return;
  }

  sendJson(res, 404, { error: "Not found", endpoints: ["/health", "/pay", "/admin/fault"] });
});

server.listen(PORT, HOST, () => {
  console.log(`[sample-payment-api] listening on http://${HOST}:${PORT}`);
  console.log(`[sample-payment-api] error log path: ${LOG_FILE}`);
});
