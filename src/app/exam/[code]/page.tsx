"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  ShieldAlert,
  Clock,
  Lock,
  CheckCircle2,
  XCircle,
  Maximize2,
  ArrowRight,
  SkipForward,
  AlertTriangle,
  Laptop,
  RotateCcw,
} from "lucide-react";
import { useLockdownGuard } from "@/hooks/useLockdownGuard";
import { CanvasQuestion } from "@/components/lockdown/CanvasQuestion";
import { WatermarkOverlay } from "@/components/lockdown/WatermarkOverlay";

interface McqOption {
  id: string;
  text: string;
}

interface ActiveQuestion {
  id: string;
  type: "MCQ" | "ESSAY";
  prompt: string;
  payload: McqOption[];
  points: number;
}

interface SecurityConfig {
  maxStrikes: number;
  requireFullscreen: boolean;
  canvasRendering: boolean;
  dynamicWatermark: boolean;
  negativeMarking?: string;
  blockMobile?: boolean;
  hideScore?: boolean;
}
interface LobbyInfo {
  title: string;
  description: string | null;
  timeLimitSec: number;
  perQuestionSec: number | null;
  questionCount: number;
  negativeMarking: string;
  blockMobile: boolean;
  requireFullscreen: boolean;
  maxStrikes: number;
  hasAllowlist: boolean;
}
interface FinalReceipt {
  status: string;
  score: number | null;
  maxScore: number | null;
  trustScore: number;
  violationCount: number;
  scoreHidden?: boolean;
  correctCount?: number;
  wrongCount?: number;
  skippedCount?: number;
  unansweredCount?: number;
}
function negRule(m?: string) {
  if (m === "0.25") return "Wrong: -0.25x pts | Skip: 0 pts";
  if (m === "0.33") return "Wrong: -0.33x pts | Skip: 0 pts";
  if (m === "0.5") return "Wrong: -0.50x pts | Skip: 0 pts";
  if (m === "auto") return "Wrong: -1/(choices - 1) pts | Skip: 0 pts";
  return null;
}
function qPenalty(m: string | undefined, q: ActiveQuestion | null) {
  if (!q || q.type !== "MCQ" || !m || m === "none") return 0;
  const r = m === "0.25" ? 0.25 : m === "0.33" ? 0.33 : m === "0.5" ? 0.5 : m === "auto" && Array.isArray(q.payload) && q.payload.length > 1 ? 1 / (q.payload.length - 1) : 0;
  return r > 0 ? Number((q.points * r).toFixed(2)) : 0;
}

