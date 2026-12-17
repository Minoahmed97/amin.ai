import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "amin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

type SessionPayload = { username: string; expiresAt: number };

function constantTimeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function validateLoginCredentials(username: string, password: string): boolean {
  const expectedUsername = process.env.APP_USERNAME;
  const expectedPassword = process.env.APP_PASSWORD;
  if (!expectedUsername || !expectedPassword) throw new Error("AUTH_ENV_NOT_CONFIGURED");
  return constantTimeEqual(username, expectedUsername) &&
    constantTimeEqual(password, expectedPassword);
}

function getSessionSecret(): string {
  const secret = process.env.APP_SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error("APP_SESSION_SECRET_INVALID");
  }
  return secret;
}

export function createSessionToken(username: string): string {
  const payload: SessionPayload = {
    username,
    expiresAt: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return encoded + "." + signature;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const separator = token.lastIndexOf(".");
  if (separator <= 0) return false;
  const encoded = token.slice(0, separator);
  const suppliedSignature = token.slice(separator + 1);
  let expectedSignature: string;
  try {
    expectedSignature = createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  } catch {
    return false;
  }
  if (!constantTimeEqual(suppliedSignature, expectedSignature)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    return payload.username === process.env.APP_USERNAME &&
      Number.isFinite(payload.expiresAt) &&
      payload.expiresAt > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function requestHasValidSession(request: Request): boolean {
  const cookieHeader = request.headers.get("cookie") || "";
  const cookie = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(SESSION_COOKIE + "="));
  if (!cookie) return false;
  try {
    return verifySessionToken(decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1)));
  } catch {
    return false;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};
