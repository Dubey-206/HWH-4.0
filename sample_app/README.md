# Sample Payment API (RunbookDrift Demo Target)

Standalone, zero-dependency Node.js HTTP service used to demonstrate RunbookDrift's **Live Debug Intelligence** continuous monitoring lifecycle.

## Run in PowerShell

```powershell
cd W:\Hackathons\HWH-4.0\sample_app
node server.js
```

## Endpoints

- `GET http://127.0.0.1:4100/health` — Returns service health and currently active fault mode.
- `POST http://127.0.0.1:4100/pay` — Processes a simulated payment (or logs a controlled failure when a fault is active).
- `POST http://127.0.0.1:4100/admin/fault` — Sets fault mode (`{"fault": "redis_timeout"}`, `{"fault": "pool_exhausted"}`, `{"fault": "null_metadata"}`, or `{"fault": "none"}` to recover).
