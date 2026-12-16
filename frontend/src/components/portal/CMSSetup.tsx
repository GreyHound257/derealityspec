"use client";

import { useEffect, useState } from "react";
import {
  Save,
  Globe,
  FileText,
  Bell,
  Plus,
  Trash2,
  Copy,
  Check,
  X,
  HardDrive,
  Upload,
  ExternalLink,
  Newspaper,
  Images,
  Pencil,
  Palette,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  folder?: string;
  storage?: "google_drive" | "local";
  proxy_url: string;
  webViewLink?: string;
  createdTime?: string;
}

interface ConflictPending {
  file: File;
  previewUrl: string | null;
  location: "google_drive" | "local";
  existing_file: {
    id: string;
    name: string;
    size: number;
    mimeType: string;
    modifiedTime?: string;
    view_url: string;
    webViewLink?: string | null;
  };
  suggested_rename: string;
  renameInput: string;
}

interface CmsPage {
  id: string;
  title: string;
  slug: string;
  content_html: string;
  is_published: boolean;
  submissions: { name: string; email: string; submitted_at: string }[];
}

interface CmsPost {
  id: string;
  title: string;
  slug: string;
  summary: string;
  content_html: string;
  cover_image_url?: string;
  is_published: boolean;
}

const DEFAULT_CMS_SETTINGS = {
  company_name: "De Reality Spec Ltd.",
  tagline: "Real Estate | Investment | Property Development",
  contact_email: "invest@derealityspec.com",
  contact_phone: "+234 801 234 5678",
  office_address: "14 Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
  hero_title: "Secure Your Land Today",
  hero_subtitle: "",
  about_html: "",
  slider_interval_seconds: 6,
  sliders_json: [] as { title: string; subtitle?: string; image_url: string }[],
  management_json: [] as { name: string; role: string; bio?: string; image_url?: string }[],
  notification_prefs: {
    email_on_new_sale: true,
    email_payment_reminder: true,
    email_agent_commission: true,
    email_birthday_greetings: true,
  } as Record<string, boolean>,
  logo_url: "",
  favicon_url: "",
  primary_color: "#003366",
  accent_color: "#DC2626",
  sidebar_color: "#002244",
  referral_prefix: "DRS",
  currency_symbol: "₦",
  currency_code: "NGN",
  bank_name: "Zenith Bank Plc",
  bank_account_name: "De Reality Spec Ltd.",
  bank_account_number: "1017506001",
  secondary_bank_name: "",
  secondary_bank_account_name: "",
  secondary_bank_account_number: "",
  letterhead_url: "",
  letterhead_mode: "none" as "none" | "header_banner" | "full_page_bg",
  letterhead_banner_align: "full" as "left" | "center" | "right" | "full",
  letterhead_padding_top_mm: 28,
  letterhead_padding_bottom_mm: 18,
  letterhead_footer_text: "",
  email_banner_url: "",
  email_banner_mode: "brand_header" as "brand_header" | "banner_only" | "banner_and_brand",
  default_commission_tiers_json: [{ tier: 1, label: "Realtor", pct: 10 }] as {
    tier: number;
    label: string;
    pct: number;
  }[],
};

