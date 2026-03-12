# Phase 9 — Deploy Readiness

## Objectives
- Make release/deploy steps deterministic for MVP environments.
- Add containerized packaging for local and CI validation.
- Add a lightweight runbook and required checks.

## Implemented readiness pieces

### 1) Container image (`Dockerfile`)
- Multi-stage `node:22-alpine` build and runtime image.
- Builds TypeScript artifact during image build.
- Runs production entrypoint `node dist/index.js`.

### 2) Local deploy entry (`docker-compose.yml`)
- Provides single-command local runtime for the service.
- Maps `3000:3000`.
- Sets host/runtime env defaults for Docker (`HOST=0.0.0.0`).
- Mounts `./data` for state persistence and `./audit.log` for audit append logs.

### 3) CI pipeline (`.github/workflows/ci.yml`)
- Runs on push to `main` and pull requests.
- Performs lint, type-check, and build steps.
- Runs an automated smoke check against `/health`, `/text/turn`, and `/ops/ping`.

### 4) Runbook (`docs/phase-9/runbook.md`)
- Provides deterministic local verification steps for service and operator endpoints.

### 5) Ignore policy (`.dockerignore`)
- Keeps image context minimal and avoids copying host artifacts like `node_modules`.
