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
};

export default function CMSSetup() {
  const [activeTab, setActiveTab] = useState<
    "general" | "pages" | "blog" | "sliders-team" | "notifications" | "storage"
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
                          await apiFetch(`/cms/pages/${p.id}`, {
                            method: "DELETE",
                          });
                          loadAll();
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
                            await apiFetch(`/cms/posts/${post.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ is_published: !post.is_published }),
                            });
                            loadAll();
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
                            await apiFetch(`/cms/posts/${post.id}`, {
                              method: "DELETE",
                            });
                            loadAll();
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
