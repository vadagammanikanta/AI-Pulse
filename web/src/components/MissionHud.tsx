"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { LearningSummary } from "@/lib/types";
import { Flame, Trophy, Zap, Target } from "lucide-react";

interface MissionHudProps {
  topScore: number;
  totalItems: number;
  doneCount: number;
}

export const MissionHud: React.FC<MissionHudProps> = ({
  topScore,
  totalItems,
  doneCount,
}) => {
  const [summary, setSummary] = useState<LearningSummary | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/learning/summary")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setSummary(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [doneCount]);

  const completed = summary?.items_completed ?? doneCount;
  const streak = summary?.current_streak_days ?? 0;
  const level = Math.floor(completed / 5) + 1;
  const levelProgressPct = ((completed % 5) / 5) * 100;

  return (
    <section
      aria-label="Mission HUD"
      className="grid grid-cols-2 lg:grid-cols-4 gap-3"
    >
      {/* Streak */}
      <div className="rounded-2xl p-3.5 bg-gradient-to-br from-[#FF5A4E]/15 via-white to-white dark:from-[#FF5A4E]/20 dark:via-white/5 dark:to-white/5 border border-[#FF5A4E]/25 flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-wider text-[#14162B]/60 dark:text-[#F7F8FC]/60">
            Daily Streak
          </p>
          <p className="font-display text-xl font-bold text-[#14162B] dark:text-white">
            {streak} <span className="text-xs font-normal opacity-70">days</span>
          </p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-[#FF5A4E]/15 text-[#FF5A4E] flex items-center justify-center shrink-0">
          <Flame className="w-5 h-5" />
        </div>
      </div>

      {/* Level & Mastery */}
      <Link
        href="/learning"
        className="rounded-2xl p-3.5 bg-gradient-to-br from-[#4338F5]/15 via-white to-white dark:from-[#4338F5]/25 dark:via-white/5 dark:to-white/5 border border-[#4338F5]/25 hover:border-[#4338F5]/60 transition-colors flex flex-col justify-between gap-1.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#14162B]/60 dark:text-[#F7F8FC]/60">
              Level {level} • Mastery
            </p>
            <p className="font-display text-xl font-bold text-[#14162B] dark:text-white">
              {completed} <span className="text-xs font-normal opacity-70">lessons</span>
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-[#4338F5]/15 text-[#4338F5] dark:text-[#9D97FF] flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
        </div>
        <div className="h-1.5 w-full rounded-full bg-[#14162B]/10 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-[#4338F5]"
            style={{ width: `${Math.max(8, levelProgressPct)}%` }}
          />
        </div>
      </Link>

      {/* Top Signal */}
      <div className="rounded-2xl p-3.5 bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-wider text-[#14162B]/60 dark:text-[#F7F8FC]/60">
            Top Signal
          </p>
          <p className="font-display text-xl font-bold text-[#14162B] dark:text-white">
            {topScore} <span className="text-xs font-normal opacity-70">/ 100</span>
          </p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
          <Zap className="w-5 h-5" />
        </div>
      </div>

      {/* Feed Queue */}
      <div className="rounded-2xl p-3.5 bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-wider text-[#14162B]/60 dark:text-[#F7F8FC]/60">
            In Stream
          </p>
          <p className="font-display text-xl font-bold text-[#14162B] dark:text-white">
            {totalItems} <span className="text-xs font-normal opacity-70">briefings</span>
          </p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
          <Target className="w-5 h-5" />
        </div>
      </div>
    </section>
  );
};
