import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

const GRACE_PERIOD_MS = 10_000;

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { questionId, response } = await req.json();
  const cookieStore = await cookies();
  const token = cookieStore.get(`exam_session_${id}`)?.value;

  const attempt = await prisma.attempt.findUnique({
    where: { id },
    include: { quiz: { select: { securityConfig: true } } },
  });

  if (!attempt || attempt.sessionToken !== token) {
    return NextResponse.json({ error: "Unauthorized session" }, { status: 401 });
  }
  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({ error: "Attempt already closed" }, { status: 403 });
  }
  if (Date.now() > attempt.expiresAt.getTime() + GRACE_PERIOD_MS) {
    return NextResponse.json({ error: "Time expired" }, { status: 408 });
  }

  await prisma.attemptAnswer.upsert({
    where: { attemptId_questionId: { attemptId: id, questionId } },
    update: { response, answeredAt: new Date() },
    create: { attemptId: id, questionId, response },
  });

  const nextIndex = attempt.currentIndex + 1;
  if (nextIndex >= attempt.questionOrder.length) {
    return NextResponse.json({ completed: true });
  }

  await prisma.attempt.update({
    where: { id },
    data: { currentIndex: nextIndex },
  });

  const rawNext = await prisma.question.findUnique({
    where: { id: attempt.questionOrder[nextIndex] },
    select: { id: true, type: true, prompt: true, payload: true, points: true },
  });

  const config = attempt.quiz.securityConfig as Record<string, unknown>;
  const nextQuestion =
    rawNext &&
    rawNext.type === "MCQ" &&
    Array.isArray(rawNext.payload) &&
    config.shuffleOptions
      ? { ...rawNext, payload: [...rawNext.payload].sort(() => Math.random() - 0.5) }
      : rawNext;

  return NextResponse.json({
    completed: false,
    currentIndex: nextIndex,
    question: nextQuestion,
  });
}