import type { Metadata } from "next";
import { Space_Grotesk, Inter } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { FooterStatus } from "@/components/FooterStatus";
import { CommandPalette } from "@/components/CommandPalette";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AI Pulse — Mission Control for Learning AI",
  description: "Curated AI releases, papers, and 5-minute interactive lessons.",
  manifest: "/manifest.json",
};

export const viewport = {
  themeColor: "#4338F5",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`dark ${spaceGrotesk.variable} ${inter.variable}`}>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#4338F5" />
      </head>
      <body className="min-h-screen flex flex-col bg-[#F7F8FC] dark:bg-[#10132A] text-[#14162B] dark:text-[#F7F8FC] font-sans">
        <Navbar />
        <CommandPalette />
        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
        <footer className="border-t border-[#14162B]/10 dark:border-white/10 py-5 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#14162B]/60 dark:text-[#F7F8FC]/60">
            <span>AI Pulse • Mission Control for Learning AI</span>
            <FooterStatus />
          </div>
        </footer>
      </body>
    </html>
  );
}
