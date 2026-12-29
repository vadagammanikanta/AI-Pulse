"use client";

import React, { useMemo } from "react";
import { FeedItem } from "@/lib/types";
import { X } from "lucide-react";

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

/**
 * 7-day pulse strip — rendered ONLY when 3+ distinct days of data exist.
 */
export const PulseLine: React.FC<PulseLineProps> = ({
  items,
  selectedDate,
  onSelectDate,
}) => {
  const { buckets, activeDaysCount } = useMemo(() => {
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
        shortLabel: d.toLocaleDateString(undefined, { weekday: "short" }),
        count: stats.count,
        maxScore: stats.maxScore,
      });
    }

    const activeDays = days.filter((d) => d.count > 0).length;
    return { buckets: days, activeDaysCount: activeDays };
  }, [items]);

  if (activeDaysCount < 3) {
    return null;
  }

  return (
    <section
      aria-label="7-day pulse strip"
      className="py-2.5 border-y border-[#172033]/10 dark:border-[#E6F4EC]/10 flex flex-wrap items-center justify-between gap-3"
    >
      <span className="text-[13px] font-medium text-[#172033]/70 dark:text-[#E6F4EC]/70">
        7-day pulse
      </span>

      <div className="flex items-center gap-2 overflow-x-auto">
        {buckets.map((b) => {
          const isSelected = selectedDate === b.date;
          const heightPx = b.maxScore > 0 ? Math.max(6, Math.round((b.maxScore / 100) * 20)) : 3;
          const isHigh = b.maxScore >= 75;
          return (
            <button
              key={b.date}
              type="button"
              onClick={() => onSelectDate(isSelected ? null : b.date)}
              title={`${b.date}: ${b.count} item(s), top score ${b.maxScore}`}
              className={`flex flex-col items-center gap-1 px-2 py-1 rounded-md text-[13px] transition-colors ${
                isSelected
                  ? "bg-[#1F5EFF]/12 dark:bg-[#2EE6A6]/15 text-[#1F5EFF] dark:text-[#2EE6A6] font-semibold"
                  : "text-[#172033]/70 dark:text-[#E6F4EC]/70 hover:bg-[#172033]/5 dark:hover:bg-[#0D2119]"
              }`}
            >
              <span className="h-5 flex items-end">
                <span
                  className={`w-1.5 rounded-full ${
                    b.count === 0
                      ? "bg-[#172033]/15 dark:bg-[#E6F4EC]/15"
                      : isHigh
                      ? "bg-[#FF5C6C]"
                      : "bg-[#1F5EFF] dark:bg-[#2EE6A6]"
                  }`}
                  style={{ height: `${heightPx}px` }}
                />
              </span>
              <span>{b.shortLabel}</span>
            </button>
          );
        })}

        {selectedDate && (
          <button
            type="button"
            onClick={() => onSelectDate(null)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[13px] text-[#1F5EFF] dark:text-[#2EE6A6] hover:underline"
            aria-label="Clear day filter"
          >
            <X className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>
    </section>
  );
};
