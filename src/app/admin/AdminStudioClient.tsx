"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ShieldCheck,
  Plus,
  Trash2,
  ClipboardList,
  Sliders,
  Activity,
  Lock,
  Copy,
  Check,
  AlertTriangle,
  Upload,
  FileSpreadsheet,
  Download,
  LogOut,
  Unlock,
  RotateCcw,
  Ban,
  RefreshCw,
  CopyPlus,
  Clock,
} from "lucide-react";

interface McqOption {
  id: string;
  text: string;
}

interface QuestionItem {
  id: string;
  subject: string;
  type: "MCQ" | "ESSAY";
  prompt: string;
  payload: McqOption[];
  correctAnswer: { optionId?: string };
  points: number;
}

interface ViolationRecord {
  id: string;
  type: string;
  occurredAt: string;
}

interface AttemptRecord {
  id: string;
  studentName: string;
  studentIdentifier: string;
  status: string;
  score: number | null;
  maxScore: number | null;
  trustScore: number;
  violationCount: number;
  startedAt: string;
  violations: ViolationRecord[];
}

interface QuizRecord {
  id: string;
  accessCode: string;
  title: string;
  isActive: boolean;
  timeLimitSec: number;
  securityConfig?: Record<string, unknown>;
  perQuestionSec: number | null;
  _count: { questions: number; attempts: number };
  attempts: AttemptRecord[];
}

const SAMPLE_BANK_ONLY_JSON = JSON.stringify(
  {
    subject: "Python Programming",
    questions: [
      {
        prompt: "Which built-in Python data type is immutable?",
        options: [
          { id: "a", text: "list" },
          { id: "b", text: "dict" },
          { id: "c", text: "tuple" },
          { id: "d", text: "set" },
        ],
        correctOptionId: "c",
        points: 2,
      },
    ],
  },
  null,
  2
);

const SAMPLE_BULK_JSON = JSON.stringify(
  {
    subject: "Python Programming",
    quiz: {
      title: "Python Basics Assessment",
      accessCode: "PY101-QUIZ",
      description: "Covers data structures, mutability, and complexity",
      timeLimitMin: 20,
      securityConfig: {
        maxStrikes: 3,
        requireFullscreen: true,
        canvasRendering: true,
        dynamicWatermark: true,
        shuffleQuestions: true,
        shuffleOptions: true,
      },
    },
    questions: [
      {
        prompt: "Which built-in Python data type is immutable?",
        options: [
          { id: "a", text: "list" },
          { id: "b", text: "dict" },
          { id: "c", text: "tuple" },
          { id: "d", text: "set" },
        ],
        correctOptionId: "c",
        points: 2,
      },
      {
        prompt: "What is the average time complexity of a dictionary key lookup in Python?",
        options: [
          { id: "a", text: "O(1)" },
          { id: "b", text: "O(log n)" },
          { id: "c", text: "O(n)" },
          { id: "d", text: "O(n log n)" },
        ],
        correctOptionId: "a",
        points: 2,
      },
    ],
  },
  null,
  2
);

