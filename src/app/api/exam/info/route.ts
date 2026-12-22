import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code")?.trim().toUpperCase() ?? "";

  if (!code || code.length > 64) {
    return NextResponse.json(
      { error: "Invalid exam code" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const quiz = await prisma.quiz.findUnique({
    where: { accessCode: code, isActive: true },
    select: {
      title: true,
      description: true,
      timeLimitSec: true,
      perQuestionSec: true,
      securityConfig: true,
      _count: { select: { questions: true } },
    },
  });

  if (!quiz || quiz._count.questions === 0) {
    return NextResponse.json(
      { error: "Invalid or inactive exam code" },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const config = (quiz.securityConfig ?? {}) as Record<string, unknown>;
  const drawCountRaw = Number(config.drawCount);
  const questionCount =
    Number.isInteger(drawCountRaw) &&
    drawCountRaw > 0 &&
    drawCountRaw < quiz._count.questions
      ? drawCountRaw
      : quiz._count.questions;

  const hasAllowlist =
    Array.isArray(config.allowedStudentIds) && config.allowedStudentIds.length > 0;

  return NextResponse.json(
    {
      title: quiz.title,
      description: quiz.description,
      timeLimitSec: quiz.timeLimitSec,
      perQuestionSec: quiz.perQuestionSec,
      questionCount,
      negativeMarking:
        typeof config.negativeMarking === "string"
          ? config.negativeMarking
          : "none",
      blockMobile: config.blockMobile === true,
      requireFullscreen: config.requireFullscreen !== false,
      maxStrikes: Number(config.maxStrikes) || 3,
      hasAllowlist,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}