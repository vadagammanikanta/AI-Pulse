"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Bookmark, Sun, Moon, Radio, GraduationCap, Command } from "lucide-react";

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const [darkMode, setDarkMode] = useState<boolean>(true);

  useEffect(() => {
    const isDark = localStorage.getItem("theme") !== "light";
    setDarkMode(isDark);
    document.documentElement.classList.toggle("dark", isDark);

    const handleThemeSync = () => {
      const next = localStorage.getItem("theme") !== "light";
      setDarkMode(next);
      document.documentElement.classList.toggle("dark", next);
    };
    window.addEventListener("ai-pulse-theme-change", handleThemeSync);
    return () => window.removeEventListener("ai-pulse-theme-change", handleThemeSync);
  }, []);

  const toggleDarkMode = () => {
    const nextMode = !darkMode;
    setDarkMode(nextMode);
    localStorage.setItem("theme", nextMode ? "dark" : "light");
    document.documentElement.classList.toggle("dark", nextMode);
    window.dispatchEvent(new Event("ai-pulse-theme-change"));
  };

  const openCommandPalette = () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#14162B]/10 dark:border-white/10 bg-[#F7F8FC]/85 dark:bg-[#10132A]/85 backdrop-blur-md transition-colors">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
        <Link href="/feed" className="flex items-center gap-2.5 group shrink-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#4338F5] flex items-center justify-center text-white shadow-md shadow-[#4338F5]/25 group-hover:scale-105 transition-transform">
            <Activity className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="font-display font-bold text-base sm:text-lg text-[#14162B] dark:text-[#F7F8FC] tracking-tight">
            AI Pulse
          </span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-1.5" aria-label="Primary navigation">
          <Link
            href="/feed"
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-1.5 ${
              pathname.startsWith("/feed")
                ? "bg-[#4338F5]/12 dark:bg-[#4338F5]/25 text-[#4338F5] dark:text-[#8E88FF]"
                : "text-[#14162B]/70 dark:text-[#F7F8FC]/70 hover:text-[#14162B] dark:hover:text-white hover:bg-[#14162B]/5 dark:hover:bg-white/5"
            }`}
          >
            <Radio className="w-4 h-4 shrink-0" />
            <span>Feed</span>
          </Link>

          <Link
            href="/learning"
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-1.5 ${
              pathname.startsWith("/learning")
                ? "bg-[#4338F5]/12 dark:bg-[#4338F5]/25 text-[#4338F5] dark:text-[#8E88FF]"
                : "text-[#14162B]/70 dark:text-[#F7F8FC]/70 hover:text-[#14162B] dark:hover:text-white hover:bg-[#14162B]/5 dark:hover:bg-white/5"
            }`}
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span className="hidden xs:inline sm:inline">Learning</span>
          </Link>

          <Link
            href="/saved"
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-1.5 ${
              pathname.startsWith("/saved")
                ? "bg-[#4338F5]/12 dark:bg-[#4338F5]/25 text-[#4338F5] dark:text-[#8E88FF]"
                : "text-[#14162B]/70 dark:text-[#F7F8FC]/70 hover:text-[#14162B] dark:hover:text-white hover:bg-[#14162B]/5 dark:hover:bg-white/5"
            }`}
          >
            <Bookmark className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Saved</span>
          </Link>

          <button
            type="button"
            onClick={openCommandPalette}
            className="hidden sm:inline-flex items-center gap-1.5 ml-1 px-2.5 py-1.5 rounded-lg border border-[#14162B]/15 dark:border-white/15 bg-white/70 dark:bg-white/5 text-xs font-medium text-[#14162B]/70 dark:text-[#F7F8FC]/70 hover:border-[#4338F5]/50 hover:text-[#4338F5] dark:hover:text-[#8E88FF] transition-colors"
            title="Open Command Palette (Ctrl+K)"
            aria-label="Open Command Palette"
          >
            <Command className="w-3.5 h-3.5" />
            <kbd className="font-mono text-[10px]">Ctrl+K</kbd>
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            className="p-2 rounded-lg text-[#14162B]/70 dark:text-[#F7F8FC]/70 hover:text-[#14162B] dark:hover:text-white hover:bg-[#14162B]/5 dark:hover:bg-white/5 transition-colors ml-0.5"
            aria-label="Toggle dark mode"
          >
            {darkMode ? <Sun className="w-4 h-4 sm:w-5 sm:h-5" /> : <Moon className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>
        </nav>
      </div>
    </header>
  );
};