export default function AdminStudioPage() {
  const [adminUsername, setAdminUsername] = useState("");
  const [adminSecret, setAdminSecret] = useState("");
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [unlocked, setUnlocked] = useState(true); useEffect(() => { if (!unlocked) window.location.reload(); }, [unlocked]);
  const [unlocking, setUnlocking] = useState(false);
  const [authError, setAuthError] = useState("");
  const [activeTab, setActiveTab] = useState<"bank" | "import" | "builder" | "logs">(
    "bank"
  );

  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [refreshingLogs, setRefreshingLogs] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");

  // New Question Form State
  const [subject, setSubject] = useState("Computer Science");
  const [questionType, setQuestionType] = useState<"MCQ" | "ESSAY">("MCQ");
  const [prompt, setPrompt] = useState("");
  const [points, setPoints] = useState(1);
  const [options, setOptions] = useState<McqOption[]>([
    { id: "a", text: "" },
    { id: "b", text: "" },
    { id: "c", text: "" },
    { id: "d", text: "" },
  ]);
  const [correctOptionId, setCorrectOptionId] = useState("a");
  const [savingQuestion, setSavingQuestion] = useState(false);

  // Bulk JSON Import State
  const [bulkJsonText, setBulkJsonText] = useState("");
  const [importingJson, setImportingJson] = useState(false);
  const [importMode, setImportMode] = useState<"bank" | "publish">("publish");
  const [importFeedback, setImportFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Quiz Builder State
  const [quizTitle, setQuizTitle] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [timeLimitMin, setTimeLimitMin] = useState(15);
  const [perQuestionSec, setPerQuestionSec] = useState<string>("");
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [maxStrikes, setMaxStrikes] = useState(3);
  const [requireFullscreen, setRequireFullscreen] = useState(true);
  const [canvasRendering, setCanvasRendering] = useState(true);
  const [dynamicWatermark, setDynamicWatermark] = useState(true);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [blockMobile, setBlockMobile] = useState(true);
  const [hideScore, setHideScore] = useState(false);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [negativeMarking, setNegativeMarking] = useState<
  "none" | "0.25" | "0.33" | "0.5" | "auto"
>("none");
  const [drawCount, setDrawCount] = useState("");
  const [allowlistText, setAllowlistText] = useState("");
  const [builderSubject, setBuilderSubject] = useState("ALL");
  const [builderSearch, setBuilderSearch] = useState("");

  const loadData = useCallback(async () => {
    try {
      const [qRes, quizRes] = await Promise.all([
        fetch("/api/admin/questions"),
        fetch("/api/admin/quizzes"),
      ]);

      if (qRes.status === 401 || quizRes.status === 401) {
        setUnlocked(false);
        return;
      }

      if (!qRes.ok || !quizRes.ok) {
        setAuthError(
          `Server error (${qRes.status}/${quizRes.status}). Check database logs.`
        );
        setUnlocked(false);
        return;
      }

      const qData = await qRes.json();
      const quizData = await quizRes.json();
      setQuestions(qData.questions ?? []);
      setQuizzes(quizData.quizzes ?? []);
      setLastSyncedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      setAuthError("");
      setUnlocked(true);
    } catch {
      setAuthError("Network error while connecting to Admin API.");
      setUnlocked(false);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  const handleManualRefresh = useCallback(async () => {
    setRefreshingLogs(true);
    try {
      await loadData();
    } finally {
      setRefreshingLogs(false);
    }
  }, [loadData]);

  useEffect(() => {
    if (!unlocked || !autoRefresh || activeTab !== "logs") return;
    const timer = setInterval(() => {
      void loadData();
    }, 10000);
    return () => clearInterval(timer);
  }, [activeTab, autoRefresh, loadData, unlocked]);

  const handleToggleQuizActive = async (quiz: QuizRecord) => {
    setBusyAction("toggle-" + quiz.id);
    try {
      const res = await fetch("/api/admin/quizzes/" + quiz.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !quiz.isActive }),
      });
      if (res.status === 401) { setUnlocked(false); return; }
      if (!res.ok) { alert("Failed to update quiz status."); return; }
      await loadData();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteQuiz = async (quiz: QuizRecord) => {
    if (!window.confirm(`Delete "${quiz.title}" (${quiz.accessCode}) and ALL ${quiz._count.attempts} attempt(s)? This cannot be undone.`)) return;
    setBusyAction("del-quiz-" + quiz.id);
    try {
      const res = await fetch("/api/admin/quizzes/" + quiz.id, { method: "DELETE" });
      if (res.status === 401) { setUnlocked(false); return; }
      if (!res.ok) { alert("Failed to delete quiz."); return; }
      await loadData();
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetAttempt = async (quiz: QuizRecord, att: AttemptRecord) => {
    if (!window.confirm(`Reset attempt for ${att.studentName} (${att.studentIdentifier})? Their recorded attempt will be deleted so they can retake.`)) return;
    setBusyAction("reset-" + att.id);
    try {
      const res = await fetch(`/api/admin/quizzes/${quiz.id}?attemptId=${encodeURIComponent(att.id)}`, { method: "DELETE" });
      if (res.status === 401) { setUnlocked(false); return; }
      if (!res.ok) { alert("Failed to reset attempt."); return; }
      await loadData();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDuplicateQuiz = async (quiz: QuizRecord) => {
    const suggestedCode = quiz.accessCode + "-S2";
    const newCode = window.prompt("New Access Code for duplicated section:", suggestedCode);
    if (!newCode || !newCode.trim()) return;
    const newTitle = window.prompt("New Quiz Title:", quiz.title + " (Section 2)");
    if (!newTitle || !newTitle.trim()) return;

    setBusyAction("clone-" + quiz.id);
    try {
      const res = await fetch("/api/admin/quizzes/" + quiz.id, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessCode: newCode.trim().toUpperCase(),
          title: newTitle.trim(),
        }),
      });
      if (res.status === 401) { setUnlocked(false); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { alert(data.error ?? "Failed to duplicate quiz."); return; }
      await loadData();
    } finally {
      setBusyAction(null);
    }
  };

  const handleExtendAttempt = async (quiz: QuizRecord, att: AttemptRecord, extraMinutes = 5) => {
    if (!window.confirm(`Add +${extraMinutes} minutes to ${att.studentName}'s (${att.studentIdentifier}) active exam timer?`)) return;
    setBusyAction("ext-" + att.id);
    try {
      const res = await fetch("/api/admin/quizzes/" + quiz.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extendAttemptId: att.id, extraMinutes }),
      });
      if (res.status === 401) { setUnlocked(false); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { alert(data.error ?? "Failed to extend timer."); return; }
      await loadData();
    } finally {
      setBusyAction(null);
    }
  };

  const handleTerminateAttempt = async (quiz: QuizRecord, att: AttemptRecord) => {
    if (!window.confirm(`Force-terminate live exam for ${att.studentName} (${att.studentIdentifier})? Their session will lock immediately.`)) return;
    setBusyAction("term-" + att.id);
    try {
      const res = await fetch("/api/admin/quizzes/" + quiz.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ terminateAttemptId: att.id }),
      });
      if (res.status === 401) { setUnlocked(false); return; }
      if (!res.ok) { alert("Failed to terminate attempt."); return; }
      await loadData();
    } finally {
      setBusyAction(null);
    }
  };

  useEffect(() => {
    // Remove any legacy secret saved in sessionStorage from older builds
    sessionStorage.removeItem("examlock_admin_secret");
    void loadData();
  }, [loadData]);

  const handleUnlock = async (e: React.FormEvent) => {
  e.preventDefault();
  setAuthError("");
  setUnlocking(true);

  try {
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: adminUsername.trim(),
        secret: adminSecret.trim(),
      }),
    });

    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setAuthError(data.error ?? "Authentication failed.");
      return;
    }

    setAdminUsername("");
    setAdminSecret("");
    await loadData();
  } finally {
    setUnlocking(false);
  }
};

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    setUnlocked(false);
    setQuestions([]);
    setQuizzes([]);
    setAuthError("");
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (questionType !== "MCQ") return;
    if (options.some((o) => !o.text.trim())) {
      alert("Please fill in all 4 MCQ options.");
      return;
    }

    setSavingQuestion(true);
    try {
      const res = await fetch("/api/admin/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: subject.trim(),
          type: "MCQ",
          prompt: prompt.trim(),
          payload: options.map((o) => ({ id: o.id, text: o.text.trim() })),
          correctAnswer: { optionId: correctOptionId },
          points: Number(points) || 1,
        }),
      });

      if (res.status === 401) {
        setUnlocked(false);
        return;
      }

      if (res.ok) {
        setPrompt("");
        setOptions([
          { id: "a", text: "" },
          { id: "b", text: "" },
          { id: "c", text: "" },
          { id: "d", text: "" },
        ]);
        await loadData();
      }
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleBulkFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      setBulkJsonText(String(event.target?.result ?? ""));
      setImportFeedback(null);
    };
    reader.readAsText(file);
  };

  const runBulkImport = async (mode: "bank" | "publish") => {
if (!bulkJsonText.trim()) return;

setImportingJson(true);
setImportMode(mode);
setImportFeedback(null);

try {
  const parsedPayload = JSON.parse(bulkJsonText) as Record<string, unknown>;
  const payload =
    mode === "bank"
      ? { ...parsedPayload, quiz: undefined, publishQuiz: false }
      : { ...parsedPayload, publishQuiz: true };

  const res = await fetch("/api/admin/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (res.status === 401) {
    setUnlocked(false);
    return;
  }

  const rawResponse = await res.text();
  let data: {
    error?: string;
    importedCount?: number;
    quiz?: { title: string; accessCode: string } | null;
  } = {};

  if (rawResponse) {
    try {
      data = JSON.parse(rawResponse);
    } catch {
      setImportFeedback({
        ok: false,
        message: `Server returned non-JSON response (HTTP ${res.status}). Check logs.`,
      });
      return;
    }
  }

  if (!res.ok) {
    setImportFeedback({
      ok: false,
      message: data.error ?? `Import failed with HTTP ${res.status}.`,
    });
    return;
  }

  const quizMsg = data.quiz
    ? ` and published quiz "${data.quiz.title}" (Access Code: ${data.quiz.accessCode})`
    : " into the Question Bank";

  setImportFeedback({
    ok: true,
    message: `Successfully imported ${data.importedCount ?? 0} questions${quizMsg}.`,
  });
  setBulkJsonText("");
  await loadData();
} catch (err) {
  setImportFeedback({
    ok: false,
    message: err instanceof Error ? err.message : "Invalid JSON payload.",
  });
} finally {
  setImportingJson(false);
}
};

