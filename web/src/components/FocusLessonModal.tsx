"use client";

import React, { useEffect, useState } from "react";
import { ItemDetail } from "@/lib/types";
import {
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  BookOpen,
  Zap,
  ExternalLink,
  AlertTriangle,
  Loader2,
} from "lucide-react";

interface FocusLessonModalProps {
  itemId: number | null;
  onClose: () => void;
  onCompletedChange?: (itemId: number, completed: boolean) => void;
}

interface LessonStep {
  title: string;
  body: string;
  code?: string | null;
  evidence?: string | null;
}

export const FocusLessonModal: React.FC<FocusLessonModalProps> = ({
  itemId,
  onClose,
  onCompletedChange,
}) => {
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [isDone, setIsDone] = useState(false);
  const [togglingDone, setTogglingDone] = useState(false);

  useEffect(() => {
    if (!itemId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setStepIdx(0);

    Promise.all([
      fetch(`/api/items/${itemId}`).then((r) => {
        if (!r.ok) throw new Error("Failed to load lesson");
        return r.json();
      }),
      fetch(`/api/learning/${itemId}/notes`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([itemData, progData]) => {
        if (!active) return;
        setDetail(itemData);
        setIsDone(progData?.status === "done" || Boolean(itemData?.is_completed));
      })
      .catch((err) => {
        if (active) setError(err.message || "Could not load 5-minute lesson");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [itemId]);

  useEffect(() => {
    if (!itemId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [itemId, onClose]);

  if (!itemId) return null;

  const steps: LessonStep[] = [];
  if (detail) {
    const lm = detail.learning_module as Record<string, any> | null;

    if (detail.what_is_new) {
      steps.push({
        title: "1. What's New",
        body: detail.what_is_new,
      });
    }
    if (detail.why_it_matters) {
      steps.push({
        title: "2. Why It Matters",
        body: detail.why_it_matters,
      });
    }
    if (lm && Array.isArray(lm.steps) && lm.steps.length > 0) {
      lm.steps.forEach((s: any, i: number) => {
        steps.push({
          title: `Step ${i + 1}: Hands-on`,
          body: [s.instruction, s.explanation].filter(Boolean).join("\n\n"),
          code: s.code_or_command || null,
          evidence: s.evidence_quote || null,
        });
      });
    } else if (lm && (lm.tutorial_5min || lm.key_idea)) {
      if (lm.key_idea) {
        steps.push({ title: "Core Concept", body: lm.key_idea });
      }
      if (lm.read_for) {
        steps.push({ title: "What to Read For", body: lm.read_for });
      }
      if (lm.tutorial_5min) {
        steps.push({ title: "5-Minute Walkthrough", body: lm.tutorial_5min });
      }
      if (lm.practice_task) {
        steps.push({ title: "Try It Yourself", body: lm.practice_task });
      }
    } else if (detail.how_to_use) {
      steps.push({
        title: "How to Use",
        body: detail.how_to_use,
      });
    }

    if (detail.pro_tip) {
      steps.push({
        title: "Mission Tip",
        body: detail.pro_tip,
      });
    }
  }

  const currentStep = steps[stepIdx] || null;

  const handleToggleDone = async () => {
    if (!detail) return;
    setTogglingDone(true);
    const nextDone = !isDone;
    try {
      const res = await fetch(`/api/learning/${detail.id}/complete`, {
        method: nextDone ? "POST" : "DELETE",
      });
      if (res.ok) {
        setIsDone(nextDone);
        onCompletedChange?.(detail.id, nextDone);
      }
    } finally {
      setTogglingDone(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10132A]/80 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="5-minute focus lesson"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#F7F8FC] dark:bg-[#10132A] border border-[#14162B]/15 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Top bar */}
        <div className="px-5 py-4 border-b border-[#14162B]/10 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#4338F5]/15 text-[#4338F5] dark:text-[#9D97FF]">
              <Zap className="w-3.5 h-3.5" />
              5-Minute Focus
            </span>
            {steps.length > 0 && (
              <span className="text-xs font-mono text-[#14162B]/60 dark:text-[#F7F8FC]/60">
                {stepIdx + 1} / {steps.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#14162B]/60 dark:text-[#F7F8FC]/60 hover:bg-[#14162B]/10 dark:hover:bg-white/10"
            aria-label="Close focus mode"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress bar */}
        {steps.length > 0 && (
          <div className="h-1 bg-[#14162B]/10 dark:bg-white/10 w-full">
            <div
              className="h-full bg-[#4338F5] transition-all duration-200"
              style={{ width: `${((stepIdx + 1) / steps.length) * 100}%` }}
            />
          </div>
        )}

        {/* Content */}
        <div className="p-5 sm:p-7 overflow-y-auto flex-1 space-y-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-3 text-sm text-[#14162B]/60 dark:text-[#F7F8FC]/60">
              <Loader2 className="w-6 h-6 animate-spin text-[#4338F5]" />
              <span>Loading lesson steps...</span>
            </div>
          ) : error ? (
            <div className="py-10 text-center space-y-2 text-[#FF5A4E]">
              <AlertTriangle className="w-6 h-6 mx-auto" />
              <p className="text-sm font-medium">{error}</p>
            </div>
          ) : detail && currentStep ? (
            <>
              <div>
                <p className="text-xs font-medium text-[#14162B]/55 dark:text-[#F7F8FC]/55 mb-1">
                  {detail.source_name || detail.category.toUpperCase()}
                </p>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#14162B] dark:text-[#F7F8FC]">
                  {detail.title}
                </h2>
              </div>

              <div className="rounded-xl p-5 bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#4338F5] dark:text-[#9D97FF]">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{currentStep.title}</span>
                </div>
                <p className="text-sm sm:text-base leading-relaxed text-[#14162B]/90 dark:text-[#F7F8FC]/90 whitespace-pre-line">
                  {currentStep.body}
                </p>
                {currentStep.code && (
                  <pre className="p-3.5 rounded-lg bg-[#14162B] text-[#F7F8FC] text-xs font-mono overflow-x-auto">
                    <code>{currentStep.code}</code>
                  </pre>
                )}
                {currentStep.evidence && (
                  <p className="text-xs italic text-[#14162B]/60 dark:text-[#F7F8FC]/60 border-l-2 border-[#4338F5]/50 pl-3">
                    Source quote: "{currentStep.evidence}"
                  </p>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-[#14162B]/60 dark:text-[#F7F8FC]/60 py-8 text-center">
              No lesson steps available for this item yet.
            </p>
          )}
        </div>

        {/* Footer controls */}
        <div className="px-5 py-4 border-t border-[#14162B]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#14162B]/15 dark:border-white/15 disabled:opacity-40 hover:bg-[#14162B]/5 dark:hover:bg-white/5"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              disabled={stepIdx >= steps.length - 1}
              onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#4338F5] text-white disabled:opacity-40 hover:bg-[#372CD9]"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {detail && (
              <a
                href={detail.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#14162B]/70 dark:text-[#F7F8FC]/70 hover:text-[#4338F5]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Source
              </a>
            )}
            <button
              type="button"
              onClick={handleToggleDone}
              disabled={togglingDone || !detail}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                isDone
                  ? "bg-emerald-600 text-white"
                  : "border border-[#14162B]/20 dark:border-white/20 hover:border-[#4338F5] text-[#14162B] dark:text-[#F7F8FC]"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isDone ? "Completed" : "Mark Done"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
