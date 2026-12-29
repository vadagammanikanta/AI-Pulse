import React from "react";

interface ImportanceBadgeProps {
  score: number;
  reason?: string | null;
  compact?: boolean;
}

/**
 * Single score indicator with tooltip explanation.
 * Uses signal coral (#FF5A4E) exclusively for high-priority items (>= 75).
 */
export const ImportanceBadge: React.FC<ImportanceBadgeProps> = ({
  score,
  reason,
  compact = false,
}) => {
  const isHigh = score >= 75;
  const isMedium = score >= 55 && score < 75;

  const badgeStyle = isHigh
    ? "bg-[#FF5A4E]/12 text-[#FF5A4E] border-[#FF5A4E]/35"
    : isMedium
    ? "bg-[#4338F5]/12 text-[#4338F5] dark:text-[#9D97FF] border-[#4338F5]/30"
    : "bg-[#14162B]/5 dark:bg-white/5 text-[#14162B]/70 dark:text-[#F7F8FC]/70 border-[#14162B]/15 dark:border-white/15";

  const tierLabel = isHigh ? "High Priority" : isMedium ? "Notable" : "Standard";
  const tooltip = reason
    ? `Importance ${score}/100 (${tierLabel}): ${reason}`
    : `Importance ${score}/100 (${tierLabel}) — AI-assessed signal strength based on novelty, impact, and relevance.`;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-mono font-semibold border tabular-nums cursor-help ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs"
      } ${badgeStyle}`}
      title={tooltip}
      aria-label={tooltip}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          isHigh ? "bg-[#FF5A4E]" : isMedium ? "bg-[#4338F5]" : "bg-current opacity-60"
        }`}
        aria-hidden="true"
      />
      <span>{score}</span>
    </span>
  );
};
