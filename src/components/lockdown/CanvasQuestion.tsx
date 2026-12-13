"use client";

import { useEffect, useRef } from "react";

interface CanvasQuestionProps {
  prompt: string;
  questionNumber: number;
  points: number;
  watermarkLabel: string;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.split(" ");
    let currentLine = "";

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(testLine).width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    lines.push(currentLine);
  }

  return lines;
}

export function CanvasQuestion({
  prompt,
  questionNumber,
  points,
  watermarkLabel,
}: CanvasQuestionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const renderCanvas = () => {
      const dpr = window.devicePixelRatio || 1;
      const cssWidth = Math.max(320, container.clientWidth);
      const paddingX = 24;
      const topOffset = 52;
      const lineHeight = 28;

      ctx.font = "600 18px system-ui, -apple-system, sans-serif";
      const lines = wrapTextLines(ctx, prompt, cssWidth - paddingX * 2);
      const cssHeight = Math.max(130, topOffset + lines.length * lineHeight + 24);

      canvas.width = cssWidth * dpr;
      canvas.height = cssHeight * dpr;
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;

      ctx.scale(dpr, dpr);

      // Dark slate surface matching ExamLock Studio theme
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      // Subtle anti-OCR noise lines
      ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
      ctx.lineWidth = 1;
      for (let i = 0; i < cssHeight; i += 14) {
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(cssWidth, i + 6);
        ctx.stroke();
      }

      // Header metadata badge inside canvas
      ctx.fillStyle = "#38bdf8";
      ctx.font = "700 12px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(
        `QUESTION ${questionNumber}  •  ${points} PT${points > 1 ? "S" : ""}  •  PROTECTED CANVAS`,
        paddingX,
        26
      );

      // Question text
      ctx.fillStyle = "#f8fafc";
      ctx.font = "600 18px system-ui, -apple-system, sans-serif";
      lines.forEach((line, idx) => {
        ctx.fillText(line, paddingX, topOffset + idx * lineHeight);
      });

      // Faint diagonal student watermark baked into the canvas pixels
      ctx.save();
      ctx.translate(cssWidth / 2, cssHeight / 2);
      ctx.rotate((-14 * Math.PI) / 180);
      ctx.fillStyle = "rgba(248, 250, 252, 0.045)";
      ctx.font = "700 14px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText(watermarkLabel, 0, 0);
      ctx.restore();
    };

    renderCanvas();
    window.addEventListener("resize", renderCanvas);
    return () => window.removeEventListener("resize", renderCanvas);
  }, [prompt, questionNumber, points, watermarkLabel]);

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden rounded-xl border border-slate-700/80 bg-slate-900 select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={canvasRef} aria-label="Protected exam question" />
    </div>
  );
}