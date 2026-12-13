"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock, ArrowRight, KeyRound } from "lucide-react";

export default function HomePage() {
  const router = useRouter();
  const [accessCode, setAccessCode] = useState("");

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = accessCode.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/exam/${encodeURIComponent(cleaned)}`);
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-6">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
        <div className="flex items-center gap-2.5 font-bold text-lg tracking-tight">
          <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <span>ExamLock Studio</span>
        </div>
        <button
          onClick={() => router.push("/admin")}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 transition"
        >
          <KeyRound className="w-4 h-4 text-sky-400" />
          Instructor Portal
        </button>
      </header>

      <section className="max-w-md w-full mx-auto my-auto bg-slate-900/80 border border-slate-800 rounded-2xl p-8 shadow-2xl">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-medium mb-4">
          <Lock className="w-3.5 h-3.5" />
          Proctored Browser Environment
        </div>
        <h1 className="text-2xl font-bold text-white mb-2">Enter Assessment Code</h1>
        <p className="text-sm text-slate-400 mb-6">
          Enter the access code provided by your instructor to launch the locked-down exam session.
        </p>

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Exam Access Code
            </label>
            <input
              type="text"
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              placeholder="e.g. CS101-MID"
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono uppercase tracking-wider focus:outline-none focus:border-sky-500"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold transition"
          >
            Continue to Check-In
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </section>

      <footer className="text-center text-xs text-slate-500 py-2">
        Server-validated timers • Anti-scraping canvas • Real-time telemetry
      </footer>
    </main>
  );
}