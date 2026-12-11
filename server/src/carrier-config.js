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
      SENDER_NAME: z.string().default(""),
      SENDER_PHONE: z.string().default(""),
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
  if (c.GHN_ENABLED && (!c.SENDER_NAME || !c.SENDER_PHONE))
    throw new Error("GHN needs sender name and phone");
  return Object.fromEntries(
    Object.entries(c).map(([key, value]) => [
      key.toLowerCase().replace(/_([a-z])/g, (_, s) => s.toUpperCase()),
      value,
    ]),
  );
}
