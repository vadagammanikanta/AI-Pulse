"use client";

import React, { useState } from "react";
import { SkillProgress } from "@/lib/types";
import { CheckCircle2, Sparkles } from "lucide-react";

interface LearningMapProps {
  skills: SkillProgress[];
}

export const LearningMap: React.FC<LearningMapProps> = ({ skills }) => {
  const [selected, setSelected] = useState<SkillProgress | null>(null);

  if (skills.length === 0) {
    return (
      <div className="rounded-2xl bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 p-6 text-center text-sm text-[#14162B]/60 dark:text-[#F7F8FC]/60">
        Complete or ingest categorized lessons to light up your learning map.
      </div>
    );
  }

  const displayed = skills.slice(0, 12);
  const cx = 320;
  const cy = 150;
  const rx = 225;
  const ry = 105;

  return (
    <section
      aria-label="Learning map"
      className="rounded-2xl bg-white dark:bg-white/5 border border-[#14162B]/10 dark:border-white/10 p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-[#14162B] dark:text-[#F7F8FC] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#4338F5]" />
            Learning Map
          </h2>
          <p className="text-xs text-[#14162B]/55 dark:text-[#F7F8FC]/55">
            Topics you&apos;ve completed light up as connected nodes.
          </p>
        </div>

        {selected && (
          <div className="text-xs px-3 py-1 rounded-full bg-[#4338F5]/10 text-[#4338F5] dark:text-[#9D97FF] font-medium">
            {((selected as any).name || (selected as any).skill_area || selected.skill || "Topic")}: {selected.completed_items}/{selected.total_items} completed
          </div>
        )}
      </div>

      {/* Connected Node Constellation */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox="0 0 640 300"
          className="w-full min-w-[480px] h-64"
          role="img"
          aria-label="Connected skill nodes showing completed topics"
        >
          {/* Connection lines from core hub + adjacent ring */}
          {displayed.map((sk, idx) => {
            const angle = (idx / displayed.length) * Math.PI * 2 - Math.PI / 2;
            const nx = cx + Math.cos(angle) * rx;
            const ny = cy + Math.sin(angle) * ry;
            const nextIdx = (idx + 1) % displayed.length;
            const nextAngle = (nextIdx / displayed.length) * Math.PI * 2 - Math.PI / 2;
            const nx2 = cx + Math.cos(nextAngle) * rx;
            const ny2 = cy + Math.sin(nextAngle) * ry;
            const lit = sk.completed_items > 0;
            const nextLit = displayed[nextIdx].completed_items > 0;

            const skillName = String((sk as any).name || (sk as any).skill_area || sk.skill || `Topic ${idx + 1}`);
            return (
              <g key={`edges-${skillName}-${idx}`}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={nx}
                  y2={ny}
                  stroke={lit ? "#4338F5" : "currentColor"}
                  strokeOpacity={lit ? 0.7 : 0.12}
                  strokeWidth={lit ? 2 : 1}
                />
                <line
                  x1={nx}
                  y1={ny}
                  x2={nx2}
                  y2={ny2}
                  stroke={lit && nextLit ? "#4338F5" : "currentColor"}
                  strokeOpacity={lit && nextLit ? 0.45 : 0.08}
                  strokeWidth={1}
                  strokeDasharray={lit && nextLit ? undefined : "3 3"}
                />
              </g>
            );
          })}

          {/* Center Core */}
          <circle cx={cx} cy={cy} r={22} fill="#4338F5" />
          <text
            x={cx}
            y={cy + 4}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="10"
            fontWeight="700"
            fontFamily="var(--font-space-grotesk), sans-serif"
          >
            CORE
          </text>

          {/* Topic Nodes */}
          {displayed.map((sk, idx) => {
            const angle = (idx / displayed.length) * Math.PI * 2 - Math.PI / 2;
            const nx = cx + Math.cos(angle) * rx;
            const ny = cy + Math.sin(angle) * ry;
            const isComplete = sk.total_items > 0 && sk.completed_items >= sk.total_items;
            const isStarted = sk.completed_items > 0;
            const skillName = String((sk as any).name || (sk as any).skill_area || sk.skill || `Topic ${idx + 1}`);
            const label = skillName.length > 18 ? `${skillName.slice(0, 16)}…` : skillName;

            return (
              <g
                key={`node-${skillName}-${idx}`}
                className="cursor-pointer"
                onClick={() => setSelected(sk)}
              >
                <circle
                  cx={nx}
                  cy={ny}
                  r={isComplete ? 15 : isStarted ? 13 : 10}
                  fill={isComplete || isStarted ? "#4338F5" : "#14162B"}
                  fillOpacity={isComplete ? 1 : isStarted ? 0.7 : 0.25}
                  stroke={isComplete ? "#FF5A4E" : isStarted ? "#9D97FF" : "#64748B"}
                  strokeWidth={isComplete ? 2.5 : 1.5}
                />
                <text
                  x={nx}
                  y={ny + (ny < cy ? -20 : 25)}
                  textAnchor="middle"
                  fill="currentColor"
                  fontSize="10"
                  fontWeight={isStarted ? "700" : "500"}
                  className={
                    isStarted
                      ? "text-[#14162B] dark:text-[#F7F8FC]"
                      : "text-[#14162B]/55 dark:text-[#F7F8FC]/55"
                  }
                >
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Accessible interactive pill list */}
      <div className="flex flex-wrap gap-2 pt-2 border-t border-[#14162B]/10 dark:border-white/10">
        {displayed.map((sk, idx) => {
          const lit = sk.completed_items > 0;
          const skillName = String((sk as any).name || (sk as any).skill_area || sk.skill || `Topic ${idx + 1}`);
          return (
            <button
              key={`pill-${skillName}-${idx}`}
              type="button"
              onClick={() => setSelected(sk)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                lit
                  ? "bg-[#4338F5]/12 border-[#4338F5]/40 text-[#4338F5] dark:text-[#9D97FF]"
                  : "bg-transparent border-[#14162B]/15 dark:border-white/15 text-[#14162B]/60 dark:text-[#F7F8FC]/60"
              }`}
            >
              {lit && <CheckCircle2 className="w-3 h-3" />}
              <span>{skillName}</span>
              <span className="font-mono text-[10px] opacity-75">
                {sk.completed_items}/{sk.total_items}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