const handleBulkImportSubmit = async (e: React.FormEvent) => {
e.preventDefault();
await runBulkImport("publish");
};

const handleImportBankOnly = async () => {
await runBulkImport("bank");
};;

  const handleDeleteQuestion = async (id: string) => {
    const res = await fetch(`/api/admin/questions?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });

    if (res.status === 401) {
      setUnlocked(false);
      return;
    }

    setSelectedQuestionIds((prev) => prev.filter((item) => item !== id));
    await loadData();
  };

  const toggleQuestionSelection = (id: string) => {
    setSelectedQuestionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedQuestionIds.length === 0) {
      alert("Select at least one question from the bank.");
      return;
    }

    setSavingQuiz(true);
    try {
      const res = await fetch("/api/admin/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: quizTitle.trim(),
          accessCode: accessCode.trim().toUpperCase(),
          timeLimitSec: Math.max(1, Number(timeLimitMin)) * 60,
          perQuestionSec: perQuestionSec ? Number(perQuestionSec) : null,
          questionIds: selectedQuestionIds,
          securityConfig: {
            maxStrikes: Number(maxStrikes),
            requireFullscreen,
            canvasRendering,
            dynamicWatermark,
            shuffleQuestions,
            shuffleOptions,
            blockMobile,
            allowBacktrack: false,
            hideScore,
            negativeMarking,
            drawCount: drawCount.trim() ? Number(drawCount) : null,
            allowedStudentIds: allowlistText
           .split(/[\r\n,;]+/)
           .map((s) => s.trim())
           .filter(Boolean),
          },
        }),
      });

      if (res.status === 401) {
        setUnlocked(false);
        return;
      }

      if (res.ok) {
        setQuizTitle("");
        setAccessCode("");
        setSelectedQuestionIds([]);
        setActiveTab("logs");
        await loadData();
      } else {
        const err = await res.json();
        alert(`Failed to create quiz: ${JSON.stringify(err.error)}`);
      }
    } finally {
      setSavingQuiz(false);
    }
  };

  const handleDownloadGradebook = async (
    quiz: QuizRecord,
    format: "csv" | "xlsx"
  ) => {
    const key = `${quiz.id}-${format}`;
    setExportingKey(key);
    try {
      const res = await fetch(
        `/api/admin/quizzes/${encodeURIComponent(quiz.id)}/export?format=${format}`
      );

      if (res.status === 401) {
        setUnlocked(false);
        return;
      }

      if (!res.ok) {
        alert("Failed to export gradebook.");
        return;
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeTitle = quiz.title
        .replace(/[^a-zA-Z0-9_\-\s]/g, "")
        .trim()
        .replace(/\s+/g, "_");
      link.href = url;
      link.download = `${safeTitle}_${quiz.accessCode}_Marks.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } finally {
      setExportingKey(null);
    }
  };

  const copyExamLink = (code: string) => {
    const url = `${window.location.origin}/exam/${code}`;
    void navigator.clipboard.writeText(url);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  if (checkingAuth) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center p-6 text-sm">
        Verifying instructor session...
      </main>
    );
  }

  if (!unlocked) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <form
          onSubmit={handleUnlock}
          className="max-w-sm w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sky-400 font-semibold">
            <Lock className="w-5 h-5" />
            <span>Instructor Studio Authentication</span>
          </div>
          <p className="text-xs text-slate-400">
            Sign in with your instructor passphrase to establish a secure HttpOnly session.
          </p>
 	  <input
  type="text"
  value={adminUsername}
  onChange={(e) => setAdminUsername(e.target.value)}
  placeholder="Admin Username"
  autoComplete="username"
  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-sky-500"
  required
