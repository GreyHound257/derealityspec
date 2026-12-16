"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  Plus,
  ExternalLink,
  Copy,
  Check,
  Users,
  Trash2,
  Pencil,
  Mail,
  X,
  Download,
  CheckCircle2,
  XCircle,
  Palette,
  Send,
  HardDrive,
  Upload,
  UserPlus,
  Link2,
} from "lucide-react";
import { apiFetch, BACKEND_ORIGIN } from "@/lib/api";
import { fmtNgn, fmtDate, downloadCsv } from "@/lib/format";
import RichTextEditor from "@/components/portal/RichTextEditor";
import {
  EVENT_THEME_PRESETS,
  type EventCampaignItem,
  type EventHighlight,
} from "@/lib/eventThemes";

interface RegistrationRow {
  id: string;
  event_id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  occupation?: string | null;
  heard_from?: string | null;
  referral_code_used?: string | null;
  referrer_display?: string | null;
  referred_by_text?: string | null;
  payment_status: "free" | "pending" | "verified" | "rejected" | "cancelled";
  amount_paid: number;
  proof_receipts_json: { url: string; amount?: number; reference?: string }[];
  verified_at?: string | null;
  notes?: string | null;
  created_at?: string | null;
}

interface DriveAssetFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  storage?: "google_drive" | "local";
  proxy_url: string;
}

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DEFAULT_HIGHLIGHTS: EventHighlight[] = [
  { icon: "📈", title: "High-Yield Land Banking", description: "Discover verified high-growth corridors." },
  { icon: "🛡️", title: "Title & Risk Protection", description: "Survey-backed documentation & transparent allocation." },
  { icon: "🤝", title: "Flexible Payment Plans", description: "Outright or milestone-friendly deposit options." },
];

const EMPTY_FORM = {
  title: "",
  slug: "",
  entry_type: "event" as "event" | "campaign",
  layout_preset: "webinar" as "webinar" | "campaign",
  theme_preset: "drs_purple" as "drs_purple" | "navy_cyan" | "crimson_promo" | "custom",
  accent_color: "#003366",
  surface_mode: "light" as "light" | "dark",
  badge_text: "EXCLUSIVE WEBINAR",
  event_date_label: "",
  countdown_at: "",
  show_countdown: false,
  headline: "",
  subtitle: "",
  cover_image_url: "",
  highlights_json: DEFAULT_HIGHLIGHTS,
  is_paid: false,
  ticket_price: 0,
  max_slots: "",
  whatsapp_group_url: "",
  meeting_url: "",
  brochure_url: "",
  auto_email_enabled: true,
  email_subject: "",
  email_body_html: "",
  require_occupation: true,
  require_heard_from: true,
  enable_referral_step: true,
  show_on_website: true,
  is_published: true,
};

