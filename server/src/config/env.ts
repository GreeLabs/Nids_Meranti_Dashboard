import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.string().default("3001"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().url(),
  FRONTEND_URL: z.string().url().default("http://localhost:5173"),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  PYTHON_PATH: z.string().default("python"),
  XGBOOST_MODEL_PATH: z.string().default("../xgb_model.pkl"),
  UNSW_CSV_PATH: z.string().optional(),
  PCAP_UPLOAD_DIR: z.string().default("./uploads"),
  REPORT_OUTPUT_DIR: z.string().default("./generated-reports")
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error("❌ Invalid environment variables:", _env.error.format());
  process.exit(1);
}

export const env = _env.data;
