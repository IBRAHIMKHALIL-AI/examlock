import { AttemptStatus, Prisma } from "@prisma/client";
import { prisma } from "./prisma";

function resolvePenaltyRatio(mode: unknown, payload: unknown): number {
  if (mode === "0.25" || mode === 0.25) return 0.25;
  if (mode === "0.33" || mode === 0.33) return 0.33;
  if (mode === "0.5" || mode === "0.50" || mode === 0.5) return 0.5;
  if (mode === "auto") {
    const optionCount = Array.isArray(payload) ? payload.length : 0;
    return optionCount > 1 ? 1 / (optionCount - 1) : 0;
  }
  return 0;
}

export async function gradeAndFinalizeAttempt(
  attemptId: string,
  finalStatus: AttemptStatus = "SUBMITTED"
) {
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      answers: { include: { question: true } },
      quiz: { include: { questions: { include: { question: true } } } },
    },
  });

  if (!attempt || attempt.status !== "IN_PROGRESS") return null;

  const config = (attempt.quiz.securityConfig ?? {}) as Record<string, unknown>;
  const negativeMarkingMode = config.negativeMarking ?? "none";

  // Calculate maxScore strictly from the questions assigned to this student's attempt
  const pointsByQuestionId = new Map(
    attempt.quiz.questions.map((q) => [q.questionId, q.question.points])
  );
  const assignedIds =
    attempt.questionOrder.length > 0
      ? attempt.questionOrder
      : attempt.quiz.questions.map((q) => q.questionId);
  const assignedSet = new Set(assignedIds);

  const maxScore = assignedIds.reduce(
    (sum, qId) => sum + (pointsByQuestionId.get(qId) ?? 0),
    0
  );

  let earnedScore = 0;
  let hasManualEssay = false;
  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  let essayCount = 0;

  const answerUpdates: Prisma.PrismaPromise<unknown>[] = [];

  for (const ans of attempt.answers) {
    if (!assignedSet.has(ans.questionId)) continue;

    const resp = (ans.response ?? {}) as { optionId?: unknown; skipped?: unknown };

    if (resp.skipped === true) {
      skippedCount++;
      answerUpdates.push(
        prisma.attemptAnswer.update({
          where: { id: ans.id },
          data: { isCorrect: null, pointsAwarded: 0 },
        })
      );
      continue;
    }

    if (ans.question.type === "MCQ") {
      const correct = (ans.question.correctAnswer as { optionId?: string })
        ?.optionId;
      const chosen = typeof resp.optionId === "string" ? resp.optionId.trim() : "";

      if (!chosen) {
        skippedCount++;
        answerUpdates.push(
          prisma.attemptAnswer.update({
            where: { id: ans.id },
            data: { isCorrect: null, pointsAwarded: 0 },
          })
        );
        continue;
      }

      const isCorrect = Boolean(correct && correct === chosen);
      let pointsAwarded = 0;

      if (isCorrect) {
        correctCount++;
        pointsAwarded = ans.question.points;
      } else {
        wrongCount++;
        const penaltyRatio = resolvePenaltyRatio(
          negativeMarkingMode,
          ans.question.payload
        );
        pointsAwarded =
          penaltyRatio > 0
            ? -Number((ans.question.points * penaltyRatio).toFixed(2))
            : 0;
      }

      earnedScore += pointsAwarded;

      answerUpdates.push(
        prisma.attemptAnswer.update({
          where: { id: ans.id },
          data: { isCorrect, pointsAwarded },
        })
      );
    } else if (ans.question.type === "ESSAY") {
      hasManualEssay = true;
      essayCount++;
    }
  }

  if (answerUpdates.length > 0) {
    await prisma.$transaction(answerUpdates);
  }

  // Floor final grade at 0 and round cleanly to 2 decimal places
  const finalScore = Math.max(0, Number(earnedScore.toFixed(2)));
  const unansweredCount = Math.max(
    0,
    assignedIds.length - (correctCount + wrongCount + skippedCount + essayCount)
  );

  const resolvedStatus: AttemptStatus =
    finalStatus === "TERMINATED"
      ? "TERMINATED"
      : hasManualEssay
        ? "PENDING_REVIEW"
        : "SUBMITTED";

  const updated = await prisma.attempt.update({
    where: { id: attemptId },
    data: {
      status: resolvedStatus,
      score: finalScore,
      maxScore,
      submittedAt: new Date(),
    },
  });

  return {
    ...updated,
    correctCount,
    wrongCount,
    skippedCount,
    unansweredCount,
  };
}