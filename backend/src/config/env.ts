import { config } from "dotenv";
import { z } from "zod";

config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  MONGODB_URI: z.string().min(1),
  /** POST /api/signal: max requests per second (1s window). Set to 0 to disable (load testing). Default 100. */
  SIGNAL_RATE_LIMIT_RPS: z.coerce.number().int().min(0).default(100),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid environment:", parsed.error.flatten().fieldErrors);
    throw new Error("Missing or invalid environment variables. Copy backend/.env.example to backend/.env");
  }
  return parsed.data;
}
