import { isAdminAuthenticated } from "@/lib/adminAuth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { gradeAndFinalizeAttempt } from "@/lib/grader";

const PatchQuizSchema = z.union([
  z.object({ isActive: z.boolean() }),
  z.object({ terminateAttemptId: z.string().min(1) }),
]);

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
