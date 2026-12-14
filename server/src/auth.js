import { insertReturning, updateReturning } from "./db.js";
import { Router } from "express";
import { z } from "zod";
import { createHmac, randomInt } from "node:crypto";
import nodemailer from "nodemailer";
import * as cookie from "cookie";
import {
  hashPassword,
  verifyPassword,
  randomToken,
  digest,
  equalSecret,
  validRequestOrigin,
} from "./security.js";
import {
  fail,
  ok,
  text,
  requireAuth,
  requireAdmin,
  uuid,
  pageSchema,
  notFound,
} from "./http.js";
import { transaction } from "./db.js";

const emailSchema = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
const credentials = z
  .object({
    email: z.string().trim().pipe(emailSchema),
    password: z.string().min(1).max(128),
  })
  .strict();
export const countryCodes = [
  "VN",
  "US",
  "GB",
  "JP",
  "KR",
  "SG",
  "TH",
  "AU",
  "FR",
  "DE",
  "CN",
  "CA",
];
const personalFields = {
  lastName: text(100),
  firstName: text(50),
  phone: z
    .string()
    .trim()
    .regex(/^(?:0|\+84)[0-9]{9,10}$/),
};
const profileFields = {
  ...personalFields,
  billingAddress: z
    .object({
      addressLine: text(200),
      ward: text(100),
      province: text(100),
      country: z.enum(countryCodes),
    })
    .strict(),
  acceptTerms: z.literal(true),
};
const registration = credentials
  .extend({ ...profileFields, password: z.string().min(12).max(128) })
  .strict();
const profileSchema = z.object(profileFields).strict();
export const profileComplete = (user) =>
  Boolean(user.phone && user.terms_accepted_at && user.first_name);
export const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  firstName: user.first_name ?? null,
  lastName: user.last_name ?? null,
  phone: user.phone ?? null,
  email: user.email,
  role: user.role,
  profileComplete: profileComplete(user),
});
export const sessionCookie = (config, token) =>
  cookie.stringifySetCookie({
    name: "wonderlab_session",
    value: token,
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.nodeEnv === "production",
    maxAge: token ? 604800 : 0,
  });
// Rotates the session: the visitor's previous session (if any) is removed first.
export async function openSession(client, userId, previousSessionId) {
  const token = randomToken(),
    csrfToken = randomToken();
  if (previousSessionId)
    await client.query("DELETE FROM sessions WHERE id=?", [previousSessionId]);
  await client.query(
    "INSERT INTO sessions(user_id,token_hash,csrf_token,expires_at) VALUES(?,?,?,DATE_ADD(NOW(3), INTERVAL 7 DAY))",
    [userId, digest(token), csrfToken],
  );
  return { token, csrfToken };
}

export function sessionMiddleware(pool, config) {
  return async (req, _res, next) => {
    const token = cookie.parseCookie(
      req.headers.cookie ?? "",
    ).wonderlab_session;
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      const {
        rows: [row],
      } = await pool.query(
        "SELECT u.id,u.email,u.name,u.first_name,u.last_name,u.phone,u.terms_accepted_at,u.role,s.id AS session_id,s.csrf_token FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>now() AND u.is_active",
        [digest(token)],
      );
      if (row) {
        req.user = publicUser(row);
        req.sessionId = row.session_id;
        req.csrfToken = row.csrf_token;
      }
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      if (!validRequestOrigin(req.headers.origin, config))
        fail(403, "INVALID_ORIGIN", "Nguồn yêu cầu không hợp lệ.");
      if (req.user && !equalSecret(req.headers["x-csrf-token"], req.csrfToken))
        fail(
          403,
          "INVALID_CSRF",
          "Phiên biểu mẫu không hợp lệ. Vui lòng tải lại trang.",
        );
    }
    next();
  };
}

export async function rateLimit(pool, config, scope, identity, limit) {
  const key = createHmac("sha256", config.authRateSecret)
    .update(scope + ":" + identity)
    .digest("hex");
  const bucket = await transaction(pool, async (client) => {
    await client.query(
      `INSERT INTO auth_rate_limits(bucket_key,window_start,attempts,expires_at)
      VALUES(?,NOW(3),1,DATE_ADD(NOW(3), INTERVAL 15 MINUTE)) ON DUPLICATE KEY UPDATE
      attempts=IF(expires_at<NOW(3),1,attempts+1),
      window_start=IF(expires_at<NOW(3),NOW(3),window_start),
      expires_at=IF(expires_at<NOW(3),DATE_ADD(NOW(3), INTERVAL 15 MINUTE),expires_at)`,
      [key],
    );
    return (
      await client.query(
        "SELECT attempts FROM auth_rate_limits WHERE bucket_key=?",
        [key],
      )
    ).rows[0];
  });
  if (bucket.attempts > limit)
    fail(
      429,
      "RATE_LIMITED",
      "Bạn thao tác quá nhiều lần. Vui lòng thử lại sau 15 phút.",
    );
}
async function initialShippingAddress(client, userId, name, phone, address) {
  const existing = await client.query(
    "SELECT id FROM addresses WHERE user_id=? AND address_type='SHIPPING' LIMIT 1",
    [userId],
  );
  if (existing.rowCount) return;
  await insertReturning(
    client,
    "addresses",
    "user_id,address_type,recipient_name,phone,address_line,ward,province,country_code,is_default",
    "?,'SHIPPING',?,?,?,?,?,?,TRUE",
    [userId, name, phone, address.addressLine, address.ward, address.province, address.country],
    "id",
  );
}

