import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_TTL_SEC,
  createSessionToken,
  verifyPassphrase,
} from "@/lib/adminAuth";

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const now = Date.now();
  const record = failedAttempts.get(ip);

  if (record && record.resetAt > now && record.count >= MAX_ATTEMPTS) {
    const retryMin = Math.ceil((record.resetAt - now) / 60000);
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${retryMin} minute(s).` },
      { status: 429 }
    );
  }

  let secret = "";
  try {
    const body = (await req.json()) as { secret?: unknown };
    secret = typeof body.secret === "string" ? body.secret.trim() : "";
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  if (!verifyPassphrase(secret)) {
    const currentCount = record && record.resetAt > now ? record.count + 1 : 1;
    failedAttempts.set(ip, { count: currentCount, resetAt: now + WINDOW_MS });

    // Deliberate delay slows automated guessing even across cold starts
    await new Promise((resolve) => setTimeout(resolve, 800));
    return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
  }

  failedAttempts.delete(ip);
  const token = createSessionToken();
  const res = NextResponse.json({ ok: true });

  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SEC,
  });

  return res;
}