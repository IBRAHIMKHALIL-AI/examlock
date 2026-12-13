import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { Prisma, ViolationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { gradeAndFinalizeAttempt } from "@/lib/grader";

const STRIKE_PENALTY: Record<ViolationType, number> = {
  TAB_SWITCH: 20,
  WINDOW_BLUR: 15,
  FULLSCREEN_EXIT: 25,
  PRINT_SCREEN: 30,
  DEVTOOLS_SHORTCUT: 35,
  COPY_PASTE_ATTEMPT: 10,
  WINDOW_RESIZE: 15,
};

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const rawBody = await req.text();
  const { type, metadata } = JSON.parse(rawBody) as {
    type: ViolationType;
    metadata?: Record<string, unknown>;
  };

  const cookieStore = await cookies();
  const token = cookieStore.get(`exam_session_${id}`)?.value;

  const attempt = await prisma.attempt.findUnique({
    where: { id },
    include: { quiz: true },
  });

  if (!attempt || attempt.sessionToken !== token || attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({ ignored: true });
  }

  const penalty = STRIKE_PENALTY[type] ?? 15;
  const newViolationCount = attempt.violationCount + 1;
  const newTrustScore = Math.max(0, attempt.trustScore - penalty);
  const maxStrikes =
    Number((attempt.quiz.securityConfig as Record<string, unknown>)?.maxStrikes) || 3;

  await prisma.$transaction([
    prisma.violationLog.create({
      data: {
        attemptId: id,
        type,
        metadata: (metadata as Prisma.InputJsonValue) ?? Prisma.JsonNull,
      },
    }),
    prisma.attempt.update({
      where: { id },
      data: { violationCount: newViolationCount, trustScore: newTrustScore },
    }),
  ]);

  if (newViolationCount >= maxStrikes) {
    await gradeAndFinalizeAttempt(id, "TERMINATED");
    return NextResponse.json({ terminated: true, violationCount: newViolationCount });
  }

  return NextResponse.json({
    terminated: false,
    violationCount: newViolationCount,
    remainingStrikes: maxStrikes - newViolationCount,
  });
}