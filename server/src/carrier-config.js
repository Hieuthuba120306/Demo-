import { z } from "zod";
export function loadCarrierConfig(env) {
  const enabled = z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true");
  const c = z
    .object({
      CARRIER_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
      GHN_ENABLED: enabled,
      GHN_TOKEN: z.string().default(""),
      GHN_SHOP_ID: z.string().default(""),
      GHTK_ENABLED: enabled,
      GHTK_TOKEN: z.string().default(""),
      GHTK_PARTNER_CODE: z.string().default(""),
      VIETTEL_POST_ENABLED: enabled,
      VIETTEL_POST_TOKEN: z.string().default(""),
      VIETTEL_POST_SERVICE: z.string().default("VHT"),
      VIETTEL_POST_WEBHOOK_AUTHORIZATION: z.string().default(""),
      SENDER_NAME: z.string().default(""),
      SENDER_PHONE: z.string().default(""),
      SENDER_ADDRESS: z.string().default(""),
      SENDER_PROVINCE: z.string().default(""),
      SENDER_WARD: z.string().default(""),
      SENDER_PROVINCE_ID: z.coerce.number().int().min(0).default(0),
      SENDER_WARD_ID: z.coerce.number().int().min(0).default(0),
      PACKAGE_PADDING_GRAMS: z.coerce
        .number()
        .int()
        .min(0)
        .max(5000)
        .default(200),
    })
    .parse(env);
  if (c.GHN_ENABLED && (!c.GHN_TOKEN || !/^\d+$/.test(c.GHN_SHOP_ID)))
    throw new Error("GHN needs token and numeric shop ID");
  if (c.GHTK_ENABLED && (!c.GHTK_TOKEN || !c.GHTK_PARTNER_CODE))
    throw new Error("GHTK needs token and partner code");
  if (
    c.VIETTEL_POST_ENABLED &&
    (!c.VIETTEL_POST_TOKEN ||
      !c.SENDER_PROVINCE_ID ||
      !c.SENDER_WARD_ID ||
      !c.VIETTEL_POST_WEBHOOK_AUTHORIZATION)
  )
    throw new Error(
      "Viettel Post needs token, sender IDs and webhook authorization",
    );
  if (
    [c.GHN_ENABLED, c.GHTK_ENABLED, c.VIETTEL_POST_ENABLED].some(Boolean) &&
    [
      "SENDER_NAME",
      "SENDER_PHONE",
      "SENDER_ADDRESS",
      "SENDER_PROVINCE",
      "SENDER_WARD",
    ].some((k) => !c[k])
  )
    throw new Error(
      "Enabled carriers require sender contact and pickup address",
    );
  return Object.fromEntries(
    Object.entries(c).map(([key, value]) => [
      key.toLowerCase().replace(/_([a-z])/g, (_, s) => s.toUpperCase()),
      value,
    ]),
  );
}
