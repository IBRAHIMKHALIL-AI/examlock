import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { gradeAndFinalizeAttempt } from "@/lib/grader";

function tokensMatch(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code")?.trim().toUpperCase() ?? "";
  if (!code || code.length > 64) {
    return NextResponse.json({ resumable: false }, { headers: { "Cache-Control": "no-store" } });
  }

  const cookieStore = await cookies();
  const prefix = "exam_session_";
  const tokenById = new Map<string, string>();
  for (const c of cookieStore.getAll()) {
    if (c.name.startsWith(prefix) && c.value) {
      const id = c.name.slice(prefix.length);
      if (id) tokenById.set(id, c.value);
    }
  }

  if (tokenById.size === 0) {
    return NextResponse.json({ resumable: false }, { headers: { "Cache-Control": "no-store" } });
  }

  const attempts = await prisma.attempt.findMany({
    where: {
      id: { in: Array.from(tokenById.keys()) },
      quiz: { accessCode: code },
    },
    include: {
      quiz: { select: { title: true, perQuestionSec: true, securityConfig: true } },
    },
    orderBy: { startedAt: "desc" },
  });

  const attempt = attempts.find((a) => tokensMatch(tokenById.get(a.id), a.sessionToken));
  if (!attempt) {
    return NextResponse.json({ resumable: false }, { headers: { "Cache-Control": "no-store" } });
  }

  if (attempt.status !== "IN_PROGRESS") {
    const res = NextResponse.json(
      { resumable: false },
      { headers: { "Cache-Control": "no-store" } }
    );
    res.cookies.set(prefix + attempt.id, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 0,
    });
    return res;
  }

  // Auto-finalize if time expired or all questions were already answered
  if (
    Date.now() >= attempt.expiresAt.getTime() ||
    attempt.currentIndex >= attempt.questionOrder.length
  ) {
    const graded = await gradeAndFinalizeAttempt(attempt.id, "SUBMITTED");
    const scoreHidden =
      ((attempt.quiz.securityConfig ?? {}) as Record<string, unknown>).hideScore === true;
    const res = NextResponse.json(
      {
        resumable: false,
        expired: true,
        receipt: graded
          ? scoreHidden
            ? {
                status: graded.status,
                score: null,
                maxScore: null,
                scoreHidden: true,
                trustScore: graded.trustScore,
                violationCount: graded.violationCount,
              }
            : {
                status: graded.status,
                score: graded.score,
                maxScore: graded.maxScore,
                scoreHidden: false,
                trustScore: graded.trustScore,
                violationCount: graded.violationCount,
                correctCount: graded.correctCount,
                wrongCount: graded.wrongCount,
                skippedCount: graded.skippedCount,
                unansweredCount: graded.unansweredCount,
              }
          : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    res.cookies.set(prefix + attempt.id, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 0,
    });
    return res;
  }

  const rawQuestion = await prisma.question.findUnique({
    where: { id: attempt.questionOrder[attempt.currentIndex] },
    select: { id: true, type: true, prompt: true, payload: true, points: true },
  });

  if (!rawQuestion) {
    return NextResponse.json({ resumable: false }, { headers: { "Cache-Control": "no-store" } });
  }

  const config = (attempt.quiz.securityConfig ?? {}) as Record<string, unknown>;
  const { allowedStudentIds: _hidden, ...publicSecurityConfig } = config;
  const question =
    rawQuestion.type === "MCQ" &&
    Array.isArray(rawQuestion.payload) &&
    Boolean(config.shuffleOptions)
      ? { ...rawQuestion, payload: cryptoShuffle(rawQuestion.payload) }
      : rawQuestion;

  return NextResponse.json(
    {
      resumable: true,
      attemptId: attempt.id,
      quizTitle: attempt.quiz.title,
      studentName: attempt.studentName,
      studentIdentifier: attempt.studentIdentifier,
      expiresAt: attempt.expiresAt,
      totalQuestions: attempt.questionOrder.length,
      currentIndex: attempt.currentIndex,
      securityConfig: publicSecurityConfig,
      perQuestionSec: attempt.quiz.perQuestionSec,
      question,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
