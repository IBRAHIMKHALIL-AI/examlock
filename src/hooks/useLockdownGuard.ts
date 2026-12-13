"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ViolationEventType =
  | "TAB_SWITCH"
  | "WINDOW_BLUR"
  | "FULLSCREEN_EXIT"
  | "PRINT_SCREEN"
  | "DEVTOOLS_SHORTCUT"
  | "COPY_PASTE_ATTEMPT"
  | "WINDOW_RESIZE";

interface LockdownOptions {
  attemptId: string;
  enabled: boolean;
  requireFullscreen: boolean;
  onTerminated: () => void;
}

export interface ViolationAlert {
  type: ViolationEventType;
  violationCount: number;
  remainingStrikes: number;
}

export function useLockdownGuard({
  attemptId,
  enabled,
  requireFullscreen,
  onTerminated,
}: LockdownOptions) {
  const [isBlurred, setIsBlurred] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [activeAlert, setActiveAlert] = useState<ViolationAlert | null>(null);
  const lastStrikeTimestampRef = useRef<number>(0);
  const initialWidthRef = useRef<number>(0);

  const reportViolation = useCallback(
    async (type: ViolationEventType, metadata?: Record<string, unknown>) => {
      if (!enabled || !attemptId) return;

      // Debounce rapid paired events (e.g., blur + visibilitychange within 800ms)
      const now = Date.now();
      if (now - lastStrikeTimestampRef.current < 800) return;
      lastStrikeTimestampRef.current = now;

      setIsBlurred(true);

      try {
        const res = await fetch(`/api/exam/attempts/${attemptId}/violation`, {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type, metadata }),
        });

        if (!res.ok) return;
        const data = (await res.json()) as {
          terminated?: boolean;
          violationCount?: number;
          remainingStrikes?: number;
          ignored?: boolean;
        };

        if (data.ignored) return;

        if (data.terminated) {
          onTerminated();
          return;
        }

        if (
          typeof data.violationCount === "number" &&
          typeof data.remainingStrikes === "number"
        ) {
          setActiveAlert({
            type,
            violationCount: data.violationCount,
            remainingStrikes: data.remainingStrikes,
          });
        }
      } catch {
        // Keep privacy curtain up even if network briefly drops
      }
    },
    [attemptId, enabled, onTerminated]
  );

  const enterFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(true);
      setIsBlurred(false);
    } catch {
      // Browser requires direct user click gesture to enter fullscreen
    }
  }, []);

  const dismissAlert = useCallback(async () => {
    setActiveAlert(null);
    setIsBlurred(false);
    if (requireFullscreen && !document.fullscreenElement) {
      await enterFullscreen();
    }
  }, [enterFullscreen, requireFullscreen]);

  useEffect(() => {
    if (!enabled) return;

    initialWidthRef.current = window.innerWidth;
    setIsFullscreen(Boolean(document.fullscreenElement));

    const handleVisibilityChange = () => {
      if (document.hidden) {
        void reportViolation("TAB_SWITCH");
      }
    };

    const handleWindowBlur = () => {
      void reportViolation("WINDOW_BLUR");
    };

    const handleFullscreenChange = () => {
      const inFs = Boolean(document.fullscreenElement);
      setIsFullscreen(inFs);
      if (requireFullscreen && !inFs) {
        void reportViolation("FULLSCREEN_EXIT");
      }
    };

    const handleResize = () => {
      const baseline = initialWidthRef.current;
      if (baseline > 0 && Math.abs(window.innerWidth - baseline) > 180) {
        initialWidthRef.current = window.innerWidth;
        void reportViolation("WINDOW_RESIZE", {
          newWidth: window.innerWidth,
          newHeight: window.innerHeight,
        });
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      if (e.key === "PrintScreen") {
        e.preventDefault();
        void reportViolation("PRINT_SCREEN");
        return;
      }

      const isDevTools =
        e.key === "F12" ||
        (ctrlOrMeta && e.shiftKey && ["i", "j", "c"].includes(key)) ||
        (ctrlOrMeta && key === "u");

      if (isDevTools) {
        e.preventDefault();
        void reportViolation("DEVTOOLS_SHORTCUT", { key: e.key });
        return;
      }

      const isClipboardOrSelect =
        ctrlOrMeta && ["c", "v", "x", "a", "p", "s"].includes(key);

      if (isClipboardOrSelect) {
        e.preventDefault();
        void reportViolation("COPY_PASTE_ATTEMPT", { shortcut: `Ctrl+${key.toUpperCase()}` });
      }
    };

    const handleClipboardOrContext = (e: Event) => {
      e.preventDefault();
      void reportViolation("COPY_PASTE_ATTEMPT", { event: e.type });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    window.addEventListener("resize", handleResize);
    window.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("copy", handleClipboardOrContext);
    document.addEventListener("cut", handleClipboardOrContext);
    document.addEventListener("paste", handleClipboardOrContext);
    document.addEventListener("contextmenu", handleClipboardOrContext);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("copy", handleClipboardOrContext);
      document.removeEventListener("cut", handleClipboardOrContext);
      document.removeEventListener("paste", handleClipboardOrContext);
      document.removeEventListener("contextmenu", handleClipboardOrContext);
    };
  }, [enabled, reportViolation, requireFullscreen]);

  return {
    isBlurred,
    isFullscreen,
    activeAlert,
    enterFullscreen,
    dismissAlert,
  };
}