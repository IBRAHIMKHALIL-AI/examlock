import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const GRACE_PERIOD_MS = 10_000;
const MAX_RESPONSE_BYTES = 5_000;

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

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  let body: { questionId?: unknown; response?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const questionId = typeof body.questionId === "string" ? body.questionId.trim() : "";
  if (!questionId || body.response === undefined) {
    return NextResponse.json({ error: "Missing answer data" }, { status: 400 });
  }

  const serialized = JSON.stringify(body.response);
  if (!serialized || serialized.length > MAX_RESPONSE_BYTES) {
    return NextResponse.json({ error: "Answer payload too large" }, { status: 400 });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(`exam_session_${id}`)?.value;

  const attempt = await prisma.attempt.findUnique({
    where: { id },
    include: { quiz: { select: { securityConfig: true } } },
  });

  if (!attempt || !tokensMatch(token, attempt.sessionToken)) {
    return NextResponse.json({ error: "Unauthorized session" }, { status: 401 });
  }
  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({ error: "Attempt already closed" }, { status: 403 });
  }
  if (Date.now() > attempt.expiresAt.getTime() + GRACE_PERIOD_MS) {
    return NextResponse.json({ error: "Time expired" }, { status: 408 });
  }

  // Strictly enforce forward-only progression and block questionId spoofing
  const expectedQuestionId = attempt.questionOrder[attempt.currentIndex];
  if (!expectedQuestionId || questionId !== expectedQuestionId) {
    return NextResponse.json(
      { error: "Out-of-order or invalid question submission" },
      { status: 409, headers: { "Cache-Control": "no-store" } }
    );
  }

  const nextIndex = attempt.currentIndex + 1;
  const safeResponse = body.response as Prisma.InputJsonValue;

  // Atomically advance currentIndex and record answer to block parallel-request scraping
  const committed = await prisma.$transaction(async (tx) => {
    const advanced = await tx.attempt.updateMany({
      where: {
        id,
        status: "IN_PROGRESS",
        currentIndex: attempt.currentIndex,
      },
      data: { currentIndex: nextIndex },
    });

    if (advanced.count === 0) return false;

    await tx.attemptAnswer.upsert({
      where: { attemptId_questionId: { attemptId: id, questionId } },
      update: { response: safeResponse, answeredAt: new Date() },
      create: { attemptId: id, questionId, response: safeResponse },
    });

    return true;
  });

  if (!committed) {
    return NextResponse.json(
      { error: "Question already submitted" },
      { status: 409, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (nextIndex >= attempt.questionOrder.length) {
    return NextResponse.json(
      { completed: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawNext = await prisma.question.findUnique({
    where: { id: attempt.questionOrder[nextIndex] },
    select: { id: true, type: true, prompt: true, payload: true, points: true },
  });

  const config = (attempt.quiz.securityConfig ?? {}) as Record<string, unknown>;
  const nextQuestion =
    rawNext &&
    rawNext.type === "MCQ" &&
    Array.isArray(rawNext.payload) &&
    config.shuffleOptions
      ? { ...rawNext, payload: cryptoShuffle(rawNext.payload) }
      : rawNext;

  return NextResponse.json(
    {
      completed: false,
      currentIndex: nextIndex,
    expiresAt: attempt.expiresAt,
      question: nextQuestion,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}