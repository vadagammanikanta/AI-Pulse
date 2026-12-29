"use client";

import React, { useEffect, useState, useCallback } from "react";
import { FeedItem } from "@/lib/types";
import { ImportanceBadge } from "@/components/ImportanceBadge";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ItemSidePanel } from "@/components/ItemSidePanel";
import { FocusLessonModal } from "@/components/FocusLessonModal";
import { PulseLine } from "@/components/PulseLine";
import { MissionHud } from "@/components/MissionHud";
import { formatAuthors, estimateReadingTime } from "@/lib/format";
import Link from "next/link";
import {
  RefreshCw,
  AlertTriangle,
  Sparkles,
  Search,
  Bookmark,
  Zap,
  Clock,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  ArrowUpRight,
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

const CATEGORY_ACCENT: Record<string, { border: string; pill: string; dot: string }> = {
  model: {
    border: "border-l-4 border-l-[#4338F5]",
    pill: "bg-[#4338F5]/12 text-[#4338F5] dark:text-[#9D97FF]",
    dot: "bg-[#4338F5]",
  },
  paper: {
    border: "border-l-4 border-l-[#FF5A4E]",
    pill: "bg-[#FF5A4E]/12 text-[#FF5A4E]",
    dot: "bg-[#FF5A4E]",
  },
  tool: {
    border: "border-l-4 border-l-emerald-500",
    pill: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500",
  },
  api: {
    border: "border-l-4 border-l-cyan-500",
    pill: "bg-cyan-500/12 text-cyan-600 dark:text-cyan-400",
    dot: "bg-cyan-500",
  },
  news: {
    border: "border-l-4 border-l-violet-500",
    pill: "bg-violet-500/12 text-violet-600 dark:text-violet-400",
    dot: "bg-violet-500",
  },
  company: {
    border: "border-l-4 border-l-amber-500",
    pill: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
    dot: "bg-amber-500",
  },
};

export default function FeedPage() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "uncompleted" | "completed">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeSearch, setActiveSearch] = useState<string>("");

  const [selectedItem, setSelectedItem] = useState<FeedItem | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [focusItemId, setFocusItemId] = useState<number | null>(null);
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const fetchFeed = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      if (activeSearch.trim()) {
        const res = await fetch(`/api/search?q=${encodeURIComponent(activeSearch.trim())}`);
        if (!res.ok) throw new Error(`Search failed with status ${res.status}`);
        const data = await res.json();
        setItems(data);
        setSelectedItem(data[0] || null);
      } else {
        const params = new URLSearchParams();
        if (category !== "all") params.append("category", category);
        if (statusFilter === "uncompleted") params.append("completed", "false");
        if (statusFilter === "completed") params.append("completed", "true");
        params.append("limit", "40");

        const res = await fetch(`/api/feed?${params.toString()}`);
        if (!res.ok) throw new Error(`Server returned status ${res.status}`);
        const data = await res.json();
        setItems(data);
        setSelectedItem((prev) => {
          if (prev && data.some((d: FeedItem) => d.id === prev.id)) return prev;
          return data[0] || null;
        });
      }
    } catch (err: any) {
      setError(err.message || "Failed to load intelligence feed.");
    } finally {
      setLoading(false);
    }
  }, [category, activeSearch, statusFilter]);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  // Listen for Command Palette category filters
  useEffect(() => {
    const onFilter = (e: Event) => {
      const cat = (e as CustomEvent)?.detail?.category;
      if (cat) {
        setActiveSearch("");
        setSearchQuery("");
        setCategory(cat);
      }
    };
    window.addEventListener("ai-pulse-filter", onFilter);
    return () => window.removeEventListener("ai-pulse-filter", onFilter);
  }, []);

  // Keyboard triage: J/K to move, Enter to open, S to save, L for To Learn, D for Done
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (focusItemId !== null) return;

      const key = e.key.toLowerCase();
      if (key === "j") {
        e.preventDefault();
        setFocusedIdx((prev) => (items.length ? Math.min(items.length - 1, prev + 1) : -1));
      } else if (key === "k") {
        e.preventDefault();
        setFocusedIdx((prev) => (items.length ? Math.max(0, prev - 1) : -1));
      } else if (key === "enter" && focusedIdx >= 0 && items[focusedIdx]) {
        e.preventDefault();
        setSelectedItem(items[focusedIdx]);
        setDrawerOpen(true);
      } else if (key === "s") {
        const target = selectedItem || (focusedIdx >= 0 ? items[focusedIdx] : null);
        if (target) {
          e.preventDefault();
          handleSaveToggle(target.id, !target.saved);
        }
      } else if (key === "l") {
        e.preventDefault();
        const target = selectedItem || (focusedIdx >= 0 ? items[focusedIdx] : null);
        if (target && target.is_completed) {
          handleMarkDone(target.id, false);
        } else {
          setStatusFilter((prev) => (prev === "uncompleted" ? "all" : "uncompleted"));
        }
      } else if (key === "d") {
        const target = selectedItem || (focusedIdx >= 0 ? items[focusedIdx] : null);
        if (target) {
          e.preventDefault();
          handleMarkDone(target.id, !target.is_completed);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [items, focusedIdx, selectedItem, focusItemId]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSearch(searchQuery.trim());
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setActiveSearch("");
  };

  const handleSaveToggle = async (itemId: number, nextSaved: boolean) => {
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
  };

  const handleMarkDone = async (itemId: number, nextDone: boolean) => {
    setItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, is_completed: nextDone } : item))
    );
    setSelectedItem((prev) =>
      prev && prev.id === itemId ? { ...prev, is_completed: nextDone } : prev
    );
    try {
      await fetch(`/api/learning/${itemId}/complete`, {
        method: nextDone ? "POST" : "DELETE",
      });
    } catch (err) {
      console.error("Failed to mark item done", err);
    }
  };

  const visibleItems = selectedDate
    ? items.filter((it) => {
        const raw = it.published_at || it.processed_at;
        if (!raw) return false;
        const d = new Date(raw);
        return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === selectedDate;
      })
    : items;

  const showTodaysThree =
    !activeSearch &&
    !selectedDate &&
    category === "all" &&
    statusFilter === "all" &&
    visibleItems.length >= 3;
  const todaysThree = showTodaysThree ? visibleItems.slice(0, 3) : [];
  const denseFeedItems = showTodaysThree ? visibleItems.slice(3) : visibleItems;

  const openItem = (item: FeedItem) => {
    setSelectedItem(item);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      setDrawerOpen(true);
    }
  };

  const topScore = items.reduce((max, it) => Math.max(max, it.importance_score || 0), 0);
  const doneCount = items.filter((it) => it.is_completed).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#4338F5] dark:text-[#9D97FF] font-semibold">
            Mission Control
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#14162B] dark:text-[#F7F8FC]">
            AI Intelligence Feed
          </h1>
        </div>

        <button
          type="button"
          onClick={fetchFeed}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-white/5 border border-[#14162B]/15 dark:border-white/15 text-[#14162B]/80 dark:text-[#F7F8FC]/80 hover:border-[#4338F5]/50 transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#4338F5]" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Gamified Mission HUD */}
      <MissionHud topScore={topScore} totalItems={items.length} doneCount={doneCount} />

      {/* Search + Filters */}
      <div className="space-y-3">
        <form onSubmit={handleSearchSubmit} className="relative flex items-center">
          <Search className="w-4 h-4 text-[#14162B]/40 dark:text-[#F7F8FC]/40 absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search models, papers, tools"
            aria-label="Search models, papers, tools"
            className="w-full pl-10 pr-24 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-[#14162B]/15 dark:border-white/15 text-sm text-[#14162B] dark:text-[#F7F8FC] placeholder-[#14162B]/40 dark:placeholder-[#F7F8FC]/40 focus:outline-none focus:ring-2 focus:ring-[#4338F5]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-20 text-xs font-medium text-[#14162B]/50 dark:text-[#F7F8FC]/50 hover:text-[#14162B] dark:hover:text-white"
            >
              Clear
            </button>
          )}
          <button
            type="submit"
            className="absolute right-1.5 px-3 py-1.5 rounded-lg bg-[#4338F5] hover:bg-[#372CD9] text-white text-xs font-semibold transition-colors"
          >
            Search
          </button>
        </form>

        {activeSearch && (
          <div className="flex items-center justify-between bg-[#4338F5]/10 border border-[#4338F5]/30 rounded-xl px-3.5 py-2 text-xs text-[#14162B] dark:text-[#F7F8FC]">
            <span>
              Search results for <strong>&ldquo;{activeSearch}&rdquo;</strong>
            </span>
            <button type="button" onClick={handleClearSearch} className="font-semibold text-[#4338F5] dark:text-[#9D97FF] underline">
              Reset
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  category === cat.id
                    ? "bg-[#4338F5] text-white"
                    : "bg-white dark:bg-white/5 text-[#14162B]/70 dark:text-[#F7F8FC]/70 border border-[#14162B]/10 dark:border-white/10 hover:border-[#4338F5]/40"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 self-start sm:self-auto bg-[#14162B]/5 dark:bg-white/5 p-1 rounded-lg text-xs">
            {(["all", "uncompleted", "completed"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  statusFilter === st
                    ? "bg-white dark:bg-[#10132A] text-[#14162B] dark:text-white shadow-sm"
                    : "text-[#14162B]/60 dark:text-[#F7F8FC]/60"
                }`}
              >
                {st === "all" ? "All" : st === "uncompleted" ? "To Learn" : "Done"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-xl bg-[#FF5A4E]/10 border border-[#FF5A4E]/30 p-4 flex items-center gap-3 text-[#FF5A4E] text-sm">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 7-Day Pulse Line */}
      {!loading && !error && items.length > 0 && (
        <PulseLine
          items={items}
          selectedDate={selectedDate}
          onSelectDate={(d) => {
            setSelectedDate(d);
            setFocusedIdx(-1);
          }}
        />
      )}

      {/* Loading */}
      {loading ? (
        <LoadingSkeleton />
      ) : visibleItems.length === 0 && !error ? (
        <div className="text-center py-16 bg-white dark:bg-white/5 rounded-2xl border border-[#14162B]/10 dark:border-white/10">
          <Sparkles className="w-9 h-9 text-[#4338F5] mx-auto mb-3 opacity-80" />
          <h2 className="font-display text-lg font-bold">No items found</h2>
          <p className="text-sm text-[#14162B]/60 dark:text-[#F7F8FC]/60 mt-1">
            Try clearing your filters or run a pipeline cycle.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8 space-y-6 min-w-0">
          {/* Today's 3 */}
          {showTodaysThree && (
            <section aria-label="Today's 3" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#14162B]/70 dark:text-[#F7F8FC]/70">
                  Today&apos;s 3
                </h2>
                <span className="text-xs text-[#14162B]/50 dark:text-[#F7F8FC]/50">
                  Highest-signal briefings
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Lead Story */}
                {(() => {
                  const lead = todaysThree[0];
                  const leadAuthors = formatAuthors(lead.author);
                  const accent = CATEGORY_ACCENT[lead.category] || CATEGORY_ACCENT.model;
                  return (
                    <article
                      onClick={() => openItem(lead)}
                      className={`lg:col-span-7 cursor-pointer rounded-2xl p-5 sm:p-6 bg-gradient-to-br from-[#4338F5]/[0.06] via-white to-white dark:from-[#4338F5]/20 dark:via-[#10132A] dark:to-white/5 border border-[#14162B]/10 dark:border-white/15 ${accent.border} hover:shadow-lg hover:border-[#4338F5]/50 transition-all flex flex-col justify-between gap-4`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#14162B]/60 dark:text-[#F7F8FC]/60">
                            <span className={`font-mono uppercase px-2 py-0.5 rounded font-semibold ${accent.pill}`}>
                              {lead.category}
                            </span>
                            {lead.source_name && <span className="font-medium">{lead.source_name}</span>}
                            <span className="inline-flex items-center gap-1">
                              • <Clock className="w-3 h-3" /> {estimateReadingTime(lead)}
                            </span>
                            {lead.skill_area && (
                              <span className="px-2 py-0.5 rounded bg-[#14162B]/5 dark:bg-white/10 text-[11px]">
                                {lead.skill_area}
                              </span>
                            )}
                          </div>
                          <ImportanceBadge score={lead.importance_score} reason={lead.importance_reason} />
                        </div>

                        <h3 className="font-display text-xl sm:text-2xl font-bold leading-snug text-[#14162B] dark:text-[#F7F8FC]">
                          {lead.title}
                        </h3>

                        {leadAuthors && (
                          <p className="text-xs text-[#14162B]/55 dark:text-[#F7F8FC]/55">{leadAuthors}</p>
                        )}

                        <div className="space-y-2">
                          {lead.what_is_new && (
                            <p className="text-sm text-[#14162B]/85 dark:text-[#F7F8FC]/85 leading-relaxed line-clamp-2">
                              {lead.what_is_new}
                            </p>
                          )}
                          {lead.why_it_matters && (
                            <p className="text-xs text-[#14162B]/65 dark:text-[#F7F8FC]/65 leading-relaxed line-clamp-2 border-l-2 border-[#4338F5]/40 pl-2.5">
                              <strong className="text-[#4338F5] dark:text-[#9D97FF]">Why it matters:</strong>{" "}
                              {lead.why_it_matters}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-[#14162B]/10 dark:border-white/10">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFocusItemId(lead.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#4338F5] hover:bg-[#372CD9] text-white shadow-sm shadow-[#4338F5]/25 transition-colors"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          Try it in 5 minutes
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSaveToggle(lead.id, !lead.saved);
                          }}
                          className={`p-2 rounded-lg ${
                            lead.saved
                              ? "text-[#4338F5] bg-[#4338F5]/10"
                              : "text-[#14162B]/45 dark:text-[#F7F8FC]/45 hover:bg-[#14162B]/5 dark:hover:bg-white/5"
                          }`}
                          aria-label={lead.saved ? "Unsave" : "Save"}
                        >
                          <Bookmark className={`w-4 h-4 ${lead.saved ? "fill-current" : ""}`} />
                        </button>
                      </div>
                    </article>
                  );
                })()}

                {/* Two Secondary Stories */}
                <div className="lg:col-span-5 flex flex-col gap-4">
                  {todaysThree.slice(1, 3).map((story) => {
                    const accent = CATEGORY_ACCENT[story.category] || CATEGORY_ACCENT.model;
                    return (
                    <article
                      key={story.id}
                      onClick={() => openItem(story)}
                      className={`flex-1 cursor-pointer rounded-2xl p-4 sm:p-5 bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 ${accent.border} hover:shadow-md hover:border-[#4338F5]/50 transition-all flex flex-col justify-between gap-3`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-semibold ${accent.pill}`}>
                              {story.category}
                            </span>
                            <span className="text-[11px] font-mono text-[#14162B]/60 dark:text-[#F7F8FC]/60">
                              {story.source_name} • {estimateReadingTime(story)}
                            </span>
                          </div>
                          <ImportanceBadge score={story.importance_score} reason={story.importance_reason} compact />
                        </div>
                        <h3 className="font-display text-base font-bold leading-snug text-[#14162B] dark:text-[#F7F8FC] line-clamp-2">
                          {story.title}
                        </h3>
                        {story.what_is_new && (
                          <p className="text-xs text-[#14162B]/65 dark:text-[#F7F8FC]/65 line-clamp-2">
                            {story.what_is_new}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[#14162B]/10 dark:border-white/10">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFocusItemId(story.id);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#4338F5] dark:text-[#9D97FF] hover:underline"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          Try it in 5 minutes
                        </button>
                        <ChevronRight className="w-4 h-4 text-[#14162B]/40 dark:text-[#F7F8FC]/40" />
                      </div>
                    </article>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Dense Feed */}
          <section aria-label="Intelligence stream" className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#14162B]/70 dark:text-[#F7F8FC]/70">
                Stream ({denseFeedItems.length})
              </h2>
              <span className="hidden md:inline-block text-[11px] font-mono text-[#14162B]/45 dark:text-[#F7F8FC]/45">
                J/K move • Enter brief • S save • L to learn • D done
              </span>
            </div>

            <div className="rounded-2xl bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 divide-y divide-[#14162B]/10 dark:divide-white/10 overflow-hidden">
              {denseFeedItems.map((item, idx) => {
                const globalIdx = showTodaysThree ? idx + 3 : idx;
                const isKeyboardFocused = globalIdx === focusedIdx;
                return (
                <div
                  key={item.id}
                  onClick={() => {
                    setFocusedIdx(globalIdx);
                    openItem(item);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFocusedIdx(globalIdx);
                      openItem(item);
                    }
                  }}
                  className={`px-3.5 sm:px-4 py-3 flex items-center gap-3 cursor-pointer transition-colors ${
                    isKeyboardFocused
                      ? "bg-[#4338F5]/12 dark:bg-[#4338F5]/20 ring-1 ring-inset ring-[#4338F5]"
                      : "hover:bg-[#4338F5]/5 dark:hover:bg-white/[0.04]"
                  }`}
                >
                  <ImportanceBadge score={item.importance_score} reason={item.importance_reason} compact />

                  <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3">
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          (CATEGORY_ACCENT[item.category] || CATEGORY_ACCENT.model).dot
                        }`}
                        aria-hidden="true"
                      />
                      {item.is_completed && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-label="Completed" />
                      )}
                      <span className="text-sm font-medium text-[#14162B] dark:text-[#F7F8FC] truncate">
                        {item.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 text-xs text-[#14162B]/55 dark:text-[#F7F8FC]/55 shrink-0">
                      {item.skill_area && (
                        <span className="hidden md:inline-block px-2 py-0.5 rounded bg-[#14162B]/5 dark:bg-white/10 text-[10px] truncate max-w-[140px]">
                          {item.skill_area}
                        </span>
                      )}
                      <span className="truncate max-w-[130px]">{item.source_name || item.category}</span>
                      <span className="font-mono text-[11px]">{estimateReadingTime(item)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFocusItemId(item.id);
                      }}
                      className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#4338F5] dark:text-[#9D97FF] hover:bg-[#4338F5]/10"
                      title="Try it in 5 minutes"
                    >
                      <Zap className="w-3 h-3" />
                      5m
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSaveToggle(item.id, !item.saved);
                      }}
                      className={`p-1.5 rounded-md ${
                        item.saved
                          ? "text-[#4338F5]"
                          : "text-[#14162B]/40 dark:text-[#F7F8FC]/40 hover:text-[#4338F5]"
                      }`}
                      aria-label={item.saved ? "Unsave" : "Save"}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${item.saved ? "fill-current" : ""}`} />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </section>
          </div>

          {/* Sticky Live Briefing Inspector (Desktop xl+) */}
          <aside className="hidden xl:block xl:col-span-4 sticky top-20">
            {selectedItem ? (
              <div className="rounded-2xl bg-white/85 dark:bg-white/[0.04] backdrop-blur-md border border-[#14162B]/10 dark:border-white/15 p-5 space-y-4 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#4338F5] dark:text-[#9D97FF] font-semibold">
                      Live Briefing
                    </span>
                    <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-[#14162B]/5 dark:bg-white/10">
                      {selectedItem.category}
                    </span>
                  </div>
                  <ImportanceBadge
                    score={selectedItem.importance_score}
                    reason={selectedItem.importance_reason}
                  />
                </div>

                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold leading-snug text-[#14162B] dark:text-[#F7F8FC]">
                    {selectedItem.title}
                  </h3>
                  <p className="text-xs text-[#14162B]/55 dark:text-[#F7F8FC]/55">
                    {[
                      selectedItem.source_name,
                      formatAuthors(selectedItem.author),
                      estimateReadingTime(selectedItem),
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                </div>

                {selectedItem.what_is_new && (
                  <div className="rounded-xl p-3.5 bg-[#F7F8FC] dark:bg-[#10132A]/70 border border-[#14162B]/10 dark:border-white/10 space-y-1">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-[#4338F5] dark:text-[#9D97FF] font-semibold">
                      What&apos;s New
                    </p>
                    <p className="text-xs leading-relaxed text-[#14162B]/85 dark:text-[#F7F8FC]/85">
                      {selectedItem.what_is_new}
                    </p>
                  </div>
                )}

                {selectedItem.why_it_matters && (
                  <div className="rounded-xl p-3.5 bg-[#F7F8FC] dark:bg-[#10132A]/70 border border-[#14162B]/10 dark:border-white/10 space-y-1">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-[#14162B]/60 dark:text-[#F7F8FC]/60 font-semibold">
                      Why It Matters
                    </p>
                    <p className="text-xs leading-relaxed text-[#14162B]/85 dark:text-[#F7F8FC]/85">
                      {selectedItem.why_it_matters}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#14162B]/10 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setFocusItemId(selectedItem.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#4338F5] hover:bg-[#372CD9] text-white shadow-sm shadow-[#4338F5]/25"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Try it in 5 minutes
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSaveToggle(selectedItem.id, !selectedItem.saved)}
                      className={`p-2 rounded-lg border ${
                        selectedItem.saved
                          ? "border-[#4338F5]/40 bg-[#4338F5]/10 text-[#4338F5]"
                          : "border-[#14162B]/15 dark:border-white/15 text-[#14162B]/60 dark:text-[#F7F8FC]/60"
                      }`}
                      title="Save (S)"
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${selectedItem.saved ? "fill-current" : ""}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMarkDone(selectedItem.id, !selectedItem.is_completed)}
                      className={`p-2 rounded-lg border ${
                        selectedItem.is_completed
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
                          : "border-[#14162B]/15 dark:border-white/15 text-[#14162B]/60 dark:text-[#F7F8FC]/60"
                      }`}
                      title="Mark Done (D)"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <a
                    href={selectedItem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#14162B]/60 dark:text-[#F7F8FC]/60 hover:text-[#4338F5]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Original Source
                  </a>
                  <Link
                    href={`/items/${selectedItem.id}`}
                    className="inline-flex items-center gap-1 font-semibold text-[#4338F5] dark:text-[#9D97FF] hover:underline"
                  >
                    Open Full Page
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ) : null}
          </aside>
        </div>
      )}

      {/* Mobile/Tablet Side Panel */}
      <ItemSidePanel
        item={drawerOpen ? selectedItem : null}
        onClose={() => setDrawerOpen(false)}
        onSaveToggle={handleSaveToggle}
        onTryLesson={(id) => setFocusItemId(id)}
        onMarkDone={handleMarkDone}
      />

      {/* 5-Minute Focus Modal */}
      <FocusLessonModal
        itemId={focusItemId}
        onClose={() => setFocusItemId(null)}
        onCompletedChange={(id, done) => {
          setItems((prev) => prev.map((it) => (it.id === id ? { ...it, is_completed: done } : it)));
        }}
      />
    </div>
  );
}
