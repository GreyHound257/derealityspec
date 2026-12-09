import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

function getBackendOrigin(): string {
  let url = (process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(url)) {
    const isLocal = url.startsWith("localhost") || url.startsWith("127.0.0.1");
    url = `${isLocal ? "http" : "https"}://${url}`;
  }
  return url;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://derealityspec.vercel.app"
  ).replace(/\/+$/, "");

  const baseEntries: MetadataRoute.Sitemap = [
    { url: `${siteUrl}/`, lastModified: new Date(), changeFrequency: "weekly", priority: 1.0 },
    { url: `${siteUrl}/register`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
    { url: `${siteUrl}/blog`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.8 },
  ];

  try {
    const res = await fetch(`${getBackendOrigin()}/api/v1/cms/public`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return baseEntries;
    const data = await res.json();
    const pageEntries: MetadataRoute.Sitemap = (data.pages || []).map(
      (p: { slug: string }) => ({
        url: `${siteUrl}/pages/${p.slug}`,
        lastModified: new Date(),
        changeFrequency: "monthly" as const,
        priority: 0.7,
      })
    );
    const postEntries: MetadataRoute.Sitemap = (data.posts || []).map(
      (p: { slug: string; created_at?: string }) => ({
        url: `${siteUrl}/blog/${p.slug}`,
        lastModified: p.created_at ? new Date(p.created_at) : new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.75,
      })
    );
    return [...baseEntries, ...pageEntries, ...postEntries];
  } catch {
    return baseEntries;
  }
}
