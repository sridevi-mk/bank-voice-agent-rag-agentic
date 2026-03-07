# Phase 8 — Acceptance Criteria

- [ ] Voice request error flow returns TwiML XML instead of JSON for runtime failures.
- [ ] All HTTP responses include `x-request-id`.
- [ ] Unhandled non-voice errors include `requestId` in response body.
- [ ] Lowering timeout values causes timeout fallback responses instead of hanging requests.
- [ ] Timeout events are reflected in audit logs as explicit failures.
