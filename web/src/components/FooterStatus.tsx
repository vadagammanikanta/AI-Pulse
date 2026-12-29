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
      ? "bg-[#2EE6A6]"
      : status === "warning"
      ? "bg-amber-400"
      : status === "error"
      ? "bg-[#FF5C6C]"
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
      className="inline-flex items-center gap-2 text-[13px] font-medium text-[#172033]/75 dark:text-[#E6F4EC]/75 hover:text-[#1F5EFF] dark:hover:text-[#2EE6A6] transition-colors"
      title="Open system health & pipeline telemetry"
    >
      <span className={`w-2 h-2 rounded-full ${dotClass}`} aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
};
