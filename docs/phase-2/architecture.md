# Phase 2 — Voice I/O Pipeline Foundation (PoC)

## Scope
- Twilio webhook entry points established.
- Basic STT/TTS loop implemented as Twilio `<Gather>` + `<Say>` turn handling.
- No banking domain actions yet.

## Implemented behavior
- `POST /voice/inbound`: returns TwiML to collect speech input.
- `GET /voice/inbound`: same behavior for manual testing.
- `POST /voice/turn`: reads transcript from `SpeechResult` and returns confirmation-like spoken text.
- Empty transcript triggers a reprompt path.

## Why this is enough for Phase 2
- End-to-end voice call path is now connected.
- Transcript and response are normalized in a way compatible with later AI orchestration and policy modules.
