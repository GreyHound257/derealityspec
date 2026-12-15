"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  Link2,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn } from "@/lib/format";
import { getEventThemeStyles, type EventCampaignItem } from "@/lib/eventThemes";
import { getReferralCookie, setReferralCookie } from "@/components/landing/ReferralTracker";
import {
  HEARD_FROM_OPTIONS,
  lookupReferralCode,
  validateEmailWithTypoCheck,
  type ReferralLookupResult,
} from "@/lib/referralHelpers";

interface ProofDraft {
  id: string;
  fileName: string;
  url: string;
  amount: string;
  reference: string;
}

interface RegistrationSuccessData {
  message: string;
  payment_status: string;
  whatsapp_group_url?: string | null;
  meeting_url?: string | null;
  brochure_url?: string | null;
}

function CountdownDisplay({ targetIso, accent }: { targetIso: string; accent: string }) {
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });

  useEffect(() => {
    const target = new Date(targetIso).getTime();
    const tick = () => {
      const diff = target - Date.now();
      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 });
        return;
      }
      setTimeLeft({
        days: Math.floor(diff / 86400000),
        hours: Math.floor((diff % 86400000) / 3600000),
        minutes: Math.floor((diff % 3600000) / 60000),
        seconds: Math.floor((diff % 60000) / 1000),
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  return (
    <div className="grid grid-cols-4 gap-2 text-center">
      {[
        { label: "Days", value: timeLeft.days },
        { label: "Hours", value: timeLeft.hours },
        { label: "Mins", value: timeLeft.minutes },
        { label: "Secs", value: timeLeft.seconds },
      ].map((item) => (
        <div
          key={item.label}
          className="px-3 py-2.5 rounded-xl bg-black/25 border border-white/15 backdrop-blur-sm"
        >
          <p className="text-xl sm:text-2xl font-bold font-mono" style={{ color: accent }}>
            {String(item.value).padStart(2, "0")}
          </p>
          <p className="text-[10px] uppercase tracking-wider opacity-75">{item.label}</p>
        </div>
      ))}
    </div>
  );
}

export default function EventDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || "";

  const [event, setEvent] = useState<EventCampaignItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [showCountdownModal, setShowCountdownModal] = useState(false);
  const [blankRefWarning, setBlankRefWarning] = useState(false);

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    occupation: "",
    heard_from: "",
    referral_code: "",
    referred_by_text: "",
  });
  const [referralMatch, setReferralMatch] = useState<ReferralLookupResult>({ found: false });
  const [receipts, setReceipts] = useState<ProofDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successData, setSuccessData] = useState<RegistrationSuccessData | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const refParam = sp.get("ref") || getReferralCookie();
    if (refParam) {
      setReferralCookie(refParam);
      setForm((prev) => ({ ...prev, referral_code: refParam.toUpperCase() }));
    }

    if (!slug) return;
    setLoading(true);
    apiFetch(`/events/public/${encodeURIComponent(slug)}`)
      .then((ev: EventCampaignItem) => {
        setEvent(ev);
        if (
          ev.layout_preset === "campaign" &&
          ev.show_countdown &&
          ev.countdown_at &&
          !sessionStorage.getItem(`countdown_seen_${ev.slug}`)
        ) {
          setShowCountdownModal(true);
        }
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    const code = form.referral_code.trim();
    if (code.length < 3) {
      setReferralMatch({ found: false });
      return;
    }
    const timer = setTimeout(() => {
      lookupReferralCode(code).then(setReferralMatch);
    }, 250);
    return () => clearTimeout(timer);
  }, [form.referral_code]);

  const handleUploadReceipts = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError("");
    const uploaded: ProofDraft[] = [];
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await apiFetch("/payments/upload-receipt", {
          method: "POST",
          body: fd,
        });
        uploaded.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          url: res.url,
          amount:
            receipts.length === 0 && uploaded.length === 0 && event?.ticket_price
              ? String(event.ticket_price)
              : "",
          reference: "",
        });
      }
      setReceipts((prev) => [...prev, ...uploaded]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to upload receipt");
    } finally {
      setUploading(false);
    }
  };

  const validateDetails = (): boolean => {
    if (!form.full_name.trim() || !form.phone.trim() || !form.email.trim()) {
      setError("Please enter your full name, phone number, and email address.");
      return false;
    }
    const emailErr = validateEmailWithTypoCheck(form.email);
    if (emailErr) {
      setError(emailErr);
      return false;
    }
    if (event?.require_occupation && !form.occupation.trim()) {
      setError("Please enter your occupation.");
      return false;
    }
    if (event?.require_heard_from && !form.heard_from.trim()) {
      setError("Please select how you heard about this event.");
      return false;
    }
    return true;
  };

  const validatePaidReceipts = (): boolean => {
    if (!event?.is_paid) return true;
    if (receipts.length === 0) {
      setError("Proof of Transfer receipt is required for this paid event.");
      return false;
    }
    if (receipts.some((r) => !r.amount || Number(r.amount) <= 0)) {
      setError("Please enter the amount transferred (₦) for every uploaded receipt.");
      return false;
    }
    return true;
  };

  const executeRegistration = async () => {
    if (!event || submitting) return;
    setSubmitting(true);
    setBlankRefWarning(false);
    setError("");
    try {
      const res: RegistrationSuccessData = await apiFetch(
        `/events/public/${encodeURIComponent(event.slug)}/register`,
        {
          method: "POST",
          body: JSON.stringify({
            full_name: form.full_name,
            email: form.email,
            phone: form.phone,
            occupation: form.occupation || null,
            heard_from: form.heard_from || null,
            referral_code: form.referral_code.trim() || null,
            referred_by_text: form.referred_by_text.trim() || null,
            proof_receipts: event.is_paid
              ? receipts.map((r) => ({
                  url: r.url,
                  amount: Number(r.amount),
                  reference: r.reference.trim() || null,
                }))
              : [],
          }),
        }
      );
      setSuccessData(res);
      setWizardStep(3);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not complete registration");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWebinarSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!validateDetails()) return;
    if (!validatePaidReceipts()) return;
    await executeRegistration();
  };

  const handleCampaignStep2Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!validatePaidReceipts()) return;
    if (
      event?.enable_referral_step &&
      !form.referral_code.trim() &&
      !form.referred_by_text.trim()
    ) {
      setBlankRefWarning(true);
      return;
    }
    await executeRegistration();
  };

  if (loading) {
    return (
      <main className="pt-32 pb-20 px-6 min-h-[75vh] flex items-center justify-center">
        <div className="text-center space-y-2 text-charcoal-muted">
          <div className="w-8 h-8 border-2 border-purple-brand border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs uppercase tracking-wider">Loading event details...</p>
        </div>
      </main>
    );
  }

  if (notFound || !event) {
    return (
      <main className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-4 min-h-[70vh]">
        <h1 className="font-display text-3xl text-charcoal">Event Not Found</h1>
        <p className="text-sm text-charcoal-muted">
          This event or campaign may have closed or is no longer published.
        </p>
        <Link
          href="/events"
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
        >
          <ArrowLeft size={14} /> Browse Events
        </Link>
      </main>
    );
  }

  const theme = getEventThemeStyles(
    event.theme_preset,
    event.surface_mode,
    event.accent_color
  );
  const totalReceiptAmount = receipts.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const isFull =
    event.remaining_slots !== null &&
    event.remaining_slots !== undefined &&
    event.remaining_slots <= 0;

  return (
    <main
      className="pt-24 pb-20 px-6 min-h-screen transition-colors"
      style={{ backgroundColor: theme.pageBg }}
    >
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/events"
            className={`inline-flex items-center gap-1.5 text-xs font-medium hover:underline ${
              theme.isDark ? "text-white/75" : "text-charcoal-muted"
            }`}
          >
            <ArrowLeft size={14} /> All Events & Campaigns
          </Link>
          <span
            className="px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider text-white"
            style={{ backgroundColor: theme.accent }}
          >
            {event.badge_text}
          </span>
        </div>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Left Pitch / Story Panel */}
          <section
            className={`lg:col-span-7 rounded-3xl p-8 sm:p-10 space-y-6 border shadow-xl relative overflow-hidden ${
              theme.storyIsDark
                ? "text-white border-white/10"
                : "text-charcoal border-border-light"
            }`}
            style={{ background: theme.storyBg }}
          >
            {event.cover_image_url && (
              <div className="h-52 -mx-8 -mt-8 sm:-mx-10 sm:-mt-10 mb-6 overflow-hidden relative">
                <img
                  src={event.cover_image_url}
                  alt={event.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {event.event_date_label && (
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                    theme.storyIsDark
                      ? "bg-white/10 border-white/20 text-white"
                      : "bg-canvas-subtle border-border-light text-charcoal"
                  }`}
                >
                  <Calendar size={13} style={{ color: theme.accent }} />
                  {event.event_date_label}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold ${
                  event.is_paid
                    ? "bg-amber-500/20 text-amber-300 border border-amber-400/30"
                    : "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                }`}
              >
                {event.is_paid ? `Ticket: ${fmtNgn(event.ticket_price)}` : "Free Registration"}
              </span>
              {event.remaining_slots !== null && event.remaining_slots !== undefined && (
                <span className="text-xs opacity-75">
                  {event.remaining_slots} slot{event.remaining_slots === 1 ? "" : "s"} remaining
                </span>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-5xl leading-[1.08]">
              {event.headline || event.title}
            </h1>

            {event.subtitle && (
              <p
                className={`text-base leading-relaxed font-light ${
                  theme.storyIsDark ? "text-white/80" : "text-charcoal-muted"
                }`}
              >
                {event.subtitle}
              </p>
            )}

            {event.show_countdown && event.countdown_at && (
              <div className="pt-2 space-y-2">
                <p className="text-[11px] uppercase tracking-wider font-semibold opacity-75 flex items-center gap-1.5">
                  <Clock size={12} style={{ color: theme.accent }} /> Closing Countdown
                </p>
                <CountdownDisplay targetIso={event.countdown_at} accent={theme.accent} />
              </div>
            )}

            {(event.highlights_json || []).length > 0 && (
              <div className="space-y-4 pt-2">
                {event.highlights_json.map((h, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-4 p-4 rounded-2xl border ${
                      theme.storyIsDark
                        ? "bg-white/5 border-white/10"
                        : "bg-canvas-subtle border-border-light"
                    }`}
                  >
                    <span className="text-2xl leading-none shrink-0">{h.icon || "✨"}</span>
                    <div>
                      <h3 className="text-sm font-semibold">{h.title}</h3>
                      {h.description && (
                        <p
                          className={`text-xs mt-1 leading-relaxed ${
                            theme.storyIsDark ? "text-white/75" : "text-charcoal-muted"
                          }`}
                        >
                          {h.description}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Right Form Card */}
          <section className="lg:col-span-5 bg-canvas rounded-3xl border border-border-light shadow-xl p-6 sm:p-8 space-y-5">
            {isFull && !successData ? (
              <div className="py-10 text-center space-y-3">
                <h2 className="text-xl font-semibold text-charcoal">Registration Closed</h2>
                <p className="text-sm text-charcoal-muted">
                  All {event.max_slots} slots for this event have been claimed.
                </p>
              </div>
            ) : successData ? (
              <div className="py-6 text-center space-y-4">
                <CheckCircle2
                  size={44}
                  className="mx-auto"
                  style={{ color: theme.accent }}
                />
                <span
                  className="inline-block text-[11px] font-semibold uppercase tracking-wider px-3 py-1 rounded-full text-white"
                  style={{ backgroundColor: theme.accent }}
                >
                  {successData.payment_status === "pending"
                    ? "Receipt Submitted"
                    : "You're Confirmed"}
                </span>
                <h2 className="font-display text-2xl text-charcoal">
                  {successData.payment_status === "pending"
                    ? `Thank you, ${form.full_name.split(" ")[0]}`
                    : `Welcome in, ${form.full_name.split(" ")[0]}!`}
                </h2>
                <p className="text-sm text-charcoal-muted leading-relaxed">
                  {successData.payment_status === "pending"
                    ? `We've received your registration and ${receipts.length} payment receipt${
                        receipts.length > 1 ? "s" : ""
                      } totaling ${fmtNgn(totalReceiptAmount)}. Our Accounts team will verify it and email your access details to ${form.email}.`
                    : `Your spot for ${event.title} is confirmed! We've also emailed confirmation details to ${form.email}.`}
                </p>

                <div className="space-y-2.5 pt-2">
                  {successData.whatsapp_group_url && (
                    <a
                      href={successData.whatsapp_group_url}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-semibold text-white shadow-md"
                      style={{ backgroundColor: theme.accent }}
                    >
                      Join Event WhatsApp Group <ExternalLink size={15} />
                    </a>
                  )}
                  {successData.meeting_url && (
                    <a
                      href={successData.meeting_url}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-medium border border-border-light text-charcoal hover:bg-canvas-subtle"
                    >
                      Open Event Access Link <ExternalLink size={14} />
                    </a>
                  )}
                  {successData.brochure_url && (
                    <a
                      href={successData.brochure_url}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-medium border border-border-light text-charcoal hover:bg-canvas-subtle"
                    >
                      Download Event Brief / Brochure <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  {event.layout_preset === "campaign" && (
                    <p
                      className="text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: theme.accent }}
                    >
                      Step {wizardStep} of 2 —{" "}
                      {wizardStep === 1 ? "Your Details" : "Referral & Payment"}
                    </p>
                  )}
                  <h2 className="font-display text-2xl text-charcoal">
                    {event.layout_preset === "campaign"
                      ? wizardStep === 1
                        ? "Reserve Your Spot"
                        : "Connect & Complete"
                      : "Secure Your Seat"}
                  </h2>
                  <p className="text-xs text-charcoal-muted">
                    {event.is_paid
                      ? `Registration fee: ${fmtNgn(event.ticket_price)}. Transfer proof required.`
                      : "Fill out your details below to register immediately."}
                  </p>
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-red-stat/10 border border-red-stat/20 text-xs text-red-stat">
                    {error}
                  </div>
                )}

                {/* Paid Transfer Bank Info + Multi-Receipt Helper */}
                {(() => {
                  const showPaidSection =
                    event.is_paid &&
                    (event.layout_preset === "webinar" || wizardStep === 2);
                  const showRefSection =
                    event.enable_referral_step &&
                    (event.layout_preset === "webinar" || wizardStep === 2);

                  const detailsFields = (
                    <div className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-medium text-charcoal mb-1">
                          Full Name *
                        </label>
                        <input
                          required
                          value={form.full_name}
                          onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                          placeholder="e.g. Adebayo Johnson"
                          className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-charcoal mb-1">
                          Phone Number *
                        </label>
                        <input
                          required
                          type="tel"
                          value={form.phone}
                          onChange={(e) => setForm({ ...form, phone: e.target.value })}
                          placeholder="e.g. +234 800 000 0000"
                          className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-charcoal mb-1">
                          Email Address *
                        </label>
                        <input
                          required
                          type="email"
                          value={form.email}
                          onChange={(e) => setForm({ ...form, email: e.target.value })}
                          placeholder="you@example.com"
                          className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                      </div>
                      {event.require_occupation && (
                        <div>
                          <label className="block text-xs font-medium text-charcoal mb-1">
                            Occupation *
                          </label>
                          <input
                            required
                            value={form.occupation}
                            onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                            placeholder="e.g. Business Owner, Engineer"
                            className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                      )}
                      {event.require_heard_from && (
                        <div>
                          <label className="block text-xs font-medium text-charcoal mb-1">
                            How did you hear about this? *
                          </label>
                          <select
                            required
                            value={form.heard_from}
                            onChange={(e) => setForm({ ...form, heard_from: e.target.value })}
                            className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg bg-canvas"
                          >
                            <option value="">-- Select Option --</option>
                            {HEARD_FROM_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );

                  const referralFields = showRefSection && (
                    <div className="p-4 rounded-xl bg-canvas-subtle border border-border-light space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-medium text-charcoal">
                        <span className="inline-flex items-center gap-1.5">
                          <Link2 size={13} style={{ color: theme.accent }} />
                          Referral Code (Optional)
                        </span>
                        <span className="text-[11px] text-charcoal-faint">Optional</span>
                      </div>
                      <input
                        value={form.referral_code}
                        onChange={(e) =>
                          setForm({ ...form, referral_code: e.target.value.toUpperCase() })
                        }
                        placeholder="e.g. DRS-REF-XXXX or DRS-MKT-01"
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas font-mono"
                      />
                      {referralMatch.found && (
                        <p className="text-[11px] text-green-stat font-medium">
                          Connected with {referralMatch.name} ({referralMatch.code})
                        </p>
                      )}
                      {!referralMatch.found && (
                        <div>
                          <label className="block text-[11px] text-charcoal-muted mb-1">
                            Or type who referred you (Name / Phone if no code)
                          </label>
                          <input
                            value={form.referred_by_text}
                            onChange={(e) =>
                              setForm({ ...form, referred_by_text: e.target.value })
                            }
                            placeholder="e.g. Tunde Bakare (0803...)"
                            className="w-full px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                      )}
                    </div>
                  );

                  const paidFields = showPaidSection && (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl bg-purple-soft/50 border border-purple-brand/20 text-xs space-y-1">
                        <p className="font-semibold text-purple-brand flex items-center gap-1.5">
                          <Building2 size={13} /> Corporate Transfer Account
                        </p>
                        <p className="text-charcoal">
                          <strong>Zenith Bank Plc</strong> · <strong>De Reality Spec Ltd.</strong> ·{" "}
                          <strong>1017506001</strong>
                        </p>
                        <p className="text-charcoal-muted">
                          Amount Due: {fmtNgn(event.ticket_price)} (Upload multiple receipts if paid in split transfers)
                        </p>
                      </div>

                      {receipts.map((r, idx) => (
                        <div
                          key={r.id}
                          className="p-3 rounded-xl border border-border-light bg-canvas-subtle space-y-2"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 font-medium text-charcoal truncate">
                              <FileCheck2 size={13} className="text-green-stat shrink-0" />
                              #{idx + 1}: {r.fileName}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setReceipts((prev) => prev.filter((item) => item.id !== r.id))
                              }
                              className="text-charcoal-faint hover:text-red-stat"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              min={1}
                              required
                              placeholder="Amount (₦)"
                              value={r.amount}
                              onChange={(e) =>
                                setReceipts((prev) =>
                                  prev.map((item) =>
                                    item.id === r.id ? { ...item, amount: e.target.value } : item
                                  )
                                )
                              }
                              className="px-2.5 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                            />
                            <input
                              placeholder="Transfer Ref (opt)"
                              value={r.reference}
                              onChange={(e) =>
                                setReceipts((prev) =>
                                  prev.map((item) =>
                                    item.id === r.id ? { ...item, reference: e.target.value } : item
                                  )
                                )
                              }
                              className="px-2.5 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                            />
                          </div>
                        </div>
                      ))}

                      <label className="flex items-center justify-center gap-2 p-3.5 border-2 border-dashed border-border-light rounded-xl cursor-pointer hover:bg-canvas-subtle text-xs text-charcoal-muted">
                        {uploading ? (
                          "Uploading receipt..."
                        ) : receipts.length > 0 ? (
                          <>
                            <Plus size={14} /> Add Another Transfer Receipt
                          </>
                        ) : (
                          <>
                            <Upload size={14} /> Upload Proof of Transfer Receipt *
                          </>
                        )}
                        <input
                          type="file"
                          multiple
                          accept="image/*,.pdf"
                          className="hidden"
                          onChange={(e) => {
                            handleUploadReceipts(e.target.files);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  );

                  if (event.layout_preset === "campaign") {
                    return wizardStep === 1 ? (
                      <div className="space-y-4">
                        {detailsFields}
                        <button
                          type="button"
                          onClick={() => {
                            setError("");
                            if (!validateDetails()) return;
                            setWizardStep(2);
                          }}
                          className="w-full inline-flex items-center justify-center gap-2 py-3 text-sm font-semibold text-white rounded-xl"
                          style={{ backgroundColor: theme.accent }}
                        >
                          Continue <ArrowRight size={15} />
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleCampaignStep2Submit} className="space-y-4">
                        <button
                          type="button"
                          onClick={() => setWizardStep(1)}
                          className="text-xs text-charcoal-muted hover:text-charcoal inline-flex items-center gap-1"
                        >
                          <ArrowLeft size={12} /> Edit Details ({form.full_name})
                        </button>
                        {referralFields}
                        {paidFields}
                        <button
                          type="submit"
                          disabled={submitting || uploading}
                          className="w-full inline-flex items-center justify-center gap-2 py-3 text-sm font-semibold text-white rounded-xl disabled:opacity-60"
                          style={{ backgroundColor: theme.accent }}
                        >
                          {submitting
                            ? "Submitting..."
                            : event.is_paid
                            ? "Submit Registration & Proof of Transfer"
                            : "Complete Registration"}
                        </button>
                      </form>
                    );
                  }

                  return (
                    <form onSubmit={handleWebinarSubmit} className="space-y-4">
                      {detailsFields}
                      {referralFields}
                      {paidFields}
                      <button
                        type="submit"
                        disabled={submitting || uploading}
                        className="w-full inline-flex items-center justify-center gap-2 py-3 text-sm font-semibold text-white rounded-xl disabled:opacity-60"
                        style={{ backgroundColor: theme.accent }}
                      >
                        {submitting
                          ? "Submitting..."
                          : event.is_paid
                          ? "Book Seat & Submit Proof of Transfer"
                          : event.whatsapp_group_url
                          ? "Register & Get WhatsApp Group Link"
                          : "Secure My Seat"}
                      </button>
                    </form>
                  );
                })()}

                <p className="text-[11px] text-charcoal-faint flex items-center justify-center gap-1.5 pt-1">
                  <ShieldCheck size={13} /> De Reality Spec Ltd. — Verified Registration
                </p>
              </>
            )}
          </section>
        </div>
      </div>

      {/* Countdown Urgency Modal */}
      {showCountdownModal && event.countdown_at && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-slate-900 text-white rounded-2xl border border-white/15 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full"
                style={{ backgroundColor: theme.accent }}
              >
                Time Sensitive
              </span>
              <button
                type="button"
                onClick={() => {
                  sessionStorage.setItem(`countdown_seen_${event.slug}`, "true");
                  setShowCountdownModal(false);
                }}
                className="text-white/60 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <h3 className="font-display text-2xl">{event.title}</h3>
            <p className="text-xs text-white/75 leading-relaxed">
              {event.event_date_label || "Limited registration window closing soon."}
            </p>
            <CountdownDisplay targetIso={event.countdown_at} accent={theme.accent} />
            <button
              type="button"
              onClick={() => {
                sessionStorage.setItem(`countdown_seen_${event.slug}`, "true");
                setShowCountdownModal(false);
              }}
              className="w-full py-2.5 rounded-xl text-sm font-semibold text-white"
              style={{ backgroundColor: theme.accent }}
            >
              Continue to Registration
            </button>
          </div>
        </div>
      )}

      {/* Blank Referral Check Modal (Campaign Wizard) */}
      {blankRefWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-canvas rounded-2xl border border-border-light p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-brand">
                <Sparkles size={14} /> Quick Check
              </span>
              <button type="button" onClick={() => setBlankRefWarning(false)}>
                <X size={16} />
              </button>
            </div>
            <h3 className="text-base font-semibold text-charcoal">
              Proceed without entering who referred you?
            </h3>
            <p className="text-xs text-charcoal-muted leading-relaxed">
              You&apos;re welcome to register directly. If a friend or marketer invited you, adding their code or name lets us credit them.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBlankRefWarning(false)}
                className="flex-1 py-2 text-xs font-medium border border-border-light rounded-lg text-charcoal"
              >
                Go Back & Add Referrer
              </button>
              <button
                type="button"
                onClick={executeRegistration}
                className="flex-1 py-2 text-xs font-semibold text-white rounded-lg"
                style={{ backgroundColor: theme.accent }}
              >
                Continue Without Referrer
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
