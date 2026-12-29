"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { FeedItem, LearningSummary } from "@/lib/types";
import { ImportanceBadge } from "@/components/ImportanceBadge";
import { LeadHeartbeat } from "@/components/LeadHeartbeat";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ItemSidePanel } from "@/components/ItemSidePanel";
import { FocusLessonModal } from "@/components/FocusLessonModal";
import { PulseLine } from "@/components/PulseLine";
import { formatAuthors, estimateReadingTime } from "@/lib/format";
import {
  RefreshCw,
  AlertTriangle,
  Sparkles,
  Search,
  Bookmark,
  Zap,
  CheckCircle2,
  Flame,
} from "lucide-react";

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "model", label: "Models" },
  { id: "paper", label: "Papers" },
  { id: "tool", label: "Tools" },
  { id: "news", label: "News" },
  { id: "api", label: "APIs" },
  { id: "company", label: "Company" },
];

function getCtaStyle(score: number): string {
  if (score >= 75) {
    return "bg-[#FF5C6C] hover:opacity-90 text-white";
  }
  if (score >= 55) {
    return "bg-[#1F5EFF] dark:bg-[#2EE6A6] hover:opacity-90 text-white dark:text-[#06140F]";
  }
  return "border border-[#172033]/25 dark:border-[#E6F4EC]/25 hover:border-[#1F5EFF] dark:hover:border-[#2EE6A6] text-[#172033] dark:text-[#E6F4EC]";
}

