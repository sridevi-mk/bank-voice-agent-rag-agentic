# Phase 0 — Product, Safety, and Architecture Blueprint (PoC/MVP)

## 1) Goal
Deliver a constrained PoC voice agent that can answer basic banking questions and simulate write operations with explicit confirmation, while enforcing strict safety and auditability.

## 2) MVP Architecture (high level)
- **Voice Entry**: Twilio Voice webhooks accept inbound call audio and call metadata.
- **AI Orchestrator**: LLM classifies intent + extracts slots using strict output schema.
- **Domain Layer**: Deterministic services for account data and action handlers.
- **Policy & Risk Layer**: Validate every action against allowlist, risk checks, and confirmation requirements.
- **Audit Layer**: Immutable record per turn and per action attempt for traceability.
- **Storage**: PostgreSQL for sessions, intents, users, actions, audits, consents.
- **Cache/controls**: Redis for rate limits, short-lived locks, and replay-protection.

## 3) Session State Model (PoC)
- Session contains: `session_id`, `caller_id`, `user_context_id`, `turn_count`, `last_intent`, `pending_action`, `confirmation_required`, `risk_level`.
- Every user turn goes through: `transcript -> intent -> risk/policy -> tool routing -> response generation -> speak`.

## 4) Scope (Phase 0)
- Intents in scope:
  - `get_balance`
  - `get_recent_transactions`
  - `card_status`
  - `transfer_funds` (mock/no real execution)
  - `block_card` (mock/no real execution)
  - `fraud_help` / `support`
- Non-functional in scope:
  - PII redaction for logs
  - Structured error handling and fallback scripts
  - Explicit confirmation policy for any write-like action

## 5) Non-goals for PoC/MVP
- Real bank fund settlement
- Full fraud analytics platform
- Complex multi-factor verification integrations
- Multi-tenant admin UI (light operator visibility only)
- Long-term compliance certification features (only baseline audit-ready logging in PoC)

## 6) Safety Baseline (Phase 0)
- No action if intent confidence < 0.72.
- Any write action (`transfer_funds`, `block_card`, beneficiary changes) requires explicit confirmation.
- Never execute financial writes without second-pass approval in this phase.
- Unknown intent => clarification prompt and retry (max 2 times), then safe handoff.
- Every tool/result decision is logged with structured fields and reason.

## 7) Failure Modes and Defaults
- **ASR uncertainty**: request short rephrase or repeat.
- **LLM ambiguity**: ask targeted follow-up for missing slot(s).
- **Policy denial**: explain that request cannot be completed and offer safe alternatives.
- **Service errors**: read-only degraded mode + offer agent handoff.

## 8) Phase 0 Deliverables
- Command matrix and refusal matrix defined and reviewed.
- Session/policy model and state transitions documented.
- Acceptance checklist created and approved.
- No runtime services yet; only static architecture and policy artifacts.
