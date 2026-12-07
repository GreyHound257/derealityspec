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
} from "lucide-react";
import { apiFetch } from "@/lib/api";

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  folder?: string;
  proxy_url: string;
  webViewLink?: string;
}

interface CmsPage {
  id: string;
  title: string;
  slug: string;
  content_html: string;
  is_published: boolean;
  submissions: { name: string; email: string; submitted_at: string }[];
}

export default function CMSSetup() {
  const [activeTab, setActiveTab] = useState<
    "general" | "pages" | "notifications" | "storage"
  >("general");
  const [driveStatus, setDriveStatus] = useState<{
    mode: string;
    gdrive_configured: boolean;
    folder_id?: string | null;
  }>({ mode: "local", gdrive_configured: false });
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [settings, setSettings] = useState({
    company_name: "De Reality Spec Ltd.",
    tagline: "Real Estate | Investment | Property Development",
    contact_email: "invest@derealityspec.com",
    contact_phone: "+234 801 234 5678",
    office_address: "14 Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
    hero_title: "Secure Your Land Today",
    hero_subtitle: "",
    about_html: "",
    notification_prefs: {
      email_on_new_sale: true,
      email_payment_reminder: true,
      email_agent_commission: true,
      email_birthday_greetings: true,
    } as Record<string, boolean>,
  });
  const [pages, setPages] = useState<CmsPage[]>([]);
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
    setTimeout(() => setMsg(null), 4000);
  };

  const loadAll = async () => {
    try {
      const [s, p, st, df] = await Promise.all([
        apiFetch("/cms/settings"),
        apiFetch("/cms/pages"),
        apiFetch("/storage/status"),
        apiFetch("/storage/drive/files"),
      ]);
      if (s) setSettings((prev) => ({ ...prev, ...s }));
      setPages(p || []);
      if (st) setDriveStatus(st);
      if (df?.files) setDriveFiles(df.files);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveSettings = async () => {
    try {
      await apiFetch("/cms/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      notify("ok", "Website & CMS settings saved to database");
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Save failed");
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

  return (
    <div className="max-w-5xl mx-auto space-y-5">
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
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg"
        >
          <Save size={14} /> Save Changes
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

      <div className="flex gap-2 border-b border-border-light">
        {[
          { id: "general", label: "Company & Hero Copy", icon: Globe },
          { id: "pages", label: `Custom Pages (${pages.length})`, icon: FileText },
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

          {!driveStatus.gdrive_configured && (
            <div className="p-4 rounded-xl bg-canvas-subtle border border-border-light text-xs space-y-1.5 text-charcoal-muted">
              <p className="font-semibold text-charcoal">
                To activate direct Google Drive storage in <code>backend/.env</code>:
              </p>
              <p>
                1. Create a Google Cloud Service Account with the <strong>Google Drive API</strong> enabled and download its JSON key file.
              </p>
              <p>
                2. Share your target Google Drive folder with the service account&apos;s <code>client_email</code> as <strong>Editor</strong>.
              </p>
              <p>
                3. Add <code>GOOGLE_DRIVE_FOLDER_ID=&lt;folder_id&gt;</code> and <code>GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE=&lt;path_to_json&gt;</code> (or <code>GOOGLE_DRIVE_CREDENTIALS_JSON</code>) to <code>backend/.env</code> and restart FastAPI.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-charcoal">
              Drive Folder Contents ({driveFiles.length})
            </h4>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg cursor-pointer hover:bg-purple-deep">
              <Upload size={13} />
              {uploadingDrive ? "Uploading..." : "Upload File"}
              <input
                type="file"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setUploadingDrive(true);
                  const fd = new FormData();
                  fd.append("file", f);
                  try {
                    await apiFetch("/storage/drive/upload", {
                      method: "POST",
                      body: fd,
                    });
                    notify("ok", `Uploaded "${f.name}"`);
                    await loadAll();
                  } catch (err: unknown) {
                    notify(
                      "err",
                      err instanceof Error ? err.message : "Upload failed"
                    );
                  } finally {
                    setUploadingDrive(false);
                  }
                }}
              />
            </label>
          </div>

          {driveFiles.length === 0 ? (
            <p className="text-xs text-charcoal-muted py-6 text-center border border-dashed border-border-light rounded-xl">
              {driveStatus.gdrive_configured
                ? "No files in your Google Drive folder yet."
                : "Configure Google Drive credentials in backend/.env to browse & read Drive files here."}
            </p>
          ) : (
            <div className="divide-y divide-border-faint border border-border-faint rounded-xl overflow-hidden">
              {driveFiles.map((df) => (
                <div
                  key={df.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-canvas-subtle"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-charcoal truncate">
                      {df.name}
                    </p>
                    <p className="text-charcoal-faint">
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