function ExamRunnerContent() {
  const params = useParams<{ code: string }>();
  const accessCode = decodeURIComponent(params.code ?? "").toUpperCase();

  const [stage, setStage] = useState<"checkin" | "resume" | "active" | "finished">("checkin");
  const [checkingResume, setCheckingResume] = useState(true);
  const [lobbyInfo, setLobbyInfo] = useState<LobbyInfo | null>(null);
  const [lobbyError, setLobbyError] = useState("");
  const [studentName, setStudentName] = useState("");
  const [studentIdentifier, setStudentIdentifier] = useState("");
  const [startError, setStartError] = useState("");
  const [starting, setStarting] = useState(false);

  // Active Exam State
  const [attemptId, setAttemptId] = useState("");
  const [quizTitle, setQuizTitle] = useState("");
  const [expiresAtMs, setExpiresAtMs] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [perQuestionSec, setPerQuestionSec] = useState<number | null>(null);
  const [questionRemainingSec, setQuestionRemainingSec] = useState<number | null>(null);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [question, setQuestion] = useState<ActiveQuestion | null>(null);
  const [selectedOption, setSelectedOption] = useState<string>("");
  const [essayDraft, setEssayDraft] = useState<string>("");
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [securityConfig, setSecurityConfig] = useState<SecurityConfig>({
    maxStrikes: 3,
    requireFullscreen: true,
    canvasRendering: true,
    dynamicWatermark: true,
  });

  const [receipt, setReceipt] = useState<FinalReceipt | null>(null);

  useEffect(() => {
    if (!accessCode) {
      setCheckingResume(false);
      return;
    }
    let ok = true;
    fetch("/api/exam/resume?code=" + encodeURIComponent(accessCode))
      .then(async (r) => {
        if (!ok || !r.ok) return;
        const d = await r.json();
        if (d.resumable && d.question) {
          setAttemptId(d.attemptId);
          setQuizTitle(d.quizTitle);
          setStudentName(d.studentName);
          setStudentIdentifier(d.studentIdentifier);
          const deadline = new Date(d.expiresAt).getTime();
          setExpiresAtMs(deadline);
          setRemainingSec(Math.max(0, Math.floor((deadline - Date.now()) / 1000)));
          setTotalQuestions(d.totalQuestions);
          setCurrentIndex(d.currentIndex);
          setQuestion(d.question);
          setSecurityConfig(d.securityConfig);
          setPerQuestionSec(d.perQuestionSec ?? null);
          setQuestionRemainingSec(d.perQuestionSec ?? null);
          setStage("resume");
        } else if (d.expired && d.receipt) {
          setReceipt(d.receipt as FinalReceipt);
          setStage("finished");
        }
      })
      .catch(() => {})
      .finally(() => {
        if (ok) setCheckingResume(false);
      });
    return () => {
      ok = false;
    };
  }, [accessCode]);

  const handleResumeExam = async () => {
    if (securityConfig.requireFullscreen && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen().catch(() => {});
    }
    setQuestionRemainingSec(perQuestionSec);
    setStage("active");
  };

  useEffect(() => {
    if (stage !== "checkin" || !accessCode) return;
    let ok = true;
    fetch("/api/exam/info?code=" + encodeURIComponent(accessCode)).then(async (r) => {
      if (!ok) return;
      if (!r.ok) { const e = await r.json().catch(() => ({})); setLobbyError(e.error ?? "Invalid or inactive exam code."); return; }
      setLobbyInfo((await r.json()) as LobbyInfo);
      setLobbyError("");
    }).catch(() => {});
    return () => { ok = false; };
  }, [accessCode, stage]);

  const handleTerminated = useCallback(() => {
    setQuestionRemainingSec(null);
    setReceipt({
      status: "TERMINATED",
      score: securityConfig.hideScore ? null : 0,
      maxScore: securityConfig.hideScore ? null : totalQuestions,
      scoreHidden: Boolean(securityConfig.hideScore),
      trustScore: 0,
      violationCount: securityConfig.maxStrikes,
    });
    setStage("finished");
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [securityConfig.hideScore, securityConfig.maxStrikes, totalQuestions]);

  const { isBlurred, isFullscreen, activeAlert, enterFullscreen, dismissAlert } =
    useLockdownGuard({
      attemptId,
      enabled: stage === "active",
      requireFullscreen: securityConfig.requireFullscreen,
      onTerminated: handleTerminated,
    });

  const finalizeExam = useCallback(async (idToSubmit: string) => {
    setQuestionRemainingSec(null);
    const res = await fetch(`/api/exam/attempts/${idToSubmit}/submit`, {
      method: "POST",
    });
    if (res.ok) {
      const data = (await res.json()) as FinalReceipt;
      setReceipt(data);
    }
    setStage("finished");
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setStarting(true);
    setStartError("");

    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }

      const clientDevice = {
        isCoarsePointer: window.matchMedia("(pointer: coarse)").matches,
        noHover: window.matchMedia("(hover: none)").matches,
      };

      const res = await fetch("/api/exam/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessCode,
          studentName,
          studentIdentifier,
          clientDevice,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => {});
        }
        setStartError(data.error ?? "Unable to start exam.");
        return;
      }

      setAttemptId(data.attemptId);
      setQuizTitle(data.quizTitle);
      const deadline = new Date(data.expiresAt).getTime();
      setExpiresAtMs(deadline);
      setRemainingSec(Math.max(0, Math.floor((deadline - Date.now()) / 1000)));
      setTotalQuestions(data.totalQuestions);
      setCurrentIndex(0);
      setQuestion(data.question);
      setSecurityConfig(data.securityConfig);
      setPerQuestionSec(data.perQuestionSec ?? null);
      setQuestionRemainingSec(data.perQuestionSec ?? null);
      setStage("active");
    } finally {
      setStarting(false);
    }
  };

  const handleNextOrSubmit = useCallback(async (forceSkip = false) => {
    if (!question || submittingAnswer) return;
    setSubmittingAnswer(true);

    try {
      const responsePayload = forceSkip
        ? { skipped: true }
        : question.type === "MCQ"
          ? selectedOption ? { optionId: selectedOption } : { skipped: true }
          : essayDraft.trim() ? { text: essayDraft } : { skipped: true };

      const res = await fetch(`/api/exam/attempts/${attemptId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: question.id,
          response: responsePayload,
        }),
      });

      if (!res.ok) {
        await finalizeExam(attemptId);
        return;
      }

      const data = await res.json();
      if (data.completed) {
        await finalizeExam(attemptId);
        return;
      }

      if (data.expiresAt) {
        const nextDeadline = new Date(data.expiresAt).getTime();
        setExpiresAtMs(nextDeadline);
        setRemainingSec(Math.max(0, Math.floor((nextDeadline - Date.now()) / 1000)));
      }
      setCurrentIndex(data.currentIndex);
      setQuestion(data.question);
      setSelectedOption("");
      setEssayDraft("");
      setQuestionRemainingSec(perQuestionSec);
    } finally {
      setSubmittingAnswer(false);
    }
  }, [
    attemptId,
    essayDraft,
    finalizeExam,
    perQuestionSec,
    question,
    selectedOption,
    submittingAnswer,
  ]);

  // Global Exam Countdown Timer
  useEffect(() => {
    if ((stage !== "active" && stage !== "resume") || !expiresAtMs) return;

    const timer = setInterval(() => {
      const secs = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
      setRemainingSec(secs);
      if (secs === 0) {
        clearInterval(timer);
        void finalizeExam(attemptId);
      }
    }, 500);

    return () => clearInterval(timer);
  }, [attemptId, expiresAtMs, finalizeExam, stage]);

  useEffect(() => {
    if (stage !== "active" || questionRemainingSec === null || questionRemainingSec <= 0) return;
    const t = setInterval(() => setQuestionRemainingSec((v) => (v === null ? null : v <= 1 ? 0 : v - 1)), 1000);
    return () => clearInterval(t);
  }, [questionRemainingSec, stage]);
  useEffect(() => {
    if (stage === "active" && questionRemainingSec === 0 && !submittingAnswer) void handleNextOrSubmit(false);
  }, [handleNextOrSubmit, questionRemainingSec, stage, submittingAnswer]);

  const formatTime = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  if (stage === "checkin" && checkingResume) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center p-6 text-sm">
        Checking for an active exam session...
      </main>
    );
  }

  if (stage === "resume") {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-slate-900 border border-sky-500/40 rounded-2xl p-8 space-y-6 shadow-2xl">
          <div>
            <span className="px-2.5 py-1 rounded bg-sky-500/10 border border-sky-500/30 text-sky-300 font-mono text-xs">
              ACTIVE SESSION DETECTED • {accessCode}
            </span>
            <h1 className="text-2xl font-bold text-white mt-3">{quizTitle}</h1>
            <p className="text-sm text-slate-400 mt-1">
              Your exam is still in progress and the timer is running. Re-enter fullscreen to continue right where you left off.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs">
            <div>
              <span className="text-slate-500 block">Student</span>
              <span className="text-sm font-semibold text-white">{studentName}</span>
              <span className="block font-mono text-slate-400 mt-0.5">{studentIdentifier}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Progress &amp; Time Left</span>
              <span className="text-sm font-semibold text-white">
                Question {currentIndex + 1} of {totalQuestions}
              </span>
              <span className={`block font-mono font-bold mt-0.5 ${remainingSec < 60 ? "text-rose-400" : "text-sky-400"}`}>
                {formatTime(remainingSec)} remaining
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleResumeExam()}
            className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            Re-Enter Fullscreen &amp; Resume Exam
          </button>
        </div>
      </main>
    );
  }

  if (stage === "checkin") {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 space-y-6 shadow-2xl">
          <div>
            <span className="px-2.5 py-1 rounded bg-sky-500/10 border border-sky-500/30 text-sky-300 font-mono text-xs">
              EXAM CODE: {accessCode}
            </span>
            <h1 className="text-2xl font-bold text-white mt-3">{lobbyInfo?.title ?? "Strict Lockdown Check-In"}</h1>
            <p className="text-sm text-slate-400 mt-1">{lobbyInfo?.description || "Once started, fullscreen mode is enforced. Switching tabs, exiting fullscreen, or pressing PrintScreen logs a violation strike."}</p>
          </div>
          {lobbyError && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">{lobbyError}</div>}
          {lobbyInfo && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">{lobbyInfo.questionCount} Questions</span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">{Math.round(lobbyInfo.timeLimitSec / 60)} min limit</span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">Max {lobbyInfo.maxStrikes} strikes</span>
                {lobbyInfo.blockMobile && <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300"><Laptop className="w-3.5 h-3.5" />Desktop Only</span>}
                {lobbyInfo.hasAllowlist && <span className="px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-indigo-300">Roster Verified</span>}
              </div>
              {negRule(lobbyInfo.negativeMarking) && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div><p className="font-semibold text-amber-300">Negative Marking Enabled</p><p className="text-amber-200/80 mt-0.5">{negRule(lobbyInfo.negativeMarking)}. Use Skip if unsure. Scores floor at 0.</p></div>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleStartExam} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Ibrahim Khalil"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">
                Student ID or University Email
              </label>
              <input
                type="text"
                value={studentIdentifier}
                onChange={(e) => setStudentIdentifier(e.target.value)}
                placeholder="20210482"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                required
              />
            </div>

            {startError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                {startError}
              </div>
            )}

            <button
              type="submit"
              disabled={starting || Boolean(lobbyError)}
              className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              {starting ? "Initializing Lockdown..." : "Enter Fullscreen & Start Exam"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  if (stage === "finished") {
    const terminated = receipt?.status === "TERMINATED";
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-5">
          {terminated ? (
            <XCircle className="w-12 h-12 text-rose-400 mx-auto" />
          ) : (
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
          )}

          <div>
            <h1 className="text-2xl font-bold text-white">
              {terminated ? "Session Terminated" : "Exam Submitted"}
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              {terminated
                ? "Maximum integrity strikes exceeded. Your session was locked."
                : "Your responses and integrity telemetry have been recorded."}
            </p>
          </div>

          {receipt && (
            <div className="grid grid-cols-2 gap-3 text-left bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs">
              <div>
                <span className="text-slate-500 block">Final Score</span>
                {receipt.scoreHidden ? (
                  <span className="text-sm font-semibold text-amber-300">
                    Hidden until release
                  </span>
                ) : (
                  <span className="text-lg font-bold text-white">
                    {receipt.score ?? 0} / {receipt.maxScore ?? totalQuestions}
                  </span>
                )}
              </div>
              <div>
                <span className="text-slate-500 block">Trust Score</span>
                <span className="text-lg font-bold text-sky-400">{receipt.trustScore}%</span>
              </div>
            </div>
          )}
          {!receipt?.scoreHidden && typeof receipt?.correctCount === "number" && (
            <div className="grid grid-cols-3 gap-2.5 bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs">
              <div><span className="text-slate-500 block">Correct</span><span className="text-base font-bold text-emerald-400">{receipt.correctCount}</span></div>
              <div><span className="text-slate-500 block">Wrong</span><span className="text-base font-bold text-rose-400">{receipt.wrongCount ?? 0}</span></div>
              <div><span className="text-slate-500 block">Skipped</span><span className="text-base font-bold text-amber-300">{receipt.skippedCount ?? 0}</span></div>
            </div>
          )}
          {(receipt?.unansweredCount ?? 0) > 0 && <p className="text-xs text-slate-500">Unreached questions: {receipt?.unansweredCount} (0 pts)</p>}
        </div>
      </main>
    );
  }

  const isLastQuestion = currentIndex + 1 >= totalQuestions;
  const currentPenalty = qPenalty(securityConfig.negativeMarking, question);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 select-none relative">
      <WatermarkOverlay
        studentName={studentName}
        studentIdentifier={studentIdentifier}
        enabled={securityConfig.dynamicWatermark}
      />

      {/* Privacy Curtain & Violation Modal */}
      {(isBlurred || activeAlert) && (
        <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-xl flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-900 border border-rose-500/50 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <ShieldAlert className="w-12 h-12 text-rose-400 mx-auto" />
            <h2 className="text-xl font-bold text-white">Integrity Violation Logged</h2>
            <p className="text-sm text-slate-300">
              {activeAlert
                ? `Detected ${activeAlert.type.replaceAll("_", " ")}. Strike ${activeAlert.violationCount} recorded (${activeAlert.remainingStrikes} remaining before auto-termination).`
                : "Focus lost or fullscreen exited. Return to fullscreen immediately."}
            </p>
            <button
              onClick={() => void dismissAlert()}
              className="w-full py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold text-sm transition"
            >
              Acknowledge & Resume Exam
            </button>
          </div>
        </div>
      )}

      {/* Top Status Bar */}
      <header className="border-b border-slate-800 bg-slate-900/90 px-6 py-3.5 flex items-center justify-between">
        <div>
          <span className="text-xs font-mono text-sky-400">{quizTitle}</span>
          <div className="text-sm font-semibold text-white">
            Question {currentIndex + 1} of {totalQuestions}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {securityConfig.requireFullscreen && !isFullscreen && (
            <button
              onClick={() => void enterFullscreen()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-medium"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Re-enter Fullscreen
            </button>
          )}

          {questionRemainingSec !== null && (
            <div className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 font-mono text-xs">
              Q-Timer: {questionRemainingSec}s
            </div>
          )}

          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-mono text-sm font-bold border ${
              remainingSec < 60
                ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                : "bg-slate-950 border-slate-700 text-sky-300"
            }`}
          >
            <Clock className="w-4 h-4" />
            {formatTime(remainingSec)}
          </div>
        </div>
      </header>

      {/* Main Question Area */}
      <main className="max-w-3xl mx-auto p-6 mt-4 space-y-6">
        {question && (
          <>
            {securityConfig.canvasRendering ? (
              <CanvasQuestion
                prompt={question.prompt}
                questionNumber={currentIndex + 1}
                points={question.points}
                watermarkLabel={`${studentName} • ${studentIdentifier}`}
              />
            ) : (
              <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 text-lg font-semibold text-white whitespace-pre-wrap">
                {question.prompt}
              </div>
            )}

            {question.type === "MCQ" ? (
              <div className="space-y-3">
                {Array.isArray(question.payload) &&
                  question.payload.map((opt, idx) => {
                    const active = selectedOption === opt.id;
                    const letter = String.fromCharCode(65 + idx);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedOption(opt.id)}
                        className={`w-full text-left p-4 rounded-xl border transition flex items-start gap-3.5 ${
                          active
                            ? "bg-sky-500/15 border-sky-400 text-white"
                            : "bg-slate-900/80 border-slate-800 hover:border-slate-700 text-slate-200"
                        }`}
                      >
                        <span
                          className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center font-mono text-xs font-bold ${
                            active
                              ? "bg-sky-400 text-slate-950"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {letter}
                        </span>
                        <span
                          className={`text-sm whitespace-pre-wrap break-words ${
                            opt.text.includes("\n")
                              ? "font-mono text-xs leading-relaxed"
                              : ""
                          }`}
                        >
                          {opt.text}
                        </span>
                      </button>
                    );
                  })}
              </div>
            ) : (
              <textarea
                rows={6}
                value={essayDraft}
                onChange={(e) => setEssayDraft(e.target.value)}
                placeholder="Type your response..."
                className="w-full p-4 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div>{currentPenalty > 0 && <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-medium"><AlertTriangle className="w-3.5 h-3.5" />Wrong: -{currentPenalty} pts | Skip: 0 pts</span>}</div>
              <div className="flex items-center gap-3 ml-auto">
                <button type="button" disabled={submittingAnswer} onClick={() => void handleNextOrSubmit(true)} className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold text-sm transition disabled:opacity-40"><SkipForward className="w-4 h-4" />Skip (0 pts)</button>
                <button type="button" disabled={submittingAnswer || (question.type === "MCQ" && !selectedOption) || (question.type === "ESSAY" && !essayDraft.trim())} onClick={() => void handleNextOrSubmit(false)} className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition disabled:opacity-40">{submittingAnswer ? "Saving..." : isLastQuestion ? "Submit Final Exam" : "Save & Next Question"}<ArrowRight className="w-4 h-4" /></button>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export default function ExamRunnerPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center p-6 text-sm">
          Loading locked-down exam environment...
        </main>
      }
    >
      <ExamRunnerContent />
    </Suspense>
  );
}