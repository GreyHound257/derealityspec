"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Upload,
  CheckCircle2,
  Building2,
  Shield,
  Trash2,
  Plus,
  FileCheck2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn } from "@/lib/format";
import { useCms } from "@/components/landing/CmsProvider";
import { getReferralCookie, setReferralCookie } from "@/components/landing/ReferralTracker";
import {
  lookupReferralCode,
  validateEmailWithTypoCheck,
  type ReferralLookupResult,
} from "@/lib/referralHelpers";

interface PublicSizeOption {
  label: string;
  size_sqm: number;
  price: number;
}

interface PublicEstate {
  id: string;
  name: string;
  location?: string;
  starting_price: number;
  available_plots: number;
  size_options?: PublicSizeOption[];
}

interface ProofReceiptDraft {
  id: string;
  fileName: string;
  url: string;
  amount: string;
  reference: string;
}

export default function PublicRegisterPage() {
  const { settings } = useCms();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [estates, setEstates] = useState<PublicEstate[]>([]);
  const [loadingEstates, setLoadingEstates] = useState(true);

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    address: "",
    referral_code: "",
    referred_by_text: "",
    estate_id: "",
    purpose: "Purchase Land / Outright",
    size_option_key: "",
    preferred_size_sqm: "",
    preferred_package: "",
  });

  const [referralMatch, setReferralMatch] = useState<ReferralLookupResult>({ found: false });
  const [proofReceipts, setProofReceipts] = useState<ProofReceiptDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get("ref") || getReferralCookie();
    const estateParam = params.get("estate") || "";
    if (refParam) setReferralCookie(refParam);

    apiFetch("/estates/public")
      .then((list: PublicEstate[]) => {
        setEstates(list || []);
        const initialEstate =
          (list || []).find((e) => e.id === estateParam) || list?.[0] || null;
        const firstOpt = initialEstate?.size_options?.[0];
        setForm((prev) => ({
          ...prev,
          referral_code: refParam || prev.referral_code,
          estate_id: initialEstate?.id || "",
          size_option_key: firstOpt ? "0" : "custom",
          preferred_size_sqm: firstOpt ? String(firstOpt.size_sqm) : "",
          preferred_package: firstOpt ? firstOpt.label : "",
        }));
      })
      .catch(() => {})
      .finally(() => setLoadingEstates(false));
  }, []);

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

  const selectedEstate = estates.find((e) => e.id === form.estate_id) || null;
  const sizeOptions = selectedEstate?.size_options || [];
  const isPaying = form.purpose !== "Inquiry Only";
  const selectedSizeOpt =
    form.size_option_key !== "custom" && form.size_option_key !== ""
      ? sizeOptions[Number(form.size_option_key)] || null
      : null;

  const totalReceiptAmount = proofReceipts.reduce(
    (sum, r) => sum + (Number(r.amount) || 0),
    0
  );

  const handleSelectEstate = (estateId: string) => {
    const est = estates.find((e) => e.id === estateId);
    const firstOpt = est?.size_options?.[0];
    setForm((prev) => ({
      ...prev,
      estate_id: estateId,
      size_option_key: firstOpt ? "0" : "custom",
      preferred_size_sqm: firstOpt ? String(firstOpt.size_sqm) : "",
      preferred_package: firstOpt ? firstOpt.label : "",
    }));
  };

  const handleUploadReceipts = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError("");
    const uploaded: ProofReceiptDraft[] = [];
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await apiFetch("/payments/upload-receipt", {
          method: "POST",
          body: fd,
        });
        uploaded.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName: file.name,
          url: res.url,
          amount:
            proofReceipts.length === 0 && uploaded.length === 0 && selectedSizeOpt
              ? String(selectedSizeOpt.price)
              : "",
          reference: "",
        });
      }
      setProofReceipts((prev) => [...prev, ...uploaded]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to upload receipt");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (isPaying) {
      if (proofReceipts.length === 0) {
        setError(
          "Proof of Transfer is required for land purchases and deposits. Upload at least one receipt or choose Inquiry Only."
        );
        return;
      }
      const invalidAmt = proofReceipts.some(
        (r) => !r.amount || Number(r.amount) <= 0
      );
      if (invalidAmt) {
        setError("Please enter the amount transferred (₦) for each uploaded receipt.");
        return;
      }
    }

    setSubmitting(true);
    try {
      await apiFetch("/auth/register-client", {
        method: "POST",
        body: JSON.stringify({
          full_name: form.full_name,
          email: form.email,
          phone: form.phone || null,
          address: form.address || null,
          referral_code: form.referral_code || null,
          referred_by_text: form.referred_by_text.trim() || null,
          estate_id: form.estate_id || null,
          purpose: form.purpose,
          preferred_size_sqm: form.preferred_size_sqm
            ? Number(form.preferred_size_sqm)
            : null,
          preferred_package: form.preferred_package || null,
          proof_receipts: isPaying
            ? proofReceipts.map((r) => ({
                url: r.url,
                amount: Number(r.amount),
                reference: r.reference.trim() || null,
              }))
            : [],
          payment_method: "Bank Transfer",
        }),
      });
      setStep(3);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="pt-28 pb-20 px-6 bg-canvas-subtle min-h-[85vh]">
      <div className="max-w-2xl mx-auto bg-canvas rounded-2xl border border-border-light shadow-sm overflow-hidden">
        <div className="bg-purple-brand text-white px-8 py-6">
          <div className="flex items-center gap-2 text-xs text-white/70 uppercase tracking-wider mb-1">
            <Shield size={13} /> Investor Onboarding
          </div>
          <h1 className="font-display text-2xl sm:text-3xl">
            Invest or Inquire About Land
          </h1>
          <p className="text-sm text-white/75 mt-1">
            Complete the two-step registration. Our team allocates verified plots once payment is confirmed.
          </p>
        </div>

        <div className="p-8">
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-stat/10 border border-red-stat/20 text-sm text-red-stat">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs font-semibold text-purple-brand uppercase tracking-wider pb-2 border-b border-border-faint">
                <span>Step 1 of 2 — Investor Details</span>
                {form.referral_code && (
                  <span className="px-2.5 py-0.5 rounded-full bg-green-stat/10 text-green-stat font-mono normal-case">
                    Ref: {form.referral_code}
                  </span>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1">
                    Full Name *
                  </label>
                  <input
                    required
                    name="full_name"
                    autoComplete="name"
                    value={form.full_name}
                    onChange={(e) =>
                      setForm({ ...form, full_name: e.target.value })
                    }
                    placeholder="e.g. Adebayo Johnson"
                    className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg"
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
                    className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1">
                    Phone Number
                  </label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+234 800 000 0000"
                    className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1">
                    Referral Code (Optional)
                  </label>
                  <input
                    value={form.referral_code}
                    onChange={(e) =>
                      setForm({ ...form, referral_code: e.target.value.toUpperCase() })
                    }
                    placeholder={`e.g. ${settings.referral_prefix || "DRS"}-MKT-01 or ${settings.referral_prefix || "DRS"}-REF-XXXX`}
                    className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg font-mono"
                  />
                  {referralMatch.found && (
                    <p className="text-[11px] text-green-stat mt-1 font-medium">
                      Connected with {referralMatch.name} ({referralMatch.code})
                    </p>
                  )}
                </div>
              </div>

              {!referralMatch.found && (
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1">
                    Or Name / Phone of Who Referred You (Optional — if you don&apos;t have a code)
                  </label>
                  <input
                    value={form.referred_by_text}
                    onChange={(e) =>
                      setForm({ ...form, referred_by_text: e.target.value })
                    }
                    placeholder="e.g. Chidi Okafor (0803...)"
                    className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Residential Address
                </label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Street, City, State"
                  className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Select Estate
                </label>
                <select
                  value={form.estate_id}
                  onChange={(e) => handleSelectEstate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  {loadingEstates ? (
                    <option>Loading estates...</option>
                  ) : (
                    estates.map((es) => (
                      <option key={es.id} value={es.id}>
                        {es.name} ({es.available_plots} plots available)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!form.full_name.trim() || !form.email.trim()) {
                    setError("Please provide your full name and email address.");
                    return;
                  }
                  const emailErr = validateEmailWithTypoCheck(form.email);
                  if (emailErr) {
                    setError(emailErr);
                    return;
                  }
                  setError("");
                  setStep(2);
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-3 bg-purple-brand hover:bg-purple-deep text-white text-sm font-semibold rounded-lg transition-colors"
              >
                Continue to Step 2
                <ArrowRight size={15} />
              </button>
            </div>
          )}

          {step === 2 && (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="flex items-center justify-between text-xs font-semibold text-purple-brand uppercase tracking-wider pb-2 border-b border-border-faint">
                <span>Step 2 of 2 — Purpose, Size & Payment Proof</span>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-charcoal-muted hover:text-charcoal normal-case"
                >
                  ← Back
                </button>
              </div>

              {selectedEstate && (
                <div className="px-3.5 py-2.5 rounded-lg bg-canvas-subtle border border-border-faint text-xs text-charcoal-muted flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Selected Estate:{" "}
                    <strong className="text-charcoal">{selectedEstate.name}</strong>
                  </span>
                  <span>
                    {selectedEstate.available_plots} plots available · Starting{" "}
                    {fmtNgn(selectedEstate.starting_price)}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  What would you like to do? *
                </label>
                <div className="grid sm:grid-cols-3 gap-2">
                  {[
                    "Purchase Land / Outright",
                    "Installment / Initial Deposit",
                    "Inquiry Only",
                  ].map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setForm({ ...form, purpose: option })}
                      className={`px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors ${
                        form.purpose === option
                          ? "bg-purple-brand/10 border-purple-brand text-purple-brand"
                          : "bg-canvas border-border-light text-charcoal-muted hover:text-charcoal"
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Preferred Plot Size / Package
                </label>
                <select
                  value={form.size_option_key}
                  onChange={(e) => {
                    const key = e.target.value;
                    const opt = key !== "custom" ? sizeOptions[Number(key)] : null;
                    setForm({
                      ...form,
                      size_option_key: key,
                      preferred_size_sqm: opt ? String(opt.size_sqm) : "",
                      preferred_package: opt ? opt.label : "",
                    });
                  }}
                  className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  {sizeOptions.map((opt, idx) => (
                    <option key={`${opt.label}-${idx}`} value={String(idx)}>
                      {opt.label} — {fmtNgn(opt.price)}
                    </option>
                  ))}
                  <option value="custom">Other / Custom Plot Size (SQM)</option>
                </select>
                {form.size_option_key === "custom" && (
                  <div className="grid sm:grid-cols-2 gap-3 mt-2.5">
                    <input
                      type="number"
                      min={1}
                      placeholder="Preferred Size (SQM), e.g. 500"
                      value={form.preferred_size_sqm}
                      onChange={(e) =>
                        setForm({ ...form, preferred_size_sqm: e.target.value })
                      }
                      className="px-3 py-2 text-sm border border-border-light rounded-lg"
                    />
                    <input
                      placeholder="Package / Preference Note (optional)"
                      value={form.preferred_package}
                      onChange={(e) =>
                        setForm({ ...form, preferred_package: e.target.value })
                      }
                      className="px-3 py-2 text-sm border border-border-light rounded-lg"
                    />
                  </div>
                )}
              </div>

              {isPaying && (
                <>
                  <div className="p-4 rounded-xl bg-purple-soft/60 border border-purple-brand/20 text-xs space-y-1.5">
                    <p className="font-semibold text-purple-brand flex items-center gap-1.5">
                      <Building2 size={13} /> Corporate Bank Transfer Account
                    </p>
                    <p className="text-charcoal">
                      <strong>Bank:</strong> {settings.bank_name || "Zenith Bank Plc"} ·{" "}
                      <strong>Account Name:</strong> {settings.bank_account_name || settings.company_name} ·{" "}
                      <strong>Account No:</strong> {settings.bank_account_number || "1017506001"}
                    </p>
                    {settings.secondary_bank_name && settings.secondary_bank_account_number && (
                      <p className="text-charcoal">
                        <strong>Alt Bank:</strong> {settings.secondary_bank_name} ·{" "}
                        <strong>Account Name:</strong> {settings.secondary_bank_account_name || settings.company_name} ·{" "}
                        <strong>Account No:</strong> {settings.secondary_bank_account_number}
                      </p>
                    )}
                    {selectedSizeOpt && (
                      <p className="text-charcoal-muted">
                        Selected Package Price: {fmtNgn(selectedSizeOpt.price)} (Full or installment deposit accepted)
                      </p>
                    )}
                    <p className="text-charcoal-muted">
                      Specific plot numbers are officially assigned by our Allocation Team after Accounts confirms your transfer.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-charcoal">
                        Proof of Transfer Receipts *{" "}
                        <span className="text-charcoal-muted font-normal">
                          (Required — upload multiple if you paid in split transfers)
                        </span>
                      </label>
                      {proofReceipts.length > 0 && (
                        <span className="text-xs font-semibold text-green-stat">
                          Total Submitted: {fmtNgn(totalReceiptAmount)} ({proofReceipts.length}{" "}
                          {proofReceipts.length === 1 ? "receipt" : "receipts"})
                        </span>
                      )}
                    </div>

                    {proofReceipts.map((r, idx) => (
                      <div
                        key={r.id}
                        className="p-3.5 rounded-xl border border-border-light bg-canvas-subtle space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 text-xs font-medium text-charcoal">
                            <FileCheck2 size={14} className="text-green-stat shrink-0" />
                            <span className="truncate">
                              Receipt #{idx + 1}: {r.fileName}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setProofReceipts((prev) =>
                                prev.filter((item) => item.id !== r.id)
                              )
                            }
                            className="text-xs text-charcoal-faint hover:text-red-stat inline-flex items-center gap-1"
                          >
                            <Trash2 size={13} /> Remove
                          </button>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] text-charcoal-muted mb-1">
                              Amount Paid on This Receipt (₦) *
                            </label>
                            <input
                              type="number"
                              min={1}
                              required
                              placeholder="e.g. 100000"
                              value={r.amount}
                              onChange={(e) =>
                                setProofReceipts((prev) =>
                                  prev.map((item) =>
                                    item.id === r.id
                                      ? { ...item, amount: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-charcoal-muted mb-1">
                              Bank Reference / Sender Note (Optional)
                            </label>
                            <input
                              placeholder="e.g. Transfer 1 of 2"
                              value={r.reference}
                              onChange={(e) =>
                                setProofReceipts((prev) =>
                                  prev.map((item) =>
                                    item.id === r.id
                                      ? { ...item, reference: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                            />
                          </div>
                        </div>
                      </div>
                    ))}

                    <label className="flex items-center justify-center gap-2 p-4 border-2 border-dashed border-border-light rounded-xl cursor-pointer hover:bg-canvas-subtle transition-colors text-xs text-charcoal-muted">
                      {uploading ? (
                        <>Uploading receipt(s)...</>
                      ) : proofReceipts.length > 0 ? (
                        <>
                          <Plus size={15} /> Upload Another Transfer Receipt (PNG/JPG/PDF)
                        </>
                      ) : (
                        <>
                          <Upload size={15} /> Click to Upload Proof of Transfer Receipt(s) (PNG/JPG/PDF)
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
                </>
              )}

              <button
                type="submit"
                disabled={submitting || uploading}
                className="w-full py-3 bg-purple-brand hover:bg-purple-deep text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
              >
                {submitting
                  ? "Submitting Registration..."
                  : isPaying
                  ? "Submit Registration & Proof of Transfer"
                  : "Submit Investor Inquiry"}
              </button>
            </form>
          )}

          {step === 3 && (
            <div className="py-8 text-center space-y-4">
              <CheckCircle2 size={44} className="mx-auto text-green-stat" />
              <h3 className="text-xl font-semibold text-charcoal">
                Registration Received
              </h3>
              <p className="text-sm text-charcoal-muted max-w-md mx-auto">
                Thank you, <strong>{form.full_name}</strong>.{" "}
                {isPaying
                  ? `Your ${proofReceipts.length} transfer receipt${
                      proofReceipts.length > 1 ? "s" : ""
                    } totaling ${fmtNgn(totalReceiptAmount)} ${
                      proofReceipts.length > 1 ? "have" : "has"
                    } been logged for Accounts verification and official plot allocation${
                      form.preferred_package ? ` (${form.preferred_package})` : ""
                    }.`
                  : "An investment advisor from De Reality Spec Ltd. will contact you shortly."}
              </p>
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
              >
                Return to Home
              </Link>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
