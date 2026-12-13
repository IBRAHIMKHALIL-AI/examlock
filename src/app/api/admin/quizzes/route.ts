import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const CreateQuizSchema = z.object({
  accessCode: z.string().min(3).toUpperCase(),
  title: z.string().min(1),
  description: z.string().optional(),
  timeLimitSec: z.number().int().min(30),
  perQuestionSec: z.number().int().min(5).nullable().optional(),
  questionIds: z.array(z.string()).min(1),
  securityConfig: z.object({
    maxStrikes: z.number().int().min(1).max(10).default(3),
    requireFullscreen: z.boolean().default(true),
    canvasRendering: z.boolean().default(true),
    dynamicWatermark: z.boolean().default(true),
    shuffleQuestions: z.boolean().default(true),
    shuffleOptions: z.boolean().default(true),
    allowBacktrack: z.boolean().default(false),
  }),
});

function isAuthorized(req: Request) {
  return req.headers.get("x-admin-secret") === process.env.ADMIN_SECRET;
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const quizzes = await prisma.quiz.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { questions: true, attempts: true } },
      attempts: {
        orderBy: { startedAt: "desc" },
        include: { violations: { orderBy: { occurredAt: "asc" } } },
      },
    },
  });

  return NextResponse.json({ quizzes });
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = CreateQuizSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { questionIds, ...quizData } = parsed.data;

  const quiz = await prisma.quiz.create({
    data: {
      instructorId: "inst_default",
      ...quizData,
      questions: {
        create: questionIds.map((questionId, idx) => ({
          questionId,
          sortOrder: idx,
        })),
      },
    },
  });

  return NextResponse.json({ quiz }, { status: 201 });
}