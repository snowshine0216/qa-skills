# Confluence Design: NUF-0001
## Internal API Rate-Limiting Middleware

**Feature**: NUF-0001
**Design Status**: Approved

---

## Architecture

Rate-limiting is implemented as an Express middleware injected at the router layer before route handlers. Each API family is identified by a path prefix.

### Token Bucket Algorithm

- Bucket capacity and refill rate are configurable per API family
- Quota config is stored in Redis using a hash key per family
- TTL-based invalidation enables hot reload without restart

### Request Flow

1. Middleware reads the bucket config from Redis (cached in-process for 5 s)
2. Applies token-bucket check; if tokens available, decrements and passes through
3. On quota exceeded: responds `HTTP 429` with `Retry-After: <seconds>` header
4. Quota metrics (hits, throttles, family, timestamp) emitted to the ops telemetry pipeline

### Configuration Schema

```json
{
  "families": {
    "/api/internal/analytics": { "requestsPerMin": 300, "burst": 50 },
    "/api/internal/search":    { "requestsPerMin": 600, "burst": 100 }
  }
}
```

## Non-Goals

- No UI surface; ops dashboard reads the telemetry stream separately
- No changes to any public REST contract
- No new external dependencies (Redis already in infra)
