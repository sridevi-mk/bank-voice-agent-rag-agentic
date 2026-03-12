import { z } from 'zod';
import { config } from 'dotenv';
import { isAbsolute, resolve } from 'node:path';

config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('127.0.0.1'),
  DATABASE_URL: z
    .string()
    .default('file:./data/bank_voice_agent.db')
    .transform((value) => {
      const trimmed = value.trim();
      if (!trimmed.startsWith('file:')) {
        return trimmed;
      }

      const filePath = trimmed.slice('file:'.length);
      if (!filePath) {
        return trimmed;
      }

      if (isAbsolute(filePath) || filePath.startsWith('/')) {
        return trimmed;
      }

      return `file:${resolve(process.cwd(), filePath)}`;
    })
    .refine((value) => value.length > 0, { message: 'Must provide DATABASE_URL' })
    .superRefine((value, ctx) => {
      const isSqlite = value.startsWith('file:');
      const isPostgres = value.startsWith('postgres://') || value.startsWith('postgresql://');

      if (!isSqlite && !isPostgres) {
        ctx.addIssue({
          code: 'custom',
          message: 'DATABASE_URL must start with postgresql://, postgresql:// or file:',
        });
      }
    }),
  REDIS_URL: z.string().url().optional().or(z.literal('')).default(''),
  LOG_LEVEL: z.string().default('info'),
  APP_WEBHOOK_BASE_URL: z.string().url().default('http://localhost:3000'),
  VOICE_LOCALE: z.string().default('en-US'),
  VOICE_GATHER_TIMEOUT: z.coerce.number().int().positive().default(5),
  VOICE_VOICE_STYLE: z.string().default('alice'),
  OPERATOR_API_KEY: z.string().default(''),
  AI_ANALYSIS_TIMEOUT_MS: z.coerce.number().int().positive().default(1500),
  BANKING_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(1500),
  OLLAMA_BASE_URL: z.string().url().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().default('llama3:latest'),
  OPENAI_API_KEY: z.string().optional(),
  RAG_ENABLED: z.coerce.boolean().default(true),
  RAG_TOP_K: z.coerce.number().int().positive().default(3),
  RAG_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.22),
  AUDIT_LOG_PATH: z.string().default(''),
});

const parseEnv = () => {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  return result.data;
};

export type AppConfig = z.infer<typeof envSchema>;
export const appConfig = parseEnv();
