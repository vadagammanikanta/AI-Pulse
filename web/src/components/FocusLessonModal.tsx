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
  Copy,
  Check,
  Save,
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
  const [copied, setCopied] = useState(false);
  const [notes, setNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);

  useEffect(() => {
    if (!itemId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setStepIdx(0);
    setNotesSaved(false);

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
        setNotes(progData?.notes || "");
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
      steps.push({ title: "What's New", body: detail.what_is_new });
    }
    if (detail.why_it_matters) {
      steps.push({ title: "Why It Matters", body: detail.why_it_matters });
    }
    if (lm && Array.isArray(lm.steps) && lm.steps.length > 0) {
      lm.steps.forEach((s: any, i: number) => {
        steps.push({
          title: `Hands-on ${i + 1}`,
          body: [s.instruction, s.explanation].filter(Boolean).join("\n\n"),
          code: s.code_or_command || null,
          evidence: s.evidence_quote || null,
        });
      });
    } else if (lm && (lm.tutorial_5min || lm.key_idea)) {
      if (lm.key_idea) steps.push({ title: "Core Concept", body: lm.key_idea });
      if (lm.read_for) steps.push({ title: "Read For", body: lm.read_for });
      if (lm.tutorial_5min) steps.push({ title: "5-Min Walkthrough", body: lm.tutorial_5min });
      if (lm.practice_task) steps.push({ title: "Practice", body: lm.practice_task });
    } else if (detail.how_to_use) {
      steps.push({ title: "How to Use", body: detail.how_to_use });
    }

    if (detail.pro_tip) {
      steps.push({ title: "Mission Tip", body: detail.pro_tip });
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

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveNotes = async () => {
    if (!detail) return;
    setSavingNotes(true);
    setNotesSaved(false);
    try {
      const res = await fetch(`/api/learning/${detail.id}/notes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes }),
      });
      if (res.ok) {
        setNotesSaved(true);
        setTimeout(() => setNotesSaved(false), 2000);
      }
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10132A]/85 backdrop-blur-md p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="5-minute focus arena"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-[#F7F8FC] dark:bg-[#10132A] border border-[#4338F5]/30 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#14162B]/10 dark:border-white/10 flex items-center justify-between gap-3 bg-white/50 dark:bg-white/[0.02]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#4338F5] text-white">
              <Zap className="w-3.5 h-3.5" />
              5-Minute Arena
            </span>
            {steps.length > 0 && (
              <div className="hidden sm:flex items-center gap-1">
                {steps.map((s, idx) => (
                  <button
                    key={s.title}
                    type="button"
                    onClick={() => setStepIdx(idx)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                      idx === stepIdx
                        ? "bg-[#4338F5]/15 text-[#4338F5] dark:text-[#9D97FF] font-bold"
                        : "text-[#14162B]/45 dark:text-[#F7F8FC]/45 hover:text-[#14162B] dark:hover:text-white"
                    }`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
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
              className="h-full bg-gradient-to-r from-[#4338F5] to-[#FF5A4E] transition-all duration-200"
              style={{ width: `${((stepIdx + 1) / steps.length) * 100}%` }}
            />
          </div>
        )}

        {/* Content */}
        <div className="p-5 sm:p-7 overflow-y-auto flex-1 space-y-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-3 text-sm text-[#14162B]/60 dark:text-[#F7F8FC]/60">
              <Loader2 className="w-6 h-6 animate-spin text-[#4338F5]" />
              <span>Loading interactive lesson...</span>
            </div>
          ) : error ? (
            <div className="py-10 text-center space-y-2 text-[#FF5A4E]">
              <AlertTriangle className="w-6 h-6 mx-auto" />
              <p className="text-sm font-medium">{error}</p>
            </div>
          ) : detail && currentStep ? (
            <>
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-[#4338F5] dark:text-[#9D97FF] mb-1">
                  {detail.source_name || detail.category} • Step {stepIdx + 1} of {steps.length}
                </p>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#14162B] dark:text-[#F7F8FC]">
                  {detail.title}
                </h2>
              </div>

              <div className="rounded-2xl p-5 bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#4338F5] dark:text-[#9D97FF]">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{currentStep.title}</span>
                </div>
                <p className="text-sm sm:text-base leading-relaxed text-[#14162B]/90 dark:text-[#F7F8FC]/90 whitespace-pre-line">
                  {currentStep.body}
                </p>
                {currentStep.code && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => handleCopyCode(currentStep.code!)}
                      className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-mono bg-white/10 hover:bg-white/20 text-white"
                      aria-label="Copy code"
                    >
                      {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      {copied ? "Copied" : "Copy"}
                    </button>
                    <pre className="p-4 pr-20 rounded-xl bg-[#14162B] text-[#F7F8FC] text-xs font-mono overflow-x-auto border border-white/10">
                      <code>{currentStep.code}</code>
                    </pre>
                  </div>
                )}
                {currentStep.evidence && (
                  <p className="text-xs italic text-[#14162B]/60 dark:text-[#F7F8FC]/60 border-l-2 border-[#4338F5]/50 pl-3">
                    Source quote: &ldquo;{currentStep.evidence}&rdquo;
                  </p>
                )}
              </div>

              {/* Quick Scratchpad Notes */}
              <div className="rounded-xl p-3.5 bg-white/70 dark:bg-white/[0.03] border border-[#14162B]/10 dark:border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="arena-notes" className="text-[11px] font-mono uppercase tracking-wider text-[#14162B]/60 dark:text-[#F7F8FC]/60">
                    Quick Takeaway Notes
                  </label>
                  <button
                    type="button"
                    onClick={handleSaveNotes}
                    disabled={savingNotes}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4338F5] dark:text-[#9D97FF] hover:underline"
                  >
                    <Save className="w-3 h-3" />
                    {notesSaved ? "Saved!" : savingNotes ? "Saving..." : "Save note"}
                  </button>
                </div>
                <textarea
                  id="arena-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Jot down a takeaway or command to remember..."
                  className="w-full bg-transparent text-xs text-[#14162B] dark:text-[#F7F8FC] placeholder-[#14162B]/40 dark:placeholder-[#F7F8FC]/40 focus:outline-none resize-none"
                />
              </div>
            </>
          ) : (
            <p className="text-sm text-[#14162B]/60 dark:text-[#F7F8FC]/60 py-8 text-center">
              No lesson steps available for this item yet.
            </p>
          )}
        </div>

        {/* Footer controls */}
        <div className="px-5 py-4 border-t border-[#14162B]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 bg-white/40 dark:bg-white/[0.02]">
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
