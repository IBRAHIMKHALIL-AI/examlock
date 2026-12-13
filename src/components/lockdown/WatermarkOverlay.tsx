"use client";

interface WatermarkOverlayProps {
  studentName: string;
  studentIdentifier: string;
  enabled: boolean;
}

export function WatermarkOverlay({
  studentName,
  studentIdentifier,
  enabled,
}: WatermarkOverlayProps) {
  if (!enabled) return null;

  const stamp = `${studentName} (${studentIdentifier}) • EXAMLOCK`;
  const tiles = Array.from({ length: 18 });

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden select-none"
    >
      <div className="grid h-full w-full grid-cols-3 gap-12 p-8 opacity-[0.06]">
        {tiles.map((_, index) => (
          <div
            key={index}
            className="flex items-center justify-center -rotate-24 text-xs font-mono font-semibold tracking-wider text-white whitespace-nowrap"
          >
            {stamp}
          </div>
        ))}
      </div>
    </div>
  );
}