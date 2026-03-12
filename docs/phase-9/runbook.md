# Phase 9 Runbook — Deploy Readiness

## 1) Local deterministic run (repo)

```powershell
npm install
npm run build
npm run db:seed
npm start
```

Verify:

```powershell
curl http://127.0.0.1:3000/health
curl -X POST http://127.0.0.1:3000/text/turn `
  -H "Content-Type: application/x-www-form-urlencoded" `
  --data "text=check balance for account 001&sessionId=local"
curl http://127.0.0.1:3000/ops/ping
```

Expected:

- `health` returns HTTP 200 with JSON `{ status: "ok", ... }`.
- `text/turn` returns JSON with `"ok": true`.
- `ops/ping` returns `{ "ok": true, "operatorView": true }`.

## 2) Docker local run

```powershell
docker compose up --build
```

Then validate:

```powershell
curl http://127.0.0.1:3000/health
```

Stop:

```powershell
docker compose down
```

## 3) CI gate

The GitHub Action (`.github/workflows/ci.yml`) runs:

- lint
- typecheck
- build
- smoke test (`/health`, `/text/turn`, `/ops/ping`)

CI must pass before merge.

## 4) Rollback

- Stop deployment (container/service).
- Revert code/image to previous known-good build.
- Keep `data`/audit artifacts persistent and restore backup if needed.
