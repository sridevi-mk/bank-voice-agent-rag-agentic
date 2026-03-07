# Phase 7 — Acceptance Criteria

## Must-have checks

- Server starts with phase-7 routes registered.
- `GET /ops/ping` returns 200 when operator auth rules are met.
- `GET /ops/sessions` returns a JSON payload with current sessions and `hasPendingWrite` flags.
- `GET /ops/high-risk-actions` returns only sessions with `requiresChallenge=true` pending writes.
- `OPERATOR_API_KEY` can be configured to protect these endpoints during shared testing.

## Non-goals (Phase 7)

- No persistence layer for operator events (in-memory only).
- No role-based identity federation.
- No UI panel; JSON endpoint only.
