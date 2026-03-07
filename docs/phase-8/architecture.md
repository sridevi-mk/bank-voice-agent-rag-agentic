# Phase 8 — Resilience and Quality

## Objectives
- Prevent uncaught runtime failures from returning opaque 500s to callers.
- Add bounded execution for externalized workloads (AI + banking operations).
- Improve request traceability with request IDs on all API responses.

## Components

### Request-level hardening (`src/app.ts`)
- Added consistent ID propagation using `x-request-id` across responses.
- Added unified `setErrorHandler` behavior:
  - `/voice/*` request errors return TwiML fallback.
  - Non-voice requests return structured JSON error object with `requestId`.

### Timeout utility (`src/utils/withTimeout.ts`)
- Added reusable `withTimeout` helper and `TimeoutError`.
- Supports operation-level naming and configurable timeout in ms.

### Configuration (`src/config/env.ts`)
- Added:
  - `AI_ANALYSIS_TIMEOUT_MS`
  - `BANKING_SERVICE_TIMEOUT_MS`

### Voice flow application (`src/plugins/voice.routes.ts`)
- Wrapped `analyzeVoiceRequest`, `getBalance`, `getRecentTransactions`, `getCardStatus`, `transferFunds`, `blockCard` with timeouts.
- Timeout failures are now turned into user-facing spoken fallbacks and explicit audit entries.
