import type { MetadataRoute } from "next";
import { normalizeBackendOrigin } from "@/lib/backendUrl";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://derealityspec.vercel.app"
  ).replace(/\/+$/, "");

  const baseEntries: MetadataRoute.Sitemap = [
    { url: `${siteUrl}/`, lastModified: new Date(), changeFrequency: "weekly", priority: 1.0 },
    { url: `${siteUrl}/register`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
    { url: `${siteUrl}/events`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.85 },
    { url: `${siteUrl}/blog`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.8 },
  ];

  try {
    const backendOrigin = normalizeBackendOrigin(process.env.BACKEND_INTERNAL_URL);
    const [cmsRes, eventsRes] = await Promise.all([
      fetch(`${backendOrigin}/api/v1/cms/public`, {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(4000),
      }),
      fetch(`${backendOrigin}/api/v1/events/public`, {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(4000),
      }),
    ]);
    const cmsData = cmsRes.ok ? await cmsRes.json() : {};
    const eventsData = eventsRes.ok ? await eventsRes.json() : [];
    const pageEntries: MetadataRoute.Sitemap = (cmsData.pages || []).map(
      (p: { slug: string }) => ({
        url: `${siteUrl}/pages/${p.slug}`,
        lastModified: new Date(),
        changeFrequency: "monthly" as const,
        priority: 0.7,
      })
    );
    const postEntries: MetadataRoute.Sitemap = (cmsData.posts || []).map(
      (p: { slug: string; created_at?: string }) => ({
        url: `${siteUrl}/blog/${p.slug}`,
        lastModified: p.created_at ? new Date(p.created_at) : new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.75,
      })
    );
    const eventEntries: MetadataRoute.Sitemap = (Array.isArray(eventsData) ? eventsData : []).map(
      (ev: { slug: string; created_at?: string }) => ({
        url: `${siteUrl}/events/${ev.slug}`,
        lastModified: ev.created_at ? new Date(ev.created_at) : new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.8,
      })
    );
    return [...baseEntries, ...pageEntries, ...postEntries, ...eventEntries];
  } catch {
    return baseEntries;
  }
}
