// Sign in with Google: OAuth 2.0 authorization code flow + PKCE, OpenID Connect ID token.
// https://developers.google.com/identity/openid-connect/openid-connect
import { Router } from "express";
import { createHash, createHmac, randomBytes } from "node:crypto";
import * as cookie from "cookie";
import { insertReturning, transaction } from "./db.js";
import { equalSecret } from "./security.js";
import {
  openSession,
  profileComplete,
  rateLimit,
  sessionCookie,
} from "./auth.js";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const FLOW_COOKIE = "wonderlab_google";
const FLOW_PATH = "/api/v1/auth/google";
const RETURN_PATHS = [
  "/checkout.html",
  "/orders.html",
  "/cart.html",
  "/product-detail.html",
  "/account.html",
];
const b64url = (value) => Buffer.from(value).toString("base64url");
const clip = (value, max) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

export function safeReturnPath(value, origin) {
  if (typeof value !== "string" || !value) return null;
  try {
    const target = new URL(value, origin);
    if (target.origin === origin && RETURN_PATHS.includes(target.pathname))
      return target.pathname + target.search;
  } catch {
    // Malformed returnTo falls back to the default page.
  }
  return null;
}

export function googleRoutes(pool, config, options = {}) {
  const router = Router();
  const fetchImpl = options.fetch ?? fetch;
  const clientId = config.googleClientId,
    clientSecret = config.googleClientSecret,
    redirectUri = config.appOrigin + FLOW_PATH + "/callback";
  const sign = (value) =>
    createHmac("sha256", config.authRateSecret)
      .update("google-flow:" + value)
      .digest("base64url");
  const flowCookie = (value, maxAge) =>
    cookie.stringifySetCookie({
      name: FLOW_COOKIE,
      value,
      path: FLOW_PATH,
      httpOnly: true,
      sameSite: "lax",
      secure: config.nodeEnv === "production",
      maxAge,
    });
  const back = (res, reason) =>
    res.redirect(303, "/account.html?google=" + reason + "#login");

  router.get("/start", async (req, res) => {
    if (!clientId) return back(res, "unavailable");
    await rateLimit(pool, config, "google:ip", req.ip, 50);
    const state = b64url(randomBytes(32)),
      nonce = b64url(randomBytes(32)),
      verifier = b64url(randomBytes(48));
    const payload = b64url(
      JSON.stringify({
        state,
        nonce,
        verifier,
        returnTo: safeReturnPath(req.query.returnTo, config.appOrigin),
      }),
    );
    res.append("Set-Cookie", flowCookie(payload + "." + sign(payload), 600));
    const url = new URL(AUTH_URL);
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      prompt: "select_account",
    }).toString();
    res.redirect(303, url.href);
  });

  function readFlow(req) {
    const raw = cookie.parseCookie(req.headers.cookie ?? "")[FLOW_COOKIE];
    if (!raw) return null;
    const [payload, mac] = raw.split(".");
    if (!payload || !equalSecret(mac, sign(payload))) return null;
    try {
      return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    } catch {
      return null;
    }
  }

  async function exchange(code, flow) {
    const response = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: flow.verifier,
      }).toString(),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw new Error("Google token endpoint returned " + response.status);
    const { id_token: idToken } = await response.json();
    const parts = typeof idToken === "string" ? idToken.split(".") : [];
    if (parts.length !== 3) throw new Error("Google response has no ID token");
    // The ID token comes straight from Google's token endpoint over TLS with our client
    // secret, so (OIDC Core 3.1.3.7) its claims are validated without re-checking the signature.
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (
      !ISSUERS.includes(claims.iss) ||
      !audiences.includes(clientId) ||
      (audiences.length > 1 && claims.azp !== clientId) ||
      !(Number(claims.exp) > Date.now() / 1000 - 60) ||
      typeof claims.sub !== "string" ||
      !claims.sub ||
      claims.sub.length > 255 ||
      !equalSecret(claims.nonce, flow.nonce) ||
      typeof claims.email !== "string"
    )
      throw new Error("Google ID token failed validation");
    return claims;
  }

  // Finds the account for a Google identity, links it by verified email or creates it.
  function signIn(claims, previousSessionId) {
    const email = claims.email.trim().toLowerCase();
    return transaction(pool, async (client) => {
      let user = (
        await client.query(
          "SELECT u.* FROM user_identities i JOIN users u ON u.id=i.user_id WHERE i.provider='GOOGLE' AND i.provider_subject=? FOR UPDATE",
          [claims.sub],
        )
      ).rows[0];
      if (user) {
        if (!user.is_active) return { error: "disabled" };
        await client.query(
          "UPDATE user_identities SET email=?,last_login_at=NOW(3) WHERE provider='GOOGLE' AND provider_subject=?",
          [email, claims.sub],
        );
      } else {
        user = (
          await client.query("SELECT * FROM users WHERE email=? FOR UPDATE", [
            email,
          ])
        ).rows[0];
        if (user) {
          if (!user.is_active) return { error: "disabled" };
          // Google is authoritative only for Gmail and Workspace (hd) addresses.
          if (!email.endsWith("@gmail.com") && typeof claims.hd !== "string")
            return { error: "link_required" };
          if (
            (
              await client.query(
                "SELECT 1 FROM user_identities WHERE user_id=? AND provider='GOOGLE'",
                [user.id],
              )
            ).rowCount
          )
            return { error: "link_conflict" };
        } else {
          const firstName =
              clip(claims.given_name, 50) ??
              clip(claims.name, 50) ??
              email.split("@")[0].slice(0, 50),
            lastName = clip(claims.family_name, 100);
          user = (
            await insertReturning(
              client,
              "users",
              "email,name,last_name,first_name",
              "?,?,?,?",
              [
                email,
                [lastName, firstName].filter(Boolean).join(" "),
                lastName,
                firstName,
              ],
              "*",
            )
          ).rows[0];
        }
        await insertReturning(
          client,
          "user_identities",
          "user_id,provider,provider_subject,email,last_login_at",
          "?,'GOOGLE',?,?,NOW(3)",
          [user.id, claims.sub, email],
          "id",
        );
      }
      const { token } = await openSession(client, user.id, previousSessionId);
      return { token, role: user.role, profileComplete: profileComplete(user) };
    });
  }

  router.get("/callback", async (req, res) => {
    res.append("Set-Cookie", flowCookie("", 0));
    if (!clientId) return back(res, "unavailable");
    const flow = readFlow(req),
      { code, state, error } = req.query;
    if (typeof error === "string")
      return back(res, error === "access_denied" ? "cancelled" : "failed");
    if (
      !flow ||
      typeof state !== "string" ||
      typeof code !== "string" ||
      !equalSecret(state, flow.state)
    )
      return back(res, "expired");
    let claims;
    try {
      claims = await exchange(code, flow);
    } catch (failure) {
      console.warn("Google sign-in failed:", failure.message);
      return back(res, "failed");
    }
    if (claims.email_verified !== true && claims.email_verified !== "true")
      return back(res, "unverified");
    const outcome = await signIn(claims, req.sessionId);
    if (outcome.error) return back(res, outcome.error);
    res.append("Set-Cookie", sessionCookie(config, outcome.token));
    if (outcome.role === "ADMIN") return res.redirect(303, "/admin.html");
    const returnTo = safeReturnPath(flow.returnTo, config.appOrigin);
    res.redirect(
      303,
      outcome.profileComplete
        ? (returnTo ?? "/orders.html")
        : "/account.html" +
            (returnTo ? "?returnTo=" + encodeURIComponent(returnTo) : "") +
            "#complete-profile",
    );
  });
  return router;
}
