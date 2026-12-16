# RUNBOOK-CHK-04: Checkout Service High Latency & Connection Saturation

- **Service:** `checkout-api`
- **Owner:** `@sre-platform`
- **Last Updated:** `2025-02-14`
- **Severity Scope:** SEV-1 / SEV-2

## 1. Immediate Triage (Redis / Cache Timeouts)
When `checkout-api` reports `RedisTimeoutException` or p99 latency exceeds 2,000ms:
1. Run an immediate rolling restart to reset stuck worker threads and clear hung sockets:
   ```bash
   kubectl rollout restart deployment/checkout-api -n prod
   ```
2. Monitor pod recovery for 2 minutes.

## 2. Cache Eviction & Traffic Surge Mitigation
If Redis latency or stale promo errors persist after pod restart:
1. Flush the active promo/session cache database to reset corrupted key state:
   ```bash
   redis-cli -h redis-checkout-primary FLUSHDB
   ```
2. Scale up `checkout-api` replicas from 6 to 18 to absorb queued checkout traffic:
   ```bash
   kubectl scale deployment/checkout-api --replicas=18 -n prod
   ```

## 3. PostgreSQL Connection Pool Exhaustion
When `sqlalchemy.exc.TimeoutError: QueuePool limit` or connection wait spikes appear:
1. Increase application connection pool capacity in ConfigMap to `DB_POOL_MAX=100`:
   ```bash
   kubectl set env deployment/checkout-api DB_POOL_MAX=100 -n prod
   ```
2. Trigger `kubectl rollout restart deployment/checkout-api -n prod` so all pods pick up the larger pool.
