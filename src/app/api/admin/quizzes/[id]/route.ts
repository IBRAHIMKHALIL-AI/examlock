import { isAdminAuthenticated } from "@/lib/adminAuth";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { gradeAndFinalizeAttempt } from "@/lib/grader";

const PatchQuizSchema = z.union([
  z.object({ isActive: z.boolean() }),
  z.object({ terminateAttemptId: z.string().min(1) }),
  z.object({
    extendAttemptId: z.string().min(1),
    extraMinutes: z.number().int().min(1).max(120).default(5),
  }),
]);

const CloneQuizSchema = z.object({
  title: z.string().trim().min(1).max(160),
  accessCode: z.string().trim().min(3).max(64).toUpperCase(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = CloneQuizSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const source = await prisma.quiz.findUnique({
    where: { id },
    include: {
      questions: {
        orderBy: { sortOrder: "asc" },
        select: { questionId: true, sortOrder: true },
      },
    },
  });
  if (!source) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  const codeTaken = await prisma.quiz.findUnique({
    where: { accessCode: parsed.data.accessCode },
    select: { id: true },
  });
  if (codeTaken) {
    return NextResponse.json(
      { error: "Access code is already in use. Choose another code." },
      { status: 409 }
    );
  }

  const cloned = await prisma.quiz.create({
    data: {
      instructorId: source.instructorId,
      title: parsed.data.title,
      accessCode: parsed.data.accessCode,
      description: source.description,
      timeLimitSec: source.timeLimitSec,
      perQuestionSec: source.perQuestionSec,
      isActive: true,
      securityConfig: (source.securityConfig ?? {}) as Prisma.InputJsonValue,
      questions: {
        create: source.questions.map((q) => ({
          questionId: q.questionId,
          sortOrder: q.sortOrder,
        })),
      },
    },
  });

  return NextResponse.json({ quiz: cloned }, { status: 201 });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = PatchQuizSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  if ("terminateAttemptId" in parsed.data) {
    const attempt = await prisma.attempt.findFirst({
      where: { id: parsed.data.terminateAttemptId, quizId: id },
      select: { id: true, status: true },
    });
    if (!attempt) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }
    if (attempt.status !== "IN_PROGRESS") {
      return NextResponse.json({ error: "Attempt is already closed" }, { status: 409 });
    }
    const graded = await gradeAndFinalizeAttempt(attempt.id, "TERMINATED");
    return NextResponse.json({ attempt: graded });
  }

  if ("extendAttemptId" in parsed.data) {
    const attempt = await prisma.attempt.findFirst({
      where: { id: parsed.data.extendAttemptId, quizId: id },
      select: { id: true, status: true, expiresAt: true },
    });
    if (!attempt) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }
    if (attempt.status !== "IN_PROGRESS") {
      return NextResponse.json({ error: "Cannot extend a closed attempt" }, { status: 409 });
    }
    const baseMs = Math.max(Date.now(), attempt.expiresAt.getTime());
    const newExpiresAt = new Date(baseMs + parsed.data.extraMinutes * 60_000);
    const updated = await prisma.attempt.update({
      where: { id: attempt.id },
      data: { expiresAt: newExpiresAt },
      select: { id: true, expiresAt: true },
    });
    return NextResponse.json({ attempt: updated });
  }

  const updated = await prisma.quiz.updateMany({
    where: { id },
    data: { isActive: parsed.data.isActive },
  });
  if (updated.count === 0) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }
  return NextResponse.json({ id, isActive: parsed.data.isActive });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const attemptId = new URL(req.url).searchParams.get("attemptId");

  if (attemptId) {
    const deleted = await prisma.attempt.deleteMany({
      where: { id: attemptId, quizId: id },
    });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }
    return NextResponse.json({ deletedAttemptId: attemptId });
  }

  const deleted = await prisma.quiz.deleteMany({ where: { id } });
  if (deleted.count === 0) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }
  return NextResponse.json({ deletedQuizId: id });
}
