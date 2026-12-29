"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { FeedItem } from "@/lib/types";
import { ImportanceBadge } from "./ImportanceBadge";
import { formatAuthors, estimateReadingTime } from "@/lib/format";
import {
  X,
  ArrowLeft,
  Bookmark,
  ExternalLink,
  Zap,
  CheckCircle2,
  ArrowUpRight,
} from "lucide-react";

interface ItemSidePanelProps {
  item: FeedItem | null;
  onClose: () => void;
  onSaveToggle: (itemId: number, nextSaved: boolean) => void;
  onTryLesson: (itemId: number) => void;
  onMarkDone: (itemId: number, nextDone: boolean) => void;
}

/**
 * Desktop: persistent right-hand reading panel (opens ONLY when a story is selected).
 * Mobile (< lg): full-screen reading view with Back button.
 */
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
  const isHigh = item.importance_score >= 75;
  const isMedium = item.importance_score >= 55 && item.importance_score < 75;

  const ctaClass = isHigh
    ? "bg-[#FF5C6C] hover:opacity-90 text-white"
    : isMedium
    ? "bg-[#1F5EFF] dark:bg-[#2EE6A6] hover:opacity-90 text-white dark:text-[#06140F]"
    : "border border-[#172033]/25 dark:border-[#E6F4EC]/25 hover:border-[#1F5EFF] dark:hover:border-[#2EE6A6] text-[#172033] dark:text-[#E6F4EC]";

  return (
    <aside
      aria-label="Selected story briefing"
      className="fixed inset-0 z-40 bg-[#F6F8FB] dark:bg-[#06140F] lg:static lg:z-auto lg:w-[380px] xl:w-[420px] lg:shrink-0 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:border lg:border-[#172033]/10 lg:dark:border-[#E6F4EC]/10 lg:rounded-xl lg:bg-white lg:dark:bg-[#0D2119] flex flex-col"
    >
      {/* Top Bar */}
      <div className="px-4 py-3.5 border-b border-[#172033]/10 dark:border-[#E6F4EC]/10 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden inline-flex items-center gap-1.5 text-[14px] font-medium text-[#172033] dark:text-[#E6F4EC]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to feed
        </button>

        <div className="hidden lg:flex items-center gap-2 text-[13px] font-medium text-[#172033]/70 dark:text-[#E6F4EC]/70">
          <span className="uppercase">{item.category}</span>
          <span>•</span>
          <span>{readTime}</span>
        </div>

        <div className="flex items-center gap-2">
          <ImportanceBadge score={item.importance_score} reason={item.importance_reason} />
          <button
            type="button"
            onClick={onClose}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#172033]/65 dark:text-[#E6F4EC]/65 hover:bg-[#172033]/5 dark:hover:bg-[#E6F4EC]/10"
            aria-label="Close briefing panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#172033]/65 dark:text-[#E6F4EC]/65">
            {item.source_name && <span>{item.source_name}</span>}
            {authors && <span>• {authors}</span>}
          </div>

          <h2 className="font-display text-xl font-bold leading-snug text-[#172033] dark:text-[#E6F4EC]">
            {item.title}
          </h2>
        </div>

        {item.what_is_new && (
          <section className="pt-4 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10 space-y-1.5">
            <h3 className="text-[13px] font-semibold uppercase tracking-wider text-[#1F5EFF] dark:text-[#2EE6A6]">
              What&apos;s new
            </h3>
            <p className="text-[14px] leading-relaxed text-[#172033]/90 dark:text-[#E6F4EC]/90">
              {item.what_is_new}
            </p>
          </section>
        )}

        {item.why_it_matters && (
          <section className="pt-4 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10 space-y-1.5">
            <h3 className="text-[13px] font-semibold uppercase tracking-wider text-[#172033]/70 dark:text-[#E6F4EC]/70">
              Why it matters
            </h3>
            <p className="text-[14px] leading-relaxed text-[#172033]/90 dark:text-[#E6F4EC]/90">
              {item.why_it_matters}
            </p>
          </section>
        )}
      </div>

      {/* Footer Actions */}
      <div className="p-4 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10 space-y-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onTryLesson(item.id)}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-[14px] font-semibold transition-opacity ${ctaClass}`}
          >
            <Zap className="w-4 h-4" />
            Try it in 5 minutes
          </button>

          <button
            type="button"
            onClick={() => onSaveToggle(item.id, !item.saved)}
            className={`p-2.5 rounded-lg border transition-colors ${
              item.saved
                ? "border-[#1F5EFF] dark:border-[#2EE6A6] text-[#1F5EFF] dark:text-[#2EE6A6]"
                : "border-[#172033]/15 dark:border-[#E6F4EC]/15 text-[#172033]/70 dark:text-[#E6F4EC]/70"
            }`}
            aria-label={item.saved ? "Remove from saved" : "Save story"}
            title={item.saved ? "Saved (S)" : "Save (S)"}
          >
            <Bookmark className={`w-4 h-4 ${item.saved ? "fill-current" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => onMarkDone(item.id, !item.is_completed)}
            className={`p-2.5 rounded-lg border transition-colors ${
              item.is_completed
                ? "border-[#2EE6A6] text-[#1F5EFF] dark:text-[#2EE6A6]"
                : "border-[#172033]/15 dark:border-[#E6F4EC]/15 text-[#172033]/70 dark:text-[#E6F4EC]/70"
            }`}
            aria-label={item.is_completed ? "Mark incomplete" : "Mark as learned"}
            title={item.is_completed ? "Learned (D)" : "Mark as learned (D)"}
          >
            <CheckCircle2 className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between text-[13px]">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[#172033]/70 dark:text-[#E6F4EC]/70 hover:text-[#1F5EFF] dark:hover:text-[#2EE6A6]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Original source
          </a>
          <Link
            href={`/items/${item.id}`}
            className="inline-flex items-center gap-1 font-medium text-[#1F5EFF] dark:text-[#2EE6A6] hover:underline"
          >
            Full page
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </aside>
  );
};
