import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHash,
  createHmac,
} from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(scryptCallback);
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const randomToken = () => randomBytes(32).toString("hex");
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
export function validRequestOrigin(origin, config) {
  if (origin === config.appOrigin) return true;
  if (config.nodeEnv !== "development") return false;
  try {
    const incoming = new URL(origin);
    const configured = new URL(config.appOrigin);
    const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
    return (
      incoming.origin === origin &&
      loopback.has(incoming.hostname) &&
      loopback.has(configured.hostname) &&
      incoming.protocol === configured.protocol &&
      incoming.port === configured.port
    );
  } catch {
    return false;
  }
}
export function equalSecret(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64, scryptOptions);
  return `scrypt:32768:8:3:${salt}:${hash.toString("hex")}`;
}
export async function verifyPassword(password, encoded) {
  if (!/^scrypt:32768:8:3:[a-f0-9]{32}:[a-f0-9]{128}$/.test(encoded))
    return false;
  const [, , , , salt, hash] = encoded.split(":");
  return equalSecret(
    (await scrypt(password, salt, 64, scryptOptions)).toString("hex"),
    hash,
  );
}

// https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc — sign timestamp.raw_body.
export function verifySePay(raw, headers, config) {
  if (config.sepayAuthMode === "apikey") {
    return (
      Boolean(config.sepayWebhookApiKey) &&
      equalSecret(headers.authorization, `Apikey ${config.sepayWebhookApiKey}`)
    );
  }
  const timestamp = headers["x-sepay-timestamp"];
  if (
    !config.sepayWebhookSecret ||
    !/^\d{10}$/.test(timestamp ?? "") ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
  )
    return false;
  const expected =
    "sha256=" +
    createHmac("sha256", config.sepayWebhookSecret)
      .update(timestamp + ".")
      .update(raw)
      .digest("hex");
  return equalSecret(headers["x-sepay-signature"], expected);
}
export function voucherDiscount(voucher, subtotal) {
  const base =
    voucher.discount_type === "FIXED"
      ? Number(voucher.discount_value)
      : Math.floor((subtotal * Number(voucher.discount_value)) / 100);
  return Math.min(
    subtotal,
    base,
    voucher.max_discount_amount === null
      ? subtotal
      : Number(voucher.max_discount_amount),
  );
}
