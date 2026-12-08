"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import { subscribeLoading } from "@/lib/loading";

export default function GlobalLoadingBar() {
  const pathname = usePathname();
  const [apiCount, setApiCount] = useState(0);
  const [navigating, setNavigating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [showPill, setShowPill] = useState(false);
  const pillTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isBusy = apiCount > 0 || navigating;

  useEffect(() => {
    return subscribeLoading((count) => setApiCount(count));
  }, []);

  // End route navigation indicator when pathname updates (with 15s safety fallback)
  useEffect(() => {
    setNavigating(false);
  }, [pathname]);

  useEffect(() => {
    if (!navigating) return;
    const guard = setTimeout(() => setNavigating(false), 15000);
    return () => clearTimeout(guard);
  }, [navigating]);

  // Trigger route indicator on internal link clicks
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        anchor.target === "_blank"
      ) {
        return;
      }
      try {
        const url = new URL(href, window.location.origin);
        if (url.origin === window.location.origin && url.pathname !== window.location.pathname) {
          setNavigating(true);
        }
      } catch {
        // ignore invalid hrefs
      }
    };
    document.addEventListener("click", onDocClick, true);
    return () => document.removeEventListener("click", onDocClick, true);
  }, []);

  // Animate top progress bar & delayed spinner pill
  useEffect(() => {
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }

    if (isBusy) {
      setVisible(true);
      setProgress((prev) => (prev > 15 && prev < 85 ? prev : 24));
      const trickle = setInterval(() => {
        setProgress((prev) => (prev < 88 ? prev + (90 - prev) * 0.14 : prev));
      }, 220);

      if (!pillTimerRef.current) {
        pillTimerRef.current = setTimeout(() => setShowPill(true), 220);
      }
      return () => clearInterval(trickle);
    } else {
      if (pillTimerRef.current) {
        clearTimeout(pillTimerRef.current);
        pillTimerRef.current = null;
      }
      setShowPill(false);
      if (visible) {
        setProgress(100);
        finishTimerRef.current = setTimeout(() => {
          setVisible(false);
          setProgress(0);
        }, 260);
      }
    }
  }, [isBusy, visible]);

  return (
    <>
      {visible && (
        <div
          className="fixed top-0 left-0 right-0 z-[100] h-[3px] pointer-events-none bg-transparent"
          role="progressbar"
          aria-busy={isBusy}
          aria-label="Loading"
        >
          <div
            className="h-full bg-gradient-to-r from-purple-brand via-purple-brand to-blue-stat shadow-[0_0_8px_rgba(0,51,102,0.45)] transition-all duration-200 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {showPill && (
        <div className="fixed bottom-4 right-4 z-[95] pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#111827] text-white text-xs font-medium shadow-lg border border-white/15">
          <Loader2 size={13} className="animate-spin text-blue-400" />
          <span>{navigating ? "Loading page..." : "Loading..."}</span>
        </div>
      )}
    </>
  );
}
