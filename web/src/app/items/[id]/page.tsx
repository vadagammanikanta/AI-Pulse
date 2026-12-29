"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ItemDetail } from '@/lib/types';
import { ImportanceBadge } from '@/components/ImportanceBadge';
import {
  ArrowLeft,
  Bookmark,
  ExternalLink,
  BookOpen,
  CheckCircle2,
  Trophy,
  Target,
  Zap,
  Lightbulb,
  AlertTriangle,
} from 'lucide-react';

export default function ItemDetailPage() {
  const params = useParams();
  const id = params?.id as string;

  const [item, setItem] = useState<ItemDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ status: 'todo' | 'done'; completed_at: string | null; notes: string }>({
    status: 'todo',
    completed_at: null,
    notes: '',
  });
  const [savingNotes, setSavingNotes] = useState<boolean>(false);
  const [notesMessage, setNotesMessage] = useState<string>('');

  useEffect(() => {
    if (!id) return;
    const fetchItemAndProgress = async () => {
      setLoading(true);
      try {
        const [resItem, resProg] = await Promise.all([
          fetch(`/api/items/${id}`),
          fetch(`/api/learning/${id}/notes`),
        ]);
        if (!resItem.ok) throw new Error('Item not found');
        const data: ItemDetail = await resItem.json();
        setItem(data);
        setSaved(data.saved);

        if (resProg.ok) {
          const progData = await resProg.json();
          setProgress({
            status: progData.status || 'todo',
            completed_at: progData.completed_at || null,
            notes: progData.notes || '',
          });
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load item detail');
      } finally {
        setLoading(false);
      }
    };
    fetchItemAndProgress();
  }, [id]);

  const toggleSave = async () => {
    if (!item) return;
    const nextSaved = !saved;
    setSaved(nextSaved);
    try {
      await fetch(`/api/items/${item.id}/save`, {
        method: nextSaved ? 'POST' : 'DELETE',
      });
    } catch (err) {
      console.error('Failed to save', err);
      setSaved(!nextSaved);
    }
  };

  const toggleComplete = async () => {
    if (!item) return;
    const isDone = progress.status === 'done';
    const nextStatus = isDone ? 'todo' : 'done';
    setProgress((prev) => ({
      ...prev,
      status: nextStatus,
      completed_at: nextStatus === 'done' ? new Date().toISOString() : null,
    }));

    try {
      const res = await fetch(`/api/learning/${item.id}/complete`, {
        method: isDone ? 'DELETE' : 'POST',
      });
      if (res.ok) {
        const data = await res.json();
        setProgress((prev) => ({
          ...prev,
          status: data.status,
          completed_at: data.completed_at,
        }));
      }
    } catch (err) {
      console.error('Failed to toggle complete', err);
      setProgress((prev) => ({ ...prev, status: isDone ? 'done' : 'todo' }));
    }
  };

  const handleSaveNotes = async () => {
    if (!item) return;
    setSavingNotes(true);
    setNotesMessage('');
    try {
      const res = await fetch(`/api/learning/${item.id}/notes`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: progress.notes }),
      });
      if (res.ok) {
        setNotesMessage('Notes saved!');
        setTimeout(() => setNotesMessage(''), 3000);
      }
    } catch (err) {
      console.error('Failed to save notes', err);
      setNotesMessage('Failed to save notes');
    } finally {
      setSavingNotes(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6 animate-pulse">
        <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded w-24"></div>
        <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-lg w-3/4"></div>
        <div className="h-32 bg-slate-100 dark:bg-slate-900 rounded-2xl"></div>
        <div className="h-64 bg-slate-100 dark:bg-slate-900 rounded-2xl"></div>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="max-w-md mx-auto text-center py-16 space-y-4">
        <AlertTriangle className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Item Not Found</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">{error}</p>
        <Link
          href="/feed"
          className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to Feed
        </Link>
      </div>
    );
  }

  const { learning_module } = item;

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Back button & top bar */}
      <div className="flex items-center justify-between">
        <Link
          href="/feed"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Feed</span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={toggleComplete}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
              progress.status === 'done'
                ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600'
            }`}
          >
            <CheckCircle2 className={`w-4 h-4 ${progress.status === 'done' ? 'fill-current text-white' : ''}`} />
            <span>{progress.status === 'done' ? 'Completed' : 'Mark Done'}</span>
          </button>
          <ImportanceBadge score={item.importance_score} />
          <button
            onClick={toggleSave}
            className={`p-2 rounded-xl border transition-colors ${
              saved
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-400'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
            }`}
          >
            <Bookmark className={`w-5 h-5 ${saved ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Title & Metadata */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            {item.category}
          </span>
          {item.source_name && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              via {item.source_name}
            </span>
          )}
          <span className="px-2.5 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
            AI-generated • verify with source
          </span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white leading-tight">
          {item.title}
        </h1>

        <div className="flex items-center justify-between pt-2">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {item.author && <span className="mr-3">By {item.author}</span>}
            {item.published_at && (
              <span>Published {new Date(item.published_at).toLocaleDateString()}</span>
            )}
          </div>

          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            <span>Original Source</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* AI Intelligence Summary Card */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
          <Zap className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <span>Executive Intelligence Summary</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {item.what_is_new && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                What's New
              </h3>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {item.what_is_new}
              </p>
            </div>
          )}

          {item.why_it_matters && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Why It Matters
              </h3>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {item.why_it_matters}
              </p>
            </div>
          )}
        </div>

        {item.how_to_use && (
          <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              How To Use It
            </h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {item.how_to_use}
            </p>
          </div>
        )}

        {item.pro_tip && (
          <div className="bg-amber-50 dark:bg-amber-950/40 rounded-2xl p-4 border border-amber-200 dark:border-amber-900 flex items-start gap-3 text-amber-900 dark:text-amber-200">
            <Lightbulb className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
            <div>
              <span className="font-bold text-xs uppercase tracking-wider block mb-0.5">
                Pro Tip
              </span>
              <p className="text-sm leading-relaxed">{item.pro_tip}</p>
            </div>
          </div>
        )}
      </div>

      {/* 5-Minute Practical Learning Module Card */}
      {learning_module && Object.keys(learning_module).length > 0 && (
        <div className="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-3xl p-6 sm:p-8 space-y-6 shadow-xl border border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-blue-400">
                {(learning_module as any).module_type === 'paper' ? 'Paper Reading Guide' : 'Personal AI Coach'}
              </span>
              <h2 className="text-xl font-bold text-white flex items-center gap-2 mt-0.5">
                <BookOpen className="w-5 h-5 text-blue-400" />
                <span>{(learning_module as any).module_type === 'paper' ? 'How to Read This Paper' : '5-Minute Skill Module'}</span>
              </h2>
            </div>

            {(learning_module as any).skill_gained && (
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-blue-400" />
                <span>Skill: {(learning_module as any).skill_gained}</span>
              </span>
            )}
          </div>

          {/* Paper / Reading Note vs Grounded Tutorial */}
          {(learning_module as any).module_type === 'paper' || (learning_module as any).module_type === 'reading_note' ? (
            <div className="space-y-5">
              {(learning_module as any).key_idea && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                    <Zap className="w-4 h-4 text-blue-400" />
                    <span>Core Contribution</span>
                  </h3>
                  <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 text-sm leading-relaxed text-slate-300">
                    {(learning_module as any).key_idea}
                  </div>
                </div>
              )}

              {(learning_module as any).read_for && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-emerald-400" />
                    <span>What to Read For</span>
                  </h3>
                  <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 text-sm leading-relaxed text-slate-300">
                    {(learning_module as any).read_for}
                  </div>
                </div>
              )}

              {(learning_module as any).prerequisite_concepts?.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                    <Target className="w-4 h-4 text-amber-400" />
                    <span>Prerequisites</span>
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {(learning_module as any).prerequisite_concepts.map((c: string, i: number) => (
                      <span key={i} className="px-3 py-1 rounded-full text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Grounded Tutorial module */
            <div className="space-y-5">
              {/* Badge & Notice */}
              <div className="bg-blue-950/40 border border-blue-800/60 rounded-2xl p-4 flex flex-wrap items-center justify-between text-xs text-blue-300 gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-white">Based on official release notes / README</span>
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-1 text-blue-400 hover:text-blue-200">
                    (source link <ExternalLink className="w-3 h-3" />)
                  </a>
                </div>
                <span className="text-slate-400">AI-generated hands-on guide; verify commands before running.</span>
              </div>

              {/* Grounded steps */}
              {(learning_module as any).steps && (learning_module as any).steps.length > 0 ? (
                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Step-by-Step Grounded Guide</span>
                  </h3>
                  <div className="space-y-3">
                    {(learning_module as any).steps.map((step: any, idx: number) => (
                      <div key={idx} className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 space-y-3 text-sm">
                        <div className="flex items-start gap-3">
                          <span className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 border border-blue-500/30">
                            {idx + 1}
                          </span>
                          <div className="space-y-2 flex-1">
                            <p className="font-medium text-slate-100">{step.instruction}</p>
                            {step.code_or_command && (
                              <pre className="bg-slate-950 p-3 rounded-xl font-mono text-xs text-emerald-300 overflow-x-auto border border-slate-800">
                                <code>{step.code_or_command}</code>
                              </pre>
                            )}
                            {step.explanation && (
                              <p className="text-xs text-slate-400 leading-relaxed">{step.explanation}</p>
                            )}
                            {step.evidence_quote && (
                              <div className="text-[11px] text-slate-400 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80 italic">
                                <span className="text-blue-400 font-semibold not-italic mr-1">Source Quote:</span>
                                "{step.evidence_quote}"
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (learning_module as any).tutorial_5min && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>5-Minute Interactive Tutorial</span>
                  </h3>
                  <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 text-sm leading-relaxed text-slate-300 whitespace-pre-line">
                    {(learning_module as any).tutorial_5min}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                {(learning_module as any).practice_task && (
                  <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 space-y-2">
                    <h4 className="text-xs font-bold text-blue-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Target className="w-4 h-4" />
                      <span>Practice Task</span>
                    </h4>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {(learning_module as any).practice_task}
                    </p>
                  </div>
                )}

                {(learning_module as any).challenge && (
                  <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 space-y-2">
                    <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Trophy className="w-4 h-4" />
                      <span>Challenge Extension</span>
                    </h4>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {(learning_module as any).challenge}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Next Topic — shared between both types */}
          {(learning_module as any).next_topic && (
            <div className="pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
              <span>Next Recommended Learning Topic:</span>
              <span className="font-semibold text-blue-400">{(learning_module as any).next_topic}</span>
            </div>
          )}
        </div>
      )}

      {/* Personal Learning Notes */}
      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Personal Learning Notes</h3>
          </div>
          {notesMessage && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {notesMessage}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Capture key takeaways, test prompts, commands, or next steps for your curriculum.
        </p>
        <textarea
          value={progress.notes}
          onChange={(e) => setProgress((prev) => ({ ...prev, notes: e.target.value }))}
          rows={4}
          placeholder="Write your notes or key learnings here..."
          className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-sans"
        />
        <div className="flex justify-end">
          <button
            onClick={handleSaveNotes}
            disabled={savingNotes}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-50 shadow-sm"
          >
            {savingNotes ? 'Saving...' : 'Save Notes'}
          </button>
        </div>
      </div>
    </div>
  );
}
