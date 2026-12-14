"use client";

import { useEffect, useRef, useState } from "react";

interface CanvasQuestionProps {
  prompt: string;
  questionNumber: number;
  points: number;
  watermarkLabel?: string;
}

interface LayoutLine {
  text: string;
  indentPx: number;
  isCode: boolean;
  isBlank: boolean;
}

const PROSE_FONT =
  '600 17px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const CODE_FONT =
  '500 14.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
const META_FONT =
  '600 12px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function detectCodeLine(rawLine: string, index: number, totalLines: number): boolean {
  if (totalLines <= 1) return false;
  const trimmed = rawLine.trim();
  if (!trimmed) return false;

  // Indented lines are always code
  if (/^( {2,}|\t)/.test(rawLine)) return true;

  // Trailing/leading question sentences ending in '?' are prose
  if (trimmed.endsWith("?")) return false;

  // First line is prose unless it clearly starts with code syntax
  if (index === 0) {
    return /^(def |for |while |if |class |import |from )/.test(trimmed);
  }

  return true;
}

export function CanvasQuestion({
  prompt,
  questionNumber,
  points,
  watermarkLabel = "",
}: CanvasQuestionProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [containerWidth, setContainerWidth] = useState(720);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(300, Math.floor(el.clientWidth));
      setContainerWidth(next);
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const padX = 24;
    const padY = 22;
    const headerHeight = 28;
    const proseLineHeight = 26;
    const codeLineHeight = 22;
    const codePadX = 14;
    const maxProseWidth = containerWidth - padX * 2;
    const maxCodeWidth = containerWidth - padX * 2 - codePadX * 2;

    const rawLines = prompt.replace(/\r\n/g, "\n").split("\n");
    const layoutLines: LayoutLine[] = [];

    ctx.font = CODE_FONT;
    const monoSpaceWidth = ctx.measureText(" ").width;

    rawLines.forEach((rawLine, idx) => {
      const normalized = rawLine.replace(/\t/g, "    ");
      const trimmed = normalized.trim();

      if (!trimmed) {
        layoutLines.push({ text: "", indentPx: 0, isCode: false, isBlank: true });
        return;
      }

      const isCode = detectCodeLine(normalized, idx, rawLines.length);

      if (isCode) {
        ctx.font = CODE_FONT;
        const leadingSpaces = normalized.match(/^ */)?.[0].length ?? 0;
        const indentPx = leadingSpaces * monoSpaceWidth;
        const availableWidth = Math.max(120, maxCodeWidth - indentPx);

        if (ctx.measureText(trimmed).width <= availableWidth) {
          layoutLines.push({ text: trimmed, indentPx, isCode: true, isBlank: false });
        } else {
          // Wrap overly long code lines while preserving base indentation
          const tokens = trimmed.split(" ");
          let current = "";
          let continuation = false;

          for (const token of tokens) {
            const candidate = current ? `${current} ${token}` : token;
            const currentIndent = continuation ? indentPx + monoSpaceWidth * 2 : indentPx;
            if (ctx.measureText(candidate).width > Math.max(120, maxCodeWidth - currentIndent) && current) {
              layoutLines.push({
                text: current,
                indentPx: currentIndent,
                isCode: true,
                isBlank: false,
              });
              current = token;
              continuation = true;
            } else {
              current = candidate;
            }
          }
          if (current) {
            layoutLines.push({
              text: current,
              indentPx: continuation ? indentPx + monoSpaceWidth * 2 : indentPx,
              isCode: true,
              isBlank: false,
            });
          }
        }
      } else {
        ctx.font = PROSE_FONT;
        const words = trimmed.split(/\s+/);
        let current = "";

        for (const word of words) {
          const candidate = current ? `${current} ${word}` : word;
          if (ctx.measureText(candidate).width > maxProseWidth && current) {
            layoutLines.push({ text: current, indentPx: 0, isCode: false, isBlank: false });
            current = word;
          } else {
            current = candidate;
          }
        }
        if (current) {
          layoutLines.push({ text: current, indentPx: 0, isCode: false, isBlank: false });
        }
      }
    });

    // Compute total canvas height
    let contentHeight = headerHeight;
    for (let i = 0; i < layoutLines.length; i++) {
      const line = layoutLines[i];
      if (line.isBlank) {
        const prevIsCode = i > 0 && layoutLines[i - 1].isCode;
        const nextIsCode = i + 1 < layoutLines.length && layoutLines[i + 1].isCode;
        contentHeight += prevIsCode && nextIsCode ? codeLineHeight * 0.75 : 12;
      } else if (line.isCode) {
        const prevIsCode = i > 0 && layoutLines[i - 1].isCode;
        if (!prevIsCode) contentHeight += 8;
        contentHeight += codeLineHeight;
        const nextIsCode = i + 1 < layoutLines.length && layoutLines[i + 1].isCode;
        if (!nextIsCode) contentHeight += 8;
      } else {
        contentHeight += proseLineHeight;
      }
    }

    const totalHeight = Math.ceil(padY * 2 + contentHeight);
    const dpr = window.devicePixelRatio || 1;

    canvas.width = Math.floor(containerWidth * dpr);
    canvas.height = Math.floor(totalHeight * dpr);
    canvas.style.width = `${containerWidth}px`;
    canvas.style.height = `${totalHeight}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Card background
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, containerWidth, totalHeight);

    // Subtle anti-OCR background watermark
    if (watermarkLabel) {
      ctx.save();
      ctx.font = META_FONT;
      ctx.fillStyle = "rgba(148, 163, 184, 0.06)";
      ctx.translate(containerWidth / 2, totalHeight / 2);
      ctx.rotate(-0.18);
      for (let wy = -totalHeight; wy <= totalHeight; wy += 70) {
        for (let wx = -containerWidth; wx <= containerWidth; wx += 260) {
          ctx.fillText(watermarkLabel, wx, wy);
        }
      }
      ctx.restore();
    }

    // Header bar (Question number + points)
    ctx.font = META_FONT;
    ctx.fillStyle = "#38bdf8";
    ctx.textBaseline = "top";
    ctx.fillText(
      `QUESTION ${questionNumber}  •  ${points} ${points === 1 ? "POINT" : "POINTS"}`,
      padX,
      padY
    );

    // Render prose & contiguous code blocks
    let y = padY + headerHeight;
    let i = 0;

    while (i < layoutLines.length) {
      const line = layoutLines[i];

      if (line.isCode) {
        // Group consecutive code lines (including blank lines between code lines)
        const startIdx = i;
        while (
          i < layoutLines.length &&
          (layoutLines[i].isCode ||
            (layoutLines[i].isBlank &&
              i + 1 < layoutLines.length &&
              layoutLines[i + 1].isCode))
        ) {
          i++;
        }
        const blockLines = layoutLines.slice(startIdx, i);
        const blockHeight =
          16 +
          blockLines.reduce(
            (acc, l) => acc + (l.isBlank ? codeLineHeight * 0.75 : codeLineHeight),
            0
          );

        // Code box container
        ctx.fillStyle = "#020617";
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(padX, y, containerWidth - padX * 2, blockHeight, 8);
        ctx.fill();
        ctx.stroke();

        // Left sky-blue accent bar
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(padX, y + 1, 3, blockHeight - 2);

        let codeY = y + 9;
        ctx.font = CODE_FONT;
        ctx.fillStyle = "#e2e8f0";

        for (const cl of blockLines) {
          if (cl.isBlank) {
            codeY += codeLineHeight * 0.75;
          } else {
            ctx.fillText(cl.text, padX + codePadX + cl.indentPx, codeY);
            codeY += codeLineHeight;
          }
        }

        y += blockHeight + 8;
      } else if (line.isBlank) {
        y += 12;
        i++;
      } else {
        ctx.font = PROSE_FONT;
        ctx.fillStyle = "#f8fafc";
        ctx.fillText(line.text, padX, y);
        y += proseLineHeight;
        i++;
      }
    }
  }, [containerWidth, points, prompt, questionNumber, watermarkLabel]);

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      className="w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-900 select-none"
    >
      <canvas
        ref={canvasRef}
        aria-label={`Question ${questionNumber}`}
        className="block w-full pointer-events-none"
      />
    </div>
  );
}