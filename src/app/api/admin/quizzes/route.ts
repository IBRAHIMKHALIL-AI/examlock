import { isAdminAuthenticated } from "@/lib/adminAuth";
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
    blockMobile: z.boolean().default(true),
    allowBacktrack: z.boolean().default(false),
    hideScore: z.boolean().default(false),
    negativeMarking: z
      .enum(["none", "0.25", "0.33", "0.5", "auto"])
      .default("none"),
    drawCount: z.number().int().min(1).nullable().optional(),
    allowedStudentIds: z
      .array(z.string().trim().min(1).max(64))
      .max(2000)
      .optional(),
  }),
});

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = CreateQuizSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { questionIds, securityConfig, ...quizData } = parsed.data;

  // Deduplicate allowlist case-insensitively while preserving clean strings
  const seenIds = new Set<string>();
  const cleanedAllowlist: string[] = [];
  for (const rawId of securityConfig.allowedStudentIds ?? []) {
    const key = rawId.toUpperCase();
    if (!seenIds.has(key)) {
      seenIds.add(key);
      cleanedAllowlist.push(rawId);
    }
  }

  const normalizedDrawCount =
    securityConfig.drawCount && securityConfig.drawCount < questionIds.length
      ? securityConfig.drawCount
      : null;

  const quiz = await prisma.quiz.create({
    data: {
      instructorId: "inst_default",
      ...quizData,
      securityConfig: {
        ...securityConfig,
        drawCount: normalizedDrawCount,
        allowedStudentIds: cleanedAllowlist,
      },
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