export function authRoutes(pool, config) {
  const router = Router();
  // Dummy valid hash keeps the expensive verification path for unknown emails too.
  const dummyHash = hashPassword(randomToken());
  const mail = config.smtpHost && config.smtpUser && config.smtpPass && config.smtpFrom &&
    nodemailer.createTransport({
      host: config.smtpHost, port: config.smtpPort,
      secure: config.smtpPort === 465, requireTLS: true,
      auth: { user: config.smtpUser, pass: config.smtpPass },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    });
  const resetHash = (email, code) => createHmac("sha256", config.authRateSecret)
    .update("password-reset:" + email + ":" + code).digest("hex");
  router.post("/forgot-password", async (req, res) => {
    const { email } = credentials.pick({ email: true }).parse(req.body);
    if (!mail) fail(503, "SMTP_UNAVAILABLE", "Cửa hàng chưa cấu hình gửi email. Vui lòng liên hệ hỗ trợ.");
    await rateLimit(pool, config, "forgot:ip", req.ip, 20);
    await rateLimit(pool, config, "forgot:email", email, 3);
    const code = String(randomInt(100000000)).padStart(8, "0");
    const hash = resetHash(email, code);
    const result = await pool.query(
      `UPDATE users SET reset_hash=?, reset_expires_at=DATE_ADD(NOW(3), INTERVAL 10 MINUTE)
       WHERE email=? AND BINARY LOWER(email)=BINARY ? AND is_active AND password_hash IS NOT NULL`,
      [hash, email, email],
    );
    // Keep SMTP latency and delivery status private for unregistered addresses.
    ok(res, { requested: true });
    if (result.rowCount) {
      try {
        await mail.sendMail({
          from: config.smtpFrom, to: email,
          subject: "WonderLab • Mã đặt lại mật khẩu",
          text: "Mã xác thực WonderLab của bạn là " + code +
            ". Mã có hiệu lực 10 phút và chỉ dùng một lần. Không chia sẻ mã này với bất kỳ ai. Nếu bạn không yêu cầu đổi mật khẩu, hãy bỏ qua email này.",
        });
      } catch (error) {
        console.error("Password reset SMTP failed", error.code);
        await pool.query("UPDATE users SET reset_hash=NULL, reset_expires_at=NULL WHERE email=? AND reset_hash=?", [email, hash])
          .catch(() => console.error("Failed to invalidate undelivered reset code"));
      }
    }
  });
  router.post("/verify-reset-code", async (req, res) => {
    const { email, code } = credentials.pick({ email: true }).extend({
      code: z.string().regex(/^\d{8}$/),
    }).parse(req.body);
    await rateLimit(pool, config, "reset:ip", req.ip, 30);
    await rateLimit(pool, config, "reset:email", email, 5);
    const token = randomToken();
    const result = await pool.query(
      `UPDATE users SET reset_hash=?, reset_expires_at=DATE_ADD(NOW(3), INTERVAL 10 MINUTE)
       WHERE email=? AND is_active AND reset_hash=? AND reset_expires_at>NOW(3)`,
      [resetHash(email, token), email, resetHash(email, code)],
    );
    if (!result.rowCount)
      fail(400, "INVALID_RESET_CODE", "Mã xác thực không đúng hoặc đã hết hạn.");
    res.set("Cache-Control", "no-store");
    ok(res, { token });
  });
  router.post("/reset-password", async (req, res) => {
    const { email, password, token } = credentials.extend({
      password: registration.shape.password,
      token: z.string().regex(/^[a-f0-9]{64}$/),
    }).parse(req.body);
    await rateLimit(pool, config, "reset-finish:ip", req.ip, 30);
    const hash = resetHash(email, token);
    const invalid = () => fail(400, "INVALID_RESET_TOKEN", "Phiên xác thực không hợp lệ hoặc đã hết hạn. Hãy yêu cầu mã mới.");
    const user = (await pool.query("SELECT id,reset_hash FROM users WHERE email=?", [email])).rows[0];
    if (!equalSecret(user?.reset_hash, hash)) invalid();
    const passwordHash = await hashPassword(password);
    await transaction(pool, async (client) => {
      const result = await client.query(
        `UPDATE users SET password_hash=?, reset_hash=NULL, reset_expires_at=NULL
         WHERE id=? AND email=? AND is_active AND reset_hash=? AND reset_expires_at>NOW(3)`,
        [passwordHash, user.id, email, hash],
      );
      if (!result.rowCount) invalid();
      await client.query("DELETE FROM sessions WHERE user_id=?", [user.id]);
    });
    ok(res, { reset: true });
  });
  router.post("/register", async (req, res) => {
    const body = registration.parse(req.body);
    await rateLimit(pool, config, "register:ip", req.ip, 50);
    const name = `${body.lastName} ${body.firstName}`,
      passwordHash = await hashPassword(body.password),
      address = body.billingAddress;
    const user = await transaction(pool, async (client) => {
      if (
        (await client.query("SELECT 1 FROM users WHERE email=?", [body.email]))
          .rowCount
      )
        fail(409, "EMAIL_TAKEN", "Email này đã được đăng ký.");
      const {
        rows: [created],
      } = await insertReturning(
        client,
        "users",
        "email,password_hash,name,last_name,first_name,phone,terms_accepted_at",
        "?,?,?,?,?,?,NOW(3)",
        [
          body.email,
          passwordHash,
          name,
          body.lastName,
          body.firstName,
          body.phone,
        ],
        "id,email,name,first_name,last_name,phone,terms_accepted_at,role",
      );
      await insertReturning(
        client,
        "addresses",
        "user_id,address_type,recipient_name,phone,address_line,ward,province,country_code",
        "?,'BILLING',?,?,?,?,?,?",
        [
          created.id,
          name,
          body.phone,
          address.addressLine,
          address.ward,
          address.province,
          address.country,
        ],
        "id",
      );
      await initialShippingAddress(client, created.id, name, body.phone, address);
      return publicUser(created);
    });
    ok(res, user, 201);
  });
  router.post("/login", async (req, res) => {
    const body = credentials.parse(req.body);
    await rateLimit(pool, config, "login:ip", req.ip, 50);
    await rateLimit(pool, config, "login:email", body.email, 10);
    const {
      rows: [user],
    } = await pool.query("SELECT * FROM users WHERE email=?", [body.email]);
    const valid = await verifyPassword(
      body.password,
      user?.password_hash ?? (await dummyHash),
    );
    if (!valid || !user?.is_active)
      fail(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
    const { token, csrfToken } = await transaction(pool, async (client) => {
      // Serialize with Admin disabling this account while password verification was running.
      const current = (
        await client.query(
          "SELECT is_active,password_hash FROM users WHERE id=? FOR UPDATE",
          [user.id],
        )
      ).rows[0];
      if (!current?.is_active || current.password_hash !== user.password_hash)
        fail(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
      return openSession(client, user.id, req.sessionId);
    });
    res.setHeader("Set-Cookie", sessionCookie(config, token));
    ok(res, { user: publicUser(user), csrfToken });
  });
  router.get("/me", requireAuth, (req, res) =>
    ok(res, { user: req.user, csrfToken: req.csrfToken }),
  );
  const personalProfile = z.object(personalFields).strict();
  router.patch("/profile", requireAuth, async (req, res) => {
    const { lastName, firstName, phone } = personalProfile.parse(req.body);
    const user = await transaction(pool, async (client) => {
      await client.query(
        "UPDATE users SET name=?,last_name=?,first_name=?,phone=? WHERE id=?",
        [`${lastName} ${firstName}`, lastName, firstName, phone, req.user.id],
      );
      return (
        await client.query("SELECT * FROM users WHERE id=?", [req.user.id])
      ).rows[0];
    });
    ok(res, publicUser(user));
  });
  // Completes the profile of an account created through Google (or an older account).
  router.put("/profile", requireAuth, async (req, res) => {
    const body = profileSchema.parse(req.body),
      name = `${body.lastName} ${body.firstName}`,
      address = body.billingAddress;
    const user = await transaction(pool, async (client) => {
      await client.query(
        "UPDATE users SET name=?,last_name=?,first_name=?,phone=?,terms_accepted_at=COALESCE(terms_accepted_at,NOW(3)) WHERE id=?",
        [name, body.lastName, body.firstName, body.phone, req.user.id],
      );
      const billing = (
        await client.query(
          "SELECT id FROM addresses WHERE user_id=? AND address_type='BILLING' ORDER BY created_at LIMIT 1 FOR UPDATE",
          [req.user.id],
        )
      ).rows[0];
      const values = [
        name,
        body.phone,
        address.addressLine,
        address.ward,
        address.province,
        address.country,
      ];
      if (billing)
        await client.query(
          "UPDATE addresses SET recipient_name=?,phone=?,address_line=?,ward=?,province=?,country_code=? WHERE id=?",
          [...values, billing.id],
        );
      else
        await insertReturning(
          client,
          "addresses",
          "user_id,address_type,recipient_name,phone,address_line,ward,province,country_code",
          "?,'BILLING',?,?,?,?,?,?",
          [req.user.id, ...values],
          "id",
        );
      await initialShippingAddress(client, req.user.id, name, body.phone, address);
      return (
        await client.query("SELECT * FROM users WHERE id=?", [req.user.id])
      ).rows[0];
    });
    ok(res, publicUser(user));
  });
  router.post("/logout", requireAuth, async (req, res) => {
    await pool.query("DELETE FROM sessions WHERE id=?", [req.sessionId]);
    res.setHeader("Set-Cookie", sessionCookie(config, ""));
    res.sendStatus(204);
  });
  return router;
}

export function customerAdminRoutes(pool) {
  const router = Router();
  router.use(requireAdmin);
  router.get("/customers", async (req, res) => {
    const q = pageSchema.strict().parse(req.query);
    const rows = (
      await pool.query(
        `SELECT u.id,u.email,u.name,u.phone,u.role,u.is_active,u.created_at,
           (SELECT count(*) FROM orders o WHERE o.user_id=u.id) AS order_count,
           (SELECT COALESCE(sum(o.total),0) FROM orders o WHERE o.user_id=u.id AND o.status NOT IN ('CANCELLED','EXPIRED','PENDING_PAYMENT')) AS total_spent,
           (SELECT max(o.created_at) FROM orders o WHERE o.user_id=u.id) AS last_order_at
         FROM users u WHERE u.role='CUSTOMER' ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
        [q.pageSize, (q.page - 1) * q.pageSize],
      )
    ).rows;
    const total = (
      await pool.query(
        "SELECT count(*) AS count FROM users WHERE role='CUSTOMER'",
      )
    ).rows[0].count;
    ok(res, rows.map(r => ({ ...r, order_count: Number(r.order_count), total_spent: Number(r.total_spent) })), 200, { ...q, total });
  });
  // Everything an admin needs to help one customer: profile, sign-in methods, addresses and orders.
  router.get("/customers/:id", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const user = (
      await pool.query(
        `SELECT id,email,name,first_name,last_name,phone,is_active,terms_accepted_at,created_at,
           password_hash IS NOT NULL AS has_password
         FROM users WHERE id=? AND role='CUSTOMER'`,
        [id],
      )
    ).rows[0];
    if (!user) notFound();
    const [identities, addresses, orders, sessions] = await Promise.all([
      pool.query("SELECT provider,email,last_login_at FROM user_identities WHERE user_id=? ORDER BY provider", [id]),
      pool.query(
        `SELECT id,address_type,recipient_name,phone,address_line,ward,province,country_code,is_default
         FROM addresses WHERE user_id=? ORDER BY address_type DESC,is_default DESC,created_at`,
        [id],
      ),
      pool.query(
        "SELECT id,order_code,status,total,created_at FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 50",
        [id],
      ),
      pool.query("SELECT max(created_at) AS last_seen FROM sessions WHERE user_id=?", [id]),
    ]);
    const { has_password, ...profile } = user;
    ok(res, {
      ...profile,
      has_password: Boolean(Number(has_password)),
      last_login_at: sessions.rows[0].last_seen,
      identities: identities.rows,
      addresses: addresses.rows.map(a => ({ ...a, is_default: Boolean(a.is_default) })),
      orders: orders.rows,
    });
  });
  router.patch("/customers/:id", async (req, res) => {
    const id = uuid.parse(req.params.id),
      b = z.object({ isActive: z.boolean() }).strict().parse(req.body);
    const user = await transaction(pool, async (client) => {
      const result = await updateReturning(
        client,
        "UPDATE users SET is_active=? WHERE id=? AND role='CUSTOMER'",
        [b.isActive, id],
        "SELECT id,email,name,role,is_active FROM users WHERE id=?",
        [id],
      );
      if (!result.rowCount) notFound();
      if (!b.isActive)
        await client.query("DELETE FROM sessions WHERE user_id=?", [id]);
      return result.rows[0];
    });
    ok(res, user);
  });
  return router;
}
