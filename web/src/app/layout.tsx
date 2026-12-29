import type { Metadata } from "next";
import { Space_Grotesk, Inter } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { CommandPalette } from "@/components/CommandPalette";
import { FooterStatus } from "@/components/FooterStatus";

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
  title: "AI Pulse — Personal AI Intelligence",
  description: "Know what matters today and what to try next in 10 seconds.",
  manifest: "/manifest.json",
};

export const viewport = {
  themeColor: "#06140F",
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
        <meta name="theme-color" content="#06140F" />
      </head>
      <body className="min-h-screen bg-[#F6F8FB] dark:bg-[#06140F] text-[#172033] dark:text-[#E6F4EC] font-sans">
        <CommandPalette />
        <div className="min-h-screen flex flex-col lg:flex-row">
          <Navbar />
          <div className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
            <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
              {children}
            </main>
            <footer className="lg:hidden border-t border-[#172033]/10 dark:border-[#E6F4EC]/10 py-4 px-4 flex items-center justify-between text-[13px] text-[#172033]/65 dark:text-[#E6F4EC]/65">
              <span>AI Pulse</span>
              <FooterStatus />
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
