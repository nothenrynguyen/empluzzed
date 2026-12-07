import type { MetadataRoute } from "next";
import { NOT_INDEXED_PATHS, SITE_URL } from "@/lib/seo";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...NOT_INDEXED_PATHS] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
