"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  CheckCircle,
  AlertTriangle,
  AlertCircle,
  RefreshCw,
  Server,
  Database,
  ShieldCheck,
  Cpu,
  Clock,
  Archive,
} from "lucide-react";

interface ProviderUsage {
  used: number;
  limit: number | null;
  remaining: number | null;
  pct_used: number | null;
  status?: string;
}

interface SourceHealthItem {
  id: number;
  name: string;
  type: string;
  last_success_at: string | null;
  last_fetched_count: number;
  last_new_count: number;
  last_deduped_count: number;
  last_filtered_count: number;
  consecutive_empty_runs: number;
  last_error: string | null;
  health_status: "healthy" | "unhealthy";
  not_modified?: number;
}

interface StatusData {
  system_status: "healthy" | "warning" | "degraded";
  last_run: {
    id: number;
    started_at: string;
    finished_at: string | null;
    status: string;
    items_ingested: number;
    items_llm_processed: number;
    items_skipped: number;
    items_retried: number;
    error_message: string | null;
  } | null;
  items_ingested_today: number;
  pending_items_count: number;
  failed_items_count: number;
  llm_usage_today: Record<string, ProviderUsage>;
  source_health: SourceHealthItem[];
  database_size_bytes: number;
  database_size_human: string;
  last_backup_time: string | null;
  watchdog: {
    status: string;
    hours_since_last_success: number;
    threshold_hours: number;
    last_success_at: string | null;
    last_error?: string;
  };
}

