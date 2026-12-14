import crypto from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "examlock_admin_session";
export const ADMIN_SESSION_TTL_SEC = 4 * 60 * 60; // 4 hours

function getSigningKey(): string {
  const base = process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_SECRET || "";
  return crypto.createHash("sha256").update(`examlock-session-v1:${base}`).digest("hex");
}

export function verifyPassphrase(input: string): boolean {
  const expected = process.env.ADMIN_SECRET;
  if (!expected || !input) return false;

  // Hash both to 32-byte buffers so length differences never leak or throw
  const inputHash = crypto.createHash("sha256").update(input).digest();
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(inputHash, expectedHash);
}

export function createSessionToken(): string {
  const exp = Date.now() + ADMIN_SESSION_TTL_SEC * 1000;
  const nonce = crypto.randomBytes(16).toString("hex");
  const payload = `${exp}.${nonce}`;
  const signature = crypto
    .createHmac("sha256", getSigningKey())
    .update(payload)
    .digest("hex");

  return `${payload}.${signature}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [expStr, nonce, providedSig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningKey())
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