# Phase 0 — Acceptance Criteria and Exit Conditions

## Definition of Done (PoC/MVP launchpad)
1. Scope is explicit and documented:
   - Supported intent list + blocked actions are finalized.
   - Read/write policy boundaries are explicit.
2. Conversation safety behavior is defined for all fallback states:
   - Unknown intent
   - Low confidence intent
   - Missing required slots
   - Service failure
3. Security baseline decisions are documented:
   - Confirmation model for writes
   - Rate limiting and replay strategy for transfers
   - Sensitive-data redaction policy
4. Auditing decisions are defined:
   - Required fields for every turn and action
   - Immutable write-attempt records
5. Operational constraints are documented:
   - Error fallback path
   - Support handoff behavior
   - Manual review triggers

## Phase 0 Exit Gate
Phase 0 is complete when the following artifacts exist and are approved:
- `docs/phase-0/blueprint.md`
- `docs/phase-0/command-and-refusal-matrix.md`
- `docs/phase-0/acceptance-criteria.md`
- `docs/roadmap.md` (phase-to-phase outline)

## Phase 1 Readiness Criteria
Engineering can begin Phase 1 only when:
- A single “intent policy owner” is assigned for decisions.
- Mock data model decision is approved (session, intent, audit, risk entities).
- Provider selection for STT/TTS is chosen by team.
