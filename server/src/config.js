import { z } from "zod";
import { loadCarrierConfig } from "./carrier-config.js";
const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");
export function loadConfig(env = process.env) {
  const c = z
    .object({
      NODE_ENV: z
        .enum(["development", "test", "production"])
        .default("development"),
      PORT: z.coerce.number().int().min(1).max(65535).default(4180),
      APP_ORIGIN: z.url().default("http://localhost:4180"),
      DATABASE_URL: z.url().refine((value) => {
        const url = new URL(value);
        return (
          url.protocol === "mysql:" &&
          Boolean(url.hostname) &&
          /^\/[A-Za-z0-9_]+$/.test(url.pathname)
        );
      }, "DATABASE_URL must point to a MySQL database"),
      AUTH_RATE_SECRET: z.string().min(32),
      MANUAL_SHIPPING_FEE: z.coerce
        .number()
        .int()
        .min(0)
        .max(10000000)
        .default(30000),
      ORDER_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(30),
      SEPAY_ENABLED: flag,
      SEPAY_SANDBOX_ENABLED: flag,
      SEPAY_SANDBOX_MERCHANT: z.string().trim().default(""),
      SEPAY_SANDBOX_SECRET: z.string().trim().default(""),
      SEPAY_SANDBOX_IPN_SECRET: z.string().trim().default(""),
      SEPAY_AUTH_MODE: z.enum(["hmac", "apikey"]).default("hmac"),
      SEPAY_BANK: z.string().default(""),
      SEPAY_GATEWAY: z.string().default(""),
      SEPAY_ACCOUNT_NUMBER: z.string().default(""),
      SEPAY_ACCOUNT_NAME: z.string().default(""),
      SEPAY_WEBHOOK_SECRET: z.string().default(""),
      SEPAY_WEBHOOK_API_KEY: z.string().default(""),
      SEPAY_CODE_PREFIX: z
        .string()
        .regex(/^[A-Z]{2,8}$/)
        .default("WL"),
      SEPAY_MEMO_PREFIX: z.string().max(80).default(""),
      GOOGLE_CLIENT_ID: z.string().trim().default(""),
      GOOGLE_CLIENT_SECRET: z.string().trim().default(""),
    })
    .parse(env);
  if (new URL(c.APP_ORIGIN).origin !== c.APP_ORIGIN)
    throw new Error("APP_ORIGIN must contain scheme and host only");
  if (c.NODE_ENV === "production" && !c.APP_ORIGIN.startsWith("https://"))
    throw new Error("Production requires HTTPS APP_ORIGIN");
  if (Boolean(c.GOOGLE_CLIENT_ID) !== Boolean(c.GOOGLE_CLIENT_SECRET))
    throw new Error(
      "Google sign-in requires both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET",
    );
  if (c.SEPAY_SANDBOX_ENABLED) {
    if (c.SEPAY_ENABLED)
      throw new Error("Choose either SePay Sandbox or VietQR");
    if (
      !c.SEPAY_SANDBOX_MERCHANT ||
      !c.SEPAY_SANDBOX_SECRET.startsWith("spsk_test_") ||
      !c.SEPAY_SANDBOX_IPN_SECRET ||
      c.SEPAY_SANDBOX_IPN_SECRET === c.SEPAY_SANDBOX_SECRET ||
      !c.APP_ORIGIN.startsWith("https://")
    )
      throw new Error("SePay Sandbox requires a merchant, separate test and IPN secrets, and HTTPS APP_ORIGIN");
  }
  if (c.SEPAY_ENABLED) {
    const required = [
      "SEPAY_BANK",
      "SEPAY_GATEWAY",
      "SEPAY_ACCOUNT_NUMBER",
      "SEPAY_ACCOUNT_NAME",
      c.SEPAY_AUTH_MODE === "hmac"
        ? "SEPAY_WEBHOOK_SECRET"
        : "SEPAY_WEBHOOK_API_KEY",
    ];
    if (required.some((key) => !c[key]))
      throw new Error(
        "Enabled SePay requires bank, gateway, account, holder and webhook secret",
      );
  }
  return {
    ...Object.fromEntries(
      Object.entries(c).map(([key, value]) => [
        key.toLowerCase().replace(/_([a-z])/g, (_, s) => s.toUpperCase()),
        value,
      ]),
    ),
    ...loadCarrierConfig(env),
  };
}
