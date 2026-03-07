# Phase 4 — Deterministic Banking Action Layer (Mock)

## Module layout
- `src/services/banking/types.ts`: domain contracts and banking error types.
- `src/services/banking/mockBankingService.ts`: mocked deterministic accounts, cards, and transactions.
- `src/services/banking/index.ts`: active banking service wiring.
- `src/state/sessionState.ts`: in-memory pending-write session store (per call/session).
- `src/plugins/voice.routes.ts`: action executor and confirmation handler integrated into the turn flow.

## Behavior implemented
- Read intents:
  - `get_balance`: resolves from mock accounts.
  - `get_recent_transactions`: resolves from mock transactions with optional `days`/`count` filters.
  - `card_status`: returns mocked card state.
  - `support` and `fraud_help`: returns safe informational response.
- Write intents:
  - `transfer_funds` and `block_card` are treated as two-step actions.
  - All write intents require explicit confirmation (`confirm` / `cancel`).
  - On confirmation, mock state updates are applied (e.g., transfer debit and card status change).

## Safety defaults in this phase
- Missing required slots are explicitly asked before execution.
- No irreversible external bank call is made in this phase; all execution is mock.
- Unclear user answers during confirmation are routed to explicit confirm/cancel prompts.
- Unknown intents and malformed orchestrator outputs safely fallback.
