"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bookmark,
  Sun,
  Moon,
  Radio,
  GraduationCap,
  Command,
  Search,
} from "lucide-react";
import { FooterStatus } from "./FooterStatus";

const CATEGORIES = [
  { id: "all", label: "All updates" },
  { id: "model", label: "Models" },
  { id: "paper", label: "Papers" },
  { id: "tool", label: "Tools" },
  { id: "news", label: "News" },
  { id: "api", label: "APIs" },
  { id: "company", label: "Company" },
];

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [activeCategory, setActiveCategory] = useState<string>("all");

  useEffect(() => {
    const isDark = localStorage.getItem("theme") !== "light";
    setDarkMode(isDark);
    document.documentElement.classList.toggle("dark", isDark);

    const handleThemeSync = () => {
      const next = localStorage.getItem("theme") !== "light";
      setDarkMode(next);
      document.documentElement.classList.toggle("dark", next);
    };
    const handleFilterSync = (e: Event) => {
      const cat = (e as CustomEvent)?.detail?.category;
      if (cat) setActiveCategory(cat);
    };
    window.addEventListener("ai-pulse-theme-change", handleThemeSync);
    window.addEventListener("ai-pulse-filter", handleFilterSync);
    return () => {
      window.removeEventListener("ai-pulse-theme-change", handleThemeSync);
      window.removeEventListener("ai-pulse-filter", handleFilterSync);
    };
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

  const selectCategory = (catId: string) => {
    setActiveCategory(catId);
    if (pathname.startsWith("/feed")) {
      window.dispatchEvent(new CustomEvent("ai-pulse-filter", { detail: { category: catId } }));
    } else {
      router.push(`/feed?category=${catId}`);
    }
  };

  return (
    <>
      {/* Desktop Left Rail (lg+) */}
      <aside
        aria-label="Primary sidebar"
        className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-[#172033]/10 dark:border-[#E6F4EC]/10 bg-[#F6F8FB] dark:bg-[#06140F] px-4 py-6 justify-between"
      >
        <div className="space-y-7">
          {/* Brand */}
          <Link href="/feed" className="flex items-center gap-2.5 px-2">
            <div className="w-8 h-8 rounded-lg bg-[#1F5EFF] dark:bg-[#2EE6A6] flex items-center justify-center text-white dark:text-[#06140F]">
              <Activity className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-lg tracking-tight text-[#172033] dark:text-[#E6F4EC]">
              AI Pulse
            </span>
          </Link>

          {/* Primary Nav */}
          <nav aria-label="Main navigation" className="space-y-1">
            <p className="px-2 pb-1 text-[13px] font-medium text-[#172033]/55 dark:text-[#E6F4EC]/55">
              Workspace
            </p>
            <Link
              href="/feed"
              className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[14px] font-medium transition-colors ${
                pathname.startsWith("/feed")
                  ? "bg-[#1F5EFF]/10 dark:bg-[#2EE6A6]/15 text-[#1F5EFF] dark:text-[#2EE6A6]"
                  : "text-[#172033]/80 dark:text-[#E6F4EC]/80 hover:bg-[#172033]/5 dark:hover:bg-[#0D2119]"
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>Feed</span>
            </Link>

            <Link
              href="/learning"
              className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[14px] font-medium transition-colors ${
                pathname.startsWith("/learning")
                  ? "bg-[#1F5EFF]/10 dark:bg-[#2EE6A6]/15 text-[#1F5EFF] dark:text-[#2EE6A6]"
                  : "text-[#172033]/80 dark:text-[#E6F4EC]/80 hover:bg-[#172033]/5 dark:hover:bg-[#0D2119]"
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              <span>Learning</span>
            </Link>

            <Link
              href="/saved"
              className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[14px] font-medium transition-colors ${
                pathname.startsWith("/saved")
                  ? "bg-[#1F5EFF]/10 dark:bg-[#2EE6A6]/15 text-[#1F5EFF] dark:text-[#2EE6A6]"
                  : "text-[#172033]/80 dark:text-[#E6F4EC]/80 hover:bg-[#172033]/5 dark:hover:bg-[#0D2119]"
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>Saved</span>
            </Link>
          </nav>

          {/* Category Filters */}
          <div className="space-y-1 pt-2 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10">
            <p className="px-2 pb-1 text-[13px] font-medium text-[#172033]/55 dark:text-[#E6F4EC]/55">
              Topics
            </p>
            {CATEGORIES.map((cat) => {
              const isSelected = pathname.startsWith("/feed") && activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => selectCategory(cat.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-colors ${
                    isSelected
                      ? "bg-[#172033]/8 dark:bg-[#0D2119] text-[#1F5EFF] dark:text-[#2EE6A6]"
                      : "text-[#172033]/75 dark:text-[#E6F4EC]/75 hover:bg-[#172033]/5 dark:hover:bg-[#0D2119]"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Controls */}
        <div className="space-y-3 pt-4 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={openCommandPalette}
              className="flex-1 inline-flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-[#172033]/15 dark:border-[#E6F4EC]/15 text-[13px] text-[#172033]/75 dark:text-[#E6F4EC]/75 hover:border-[#1F5EFF] dark:hover:border-[#2EE6A6]"
              aria-label="Open Command Palette"
            >
              <span className="inline-flex items-center gap-1.5">
                <Command className="w-3.5 h-3.5" />
                <span>Search</span>
              </span>
              <kbd className="font-mono text-[12px]">Ctrl+K</kbd>
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              className="p-2 rounded-lg border border-[#172033]/15 dark:border-[#E6F4EC]/15 text-[#172033]/75 dark:text-[#E6F4EC]/75 hover:border-[#1F5EFF] dark:hover:border-[#2EE6A6]"
              aria-label="Toggle dark mode"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
          <div className="px-1">
            <FooterStatus />
          </div>
        </div>
      </aside>

      {/* Mobile & Tablet Top Header (< lg) */}
      <header className="lg:hidden sticky top-0 z-30 border-b border-[#172033]/10 dark:border-[#E6F4EC]/10 bg-[#F6F8FB]/95 dark:bg-[#06140F]/95 backdrop-blur-md">
        <div className="px-4 h-14 flex items-center justify-between gap-3">
          <Link href="/feed" className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#1F5EFF] dark:bg-[#2EE6A6] flex items-center justify-center text-white dark:text-[#06140F]">
              <Activity className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-base text-[#172033] dark:text-[#E6F4EC]">
              AI Pulse
            </span>
          </Link>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openCommandPalette}
              className="p-2 rounded-lg text-[#172033]/80 dark:text-[#E6F4EC]/80 hover:bg-[#172033]/5 dark:hover:bg-[#0D2119]"
              aria-label="Open Command Palette"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleDarkMode}
              className="p-2 rounded-lg text-[#172033]/80 dark:text-[#E6F4EC]/80 hover:bg-[#172033]/5 dark:hover:bg-[#0D2119]"
              aria-label="Toggle dark mode"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation (< lg) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#172033]/10 dark:border-[#E6F4EC]/10 bg-[#F6F8FB]/95 dark:bg-[#06140F]/95 backdrop-blur-md"
      >
        <div className="grid grid-cols-3 h-14">
          <Link
            href="/feed"
            className={`flex flex-col items-center justify-center gap-0.5 text-[13px] font-medium ${
              pathname.startsWith("/feed")
                ? "text-[#1F5EFF] dark:text-[#2EE6A6]"
                : "text-[#172033]/70 dark:text-[#E6F4EC]/70"
            }`}
          >
            <Radio className="w-4 h-4" />
            <span>Feed</span>
          </Link>
          <Link
            href="/learning"
            className={`flex flex-col items-center justify-center gap-0.5 text-[13px] font-medium ${
              pathname.startsWith("/learning")
                ? "text-[#1F5EFF] dark:text-[#2EE6A6]"
                : "text-[#172033]/70 dark:text-[#E6F4EC]/70"
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>Learning</span>
          </Link>
          <Link
            href="/saved"
            className={`flex flex-col items-center justify-center gap-0.5 text-[13px] font-medium ${
              pathname.startsWith("/saved")
                ? "text-[#1F5EFF] dark:text-[#2EE6A6]"
                : "text-[#172033]/70 dark:text-[#E6F4EC]/70"
            }`}
          >
            <Bookmark className="w-4 h-4" />
            <span>Saved</span>
          </Link>
        </div>
      </nav>
    </>
  );
};
