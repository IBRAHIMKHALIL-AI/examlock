import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

function formatStudentQuestion(
  q: { id: string; type: string; prompt: string; payload: unknown; points: number },
  shuffleOptions: boolean
) {
  if (q.type === "MCQ" && Array.isArray(q.payload) && shuffleOptions) {
    return {
      ...q,
      payload: [...q.payload].sort(() => Math.random() - 0.5),
    };
  }
  return q;
}

export async function POST(req: Request) {
  const { accessCode, studentName, studentIdentifier } = await req.json();

  if (!accessCode || !studentName || !studentIdentifier) {
    return NextResponse.json({ error: "Missing student details" }, { status: 400 });
  }

  const quiz = await prisma.quiz.findUnique({
    where: { accessCode: String(accessCode).trim().toUpperCase(), isActive: true },
    include: {
      questions: {
        orderBy: { sortOrder: "asc" },
        select: { questionId: true },
      },
    },
  });

  if (!quiz || quiz.questions.length === 0) {
    return NextResponse.json({ error: "Invalid or inactive exam code" }, { status: 404 });
  }

  const config = quiz.securityConfig as Record<string, unknown>;
  let questionIds = quiz.questions.map((q) => q.questionId);

  if (config.shuffleQuestions) {
    questionIds = [...questionIds].sort(() => Math.random() - 0.5);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + quiz.timeLimitSec * 1000);
  const sessionToken = crypto.randomBytes(32).toString("hex");

  const attempt = await prisma.attempt.create({
    data: {
      quizId: quiz.id,
      studentName: String(studentName).trim(),
      studentIdentifier: String(studentIdentifier).trim(),
      sessionToken,
      questionOrder: questionIds,
      startedAt: now,
      expiresAt,
    },
  });

  const rawFirst = await prisma.question.findUnique({
    where: { id: questionIds[0] },
    select: { id: true, type: true, prompt: true, payload: true, points: true },
  });

  const firstQuestion = rawFirst
    ? formatStudentQuestion(rawFirst, Boolean(config.shuffleOptions))
    : null;

  const res = NextResponse.json({
    attemptId: attempt.id,
    quizTitle: quiz.title,
    expiresAt: attempt.expiresAt,
    totalQuestions: questionIds.length,
    securityConfig: quiz.securityConfig,
    perQuestionSec: quiz.perQuestionSec,
    question: firstQuestion,
  });

  res.cookies.set(`exam_session_${attempt.id}`, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });

  return res;
}