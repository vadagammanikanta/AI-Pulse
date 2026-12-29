import { FeedItem } from "./types";

/**
 * Collapse long author lists into "First author + N others".
 */
export function formatAuthors(author: string | null | undefined): string | null {
  if (!author || !author.trim()) return null;
  const parts = author
    .split(/,|;|\band\b/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length <= 1) return parts[0] || author.trim();
  return `${parts[0]} + ${parts.length - 1} other${parts.length - 1 === 1 ? "" : "s"}`;
}

/**
 * Estimate reading/lesson time from real item text length.
 */
export function estimateReadingTime(item: Pick<FeedItem, "title" | "what_is_new" | "why_it_matters" | "category">): string {
  const words = [item.title, item.what_is_new, item.why_it_matters]
    .filter(Boolean)
    .join(" ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const mins = Math.max(1, Math.min(5, Math.ceil(words / 45)));
  if (item.category === "tool" || item.category === "api" || item.category === "model") {
    return "5 min";
  }
  return `${mins} min`;
}