export default function FeedPage() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [summary, setSummary] = useState<LearningSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "uncompleted" | "completed">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeSearch, setActiveSearch] = useState<string>("");

  // Right panel opens ONLY when a story is selected
  const [selectedItem, setSelectedItem] = useState<FeedItem | null>(null);
  const [focusItemId, setFocusItemId] = useState<number | null>(null);
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const fetchSummary = useCallback(() => {
    fetch("/api/learning/summary")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setSummary(data);
      })
      .catch(() => {});
  }, []);

  const fetchFeed = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      if (activeSearch.trim()) {
        const res = await fetch(`/api/search?q=${encodeURIComponent(activeSearch.trim())}`);
        if (!res.ok) throw new Error(`Search failed with status ${res.status}`);
        const data: FeedItem[] = await res.json();
        setItems(data);
      } else {
        const params = new URLSearchParams();
        if (category !== "all") params.append("category", category);
        if (statusFilter === "uncompleted") params.append("completed", "false");
        if (statusFilter === "completed") params.append("completed", "true");
        params.append("limit", "40");

        const res = await fetch(`/api/feed?${params.toString()}`);
        if (!res.ok) throw new Error(`Server returned status ${res.status}`);
        const data: FeedItem[] = await res.json();
        setItems(data);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load feed.");
    } finally {
      setLoading(false);
    }
  }, [category, activeSearch, statusFilter]);

  useEffect(() => {
    fetchFeed();
    fetchSummary();
  }, [fetchFeed, fetchSummary]);

  // Listen for Left Rail / Command Palette category filters
  useEffect(() => {
    const onFilter = (e: Event) => {
      const cat = (e as CustomEvent)?.detail?.category;
      if (cat) {
        setActiveSearch("");
        setSearchQuery("");
        setSelectedDate(null);
        setCategory(cat);
      }
    };
    window.addEventListener("ai-pulse-filter", onFilter);
    return () => window.removeEventListener("ai-pulse-filter", onFilter);
  }, []);

  // Deduplicate stories so the same story never appears twice on one screen
  const dedupedItems = useMemo(() => {
    const seenIds = new Set<number>();
    const seenUrls = new Set<string>();
    const out: FeedItem[] = [];
    for (const item of items) {
      if (seenIds.has(item.id)) continue;
      if (item.url && seenUrls.has(item.url)) continue;
      seenIds.add(item.id);
      if (item.url) seenUrls.add(item.url);
      out.push(item);
    }
    return out;
  }, [items]);

  const visibleItems = useMemo(() => {
    if (!selectedDate) return dedupedItems;
    return dedupedItems.filter((it) => {
      const raw = it.published_at || it.processed_at;
      if (!raw) return false;
      const d = new Date(raw);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === selectedDate;
    });
  }, [dedupedItems, selectedDate]);

  const handleSaveToggle = useCallback(async (itemId: number, nextSaved: boolean) => {
    setItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, saved: nextSaved } : item))
    );
    setSelectedItem((prev) => (prev && prev.id === itemId ? { ...prev, saved: nextSaved } : prev));
    try {
      await fetch(`/api/items/${itemId}/save`, {
        method: nextSaved ? "POST" : "DELETE",
      });
    } catch (err) {
      console.error("Failed to save item", err);
    }
  }, []);

  const handleMarkDone = useCallback(
    async (itemId: number, nextDone: boolean) => {
      setItems((prev) =>
        prev.map((item) => (item.id === itemId ? { ...item, is_completed: nextDone } : item))
      );
      setSelectedItem((prev) =>
        prev && prev.id === itemId ? { ...prev, is_completed: nextDone } : prev
      );
      try {
        const res = await fetch(`/api/learning/${itemId}/complete`, {
          method: nextDone ? "POST" : "DELETE",
        });
        if (res.ok) fetchSummary();
      } catch (err) {
        console.error("Failed to update learning status", err);
      }
    },
    [fetchSummary]
  );

  // Keyboard shortcuts: J/K move, Enter open, S save, L To Learn, D Done
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (focusItemId !== null) return;

      const key = e.key.toLowerCase();
      if (key === "j") {
        e.preventDefault();
        setFocusedIdx((prev) =>
          visibleItems.length ? Math.min(visibleItems.length - 1, prev + 1) : -1
        );
      } else if (key === "k") {
        e.preventDefault();
        setFocusedIdx((prev) => (visibleItems.length ? Math.max(0, prev - 1) : -1));
      } else if (key === "enter" && focusedIdx >= 0 && visibleItems[focusedIdx]) {
        e.preventDefault();
        setSelectedItem(visibleItems[focusedIdx]);
      } else if (key === "s") {
        const target = selectedItem || (focusedIdx >= 0 ? visibleItems[focusedIdx] : null);
        if (target) {
          e.preventDefault();
          handleSaveToggle(target.id, !target.saved);
        }
      } else if (key === "l") {
        e.preventDefault();
        const target = selectedItem || (focusedIdx >= 0 ? visibleItems[focusedIdx] : null);
        if (target && target.is_completed) {
          handleMarkDone(target.id, false);
        } else {
          setStatusFilter((prev) => (prev === "uncompleted" ? "all" : "uncompleted"));
        }
      } else if (key === "d") {
        const target = selectedItem || (focusedIdx >= 0 ? visibleItems[focusedIdx] : null);
        if (target) {
          e.preventDefault();
          handleMarkDone(target.id, !target.is_completed);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visibleItems, focusedIdx, selectedItem, focusItemId, handleSaveToggle, handleMarkDone]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSearch(searchQuery.trim());
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setActiveSearch("");
  };

  const showSpotlight =
    !activeSearch &&
    !selectedDate &&
    category === "all" &&
    statusFilter === "all" &&
    visibleItems.length >= 3;

  const leadStory = showSpotlight ? visibleItems[0] : null;
  const secondaryStories = showSpotlight ? visibleItems.slice(1, 3) : [];
  const compactItems = showSpotlight ? visibleItems.slice(3) : visibleItems;

  const streakDays = summary?.current_streak_days ?? 0;
  const lessonsDone = summary?.items_completed ?? 0;

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* Centre Stream */}
      <div className="flex-1 min-w-0 w-full space-y-5">
        {/* Slim single-line status + refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#172033]/10 dark:border-[#E6F4EC]/10">
          <div className="flex items-center gap-4 text-[13px] font-medium text-[#172033]/80 dark:text-[#E6F4EC]/80">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-[#FF5C6C]" aria-hidden="true" />
              <span>
                Streak: <strong>{streakDays}</strong> {streakDays === 1 ? "day" : "days"}
              </span>
            </span>
            <span aria-hidden="true" className="text-[#172033]/25 dark:text-[#E6F4EC]/25">•</span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#1F5EFF] dark:text-[#2EE6A6]" aria-hidden="true" />
              <span>
                <strong>{lessonsDone}</strong> lessons done
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1 text-[13px]">
              {(["all", "uncompleted", "completed"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    statusFilter === st
                      ? "bg-[#1F5EFF]/10 dark:bg-[#2EE6A6]/15 text-[#1F5EFF] dark:text-[#2EE6A6]"
                      : "text-[#172033]/65 dark:text-[#E6F4EC]/65 hover:text-[#172033] dark:hover:text-[#E6F4EC]"
                  }`}
                >
                  {st === "all" ? "All" : st === "uncompleted" ? "To Learn" : "Done"}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={fetchFeed}
              disabled={loading}
              aria-label="Refresh feed"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[13px] font-medium text-[#172033]/75 dark:text-[#E6F4EC]/75 hover:bg-[#172033]/5 dark:hover:bg-[#0D2119]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Search + Mobile Category Chips */}
        <div className="space-y-2.5">
          <form onSubmit={handleSearchSubmit} className="relative flex items-center">
            <Search className="w-4 h-4 text-[#172033]/45 dark:text-[#E6F4EC]/45 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search models, papers, tools"
              aria-label="Search models, papers, tools"
              className="w-full pl-9 pr-24 py-2 rounded-lg bg-white dark:bg-[#0D2119] border border-[#172033]/15 dark:border-[#E6F4EC]/15 text-[14px] text-[#172033] dark:text-[#E6F4EC] placeholder-[#172033]/45 dark:placeholder-[#E6F4EC]/45 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-20 text-[13px] font-medium text-[#172033]/60 dark:text-[#E6F4EC]/60 hover:underline"
              >
                Clear
              </button>
            )}
            <button
              type="submit"
              className="absolute right-1.5 px-3 py-1 rounded-md bg-[#1F5EFF] dark:bg-[#2EE6A6] text-white dark:text-[#06140F] text-[13px] font-semibold"
            >
              Search
            </button>
          </form>

          {/* Mobile category filter strip (desktop uses Left Rail) */}
          <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1 rounded-full text-[13px] font-medium whitespace-nowrap transition-colors ${
                  category === cat.id
                    ? "bg-[#1F5EFF] dark:bg-[#2EE6A6] text-white dark:text-[#06140F]"
                    : "text-[#172033]/70 dark:text-[#E6F4EC]/70 border border-[#172033]/15 dark:border-[#E6F4EC]/15"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {activeSearch && (
            <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-[#1F5EFF]/10 dark:bg-[#2EE6A6]/10 text-[13px]">
              <span>
                Results for <strong>&ldquo;{activeSearch}&rdquo;</strong>
              </span>
              <button
                type="button"
                onClick={handleClearSearch}
                className="font-semibold text-[#1F5EFF] dark:text-[#2EE6A6] hover:underline"
              >
                Reset
              </button>
            </div>
          )}
        </div>

        {/* Error */}
        {error && (
          <div
            role="alert"
            className="py-4 px-4 rounded-lg bg-[#FF5C6C]/10 border border-[#FF5C6C]/35 flex items-center justify-between gap-3 text-[#FF5C6C] text-[14px]"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={fetchFeed}
              className="text-[13px] font-semibold underline"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading / Empty / Content */}
        {loading ? (
          <LoadingSkeleton />
        ) : visibleItems.length === 0 && !error ? (
          <div className="py-16 text-center space-y-2 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10">
            <Sparkles className="w-7 h-7 text-[#1F5EFF] dark:text-[#2EE6A6] mx-auto opacity-80" />
            <h2 className="font-display text-lg font-bold">No stories match</h2>
            <p className="text-[14px] text-[#172033]/65 dark:text-[#E6F4EC]/65">
              Clear your filters or run a pipeline cycle to fetch updates.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Lead Story — visible without scrolling on a laptop */}
            {leadStory && (
              <article
                aria-label="Lead story"
                onClick={() => {
                  setFocusedIdx(0);
                  setSelectedItem(leadStory);
                }}
                className={`cursor-pointer pb-6 border-b border-[#172033]/10 dark:border-[#E6F4EC]/10 space-y-3 ${
                  focusedIdx === 0 ? "ring-2 ring-[#1F5EFF] dark:ring-[#2EE6A6] rounded-lg p-3 -m-3" : ""
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <LeadHeartbeat score={leadStory.importance_score} />
                  <ImportanceBadge
                    score={leadStory.importance_score}
                    reason={leadStory.importance_reason}
                  />
                </div>

                <h1 className="font-display text-2xl sm:text-[26px] font-bold leading-snug text-[#172033] dark:text-[#E6F4EC] line-clamp-3">
                  {leadStory.title}
                </h1>

                <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#172033]/65 dark:text-[#E6F4EC]/65">
                  <span className="uppercase font-medium text-[#1F5EFF] dark:text-[#2EE6A6]">
                    {leadStory.category}
                  </span>
                  {leadStory.source_name && <span>• {leadStory.source_name}</span>}
                  {formatAuthors(leadStory.author) && (
                    <span>• {formatAuthors(leadStory.author)}</span>
                  )}
                  <span>• {estimateReadingTime(leadStory)}</span>
                </div>

                {leadStory.what_is_new && (
                  <p className="text-[15px] leading-relaxed text-[#172033]/85 dark:text-[#E6F4EC]/85 line-clamp-2">
                    {leadStory.what_is_new}
                  </p>
                )}

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFocusItemId(leadStory.id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[14px] font-semibold transition-opacity ${getCtaStyle(
                      leadStory.importance_score
                    )}`}
                  >
                    <Zap className="w-4 h-4" />
                    Try it in 5 minutes
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSaveToggle(leadStory.id, !leadStory.saved);
                    }}
                    aria-label={leadStory.saved ? "Remove from saved" : "Save story"}
                    className={`p-2 rounded-lg border transition-colors ${
                      leadStory.saved
                        ? "border-[#1F5EFF] dark:border-[#2EE6A6] text-[#1F5EFF] dark:text-[#2EE6A6]"
                        : "border-[#172033]/15 dark:border-[#E6F4EC]/15 text-[#172033]/65 dark:text-[#E6F4EC]/65"
                    }`}
                  >
                    <Bookmark className={`w-4 h-4 ${leadStory.saved ? "fill-current" : ""}`} />
                  </button>
                </div>
              </article>
            )}

            {/* Two Secondary Stories */}
            {secondaryStories.length > 0 && (
              <section
                aria-label="Secondary stories"
                className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-6 border-b border-[#172033]/10 dark:border-[#E6F4EC]/10"
              >
                {secondaryStories.map((story, idx) => {
                  const globalIdx = idx + 1;
                  return (
                    <article
                      key={story.id}
                      onClick={() => {
                        setFocusedIdx(globalIdx);
                        setSelectedItem(story);
                      }}
                      className={`cursor-pointer flex flex-col justify-between gap-3 ${
                        focusedIdx === globalIdx
                          ? "ring-2 ring-[#1F5EFF] dark:ring-[#2EE6A6] rounded-lg p-2 -m-2"
                          : ""
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[13px] text-[#172033]/65 dark:text-[#E6F4EC]/65">
                          <span>
                            {story.source_name || story.category} • {estimateReadingTime(story)}
                          </span>
                          <ImportanceBadge
                            score={story.importance_score}
                            reason={story.importance_reason}
                          />
                        </div>

                        <h2 className="font-display text-lg font-bold leading-snug text-[#172033] dark:text-[#E6F4EC] line-clamp-3">
                          {story.title}
                        </h2>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFocusItemId(story.id);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold transition-opacity ${getCtaStyle(
                            story.importance_score
                          )}`}
                        >
                          <Zap className="w-3.5 h-3.5" />
                          Try it in 5 minutes
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSaveToggle(story.id, !story.saved);
                          }}
                          aria-label={story.saved ? "Remove from saved" : "Save story"}
                          className="p-1.5 text-[#172033]/55 dark:text-[#E6F4EC]/55 hover:text-[#1F5EFF] dark:hover:text-[#2EE6A6]"
                        >
                          <Bookmark className={`w-4 h-4 ${story.saved ? "fill-current text-[#1F5EFF] dark:text-[#2EE6A6]" : ""}`} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}

            {/* 7-day pulse — shown ONLY when 3+ days of data exist */}
            <PulseLine
              items={dedupedItems}
              selectedDate={selectedDate}
              onSelectDate={(d) => {
                setSelectedDate(d);
                setFocusedIdx(-1);
              }}
            />

            {/* Compact List with thin dividers */}
            {compactItems.length > 0 && (
              <section aria-label="More stories">
                <div className="flex items-center justify-between pb-2">
                  <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#172033]/65 dark:text-[#E6F4EC]/65">
                    More today ({compactItems.length})
                  </h2>
                  <span className="hidden md:inline text-[13px] font-mono text-[#172033]/50 dark:text-[#E6F4EC]/50">
                    J/K move • Enter open • S save • D learned
                  </span>
                </div>

                <div className="divide-y divide-[#172033]/10 dark:divide-[#E6F4EC]/10 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10">
                  {compactItems.map((item, idx) => {
                    const globalIdx = showSpotlight ? idx + 3 : idx;
                    const isFocused = globalIdx === focusedIdx;
                    const isSelected = selectedItem?.id === item.id;
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setFocusedIdx(globalIdx);
                          setSelectedItem(item);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setFocusedIdx(globalIdx);
                            setSelectedItem(item);
                          }
                        }}
                        className={`py-3.5 px-2 -mx-2 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                          isFocused || isSelected
                            ? "bg-[#1F5EFF]/8 dark:bg-[#0D2119]"
                            : "hover:bg-[#172033]/[0.03] dark:hover:bg-[#0D2119]/60"
                        }`}
                      >
                        <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3">
                          <ImportanceBadge
                            score={item.importance_score}
                            reason={item.importance_reason}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[14px] font-medium text-[#172033] dark:text-[#E6F4EC] line-clamp-2">
                              {item.title}
                            </p>
                            <p className="text-[13px] text-[#172033]/60 dark:text-[#E6F4EC]/60">
                              {item.source_name || item.category} • {estimateReadingTime(item)}
                              {item.is_completed ? " • Learned" : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFocusItemId(item.id);
                            }}
                            className={`inline-flex items-center gap-1 px-3 py-1 rounded-md text-[13px] font-semibold transition-opacity ${getCtaStyle(
                              item.importance_score
                            )}`}
                          >
                            <Zap className="w-3.5 h-3.5" />
                            Try it in 5 minutes
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSaveToggle(item.id, !item.saved);
                            }}
                            aria-label={item.saved ? "Remove from saved" : "Save story"}
                            className="p-1.5 text-[#172033]/55 dark:text-[#E6F4EC]/55 hover:text-[#1F5EFF] dark:hover:text-[#2EE6A6]"
                          >
                            <Bookmark
                              className={`w-4 h-4 ${
                                item.saved ? "fill-current text-[#1F5EFF] dark:text-[#2EE6A6]" : ""
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Right Panel (Desktop: opens ONLY when a story is selected) / Full-screen on Mobile */}
      <ItemSidePanel
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onSaveToggle={handleSaveToggle}
        onTryLesson={(id) => setFocusItemId(id)}
        onMarkDone={handleMarkDone}
      />

      {/* 5-Minute Focus View */}
      <FocusLessonModal
        itemId={focusItemId}
        onClose={() => setFocusItemId(null)}
        onCompletedChange={(id, done) => {
          setItems((prev) =>
            prev.map((it) => (it.id === id ? { ...it, is_completed: done } : it))
          );
          fetchSummary();
        }}
      />
    </div>
  );
}