export default function EventsManager() {
  const [events, setEvents] = useState<EventCampaignItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"list" | "editor" | "attendees">("list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [selectedEvent, setSelectedEvent] = useState<EventCampaignItem | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "free" | "pending" | "verified" | "rejected" | "cancelled"
  >("all");
  const [loadingRegs, setLoadingRegs] = useState(false);

  const [drivePickerTarget, setDrivePickerTarget] = useState<"cover_image_url" | "brochure_url" | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveAssetFile[]>([]);
  const [driveSearch, setDriveSearch] = useState("");
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<"cover_image_url" | "brochure_url" | null>(null);

  const [editingReg, setEditingReg] = useState<RegistrationRow | null>(null);
  const [addRegOpen, setAddRegOpen] = useState(false);
  const [newReg, setNewReg] = useState({
    full_name: "",
    email: "",
    phone: "",
    occupation: "",
    referral_code_used: "",
    referred_by_text: "",
    payment_status: "free" as RegistrationRow["payment_status"],
    amount_paid: "0",
    notes: "",
  });
  const [savingReg, setSavingReg] = useState(false);

  const [blastOpen, setBlastOpen] = useState(false);
  const [blastForm, setBlastForm] = useState({ subject: "", body_html: "", audience: "all" });
  const [sendingBlast, setSendingBlast] = useState(false);

  const [shortModalEvent, setShortModalEvent] = useState<EventCampaignItem | null>(null);
  const [shortLinks, setShortLinks] = useState<
    { id: string; code: string; target_path: string; clicks: number; is_active: boolean }[]
  >([]);
  const [shortCustomCode, setShortCustomCode] = useState("");
  const [shortRefCode, setShortRefCode] = useState("");
  const [creatingShort, setCreatingShort] = useState(false);

  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const notify = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 5000);
  };

  const loadEvents = async () => {
    setLoading(true);
    try {
      const list = await apiFetch("/events/");
      setEvents(list || []);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to load events");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvents();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setMode("editor");
  };

  const openEdit = (ev: EventCampaignItem) => {
    setEditingId(ev.id);
    setForm({
      title: ev.title,
      slug: ev.slug,
      entry_type: ev.entry_type,
      layout_preset: ev.layout_preset,
      theme_preset: ev.theme_preset,
      accent_color: ev.accent_color,
      surface_mode: ev.surface_mode,
      badge_text: ev.badge_text,
      event_date_label: ev.event_date_label || "",
      countdown_at: toLocalDateTimeInput(ev.countdown_at),
      show_countdown: ev.show_countdown,
      headline: ev.headline,
      subtitle: ev.subtitle,
      cover_image_url: ev.cover_image_url || "",
      highlights_json:
        ev.highlights_json && ev.highlights_json.length > 0
          ? ev.highlights_json
          : DEFAULT_HIGHLIGHTS,
      is_paid: ev.is_paid,
      ticket_price: ev.ticket_price || 0,
      max_slots: ev.max_slots ? String(ev.max_slots) : "",
      whatsapp_group_url: ev.whatsapp_group_url || "",
      meeting_url: ev.meeting_url || "",
      brochure_url: ev.brochure_url || "",
      auto_email_enabled: ev.auto_email_enabled ?? true,
      email_subject: ev.email_subject || "",
      email_body_html: ev.email_body_html || "",
      require_occupation: ev.require_occupation,
      require_heard_from: ev.require_heard_from,
      enable_referral_step: ev.enable_referral_step,
      show_on_website: ev.show_on_website,
      is_published: ev.is_published,
    });
    setMode("editor");
  };

  const openAttendees = async (ev: EventCampaignItem) => {
    setSelectedEvent(ev);
    setMode("attendees");
    setLoadingRegs(true);
    try {
      const list = await apiFetch(`/events/${ev.id}/registrations`);
      setRegistrations(list || []);
    } catch {
      setRegistrations([]);
    } finally {
      setLoadingRegs(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        slug: form.slug.trim() || null,
        countdown_at: form.countdown_at ? new Date(form.countdown_at).toISOString() : null,
        max_slots: form.max_slots ? Number(form.max_slots) : null,
        ticket_price: form.is_paid ? Number(form.ticket_price || 0) : 0,
        highlights_json: form.highlights_json.filter((h) => h.title.trim()),
      };
      if (editingId) {
        await apiFetch(`/events/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        notify("ok", "Event / campaign updated");
      } else {
        await apiFetch("/events/", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        notify("ok", "Event / campaign created");
      }
      setMode("list");
      await loadEvents();
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Failed to save event");
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyReg = async (regId: string, status: "verified" | "rejected") => {
    if (!selectedEvent) return;
    try {
      const res = await apiFetch(`/events/registrations/${regId}/verify`, {
        method: "PATCH",
        body: JSON.stringify({ status, send_email: status === "verified" }),
      });
      notify(
        "ok",
        status === "verified"
          ? `Payment verified${res.email_status ? ` (Confirmation email: ${res.email_status})` : ""}`
          : "Registration marked rejected"
      );
      const list = await apiFetch(`/events/${selectedEvent.id}/registrations`);
      setRegistrations(list || []);
      await loadEvents();
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Failed to update status");
    }
  };

  const handleSendBlast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || sendingBlast) return;
    if (!blastForm.body_html.replace(/<[^>]+>/g, "").trim()) {
      notify("err", "Please write a message body");
      return;
    }
    setSendingBlast(true);
    try {
      const res = await apiFetch(`/events/${selectedEvent.id}/blast`, {
        method: "POST",
        body: JSON.stringify(blastForm),
      });
      notify("ok", `Sent to ${res.sent_count} of ${res.total} matching registrants`);
      setBlastOpen(false);
      setBlastForm({ subject: "", body_html: "", audience: "all" });
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Failed to send email blast");
    } finally {
      setSendingBlast(false);
    }
  };

  const copyLiveUrl = (slug: string) => {
    const url = `${window.location.origin}/events/${slug}`;
    navigator.clipboard.writeText(url);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(null), 1800);
  };

  const openShortener = async (ev: EventCampaignItem) => {
    setShortModalEvent(ev);
    setShortCustomCode("");
    setShortRefCode("");
    try {
      const list = await apiFetch(`/short-links/?event_id=${ev.id}`);
      setShortLinks(list || []);
    } catch {
      setShortLinks([]);
    }
  };

  const handleCreateShortLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortModalEvent || creatingShort) return;
    setCreatingShort(true);
    try {
      const refSuffix = shortRefCode.trim()
        ? `?ref=${encodeURIComponent(shortRefCode.trim().toUpperCase())}`
        : "";
      const target_path = `/events/${shortModalEvent.slug}${refSuffix}`;
      const res = await apiFetch("/short-links/", {
        method: "POST",
        body: JSON.stringify({
          target_path,
          code: shortCustomCode.trim() || null,
          label: shortModalEvent.title,
          event_id: shortModalEvent.id,
          reuse_existing: !shortCustomCode.trim(),
        }),
      });
      const fullShort = `${window.location.origin}/s/${res.code}`;
      navigator.clipboard.writeText(fullShort);
      notify("ok", `Copied short link: ${fullShort}`);
      setShortCustomCode("");
      const list = await apiFetch(`/short-links/?event_id=${shortModalEvent.id}`);
      setShortLinks(list || []);
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Could not create short link");
    } finally {
      setCreatingShort(false);
    }
  };

  const openDrivePicker = async (target: "cover_image_url" | "brochure_url") => {
    setDrivePickerTarget(target);
    setDriveSearch("");
    setLoadingDrive(true);
    try {
      const df = await apiFetch("/storage/drive/files");
      setDriveFiles(df?.files || []);
    } catch {
      setDriveFiles([]);
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleUploadEventAsset = async (
    target: "cover_image_url" | "brochure_url",
    file: File
  ) => {
    setUploadingAsset(target);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("subfolder", target === "cover_image_url" ? "events" : "brochures");
    fd.append("conflict_action", "rename");
    try {
      const res = await apiFetch("/storage/drive/upload", {
        method: "POST",
        body: fd,
      });
      setForm((prev) => ({ ...prev, [target]: res.url }));
      notify(
        "ok",
        res.storage === "google_drive"
          ? `Uploaded "${res.filename}" to Google Drive`
          : `Saved "${res.filename}" locally${res.warning ? ` (${res.warning})` : ""}`
      );
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || savingReg) return;
    setSavingReg(true);
    try {
      await apiFetch(`/events/${selectedEvent.id}/registrations`, {
        method: "POST",
        body: JSON.stringify({
          ...newReg,
          amount_paid: Number(newReg.amount_paid || 0),
        }),
      });
      notify("ok", "Participant added to event list");
      setAddRegOpen(false);
      setNewReg({
        full_name: "",
        email: "",
        phone: "",
        occupation: "",
        referral_code_used: "",
        referred_by_text: "",
        payment_status: selectedEvent.is_paid ? "verified" : "free",
        amount_paid: selectedEvent.is_paid ? String(selectedEvent.ticket_price) : "0",
        notes: "",
      });
      const list = await apiFetch(`/events/${selectedEvent.id}/registrations`);
      setRegistrations(list || []);
      await loadEvents();
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Failed to add participant");
    } finally {
      setSavingReg(false);
    }
  };

  const handleUpdateParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || !editingReg || savingReg) return;
    setSavingReg(true);
    try {
      await apiFetch(`/events/registrations/${editingReg.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: editingReg.full_name,
          email: editingReg.email,
          phone: editingReg.phone || null,
          occupation: editingReg.occupation || null,
          referral_code_used: editingReg.referral_code_used || null,
          referred_by_text: editingReg.referred_by_text || null,
          payment_status: editingReg.payment_status,
          amount_paid: Number(editingReg.amount_paid || 0),
          notes: editingReg.notes || null,
        }),
      });
      notify("ok", "Participant record updated");
      setEditingReg(null);
      const list = await apiFetch(`/events/${selectedEvent.id}/registrations`);
      setRegistrations(list || []);
      await loadEvents();
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Failed to update participant");
    } finally {
      setSavingReg(false);
    }
  };

  const handleDeleteParticipant = async (reg: RegistrationRow) => {
    if (!selectedEvent) return;
    if (!confirm(`Remove ${reg.full_name} (${reg.email}) from this event?`)) return;
    try {
      await apiFetch(`/events/registrations/${reg.id}`, { method: "DELETE" });
      notify("ok", `Removed ${reg.full_name}`);
      const list = await apiFetch(`/events/${selectedEvent.id}/registrations`);
      setRegistrations(list || []);
      await loadEvents();
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Failed to delete participant");
    }
  };

  const filteredRegs = registrations.filter(
    (r) => statusFilter === "all" || r.payment_status === statusFilter
  );

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-charcoal">
            Events & Promo Campaigns
          </h2>
          <p className="text-sm text-charcoal-muted">
            Create webinars, site inspections, and promo offers with custom registration pages, Free/Paid tickets & referral tracking
          </p>
        </div>
        <div className="flex items-center gap-2">
          {mode !== "list" && (
            <button
              type="button"
              onClick={() => setMode("list")}
              className="px-4 py-2 text-xs font-medium border border-border-light rounded-lg text-charcoal hover:bg-canvas-subtle"
            >
              ← Back to Events
            </button>
          )}
          {mode === "list" && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg"
            >
              <Plus size={14} /> New Event / Campaign
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div
          className={`px-4 py-3 rounded-xl text-sm border ${
            msg.type === "ok"
              ? "bg-green-stat/10 border-green-stat/20 text-green-stat"
              : "bg-red-stat/10 border-red-stat/20 text-red-stat"
          }`}
        >
          {msg.text}
        </div>
      )}

      {mode === "list" && (
        <>
          {loading ? (
            <div className="p-10 text-center text-sm text-charcoal-muted">
              Loading events & campaigns...
            </div>
          ) : events.length === 0 ? (
            <div className="bg-canvas rounded-xl border border-border-light p-12 text-center space-y-3">
              <CalendarDays size={36} className="mx-auto text-purple-brand/60" />
              <h3 className="text-base font-semibold text-charcoal">
                No events or campaigns created yet
              </h3>
              <p className="text-sm text-charcoal-muted max-w-md mx-auto">
                Launch a webinar registration page, site inspection RSVP, or timed promo campaign directly inside De Reality Spec.
              </p>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
              >
                <Plus size={14} /> Create Your First Event / Campaign
              </button>
            </div>
          ) : (
            <div className="grid gap-4">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="bg-canvas rounded-xl border border-border-light p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: ev.accent_color }}
                      />
                      <h3 className="text-base font-semibold text-charcoal">
                        {ev.title}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-purple-soft text-purple-brand capitalize">
                        {ev.entry_type} · {ev.layout_preset}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          ev.is_paid
                            ? "bg-amber-stat/10 text-amber-stat"
                            : "bg-green-stat/10 text-green-stat"
                        }`}
                      >
                        {ev.is_paid ? `Paid (${fmtNgn(ev.ticket_price)})` : "Free"}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] bg-canvas-subtle text-charcoal-muted">
                        {ev.is_published
                          ? ev.show_on_website
                            ? "Public (/events)"
                            : "Link-Only Funnel"
                          : "Draft"}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-purple-brand">
                      /events/{ev.slug}
                      {ev.event_date_label ? (
                        <span className="text-charcoal-muted font-sans ml-3">
                          {ev.event_date_label}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-xs text-charcoal-muted">
                      <strong>{ev.total_registrations}</strong> registrations
                      {ev.is_paid && (
                        <>
                          {" "}
                          · <span className="text-amber-stat">{ev.pending_count} pending verification</span> ·{" "}
                          <span className="text-green-stat">
                            {ev.verified_count} verified ({fmtNgn(ev.total_collected)})
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openAttendees(ev)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-purple-soft text-purple-brand rounded-lg hover:bg-purple-brand hover:text-white transition-colors"
                    >
                      <Users size={13} /> Attendees ({ev.total_registrations})
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLiveUrl(ev.slug)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-border-light rounded-lg hover:border-purple-brand"
                    >
                      {copiedSlug === ev.slug ? (
                        <Check size={12} className="text-green-stat" />
                      ) : (
                        <Copy size={12} />
                      )}
                      {copiedSlug === ev.slug ? "Copied" : "Copy Link"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openShortener(ev)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-border-light rounded-lg hover:border-purple-brand text-charcoal"
                    >
                      <Link2 size={12} /> Short Link
                    </button>
                    <a
                      href={`/events/${ev.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-border-light rounded-lg hover:border-purple-brand"
                    >
                      View <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      onClick={() => openEdit(ev)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-border-light rounded-lg hover:border-purple-brand"
                    >
                      <Pencil size={12} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm(`Delete "${ev.title}" and all its registrations?`)) return;
                        try {
                          await apiFetch(`/events/${ev.id}`, { method: "DELETE" });
                          notify("ok", `Deleted "${ev.title}"`);
                          await loadEvents();
                        } catch (err: unknown) {
                          notify("err", err instanceof Error ? err.message : "Failed to delete event");
                        }
                      }}
                      className="p-2 text-charcoal-faint hover:text-red-stat"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {mode === "editor" && (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Core Identity & Layout */}
          <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
            <h3 className="text-sm font-semibold text-charcoal">
              1. Event / Campaign Setup & Layout Preset
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Title *
                </label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. How Smart Investors Build Wealth"
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  URL Slug (auto-generated if blank)
                </label>
                <input
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  placeholder="e.g. smart-investors-webinar"
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Type
                </label>
                <select
                  value={form.entry_type}
                  onChange={(e) =>
                    setForm({ ...form, entry_type: e.target.value as "event" | "campaign" })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="event">Live Event / Webinar / Inspection</option>
                  <option value="campaign">Promo / Land Offer Campaign</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Page Layout Preset
                </label>
                <select
                  value={form.layout_preset}
                  onChange={(e) =>
                    setForm({ ...form, layout_preset: e.target.value as "webinar" | "campaign" })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="webinar">Event / Webinar Split (1-Step Seat Registration)</option>
                  <option value="campaign">Promo Campaign Wizard (3-Step Details → Connection → Confirmation)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Theme & Color Scheme */}
          <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
            <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2">
              <Palette size={15} className="text-purple-brand" />
              2. Color Scheme & Visual Theme
            </h3>
            <div className="grid sm:grid-cols-4 gap-3">
              {(Object.keys(EVENT_THEME_PRESETS) as (keyof typeof EVENT_THEME_PRESETS)[]).map((key) => {
                const p = EVENT_THEME_PRESETS[key];
                const active = form.theme_preset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        theme_preset: key,
                        accent_color: p.defaultAccent,
                        surface_mode: p.defaultSurface,
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-all ${
                      active
                        ? "border-purple-brand ring-2 ring-purple-brand/25 bg-purple-soft/30"
                        : "border-border-light hover:border-purple-brand/40"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="w-3.5 h-3.5 rounded-full"
                        style={{ backgroundColor: p.defaultAccent }}
                      />
                      <span className="text-xs font-semibold text-charcoal">{p.label}</span>
                    </div>
                    <p className="text-[11px] text-charcoal-muted leading-snug">{p.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="grid sm:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Accent Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.accent_color}
                    onChange={(e) => setForm({ ...form, accent_color: e.target.value })}
                    className="h-9 w-12 rounded border border-border-light cursor-pointer"
                  />
                  <input
                    value={form.accent_color}
                    onChange={(e) => setForm({ ...form, accent_color: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs border border-border-light rounded-lg font-mono bg-canvas"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Background Surface
                </label>
                <select
                  value={form.surface_mode}
                  onChange={(e) =>
                    setForm({ ...form, surface_mode: e.target.value as "light" | "dark" })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="dark">Dark Backdrop (Executive)</option>
                  <option value="light">Light Backdrop (Clean Editorial)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Badge Pill Text
                </label>
                <input
                  value={form.badge_text}
                  onChange={(e) => setForm({ ...form, badge_text: e.target.value })}
                  placeholder="EXCLUSIVE WEBINAR"
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Cover Image / Flyer URL (Optional)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={form.cover_image_url}
                    onChange={(e) => setForm({ ...form, cover_image_url: e.target.value })}
                    placeholder="/images/hero-estate.jpg or select from Drive"
                    className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                  />
                  <button
                    type="button"
                    onClick={() => openDrivePicker("cover_image_url")}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-border-light rounded-lg hover:border-purple-brand text-charcoal bg-canvas"
                  >
                    <HardDrive size={13} /> Choose from Drive
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-purple-soft text-purple-brand rounded-lg cursor-pointer hover:bg-purple-brand hover:text-white transition-colors">
                    <Upload size={13} />
                    {uploadingAsset === "cover_image_url" ? "Uploading..." : "Upload to Drive"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadEventAsset("cover_image_url", f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Copy, Date, Countdown & 3 Highlights */}
          <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
            <h3 className="text-sm font-semibold text-charcoal">
              3. Headline, Schedule & Value Highlights
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Main Headline *
                </label>
                <input
                  required
                  value={form.headline}
                  onChange={(e) => setForm({ ...form, headline: e.target.value })}
                  placeholder="HOW SMART INVESTORS BUILD WEALTH"
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Event Date / Offer Validity Label
                </label>
                <input
                  value={form.event_date_label}
                  onChange={(e) => setForm({ ...form, event_date_label: e.target.value })}
                  placeholder="e.g. Live Session: 11th July, 2026 or Valid till 30th Oct."
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-charcoal mb-1">
                Subtitle / Intro Pitch
              </label>
              <textarea
                rows={3}
                value={form.subtitle}
                onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-charcoal cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.show_countdown}
                  onChange={(e) => setForm({ ...form, show_countdown: e.target.checked })}
                  className="accent-purple-brand"
                />
                Enable Closing Countdown Timer
              </label>
              {form.show_countdown && (
                <input
                  type="datetime-local"
                  value={form.countdown_at}
                  onChange={(e) => setForm({ ...form, countdown_at: e.target.value })}
                  className="px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                />
              )}
            </div>

            <div className="space-y-2.5 pt-2">
              <label className="block text-xs font-medium text-charcoal">
                Highlight Cards (shown on the pitch side)
              </label>
              {form.highlights_json.map((h, i) => (
                <div key={i} className="grid sm:grid-cols-12 gap-2 items-center">
                  <input
                    value={h.icon}
                    onChange={(e) => {
                      const next = [...form.highlights_json];
                      next[i] = { ...next[i], icon: e.target.value };
                      setForm({ ...form, highlights_json: next });
                    }}
                    placeholder="Icon"
                    className="sm:col-span-2 px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas text-center"
                  />
                  <input
                    value={h.title}
                    onChange={(e) => {
                      const next = [...form.highlights_json];
                      next[i] = { ...next[i], title: e.target.value };
                      setForm({ ...form, highlights_json: next });
                    }}
                    placeholder="Highlight Title"
                    className="sm:col-span-4 px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                  />
                  <input
                    value={h.description}
                    onChange={(e) => {
                      const next = [...form.highlights_json];
                      next[i] = { ...next[i], description: e.target.value };
                      setForm({ ...form, highlights_json: next });
                    }}
                    placeholder="Short description..."
                    className="sm:col-span-6 px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Pricing, Form Fields & Handoff */}
          <div className="bg-canvas rounded-xl border border-border-light p-6 space-y-4">
            <h3 className="text-sm font-semibold text-charcoal">
              4. Free / Paid Ticketing, Registration Fields & Follow-Up Links
            </h3>

            <div className="p-4 rounded-xl bg-canvas-subtle border border-border-faint flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-charcoal cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_paid}
                  onChange={(e) => setForm({ ...form, is_paid: e.target.checked })}
                  className="accent-purple-brand w-4 h-4"
                />
                Paid Event / Ticketed Registration
              </label>
              {form.is_paid && (
                <label className="flex items-center gap-2 text-xs text-charcoal">
                  <span>Ticket / Slot Price (₦):</span>
                  <input
                    type="number"
                    min={0}
                    required
                    value={form.ticket_price}
                    onChange={(e) =>
                      setForm({ ...form, ticket_price: Number(e.target.value) || 0 })
                    }
                    className="w-36 px-3 py-1.5 text-sm border border-border-light rounded-lg bg-canvas"
                  />
                </label>
              )}
              <label className="flex items-center gap-2 text-xs text-charcoal-muted">
                <span>Max Slots (optional):</span>
                <input
                  type="number"
                  min={1}
                  placeholder="Unlimited"
                  value={form.max_slots}
                  onChange={(e) => setForm({ ...form, max_slots: e.target.value })}
                  className="w-28 px-3 py-1.5 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </label>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  WhatsApp Group URL (Optional)
                </label>
                <input
                  value={form.whatsapp_group_url}
                  onChange={(e) =>
                    setForm({ ...form, whatsapp_group_url: e.target.value })
                  }
                  placeholder="https://chat.whatsapp.com/..."
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Zoom / Direct Access Link (Optional)
                </label>
                <input
                  value={form.meeting_url}
                  onChange={(e) => setForm({ ...form, meeting_url: e.target.value })}
                  placeholder="https://zoom.us/j/..."
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Brochure / Flyer PDF URL (Optional)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={form.brochure_url}
                    onChange={(e) => setForm({ ...form, brochure_url: e.target.value })}
                    placeholder="https://... or select/upload to Google Drive"
                    className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                  />
                  <button
                    type="button"
                    onClick={() => openDrivePicker("brochure_url")}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-border-light rounded-lg hover:border-purple-brand text-charcoal bg-canvas"
                  >
                    <HardDrive size={13} /> Choose from Drive
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-purple-soft text-purple-brand rounded-lg cursor-pointer hover:bg-purple-brand hover:text-white transition-colors">
                    <Upload size={13} />
                    {uploadingAsset === "brochure_url" ? "Uploading..." : "Upload to Drive"}
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadEventAsset("brochure_url", f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1 text-xs text-charcoal-muted">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.require_occupation}
                  onChange={(e) =>
                    setForm({ ...form, require_occupation: e.target.checked })
                  }
                  className="accent-purple-brand"
                />
                Ask Occupation
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.require_heard_from}
                  onChange={(e) =>
                    setForm({ ...form, require_heard_from: e.target.checked })
                  }
                  className="accent-purple-brand"
                />
                Ask &ldquo;How did you hear about us?&rdquo;
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enable_referral_step}
                  onChange={(e) =>
                    setForm({ ...form, enable_referral_step: e.target.checked })
                  }
                  className="accent-purple-brand"
                />
                Include Referral Code / Typed Referrer Credit
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.auto_email_enabled}
                  onChange={(e) =>
                    setForm({ ...form, auto_email_enabled: e.target.checked })
                  }
                  className="accent-purple-brand"
                />
                Send Automated Confirmation Email
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.show_on_website}
                  onChange={(e) =>
                    setForm({ ...form, show_on_website: e.target.checked })
                  }
                  className="accent-purple-brand"
                />
                List on Public /events Directory
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_published}
                  onChange={(e) =>
                    setForm({ ...form, is_published: e.target.checked })
                  }
                  className="accent-purple-brand"
                />
                Published Live
              </label>
            </div>

            {form.auto_email_enabled && (
              <div className="grid sm:grid-cols-2 gap-3 pt-2">
                <input
                  placeholder="Custom Confirmation Email Subject (optional)"
                  value={form.email_subject}
                  onChange={(e) =>
                    setForm({ ...form, email_subject: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <input
                  placeholder="Custom Email Body Note (optional HTML/text)"
                  value={form.email_body_html}
                  onChange={(e) =>
                    setForm({ ...form, email_body_html: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setMode("list")}
              className="px-4 py-2 text-sm border border-border-light rounded-lg text-charcoal-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-sm font-semibold bg-purple-brand hover:bg-purple-deep text-white rounded-lg disabled:opacity-50"
            >
              {saving ? "Saving..." : editingId ? "Update Event / Campaign" : "Publish Event / Campaign"}
            </button>
          </div>
        </form>
      )}

      {mode === "attendees" && selectedEvent && (
        <div className="space-y-4">
          <div className="bg-canvas rounded-xl border border-border-light p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-charcoal">
                {selectedEvent.title} — Registrations ({registrations.length})
              </h3>
              <p className="text-xs text-charcoal-muted font-mono">
                /events/{selectedEvent.slug}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setNewReg({
                    full_name: "",
                    email: "",
                    phone: "",
                    occupation: "",
                    referral_code_used: "",
                    referred_by_text: "",
                    payment_status: selectedEvent.is_paid ? "verified" : "free",
                    amount_paid: selectedEvent.is_paid
                      ? String(selectedEvent.ticket_price || 0)
                      : "0",
                    notes: "",
                  });
                  setAddRegOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-border-light rounded-lg bg-canvas hover:border-purple-brand text-charcoal"
              >
                <UserPlus size={13} /> Add Participant
              </button>
              <button
                type="button"
                onClick={() => {
                  setBlastForm({
                    subject: `Update: ${selectedEvent.title}`,
                    body_html: "",
                    audience: "all",
                  });
                  setBlastOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
              >
                <Mail size={13} /> Email Registrants
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `${selectedEvent.slug}-registrations.csv`,
                    ["Name", "Email", "Phone", "Occupation", "Source", "Referral Code", "Referrer", "Status", "Paid", "Date"],
                    filteredRegs.map((r) => [
                      r.full_name,
                      r.email,
                      r.phone || "",
                      r.occupation || "",
                      r.heard_from || "",
                      r.referral_code_used || "",
                      r.referrer_display || r.referred_by_text || "",
                      r.payment_status,
                      r.amount_paid,
                      r.created_at || "",
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-border-light rounded-lg bg-canvas hover:bg-canvas-subtle"
              >
                <Download size={13} /> Export CSV
              </button>
            </div>
          </div>

          <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
            <div className="px-5 py-3 border-b border-border-faint flex flex-wrap gap-1.5">
              {(["all", "free", "pending", "verified", "cancelled", "rejected"] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                    statusFilter === st
                      ? "bg-purple-brand text-white"
                      : "text-charcoal-muted hover:text-charcoal"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {loadingRegs ? (
              <p className="p-8 text-center text-sm text-charcoal-muted">Loading attendees...</p>
            ) : filteredRegs.length === 0 ? (
              <p className="p-8 text-center text-sm text-charcoal-muted">No matching registrations yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-canvas-subtle border-b border-border-faint">
                    <tr>
                      {["Attendee", "Details", "Referrer / Credit", "Payment / Receipts", "Status", "Actions"].map((h) => (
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
                    {filteredRegs.map((r) => (
                      <tr key={r.id} className="border-b border-border-faint last:border-0 hover:bg-canvas-subtle">
                        <td className="px-4 py-3">
                          <p className="font-medium text-charcoal">{r.full_name}</p>
                          <p className="text-xs text-charcoal-muted">{r.email}</p>
                          {r.phone && <p className="text-xs text-charcoal-faint">{r.phone}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs text-charcoal-muted">
                          {r.occupation && <p>{r.occupation}</p>}
                          {r.heard_from && <p className="text-charcoal-faint">Via: {r.heard_from}</p>}
                          {r.created_at && <p className="text-charcoal-faint">{fmtDate(r.created_at)}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {r.referral_code_used ? (
                            <div>
                              <span className="font-mono text-purple-brand font-semibold">
                                {r.referral_code_used}
                              </span>
                              {r.referrer_display && (
                                <p className="text-charcoal-muted">{r.referrer_display}</p>
                              )}
                            </div>
                          ) : r.referred_by_text ? (
                            <span className="text-amber-stat">Typed: {r.referred_by_text}</span>
                          ) : (
                            <span className="text-charcoal-faint">Direct</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {r.amount_paid > 0 ? (
                            <div className="space-y-1">
                              <p className="font-semibold text-charcoal">{fmtNgn(r.amount_paid)}</p>
                              {(r.proof_receipts_json || []).map((rec, idx) => (
                                <a
                                  key={idx}
                                  href={
                                    rec.url.startsWith("http")
                                      ? rec.url
                                      : `${BACKEND_ORIGIN}${rec.url}`
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                  className="block text-purple-brand hover:underline"
                                >
                                  Receipt #{idx + 1} ({fmtNgn(rec.amount || 0)}) ↗
                                </a>
                              ))}
                            </div>
                          ) : (
                            <span className="text-charcoal-faint">Free Seat</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                              r.payment_status === "verified" || r.payment_status === "free"
                                ? "bg-green-stat/10 text-green-stat"
                                : r.payment_status === "pending"
                                ? "bg-amber-stat/10 text-amber-stat"
                                : "bg-red-stat/10 text-red-stat"
                            }`}
                          >
                            {r.payment_status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {selectedEvent.is_paid && r.payment_status !== "verified" && (
                              <button
                                type="button"
                                onClick={() => handleVerifyReg(r.id, "verified")}
                                title="Verify payment & email access pass"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-green-stat/10 text-green-stat rounded-md hover:bg-green-stat hover:text-white transition-colors"
                              >
                                <CheckCircle2 size={12} /> Verify
                              </button>
                            )}
                            {selectedEvent.is_paid && r.payment_status === "pending" && (
                              <button
                                type="button"
                                onClick={() => handleVerifyReg(r.id, "rejected")}
                                title="Reject payment"
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-red-stat/10 text-red-stat rounded-md hover:bg-red-stat hover:text-white transition-colors"
                              >
                                <XCircle size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingReg({ ...r })}
                              title="Edit participant or mark cancelled"
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-border-light rounded-md text-charcoal hover:border-purple-brand hover:text-purple-brand"
                            >
                              <Pencil size={12} /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteParticipant(r)}
                              title="Remove participant & release slot"
                              className="p-1 text-charcoal-faint hover:text-red-stat"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {blastOpen && selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-canvas rounded-2xl border border-border-light shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border-faint flex items-center justify-between">
              <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2">
                <Send size={15} className="text-purple-brand" />
                Email Registrants — {selectedEvent.title}
              </h3>
              <button type="button" onClick={() => setBlastOpen(false)} className="text-charcoal-faint">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSendBlast} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Audience Filter
                </label>
                <select
                  value={blastForm.audience}
                  onChange={(e) => setBlastForm({ ...blastForm, audience: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="all">All Active Registrants</option>
                  <option value="verified">Verified Paid Attendees Only</option>
                  <option value="pending">Pending Payment Verification Only</option>
                  <option value="free">Free Event Registrants</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Email Subject *
                </label>
                <input
                  required
                  value={blastForm.subject}
                  onChange={(e) => setBlastForm({ ...blastForm, subject: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Message Body *
                </label>
                <RichTextEditor
                  value={blastForm.body_html}
                  onChange={(html) => setBlastForm({ ...blastForm, body_html: html })}
                  placeholder="Reminder: Our live session starts in 2 hours..."
                  minHeightClass="min-h-[140px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBlastOpen(false)}
                  className="px-4 py-2 text-xs border border-border-light rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingBlast}
                  className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg disabled:opacity-50"
                >
                  {sendingBlast ? "Sending..." : "Send Email Blast"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drive File Picker Modal */}
      {drivePickerTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-canvas rounded-2xl border border-border-light shadow-xl overflow-hidden flex flex-col max-h-[80vh]">
            <div className="px-6 py-4 border-b border-border-faint flex items-center justify-between">
              <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2">
                <HardDrive size={15} className="text-purple-brand" />
                Select{" "}
                {drivePickerTarget === "cover_image_url"
                  ? "Cover Image / Flyer"
                  : "Brochure / Flyer PDF"}{" "}
                from Google Drive
              </h3>
              <button
                type="button"
                onClick={() => setDrivePickerTarget(null)}
                className="text-charcoal-faint"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 border-b border-border-faint">
              <input
                value={driveSearch}
                onChange={(e) => setDriveSearch(e.target.value)}
                placeholder="Search Drive files by filename..."
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
            </div>
            <div className="p-4 overflow-y-auto flex-1 divide-y divide-border-faint">
              {loadingDrive ? (
                <p className="py-10 text-center text-sm text-charcoal-muted">
                  Loading Drive files...
                </p>
              ) : (
                driveFiles
                  .filter(
                    (f) =>
                      !driveSearch.trim() ||
                      f.name.toLowerCase().includes(driveSearch.toLowerCase())
                  )
                  .map((f) => (
                    <div
                      key={f.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-charcoal truncate">
                          {f.name}
                        </p>
                        <p className="text-[11px] text-charcoal-faint">
                          {f.mimeType} · {f.storage === "google_drive" ? "Google Drive" : "Local"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({
                            ...prev,
                            [drivePickerTarget]: f.proxy_url,
                          }));
                          setDrivePickerTarget(null);
                        }}
                        className="px-3 py-1.5 text-xs font-medium bg-purple-brand text-white rounded-lg shrink-0"
                      >
                        Select
                      </button>
                    </div>
                  ))
              )}
              {!loadingDrive && driveFiles.length === 0 && (
                <p className="py-10 text-center text-sm text-charcoal-muted">
                  No files found in Drive yet. Use &ldquo;Upload to Drive&rdquo; to add one.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Participant Modal */}
      {addRegOpen && selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-canvas rounded-2xl border border-border-light shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border-faint flex items-center justify-between">
              <h3 className="text-sm font-semibold text-charcoal">
                Add Participant — {selectedEvent.title}
              </h3>
              <button type="button" onClick={() => setAddRegOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAddParticipant} className="p-6 space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Full Name *"
                  value={newReg.full_name}
                  onChange={(e) => setNewReg({ ...newReg, full_name: e.target.value })}
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <input
                  required
                  type="email"
                  placeholder="Email *"
                  value={newReg.email}
                  onChange={(e) => setNewReg({ ...newReg, email: e.target.value })}
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <input
                  placeholder="Phone"
                  value={newReg.phone}
                  onChange={(e) => setNewReg({ ...newReg, phone: e.target.value })}
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <input
                  placeholder="Occupation"
                  value={newReg.occupation}
                  onChange={(e) => setNewReg({ ...newReg, occupation: e.target.value })}
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <input
                  placeholder="Referral Code (optional)"
                  value={newReg.referral_code_used}
                  onChange={(e) =>
                    setNewReg({ ...newReg, referral_code_used: e.target.value.toUpperCase() })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas font-mono"
                />
                <input
                  placeholder="Typed Referrer (optional)"
                  value={newReg.referred_by_text}
                  onChange={(e) =>
                    setNewReg({ ...newReg, referred_by_text: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <select
                  value={newReg.payment_status}
                  onChange={(e) =>
                    setNewReg({
                      ...newReg,
                      payment_status: e.target.value as RegistrationRow["payment_status"],
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="free">Free</option>
                  <option value="pending">Pending</option>
                  <option value="verified">Verified</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="rejected">Rejected</option>
                </select>
                <input
                  type="number"
                  min={0}
                  placeholder="Amount Paid (₦)"
                  value={newReg.amount_paid}
                  onChange={(e) => setNewReg({ ...newReg, amount_paid: e.target.value })}
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <input
                placeholder="Notes (optional)"
                value={newReg.notes}
                onChange={(e) => setNewReg({ ...newReg, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddRegOpen(false)}
                  className="px-4 py-2 text-xs border border-border-light rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReg}
                  className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg disabled:opacity-50"
                >
                  {savingReg ? "Adding..." : "Add Participant"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Participant Modal */}
      {editingReg && selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-canvas rounded-2xl border border-border-light shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border-faint flex items-center justify-between">
              <h3 className="text-sm font-semibold text-charcoal">
                Edit Participant — {editingReg.full_name}
              </h3>
              <button type="button" onClick={() => setEditingReg(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleUpdateParticipant} className="p-6 space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Full Name *"
                  value={editingReg.full_name}
                  onChange={(e) =>
                    setEditingReg({ ...editingReg, full_name: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <input
                  required
                  type="email"
                  placeholder="Email *"
                  value={editingReg.email}
                  onChange={(e) =>
                    setEditingReg({ ...editingReg, email: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <input
                  placeholder="Phone"
                  value={editingReg.phone || ""}
                  onChange={(e) =>
                    setEditingReg({ ...editingReg, phone: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <input
                  placeholder="Occupation"
                  value={editingReg.occupation || ""}
                  onChange={(e) =>
                    setEditingReg({ ...editingReg, occupation: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <input
                  placeholder="Referral Code"
                  value={editingReg.referral_code_used || ""}
                  onChange={(e) =>
                    setEditingReg({
                      ...editingReg,
                      referral_code_used: e.target.value.toUpperCase(),
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas font-mono"
                />
                <input
                  placeholder="Typed Referrer"
                  value={editingReg.referred_by_text || ""}
                  onChange={(e) =>
                    setEditingReg({ ...editingReg, referred_by_text: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
                <select
                  value={editingReg.payment_status}
                  onChange={(e) =>
                    setEditingReg({
                      ...editingReg,
                      payment_status: e.target.value as RegistrationRow["payment_status"],
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="free">Free</option>
                  <option value="pending">Pending</option>
                  <option value="verified">Verified</option>
                  <option value="cancelled">Cancelled (Not Interested / Frees Slot)</option>
                  <option value="rejected">Rejected (Frees Slot)</option>
                </select>
                <input
                  type="number"
                  min={0}
                  placeholder="Amount Paid (₦)"
                  value={editingReg.amount_paid}
                  onChange={(e) =>
                    setEditingReg({
                      ...editingReg,
                      amount_paid: Number(e.target.value) || 0,
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <input
                placeholder="Notes (e.g. withdrew / duplicate)"
                value={editingReg.notes || ""}
                onChange={(e) => setEditingReg({ ...editingReg, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingReg(null)}
                  className="px-4 py-2 text-xs border border-border-light rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReg}
                  className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg disabled:opacity-50"
                >
                  {savingReg ? "Saving..." : "Save Participant Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Optional Short Link Modal */}
      {shortModalEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-canvas rounded-2xl border border-border-light shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border-faint flex items-center justify-between">
              <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2">
                <Link2 size={15} className="text-purple-brand" />
                Short Link — {shortModalEvent.title}
              </h3>
              <button type="button" onClick={() => setShortModalEvent(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <form onSubmit={handleCreateShortLink} className="space-y-3">
                <p className="text-xs text-charcoal-muted">
                  Long URL: <span className="font-mono">/events/{shortModalEvent.slug}</span>
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-charcoal-muted mb-1">
                      Custom Alias (optional, blank = auto)
                    </label>
                    <input
                      value={shortCustomCode}
                      onChange={(e) => setShortCustomCode(e.target.value)}
                      placeholder="e.g. wealth27"
                      className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-charcoal-muted mb-1">
                      Attach Referral Code (optional)
                    </label>
                    <input
                      value={shortRefCode}
                      onChange={(e) => setShortRefCode(e.target.value.toUpperCase())}
                      placeholder="e.g. DRS-REF-XXXX"
                      className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas font-mono"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={creatingShort}
                  className="w-full py-2 text-xs font-semibold bg-purple-brand text-white rounded-lg disabled:opacity-50"
                >
                  {creatingShort ? "Generating..." : "Create & Copy Short Link (/s/...)"}
                </button>
              </form>

              {shortLinks.length > 0 && (
                <div className="border-t border-border-faint pt-3 space-y-2 max-h-56 overflow-y-auto">
                  <p className="text-[11px] uppercase tracking-wider font-semibold text-charcoal-faint">
                    Existing Short Links
                  </p>
                  {shortLinks.map((sl) => (
                    <div
                      key={sl.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-canvas-subtle text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-purple-brand">
                          /s/{sl.code}
                        </p>
                        <p className="text-[11px] text-charcoal-muted truncate">
                          → {sl.target_path} · {sl.clicks} clicks
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const url = `${window.location.origin}/s/${sl.code}`;
                            navigator.clipboard.writeText(url);
                            notify("ok", `Copied ${url}`);
                          }}
                          className="px-2.5 py-1 border border-border-light rounded text-[11px] hover:border-purple-brand"
                        >
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/short-links/${sl.id}`, { method: "DELETE" });
                              setShortLinks((prev) => prev.filter((item) => item.id !== sl.id));
                            } catch (err: unknown) {
                              notify("err", err instanceof Error ? err.message : "Failed to delete short link");
                            }
                          }}
                          className="p-1 text-charcoal-faint hover:text-red-stat"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
