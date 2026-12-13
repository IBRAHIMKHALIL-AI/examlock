import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const CreateQuestionSchema = z.object({
  subject: z.string().min(1),
  type: z.enum(["MCQ", "ESSAY"]).default("MCQ"),
  prompt: z.string().min(1),
  payload: z.any(),
  correctAnswer: z.any(),
  points: z.number().int().min(1).default(1),
});

function isAuthorized(req: Request) {
  return req.headers.get("x-admin-secret") === process.env.ADMIN_SECRET;
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const subject = searchParams.get("subject");

  const questions = await prisma.question.findMany({
    where: subject && subject !== "ALL" ? { subject } : undefined,
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ questions });
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = CreateQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const question = await prisma.question.create({
    data: {
      instructorId: "inst_default",
      subject: parsed.data.subject,
      type: parsed.data.type,
      prompt: parsed.data.prompt,
      payload: parsed.data.payload ?? [],
      correctAnswer: parsed.data.correctAnswer ?? {},
      points: parsed.data.points,
    },
  });

  return NextResponse.json({ question }, { status: 201 });
}

export async function DELETE(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing question id" }, { status: 400 });
  }

  await prisma.question.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}