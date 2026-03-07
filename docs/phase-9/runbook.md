# Phase 9 Runbook

## Quick start (local)
1. Install dependencies: `npm ci`
2. Build: `npm run build`
3. Run: `npm start`
4. Verify:
   - `GET /` returns service status payload.
   - `GET /health` returns service health payload.
   - `GET /ops/ping` returns `{ ok: true, operatorView: true }`.
   - Logs include `service_ready` event on successful startup.

## Docker start
1. Build image: `docker compose build`
2. Start: `docker compose up`
3. Verify:
   - `curl http://localhost:3000/`
   - `curl http://localhost:3000/health`
   - `curl http://localhost:3000/ops/ping`
   - `docker compose ps` shows service health as healthy.

## Environment
- Base variables come from `.env.example`.
- For containers, set:
  - `HOST=0.0.0.0`
  - `APP_WEBHOOK_BASE_URL=http://localhost:3000`

## Rollback
- Stop services: `docker compose down`
- Rebuild with latest code and redeploy.
