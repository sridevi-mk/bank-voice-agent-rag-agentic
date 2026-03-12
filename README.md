# bank-voice-agent

Minimal bank-voice-agent MVP with:

- Webhooks for Twilio-style voice flows (`/voice/*`)
- Browser web demo with mic and text fallback (`/web`)
- AI intent classification via Ollama (local default), with optional OpenAI fallback
- SQLite-backed banking operations for balances, transactions, transfers, and card status
- Simple operator endpoints for session/risk visibility

## Tech stack

- Runtime: Node.js, TypeScript
- Framework: Fastify 5
- Validation: Zod
- AI: Ollama (`/api/chat`) and optional OpenAI API key
- Storage: SQLite (`file:./data/bank_voice_agent.db`)
- Telephony response format: TwiML XML
- Optional containers: Docker / docker-compose

## Project structure

- `src/index.ts` – bootstraps server and registers routes
- `src/app.ts` – app setup, parsers, and global error handling
- `src/plugins/voice.routes.ts` – voice endpoints `/voice/inbound`, `/voice/turn`
- `src/plugins/web.routes.ts` – web app at `/web`
- `src/plugins/operator.routes.ts` – operator monitoring endpoints
- `src/orchestrator/voiceOrchestrator.ts` – AI analysis + intent parsing
- `src/services/banking/*` – Prisma-backed SQLite service logic
- `src/services/risk/riskEngine.ts` – risk and challenge flow rules
- `src/services/tts/twiml.ts` – TwiML response builder
- `src/state/sessionState.ts` – in-memory session state
- `src/config/env.ts` – environment schema and validation
- `docs/*` – phase docs and runbook from earlier planning work

## Requirements

- Node.js 20+
- npm
- Ollama running locally (recommended) **or** OpenAI API key

If you use Ollama, ensure it is running and has the configured model pulled:

```powershell
ollama pull llama3:latest
```

## Setup

1. Install dependencies

```powershell
npm install
```

2. Copy env

```powershell
Copy-Item .env.example .env
```

3. Edit `.env`:

- Recommended minimum:
  - `HOST=127.0.0.1`
  - `PORT=3000`
  - `APP_WEBHOOK_BASE_URL=http://127.0.0.1:3000`
  - `OLLAMA_BASE_URL=http://127.0.0.1:11434`
  - `OLLAMA_MODEL=llama3:latest`
- Optionally:
  - `OPENAI_API_KEY=...` for OpenAI-based inference
  - `DATABASE_URL=file:./data/bank_voice_agent.db` for local SQLite DB

The app validates env on startup.

4. Seed database and test data:

```powershell
npm run db:seed
```

`db:seed` creates missing SQLite tables and inserts deterministic sample data:
- `001`, `002` accounts
- `card-001`, `card-002` cards
- sample transaction rows used by the transaction flow

## Run

### Build and run (recommended)

```powershell
npm run build
npm start
```

### Dev mode

```powershell
npm run dev
```

### Health check

```powershell
curl http://127.0.0.1:3000/health
```

Expected output:

```json
{"status":"ok","service":"bank-voice-agent","timestamp":"..."}
```

## Available endpoints

- `GET /` – status
- `GET /health` – health
- `GET /web` – browser UI (mic + text)
- `POST /voice/inbound` – starts voice flow and returns TwiML greeting
- `POST /voice/turn` – receives transcript and returns TwiML action
- `GET /ops/ping` – operator ping
- `GET /ops/sessions` – operator session view
- `GET /ops/high-risk-actions` – current pending/high-risk write actions

- `GET /ops/metrics` - aggregate request metrics
- `POST /ops/metrics/reset` - reset request metrics

## Test it quickly (from terminal)

1. Start inbound flow (Twiml greeting):

```powershell
curl -i -X POST http://127.0.0.1:3000/voice/inbound
```

2. Send a text turn:

```powershell
curl -i -X POST "http://127.0.0.1:3000/voice/turn" -H "Content-Type: application/x-www-form-urlencoded" -d "SpeechResult=check balance for account 001&CallSid=TEST123&From=%2B10000000000"
```

3. Open browser web demo:

```text
http://127.0.0.1:3000/web
```

Use **Start listening** (browser mic) or fallback text input.

## Sample test data (SQLite bank)

- Accounts:
  - `001` (Primary Checking)
  - `002` (Savings Account)
- Cards:
  - `card-001` (active, last4 `1122`)
  - `card-002` (blocked, last4 `3344`)
- Transactions:
  - seeded for `001` (2 items), `002` (1 item)

Try these phrases:

- `check balance for account 001`
- `show transactions for account 001`
- `transfer 100 to Alice from 001`
- `block card card-001`
- `help`

## Troubleshooting

- Port already in use:
  - change `PORT` in `.env` or stop the process using 3000.
- Empty/timeout responses from `/voice/turn`:
  - check AI backend availability (`OLLAMA_BASE_URL`), and service logs for timeout/parse errors.
- Browser mic not transcribing:
  - run from Chrome/Edge on `127.0.0.1` and grant mic permission.
  - if Web Speech API is unavailable, use text input in `/web`.
- "Unable to process..." fallback:
  - normal safety fallback; retry with one clear intent phrase and required IDs.

## Docker

```powershell
docker build -t bank-voice-agent:dev .
docker run --rm -p 3000:3000 --env-file .env.example -e HOST=0.0.0.0 -e APP_WEBHOOK_BASE_URL=http://localhost:3000 bank-voice-agent:dev
```

Or via compose:

```powershell
docker compose up --build
```

Deployment readiness and smoke verification details are in `docs/phase-9/runbook.md`.

## Notes

- `DATABASE_URL` and `REDIS_URL` are accepted for future extensions and can be kept as placeholders for MVP.
- Audit logs (if configured) are written to `AUDIT_LOG_PATH`.
- `app.listen` currently binds to `HOST` from env; for local testing on Docker use `HOST=0.0.0.0`.
