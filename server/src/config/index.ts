import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

export class Config {
  readonly appName: string;
  readonly appUrl: string;
  readonly port: number;
  readonly mongodbUri: string;
  readonly mongodbDb: string;
  readonly redisUrl?: string;
  readonly resendApiKey: string;
  readonly resendWebhookSecret?: string;
  readonly sendingDomain: string;
  readonly systemFromLocalpart: string;
  readonly adminEmail: string;
  readonly adminPassword: string;
  readonly adminFirstName: string;
  readonly sessionSecret: string;
  readonly cookieSecure: boolean;
  readonly vapidPublicKey: string;
  readonly vapidPrivateKey: string;
  readonly vapidSubject: string;
  readonly trustedProxy: boolean;
  readonly logLevel: "debug" | "info" | "warn" | "error";
  readonly maxImageMb: number;
  readonly userStorageMb: number;
  readonly groupReplyToGroup: boolean;

  private constructor(values: {
    appName: string;
    appUrl: string;
    port: number;
    mongodbUri: string;
    mongodbDb: string;
    redisUrl?: string;
    resendApiKey: string;
    resendWebhookSecret?: string;
    sendingDomain: string;
    systemFromLocalpart: string;
    adminEmail: string;
    adminPassword: string;
    adminFirstName: string;
    sessionSecret: string;
    cookieSecure: boolean;
    vapidPublicKey: string;
    vapidPrivateKey: string;
    vapidSubject: string;
    trustedProxy: boolean;
    logLevel: "debug" | "info" | "warn" | "error";
    maxImageMb: number;
    userStorageMb: number;
    groupReplyToGroup: boolean;
  }) {
    this.appName = values.appName;
    this.appUrl = values.appUrl;
    this.port = values.port;
    this.mongodbUri = values.mongodbUri;
    this.mongodbDb = values.mongodbDb;
    this.redisUrl = values.redisUrl;
    this.resendApiKey = values.resendApiKey;
    this.resendWebhookSecret = values.resendWebhookSecret;
    this.sendingDomain = values.sendingDomain;
    this.systemFromLocalpart = values.systemFromLocalpart;
    this.adminEmail = values.adminEmail;
    this.adminPassword = values.adminPassword;
    this.adminFirstName = values.adminFirstName;
    this.sessionSecret = values.sessionSecret;
    this.cookieSecure = values.cookieSecure;
    this.vapidPublicKey = values.vapidPublicKey;
    this.vapidPrivateKey = values.vapidPrivateKey;
    this.vapidSubject = values.vapidSubject;
    this.trustedProxy = values.trustedProxy;
    this.logLevel = values.logLevel;
    this.maxImageMb = values.maxImageMb;
    this.userStorageMb = values.userStorageMb;
    this.groupReplyToGroup = values.groupReplyToGroup;
  }

