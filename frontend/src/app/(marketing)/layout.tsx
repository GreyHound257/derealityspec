import Header from "@/components/landing/Header";
import Footer from "@/components/landing/Footer";
import ReferralTracker from "@/components/landing/ReferralTracker";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-canvas">
      <ReferralTracker />
      <Header />
      {children}
      <Footer />
    </div>
  );
}
