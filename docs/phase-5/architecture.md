# Phase 5 — Risk, Fraud Signals, and Verification

## Components
- `src/services/risk/riskEngine.ts`: small deterministic risk evaluator for write intents.
- `src/state/sessionState.ts`: extends pending-write state with challenge metadata and attempt counters.
- `src/plugins/voice.routes.ts`: integrates risk evaluation before write confirmation and enforces challenge verification.

## Risk policy (PoC)
- Write intent with high value transfer (>= 5000): blocked.
- Write intent with medium-high value transfer (>= 2000) or risky beneficiary hint: challenge required.
- Normal writes remain confirmation required.

## Challenge rules
- Challenge requires spoken phrase that includes `confirm code 8392`.
- The user gets up to 2 attempts.
- After failed attempts, action is blocked and sent to support path messaging.

## Safety outcome
- `block` never enters execution state.
- `challenge` creates pending write action with challenge metadata.
- `auto_approve` continues to normal explicit confirmation path.