export default function CMSSetup() {
  const [activeTab, setActiveTab] = useState<
    "general" | "branding" | "pages" | "blog" | "sliders-team" | "notifications" | "storage"
  >("general");
  const [driveStatus, setDriveStatus] = useState<{
    mode: string;
    gdrive_configured: boolean;
    auth_mode?: string;
    folder_id?: string | null;
    note?: string | null;
  }>({ mode: "local", gdrive_configured: false });
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [conflictPending, setConflictPending] = useState<ConflictPending | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [settings, setSettings] = useState(DEFAULT_CMS_SETTINGS);
  const [savedSettingsJson, setSavedSettingsJson] = useState(() =>
    JSON.stringify(DEFAULT_CMS_SETTINGS)
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [pages, setPages] = useState<CmsPage[]>([]);
  const [posts, setPosts] = useState<CmsPost[]>([]);
  const [editingPost, setEditingPost] = useState<CmsPost | null>(null);
  const [savingPost, setSavingPost] = useState(false);
  const [newPost, setNewPost] = useState({
    title: "",
    slug: "",
    summary: "",
    content_html: "",
    cover_image_url: "",
  });
  const [newSlider, setNewSlider] = useState({
    title: "",
    subtitle: "",
    image_url: "/images/hero-estate.jpg",
  });
  const [newLeader, setNewLeader] = useState({
    name: "",
    role: "",
    bio: "",
    image_url: "",
  });
  const [newPage, setNewPage] = useState({
    title: "",
    slug: "",
    content_html: "",
  });
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [copiedSlug, setCopiedSlug] = useState("");

  const notify = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 5000);
  };

  const executeStorageUpload = async (
    file: File,
    conflictAction: "ask" | "rename" | "overwrite",
    customName?: string
  ) => {
    setUploadingDrive(true);
    setStorageWarning(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("subfolder", "documents");
    fd.append("conflict_action", conflictAction);
    if (customName?.trim()) {
      fd.append("custom_name", customName.trim());
    }
    try {
      const res = await apiFetch("/storage/drive/upload", {
        method: "POST",
        body: fd,
      });
      if (conflictPending?.previewUrl) {
        URL.revokeObjectURL(conflictPending.previewUrl);
      }
      setConflictPending(null);
      if (res?.warning) {
        setStorageWarning(res.warning);
        notify(
          "ok",
          `Saved "${res.filename}" locally (fallback — Google Drive quota restriction).`
        );
      } else {
        notify(
          "ok",
          `Uploaded "${res?.filename || file.name}" to ${
            res?.storage === "google_drive" ? "Google Drive" : "Local Storage"
          }`
        );
      }
      await loadAll();
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingDrive(false);
    }
  };

  const handleStorageFileSelect = async (file: File) => {
    setStorageWarning(null);
    const fd = new FormData();
    fd.append("filename", file.name);
    fd.append("subfolder", "documents");
    try {
      const check = await apiFetch("/storage/check-conflict", {
        method: "POST",
        body: fd,
      });
      if (check?.exists && check?.existing_file) {
        const isImg =
          file.type.startsWith("image/") ||
          /\.(png|jpg|jpeg|webp|svg|gif)$/i.test(file.name);
        setConflictPending({
          file,
          previewUrl: isImg ? URL.createObjectURL(file) : null,
          location: check.location,
          existing_file: check.existing_file,
          suggested_rename: check.suggested_rename,
          renameInput: check.suggested_rename,
        });
        return;
      }
      await executeStorageUpload(file, "ask");
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Could not check file");
    }
  };

  const loadAll = async () => {
    try {
      const [s, p, bp, st, df] = await Promise.all([
        apiFetch("/cms/settings"),
        apiFetch("/cms/pages"),
        apiFetch("/cms/posts"),
        apiFetch("/storage/status"),
        apiFetch("/storage/drive/files"),
      ]);
      if (s) {
        const merged = {
          ...DEFAULT_CMS_SETTINGS,
          ...s,
          slider_interval_seconds:
            typeof s.slider_interval_seconds === "number"
              ? s.slider_interval_seconds
              : DEFAULT_CMS_SETTINGS.slider_interval_seconds,
          notification_prefs: {
            ...DEFAULT_CMS_SETTINGS.notification_prefs,
            ...(s.notification_prefs || {}),
          },
        };
        setSettings(merged);
        setSavedSettingsJson(JSON.stringify(merged));
      }
      setPages(p || []);
      setPosts(bp || []);
      if (st) setDriveStatus(st);
      if (df?.files) setDriveFiles(df.files);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const hasUnsavedChanges = JSON.stringify(settings) !== savedSettingsJson;

  const handleSaveSettings = async () => {
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      await apiFetch("/cms/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      setSavedSettingsJson(JSON.stringify(settings));
      notify("ok", "Website & CMS settings saved to database");
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Save failed");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost || savingPost) return;
    setSavingPost(true);
    try {
      await apiFetch(`/cms/posts/${editingPost.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editingPost.title,
          slug:
            editingPost.slug.trim() ||
            editingPost.title
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/(^-|-$)/g, ""),
          summary: editingPost.summary || "",
          content_html: editingPost.content_html,
          cover_image_url: editingPost.cover_image_url || null,
          is_published: editingPost.is_published,
        }),
      });
      notify("ok", "Blog article updated");
      setEditingPost(null);
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to update article");
    } finally {
      setSavingPost(false);
    }
  };

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/cms/pages", {
        method: "POST",
        body: JSON.stringify({
          title: newPage.title,
          slug:
            newPage.slug ||
            newPage.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          content_html: newPage.content_html,
          is_published: true,
        }),
      });
      notify("ok", "Page created");
      setNewPage({ title: "", slug: "", content_html: "" });
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to create page");
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/cms/posts", {
        method: "POST",
        body: JSON.stringify({
          title: newPost.title,
          slug:
            newPost.slug ||
            newPost.title
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/(^-|-$)/g, ""),
          summary: newPost.summary,
          content_html: newPost.content_html,
          cover_image_url: newPost.cover_image_url || null,
          is_published: true,
        }),
      });
      notify("ok", "Blog article published");
      setNewPost({
        title: "",
        slug: "",
        summary: "",
        content_html: "",
        cover_image_url: "",
      });
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to publish article");
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-charcoal">
            Website Setup (CMS)
          </h2>
          <p className="text-sm text-charcoal-muted">
            Configure public website copy, custom funnel pages, and email notification triggers
          </p>
        </div>
        <button
          onClick={handleSaveSettings}
          disabled={savingSettings || !hasUnsavedChanges}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all duration-300 ${
            hasUnsavedChanges
              ? "bg-purple-brand hover:bg-purple-deep text-white shadow-[0_0_20px_rgba(124,58,237,0.45)] ring-2 ring-purple-brand/40 opacity-100 cursor-pointer"
              : "bg-canvas-subtle text-charcoal-faint border border-border-light opacity-55 cursor-default"
          }`}
        >
          <Save size={14} />
          {savingSettings
            ? "Saving..."
            : hasUnsavedChanges
            ? "Save Changes"
            : "Saved"}
        </button>
      </div>

      {/* Floating / Hovering Save Changes button so it stays accessible while scrolling */}
      <div className="fixed bottom-6 right-6 z-40">
        <button
          type="button"
          onClick={handleSaveSettings}
          disabled={savingSettings || !hasUnsavedChanges}
          title={
            hasUnsavedChanges
              ? "Click to save your CMS changes"
              : "Edit any website setting to enable Save"
          }
          className={`inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-full transition-all duration-300 backdrop-blur-md ${
            hasUnsavedChanges
              ? "bg-purple-brand hover:bg-purple-deep text-white shadow-[0_0_28px_rgba(124,58,237,0.65)] ring-2 ring-purple-brand/60 scale-100 opacity-100 cursor-pointer"
              : "bg-canvas/85 text-charcoal-faint border border-border-light shadow-sm opacity-45 scale-95 cursor-default"
          }`}
        >
          {hasUnsavedChanges && (
            <span className="w-2 h-2 rounded-full bg-amber-300 animate-ping" />
          )}
          <Save size={15} />
          {savingSettings
            ? "Saving..."
            : hasUnsavedChanges
            ? "Save Changes"
            : "All Changes Saved"}
        </button>
      </div>

      {msg && (
        <div
          className={`px-4 py-3 rounded-xl text-sm flex items-center gap-2 border ${
            msg.type === "ok"
              ? "bg-green-stat/10 border-green-stat/20 text-green-stat"
              : "bg-red-stat/10 border-red-stat/20 text-red-stat"
          }`}
        >
          {msg.type === "ok" ? <Check size={15} /> : <X size={15} />}
          {msg.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-border-light">
        {[
          { id: "general", label: "Company & Hero Copy", icon: Globe },
          { id: "branding", label: "Branding, Bank & Letterheads", icon: Palette },
          { id: "pages", label: `Custom Pages (${pages.length})`, icon: FileText },
          { id: "blog", label: `Blog & Articles (${posts.length})`, icon: Newspaper },
          { id: "sliders-team", label: "Sliders & Management", icon: Images },
          { id: "notifications", label: "Email Triggers", icon: Bell },
          { id: "storage", label: "Storage (Google Drive)", icon: HardDrive },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as typeof activeTab)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === t.id
                ? "border-purple-brand text-purple-brand"
                : "border-transparent text-charcoal-muted"
            }`}
          >
            <t.icon size={15} />
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "general" && (
        <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-charcoal mb-1">
                Company Name
              </label>
              <input
                value={settings.company_name}
                onChange={(e) =>
                  setSettings({ ...settings, company_name: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-charcoal mb-1">
                Tagline
              </label>
              <input
                value={settings.tagline}
                onChange={(e) =>
                  setSettings({ ...settings, tagline: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-charcoal mb-1">
                Contact Email
              </label>
              <input
                value={settings.contact_email}
                onChange={(e) =>
                  setSettings({ ...settings, contact_email: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-charcoal mb-1">
                Contact Phone
              </label>
              <input
                value={settings.contact_phone}
                onChange={(e) =>
                  setSettings({ ...settings, contact_phone: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-charcoal mb-1">
              Office Address
            </label>
            <input
              value={settings.office_address}
              onChange={(e) =>
                setSettings({ ...settings, office_address: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-charcoal mb-1">
              Public Hero Headline
            </label>
            <input
              value={settings.hero_title}
              onChange={(e) =>
                setSettings({ ...settings, hero_title: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-charcoal mb-1">
              Public Hero Subtitle
            </label>
            <textarea
              rows={2}
              value={settings.hero_subtitle}
              onChange={(e) =>
                setSettings({ ...settings, hero_subtitle: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-charcoal mb-1">
              About Us Content
            </label>
            <textarea
              rows={3}
              value={settings.about_html}
              onChange={(e) =>
                setSettings({ ...settings, about_html: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
          </div>
        </div>
      )}

      {/* White-Label Branding, Bank Vault, Letterhead Stationery & Default Commissions */}
      {activeTab === "branding" && (
        <div className="space-y-6">
          <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
            <h4 className="text-sm font-semibold text-charcoal">
              Brand Identity, Theme Colors & Referral Prefix
            </h4>
            <p className="text-xs text-charcoal-muted">
              Configure your company&apos;s visual identity, referral code prefix, and currency without touching source code.
            </p>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Primary Brand Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={settings.primary_color || "#003366"}
                    onChange={(e) =>
                      setSettings({ ...settings, primary_color: e.target.value })
                    }
                    className="w-10 h-9 rounded border border-border-light cursor-pointer"
                  />
                  <input
                    value={settings.primary_color || "#003366"}
                    onChange={(e) =>
                      setSettings({ ...settings, primary_color: e.target.value })
                    }
                    className="flex-1 px-2.5 py-2 text-xs font-mono border border-border-light rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Accent Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={settings.accent_color || "#DC2626"}
                    onChange={(e) =>
                      setSettings({ ...settings, accent_color: e.target.value })
                    }
                    className="w-10 h-9 rounded border border-border-light cursor-pointer"
                  />
                  <input
                    value={settings.accent_color || "#DC2626"}
                    onChange={(e) =>
                      setSettings({ ...settings, accent_color: e.target.value })
                    }
                    className="flex-1 px-2.5 py-2 text-xs font-mono border border-border-light rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Referral Prefix (e.g. DRS)
                </label>
                <input
                  value={settings.referral_prefix || "DRS"}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      referral_prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-border-light rounded-lg"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Company Logo URL (or upload)
                </label>
                <div className="flex gap-2">
                  <input
                    placeholder="/images/logo-mark.png or uploaded URL"
                    value={settings.logo_url || ""}
                    onChange={(e) =>
                      setSettings({ ...settings, logo_url: e.target.value })
                    }
                    className="flex-1 px-3 py-2 text-xs border border-border-light rounded-lg"
                  />
                  <label className="inline-flex items-center gap-1 px-3 py-2 text-xs border border-border-light rounded-lg cursor-pointer hover:border-purple-brand">
                    <Upload size={12} /> Upload
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        try {
                          const fd = new FormData();
                          fd.append("file", f);
                          fd.append("subfolder", "branding");
                          fd.append("conflict_action", "rename");
                          const res = await apiFetch("/storage/drive/upload", { method: "POST", body: fd });
                          if (res?.url) {
                            setSettings((prev) => ({ ...prev, logo_url: res.url }));
                            notify("ok", "Logo uploaded — click Save Changes");
                          }
                        } catch (err: unknown) {
                          notify("err", err instanceof Error ? err.message : "Logo upload failed");
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
              <CurrencySelector
                symbol={settings.currency_symbol}
                code={settings.currency_code}
                onChange={(currency_symbol, currency_code) =>
                  setSettings({ ...settings, currency_symbol, currency_code })
                }
              />
            </div>
          </div>

          {/* Corporate Bank Transfer Vault */}
          <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
            <h4 className="text-sm font-semibold text-charcoal">
              Corporate Bank Transfer Accounts (Shown on Public Checkout)
            </h4>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                placeholder="Primary Bank Name"
                value={settings.bank_name || ""}
                onChange={(e) => setSettings({ ...settings, bank_name: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
              <input
                placeholder="Primary Account Name"
                value={settings.bank_account_name || ""}
                onChange={(e) => setSettings({ ...settings, bank_account_name: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
              <input
                placeholder="Primary Account Number"
                value={settings.bank_account_number || ""}
                onChange={(e) => setSettings({ ...settings, bank_account_number: e.target.value })}
                className="px-3 py-2 text-sm font-mono border border-border-light rounded-lg"
              />
              <input
                placeholder="Secondary Bank Name (optional)"
                value={settings.secondary_bank_name || ""}
                onChange={(e) => setSettings({ ...settings, secondary_bank_name: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
              <input
                placeholder="Secondary Account Name (optional)"
                value={settings.secondary_bank_account_name || ""}
                onChange={(e) => setSettings({ ...settings, secondary_bank_account_name: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
              <input
                placeholder="Secondary Account Number (optional)"
                value={settings.secondary_bank_account_number || ""}
                onChange={(e) => setSettings({ ...settings, secondary_bank_account_number: e.target.value })}
                className="px-3 py-2 text-sm font-mono border border-border-light rounded-lg"
              />
            </div>
          </div>

          {/* Official Letterhead Stationery */}
          <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
            <h4 className="text-sm font-semibold text-charcoal">
              Official Legal Letterhead Stationery
            </h4>
            <p className="text-xs text-charcoal-muted">
              Upload your existing company letterhead image (PNG/JPG) as either a top Header Banner or a full A4 page background, or use the built-in corporate stationery.
            </p>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Letterhead Mode
                </label>
                <select
                  value={settings.letterhead_mode || "none"}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      letterhead_mode: e.target.value as "none" | "header_banner" | "full_page_bg",
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="none">Built-in Corporate Letterhead (Logo + Address)</option>
                  <option value="header_banner">Uploaded Header Banner Image</option>
                  <option value="full_page_bg">Uploaded Full-Page A4 Stationery</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Letterhead Image URL (or Upload PNG/JPG)
                </label>
                <div className="flex gap-2">
                  <input
                    placeholder="https://... or /uploads/letterheads/..."
                    value={settings.letterhead_url || ""}
                    onChange={(e) => setSettings({ ...settings, letterhead_url: e.target.value })}
                    className="flex-1 px-3 py-2 text-xs border border-border-light rounded-lg"
                  />
                  <label className="inline-flex items-center gap-1 px-3 py-2 text-xs border border-border-light rounded-lg cursor-pointer hover:border-purple-brand">
                    <Upload size={12} /> Upload Letterhead
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        try {
                          const fd = new FormData();
                          fd.append("file", f);
                          fd.append("subfolder", "letterheads");
                          fd.append("conflict_action", "rename");
                          const res = await apiFetch("/storage/drive/upload", { method: "POST", body: fd });
                          if (res?.url) {
                            setSettings((prev) => ({
                              ...prev,
                              letterhead_url: res.url,
                              letterhead_mode: prev.letterhead_mode === "none" ? "header_banner" : prev.letterhead_mode,
                            }));
                            notify("ok", "Letterhead uploaded — click Save Changes");
                          }
                        } catch (err: unknown) {
                          notify("err", err instanceof Error ? err.message : "Letterhead upload failed");
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-charcoal">
                    Top Margin Padding (mm)
                  </label>
                  <span className="text-[11px] font-mono text-charcoal-muted">
                    {settings.letterhead_padding_top_mm ?? 28} mm
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={10}
                    max={80}
                    value={settings.letterhead_padding_top_mm ?? 28}
                    onChange={(e) =>
                      setSettings({ ...settings, letterhead_padding_top_mm: Number(e.target.value) })
                    }
                    className="flex-1 accent-purple-brand"
                  />
                  <input
                    type="number"
                    min={10}
                    max={80}
                    value={settings.letterhead_padding_top_mm ?? 28}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val)) {
                        setSettings({ ...settings, letterhead_padding_top_mm: Math.max(10, Math.min(80, val)) });
                      }
                    }}
                    className="w-16 px-2 py-1.5 text-xs font-mono border border-border-light rounded-lg"
                  />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-charcoal">
                    Bottom Margin Padding (mm)
                  </label>
                  <span className="text-[11px] font-mono text-charcoal-muted">
                    {settings.letterhead_padding_bottom_mm ?? 18} mm
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={10}
                    max={60}
                    value={settings.letterhead_padding_bottom_mm ?? 18}
                    onChange={(e) =>
                      setSettings({ ...settings, letterhead_padding_bottom_mm: Number(e.target.value) })
                    }
                    className="flex-1 accent-purple-brand"
                  />
                  <input
                    type="number"
                    min={10}
                    max={60}
                    value={settings.letterhead_padding_bottom_mm ?? 18}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val)) {
                        setSettings({ ...settings, letterhead_padding_bottom_mm: Math.max(10, Math.min(60, val)) });
                      }
                    }}
                    className="w-16 px-2 py-1.5 text-xs font-mono border border-border-light rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Footer Line (Optional)
                </label>
                <input
                  placeholder="RC No. 123456 · Registered Real Estate Developers"
                  value={settings.letterhead_footer_text || ""}
                  onChange={(e) => setSettings({ ...settings, letterhead_footer_text: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Header / Banner Alignment
                </label>
                <select
                  value={settings.letterhead_banner_align || "full"}
                  disabled={settings.letterhead_mode === "full_page_bg"}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      letterhead_banner_align: e.target.value as "left" | "center" | "right" | "full",
                    })
                  }
                  className="w-full px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas disabled:opacity-50"
                >
                  <option value="full">Full Width (Banner) / Classic Left (Built-in)</option>
                  <option value="left">Left Aligned</option>
                  <option value="center">Centered</option>
                  <option value="right">Right Aligned</option>
                </select>
              </div>
            </div>

            <LetterheadLivePreview
              companyName={settings.company_name}
              tagline={settings.tagline}
              contactEmail={settings.contact_email}
              contactPhone={settings.contact_phone}
              officeAddress={settings.office_address}
              logoUrl={settings.logo_url}
              primaryColor={settings.primary_color}
              accentColor={settings.accent_color}
              currencySymbol={settings.currency_symbol}
              letterheadMode={settings.letterhead_mode}
              letterheadUrl={settings.letterhead_url}
              bannerAlign={settings.letterhead_banner_align}
              paddingTopMm={settings.letterhead_padding_top_mm ?? 28}
              paddingBottomMm={settings.letterhead_padding_bottom_mm ?? 18}
              footerText={settings.letterhead_footer_text}
            />
          </div>

          {/* Email Header Logo & Optional Email Banner */}
          <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
            <h4 className="text-sm font-semibold text-charcoal">
              Outgoing Email Branding &amp; Optional Email Banner
            </h4>
            <p className="text-xs text-charcoal-muted">
              Every email automatically includes your company logo and brand colors. If you already have a designed email banner image (recommended width: 600–1200px PNG/JPG), upload it below.
            </p>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Email Header Style
                </label>
                <select
                  value={settings.email_banner_mode || "brand_header"}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      email_banner_mode: e.target.value as "brand_header" | "banner_only" | "banner_and_brand",
                    })
                  }
                  className="w-full px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                >
                  <option value="brand_header">Built-in Brand Header (Logo + Colors)</option>
                  <option value="banner_only">Uploaded Email Banner Only</option>
                  <option value="banner_and_brand">Brand Header + Email Banner</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Email Header Banner URL (Optional PNG/JPG)
                </label>
                <div className="flex gap-2">
                  <input
                    placeholder="https://... or /uploads/branding/..."
                    value={settings.email_banner_url || ""}
                    onChange={(e) => setSettings({ ...settings, email_banner_url: e.target.value })}
                    className="flex-1 px-3 py-2 text-xs border border-border-light rounded-lg"
                  />
                  <label className="inline-flex items-center gap-1 px-3 py-2 text-xs border border-border-light rounded-lg cursor-pointer hover:border-purple-brand">
                    <Upload size={12} /> Upload Banner
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        try {
                          const fd = new FormData();
                          fd.append("file", f);
                          fd.append("subfolder", "branding");
                          fd.append("conflict_action", "rename");
                          const res = await apiFetch("/storage/drive/upload", { method: "POST", body: fd });
                          if (res?.url) {
                            setSettings((prev) => ({
                              ...prev,
                              email_banner_url: res.url,
                              email_banner_mode: prev.email_banner_mode === "brand_header" ? "banner_only" : prev.email_banner_mode,
                            }));
                            notify("ok", "Email banner uploaded — click Save Changes");
                          }
                        } catch (err: unknown) {
                          notify("err", err instanceof Error ? err.message : "Banner upload failed");
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>

            <EmailHeaderLivePreview
              companyName={settings.company_name}
              tagline={settings.tagline}
              logoUrl={settings.logo_url}
              primaryColor={settings.primary_color}
              accentColor={settings.accent_color}
              emailBannerUrl={settings.email_banner_url}
              emailBannerMode={settings.email_banner_mode}
            />
          </div>

          {/* Default Company Commission Tiers */}
          <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-charcoal">
                  Company Default Commission Tiers (Can be overridden per Estate)
                </h4>
                <p className="text-xs text-charcoal-muted">
                  Leave empty for 0% default commission, or configure 1, 2, or 3+ tiers (e.g. 10% Realtor, 3% Upline 1, 2% Upline 2).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const list = settings.default_commission_tiers_json || [];
                  setSettings({
                    ...settings,
                    default_commission_tiers_json: [
                      ...list,
                      {
                        tier: list.length + 1,
                        label: list.length === 0 ? "Realtor" : `Upline ${list.length}`,
                        pct: list.length === 0 ? 10 : 2,
                      },
                    ],
                  });
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-purple-soft text-purple-brand rounded-lg"
              >
                <Plus size={12} /> Add Tier
              </button>
            </div>
            {(settings.default_commission_tiers_json || []).length === 0 ? (
              <p className="text-xs text-charcoal-faint italic">No default commission tiers (0% commission unless set per estate).</p>
            ) : (
              <div className="space-y-2">
                {(settings.default_commission_tiers_json || []).map((t, i) => (
                  <div key={i} className="grid grid-cols-12 gap-2 items-center">
                    <span className="col-span-2 text-xs font-mono text-charcoal-muted">Tier {i + 1}</span>
                    <input
                      value={t.label}
                      onChange={(e) => {
                        const next = [...(settings.default_commission_tiers_json || [])];
                        next[i] = { ...next[i], tier: i + 1, label: e.target.value };
                        setSettings({ ...settings, default_commission_tiers_json: next });
                      }}
                      placeholder="Label (e.g. Realtor)"
                      className="col-span-6 px-3 py-1.5 text-xs border border-border-light rounded-lg"
                    />
                    <div className="col-span-3 flex items-center gap-1">
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={100}
                        value={t.pct}
                        onChange={(e) => {
                          const next = [...(settings.default_commission_tiers_json || [])];
                          next[i] = { ...next[i], tier: i + 1, pct: Number(e.target.value) || 0 };
                          setSettings({ ...settings, default_commission_tiers_json: next });
                        }}
                        className="w-full px-2.5 py-1.5 text-xs border border-border-light rounded-lg"
                      />
                      <span className="text-xs text-charcoal-muted">%</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = (settings.default_commission_tiers_json || [])
                          .filter((_, idx) => idx !== i)
                          .map((item, idx) => ({ ...item, tier: idx + 1 }));
                        setSettings({ ...settings, default_commission_tiers_json: next });
                      }}
                      className="col-span-1 text-charcoal-faint hover:text-red-stat flex justify-center"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Custom Pages (like video scene10831) */}
      {activeTab === "pages" && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreatePage}
            className="bg-canvas rounded-xl border border-border-light p-5 space-y-3"
          >
            <h4 className="text-sm font-semibold text-charcoal flex items-center gap-2">
              <Plus size={14} /> Create Funnel / Info Page
            </h4>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Page Title (e.g. Site Inspection)"
                value={newPage.title}
                onChange={(e) =>
                  setNewPage({ ...newPage, title: e.target.value })
                }
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
              <input
                placeholder="Slug (e.g. site-inspection)"
                value={newPage.slug}
                onChange={(e) =>
                  setNewPage({ ...newPage, slug: e.target.value })
                }
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
            </div>
            <textarea
              rows={3}
              placeholder="HTML or text content..."
              value={newPage.content_html}
              onChange={(e) =>
                setNewPage({ ...newPage, content_html: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
            >
              Add Page
            </button>
          </form>

          <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-canvas-subtle border-b border-border-faint">
                <tr>
                  {["Title", "Slug", "Submissions", "Actions"].map((h) => (
                    <th
                      key={h}
                      className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-4 py-3"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pages.map((p) => (
                  <tr
                    key={p.id}
                    className="border-b border-border-faint last:border-0"
                  >
                    <td className="px-4 py-3 font-medium text-charcoal">
                      {p.title}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-purple-brand">
                      /pages/{p.slug}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {p.submissions?.length || 0} leads
                    </td>
                    <td className="px-4 py-3 flex items-center gap-3">
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(
                            `${window.location.origin}/register?source=${p.slug}`
                          );
                          setCopiedSlug(p.slug);
                          setTimeout(() => setCopiedSlug(""), 2000);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-purple-brand"
                      >
                        <Copy size={12} />{" "}
                        {copiedSlug === p.slug ? "Copied" : "Copy Link"}
                      </button>
                      <button
                        onClick={async () => {
                          if (!confirm(`Delete page "${p.title}"?`)) return;
                          try {
                            await apiFetch(`/cms/pages/${p.id}`, {
                              method: "DELETE",
                            });
                            notify("ok", `Deleted page "${p.title}"`);
                            await loadAll();
                          } catch (err: unknown) {
                            notify("err", err instanceof Error ? err.message : "Failed to delete page");
                          }
                        }}
                        className="text-charcoal-faint hover:text-red-stat"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "notifications" && (
        <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
          {[
            {
              key: "email_on_new_sale",
              label: "New Sale Email Notification",
              desc: "Send an email via Nodemailer when a new plot sale or receipt is recorded",
            },
            {
              key: "email_payment_reminder",
              label: "Debtor Installment Email Reminder",
              desc: "Send automated email reminders for upcoming or overdue installments",
            },
            {
              key: "email_agent_commission",
              label: "Agent Commission Email Alert",
              desc: "Notify marketers by email when commission is logged or settled",
            },
            {
              key: "email_birthday_greetings",
              label: "Birthday Email Greetings",
              desc: "Send personalized birthday wishes to registered clients",
            },
          ].map((item) => {
            const enabled = Boolean(settings.notification_prefs?.[item.key]);
            const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/cms/posts", {
        method: "POST",
        body: JSON.stringify({
          title: newPost.title,
          slug:
            newPost.slug ||
            newPost.title
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/(^-|-$)/g, ""),
          summary: newPost.summary,
          content_html: newPost.content_html,
          cover_image_url: newPost.cover_image_url || null,
          is_published: true,
        }),
      });
      notify("ok", "Blog article published");
      setNewPost({
        title: "",
        slug: "",
        summary: "",
        content_html: "",
        cover_image_url: "",
      });
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to publish article");
    }
  };

  return (
              <div
                key={item.key}
                className="flex items-center justify-between p-4 bg-canvas-subtle rounded-lg border border-border-faint"
              >
                <div>
                  <p className="text-sm font-medium text-charcoal">
                    {item.label}
                  </p>
                  <p className="text-xs text-charcoal-muted mt-0.5">
                    {item.desc}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={() =>
                    setSettings({
                      ...settings,
                      notification_prefs: {
                        ...settings.notification_prefs,
                        [item.key]: !enabled,
                      },
                    })
                  }
                  className="w-4 h-4 accent-purple-brand cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      )}

      {activeTab === "blog" && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreatePost}
            className="bg-canvas rounded-xl border border-border-light p-5 space-y-3"
          >
            <h4 className="text-sm font-semibold text-charcoal flex items-center gap-2">
              <Plus size={14} /> Publish Blog Article (SEO)
            </h4>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                required
                placeholder="Article Title *"
                value={newPost.title}
                onChange={(e) => setNewPost({ ...newPost, title: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
              <input
                placeholder="URL Slug (auto-generated if blank)"
                value={newPost.slug}
                onChange={(e) => setNewPost({ ...newPost, slug: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg font-mono"
              />
              <input
                placeholder="Cover Image URL (optional)"
                value={newPost.cover_image_url}
                onChange={(e) =>
                  setNewPost({ ...newPost, cover_image_url: e.target.value })
                }
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
            </div>
            <input
              placeholder="Short SEO Summary / Excerpt"
              value={newPost.summary}
              onChange={(e) => setNewPost({ ...newPost, summary: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <textarea
              required
              rows={4}
              placeholder="Full article content (supports HTML)..."
              value={newPost.content_html}
              onChange={(e) =>
                setNewPost({ ...newPost, content_html: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
            >
              Publish Article
            </button>
          </form>

          <div className="bg-canvas rounded-xl border border-border-light divide-y divide-border-faint">
            {posts.length === 0 ? (
              <p className="p-8 text-center text-sm text-charcoal-muted">
                No blog articles published yet.
              </p>
            ) : (
              posts.map((post) => (
                <div key={post.id} className="p-4 space-y-3">
                  {editingPost?.id === post.id ? (
                    <form onSubmit={handleUpdatePost} className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-purple-brand uppercase tracking-wide">
                          Editing Article
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingPost(null)}
                          className="text-xs text-charcoal-muted hover:text-charcoal inline-flex items-center gap-1"
                        >
                          <X size={13} /> Cancel
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-3 gap-3">
                        <input
                          required
                          placeholder="Article Title *"
                          value={editingPost.title}
                          onChange={(e) =>
                            setEditingPost({ ...editingPost, title: e.target.value })
                          }
                          className="px-3 py-2 text-sm border border-border-light rounded-lg"
                        />
                        <input
                          placeholder="URL Slug"
                          value={editingPost.slug}
                          onChange={(e) =>
                            setEditingPost({ ...editingPost, slug: e.target.value })
                          }
                          className="px-3 py-2 text-sm border border-border-light rounded-lg font-mono"
                        />
                        <input
                          placeholder="Cover Image URL (optional)"
                          value={editingPost.cover_image_url || ""}
                          onChange={(e) =>
                            setEditingPost({
                              ...editingPost,
                              cover_image_url: e.target.value,
                            })
                          }
                          className="px-3 py-2 text-sm border border-border-light rounded-lg"
                        />
                      </div>
                      <input
                        placeholder="Short SEO Summary / Excerpt"
                        value={editingPost.summary || ""}
                        onChange={(e) =>
                          setEditingPost({ ...editingPost, summary: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                      />
                      <textarea
                        required
                        rows={5}
                        placeholder="Full article content (supports HTML)..."
                        value={editingPost.content_html}
                        onChange={(e) =>
                          setEditingPost({
                            ...editingPost,
                            content_html: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-xs text-charcoal-muted cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingPost.is_published}
                            onChange={(e) =>
                              setEditingPost({
                                ...editingPost,
                                is_published: e.target.checked,
                              })
                            }
                            className="accent-purple-brand"
                          />
                          Published on public blog
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingPost(null)}
                            className="px-3 py-1.5 text-xs font-medium border border-border-light rounded-lg text-charcoal-muted hover:text-charcoal"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingPost}
                            className="px-4 py-1.5 text-xs font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg disabled:opacity-50"
                          >
                            {savingPost ? "Updating..." : "Save Article Changes"}
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-charcoal">
                          {post.title}
                        </p>
                        <p className="text-xs font-mono text-purple-brand">
                          /blog/{post.slug}
                        </p>
                        {post.summary && (
                          <p className="text-xs text-charcoal-muted mt-0.5">
                            {post.summary}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setEditingPost({ ...post })}
                          title="Edit article"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border border-border-light text-charcoal hover:border-purple-brand hover:text-purple-brand"
                        >
                          <Pencil size={12} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/cms/posts/${post.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ is_published: !post.is_published }),
                              });
                              await loadAll();
                            } catch (err: unknown) {
                              notify("err", err instanceof Error ? err.message : "Failed to update article status");
                            }
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${
                            post.is_published
                              ? "bg-green-stat/10 text-green-stat"
                              : "bg-canvas-subtle text-charcoal-muted"
                          }`}
                        >
                          {post.is_published ? "Published" : "Draft"}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm(`Delete article "${post.title}"?`)) return;
                            try {
                              await apiFetch(`/cms/posts/${post.id}`, {
                                method: "DELETE",
                              });
                              notify("ok", `Deleted article "${post.title}"`);
                              await loadAll();
                            } catch (err: unknown) {
                              notify("err", err instanceof Error ? err.message : "Failed to delete article");
                            }
                          }}
                          className="text-charcoal-faint hover:text-red-stat"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === "sliders-team" && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Hero Sliders */}
          <div className="bg-canvas rounded-xl border border-border-light p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-charcoal">
                Hero Image Sliders ({settings.sliders_json?.length || 0})
              </h4>
              <label className="flex items-center gap-2 text-xs text-charcoal-muted">
                <span>Slide Interval (sec):</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={settings.slider_interval_seconds ?? 6}
                  onChange={(e) => {
                    const val = Math.max(0, Math.min(60, Number(e.target.value) || 0));
                    setSettings((prev) => ({
                      ...prev,
                      slider_interval_seconds: val,
                    }));
                  }}
                  className="w-16 px-2 py-1 text-xs border border-border-light rounded-md text-charcoal bg-canvas"
                />
                <span className="text-[11px] text-charcoal-faint">(0 = manual only)</span>
              </label>
            </div>
            <div className="space-y-2">
              <input
                placeholder="Slide Title *"
                value={newSlider.title}
                onChange={(e) =>
                  setNewSlider({ ...newSlider, title: e.target.value })
                }
                className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
              />
              <input
                placeholder="Subtitle (optional)"
                value={newSlider.subtitle}
                onChange={(e) =>
                  setNewSlider({ ...newSlider, subtitle: e.target.value })
                }
                className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
              />
              <input
                placeholder="Image URL (e.g. /images/hero-estate.jpg)"
                value={newSlider.image_url}
                onChange={(e) =>
                  setNewSlider({ ...newSlider, image_url: e.target.value })
                }
                className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newSlider.title.trim() || !newSlider.image_url.trim()) return;
                  setSettings((prev) => ({
                    ...prev,
                    sliders_json: [...(prev.sliders_json || []), { ...newSlider }],
                  }));
                  setNewSlider({
                    title: "",
                    subtitle: "",
                    image_url: "/images/hero-estate.jpg",
                  });
                }}
                className="px-3 py-1.5 text-xs font-medium bg-purple-soft text-purple-brand rounded-lg"
              >
                + Add Slide (Click Save Changes Above)
              </button>
            </div>
            <div className="divide-y divide-border-faint">
              {(settings.sliders_json || []).map((sl, idx) => (
                <div key={idx} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-charcoal truncate">{sl.title}</p>
                    <p className="text-[11px] text-charcoal-faint truncate">{sl.image_url}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        sliders_json: (prev.sliders_json || []).filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-charcoal-faint hover:text-red-stat"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Management Team */}
          <div className="bg-canvas rounded-xl border border-border-light p-5 space-y-4">
            <h4 className="text-sm font-semibold text-charcoal">
              Management Team ({settings.management_json?.length || 0})
            </h4>
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Full Name *"
                  value={newLeader.name}
                  onChange={(e) =>
                    setNewLeader({ ...newLeader, name: e.target.value })
                  }
                  className="px-3 py-2 text-xs border border-border-light rounded-lg"
                />
                <input
                  placeholder="Title / Role (e.g. MD / CEO) *"
                  value={newLeader.role}
                  onChange={(e) =>
                    setNewLeader({ ...newLeader, role: e.target.value })
                  }
                  className="px-3 py-2 text-xs border border-border-light rounded-lg"
                />
              </div>
              <input
                placeholder="Photo URL (optional)"
                value={newLeader.image_url}
                onChange={(e) =>
                  setNewLeader({ ...newLeader, image_url: e.target.value })
                }
                className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
              />
              <textarea
                rows={2}
                placeholder="Short executive bio..."
                value={newLeader.bio}
                onChange={(e) =>
                  setNewLeader({ ...newLeader, bio: e.target.value })
                }
                className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newLeader.name.trim() || !newLeader.role.trim()) return;
                  setSettings((prev) => ({
                    ...prev,
                    management_json: [...(prev.management_json || []), { ...newLeader }],
                  }));
                  setNewLeader({ name: "", role: "", bio: "", image_url: "" });
                }}
                className="px-3 py-1.5 text-xs font-medium bg-purple-soft text-purple-brand rounded-lg"
              >
                + Add Executive (Click Save Changes Above)
              </button>
            </div>
            <div className="divide-y divide-border-faint">
              {(settings.management_json || []).map((m, idx) => (
                <div key={idx} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-charcoal truncate">{m.name}</p>
                    <p className="text-[11px] text-purple-brand truncate">{m.role}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        management_json: (prev.management_json || []).filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-charcoal-faint hover:text-red-stat"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "storage" && (
        <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border-faint">
            <div>
              <h3 className="text-base font-semibold text-charcoal">
                Google Drive Storage Integration
              </h3>
              <p className="text-xs text-charcoal-muted mt-0.5">
                Uploads (payment receipts, estate photos, SVG master plans) route directly to Google Drive and stream back securely through the portal.
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-medium ${
                driveStatus.gdrive_configured
                  ? "bg-green-stat/10 text-green-stat"
                  : "bg-amber-stat/10 text-amber-stat"
              }`}
            >
              {driveStatus.gdrive_configured
                ? "Google Drive Connected"
                : "Local Uploads Fallback Active"}
            </span>
          </div>

          {driveStatus.note && (
            <div className="p-4 rounded-xl bg-amber-stat/10 border border-amber-stat/30 text-xs space-y-1.5 text-charcoal">
              <p className="font-semibold text-amber-stat">
                Google Drive Upload Note ({driveStatus.auth_mode === "service_account" ? "Service Account Mode" : ""})
              </p>
              <p className="text-charcoal-muted leading-relaxed">
                {driveStatus.note}
              </p>
              <p className="text-charcoal-muted">
                To upload directly into personal Google Drive, add{" "}
                <code>GOOGLE_DRIVE_CLIENT_ID</code>,{" "}
                <code>GOOGLE_DRIVE_CLIENT_SECRET</code>, and{" "}
                <code>GOOGLE_DRIVE_REFRESH_TOKEN</code> to <code>backend/.env</code> (or use a Workspace Shared Drive ID). Meanwhile, uploads safely save to local storage below so nothing is lost.
              </p>
            </div>
          )}

          {storageWarning && (
            <div className="p-3.5 rounded-xl bg-amber-stat/10 border border-amber-stat/30 text-xs text-amber-stat">
              <strong>Saved Locally Instead of Google Drive:</strong> {storageWarning}
            </div>
          )}

          {!driveStatus.gdrive_configured && (
            <div className="p-4 rounded-xl bg-canvas-subtle border border-border-light text-xs space-y-1.5 text-charcoal-muted">
              <p className="font-semibold text-charcoal">
                To activate direct Google Drive storage in <code>backend/.env</code>:
              </p>
              <p>
                1. For personal My Drive: add OAuth credentials (<code>GOOGLE_DRIVE_CLIENT_ID</code>, <code>GOOGLE_DRIVE_CLIENT_SECRET</code>, <code>GOOGLE_DRIVE_REFRESH_TOKEN</code>) + <code>GOOGLE_DRIVE_FOLDER_ID</code>.
              </p>
              <p>
                2. Or for Google Workspace Shared Drives: share the Shared Drive with a Service Account and set <code>GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE</code> + <code>GOOGLE_DRIVE_FOLDER_ID</code>.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-charcoal">
              Stored Files — Google Drive &amp; Local ({driveFiles.length})
            </h4>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg cursor-pointer hover:bg-purple-deep">
              <Upload size={13} />
              {uploadingDrive ? "Uploading..." : "Upload File"}
              <input
                type="file"
                className="hidden"
                onClick={(e) => {
                  (e.target as HTMLInputElement).value = "";
                }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleStorageFileSelect(f);
                }}
              />
            </label>
          </div>

          {/* Duplicate File Side-by-Side Comparison & Choice Modal */}
          {conflictPending && (
            <div className="p-5 rounded-xl border-2 border-amber-stat/40 bg-amber-stat/5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h4 className="text-sm font-semibold text-charcoal">
                    File Already Exists — Compare Both Before Continuing
                  </h4>
                  <p className="text-xs text-charcoal-muted mt-0.5">
                    A file named <strong>{conflictPending.existing_file.name}</strong> already exists in{" "}
                    <strong>
                      {conflictPending.location === "google_drive" ? "Google Drive" : "Local Storage"}
                    </strong>
                    . Renaming to keep both is safer so existing documents aren&apos;t misplaced.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (conflictPending.previewUrl) URL.revokeObjectURL(conflictPending.previewUrl);
                    setConflictPending(null);
                  }}
                  className="text-xs text-charcoal-muted hover:text-charcoal"
                >
                  Cancel
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                {/* Existing File Card */}
                <div className="p-4 rounded-xl bg-canvas border border-border-light space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-faint">
                      Existing File
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-soft text-purple-brand font-medium">
                      {conflictPending.location === "google_drive" ? "Google Drive" : "Local"}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-charcoal break-all">
                    {conflictPending.existing_file.name}
                  </p>
                  <p className="text-[11px] text-charcoal-muted">
                    Size: {(conflictPending.existing_file.size / 1024).toFixed(1)} KB ·{" "}
                    {conflictPending.existing_file.mimeType}
                  </p>
                  {conflictPending.existing_file.mimeType?.startsWith("image/") && (
                    <div className="rounded-lg overflow-hidden border border-border-faint bg-canvas-subtle max-h-36 flex items-center justify-center p-1">
                      <img
                        src={conflictPending.existing_file.view_url}
                        alt={conflictPending.existing_file.name}
                        className="max-h-32 object-contain"
                      />
                    </div>
                  )}
                  <a
                    href={conflictPending.existing_file.view_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-purple-brand hover:underline"
                  >
                    Open / View Existing File <ExternalLink size={12} />
                  </a>
                </div>

                {/* New Incoming File Card */}
                <div className="p-4 rounded-xl bg-canvas border border-border-light space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-faint">
                      New File You Selected
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-stat/10 text-green-stat font-medium">
                      New Upload
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-charcoal break-all">
                    {conflictPending.file.name}
                  </p>
                  <p className="text-[11px] text-charcoal-muted">
                    Size: {(conflictPending.file.size / 1024).toFixed(1)} KB ·{" "}
                    {conflictPending.file.type || "Unknown type"}
                  </p>
                  {conflictPending.previewUrl && (
                    <div className="rounded-lg overflow-hidden border border-border-faint bg-canvas-subtle max-h-36 flex items-center justify-center p-1">
                      <img
                        src={conflictPending.previewUrl}
                        alt={conflictPending.file.name}
                        className="max-h-32 object-contain"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-medium text-charcoal">
                  New filename (recommended — keeps both files safely):
                </label>
                <input
                  value={conflictPending.renameInput}
                  onChange={(e) =>
                    setConflictPending({ ...conflictPending, renameInput: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={uploadingDrive}
                  onClick={() =>
                    executeStorageUpload(
                      conflictPending.file,
                      "rename",
                      conflictPending.renameInput
                    )
                  }
                  className="px-4 py-2 text-xs font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg disabled:opacity-50"
                >
                  Rename &amp; Keep Both (Safer)
                </button>
                <button
                  type="button"
                  disabled={uploadingDrive}
                  onClick={() => executeStorageUpload(conflictPending.file, "overwrite")}
                  className="px-4 py-2 text-xs font-medium bg-red-stat hover:opacity-90 text-white rounded-lg disabled:opacity-50"
                >
                  Overwrite Existing File
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (conflictPending.previewUrl) URL.revokeObjectURL(conflictPending.previewUrl);
                    setConflictPending(null);
                  }}
                  className="px-4 py-2 text-xs font-medium border border-border-light rounded-lg bg-canvas"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {driveFiles.length === 0 ? (
            <p className="text-xs text-charcoal-muted py-6 text-center border border-dashed border-border-light rounded-xl">
              {driveStatus.gdrive_configured
                ? "No files in your Google Drive or local uploads folders yet."
                : "Configure Google Drive credentials in backend/.env or upload files locally here."}
            </p>
          ) : (
            <div className="divide-y divide-border-faint border border-border-faint rounded-xl overflow-hidden">
              {driveFiles.map((df) => (
                <div
                  key={df.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-canvas-subtle"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-charcoal truncate">
                        {df.name}
                      </p>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${
                          df.storage === "local"
                            ? "bg-amber-stat/10 text-amber-stat"
                            : "bg-green-stat/10 text-green-stat"
                        }`}
                      >
                        {df.storage === "local" ? "Local" : "Google Drive"}
                      </span>
                    </div>
                    <p className="text-charcoal-faint mt-0.5">
                      Folder: {df.folder || "root"} · {df.mimeType}
                    </p>
                  </div>
                  <a
                    href={df.proxy_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-purple-brand font-medium hover:underline flex-shrink-0"
                  >
                    Read / View <ExternalLink size={12} />
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const CURRENCY_PRESETS = [
  { code: "NGN", symbol: "₦", label: "NGN (₦) — Nigerian Naira" },
  { code: "USD", symbol: "$", label: "USD ($) — US Dollar" },
  { code: "GBP", symbol: "£", label: "GBP (£) — British Pound" },
  { code: "EUR", symbol: "€", label: "EUR (€) — Euro" },
  { code: "GHS", symbol: "₵", label: "GHS (₵) — Ghanaian Cedi" },
  { code: "KES", symbol: "KSh", label: "KES (KSh) — Kenyan Shilling" },
  { code: "ZAR", symbol: "R", label: "ZAR (R) — South African Rand" },
  { code: "CAD", symbol: "C$", label: "CAD (C$) — Canadian Dollar" },
  { code: "AED", symbol: "AED", label: "AED — UAE Dirham" },
] as const;

function CurrencySelector({
  symbol,
  code,
  onChange,
}: {
  symbol?: string | null;
  code?: string | null;
  onChange: (symbol: string, code: string) => void;
}) {
  const currentCode = (code || "NGN").toUpperCase();
  const matchedPreset = CURRENCY_PRESETS.find(
    (c) => c.code === currentCode && (!symbol || c.symbol === symbol)
  );
  const [customMode, setCustomMode] = useState(false);
  const selectValue = customMode || !matchedPreset ? "CUSTOM" : matchedPreset.code;

  return (
    <div className="space-y-2">
      <div>
        <label className="block text-xs font-medium text-charcoal mb-1">
          Display Currency
        </label>
        <select
          value={selectValue}
          onChange={(e) => {
            const val = e.target.value;
            if (val === "CUSTOM") {
              setCustomMode(true);
              return;
            }
            setCustomMode(false);
            const preset = CURRENCY_PRESETS.find((c) => c.code === val);
            if (preset) {
              onChange(preset.symbol, preset.code);
            }
          }}
          className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
        >
          {CURRENCY_PRESETS.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
          <option value="CUSTOM">Custom Currency Symbol &amp; Code...</option>
        </select>
      </div>
      {selectValue === "CUSTOM" && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-medium text-charcoal-muted mb-0.5">
              Symbol
            </label>
            <input
              value={symbol || ""}
              placeholder="₦"
              onChange={(e) => onChange(e.target.value, currentCode)}
              className="w-full px-2.5 py-1.5 text-xs border border-border-light rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-charcoal-muted mb-0.5">
              Code
            </label>
            <input
              value={currentCode}
              placeholder="NGN"
              onChange={(e) => onChange(symbol || "₦", e.target.value.toUpperCase().slice(0, 8))}
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-border-light rounded-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function isSafePreviewUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return null;
}

function LetterheadLivePreview({
  companyName,
  tagline,
  contactEmail,
  contactPhone,
  officeAddress,
  logoUrl,
  primaryColor,
  accentColor,
  currencySymbol,
  letterheadMode,
  letterheadUrl,
  bannerAlign,
  paddingTopMm,
  paddingBottomMm,
  footerText,
}: {
  companyName?: string | null;
  tagline?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  officeAddress?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  currencySymbol?: string | null;
  letterheadMode?: "none" | "header_banner" | "full_page_bg" | string | null;
  letterheadUrl?: string | null;
  bannerAlign?: "left" | "center" | "right" | "full" | string | null;
  paddingTopMm: number;
  paddingBottomMm: number;
  footerText?: string | null;
}) {
  const [showGuides, setShowGuides] = useState(true);
  const company = companyName || "De Reality Spec Ltd.";
  const primary = primaryColor || "#003366";
  const accent = accentColor || "#DC2626";
  const currency = currencySymbol || "₦";
  const mode = letterheadMode || "none";
  const align = bannerAlign || "full";
  const safeLh = isSafePreviewUrl(letterheadUrl);
  const safeLogo = isSafePreviewUrl(logoUrl) || "/images/logo-mark.png";
  const isPdfLh = Boolean(safeLh && safeLh.toLowerCase().endsWith(".pdf"));
  const topPct = (Math.max(10, Math.min(80, paddingTopMm)) / 297) * 100;
  const bottomPct = (Math.max(10, Math.min(60, paddingBottomMm)) / 297) * 100;
  const sidePct = (18 / 210) * 100;
  const footerNote =
    footerText || `${company} • ${officeAddress || "Corporate Head Office"} • ${contactPhone || "+234 700 000 0000"}`;

  return (
    <div className="pt-3 border-t border-border-light space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h5 className="text-xs font-semibold text-charcoal">
            Live A4 Letterhead &amp; Margin Preview
          </h5>
          <p className="text-[11px] text-charcoal-muted">
            Proportional A4 preview (210 × 297 mm). Margins save to the database when you click Save Changes.
          </p>
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs text-charcoal-muted cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showGuides}
            onChange={(e) => setShowGuides(e.target.checked)}
            className="rounded border-border-light accent-purple-brand"
          />
          Show margin guides
        </label>
      </div>

      <div className="bg-surface rounded-xl p-4 flex justify-center overflow-x-auto">
        <div
          className="relative w-full max-w-[460px] bg-white text-gray-900 shadow-lg border border-gray-200 rounded overflow-hidden select-none"
          style={{
            aspectRatio: "210 / 297",
            backgroundImage:
              mode === "full_page_bg" && safeLh && !isPdfLh ? `url("${safeLh}")` : undefined,
            backgroundSize: "100% 100%",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "top center",
          }}
        >
          {/* Top/Bottom margin guide overlays */}
          {showGuides && (
            <>
              <div
                style={{ height: `${topPct}%` }}
                className="pointer-events-none absolute top-0 inset-x-0 bg-purple-brand/10 border-b border-dashed border-purple-brand/70 z-10 flex items-end justify-end px-2 pb-0.5"
              >
                <span className="text-[9px] font-mono font-semibold text-purple-brand bg-white/85 px-1.5 rounded">
                  Top margin: {paddingTopMm}mm
                </span>
              </div>
              <div
                style={{ height: `${bottomPct}%` }}
                className="pointer-events-none absolute bottom-0 inset-x-0 bg-purple-brand/10 border-t border-dashed border-purple-brand/70 z-10 flex items-start justify-end px-2 pt-0.5"
              >
                <span className="text-[9px] font-mono font-semibold text-purple-brand bg-white/85 px-1.5 rounded">
                  Bottom margin: {paddingBottomMm}mm
                </span>
              </div>
            </>
          )}

          {/* Paged content frame matching backend render_letter_with_stationery */}
          <div
            className="relative h-full w-full flex flex-col justify-between text-[9px] sm:text-[10px] leading-relaxed"
            style={{
              paddingTop: `${topPct}%`,
              paddingBottom: `${bottomPct}%`,
              paddingLeft: `${sidePct}%`,
              paddingRight: `${sidePct}%`,
            }}
          >
            <div>
              {mode === "header_banner" && safeLh && !isPdfLh && (
                <div
                  className="mb-2.5 pb-1.5"
                  style={{ borderBottom: `2px solid ${primary}` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={safeLh}
                    alt={`${company} Letterhead`}
                    className={
                      align === "left"
                        ? "max-w-[65%] w-auto max-h-14 object-contain block mr-auto"
                        : align === "center"
                        ? "max-w-[65%] w-auto max-h-14 object-contain block mx-auto"
                        : align === "right"
                        ? "max-w-[65%] w-auto max-h-14 object-contain block ml-auto"
                        : "w-full max-h-14 object-contain block"
                    }
                  />
                </div>
              )}

              {mode === "none" && align === "center" && (
                <div
                  className="text-center pb-2 mb-2.5"
                  style={{ borderBottom: `2.5px solid ${primary}` }}
                >
                  <div className="flex justify-center mb-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={safeLogo}
                      alt={company}
                      className="h-7 w-auto object-contain"
                    />
                  </div>
                  <div className="font-bold text-[11px] truncate" style={{ color: primary }}>
                    {company}
                  </div>
                  {tagline && (
                    <div className="text-[8px] text-gray-500 truncate">{tagline}</div>
                  )}
                  <div className="text-[7px] text-gray-600 mt-1 truncate">
                    {[officeAddress, contactPhone, contactEmail].filter(Boolean).join(" • ")}
                  </div>
                </div>
              )}

              {mode === "none" && align === "right" && (
                <div
                  className="flex items-center justify-between gap-2 pb-2 mb-2.5"
                  style={{ borderBottom: `2.5px solid ${primary}` }}
                >
                  <div
                    className="text-left text-[7.5px] leading-tight text-gray-600 pr-2 flex-shrink-0 max-w-[42%]"
                    style={{ borderRight: `2px solid ${accent}` }}
                  >
                    {officeAddress && <div className="truncate">{officeAddress}</div>}
                    {contactPhone && <div>{contactPhone}</div>}
                    {contactEmail && <div className="truncate">{contactEmail}</div>}
                  </div>
                  <div className="flex items-center gap-2 min-w-0 text-right">
                    <div className="min-w-0">
                      <div className="font-bold text-[11px] truncate" style={{ color: primary }}>
                        {company}
                      </div>
                      {tagline && (
                        <div className="text-[8px] text-gray-500 truncate">{tagline}</div>
                      )}
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={safeLogo}
                      alt={company}
                      className="h-7 w-auto object-contain flex-shrink-0"
                    />
                  </div>
                </div>
              )}

              {mode === "none" && align !== "center" && align !== "right" && (
                <div
                  className="flex items-center justify-between gap-2 pb-2 mb-2.5"
                  style={{ borderBottom: `2.5px solid ${primary}` }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={safeLogo}
                      alt={company}
                      className="h-7 w-auto object-contain flex-shrink-0"
                    />
                    <div className="min-w-0">
                      <div
                        className="font-bold text-[11px] truncate"
                        style={{ color: primary }}
                      >
                        {company}
                      </div>
                      {tagline && (
                        <div className="text-[8px] text-gray-500 truncate">{tagline}</div>
                      )}
                    </div>
                  </div>
                  <div
                    className="text-right text-[7.5px] leading-tight text-gray-600 pl-2 flex-shrink-0 max-w-[42%]"
                    style={{ borderLeft: `2px solid ${accent}` }}
                  >
                    {officeAddress && <div className="truncate">{officeAddress}</div>}
                    {contactPhone && <div>{contactPhone}</div>}
                    {contactEmail && <div className="truncate">{contactEmail}</div>}
                  </div>
                </div>
              )}

              {mode !== "none" && (!safeLh || isPdfLh) && (
                <div className="mb-2 px-2 py-1.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[8.5px]">
                  {isPdfLh
                    ? "PDF letterhead selected — upload a PNG or JPG image for inline live preview & print background."
                    : "Upload a PNG or JPG letterhead above (or paste a URL) to preview your custom stationery."}
                </div>
              )}

              <div className="flex justify-between items-center text-[8px] text-gray-600 border-b border-gray-200 pb-1 mb-2">
                <span>
                  <strong>Our Ref:</strong> DRS/ALLOC/2026/001
                </span>
                <span>
                  <strong>Date:</strong> {new Date().toLocaleDateString()}
                </span>
              </div>

              <div className="space-y-1.5 text-gray-800">
                <p className="font-bold text-[10px]" style={{ color: primary }}>
                  PROVISIONAL LETTER OF ALLOCATION
                </p>
                <p>
                  Dear <strong>Adebayo Johnson</strong>,
                </p>
                <p className="text-[8.5px] text-gray-700">
                  Following confirmation of your payment of{" "}
                  <strong>{currency}15,000,000</strong>, we are pleased to formally
                  allocate <strong>Plot A12 (500 SQM)</strong> at{" "}
                  <strong>Royal Garden Estate</strong> to you in line with our deed
                  covenants and estate master plan.
                </p>
                <div className="pt-2 flex justify-between text-[8px] text-gray-600">
                  <div>
                    <div className="w-20 border-b border-gray-400 mb-0.5 h-3" />
                    <span className="font-semibold">Managing Director</span>
                  </div>
                  <div className="text-right">
                    <div className="w-20 border-b border-gray-400 mb-0.5 h-3 ml-auto" />
                    <span className="font-semibold">Client Acceptance</span>
                  </div>
                </div>
              </div>
            </div>

            {mode !== "full_page_bg" && (
              <div
                className="pt-1.5 text-[7.5px] text-gray-500 flex justify-between items-center gap-2"
                style={{ borderTop: `1.5px solid ${primary}` }}
              >
                <span className="truncate">{footerNote}</span>
                <span className="font-semibold flex-shrink-0" style={{ color: primary }}>
                  Official Document
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function EmailHeaderLivePreview({
  companyName,
  tagline,
  logoUrl,
  primaryColor,
  accentColor,
  emailBannerUrl,
  emailBannerMode,
}: {
  companyName?: string | null;
  tagline?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  emailBannerUrl?: string | null;
  emailBannerMode?: "brand_header" | "banner_only" | "banner_and_brand" | string | null;
}) {
  const company = companyName || "De Reality Spec Ltd.";
  const primary = primaryColor || "#003366";
  const accent = accentColor || "#DC2626";
  const safeLogo = isSafePreviewUrl(logoUrl) || "/images/logo-mark.png";
  const safeBanner = isSafePreviewUrl(emailBannerUrl);
  const mode = emailBannerMode || "brand_header";
  const showBanner = Boolean(safeBanner && (mode === "banner_only" || mode === "banner_and_brand"));
  const showBrandBar = !showBanner || mode === "banner_and_brand";

  return (
    <div className="pt-3 border-t border-border-light space-y-2.5">
      <div>
        <h5 className="text-xs font-semibold text-charcoal">
          Live Email Header Preview
        </h5>
        <p className="text-[11px] text-charcoal-muted">
          Preview of how automated notifications and manual CRM emails appear in client inboxes.
        </p>
      </div>

      <div className="bg-surface rounded-xl p-4 flex justify-center">
        <div className="w-full max-w-[460px] bg-white text-gray-900 rounded-xl overflow-hidden border border-gray-200 shadow-sm">
          {showBrandBar && (
            <div
              className="px-5 py-4"
              style={{
                backgroundColor: primary,
                borderBottom: showBanner ? undefined : `3px solid ${accent}`,
              }}
            >
              <div className="inline-block bg-white px-2.5 py-1 rounded-md mb-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={safeLogo}
                  alt={company}
                  className="h-7 w-auto object-contain block"
                />
              </div>
              <div className="text-sm font-bold text-white">{company}</div>
              {tagline && (
                <div className="text-[11px] text-white/80 mt-0.5">{tagline}</div>
              )}
            </div>
          )}

          {showBanner && safeBanner && (
            <div style={{ borderBottom: `3px solid ${accent}` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={safeBanner}
                alt={`${company} Email Banner`}
                className="w-full max-h-36 object-cover block"
              />
            </div>
          )}

          {mode !== "brand_header" && !safeBanner && (
            <div className="mx-5 mt-3 px-2.5 py-1.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
              Upload an email banner image above to preview it (showing built-in brand header as fallback).
            </div>
          )}

          <div className="px-5 py-4 space-y-2 text-xs text-gray-700">
            <span
              className="inline-block px-2 py-0.5 rounded-full bg-gray-100 text-[10px] font-bold uppercase tracking-wider"
              style={{ color: primary }}
            >
              Official Communication
            </span>
            <p className="leading-relaxed">
              Dear <strong>Client</strong>, thank you for choosing <strong>{company}</strong>. Your updates and documentation appear cleanly below your branded header.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
