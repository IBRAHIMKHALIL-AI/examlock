import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { gradeAndFinalizeAttempt } from "@/lib/grader";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const cookieStore = await cookies();
  const token = cookieStore.get(`exam_session_${id}`)?.value;

  const attempt = await prisma.attempt.findUnique({ where: { id } });
  if (!attempt || attempt.sessionToken !== token) {
    return NextResponse.json({ error: "Unauthorized session" }, { status: 401 });
  }

  const graded = await gradeAndFinalizeAttempt(id, "SUBMITTED");
  if (!graded) {
    return NextResponse.json({ error: "Attempt already closed" }, { status: 409 });
  }

  return NextResponse.json({
    status: graded.status,
    score: graded.score,
    maxScore: graded.maxScore,
    trustScore: graded.trustScore,
    violationCount: graded.violationCount,
  });
}