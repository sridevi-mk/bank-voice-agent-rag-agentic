# Phase 6 — Audit and Compliance Baseline

## Objective
- Add a redacted, structured audit trail to cover voice turns, classified intents, risk decisions, and execution outcomes.

## Added components
- `src/services/audit/auditLogger.ts`:
  - `logAuditEvent` writes structured audit records to the main logger.
  - Adds `eventId`, `eventVersion`, and `turnId` (where available) for traceability.
  - Optional JSONL append at `AUDIT_LOG_PATH`.
  - Redacts transcript/card-like values before persistence (including nested details).
  - Exports typed contracts for event stream consistency:
    - `AUDIT_EVENT_TYPES`
    - `AUDIT_OUTCOMES`
    - `AUDIT_DECISIONS`
    - `AUDIT_INTENTS`
    - `AUDIT_EVENT`, `AUDIT_OUTCOME`, `AUDIT_DECISION`, `AUDIT_INTENT` constant maps used by route code.
- `src/config/env.ts`:
  - Adds `AUDIT_LOG_PATH` with an empty default.
- `src/plugins/voice.routes.ts`:
  - Emits audit events during turn intake, classification, risk evaluation, write confirmation, execution, and failures.
  - Adds per-turn `turnId` correlation and passes it into the full flow for linked event grouping.

## Auditable event coverage
- `turn_received`: inbound utterance captured.
- `intent_classified`: analysis result with intent + next action.
- `risk_assessed`: write intent policy and challenge evaluation.
- `action_pending`: missing inputs, confirmation waits, challenge retries.
- `action_executed`: completed reads and confirmed writes.
- `action_rejected`: canceled actions, blocks, and slot failures.
- `error`: unexpected execution/processing failures.

## Notes
- The stricter event taxonomy allows downstream analytics tools to bucket by known event families while remaining tolerant to new decisions not yet in the registry.
- Auditing is intentionally resilient: a write failure in audit persistence falls back to logger-only emission so user path is not blocked.
- PoC keeps redaction regex lightweight.
- `AUDIT_LOG_PATH` is optional and defaults to disabled file logging.

## Suggested downstream metric mapping (PoC-ready)
- `turn_received` with `eventType=turn_received` and `decision in {transcript_captured, turn_processed}` tracks request throughput.
- `risk_assessed` with `decision in {evaluate, blocked}` tracks policy friction and blocks.
- `action_pending` with `outcome=challenge_required` tracks MFA challenge pressure.
- `action_rejected` and `error` with `outcome`/`decision` provide compliance rejection reason dashboards.
