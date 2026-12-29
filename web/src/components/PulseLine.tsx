"use client";

import React, { useMemo } from "react";
import { FeedItem } from "@/lib/types";
import { Activity, X } from "lucide-react";

interface PulseLineProps {
  items: FeedItem[];
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
}

interface DayBucket {
  date: string;
  shortLabel: string;
  count: number;
  maxScore: number;
}

export const PulseLine: React.FC<PulseLineProps> = ({
  items,
  selectedDate,
  onSelectDate,
}) => {
  const buckets: DayBucket[] = useMemo(() => {
    const days: DayBucket[] = [];
    const now = new Date();
    const byDate = new Map<string, { count: number; maxScore: number }>();

    for (const item of items) {
      const raw = item.published_at || item.processed_at;
      if (!raw) continue;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) continue;
      const key = d.toISOString().slice(0, 10);
      const cur = byDate.get(key) || { count: 0, maxScore: 0 };
      cur.count += 1;
      cur.maxScore = Math.max(cur.maxScore, item.importance_score || 0);
      byDate.set(key, cur);
    }

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setUTCDate(now.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      const stats = byDate.get(key) || { count: 0, maxScore: 0 };
      days.push({
        date: key,
        shortLabel: d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" }),
        count: stats.count,
        maxScore: stats.maxScore,
      });
    }
    return days;
  }, [items]);

  const baseline = 36;
  const slotWidth = 100;
  const points = buckets
    .map((b, idx) => {
      const cx = idx * slotWidth + 50;
      const amp = b.maxScore > 0 ? Math.max(8, (b.maxScore / 100) * 28) : 0;
      if (amp === 0) {
        return `${cx - 35},${baseline} ${cx + 35},${baseline}`;
      }
      return [
        `${cx - 22},${baseline}`,
        `${cx - 10},${baseline + 3}`,
        `${cx},${baseline - amp}`,
        `${cx + 9},${baseline + 5}`,
        `${cx + 18},${baseline}`,
      ].join(" ");
    })
    .join(" ");

  return (
    <section
      aria-label="7-day pulse line"
      className="rounded-2xl bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 px-4 py-3 flex flex-col md:flex-row md:items-center gap-3"
    >
      <div className="flex items-center justify-between md:w-44 shrink-0">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#14162B]/80 dark:text-[#F7F8FC]/80">
          <Activity className="w-3.5 h-3.5 text-[#4338F5]" />
          <span className="font-display uppercase tracking-wider">7-Day Pulse</span>
        </div>
        {selectedDate && (
          <button
            type="button"
            onClick={() => onSelectDate(null)}
            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#4338F5]/15 text-[#4338F5] dark:text-[#9D97FF]"
          >
            <span>{selectedDate.slice(5)}</span>
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <svg
          viewBox="0 0 700 44"
          className="w-full h-10 overflow-visible"
          role="img"
          aria-label="7-day release importance heartbeat timeline"
        >
          <defs>
            <linearGradient id="pulseGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#4338F5" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#4338F5" stopOpacity="1" />
            </linearGradient>
          </defs>
          <line
            x1="0"
            y1={baseline}
            x2="700"
            y2={baseline}
            stroke="currentColor"
            className="text-[#14162B]/10 dark:text-white/10"
            strokeWidth="1"
          />
          <polyline
            fill="none"
            stroke="url(#pulseGrad)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points}
          />
          {buckets.map((b, idx) => {
            const cx = idx * slotWidth + 50;
            const amp = b.maxScore > 0 ? Math.max(8, (b.maxScore / 100) * 28) : 0;
            const cy = baseline - amp;
            const isSelected = selectedDate === b.date;
            const isHigh = b.maxScore >= 75;
            return (
              <g
                key={b.date}
                className="cursor-pointer"
                onClick={() => onSelectDate(isSelected ? null : b.date)}
              >
                <rect x={idx * slotWidth} y={0} width={slotWidth} height={44} fill="transparent" />
                {b.count > 0 && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 4.5 : 3}
                    fill={isHigh ? "#FF5A4E" : "#4338F5"}
                  />
                )}
              </g>
            );
          })}
        </svg>

        <div className="grid grid-cols-7 gap-1">
          {buckets.map((b) => {
            const isSelected = selectedDate === b.date;
            return (
              <button
                key={b.date}
                type="button"
                onClick={() => onSelectDate(isSelected ? null : b.date)}
                title={`${b.date}: ${b.count} item(s), top score ${b.maxScore}`}
                className={`text-center py-0.5 rounded text-[10px] font-mono transition-colors ${
                  isSelected
                    ? "bg-[#4338F5] text-white font-semibold"
                    : b.count > 0
                    ? "text-[#14162B]/80 dark:text-[#F7F8FC]/85 font-semibold hover:bg-[#4338F5]/10"
                    : "text-[#14162B]/40 dark:text-[#F7F8FC]/40 hover:bg-[#14162B]/5 dark:hover:bg-white/5"
                }`}
              >
                {b.shortLabel}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
