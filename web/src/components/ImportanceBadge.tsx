"use client";

import React, { useState } from "react";

interface ImportanceBadgeProps {
  score: number;
  reason?: string | null;
}

/**
 * Single score indicator with both hover tooltip and tap-to-explain popover.
 * Red (#FF5C6C) is reserved strictly for high-priority items (>= 75).
 */
export const ImportanceBadge: React.FC<ImportanceBadgeProps> = ({
  score,
  reason,
}) => {
  const [open, setOpen] = useState(false);
  const isHigh = score >= 75;
  const isMedium = score >= 55 && score < 75;

  const tierLabel = isHigh ? "High Priority" : isMedium ? "Notable" : "Standard";
  const explanation = reason
    ? `${score}/100 (${tierLabel}): ${reason}`
    : `${score}/100 (${tierLabel}) — AI-assessed signal based on novelty, impact, and relevance.`;

  const styleClass = isHigh
    ? "text-[#FF5C6C] border-[#FF5C6C]/45 bg-[#FF5C6C]/10"
    : isMedium
    ? "text-[#1F5EFF] dark:text-[#2EE6A6] border-[#1F5EFF]/35 dark:border-[#2EE6A6]/35 bg-[#1F5EFF]/10 dark:bg-[#2EE6A6]/10"
    : "text-[#172033]/75 dark:text-[#E6F4EC]/75 border-[#172033]/20 dark:border-[#E6F4EC]/20 bg-transparent";

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onBlur={() => setOpen(false)}
        title={explanation}
        aria-label={`Score ${explanation}`}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[13px] font-mono font-semibold border tabular-nums transition-colors ${styleClass}`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            isHigh
              ? "bg-[#FF5C6C]"
              : isMedium
              ? "bg-[#1F5EFF] dark:bg-[#2EE6A6]"
              : "bg-current opacity-60"
          }`}
          aria-hidden="true"
        />
        <span>{score}</span>
      </button>

      {open && (
        <span
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-full mt-1.5 z-30 w-64 p-3 rounded-lg bg-[#172033] dark:bg-[#0D2119] text-[#F6F8FB] dark:text-[#E6F4EC] border border-[#E6F4EC]/15 shadow-lg text-[13px] leading-snug text-left"
        >
          {explanation}
        </span>
      )}
    </span>
  );
};
