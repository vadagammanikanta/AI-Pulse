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
          title: `Step ${i + 1}`,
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
      steps.push({ title: "Key Takeaway", body: detail.pro_tip });
    }
  }

  const currentStep = steps[stepIdx] || null;
  const isLastStep = steps.length > 0 && stepIdx >= steps.length - 1;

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06140F]/80 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="5-minute focus lesson"
    >
      <div className="w-full max-w-2xl rounded-xl bg-[#F6F8FB] dark:bg-[#0D2119] border border-[#172033]/15 dark:border-[#E6F4EC]/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#172033]/10 dark:border-[#E6F4EC]/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#1F5EFF] dark:text-[#2EE6A6]">
              <Zap className="w-4 h-4" />
              Try it in 5 minutes
            </span>
            {steps.length > 0 && (
              <span className="text-[13px] font-mono text-[#172033]/65 dark:text-[#E6F4EC]/65">
                {stepIdx + 1} / {steps.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#172033]/65 dark:text-[#E6F4EC]/65 hover:bg-[#172033]/5 dark:hover:bg-[#E6F4EC]/10"
            aria-label="Close focus view"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress bar */}
        {steps.length > 0 && (
          <div className="h-1 bg-[#172033]/10 dark:bg-[#E6F4EC]/10 w-full">
            <div
              className="h-full bg-[#1F5EFF] dark:bg-[#2EE6A6] transition-all duration-200"
              style={{ width: `${((stepIdx + 1) / steps.length) * 100}%` }}
            />
          </div>
        )}

        {/* Content */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-3 text-[14px] text-[#172033]/65 dark:text-[#E6F4EC]/65">
              <Loader2 className="w-6 h-6 animate-spin text-[#1F5EFF] dark:text-[#2EE6A6]" />
              <span>Loading lesson steps...</span>
            </div>
          ) : error ? (
            <div className="py-10 text-center space-y-2 text-[#FF5C6C]">
              <AlertTriangle className="w-6 h-6 mx-auto" />
              <p className="text-[14px] font-medium">{error}</p>
            </div>
          ) : detail && currentStep ? (
            <>
              <div>
                <p className="text-[13px] text-[#172033]/60 dark:text-[#E6F4EC]/60 mb-1">
                  {detail.source_name || detail.category}
                </p>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#172033] dark:text-[#E6F4EC]">
                  {detail.title}
                </h2>
              </div>

              <div className="pt-4 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10 space-y-3">
                <div className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-[#1F5EFF] dark:text-[#2EE6A6]">
                  <BookOpen className="w-4 h-4" />
                  <span>{currentStep.title}</span>
                </div>
                <p className="text-[15px] leading-relaxed text-[#172033]/90 dark:text-[#E6F4EC]/90 whitespace-pre-line">
                  {currentStep.body}
                </p>
                {currentStep.code && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => handleCopyCode(currentStep.code!)}
                      className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 rounded text-[13px] font-mono bg-white/10 hover:bg-white/20 text-[#E6F4EC]"
                      aria-label="Copy code"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-[#2EE6A6]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? "Copied" : "Copy"}
                    </button>
                    <pre className="p-4 pr-24 rounded-lg bg-[#06140F] text-[#E6F4EC] text-[13px] font-mono overflow-x-auto border border-[#E6F4EC]/15">
                      <code>{currentStep.code}</code>
                    </pre>
                  </div>
                )}
                {currentStep.evidence && (
                  <p className="text-[13px] italic text-[#172033]/70 dark:text-[#E6F4EC]/70 border-l-2 border-[#1F5EFF] dark:border-[#2EE6A6] pl-3">
                    Source quote: &ldquo;{currentStep.evidence}&rdquo;
                  </p>
                )}
              </div>

              {isLastStep && (
                <div className="pt-4 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="arena-notes"
                      className="text-[13px] font-medium text-[#172033]/70 dark:text-[#E6F4EC]/70"
                    >
                      Quick notes
                    </label>
                    <button
                      type="button"
                      onClick={handleSaveNotes}
                      disabled={savingNotes}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-[#1F5EFF] dark:text-[#2EE6A6] hover:underline"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {notesSaved ? "Saved" : savingNotes ? "Saving..." : "Save note"}
                    </button>
                  </div>
                  <textarea
                    id="arena-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Write a quick takeaway..."
                    className="w-full p-2.5 rounded-lg bg-white dark:bg-[#06140F] border border-[#172033]/15 dark:border-[#E6F4EC]/15 text-[13px] text-[#172033] dark:text-[#E6F4EC] focus:outline-none"
                  />
                </div>
              )}
            </>
          ) : (
            <p className="text-[14px] text-[#172033]/65 dark:text-[#E6F4EC]/65 py-8 text-center">
              No lesson steps available for this item yet.
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[13px] font-semibold border border-[#172033]/15 dark:border-[#E6F4EC]/15 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </button>
            {!isLastStep && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-[13px] font-semibold bg-[#1F5EFF] dark:bg-[#2EE6A6] text-white dark:text-[#06140F]"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {detail && (
              <a
                href={detail.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[13px] text-[#172033]/70 dark:text-[#E6F4EC]/70 hover:text-[#1F5EFF] dark:hover:text-[#2EE6A6]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Source
              </a>
            )}
            <button
              type="button"
              onClick={handleToggleDone}
              disabled={togglingDone || !detail}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-[13px] font-semibold transition-colors ${
                isDone
                  ? "bg-[#2EE6A6] text-[#06140F]"
                  : "bg-[#1F5EFF] dark:bg-[#2EE6A6] text-white dark:text-[#06140F]"
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {isDone ? "Learned" : "Mark as learned"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
