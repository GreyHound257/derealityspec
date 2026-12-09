import Hero from "@/components/landing/Hero";
import MetricsStrip from "@/components/landing/MetricsStrip";
import EstateShowcase from "@/components/landing/EstateShowcase";
import ValueProps from "@/components/landing/ValueProps";
import CTASection from "@/components/landing/CTASection";

export default function LandingPage() {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://derealityspec.vercel.app"
  ).replace(/\/+$/, "");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "RealEstateAgent",
    name: "De Reality Spec Ltd.",
    url: siteUrl,
    description:
      "Premium land banking, estate management, and verified plot allocation in Nigeria.",
    areaServed: "Nigeria",
    address: {
      "@type": "PostalAddress",
      streetAddress: "14 Admiralty Way, Lekki Phase 1",
      addressLocality: "Lagos",
      addressCountry: "NG",
    },
  };

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Hero />
      <MetricsStrip />
      <EstateShowcase />
      <ValueProps />
      <CTASection />
    </main>
  );
}
