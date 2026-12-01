import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DEPLOYMENT_MODE: z.enum(["selfhosted", "cloud"]).default("selfhosted"),
  DATABASE_DIALECT: z.enum(["postgresql", "sqlite"]).default("sqlite"),
  DATABASE_URL: z.string().min(1).default("./data/bonvault.db"),
  SESSION_SECRET: z.string().min(32).default("development-only-change-this-secret-32"),
  CRON_SECRET: z.string().min(16).default("development-cron-secret"),
  S3_ENDPOINT: z.string().url().default("http://localhost:9000"),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default("bonvault"),
  S3_ACCESS_KEY_ID: z.string().default("minioadmin"),
  S3_SECRET_ACCESS_KEY: z.string().default("minioadmin"),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("true"),
  S3_SERVER_SIDE_ENCRYPTION: z.enum(["true", "false"]).default("false"),
  INBOUND_EMAIL_SECRET: z.string().optional().default(""),
  INBOUND_EMAIL_DOMAIN: z.string().default("in.bonvault.app"),
  STRIPE_SECRET_KEY: z.string().optional().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(""),
  STRIPE_PRO_PRICE_ID: z.string().optional().default(""),
  STRIPE_FAMILY_PRICE_ID: z.string().optional().default(""),
  SMTP_URL: z.string().optional().default(""),
  RESEND_API_KEY: z.string().optional().default(""),
  VAPID_PUBLIC_KEY: z.string().optional().default(""),
  VAPID_PRIVATE_KEY: z.string().optional().default(""),
  VAPID_SUBJECT: z.string().default("mailto:admin@example.com")
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
}

export const config = parsed.data;
if (config.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build" &&
    (/^(replace|change|development)/i.test(config.SESSION_SECRET) ||
     /^(replace|change|development)/i.test(config.CRON_SECRET) ||
     !process.env.SESSION_SECRET || !process.env.CRON_SECRET)) {
  throw new Error("SESSION_SECRET and CRON_SECRET must be set to unique production secrets");
}
export const features = {
  cloud: config.DEPLOYMENT_MODE === "cloud",
  registration: true,
  billing: config.DEPLOYMENT_MODE === "cloud",
  workspaceSharing: true,
  inboundEmail: true
} as const;