export default function StatusPage() {
  const [data, setData] = useState<StatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string>("");

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Failed to fetch status: HTTP ${res.status}`);
      }
      const json = await res.json();
      setData(json);
      setLastRefreshed(new Date().toLocaleTimeString());
    } catch (err: any) {
      setError(err.message || "Failed to load system status");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const getStatusBadge = (status: "healthy" | "warning" | "degraded" | string) => {
    switch (status) {
      case "healthy":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Operational
          </span>
        );
      case "warning":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Warning
          </span>
        );
      case "degraded":
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
            <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Degraded
          </span>
        );
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              System Health & Diagnostics
            </h1>
            {data && getStatusBadge(data.system_status)}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Real-time pipeline monitoring, source health, LLM usage limits, and database state.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {lastRefreshed && (
            <span className="text-xs text-slate-400 dark:text-slate-500 font-mono">
              Updated: {lastRefreshed}
            </span>
          )}
          <button
            onClick={loadStatus}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data && (
        <div className="py-24 text-center">
          <RefreshCw className="w-8 h-8 text-blue-500 animate-spin mx-auto mb-3" />
          <p className="text-slate-500 dark:text-slate-400 text-sm">Querying system status...</p>
        </div>
      )}

      {data && (
        <>
          {/* Top KPI Metrics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium uppercase tracking-wider mb-2">
                <span>Ingested Today</span>
                <Activity className="w-4 h-4 text-blue-500" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {data.items_ingested_today}
              </div>
              <div className="text-xs text-slate-400 mt-1">Raw feeds parsed today</div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium uppercase tracking-wider mb-2">
                <span>Queue / Pending</span>
                <Clock className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {data.pending_items_count}
              </div>
              <div className="text-xs text-slate-400 mt-1">Awaiting processing or retries</div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium uppercase tracking-wider mb-2">
                <span>Failed Items</span>
                <AlertCircle className="w-4 h-4 text-rose-500" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {data.failed_items_count}
              </div>
              <div className="text-xs text-slate-400 mt-1">Exhausted validation or attempts</div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium uppercase tracking-wider mb-2">
                <span>Database Size</span>
                <Database className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white">
                {data.database_size_human}
              </div>
              <div className="text-xs text-slate-400 mt-1">SQLite WAL mode on disk</div>
            </div>
          </div>

          {/* Section: Pipeline Watchdog & Last Run */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Watchdog status */}
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-blue-500" />
                  <h2 className="font-semibold text-slate-900 dark:text-white">Pipeline Watchdog</h2>
                </div>
                {getStatusBadge(
                  data.watchdog.status === "healthy"
                    ? "healthy"
                    : data.watchdog.status === "stalled_suppressed"
                    ? "warning"
                    : "degraded"
                )}
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="text-slate-500">Last successful run</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {data.watchdog.last_success_at
                      ? new Date(data.watchdog.last_success_at).toLocaleString()
                      : "Never"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="text-slate-500">Hours since last run</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {data.watchdog.hours_since_last_success} hrs
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="text-slate-500">Watchdog threshold</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {data.watchdog.threshold_hours} hrs
                  </span>
                </div>
                {data.watchdog.last_error && (
                  <div className="pt-2 text-xs text-rose-600 dark:text-rose-400 font-mono bg-rose-50/50 dark:bg-rose-950/20 p-2 rounded">
                    Last failure: {data.watchdog.last_error}
                  </div>
                )}
              </div>
            </div>

            {/* Backups & Storage */}
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Archive className="w-5 h-5 text-indigo-500" />
                <h2 className="font-semibold text-slate-900 dark:text-white">Storage & Backups</h2>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="text-slate-500">Last consistent backup</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {data.last_backup_time
                      ? new Date(data.last_backup_time).toLocaleString()
                      : "No backups recorded"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="text-slate-500">Retention policy</span>
                  <span className="text-slate-800 dark:text-slate-200">Last 7 daily snapshots</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="text-slate-500">Backup method</span>
                  <span className="text-slate-800 dark:text-slate-200">SQLite Online Backup API</span>
                </div>
              </div>
            </div>
          </div>

          {/* Section: LLM Daily Quota Usage */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-5 h-5 text-purple-500" />
                <h2 className="font-semibold text-slate-900 dark:text-white">
                  Today's LLM Provider Usage
                </h2>
              </div>
              <span className="text-xs text-slate-400">Resets daily at 00:00 UTC</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              {Object.entries(data.llm_usage_today).map(([provider, usage]) => {
                const isUnverified = usage.status === "unverified" || usage.limit === null;
                const pct = !isUnverified && usage.pct_used !== null ? Math.min(100, usage.pct_used) : 0;
                const colorClass =
                  pct > 90 ? "bg-rose-500" : pct > 70 ? "bg-amber-500" : "bg-emerald-500";
                return (
                  <div
                    key={provider}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex justify-between items-center text-sm">
                      <span className="font-semibold capitalize text-slate-800 dark:text-slate-200">
                        {provider}
                      </span>
                      {isUnverified ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Unverified limit
                        </span>
                      ) : (
                        <span className="text-xs font-mono text-slate-500">
                          {usage.used} / {usage.limit}
                        </span>
                      )}
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${isUnverified ? "bg-slate-400" : colorClass} transition-all duration-300`}
                        style={{ width: `${isUnverified ? 0 : pct}%` }}
                      />
                    </div>

                    <div className="flex justify-between text-xs text-slate-400">
                      {isUnverified ? (
                        <>
                          <span>{usage.used} requests today</span>
                          <span className="italic">Set limit in .env</span>
                        </>
                      ) : (
                        <>
                          <span>{pct.toFixed(1)}% consumed</span>
                          <span>{usage.remaining} remaining</span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section: Source Health Table */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Server className="w-5 h-5 text-blue-500" />
                <h2 className="font-semibold text-slate-900 dark:text-white">Active Source Health</h2>
              </div>
              <span className="text-xs text-slate-400">
                {data.source_health.length} configured sources
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-400 tracking-wider">
                    <th className="py-3 px-3">Source</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Last Success</th>
                    <th className="py-3 px-3 text-right">Last Fetched</th>
                    <th className="py-3 px-3">Error / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono text-xs">
                  {data.source_health.map((src) => (
                    <tr key={src.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-3 font-sans font-medium text-slate-800 dark:text-slate-200">
                        {src.name}
                      </td>
                      <td className="py-3 px-3 text-slate-500">{src.type}</td>
                      <td className="py-3 px-3 flex items-center gap-1.5 flex-wrap">
                        {src.health_status === "healthy" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Healthy
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                            Unhealthy ({src.consecutive_empty_runs})
                          </span>
                        )}
                        {Boolean(src.not_modified) && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300">
                            304 Not Modified
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-500">
                        {src.last_success_at
                          ? new Date(src.last_success_at).toLocaleDateString()
                          : "Never"}
                      </td>
                      <td className="py-3 px-3 text-right text-slate-700 dark:text-slate-300">
                        {src.last_fetched_count}
                      </td>
                      <td className="py-3 px-3 text-slate-400 truncate max-w-xs font-sans">
                        {src.last_error || (src.not_modified ? "Feed cache validated (ETag)" : "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
