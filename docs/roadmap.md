# Bank Voice Agent Roadmap (PoC/MVP)

## Phase 0 — Product & Safety Blueprint
- Current phase. Define intent/policy scope, blocked actions, and acceptance gate.

## Phase 1 — Core Foundation
- Project scaffold, typed schema, local infra, config, structured logging.

## Phase 2 — Voice In/Out Pipeline
- Twilio webhook intake + STT/TTS loop.

## Phase 3 — AI Orchestrator
- Deterministic intent schema, slot extraction, ambiguity handling.

## Phase 4 — Banking Service Layer (Mock)
- Read actions + mocked write actions with confirmation flow.

## Phase 5 — Risk and Verification
- Risk scoring, challenge path, anti-abuse controls.

## Phase 6 — Audit and Compliance Baseline
- Redacted logging, immutable action/audit trail.

## Phase 7 — Lightweight Operator Visibility
- Session and high-risk action inspection API.

## Phase 8 — Resilience and Quality
- Error boundaries, retries, metrics, basic tests.

## Phase 9 — Deploy Readiness
- CI, containerized deploy path, runbook.
