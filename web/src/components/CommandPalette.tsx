"use client";

import React, { useEffect, useState, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import { FeedItem } from "@/lib/types";
import {
  Search,
  Sun,
  Moon,
  Filter,
  Bookmark,
  Radio,
  GraduationCap,
  Server,
  X,
  CornerDownLeft,
} from "lucide-react";

interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FeedItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setResults([]);
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (res.ok) {
          const data: FeedItem[] = await res.json();
          setResults(data.slice(0, 6));
          setActiveIdx(0);
        }
      } catch {
        // ignore transient search errors
      } finally {
        setSearching(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [query, open]);

  const applyFilter = (category: string) => {
    setOpen(false);
    if (pathname.startsWith("/feed")) {
      window.dispatchEvent(new CustomEvent("ai-pulse-filter", { detail: { category } }));
    } else {
      router.push(`/feed?category=${category}`);
    }
  };

  const toggleTheme = () => {
    const isDark = localStorage.getItem("theme") !== "light";
    const nextDark = !isDark;
    localStorage.setItem("theme", nextDark ? "dark" : "light");
    document.documentElement.classList.toggle("dark", nextDark);
    window.dispatchEvent(new Event("ai-pulse-theme-change"));
    setOpen(false);
  };

  const baseActions: PaletteAction[] = [
    {
      id: "theme",
      label: "Switch theme (Light / Dark)",
      hint: "Theme",
      icon: (
        <>
          <Sun className="w-4 h-4 hidden dark:block" />
          <Moon className="w-4 h-4 block dark:hidden" />
        </>
      ),
      run: toggleTheme,
    },
    {
      id: "filter-all",
      label: "Filter feed: All categories",
      hint: "Filter",
      icon: <Filter className="w-4 h-4" />,
      run: () => applyFilter("all"),
    },
    {
      id: "filter-model",
      label: "Filter feed: Models",
      hint: "Filter",
      icon: <Filter className="w-4 h-4" />,
      run: () => applyFilter("model"),
    },
    {
      id: "filter-paper",
      label: "Filter feed: Papers",
      hint: "Filter",
      icon: <Filter className="w-4 h-4" />,
      run: () => applyFilter("paper"),
    },
    {
      id: "filter-tool",
      label: "Filter feed: Tools",
      hint: "Filter",
      icon: <Filter className="w-4 h-4" />,
      run: () => applyFilter("tool"),
    },
    {
      id: "nav-feed",
      label: "Go to Feed",
      hint: "Navigate",
      icon: <Radio className="w-4 h-4" />,
      run: () => {
        setOpen(false);
        router.push("/feed");
      },
    },
    {
      id: "nav-learning",
      label: "Go to My Learning",
      hint: "Navigate",
      icon: <GraduationCap className="w-4 h-4" />,
      run: () => {
        setOpen(false);
        router.push("/learning");
      },
    },
    {
      id: "nav-saved",
      label: "Go to Saved",
      hint: "Navigate",
      icon: <Bookmark className="w-4 h-4" />,
      run: () => {
        setOpen(false);
        router.push("/saved");
      },
    },
    {
      id: "nav-status",
      label: "Go to System Status",
      hint: "Navigate",
      icon: <Server className="w-4 h-4" />,
      run: () => {
        setOpen(false);
        router.push("/status");
      },
    },
  ];

  const qLower = query.trim().toLowerCase();
  const filteredActions = qLower
    ? baseActions.filter((a) => a.label.toLowerCase().includes(qLower))
    : baseActions;

  const combined: PaletteAction[] = [
    ...results.map((item) => ({
      id: `item-${item.id}`,
      label: item.title,
      hint: `${item.importance_score} • ${item.category}`,
      icon: <Search className="w-4 h-4 text-[#4338F5]" />,
      run: () => {
        setOpen(false);
        router.push(`/items/${item.id}`);
      },
    })),
    ...filteredActions,
  ];

  const handleSaveResult = async (e: React.MouseEvent, item: FeedItem) => {
    e.stopPropagation();
    const nextSaved = !item.saved;
    setResults((prev) => prev.map((r) => (r.id === item.id ? { ...r, saved: nextSaved } : r)));
    await fetch(`/api/items/${item.id}/save`, { method: nextSaved ? "POST" : "DELETE" });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (combined.length ? (i + 1) % combined.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (combined.length ? (i - 1 + combined.length) % combined.length : 0));
    } else if (e.key === "Enter" && combined[activeIdx]) {
      e.preventDefault();
      combined[activeIdx].run();
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-3 bg-[#10132A]/70 backdrop-blur-sm"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#F7F8FC] dark:bg-[#10132A] border border-[#14162B]/15 dark:border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#14162B]/10 dark:border-white/10">
          <Search className="w-4 h-4 text-[#4338F5] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search models, papers, tools or run a command..."
            className="flex-1 bg-transparent text-sm text-[#14162B] dark:text-[#F7F8FC] placeholder-[#14162B]/45 dark:placeholder-[#F7F8FC]/45 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded text-[#14162B]/50 dark:text-[#F7F8FC]/50 hover:bg-[#14162B]/10 dark:hover:bg-white/10"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {searching && (
            <p className="px-3 py-2 text-xs text-[#14162B]/50 dark:text-[#F7F8FC]/50">
              Searching...
            </p>
          )}
          {combined.length === 0 && !searching && (
            <p className="px-3 py-4 text-xs text-center text-[#14162B]/50 dark:text-[#F7F8FC]/50">
              No matching items or commands.
            </p>
          )}
          {combined.map((action, idx) => {
            const matchedItem = action.id.startsWith("item-")
              ? results.find((r) => `item-${r.id}` === action.id)
              : undefined;
            const isSelected = idx === activeIdx;

            return (
              <div
                key={action.id}
                onClick={action.run}
                onMouseEnter={() => setActiveIdx(idx)}
                role="button"
                tabIndex={-1}
                className={`px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 cursor-pointer text-sm ${
                  isSelected
                    ? "bg-[#4338F5] text-white"
                    : "text-[#14162B] dark:text-[#F7F8FC] hover:bg-[#14162B]/5 dark:hover:bg-white/5"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{action.icon}</span>
                  <span className="truncate font-medium">{action.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {matchedItem && (
                    <button
                      type="button"
                      onClick={(e) => handleSaveResult(e, matchedItem)}
                      className={`p-1 rounded ${
                        isSelected ? "hover:bg-white/20" : "hover:bg-[#4338F5]/10"
                      }`}
                      title={matchedItem.saved ? "Saved" : "Save"}
                      aria-label="Save item"
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${matchedItem.saved ? "fill-current" : ""}`}
                      />
                    </button>
                  )}
                  {action.hint && (
                    <span
                      className={`text-[11px] font-mono ${
                        isSelected
                          ? "text-white/80"
                          : "text-[#14162B]/45 dark:text-[#F7F8FC]/45"
                      }`}
                    >
                      {action.hint}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-4 py-2 border-t border-[#14162B]/10 dark:border-white/10 flex items-center justify-between text-[11px] text-[#14162B]/50 dark:text-[#F7F8FC]/50 font-mono">
          <span>↑↓ navigate • ↵ open</span>
          <span className="inline-flex items-center gap-1">
            <CornerDownLeft className="w-3 h-3" /> Esc to close
          </span>
        </div>
      </div>
    </div>
  );
};
