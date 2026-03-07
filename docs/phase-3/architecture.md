# Phase 3 — AI Conversation Engine (PoC)

## Architecture outcome
- Added strict intent contract in `src/orchestrator/schemas/intent.ts`.
- Added orchestrator in `src/orchestrator/voiceOrchestrator.ts` with OpenAI integration + fallback rule-based classification.
- Added route-level consumption of intent output in `src/plugins/voice.routes.ts`.
- Updated voice TTS helper to use configured locale, timeout, and voice style from env.

## Runtime behavior
1. Twilio sends `SpeechResult` to `/voice/turn`.
2. Service extracts transcript and passes to `analyzeVoiceRequest`.
3. Orchestrator returns:
   - intent
   - confidence
   - slots
   - missing_slots
   - risk hint and next action
4. Response text is generated from structured result and returned as TwiML.

## Safety behavior in this phase
- Malformed or low-confidence classifications result in safe clarification prompts.
- Write intents are flagged with `requires_confirmation` before actual execution (execution remains stubbed for future phases).
