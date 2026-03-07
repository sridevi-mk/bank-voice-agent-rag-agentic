# Phase 9 — Acceptance Criteria

- [ ] `npm run docker:build` succeeds on a clean machine.
- [ ] `docker compose up` starts service and `GET /` returns valid JSON health payload.
- [ ] Service startup emits a `service_ready` log entry.
- [ ] `GET /ops/ping` returns operator-plane health payload.
- [ ] CI workflow runs lint, typecheck, and build without failures.
- [ ] Runbook path and commands are present and versioned.
