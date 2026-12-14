import crypto from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "examlock_admin_session";
export const ADMIN_SESSION_TTL_SEC = 4 * 60 * 60; // 4 hours

function getSigningKey(): string | null {
  const base = process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_SECRET;
  if (!base || base.length < 16) return null;
  return crypto
    .createHash("sha256")
    .update(`examlock-session-v1:${base}`)
    .digest("hex");
}

function constantTimeEqual(input: string, expected: string): boolean {
  const inputHash = crypto.createHash("sha256").update(input, "utf8").digest();
  const expectedHash = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(inputHash, expectedHash);
}

export function verifyAdminCredentials(username: string, secret: string): boolean {
  const expectedUser = process.env.ADMIN_USERNAME;
  const expectedSecret = process.env.ADMIN_SECRET;

  // Fail closed if server environment variables are missing
  if (!expectedUser || !expectedSecret || !username || !secret) {
    return false;
  }

  // Evaluate both checks without short-circuiting so timing never reveals
  // whether the username matched while the password failed
  const userValid = constantTimeEqual(username, expectedUser);
  const secretValid = constantTimeEqual(secret, expectedSecret);

  return Boolean(Number(userValid) & Number(secretValid));
}

export function createSessionToken(): string {
  const signingKey = getSigningKey();
  if (!signingKey) {
    throw new Error("Admin session signing key is not configured.");
  }

  const exp = Date.now() + ADMIN_SESSION_TTL_SEC * 1000;
  const nonce = crypto.randomBytes(16).toString("hex");
  const payload = `${exp}.${nonce}`;
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(payload)
    .digest("hex");

  return `${payload}.${signature}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const signingKey = getSigningKey();
  if (!signingKey) return false;

  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [expStr, nonce, providedSig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;

  const expectedSig = crypto
    .createHmac("sha256", signingKey)
    .update(`${expStr}.${nonce}`)
    .digest("hex");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;

  return crypto.timingSafeEqual(a, b);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}