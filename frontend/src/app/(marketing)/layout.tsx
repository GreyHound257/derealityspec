import Header from "@/components/landing/Header";
import Footer from "@/components/landing/Footer";
import ReferralTracker from "@/components/landing/ReferralTracker";
import { CmsProvider } from "@/components/landing/CmsProvider";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <CmsProvider>
      <div className="min-h-screen bg-canvas">
        <ReferralTracker />
        <Header />
        {children}
        <Footer />
      </div>
    </CmsProvider>
  );
}
