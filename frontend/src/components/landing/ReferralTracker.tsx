"use client";

import { useEffect } from "react";

export function setReferralCookie(code: string) {
  if (!code) return;
  const maxAge = 60 * 60 * 24 * 30; // 30 days
  document.cookie = `drs_ref=${encodeURIComponent(code)}; path=/; max-age=${maxAge}; SameSite=Lax`;
  try {
    localStorage.setItem("drs_ref", code);
  } catch {
    // ignore storage errors
  }
}

export function getReferralCookie(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|; )drs_ref=([^;]+)/);
  if (match) return decodeURIComponent(match[1]);
  try {
    return localStorage.getItem("drs_ref") || "";
  } catch {
    return "";
  }
}

export default function ReferralTracker() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (ref && ref.trim()) {
      setReferralCookie(ref.trim());
    }
  }, []);

  return null;
}
