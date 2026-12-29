import React from "react";

interface LeadHeartbeatProps {
  score: number;
}

/**
 * Signature Moment: thin heartbeat line on the lead story that draws once on load.
 * Spike amplitude reflects the story's importance score.
 */
export const LeadHeartbeat: React.FC<LeadHeartbeatProps> = ({ score }) => {
  const clamped = Math.max(10, Math.min(100, score));
  const amp = 4 + (clamped / 100) * 14; // 5.4px to 18px
  const base = 22;
  const isHigh = clamped >= 75;

  const d = [
    `M 0 ${base}`,
    `L 58 ${base}`,
    `L 68 ${base + 3}`,
    `L 78 ${base - amp}`,
    `L 88 ${base + amp * 0.45}`,
    `L 98 ${base}`,
    `L 320 ${base}`,
  ].join(" ");

  return (
    <svg
      viewBox="0 0 320 32"
      className={`w-full max-w-xs h-7 overflow-visible ${
        isHigh ? "text-[#FF5C6C]" : "text-[#1F5EFF] dark:text-[#2EE6A6]"
      }`}
      role="img"
      aria-label={`Signal strength heartbeat for score ${score}`}
    >
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.18"
        strokeWidth="1.5"
      />
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="animate-heartbeat-draw"
      />
    </svg>
  );
};
