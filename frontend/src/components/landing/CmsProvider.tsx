"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export interface PublicCmsSettings {
  company_name: string;
  tagline: string;
  contact_email: string;
  contact_phone: string;
  office_address: string;
  hero_title: string;
  hero_subtitle: string;
  about_html: string;
  services_json: Record<string, unknown>[];
  testimonials_json: Record<string, unknown>[];
  sliders_json: { title: string; subtitle?: string; image_url: string }[];
  slider_interval_seconds: number;
  management_json: { name: string; role: string; bio?: string; image_url?: string }[];
  logo_url?: string | null;
  favicon_url?: string | null;
  primary_color?: string;
  accent_color?: string;
  sidebar_color?: string;
  referral_prefix?: string;
  currency_symbol?: string;
  currency_code?: string;
  bank_name?: string | null;
  bank_account_name?: string | null;
  bank_account_number?: string | null;
  secondary_bank_name?: string | null;
  secondary_bank_account_name?: string | null;
  secondary_bank_account_number?: string | null;
  letterhead_banner_align?: "left" | "center" | "right" | "full";
  email_banner_url?: string | null;
  email_banner_mode?: "brand_header" | "banner_only" | "banner_and_brand";
}

export interface PublicCmsPost {
  id: string;
  title: string;
  slug: string;
  summary: string;
  content_html: string;
  cover_image_url?: string;
  created_at?: string;
}

export interface PublicCmsPage {
  id: string;
  title: string;
  slug: string;
  content_html: string;
}

export interface PublicSizeOption {
  label: string;
  size_sqm: number;
  price: number;
}

export interface PublicEstateSummary {
  id: string;
  name: string;
  location?: string;
  total_land_size_sqm: number;
  size_unit: string;
  title_document?: string;
  features?: string[];
  image_url?: string;
  total_plots: number;
  available_plots: number;
  starting_price: number;
  size_options?: PublicSizeOption[];
}

interface CmsContextValue {
  settings: PublicCmsSettings;
  pages: PublicCmsPage[];
  posts: PublicCmsPost[];
  estates: PublicEstateSummary[];
  loaded: boolean;
}

const DEFAULT_SETTINGS: PublicCmsSettings = {
  company_name: "De Reality Spec Ltd.",
  tagline: "Real Estate | Investment | Property Development",
  contact_email: "invest@derealityspec.com",
  contact_phone: "+234 801 234 5678",
  office_address: "14 Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
  hero_title: "Secure Your Land Today",
  hero_subtitle:
    "De Reality Spec offers premium land banking opportunities across strategically located estates. Invest in verified, survey-backed plots with transparent allocation.",
  about_html:
    "We bring institutional-grade land banking to individual investors with complete documentation and verified processes.",
  services_json: [],
  testimonials_json: [],
  sliders_json: [],
  slider_interval_seconds: 6,
  management_json: [],
  logo_url: null,
  favicon_url: null,
  primary_color: "#003366",
  accent_color: "#DC2626",
  sidebar_color: "#002244",
  referral_prefix: "DRS",
  currency_symbol: "₦",
  currency_code: "NGN",
  bank_name: "Zenith Bank Plc",
  bank_account_name: "De Reality Spec Ltd.",
  bank_account_number: "1017506001",
  secondary_bank_name: null,
  secondary_bank_account_name: null,
  secondary_bank_account_number: null,
};

const CmsContext = createContext<CmsContextValue>({
  settings: DEFAULT_SETTINGS,
  pages: [],
  posts: [],
  estates: [],
  loaded: false,
});

function mergeSettings(raw?: Partial<PublicCmsSettings> | null): PublicCmsSettings {
  if (!raw) return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...Object.fromEntries(
      Object.entries(raw).filter(
        ([, v]) => v !== null && v !== undefined && v !== ""
      )
    ),
  } as PublicCmsSettings;
}

export function CmsProvider({
  children,
  initialSettings = null,
  initialPages = null,
  initialPosts = null,
  initialEstates = null,
}: {
  children: React.ReactNode;
  initialSettings?: Partial<PublicCmsSettings> | null;
  initialPages?: PublicCmsPage[] | null;
  initialPosts?: PublicCmsPost[] | null;
  initialEstates?: PublicEstateSummary[] | null;
}) {
  const hasServerData = Boolean(initialSettings || initialEstates);
  const [settings, setSettings] = useState<PublicCmsSettings>(() =>
    mergeSettings(initialSettings)
  );
  const [pages, setPages] = useState<PublicCmsPage[]>(initialPages || []);
  const [posts, setPosts] = useState<PublicCmsPost[]>(initialPosts || []);
  const [estates, setEstates] = useState<PublicEstateSummary[]>(
    initialEstates || []
  );
  const [loaded, setLoaded] = useState(hasServerData);

  useEffect(() => {
    if (hasServerData) return;
    Promise.allSettled([
      apiFetch("/cms/public", { cache: "no-store" }),
      apiFetch("/estates/public", { cache: "no-store" }),
    ]).then(([cmsRes, estRes]) => {
      if (cmsRes.status === "fulfilled" && cmsRes.value?.settings) {
        setSettings(mergeSettings(cmsRes.value.settings));
        if (Array.isArray(cmsRes.value.pages)) {
          setPages(cmsRes.value.pages);
        }
        if (Array.isArray(cmsRes.value.posts)) {
          setPosts(cmsRes.value.posts);
        }
      }
      if (estRes.status === "fulfilled" && Array.isArray(estRes.value)) {
        setEstates(estRes.value);
      }
      setLoaded(true);
    });
  }, [hasServerData]);

  // Apply white-label brand primary color dynamically in light mode when customized
  useEffect(() => {
    if (typeof document === "undefined") return;
    const hex = settings.primary_color;
    if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const root = document.documentElement;
    if (!root.classList.contains("dark")) {
      root.style.setProperty("--drs-purple-brand", `${r} ${g} ${b}`);
      root.style.setProperty(
        "--drs-purple-deep",
        `${Math.max(0, r - 18)} ${Math.max(0, g - 18)} ${Math.max(0, b - 18)}`
      );
    } else {
      root.style.removeProperty("--drs-purple-brand");
      root.style.removeProperty("--drs-purple-deep");
    }
  }, [settings.primary_color]);

  return (
    <CmsContext.Provider value={{ settings, pages, posts, estates, loaded }}>
      {children}
    </CmsContext.Provider>
  );
}

export function useCms() {
  return useContext(CmsContext);
}
