"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { apiFetch } from "@/lib/api";

export default function PortalGuard({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const checkAuth = async () => {
      try {
        await apiFetch("/users/me");
        setIsAuthenticated(true);
      } catch (error) {
        setIsAuthenticated(false);
        if (!pathname.includes("/login")) {
          router.push("/portal/login");
        }
      }
    };

    const onExpired = () => {
      setIsAuthenticated(false);
      if (!pathname.includes("/login")) {
        router.replace("/portal/login?reason=expired");
      }
    };
    window.addEventListener("drs:session-expired", onExpired);
    checkAuth();
    return () => {
      window.removeEventListener("drs:session-expired", onExpired);
    };
  }, [router, pathname]);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas-subtle">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-brand"></div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-canvas-subtle overflow-hidden">
      {/* Simple Sidebar Placeholder */}
      <aside className="w-64 bg-[#002244] text-white flex-shrink-0">
        <div className="h-16 flex items-center px-6 border-b border-white/10">
          <span className="text-xl font-serif font-bold text-white">REMS Portal</span>
        </div>
        <nav className="p-4 space-y-2 text-sm font-sans">
          <a href="/portal/map" className="block px-4 py-2 rounded-md bg-white/15 text-white hover:bg-white/20">Interactive Map</a>
          <a href="#" className="block px-4 py-2 rounded-md text-white/60 hover:bg-white/10 hover:text-white">Financials</a>
          <a href="#" className="block px-4 py-2 rounded-md text-white/60 hover:bg-white/10 hover:text-white">CRM</a>
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-auto bg-canvas">
        <div className="p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
