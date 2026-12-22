import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { isAdminAuthenticated } from "@/lib/adminAuth";

function sanitizeFilename(name: string) {
  return name
    .replace(/[^a-zA-Z0-9_\-\s]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 60);
}

function formatDuration(totalSec: number) {
  const safe = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function compactText(text: string, maxLen: number) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > maxLen ? `${flat.slice(0, maxLen - 3)}...` : flat;
}

function formatNegativeMarkingLabel(mode: unknown): string {
  if (mode === "0.25" || mode === 0.25) return "-0.25x per wrong answer";
  if (mode === "0.33" || mode === 0.33) return "-0.33x per wrong answer";
  if (mode === "0.5" || mode === "0.50" || mode === 0.5) return "-0.50x per wrong answer";
  if (mode === "auto") return "Auto (1 / (choices - 1))";
  return "Off";
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const format = new URL(req.url).searchParams.get("format") === "csv" ? "csv" : "xlsx";

  const quiz = await prisma.quiz.findUnique({
    where: { id },
    include: {
      questions: {
        orderBy: { sortOrder: "asc" },
        include: {
          question: {
            select: { id: true, type: true, prompt: true, points: true, payload: true },
          },
        },
      },
      attempts: {
        orderBy: { startedAt: "asc" },
        include: {
          violations: true,
          answers: { select: { questionId: true, isCorrect: true, response: true, answeredAt: true } },
        },
      },
    },
  });

  if (!quiz) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  const config = (quiz.securityConfig ?? {}) as Record<string, unknown>;
  const totalQuizMarks = quiz.questions.reduce((sum, item) => sum + item.question.points, 0);

  const rows = quiz.attempts.map((att, idx) => {
    const maxScore = att.maxScore ?? totalQuizMarks;
    const score = att.score ?? 0;
    const pct = maxScore > 0 ? Number(((score / maxScore) * 100).toFixed(1)) : 0;

    const correctCount = att.answers.filter((a) => a.isCorrect === true).length;
    const wrongCount = att.answers.filter((a) => a.isCorrect === false).length;
    const skippedCount = att.answers.filter(
      (a) =>
        a.isCorrect === null &&
        (a.response as { skipped?: unknown } | null)?.skipped === true
    ).length;
    const attemptedCount = correctCount + wrongCount;
    const accuracyPct =
      attemptedCount > 0 ? Number(((correctCount / attemptedCount) * 100).toFixed(1)) : 0;

    const sortedAns = [...att.answers].sort(
      (a, b) => a.answeredAt.getTime() - b.answeredAt.getTime()
    );
    let sumDeltaSec = 0;
    let fastCorrectCount = 0;
    let prevMs = att.startedAt.getTime();
    for (const ans of sortedAns) {
      const curMs = ans.answeredAt.getTime();
      const deltaSec = Math.max(0, (curMs - prevMs) / 1000);
      sumDeltaSec += deltaSec;
      if (ans.isCorrect === true && deltaSec < 3) fastCorrectCount++;
      prevMs = curMs;
    }
    const endMs = att.submittedAt
      ? att.submittedAt.getTime()
      : sortedAns.length > 0
        ? sortedAns[sortedAns.length - 1].answeredAt.getTime()
        : att.startedAt.getTime();
    const durationStr = formatDuration((endMs - att.startedAt.getTime()) / 1000);
    const avgSecPerQ =
      sortedAns.length > 0 ? Number((sumDeltaSec / sortedAns.length).toFixed(1)) : 0;
    const speedFlag =
      sortedAns.length === 0
        ? "N/A"
        : fastCorrectCount >= 2 || (fastCorrectCount >= 1 && avgSecPerQ < 4)
          ? "FLAGGED (Rapid Answers)"
          : "Normal";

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
      Correct: correctCount,
      Wrong: wrongCount,
      Skipped: skippedCount,
      "Attempted Accuracy (%)": accuracyPct,
      "Duration (mm:ss)": durationStr,
      "Avg Sec / Q": avgSecPerQ,
      "Fast Correct (<3s)": fastCorrectCount,
      "Speed Flag": speedFlag,
      "Trust Score (%)": att.trustScore,
      "Total Violations": att.violationCount,
      "Violation Details": violationSummary,
      "Started At (UTC)": att.startedAt.toISOString().replace("T", " ").slice(0, 19),
      "Submitted At (UTC)": att.submittedAt
        ? att.submittedAt.toISOString().replace("T", " ").slice(0, 19)
        : "Not Submitted",
    };
  });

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
            Correct: "",
            Wrong: "",
            Skipped: "",
            "Attempted Accuracy (%)": "",
            "Duration (mm:ss)": "",
            "Avg Sec / Q": "",
            "Fast Correct (<3s)": "",
            "Speed Flag": "",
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

  const workbook = XLSX.utils.book_new();

  // Sheet 1: Student Marks
  const marksSheet = XLSX.utils.json_to_sheet(exportRows);
  marksSheet["!cols"] = [
    { wch: 5 },
    { wch: 34 },
    { wch: 15 },
    { wch: 24 },
    { wch: 18 },
    { wch: 15 },
    { wch: 14 },
    { wch: 13 },
    { wch: 15 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 22 },
    { wch: 16 },
    { wch: 13 },
    { wch: 18 },
    { wch: 24 },
    { wch: 16 },
    { wch: 16 },
    { wch: 32 },
    { wch: 21 },
    { wch: 21 },
  ];
  XLSX.utils.book_append_sheet(workbook, marksSheet, "Student Marks");

  // Sheet 2: Quiz Summary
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

  const drawCountNum = Number(config.drawCount);
  const poolSummary =
    Number.isInteger(drawCountNum) &&
    drawCountNum > 0 &&
    drawCountNum < quiz.questions.length
      ? `${drawCountNum} drawn from ${quiz.questions.length} pool`
      : `All ${quiz.questions.length} questions`;

  const summaryRows = [
    { Metric: "Quiz Name", Value: quiz.title },
    { Metric: "Access Code", Value: quiz.accessCode },
    { Metric: "Negative Marking", Value: formatNegativeMarkingLabel(config.negativeMarking) },
    { Metric: "Hide Score on Receipt", Value: config.hideScore === true ? "Yes" : "No" },
    { Metric: "Question Pool Mode", Value: poolSummary },
    { Metric: "Total Pool Marks", Value: totalQuizMarks },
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
    {
      Metric: "Exported At (UTC)",
      Value: new Date().toISOString().replace("T", " ").slice(0, 19),
    },
  ];

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet["!cols"] = [{ wch: 30 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Quiz Summary");

  // Sheet 3: Question Analytics (computed over finalized attempts only)
  const finalizedAttempts = quiz.attempts.filter((a) => a.status !== "IN_PROGRESS");
  const qTimeTotals = new Map<string, { sum: number; count: number }>();
  for (const att of finalizedAttempts) {
    const sorted = [...att.answers].sort(
      (a, b) => a.answeredAt.getTime() - b.answeredAt.getTime()
    );
    let prevMs = att.startedAt.getTime();
    for (const ans of sorted) {
      const curMs = ans.answeredAt.getTime();
      const deltaSec = Math.max(0, (curMs - prevMs) / 1000);
      const entry = qTimeTotals.get(ans.questionId) ?? { sum: 0, count: 0 };
      entry.sum += deltaSec;
      entry.count++;
      qTimeTotals.set(ans.questionId, entry);
      prevMs = curMs;
    }
  }
  const attemptAnswerMaps = finalizedAttempts.map((att) => ({
    orderSet: att.questionOrder.length > 0 ? new Set(att.questionOrder) : null,
    answersByQ: new Map(att.answers.map((ans) => [ans.questionId, ans])),
  }));

  const analyticsRows = quiz.questions.map((item, idx) => {
    const q = item.question;
    const optionTextById = new Map<string, string>();
    if (Array.isArray(q.payload)) {
      for (const rawOpt of q.payload) {
        const opt = rawOpt as { id?: unknown; text?: unknown } | null;
        if (typeof opt?.id === "string" && typeof opt?.text === "string") {
          optionTextById.set(opt.id, opt.text);
        }
      }
    }

    let timesDealt = 0;
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    let unreached = 0;
    const wrongOptionCounts = new Map<string, number>();

    for (const att of attemptAnswerMaps) {
      if (att.orderSet && !att.orderSet.has(q.id)) continue;
      timesDealt++;

      const ans = att.answersByQ.get(q.id);
      if (!ans) {
        unreached++;
        continue;
      }

      const resp = (ans.response ?? {}) as { optionId?: unknown; skipped?: unknown };
      if (ans.isCorrect === true) {
        correct++;
      } else if (ans.isCorrect === false) {
        wrong++;
        if (typeof resp.optionId === "string" && resp.optionId) {
          wrongOptionCounts.set(
            resp.optionId,
            (wrongOptionCounts.get(resp.optionId) ?? 0) + 1
          );
        }
      } else if (resp.skipped === true) {
        skipped++;
      } else if (q.type !== "ESSAY") {
        skipped++;
      }
    }

    const passRate =
      timesDealt > 0 ? Number(((correct / timesDealt) * 100).toFixed(1)) : 0;
    const wrongRate =
      timesDealt > 0 ? Number(((wrong / timesDealt) * 100).toFixed(1)) : 0;
    const skipRate =
      timesDealt > 0 ? Number(((skipped / timesDealt) * 100).toFixed(1)) : 0;

    let topDistractor = "None";
    if (wrongOptionCounts.size > 0) {
      const [topId, topCount] = Array.from(wrongOptionCounts.entries()).sort(
        (a, b) => b[1] - a[1]
      )[0];
      const label = compactText(optionTextById.get(topId) ?? topId, 46);
      const share = wrong > 0 ? Math.round((topCount / wrong) * 100) : 0;
      topDistractor = `${label} (${topCount}x / ${share}%)`;
    }

    const diagnostic =
      timesDealt === 0
        ? "No finalized data"
        : q.type === "ESSAY"
          ? "Manual review"
          : passRate < 20
            ? "Check key / Very hard"
            : passRate < 50
              ? "Hard"
              : passRate <= 85
                ? "Balanced"
                : "Easy";

    return {
      "Q#": idx + 1,
      Type: q.type,
      Points: q.points,
      "Question Prompt": compactText(q.prompt, 110),
      "Times Dealt": timesDealt,
      Correct: correct,
      Wrong: wrong,
      Skipped: skipped,
      Unreached: unreached,
      "Pass Rate (%)": passRate,
      "Wrong Rate (%)": wrongRate,
      "Skip Rate (%)": skipRate,
      "Avg Sec / Q": (() => {
        const t = qTimeTotals.get(q.id);
        return t && t.count > 0 ? Number((t.sum / t.count).toFixed(1)) : 0;
      })(),
      "Top Wrong Distractor": topDistractor,
      Diagnostic: diagnostic,
    };
  });

  const analyticsSheet = XLSX.utils.json_to_sheet(
    analyticsRows.length > 0
      ? analyticsRows
      : [{ "Q#": "", "Question Prompt": "No questions attached to this quiz" }]
  );
  analyticsSheet["!cols"] = [
    { wch: 5 },
    { wch: 8 },
    { wch: 8 },
    { wch: 52 },
    { wch: 12 },
    { wch: 9 },
    { wch: 9 },
    { wch: 9 },
    { wch: 11 },
    { wch: 14 },
    { wch: 15 },
    { wch: 14 },
    { wch: 13 },
    { wch: 36 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(workbook, analyticsSheet, "Question Analytics");

  const xlsxBuffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new Response(xlsxBuffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
    },
  });
}