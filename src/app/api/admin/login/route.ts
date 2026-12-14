import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_TTL_SEC,
  createSessionToken,
  verifyAdminCredentials,
} from "@/lib/adminAuth";

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!origin || !host) return true;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }

  const ip = getClientIp(req);
  const now = Date.now();
  const record = failedAttempts.get(ip);

  if (record && record.resetAt > now && record.count >= MAX_ATTEMPTS) {
    const retryMin = Math.ceil((record.resetAt - now) / 60000);
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${retryMin} minute(s).` },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  let username = "";
  let secret = "";
  try {
    const body = (await req.json()) as { username?: unknown; secret?: unknown };
    username = typeof body.username === "string" ? body.username.trim() : "";
    secret = typeof body.secret === "string" ? body.secret.trim() : "";
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (!verifyAdminCredentials(username, secret)) {
    const currentCount = record && record.resetAt > now ? record.count + 1 : 1;
    failedAttempts.set(ip, { count: currentCount, resetAt: now + WINDOW_MS });

    // Constant penalty + random jitter masks timing side-channels
    const jitterMs = crypto.randomInt(0, 150);
    await new Promise((resolve) => setTimeout(resolve, 800 + jitterMs));

    return NextResponse.json(
      { error: "Invalid credentials." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  failedAttempts.delete(ip);
  const token = createSessionToken();
  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );

  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SEC,
  });

  return res;
}