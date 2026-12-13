import { AttemptStatus } from "@prisma/client";
import { prisma } from "./prisma";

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

  let earnedScore = 0;
  let hasManualEssay = false;
  const maxScore = attempt.quiz.questions.reduce(
    (sum, q) => sum + q.question.points,
    0
  );

  for (const ans of attempt.answers) {
    if (ans.question.type === "MCQ") {
      const correct = (ans.question.correctAnswer as { optionId: string })
        .optionId;
      const chosen = (ans.response as { optionId: string }).optionId;
      const isCorrect = correct === chosen;
      const pointsAwarded = isCorrect ? ans.question.points : 0;
      earnedScore += pointsAwarded;

      await prisma.attemptAnswer.update({
        where: { id: ans.id },
        data: { isCorrect, pointsAwarded },
      });
    } else if (ans.question.type === "ESSAY") {
      hasManualEssay = true;
    }
  }

  const resolvedStatus: AttemptStatus =
    finalStatus === "TERMINATED"
      ? "TERMINATED"
      : hasManualEssay
        ? "PENDING_REVIEW"
        : "SUBMITTED";

  return prisma.attempt.update({
    where: { id: attemptId },
    data: {
      status: resolvedStatus,
      score: earnedScore,
      maxScore,
      submittedAt: new Date(),
    },
  });
}