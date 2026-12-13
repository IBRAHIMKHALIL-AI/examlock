import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";

function isAuthorized(req: Request) {
  return req.headers.get("x-admin-secret") === process.env.ADMIN_SECRET;
}

function sanitizeFilename(name: string) {
  return name
    .replace(/[^a-zA-Z0-9_\-\s]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 60);
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

  const quiz = await prisma.quiz.findUnique({
    where: { id },
    include: {
      questions: { include: { question: { select: { points: true } } } },
      attempts: {
        orderBy: { startedAt: "asc" },
        include: { violations: true },
      },
    },
  });

  if (!quiz) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  const totalQuizMarks = quiz.questions.reduce(
    (sum, item) => sum + item.question.points,
    0
  );

  const rows = quiz.attempts.map((att, idx) => {
    const maxScore = att.maxScore ?? totalQuizMarks;
    const score = att.score ?? 0;
    const pct = maxScore > 0 ? Number(((score / maxScore) * 100).toFixed(1)) : 0;

    // Summarize violations by type (e.g., "TAB_SWITCH (2), PRINT_SCREEN (1)")
    const counts: Record<string, number> = {};
    for (const v of att.violations) {
      counts[v.type] = (counts[v.type] ?? 0) + 1;
    }
    const violationSummary =
      Object.keys(counts).length === 0
        ? "Clean"
        : Object.entries(counts)
            .map(([type, count]) => `${type} (${count})`)
            .join(", ");

    return {
      "#": idx + 1,
      "Quiz Name": quiz.title,
      "Access Code": quiz.accessCode,
      "Student Name": att.studentName,
      "Student ID": att.studentIdentifier,
      Status: att.status,
      "Student Mark": score,
      "Total Marks": maxScore,
      "Percentage (%)": pct,
      "Trust Score (%)": att.trustScore,
      "Total Violations": att.violationCount,
      "Violation Details": violationSummary,
      "Started At (UTC)": att.startedAt.toISOString().replace("T", " ").slice(0, 19),
      "Submitted At (UTC)": att.submittedAt
        ? att.submittedAt.toISOString().replace("T", " ").slice(0, 19)
        : "Not Submitted",
    };
  });

  // Ensure headers still export cleanly even if 0 students have taken the quiz yet
  const exportRows =
    rows.length > 0
      ? rows
      : [
          {
            "#": "",
            "Quiz Name": quiz.title,
            "Access Code": quiz.accessCode,
            "Student Name": "No attempts recorded yet",
            "Student ID": "",
            Status: "",
            "Student Mark": "",
            "Total Marks": totalQuizMarks,
            "Percentage (%)": "",
            "Trust Score (%)": "",
            "Total Violations": "",
            "Violation Details": "",
            "Started At (UTC)": "",
            "Submitted At (UTC)": "",
          },
        ];

  const baseName = `${sanitizeFilename(quiz.title)}_${quiz.accessCode}_Marks`;

  if (format === "csv") {
    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const csvContent = "\uFEFF" + XLSX.utils.sheet_to_csv(worksheet);

    return new Response(csvContent, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseName}.csv"`,
      },
    });
  }

  // Build multi-sheet Excel (.xlsx) workbook
  const workbook = XLSX.utils.book_new();

  const marksSheet = XLSX.utils.json_to_sheet(exportRows);
  marksSheet["!cols"] = [
    { wch: 5 },  // #
    { wch: 36 }, // Quiz Name
    { wch: 15 }, // Access Code
    { wch: 24 }, // Student Name
    { wch: 18 }, // Student ID
    { wch: 15 }, // Status
    { wch: 14 }, // Student Mark
    { wch: 13 }, // Total Marks
    { wch: 15 }, // Percentage
    { wch: 16 }, // Trust Score
    { wch: 16 }, // Total Violations
    { wch: 32 }, // Violation Details
    { wch: 21 }, // Started At
    { wch: 21 }, // Submitted At
  ];
  XLSX.utils.book_append_sheet(workbook, marksSheet, "Student Marks");

  const completedAttempts = quiz.attempts.filter((a) => a.score !== null);
  const scores = completedAttempts.map((a) => a.score ?? 0);
  const avgMark =
    scores.length > 0
      ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2))
      : 0;
  const maxAchieved = scores.length > 0 ? Math.max(...scores) : 0;
  const minAchieved = scores.length > 0 ? Math.min(...scores) : 0;
  const avgTrust =
    quiz.attempts.length > 0
      ? Number(
          (
            quiz.attempts.reduce((sum, a) => sum + a.trustScore, 0) /
            quiz.attempts.length
          ).toFixed(1)
        )
      : 100;

  const summaryRows = [
    { Metric: "Quiz Name", Value: quiz.title },
    { Metric: "Access Code", Value: quiz.accessCode },
    { Metric: "Total Possible Marks", Value: totalQuizMarks },
    { Metric: "Total Student Attempts", Value: quiz.attempts.length },
    { Metric: "Graded Submissions", Value: completedAttempts.length },
    {
      Metric: "Terminated (Cheating Strikes)",
      Value: quiz.attempts.filter((a) => a.status === "TERMINATED").length,
    },
    { Metric: "Average Student Mark", Value: avgMark },
    { Metric: "Highest Mark", Value: maxAchieved },
    { Metric: "Lowest Mark", Value: minAchieved },
    { Metric: "Average Trust Score (%)", Value: avgTrust },
    { Metric: "Exported At (UTC)", Value: new Date().toISOString().replace("T", " ").slice(0, 19) },
  ];

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet["!cols"] = [{ wch: 30 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Quiz Summary");

  const xlsxBuffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new Response(xlsxBuffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
    },
  });
}