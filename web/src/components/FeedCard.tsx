"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Bookmark, ExternalLink, ArrowRight, Layers, User, CheckCircle2, Clock } from "lucide-react";
import { FeedItem } from "@/lib/types";
import { ImportanceBadge } from "./ImportanceBadge";
import { formatAuthors, estimateReadingTime } from "@/lib/format";

interface FeedCardProps {
  item: FeedItem;
  onSaveToggle?: (itemId: number, nextState: boolean) => void;
}

export const FeedCard: React.FC<FeedCardProps> = ({ item, onSaveToggle }) => {
  const [saved, setSaved] = useState<boolean>(item.saved);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const handleSaveClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsSaving(true);
    const nextSaved = !saved;

    try {
      const res = await fetch(`/api/items/${item.id}/save`, {
        method: nextSaved ? "POST" : "DELETE",
      });
      if (res.ok) {
        setSaved(nextSaved);
        onSaveToggle?.(item.id, nextSaved);
      }
    } catch (err) {
      console.error("Failed to update save status", err);
    } finally {
      setIsSaving(false);
    }
  };

  const formattedDate = item.published_at
    ? new Date(item.published_at).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })
    : null;

  const authors = formatAuthors(item.author);
  const readTime = estimateReadingTime(item);

  return (
    <article className="group bg-white dark:bg-white/5 rounded-2xl border border-[#14162B]/10 dark:border-white/10 p-5 shadow-sm hover:border-[#4338F5]/40 transition-colors flex flex-col justify-between">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded text-[11px] font-mono uppercase tracking-wider bg-[#4338F5]/10 text-[#4338F5] dark:text-[#9D97FF]">
              {item.category}
            </span>

            {item.source_name && (
              <span className="text-xs font-medium text-[#14162B]/60 dark:text-[#F7F8FC]/60 flex items-center gap-1">
                <Layers className="w-3 h-3" />
                {item.source_name}
              </span>
            )}

            {item.is_completed && (
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                Done
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <ImportanceBadge score={item.importance_score} reason={item.importance_reason} />
            <button
              type="button"
              onClick={handleSaveClick}
              disabled={isSaving}
              className={`p-1.5 rounded-lg transition-colors ${
                saved
                  ? "text-[#4338F5] bg-[#4338F5]/10"
                  : "text-[#14162B]/45 dark:text-[#F7F8FC]/45 hover:bg-[#14162B]/5 dark:hover:bg-white/5"
              }`}
              aria-label={saved ? "Remove from saved" : "Save for later"}
            >
              <Bookmark className={`w-4 h-4 ${saved ? "fill-current" : ""}`} />
            </button>
          </div>
        </div>

        <h2 className="font-display text-lg font-bold text-[#14162B] dark:text-[#F7F8FC] leading-snug group-hover:text-[#4338F5] dark:group-hover:text-[#9D97FF] transition-colors mb-2">
          <Link href={`/items/${item.id}`}>{item.title}</Link>
        </h2>

        {(authors || formattedDate) && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#14162B]/55 dark:text-[#F7F8FC]/55 mb-3">
            {authors && (
              <span className="flex items-center gap-1">
                <User className="w-3 h-3" />
                {authors}
              </span>
            )}
            {formattedDate && <span>{formattedDate}</span>}
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {readTime}
            </span>
          </div>
        )}

        {item.what_is_new && (
          <p className="text-sm text-[#14162B]/75 dark:text-[#F7F8FC]/75 leading-relaxed line-clamp-3 mb-4">
            {item.what_is_new}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-[#14162B]/10 dark:border-white/10 text-xs">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-[#14162B]/60 dark:text-[#F7F8FC]/60 hover:text-[#4338F5]"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Source
        </a>

        <Link
          href={`/items/${item.id}`}
          className="inline-flex items-center gap-1 font-semibold text-[#4338F5] dark:text-[#9D97FF] hover:underline"
        >
          Open brief
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </article>
  );
};