/>
          <input
            type="password"
            value={adminSecret}
            onChange={(e) => setAdminSecret(e.target.value)}
            placeholder="Enter Admin Passphrase"
            autoComplete="current-password"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-sky-500"
            required
          />
          {authError && <p className="text-xs text-rose-400">{authError}</p>}
          <button
            type="submit"
            disabled={unlocking}
            className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition disabled:opacity-50"
          >
            {unlocking ? "Verifying..." : "Unlock Studio"}
          </button>
        </form>
      </main>
    );
  }

  const subjects = Array.from(new Set(questions.map((q) => q.subject)));
  const filteredQuestions =
    subjectFilter === "ALL"
      ? questions
      : questions.filter((q) => q.subject === subjectFilter);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/70 sticky top-0 z-30 backdrop-blur">
        <div className="max-w-6xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 font-bold text-lg">
            <ShieldCheck className="w-6 h-6 text-sky-400" />
            <span>ExamLock Studio</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <nav className="flex flex-wrap items-center gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => setActiveTab("bank")}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "bank"
                    ? "bg-sky-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                Question Bank ({questions.length})
              </button>
              <button
                onClick={() => setActiveTab("import")}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "import"
                    ? "bg-sky-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Upload className="w-4 h-4" />
                Bulk JSON Import
              </button>
              <button
                onClick={() => setActiveTab("builder")}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "builder"
                    ? "bg-sky-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Sliders className="w-4 h-4" />
                Quiz Builder
              </button>
              <button
                onClick={() => setActiveTab("logs")}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "logs"
                    ? "bg-sky-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Activity className="w-4 h-4" />
                Quizzes & Exports ({quizzes.length})
              </button>
            </nav>

            <button
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-semibold transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6">
        {activeTab === "bank" && (
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateQuestion}
              className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 h-fit"
            >
              <h2 className="text-lg font-bold text-white">Add Question to Bank</h2>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Subject</label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Format Module</label>
                  <select
                    value={questionType}
                    onChange={(e) => setQuestionType(e.target.value as "MCQ" | "ESSAY")}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
                  >
                    <option value="MCQ">Multiple Choice (MCQ)</option>
                    <option value="ESSAY" disabled>
                      Essay / Long Answer (Phase 2)
                    </option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Question Prompt</label>
                <textarea
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Enter the question text..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
                  required
                />
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs text-slate-400">
                  Options (select radio for the correct answer)
                </label>
                {options.map((opt, idx) => (
                  <div key={opt.id} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctOption"
                      checked={correctOptionId === opt.id}
                      onChange={() => setCorrectOptionId(opt.id)}
                      className="accent-sky-400 w-4 h-4"
                    />
                    <span className="text-xs font-mono uppercase text-slate-400 w-4">
                      {opt.id}.
                    </span>
                    <input
                      type="text"
                      value={opt.text}
                      onChange={(e) => {
                        const updated = [...options];
                        updated[idx] = { ...opt, text: e.target.value };
                        setOptions(updated);
                      }}
                      placeholder={`Option ${opt.id.toUpperCase()}`}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-sm"
                      required
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-400">Points:</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={points}
                    onChange={(e) => setPoints(Number(e.target.value))}
                    className="w-16 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingQuestion}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  {savingQuestion ? "Saving..." : "Save to Bank"}
                </button>
              </div>
            </form>

            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">Stored Questions</h2>
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                >
                  <option value="ALL">All Subjects ({questions.length})</option>
                  {subjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {filteredQuestions.length === 0 ? (
                <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
                  No questions in this filter yet. Add one manually or use Bulk JSON Import.
                </div>
              ) : (
                filteredQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 text-xs font-medium">
                            {q.subject}
                          </span>
                          <span className="text-xs font-mono text-slate-500">
                            {q.type} • {q.points} pt{q.points > 1 ? "s" : ""}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-white whitespace-pre-wrap break-words">
                          {q.prompt}
                        </p>
                      </div>
                      <button
                        onClick={() => void handleDeleteQuestion(q.id)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 transition shrink-0"
                        title="Delete question"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-1.5 text-xs">
                      {Array.isArray(q.payload) &&
                        q.payload.map((opt) => {
                          const isCorrect = q.correctAnswer?.optionId === opt.id;
                          return (
                            <div
                              key={opt.id}
                              className={`px-2.5 py-1.5 rounded border whitespace-pre-wrap break-words ${
                                isCorrect
                                  ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"
                                  : "bg-slate-950/60 border-slate-800 text-slate-400"
                              }`}
                            >
                              <span className="font-mono uppercase mr-1.5">{opt.id}.</span>
                              {opt.text}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === "import" && (
          <div className="max-w-3xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">Bulk JSON Quiz & Question Importer</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Upload a <code className="text-slate-200">.json</code> file or paste structured JSON
                  to import questions and optionally publish a ready-to-use exam in one click.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBulkJsonText(SAMPLE_BANK_ONLY_JSON);
                      setImportFeedback(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs text-emerald-400 font-medium transition"
                  >
                    Bank-Only Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkJsonText(SAMPLE_BULK_JSON);
                      setImportFeedback(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs text-sky-400 font-medium transition"
                  >
                    Quiz + Bank Sample
                  </button>
                </div>
            </div>

            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer transition">
                <Upload className="w-4 h-4 text-sky-400" />
                Choose .json File
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleBulkFileUpload}
                  className="hidden"
                />
              </label>
              <span className="text-xs text-slate-500">
                Include the optional <code className="text-slate-300">&quot;quiz&quot;</code> block to
                auto-publish an exam code immediately.
              </span>
            </div>

            <form onSubmit={handleBulkImportSubmit} className="space-y-4">
              <textarea
                rows={16}
                value={bulkJsonText}
                onChange={(e) => setBulkJsonText(e.target.value)}
                placeholder='Paste JSON here (click "Load Sample Template" above to see the exact schema)...'
                className="w-full p-4 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-slate-200 focus:outline-none focus:border-sky-500"
                required
              />

              {importFeedback && (
                <div
                  className={`p-3.5 rounded-xl border text-xs ${
                    importFeedback.ok
                      ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"
                      : "bg-rose-500/10 border-rose-500/40 text-rose-300"
                  }`}
                >
                  {importFeedback.message}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={importingJson}
                  onClick={() => void handleImportBankOnly()}
                  className="w-full py-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-emerald-500/40 text-emerald-300 font-bold text-sm transition disabled:opacity-50"
                >
                  {importingJson && importMode === "bank"
                    ? "Saving to Bank..."
                    : "Import to Bank Only"}
                </button>
                <button
                  type="submit"
                  disabled={importingJson}
                  className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition disabled:opacity-50"
                >
                  {importingJson && importMode === "publish"
                    ? "Importing & Publishing..."
                    : "Import & Publish Quiz"}
                </button>
              </div>
            </form>
          </div>
        )}

        {activeTab === "builder" && (
          <form onSubmit={handleCreateQuiz} className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 h-fit">
              <h2 className="text-lg font-bold text-white">Exam & Lockdown Settings</h2>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Exam Title</label>
                <input
                  type="text"
                  value={quizTitle}
                  onChange={(e) => setQuizTitle(e.target.value)}
                  placeholder="e.g. Midterm Database Assessment"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Access Code</label>
                  <input
                    type="text"
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value)}
                    placeholder="DB-2026"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm font-mono uppercase"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Total Time (Minutes)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={timeLimitMin}
                    onChange={(e) => setTimeLimitMin(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Per-Question Sec (Optional)
                  </label>
                  <input
                    type="number"
                    min={5}
                    value={perQuestionSec}
                    onChange={(e) => setPerQuestionSec(e.target.value)}
                    placeholder="No limit"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Max Violation Strikes
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxStrikes}
                    onChange={(e) => setMaxStrikes(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
                  />
                </div>
              </div>
<div className="grid grid-cols-2 gap-3">
             <div>
               <label className="block text-xs text-slate-400 mb-1">
                 Negative Marking Penalty
               </label>
               <select
                 value={negativeMarking}
                 onChange={(e) =>
                   setNegativeMarking(
                     e.target.value as "none" | "0.25" | "0.33" | "0.5" | "auto"
                   )
                 }
                 className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
               >
                 <option value="none">Off (0 penalty)</option>
                 <option value="0.25">Gentle (-0.25x pts)</option>
                 <option value="0.33">Neutral (-0.33x pts)</option>
                 <option value="0.5">Strict Anti-50/50 (-0.50x pts)</option>
                 <option value="auto">Auto: -1 / (choices - 1)</option>
               </select>
             </div>
             <div>
               <label className="block text-xs text-slate-400 mb-1">
                 Random Pool Draw (Optional)
               </label>
               <input
                 type="number"
                 min={1}
                 max={selectedQuestionIds.length || undefined}
                 value={drawCount}
                 onChange={(e) => setDrawCount(e.target.value)}
                 placeholder={`All (${selectedQuestionIds.length || 0})`}
                 className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm"
               />
             </div>
           </div>

           <div>
             <div className="flex items-center justify-between mb-1">
               <label className="block text-xs text-slate-400">
                 Authorized Student IDs (Optional Roster Allowlist)
               </label>
               {allowlistText.trim() && (
                 <span className="text-[11px] font-mono text-sky-400">
                   {
                     allowlistText
                       .split(/[\r\n,;]+/)
                       .map((s) => s.trim())
                       .filter(Boolean).length
                   }{" "}
                   IDs
                 </span>
               )}
             </div>
             <textarea
               rows={3}
               value={allowlistText}
               onChange={(e) => setAllowlistText(e.target.value)}
               placeholder="Paste Student IDs (one per line or comma-separated). Leave blank to allow any Student ID."
               className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
             />
           </div>
              <div className="space-y-2 pt-2 border-t border-slate-800 text-sm">
                {[
                  {
                    label: "Enforce Fullscreen Mode",
                    checked: requireFullscreen,
                    onChange: setRequireFullscreen,
                  },
                  {
                    label: "Render Prompts on Anti-Scraping Canvas",
                    checked: canvasRendering,
                    onChange: setCanvasRendering,
                  },
                  {
                    label: "Tile Dynamic Student Watermark",
                    checked: dynamicWatermark,
                    onChange: setDynamicWatermark,
                  },
                  {
                    label: "Shuffle Question Order per Student",
                    checked: shuffleQuestions,
                    onChange: setShuffleQuestions,
                  },
                  {
                    label: "Shuffle MCQ Answer Choices",
                    checked: shuffleOptions,
                    onChange: setShuffleOptions,
                  },
		  {
                 label: "Desktop-Only Mode (Block Phones & Tablets)",
                 checked: blockMobile,
                 onChange: setBlockMobile,
                  },
                  {
                    label: "Hide Score & Breakdown After Submit",
                    checked: hideScore,
                    onChange: setHideScore,
                  },
                ].map((toggle) => (
                  <label
                    key={toggle.label}
                    className="flex items-center justify-between py-1 cursor-pointer"
                  >
                    <span className="text-slate-300 text-xs">{toggle.label}</span>
                    <input
                      type="checkbox"
                      checked={toggle.checked}
                      onChange={(e) => toggle.onChange(e.target.checked)}
                      className="accent-sky-400 w-4 h-4"
                    />
                  </label>
                ))}
              </div>

              <button
                type="submit"
                disabled={savingQuiz}
                className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition disabled:opacity-50"
              >
                {savingQuiz
                  ? "Publishing..."
                  : `Publish Exam (${selectedQuestionIds.length} Selected)`}
              </button>
            </div>

            <div className="lg:col-span-7 space-y-3">
              {(() => {
                const subjects = Array.from(new Set(questions.map((q) => q.subject))).sort();
                const term = builderSearch.trim().toLowerCase();
                const shown = questions.filter((q) => {
                  const subOk = builderSubject === "ALL" || q.subject === builderSubject;
                  const txtOk =
                    !term ||
                    q.prompt.toLowerCase().includes(term) ||
                    q.subject.toLowerCase().includes(term);
                  return subOk && txtOk;
                });
                const shownIds = shown.map((q) => q.id);
                const selectShown = () =>
                  setSelectedQuestionIds((prev) => Array.from(new Set([...prev, ...shownIds])));
                const clearShown = () => {
                  const drop = new Set(shownIds);
                  setSelectedQuestionIds((prev) => prev.filter((id) => !drop.has(id)));
                };

                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-lg font-bold text-white">
                        Select Questions ({selectedQuestionIds.length} chosen / {shown.length} shown)
                      </h2>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={selectShown}
                          disabled={shown.length === 0}
                          className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-xs font-semibold text-sky-300 transition disabled:opacity-40"
                        >
                          Select All Shown ({shown.length})
                        </button>
                        <button
                          type="button"
                          onClick={clearShown}
                          disabled={shown.length === 0}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300 transition disabled:opacity-40"
                        >
                          Clear Shown
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select
                        value={builderSubject}
                        onChange={(e) => setBuilderSubject(e.target.value)}
                        className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      >
                        <option value="ALL">All Subjects ({questions.length})</option>
                        {subjects.map((sub) => (
                          <option key={sub} value={sub}>
                            {sub} ({questions.filter((q) => q.subject === sub).length})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={builderSearch}
                        onChange={(e) => setBuilderSearch(e.target.value)}
                        placeholder="Search prompts..."
                        className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>

                    {shown.length === 0 ? (
                      <div className="p-6 rounded-xl bg-slate-900/50 border border-slate-800 text-center text-xs text-slate-500">
                        No questions match the current filter.
                      </div>
                    ) : (
                      shown.map((q) => {
                        const checked = selectedQuestionIds.includes(q.id);
                        return (
                          <div
                            key={q.id}
                            onClick={() => toggleQuestionSelection(q.id)}
                            className={`p-4 rounded-xl border cursor-pointer transition flex items-start gap-3 ${
                              checked
                                ? "bg-sky-500/10 border-sky-500/50"
                                : "bg-slate-900 border-slate-800 hover:border-slate-700"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {}}
                              className="mt-1 accent-sky-400 w-4 h-4"
                            />
                            <div className="min-w-0">
                              <span className="text-xs text-sky-400 font-medium">{q.subject}</span>
                              <p className="text-sm text-white mt-0.5 whitespace-pre-wrap break-words">
                                {q.prompt}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })()}
            </div>
          </form>
        )}

        {activeTab === "logs" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-2xl px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-white">Live Proctor Monitor</span>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 font-mono">
                  {quizzes.reduce((sum, q) => sum + q.attempts.filter((a) => a.status === "IN_PROGRESS").length, 0)} In Progress
                </span>
                {lastSyncedAt && (
                  <span className="text-slate-400 font-mono">
                    Synced {lastSyncedAt}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleManualRefresh()}
                  disabled={refreshingLogs}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${refreshingLogs ? "animate-spin" : ""}`} />
                  {refreshingLogs ? "Syncing..." : "Refresh Now"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoRefresh;
                    setAutoRefresh(next);
                    if (next) void handleManualRefresh();
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${autoRefresh ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300" : "bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300"}`}
                >
                  <span className={`w-2 h-2 rounded-full ${autoRefresh ? "bg-emerald-400 animate-pulse" : "bg-slate-600"}`} />
                  {autoRefresh ? "Auto-Refresh: ON (10s)" : "Auto-Refresh: OFF"}
                </button>
              </div>
            </div>
            {quizzes.length === 0 ? (
              <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
                No exams published yet. Use Quiz Builder or Bulk JSON Import to create one.
              </div>
            ) : (
              quizzes.map((quiz) => (
                <div
                  key={quiz.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-lg font-bold text-white">{quiz.title}</h3>
                        <span className="px-2.5 py-0.5 rounded bg-sky-500/10 border border-sky-500/30 text-sky-300 font-mono text-xs">
                          {quiz.accessCode}
                        </span>
                        <span className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border ${quiz.isActive ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300" : "bg-rose-500/10 border-rose-500/30 text-rose-300"}`}>
                          {quiz.isActive ? "OPEN" : "LOCKED"}
                        </span>
                        {quiz.securityConfig?.hideScore === true && (
                          <span className="px-2 py-0.5 rounded font-mono text-[11px] font-semibold border bg-amber-500/10 border-amber-500/30 text-amber-300">
                            SCORE HIDDEN
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {quiz._count.questions} questions • {Math.round(quiz.timeLimitSec / 60)}{" "}
                        min limit • {quiz._count.attempts} total attempts
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => void handleDownloadGradebook(quiz, "csv")}
                        disabled={exportingKey === `${quiz.id}-csv`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5 text-amber-400" />
                        {exportingKey === `${quiz.id}-csv` ? "Exporting..." : "Download CSV"}
                      </button>

                      <button
                        onClick={() => void handleDownloadGradebook(quiz, "xlsx")}
                        disabled={exportingKey === `${quiz.id}-xlsx`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-semibold text-emerald-300 transition disabled:opacity-50"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        {exportingKey === `${quiz.id}-xlsx` ? "Exporting..." : "Download XLSX"}
                      </button>

                      <button
                        onClick={() => copyExamLink(quiz.accessCode)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition"
                      >
                        {copiedCode === quiz.accessCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            Copied Link
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-sky-400" />
                            Copy Exam Link
                          </>
                        )}
                      </button>

                      <button
                        onClick={() => void handleDuplicateQuiz(quiz)}
                        disabled={busyAction === "clone-" + quiz.id}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/40 text-xs font-semibold text-indigo-300 transition disabled:opacity-50"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                        {busyAction === "clone-" + quiz.id ? "Cloning..." : "Duplicate"}
                      </button>

                      <button
                        onClick={() => void handleToggleQuizActive(quiz)}
                        disabled={busyAction === "toggle-" + quiz.id}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition disabled:opacity-50 ${quiz.isActive ? "bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/40 text-amber-300" : "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300"}`}
                      >
                        {quiz.isActive ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        {busyAction === "toggle-" + quiz.id ? "Updating..." : quiz.isActive ? "Lock Quiz" : "Open Quiz"}
                      </button>

                      <button
                        onClick={() => void handleDeleteQuiz(quiz)}
                        disabled={busyAction === "del-quiz-" + quiz.id}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/40 text-xs font-semibold text-rose-300 transition disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {busyAction === "del-quiz-" + quiz.id ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </div>

                  {quiz.attempts.length === 0 ? (
                    <p className="text-xs text-slate-500">No student attempts recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="py-2 pr-4">Student</th>
                            <th className="py-2 pr-4">Status</th>
                            <th className="py-2 pr-4">Score</th>
                            <th className="py-2 pr-4">Trust Score</th>
                            <th className="py-2 pr-4">Violation Telemetry</th>
                            <th className="py-2 text-right">Proctor Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {quiz.attempts.map((att) => (
                            <tr key={att.id}>
                              <td className="py-3 pr-4">
                                <div className="font-medium text-white">{att.studentName}</div>
                                <div className="text-slate-500 font-mono">
                                  {att.studentIdentifier}
                                </div>
                              </td>
                              <td className="py-3 pr-4">
                                <span
                                  className={`px-2 py-0.5 rounded font-mono ${
                                    att.status === "TERMINATED"
                                      ? "bg-rose-500/15 text-rose-300"
                                      : att.status === "SUBMITTED"
                                        ? "bg-emerald-500/15 text-emerald-300"
                                        : "bg-amber-500/15 text-amber-300"
                                  }`}
                                >
                                  {att.status}
                                </span>
                              </td>
                              <td className="py-3 pr-4 font-mono text-slate-200">
                                {att.score ?? "-"} / {att.maxScore ?? "-"}
                              </td>
                              <td className="py-3 pr-4">
                                <span
                                  className={`font-bold ${
                                    att.trustScore >= 80
                                      ? "text-emerald-400"
                                      : att.trustScore >= 50
                                        ? "text-amber-400"
                                        : "text-rose-400"
                                  }`}
                                >
                                  {att.trustScore}%
                                </span>
                              </td>
                              <td className="py-3">
                                {att.violations.length === 0 ? (
                                  <span className="text-slate-500">Clean session</span>
                                ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    {att.violations.map((v) => (
                                      <span
                                        key={v.id}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 font-mono"
                                      >
                                        <AlertTriangle className="w-3 h-3" />
                                        {v.type}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 pl-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {att.status === "IN_PROGRESS" && (
                                    <>
                                      <button
                                        onClick={() => void handleExtendAttempt(quiz, att, 5)}
                                        disabled={busyAction === "ext-" + att.id}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-medium transition disabled:opacity-50"
                                      >
                                        <Clock className="w-3 h-3" />
                                        {busyAction === "ext-" + att.id ? "..." : "+5m"}
                                      </button>
                                      <button
                                        onClick={() => void handleTerminateAttempt(quiz, att)}
                                      disabled={busyAction === "term-" + att.id}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 font-medium transition disabled:opacity-50"
                                    >
                                      <Ban className="w-3 h-3" />
                                      {busyAction === "term-" + att.id ? "..." : "Terminate"}
                                    </button>
                                    </>
                                  )}
                                  <button
                                    onClick={() => void handleResetAttempt(quiz, att)}
                                    disabled={busyAction === "reset-" + att.id}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 font-medium transition disabled:opacity-50"
                                  >
                                    <RotateCcw className="w-3 h-3 text-amber-400" />
                                    {busyAction === "reset-" + att.id ? "..." : "Reset"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}