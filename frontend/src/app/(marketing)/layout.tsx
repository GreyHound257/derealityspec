import Header from "@/components/landing/Header";
import Footer from "@/components/landing/Footer";
import ReferralTracker from "@/components/landing/ReferralTracker";
import { CmsProvider } from "@/components/landing/CmsProvider";
import { normalizeBackendOrigin } from "@/lib/backendUrl";

export const dynamic = "force-dynamic";

async function loadInitialPublicData() {
  const origin = normalizeBackendOrigin(process.env.BACKEND_INTERNAL_URL);
  try {
    const [cmsRes, estRes] = await Promise.allSettled([
      fetch(`${origin}/api/v1/cms/public`, {
        cache: "no-store",
        signal: AbortSignal.timeout(4500),
      }),
      fetch(`${origin}/api/v1/estates/public`, {
        cache: "no-store",
        signal: AbortSignal.timeout(4500),
      }),
    ]);

    const cmsJson =
      cmsRes.status === "fulfilled" && cmsRes.value.ok
        ? await cmsRes.value.json()
        : null;
    const estatesJson =
      estRes.status === "fulfilled" && estRes.value.ok
        ? await estRes.value.json()
        : null;

    return {
      settings: cmsJson?.settings || null,
      pages: Array.isArray(cmsJson?.pages) ? cmsJson.pages : null,
      posts: Array.isArray(cmsJson?.posts) ? cmsJson.posts : null,
      estates: Array.isArray(estatesJson) ? estatesJson : null,
    };
  } catch {
    return { settings: null, pages: null, posts: null, estates: null };
  }
}

export default async function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initial = await loadInitialPublicData();
  return (
    <CmsProvider
      initialSettings={initial.settings}
      initialPages={initial.pages}
      initialPosts={initial.posts}
      initialEstates={initial.estates}
    >
      <div className="min-h-screen bg-canvas overflow-x-clip">
        <ReferralTracker />
        <Header />
        {children}
        <Footer />
      </div>
    </CmsProvider>
  );
}
