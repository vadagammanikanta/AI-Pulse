"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  GraduationCap,
  Flame,
  Trophy,
  CheckCircle2,
  Circle,
  Calendar,
  Sparkles,
  ArrowRight,
  RefreshCw,
  BookOpen,
  Award,
  Layers,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import { LearningSummary, QueueItem, SkillProgress } from "@/lib/types";
import { LearningMap } from "@/components/LearningMap";

export default function LearningDashboard() {
  const [summary, setSummary] = useState<LearningSummary | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [skills, setSkills] = useState<SkillProgress[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, qRes, skRes] = await Promise.all([
        fetch("/api/learning/summary"),
        fetch("/api/learning/queue?limit=5"),
        fetch("/api/learning/skills"),
      ]);

      if (!sumRes.ok || !qRes.ok || !skRes.ok) {
        throw new Error("Failed to load learning data from server");
      }

      const sumData = await sumRes.json();
      const qData = await qRes.json();
      const skData = await skRes.json();

      setSummary(sumData);
      setQueue(Array.isArray(qData) ? qData : qData.items || []);
      setSkills(Array.isArray(skData) ? skData : skData.skills || []);
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleMarkComplete = async (itemId: number) => {
    setActionLoading(itemId);
    try {
      const res = await fetch(`/api/learning/${itemId}/complete`, {
        method: "POST",
      });
      if (res.ok) {
        await fetchData();
      }
    } catch (err) {
      console.error("Failed to mark complete:", err);
    } finally {
      setActionLoading(null);
    }
  };

  const formatDateLabel = (isoDate: string) => {
    try {
      const d = new Date(isoDate);
      return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    } catch {
      return isoDate;
    }
  };

  return (
    <div className="space-y-8">
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-blue-600 dark:bg-blue-500 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
                <GraduationCap className="w-6 h-6" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">My Learning</h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Personal AI curriculum, daily streaks, and skill mastery tracking.
            </p>
          </div>

          <button
            onClick={fetchData}
            disabled={loading}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-500" : ""}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-300 text-sm">
            {error}
          </div>
        )}

        {/* Top Summary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Streak Card */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Current Streak</span>
              <Flame className="w-4 h-4 text-orange-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
                {summary?.current_streak_days ?? 0}
              </span>
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400">days</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {summary && summary.current_streak_days > 0
                ? "Keep the momentum going today!"
                : "Complete a lesson today to start a streak!"}
            </p>
          </div>

          {/* Longest Streak Card */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Longest Streak</span>
              <Trophy className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
                {summary?.longest_streak_days ?? 0}
              </span>
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400">days</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Personal all-time consistency record
            </p>
          </div>

          {/* Completed Lessons Card */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Lessons Completed</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
                {summary?.items_completed ?? 0}
              </span>
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400">mastered</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {summary?.last_completed_at
                ? `Last completed ${formatDateLabel(summary.last_completed_at)}`
                : "No completed lessons yet"}
            </p>
          </div>
        </div>

        {/* Learning Map */}
        <LearningMap skills={skills} />

        {/* 7-Day Activity Visual Bar */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-500" />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Last 7 Days Activity (Asia/Kolkata)
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Consecutive active days count towards streaks
            </span>
          </div>

          <div className="grid grid-cols-7 gap-2 sm:gap-4 pt-2">
            {(summary?.activity_7d ?? []).map((day: any, idx: number) => {
              const isToday = day.is_today ?? idx === 6;
              const isActive = day.is_active ?? day.active ?? false;
              return (
                <div
                  key={day.date}
                  className={`flex flex-col items-center justify-between p-3 rounded-xl border text-center transition-all ${
                    isActive
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
                      : "bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                  } ${isToday ? "ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-900" : ""}`}
                >
                  <span className="text-[11px] font-medium tracking-tight">
                    {day.day ?? formatDateLabel(day.date).split(",")[0]}
                  </span>
                  <div className="my-2">
                    {isActive ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500 fill-emerald-100 dark:fill-emerald-900/50" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-300 dark:text-slate-700" />
                    )}
                  </div>
                  <span className="text-[10px] font-semibold">
                    {day.count > 0 ? `${day.count} done` : isToday ? "Today" : "0"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Up Next Learning Queue */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-blue-500" />
              <h2 className="text-lg font-bold tracking-tight">Up Next in Your Queue</h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Ranked by importance, recency & skill continuity
            </span>
          </div>

          {queue.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <h3 className="font-semibold text-slate-800 dark:text-slate-200">You are all caught up!</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                No pending items in your queue. Ingest more sources or review your completed lessons below.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {queue.map((item) => (
                <div
                  key={item.item_id}
                  className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-700 transition-all shadow-sm space-y-3 group"
                >
                  {/* Recommendation Reason Banner */}
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{item.recommendation_reason}</span>
                  </div>

                  {/* Title & Metadata */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <Link
                        href={`/items/${item.item_id}`}
                        className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-1.5"
                      >
                        <span>{item.title}</span>
                        <ChevronRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity text-blue-500" />
                      </Link>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="uppercase font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {item.category}
                        </span>
                        <span>•</span>
                        <span>Score: {item.importance_score}/100</span>
                        {item.skill_gained && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium">
                              <Award className="w-3 h-3" />
                              Skill: {item.skill_gained}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      <Link
                        href={`/items/${item.item_id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>View Lesson</span>
                      </Link>

                      <button
                        onClick={() => handleMarkComplete(item.item_id)}
                        disabled={actionLoading === item.item_id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{actionLoading === item.item_id ? "Saving..." : "Mark Done"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Skills Map */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-indigo-500" />
              <h2 className="text-lg font-bold tracking-tight">Skills Mastery Map</h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {skills.length} skills tracked across all sources
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            {skills.map((s: any) => {
              const skillName = s.name || s.skill;
              const totalItems = s.total_items ?? s.item_count ?? 1;
              const completedItems = s.completed_items ?? s.completed_count ?? 0;
              const pct = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;
              return (
                <div
                  key={skillName}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-800 dark:text-slate-200 truncate pr-2">{skillName}</span>
                    <span className="text-slate-500 dark:text-slate-400 shrink-0 font-mono">
                      {completedItems}/{totalItems}
                    </span>
                  </div>

                  {/* Progress bar */}
                  <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        pct === 100
                          ? "bg-emerald-500"
                          : pct > 0
                          ? "bg-blue-500"
                          : "bg-slate-300 dark:bg-slate-700"
                      }`}
                      style={{ width: `${Math.max(pct, 4)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
