"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { FeedItem } from "@/lib/types";
import { ImportanceBadge } from "./ImportanceBadge";
import { formatAuthors, estimateReadingTime } from "@/lib/format";
import {
  X,
  Bookmark,
  ExternalLink,
  Zap,
  CheckCircle2,
  Clock,
  ArrowUpRight,
} from "lucide-react";

interface ItemSidePanelProps {
  item: FeedItem | null;
  onClose: () => void;
  onSaveToggle: (itemId: number, nextSaved: boolean) => void;
  onTryLesson: (itemId: number) => void;
  onMarkDone: (itemId: number, nextDone: boolean) => void;
}

export const ItemSidePanel: React.FC<ItemSidePanelProps> = ({
  item,
  onClose,
  onSaveToggle,
  onTryLesson,
  onMarkDone,
}) => {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (!item) return null;

  const authors = formatAuthors(item.author);
  const readTime = estimateReadingTime(item);

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-[#10132A]/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Item briefing panel"
    >
      <aside
        className="w-full max-w-lg h-full bg-[#F7F8FC] dark:bg-[#10132A] border-l border-[#14162B]/15 dark:border-white/15 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#14162B]/10 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ImportanceBadge score={item.importance_score} reason={item.importance_reason} />
            <span className="text-[11px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-[#14162B]/5 dark:bg-white/10 text-[#14162B]/70 dark:text-[#F7F8FC]/70">
              {item.category}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#14162B]/60 dark:text-[#F7F8FC]/60 hover:bg-[#14162B]/10 dark:hover:bg-white/10"
            aria-label="Close side panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#14162B]/60 dark:text-[#F7F8FC]/60">
              {item.source_name && <span className="font-medium">{item.source_name}</span>}
              {authors && <span>• {authors}</span>}
              <span className="inline-flex items-center gap-1">
                • <Clock className="w-3 h-3" /> {readTime}
              </span>
            </div>

            <h2 className="font-display text-xl font-bold leading-snug text-[#14162B] dark:text-[#F7F8FC]">
              {item.title}
            </h2>

            {item.skill_area && (
              <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded bg-[#4338F5]/10 text-[#4338F5] dark:text-[#9D97FF]">
                {item.skill_area}
              </span>
            )}
          </div>

          {item.what_is_new && (
            <section className="rounded-xl p-4 bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#4338F5] dark:text-[#9D97FF]">
                What&apos;s New
              </h3>
              <p className="text-sm leading-relaxed text-[#14162B]/85 dark:text-[#F7F8FC]/85">
                {item.what_is_new}
              </p>
            </section>
          )}

          {item.why_it_matters && (
            <section className="rounded-xl p-4 bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#14162B]/70 dark:text-[#F7F8FC]/70">
                Why It Matters
              </h3>
              <p className="text-sm leading-relaxed text-[#14162B]/85 dark:text-[#F7F8FC]/85">
                {item.why_it_matters}
              </p>
            </section>
          )}

          {item.matched_keywords && item.matched_keywords.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {item.matched_keywords.map((kw) => (
                <span
                  key={kw}
                  className="px-2 py-0.5 rounded text-[11px] font-mono bg-[#14162B]/5 dark:bg-white/10 text-[#14162B]/70 dark:text-[#F7F8FC]/70"
                >
                  #{kw}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-5 py-4 border-t border-[#14162B]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onTryLesson(item.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#4338F5] hover:bg-[#372CD9] text-white shadow-sm"
            >
              <Zap className="w-3.5 h-3.5" />
              Try it in 5 minutes
            </button>

            <button
              type="button"
              onClick={() => onSaveToggle(item.id, !item.saved)}
              className={`p-2 rounded-xl border transition-colors ${
                item.saved
                  ? "border-[#4338F5]/40 bg-[#4338F5]/10 text-[#4338F5] dark:text-[#9D97FF]"
                  : "border-[#14162B]/15 dark:border-white/15 text-[#14162B]/70 dark:text-[#F7F8FC]/70 hover:bg-[#14162B]/5 dark:hover:bg-white/5"
              }`}
              aria-label={item.saved ? "Remove from saved" : "Save item"}
              title={item.saved ? "Saved (S)" : "Save (S)"}
            >
              <Bookmark className={`w-4 h-4 ${item.saved ? "fill-current" : ""}`} />
            </button>

            <button
              type="button"
              onClick={() => onMarkDone(item.id, !item.is_completed)}
              className={`p-2 rounded-xl border transition-colors ${
                item.is_completed
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
                  : "border-[#14162B]/15 dark:border-white/15 text-[#14162B]/70 dark:text-[#F7F8FC]/70 hover:bg-[#14162B]/5 dark:hover:bg-white/5"
              }`}
              aria-label={item.is_completed ? "Mark incomplete" : "Mark done"}
              title={item.is_completed ? "Done (D)" : "Mark Done (D)"}
            >
              <CheckCircle2 className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#14162B]/65 dark:text-[#F7F8FC]/65 hover:text-[#4338F5]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Source
            </a>
            <Link
              href={`/items/${item.id}`}
              className="inline-flex items-center gap-1 font-semibold text-[#4338F5] dark:text-[#9D97FF] hover:underline"
            >
              Full brief
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </aside>
    </div>
  );
};
