import { apiFetch } from "@/lib/api";

const EMAIL_TYPO_DOMAINS: Record<string, string> = {
  "gmaia.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gnail.com": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yaho.co.uk": "yahoo.co.uk",
  "hotmai.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "outloo.com": "outlook.com",
};

export function validateEmailWithTypoCheck(email: string): string | null {
  const trimmed = email.trim();
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(trimmed)) {
    return "Please enter a valid email address (e.g., name@example.com).";
  }
  const domain = trimmed.split("@")[1]?.toLowerCase();
  if (domain && EMAIL_TYPO_DOMAINS[domain]) {
    return `Did you mean @${EMAIL_TYPO_DOMAINS[domain]}? Please check your email address.`;
  }
  return null;
}

export interface ReferralLookupResult {
  found: boolean;
  kind?: "staff" | "external";
  name?: string;
  code?: string;
}

export async function lookupReferralCode(code: string): Promise<ReferralLookupResult> {
  const clean = code.trim();
  if (clean.length < 3) return { found: false };
  try {
    return await apiFetch(`/referrals/lookup?code=${encodeURIComponent(clean)}`);
  } catch {
    return { found: false };
  }
}

export const HEARD_FROM_OPTIONS = [
  "Social Media",
  "Friend / Colleague",
  "Email Invitation",
  "Realtor / Marketer",
  "Website / Google Search",
  "Other",
];
