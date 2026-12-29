"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { LearningSummary } from "@/lib/types";
import { Flame, Zap, Target, ArrowUpRight } from "lucide-react";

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
  const levelProgress = (completed % 5) / 5;
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - Math.max(0.08, levelProgress));

  return (
    <section
      aria-label="Mission HUD"
      className="grid grid-cols-2 lg:grid-cols-4 gap-3"
    >
      {/* Mastery Ring */}
      <Link
        href="/learning"
        className="group rounded-2xl p-3.5 bg-white/80 dark:bg-white/[0.04] backdrop-blur-md border border-[#4338F5]/25 hover:border-[#4338F5]/60 transition-all flex items-center justify-between gap-3 shadow-sm"
      >
        <div className="min-w-0">
          <p className="text-[10px] font-mono uppercase tracking-wider text-[#4338F5] dark:text-[#9D97FF] font-semibold flex items-center gap-1">
            Level {level}
            <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
          </p>
          <p className="font-display text-xl font-bold text-[#14162B] dark:text-white">
            {completed} <span className="text-xs font-normal opacity-65">mastered</span>
          </p>
        </div>

        <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
          <svg className="w-11 h-11 -rotate-90" viewBox="0 0 40 40" aria-hidden="true">
            <circle
              cx="20"
              cy="20"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              className="text-[#14162B]/10 dark:text-white/10"
            />
            <circle
              cx="20"
              cy="20"
              r={radius}
              fill="none"
              stroke="#4338F5"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
            />
          </svg>
          <span className="absolute text-[10px] font-mono font-bold text-[#4338F5] dark:text-[#9D97FF]">
            {completed % 5}/5
          </span>
        </div>
      </Link>

      {/* Daily Streak */}
      <div className="rounded-2xl p-3.5 bg-white/80 dark:bg-white/[0.04] backdrop-blur-md border border-[#14162B]/10 dark:border-white/10 flex items-center justify-between gap-3 shadow-sm">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-wider text-[#14162B]/55 dark:text-[#F7F8FC]/55">
            Daily Streak
          </p>
          <p className="font-display text-xl font-bold text-[#14162B] dark:text-white">
            {streak} <span className="text-xs font-normal opacity-65">days</span>
          </p>
        </div>
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            streak > 0
              ? "bg-[#FF5A4E]/15 text-[#FF5A4E]"
              : "bg-[#14162B]/5 dark:bg-white/5 text-[#14162B]/40 dark:text-[#F7F8FC]/40"
          }`}
        >
          <Flame className="w-5 h-5" />
        </div>
      </div>

      {/* Top Signal */}
      <div className="rounded-2xl p-3.5 bg-white/80 dark:bg-white/[0.04] backdrop-blur-md border border-[#14162B]/10 dark:border-white/10 flex items-center justify-between gap-3 shadow-sm">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-wider text-[#14162B]/55 dark:text-[#F7F8FC]/55">
            Top Signal
          </p>
          <p className="font-display text-xl font-bold text-[#14162B] dark:text-white">
            {topScore} <span className="text-xs font-normal opacity-65">/ 100</span>
          </p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-[#FF5A4E]/15 text-[#FF5A4E] flex items-center justify-center shrink-0">
          <Zap className="w-5 h-5" />
        </div>
      </div>

      {/* In Stream */}
      <div className="rounded-2xl p-3.5 bg-white/80 dark:bg-white/[0.04] backdrop-blur-md border border-[#14162B]/10 dark:border-white/10 flex items-center justify-between gap-3 shadow-sm">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-wider text-[#14162B]/55 dark:text-[#F7F8FC]/55">
            Active Stream
          </p>
          <p className="font-display text-xl font-bold text-[#14162B] dark:text-white">
            {totalItems} <span className="text-xs font-normal opacity-65">items</span>
          </p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
          <Target className="w-5 h-5" />
        </div>
      </div>
    </section>
  );
};
