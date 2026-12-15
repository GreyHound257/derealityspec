"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/portal/Sidebar";
import TopBar from "@/components/portal/TopBar";
import { PortalProvider, usePortalContext, PortalUser } from "./context";
import { apiFetch } from "@/lib/api";

function PortalLayoutContent({ children }: { children: React.ReactNode }) {
  const { activeView, setActiveView, currentUser, setCurrentUser } = usePortalContext();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    apiFetch("/users/me")
      .then((user: PortalUser) => {
        if (!active) return;
        setCurrentUser(user);
        setAuthorized(true);
      })
      .catch(() => {
        if (!active) return;
        router.replace("/portal/login");
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });

    const handleSessionExpired = () => {
      setCurrentUser(null);
      setAuthorized(false);
      router.replace("/portal/login?reason=expired");
    };
    window.addEventListener("drs:session-expired", handleSessionExpired);

    return () => {
      active = false;
      window.removeEventListener("drs:session-expired", handleSessionExpired);
    };
  }, [router, setCurrentUser]);

  // Client-side inactivity guard synchronized with server-side idle timeout (15m privileged / 30m standard)
  useEffect(() => {
    if (!authorized) return;
    const idleMinutes = Math.max(1, currentUser?.session_idle_minutes || 15);
    const idleMs = idleMinutes * 60 * 1000;
    let lastActivityAt = Date.now();

    const bumpActivity = () => {
      lastActivityAt = Date.now();
    };
    const triggerIdleLogout = () => {
      apiFetch("/auth/logout", { method: "POST" }).catch(() => {});
      setCurrentUser(null);
      setAuthorized(false);
      router.replace("/portal/login?reason=idle");
    };

    const events = ["mousedown", "keydown", "touchstart", "scroll", "click"];
    events.forEach((ev) => window.addEventListener(ev, bumpActivity, { passive: true }));

    const interval = setInterval(() => {
      if (Date.now() - lastActivityAt >= idleMs) {
        triggerIdleLogout();
      }
    }, 15000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && Date.now() - lastActivityAt >= idleMs) {
        triggerIdleLogout();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(interval);
      events.forEach((ev) => window.removeEventListener(ev, bumpActivity));
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [authorized, currentUser?.session_idle_minutes, router, setCurrentUser]);

  if (checkingAuth || !authorized) {
    return (
      <div className="min-h-screen bg-canvas-subtle flex flex-col items-center justify-center gap-4">
        <img
          src="/images/logo-mark.png"
          alt="De Reality Spec"
          className="w-12 h-12 object-contain animate-pulse"
        />
        <p className="text-sm text-charcoal-muted">
          Verifying REMS Portal session...
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-canvas-subtle overflow-hidden">
      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
      />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <TopBar
          activeView={activeView}
          onMenuToggle={() => setSidebarOpen(true)}
        />
        <main className="flex-1 overflow-y-auto scrollbar-thin bg-canvas-subtle p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}

export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PortalProvider>
      <PortalLayoutContent>{children}</PortalLayoutContent>
    </PortalProvider>
  );
}
