import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import { Prisma, ViolationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { gradeAndFinalizeAttempt } from "@/lib/grader";

const MAX_BODY_BYTES = 4_096;

const STRIKE_PENALTY: Record<ViolationType, number> = {
  TAB_SWITCH: 20,
  WINDOW_BLUR: 15,
  FULLSCREEN_EXIT: 25,
  PRINT_SCREEN: 30,
  DEVTOOLS_SHORTCUT: 35,
  COPY_PASTE_ATTEMPT: 10,
  WINDOW_RESIZE: 15,
};

function tokensMatch(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const rawBody = await req.text();

  if (!rawBody || rawBody.length > MAX_BODY_BYTES) {
    return NextResponse.json({ ignored: true }, { status: 400 });
  }

  let parsed: { type?: unknown; metadata?: unknown };
  try {
    parsed = JSON.parse(rawBody) as { type?: unknown; metadata?: unknown };
  } catch {
    return NextResponse.json({ ignored: true }, { status: 400 });
  }

  if (typeof parsed.type !== "string" || !(parsed.type in STRIKE_PENALTY)) {
    return NextResponse.json({ ignored: true }, { status: 400 });
  }

  const type = parsed.type as ViolationType;
  const metadata =
    parsed.metadata &&
    typeof parsed.metadata === "object" &&
    !Array.isArray(parsed.metadata)
      ? (parsed.metadata as Prisma.InputJsonValue)
      : Prisma.JsonNull;

  const cookieStore = await cookies();
  const token = cookieStore.get(`exam_session_${id}`)?.value;

  const attempt = await prisma.attempt.findUnique({
    where: { id },
    include: { quiz: true },
  });

  if (
    !attempt ||
    !tokensMatch(token, attempt.sessionToken) ||
    attempt.status !== "IN_PROGRESS"
  ) {
    return NextResponse.json({ ignored: true });
  }

  const penalty = STRIKE_PENALTY[type];
  const maxStrikes =
    Number((attempt.quiz.securityConfig as Record<string, unknown>)?.maxStrikes) || 3;

  const [, updatedAttempt] = await prisma.$transaction([
    prisma.violationLog.create({
      data: {
        attemptId: id,
        type,
        metadata,
      },
    }),
    prisma.attempt.update({
      where: { id },
      data: {
        violationCount: { increment: 1 },
        trustScore: Math.max(0, attempt.trustScore - penalty),
      },
      select: { violationCount: true },
    }),
  ]);

  if (updatedAttempt.violationCount >= maxStrikes) {
    await gradeAndFinalizeAttempt(id, "TERMINATED");
    const res = NextResponse.json(
      { terminated: true, violationCount: updatedAttempt.violationCount },
      { headers: { "Cache-Control": "no-store" } }
    );
    res.cookies.set(`exam_session_${id}`, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 0,
    });
    return res;
  }

  return NextResponse.json(
    {
      terminated: false,
      violationCount: updatedAttempt.violationCount,
      remainingStrikes: Math.max(0, maxStrikes - updatedAttempt.violationCount),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}