import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { gradeAndFinalizeAttempt } from "@/lib/grader";

function tokensMatch(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const cookieStore = await cookies();
  const token = cookieStore.get(`exam_session_${id}`)?.value;

  if (!token) {
    return NextResponse.json({ error: "Unauthorized session" }, { status: 401 });
  }

  const attempt = await prisma.attempt.findUnique({ where: { id } });
  if (!attempt || !tokensMatch(token, attempt.sessionToken)) {
    return NextResponse.json({ error: "Unauthorized session" }, { status: 401 });
  }

  const graded = await gradeAndFinalizeAttempt(id, "SUBMITTED");
  if (!graded) {
    return NextResponse.json({ error: "Attempt already closed" }, { status: 409 });
  }

  const res = NextResponse.json(
    {
      status: graded.status,
      score: graded.score,
      maxScore: graded.maxScore,
      trustScore: graded.trustScore,
      violationCount: graded.violationCount,
      correctCount: graded.correctCount,
      wrongCount: graded.wrongCount,
      skippedCount: graded.skippedCount,
      unansweredCount: graded.unansweredCount,
    },
    { headers: { "Cache-Control": "no-store" } }
  );

  // Wipe the session cookie on completion to protect shared lab PCs
  res.cookies.set(`exam_session_${id}`, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });

  return res;
}