  static load(): Config {
    for (const envFile of [
      resolve(process.cwd(), ".env"),
      resolve(process.cwd(), "server/.env"),
    ]) {
      if (existsSync(envFile)) {
        loadEnv({ path: envFile, quiet: true });
        break;
      }
    }

    const env = z
      .object({
        APP_NAME: z.string().default("Postern"),
        APP_URL: z.string().url("APP_URL must be a valid URL"),
        PORT: z
          .string()
          .optional()
          .default("3000")
          .transform((v) => Number(v)),
        MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
        MONGODB_DB: z.string().default("postern"),
        REDIS_URL: z
          .string()
          .optional()
          .transform((v) => (v && v.trim() ? v.trim() : undefined))
          .refine(
            (v) => v === undefined || /^rediss?:\/\//.test(v),
            "REDIS_URL must start with redis:// or rediss://",
          ),
        RESEND_API_KEY: z.string().min(1, "RESEND_API_KEY is required"),
        RESEND_WEBHOOK_SECRET: z
          .string()
          .optional()
          .transform((v) => (v && v.trim() ? v.trim() : undefined)),
        SENDING_DOMAIN: z
          .string()
          .min(1, "SENDING_DOMAIN is required")
          .refine(
            (v) => !v.includes("@"),
            "SENDING_DOMAIN must not contain '@'",
          ),
        SYSTEM_FROM_LOCALPART: z.string().default("no-reply"),
        ADMIN_EMAIL: z.string().email("ADMIN_EMAIL must be a valid email"),
        ADMIN_PASSWORD: z
          .string()
          .min(10, "ADMIN_PASSWORD must be at least 10 characters"),
        ADMIN_FIRST_NAME: z.string().default("Admin"),
        SESSION_SECRET: z
          .string()
          .min(32, "SESSION_SECRET must be at least 32 characters"),
        COOKIE_SECURE: z
          .string()
          .optional()
          .default("true")
          .transform((v) => v === "true"),
        VAPID_PUBLIC_KEY: z.string().min(1, "VAPID_PUBLIC_KEY is required"),
        VAPID_PRIVATE_KEY: z.string().min(1, "VAPID_PRIVATE_KEY is required"),
        VAPID_SUBJECT: z
          .string()
          .min(1, "VAPID_SUBJECT is required")
          .refine(
            (v) => v.startsWith("mailto:"),
            "VAPID_SUBJECT must start with 'mailto:'",
          ),
        TRUSTED_PROXY: z
          .string()
          .optional()
          .default("false")
          .transform((v) => v === "true"),
        LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
        MAX_IMAGE_MB: z
          .string()
          .optional()
          .default("5")
          .transform((v) => Number(v)),
        USER_STORAGE_MB: z
          .string()
          .optional()
          .default("100")
          .transform((v) => Number(v)),
        GROUP_REPLY_TO_GROUP: z
          .string()
          .optional()
          .default("true")
          .transform((v) => v === "true"),
      })
      .safeParse(process.env);

    if (!env.success) {
      const issues = env.error.issues.map((i) => {
        const path = i.path.join(".");
        return `  - ${path}: ${i.message}`;
      });

      console.error("Invalid or missing configuration:\n" + issues.join("\n"));
      process.exit(1);
    }

    const data = env.data;

    const expectedSuffix = `@${data.SENDING_DOMAIN}`;
    if (
      !data.ADMIN_EMAIL.toLowerCase().endsWith(expectedSuffix.toLowerCase())
    ) {
      console.error(`ADMIN_EMAIL must end with @${data.SENDING_DOMAIN}`);
      process.exit(1);
    }

    return new Config({
      appName: data.APP_NAME,
      appUrl: data.APP_URL,
      port: data.PORT,
      mongodbUri: data.MONGODB_URI,
      mongodbDb: data.MONGODB_DB,
      redisUrl: data.REDIS_URL,
      resendApiKey: data.RESEND_API_KEY,
      resendWebhookSecret: data.RESEND_WEBHOOK_SECRET,
      sendingDomain: data.SENDING_DOMAIN.toLowerCase(),
      systemFromLocalpart: data.SYSTEM_FROM_LOCALPART.toLowerCase(),
      adminEmail: data.ADMIN_EMAIL.toLowerCase(),
      adminPassword: data.ADMIN_PASSWORD,
      adminFirstName: data.ADMIN_FIRST_NAME,
      sessionSecret: data.SESSION_SECRET,
      cookieSecure: data.COOKIE_SECURE,
      vapidPublicKey: data.VAPID_PUBLIC_KEY,
      vapidPrivateKey: data.VAPID_PRIVATE_KEY,
      vapidSubject: data.VAPID_SUBJECT,
      trustedProxy: data.TRUSTED_PROXY,
      logLevel: data.LOG_LEVEL,
      maxImageMb: data.MAX_IMAGE_MB,
      userStorageMb: data.USER_STORAGE_MB,
      groupReplyToGroup: data.GROUP_REPLY_TO_GROUP,
    });
  }

  get systemFromAddress(): string {
    return `${this.systemFromLocalpart}@${this.sendingDomain}`;
  }

  get ownerAddress(): string {
    return this.adminEmail;
  }
}
