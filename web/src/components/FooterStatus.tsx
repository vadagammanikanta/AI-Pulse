"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

export const FooterStatus: React.FC = () => {
  const [status, setStatus] = useState<"healthy" | "warning" | "error" | "unknown">("unknown");

  useEffect(() => {
    let active = true;
    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.system_status) return;
        const s = data.system_status;
        if (s === "healthy" || s === "warning" || s === "error") {
          setStatus(s);
        }
      })
      .catch(() => {
        if (active) setStatus("error");
      });
    return () => {
      active = false;
    };
  }, []);

  const dotClass =
    status === "healthy"
      ? "bg-emerald-500"
      : status === "warning"
      ? "bg-amber-400"
      : status === "error"
      ? "bg-[#FF5A4E]"
      : "bg-slate-400";

  const label =
    status === "healthy"
      ? "Systems Nominal"
      : status === "warning"
      ? "Pipeline Attention"
      : status === "error"
      ? "Backend Offline"
      : "System Status";

  return (
    <Link
      href="/status"
      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-white/5 hover:border-[#4338F5]/50 transition-colors text-[11px] font-medium text-[#14162B]/75 dark:text-[#F7F8FC]/75"
      title="Open system health & pipeline telemetry"
    >
      <span className={`w-2 h-2 rounded-full ${dotClass}`} aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
};
