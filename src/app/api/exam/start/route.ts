import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatStudentQuestion(
  q: { id: string; type: string; prompt: string; payload: unknown; points: number },
  shuffleOptions: boolean
) {
  if (q.type === "MCQ" && Array.isArray(q.payload) && shuffleOptions) {
    return {
      ...q,
      payload: cryptoShuffle(q.payload),
    };
  }
  return q;
}

function isMobileOrTabletRequest(
  req: Request,
  clientDevice?: { isCoarsePointer?: boolean; noHover?: boolean }
): boolean {
  if (req.headers.get("sec-ch-ua-mobile") === "?1") return true;

  const ua = req.headers.get("user-agent") || "";
  if (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet|Silk/i.test(
      ua
    )
  ) {
    return true;
  }

  // Catches iPads requesting desktop sites without blocking Windows touch laptops
  if (clientDevice?.isCoarsePointer === true && clientDevice?.noHover === true) {
    return true;
  }

  return false;
}

export async function POST(req: Request) {
  let body: {
    accessCode?: unknown;
    studentName?: unknown;
    studentIdentifier?: unknown;
    clientDevice?: { isCoarsePointer?: boolean; noHover?: boolean };
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const accessCode =
    typeof body.accessCode === "string" ? body.accessCode.trim().toUpperCase() : "";
  const studentName =
    typeof body.studentName === "string" ? body.studentName.trim() : "";
  const studentIdentifier =
    typeof body.studentIdentifier === "string" ? body.studentIdentifier.trim() : "";

  if (!accessCode || !studentName || !studentIdentifier) {
    return NextResponse.json({ error: "Missing student details" }, { status: 400 });
  }

  if (
    accessCode.length > 64 ||
    studentName.length > 120 ||
    studentIdentifier.length > 64
  ) {
    return NextResponse.json(
      { error: "Input exceeds maximum allowed length" },
      { status: 400 }
    );
  }

  const quiz = await prisma.quiz.findUnique({
    where: { accessCode, isActive: true },
    include: {
      questions: {
        orderBy: { sortOrder: "asc" },
        select: { questionId: true },
      },
    },
  });

  if (!quiz || quiz.questions.length === 0) {
    return NextResponse.json(
      { error: "Invalid or inactive exam code" },
      { status: 404 }
    );
  }

  const config = (quiz.securityConfig ?? {}) as Record<string, unknown>;

  if (config.blockMobile === true && isMobileOrTabletRequest(req, body.clientDevice)) {
    return NextResponse.json(
      {
        error:
          "Desktop-Only exam: please switch to a laptop or desktop computer to start.",
      },
      { status: 403 }
    );
  }

  if (config.allowRetakes !== true) {
    const existingAttempt = await prisma.attempt.findFirst({
      where: {
        quizId: quiz.id,
        studentIdentifier: {
          equals: studentIdentifier,
          mode: "insensitive",
        },
      },
      select: { id: true },
    });

    if (existingAttempt) {
      return NextResponse.json(
        { error: "An attempt has already been recorded for this Student ID." },
        { status: 409 }
      );
    }
  }

  let questionIds = quiz.questions.map((q) => q.questionId);
  if (config.shuffleQuestions) {
    questionIds = cryptoShuffle(questionIds);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + quiz.timeLimitSec * 1000);
  const sessionToken = crypto.randomBytes(32).toString("hex");

  const attempt = await prisma.attempt.create({
    data: {
      quizId: quiz.id,
      studentName,
      studentIdentifier,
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

  const res = NextResponse.json(
    {
      attemptId: attempt.id,
      quizTitle: quiz.title,
      expiresAt: attempt.expiresAt,
      totalQuestions: questionIds.length,
      securityConfig: quiz.securityConfig,
      perQuestionSec: quiz.perQuestionSec,
      question: firstQuestion,
    },
    { headers: { "Cache-Control": "no-store" } }
  );

  res.cookies.set(`exam_session_${attempt.id}`, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: quiz.timeLimitSec + 300,
  });

  return res;
}