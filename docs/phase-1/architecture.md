# Phase 1 Architecture and Scope Notes

## Component roles
- `src/index.ts`: application bootstrap and startup lifecycle.
- `src/app.ts`: Fastify application factory and shared route/error handling.
- `src/config/env.ts`: strict environment validation with `zod`.
- `src/logger.ts`: centralized logger.
- `prisma/schema.prisma`: foundation data model for sessions, intents, and audits.

## Risks addressed
- Configuration drift is blocked at startup via schema validation.
- Route-level failures are normalized via global error handler.
- Database model includes explicit intent and audit primitives required by Phase 0.
- Health endpoint added for deployment checks.
