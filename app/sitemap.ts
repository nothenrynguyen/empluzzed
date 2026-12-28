import type { MetadataRoute } from "next";
import { readBoardSummary, readCompanyPages, readRolePages } from "@/lib/board-snapshot-file";
import { sitemapEntries } from "@/lib/seo";
import { updates } from "./updates/updates";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const generatedAt = readBoardSummary("internships")?.generatedAt ?? readBoardSummary("fulltime")?.generatedAt ?? null;
  const refreshedAt = generatedAt && Number.isFinite(Date.parse(generatedAt)) ? new Date(generatedAt) : null;
  return sitemapEntries(updates.map((update) => update.date), refreshedAt, readCompanyPages().map((page) => page.slug), readRolePages().map((page) => page.slug));
}
