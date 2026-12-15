export interface EventHighlight {
  icon: string;
  title: string;
  description: string;
}

export interface EventCampaignItem {
  id: string;
  title: string;
  slug: string;
  entry_type: "event" | "campaign";
  layout_preset: "webinar" | "campaign";
  theme_preset: "drs_purple" | "navy_cyan" | "crimson_promo" | "custom";
  accent_color: string;
  surface_mode: "light" | "dark";
  badge_text: string;
  event_date_label?: string | null;
  countdown_at?: string | null;
  show_countdown: boolean;
  headline: string;
  subtitle: string;
  cover_image_url?: string | null;
  highlights_json: EventHighlight[];
  is_paid: boolean;
  ticket_price: number;
  max_slots?: number | null;
  remaining_slots?: number | null;
  whatsapp_group_url?: string | null;
  meeting_url?: string | null;
  brochure_url?: string | null;
  auto_email_enabled?: boolean;
  email_subject?: string | null;
  email_body_html?: string | null;
  require_occupation: boolean;
  require_heard_from: boolean;
  enable_referral_step: boolean;
  estate_id?: string | null;
  show_on_website: boolean;
  is_published: boolean;
  created_at?: string | null;
  total_registrations: number;
  verified_count: number;
  pending_count: number;
  free_count: number;
  total_collected: number;
}

export const EVENT_THEME_PRESETS: Record<
  "drs_purple" | "navy_cyan" | "crimson_promo" | "custom",
  {
    label: string;
    description: string;
    defaultAccent: string;
    defaultSurface: "light" | "dark";
  }
> = {
  drs_purple: {
    label: "DRS Corporate (Blue & Red)",
    description: "Official De Reality Spec Blue & Crimson branding",
    defaultAccent: "#003366",
    defaultSurface: "light",
  },
  navy_cyan: {
    label: "Executive Navy & Cyan",
    description: "Dark navy slate inspired by Wealth Builders",
    defaultAccent: "#0EA5E9",
    defaultSurface: "dark",
  },
  crimson_promo: {
    label: "Bold Crimson Promo",
    description: "High-contrast charcoal & red inspired by Reality Flex",
    defaultAccent: "#CC0000",
    defaultSurface: "dark",
  },
  custom: {
    label: "Custom Color Theme",
    description: "Pick your own accent color and surface mode",
    defaultAccent: "#2563EB",
    defaultSurface: "dark",
  },
};

export function getEventThemeStyles(
  preset: string,
  surfaceMode: string,
  accentColor?: string | null
) {
  const accent =
    accentColor && /^#[0-9A-Fa-f]{3,8}$/.test(accentColor)
      ? accentColor
      : EVENT_THEME_PRESETS[preset as keyof typeof EVENT_THEME_PRESETS]?.defaultAccent ||
        "#003366";
  const isDark = surfaceMode !== "light";

  let pageBg = isDark ? "#0B1120" : "#F8FAFC";
  let storyBg = isDark
    ? "linear-gradient(135deg, #0F172A 0%, #1E293B 100%)"
    : "#FFFFFF";
  if (preset === "crimson_promo") {
    pageBg = isDark ? "#0D0D10" : "#F9FAFB";
    storyBg = isDark
      ? "linear-gradient(145deg, #111115 0%, #2B090E 100%)"
      : "#18181B";
  } else if (preset === "navy_cyan") {
    pageBg = isDark ? "#071022" : "#F0F9FF";
    storyBg = isDark
      ? "linear-gradient(135deg, #0B1933 0%, #0F294A 100%)"
      : "#FFFFFF";
  } else if (preset === "drs_purple" && isDark) {
    pageBg = "#091326";
    storyBg = "linear-gradient(135deg, #0B1B3A 0%, #142B59 100%)";
  }

  const storyIsDark = isDark || preset === "crimson_promo";

  const scopedCssVars: Record<string, string> = isDark
    ? {
        "--drs-canvas": "15 23 42",
        "--drs-canvas-subtle": "30 41 59",
        "--drs-border-light": "51 65 85",
        "--drs-border-faint": "30 41 59",
        "--drs-charcoal": "241 245 249",
        "--drs-charcoal-muted": "148 163 184",
        "--drs-charcoal-faint": "100 116 139",
      }
    : {
        "--drs-canvas": "255 255 255",
        "--drs-canvas-subtle": "248 250 252",
        "--drs-border-light": "226 232 240",
        "--drs-border-faint": "241 245 249",
        "--drs-charcoal": "15 23 42",
        "--drs-charcoal-muted": "71 85 105",
        "--drs-charcoal-faint": "148 163 184",
      };

  return {
    accent,
    isDark,
    pageBg,
    storyBg,
    storyIsDark,
    scopedCssVars,
    backLinkClass: isDark ? "text-white/80" : "text-slate-600",
    storyContainerClass: storyIsDark
      ? "text-white border-white/10"
      : "text-slate-900 border-slate-200",
    storyMutedClass: storyIsDark ? "text-white/80" : "text-slate-600",
    storyCardClass: storyIsDark
      ? "bg-white/5 border-white/10 text-white"
      : "bg-slate-50 border-slate-200 text-slate-900",
    storyPillClass: storyIsDark
      ? "bg-white/10 border-white/20 text-white"
      : "bg-slate-100 border-slate-200 text-slate-800",
    freeBadgeClass: storyIsDark
      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
      : "bg-emerald-50 text-emerald-700 border border-emerald-200",
    paidBadgeClass: storyIsDark
      ? "bg-amber-500/20 text-amber-300 border border-amber-400/30"
      : "bg-amber-50 text-amber-700 border border-amber-200",
  };
}
