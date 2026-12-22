import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isAdminAuthenticated } from "@/lib/adminAuth";

const BulkQuestionSchema = z.object({
  subject: z.string().min(1).optional(),
  prompt: z.string().min(1),
  options: z
    .array(
      z.object({
        id: z.string().min(1),
        text: z.string().min(1),
      })
    )
    .min(2),
  correctOptionId: z.string().min(1),
  points: z.number().int().min(1).default(1),
});

const BulkImportSchema = z.object({
  subject: z.string().min(1).default("General"),
  publishQuiz: z.boolean().optional(),
  questions: z.array(BulkQuestionSchema).min(1),
  quiz: z
    .object({
      title: z.string().min(1),
      accessCode: z.string().min(3).toUpperCase(),
      description: z.string().optional(),
      timeLimitMin: z.number().int().min(1).optional(),
      timeLimitSec: z.number().int().min(30).optional(),
      perQuestionSec: z.number().int().min(5).nullable().optional(),
      securityConfig: z
        .object({
          maxStrikes: z.number().int().min(1).max(10).default(3),
          requireFullscreen: z.boolean().default(true),
          canvasRendering: z.boolean().default(true),
          dynamicWatermark: z.boolean().default(true),
          shuffleQuestions: z.boolean().default(true),
          shuffleOptions: z.boolean().default(true),
          allowBacktrack: z.boolean().default(false),
        })
        .optional(),
    })
    .optional(),
});



export async function POST(req: Request) {
  try {
    if (!(await isAdminAuthenticated())) {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON syntax in request body" }, { status: 400 });
    }

    const parsed = BulkImportSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { subject: defaultSubject, questions, quiz, publishQuiz } = parsed.data;
    const shouldPublishQuiz = publishQuiz ?? Boolean(quiz);

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const validIds = new Set(q.options.map((o) => o.id));
      if (!validIds.has(q.correctOptionId)) {
        return NextResponse.json(
          {
            error: `Question #${i + 1}: correctOptionId "${q.correctOptionId}" does not match any option id.`,
          },
          { status: 400 }
        );
      }
    }

    if (shouldPublishQuiz && quiz) {
      const existing = await prisma.quiz.findUnique({
        where: { accessCode: quiz.accessCode },
      });
      if (existing) {
        return NextResponse.json(
          {
            error: `Access code "${quiz.accessCode}" already exists. Change "accessCode" in your JSON file and try again.`,
          },
          { status: 409 }
        );
      }
    }

    const result = await prisma.$transaction(
      async (tx) => {
        await tx.instructor.upsert({
          where: { id: "inst_default" },
          update: {},
          create: {
            id: "inst_default",
            email: "admin@examlock.local",
            name: "Admin Instructor",
            passwordHash: "local-dev",
          },
        });

        const createdQuestions = await Promise.all(
          questions.map((item) =>
            tx.question.create({
              data: {
                instructorId: "inst_default",
                subject: item.subject?.trim() || defaultSubject.trim(),
                type: "MCQ",
                prompt: item.prompt.trim(),
                payload: item.options.map((o) => ({
                  id: o.id.trim(),
                  text: o.text.trim(),
                })),
                correctAnswer: { optionId: item.correctOptionId.trim() },
                points: item.points,
              },
            })
          )
        );

        let createdQuiz = null;
        if (shouldPublishQuiz && quiz) {
          const resolvedTimeLimitSec =
            quiz.timeLimitSec ?? (quiz.timeLimitMin ? quiz.timeLimitMin * 60 : 1800);

          createdQuiz = await tx.quiz.create({
            data: {
              instructorId: "inst_default",
              accessCode: quiz.accessCode,
              title: quiz.title.trim(),
              description: quiz.description?.trim(),
              timeLimitSec: resolvedTimeLimitSec,
              perQuestionSec: quiz.perQuestionSec ?? null,
              isActive: true,
              securityConfig: quiz.securityConfig ?? {
                maxStrikes: 3,
                requireFullscreen: true,
                canvasRendering: true,
                dynamicWatermark: true,
                shuffleQuestions: true,
                shuffleOptions: true,
                allowBacktrack: false,
              },
              questions: {
                create: createdQuestions.map((q, idx) => ({
                  questionId: q.id,
                  sortOrder: idx,
                })),
              },
            },
          });
        }

        return {
          importedCount: createdQuestions.length,
          quiz: createdQuiz,
        };
      },
      { maxWait: 10000, timeout: 30000 }
    );

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error("Bulk import error:", err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Unexpected server error during import",
      },
      { status: 500 }
    );
  }
}