"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Upload, CheckCircle2, Building2, Shield } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn } from "@/lib/format";
import { getReferralCookie, setReferralCookie } from "@/components/landing/ReferralTracker";

interface PublicPlotOption {
  id: string;
  plot_number: string;
  size_sqm: number;
  total_price: number;
}

interface PublicEstate {
  id: string;
  name: string;
  location?: string;
  starting_price: number;
  available_plots: number;
  available_plot_options: PublicPlotOption[];
}

export default function PublicRegisterPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [estates, setEstates] = useState<PublicEstate[]>([]);
  const [loadingEstates, setLoadingEstates] = useState(true);

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    address: "",
    referral_code: "",
    estate_id: "",
    plot_id: "",
    amount: "",
    proof_of_receipt_url: "",
  });

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [receiptFileName, setReceiptFileName] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get("ref") || getReferralCookie();
    const estateParam = params.get("estate") || "";
    if (refParam) setReferralCookie(refParam);

    apiFetch("/estates/public")
      .then((list: PublicEstate[]) => {
        setEstates(list || []);
        setForm((prev) => ({
          ...prev,
          referral_code: refParam || prev.referral_code,
          estate_id: estateParam || list?.[0]?.id || "",
        }));
      })
      .catch(() => {})
      .finally(() => setLoadingEstates(false));
  }, []);

  const selectedEstate = estates.find((e) => e.id === form.estate_id) || null;
  const availablePlots = selectedEstate?.available_plot_options || [];
  const selectedPlot = availablePlots.find((p) => p.id === form.plot_id) || null;

  const handleUploadReceipt = async (file: File) => {
    setUploading(true);
    setError("");
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await apiFetch("/payments/upload-receipt", {
        method: "POST",
        body: fd,
      });
      setForm((prev) => ({ ...prev, proof_of_receipt_url: res.url }));
      setReceiptFileName(file.name);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to upload receipt");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await apiFetch("/auth/register-client", {
        method: "POST",
        body: JSON.stringify({
          full_name: form.full_name,
          email: form.email,
          phone: form.phone || null,
          address: form.address || null,
          referral_code: form.referral_code || null,
          estate_id: form.estate_id || null,
          plot_id: form.plot_id || null,
          amount: form.amount ? Number(form.amount) : null,
          proof_of_receipt_url: form.proof_of_receipt_url || null,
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
            Reserve Your Verified Plot
          </h1>
          <p className="text-sm text-white/75 mt-1">
            Complete the two-step registration and submit transfer proof for instant accounting review.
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
                    Agent Referral Code (Optional)
                  </label>
                  <input
                    value={form.referral_code}
                    onChange={(e) =>
                      setForm({ ...form, referral_code: e.target.value })
                    }
                    placeholder="e.g. DRS-MKT-01"
                    className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg font-mono"
                  />
                </div>
              </div>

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
                  onChange={(e) =>
                    setForm({ ...form, estate_id: e.target.value, plot_id: "" })
                  }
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
                <span>Step 2 of 2 — Plot & Proof of Transfer</span>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-charcoal-muted hover:text-charcoal normal-case"
                >
                  ← Back
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Select Plot to Reserve (Optional for general inquiry)
                </label>
                <select
                  value={form.plot_id}
                  onChange={(e) => {
                    const p = availablePlots.find(
                      (x) => x.id === e.target.value
                    );
                    setForm({
                      ...form,
                      plot_id: e.target.value,
                      amount: p ? String(p.total_price) : form.amount,
                    });
                  }}
                  className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="">-- General Estate Inquiry Only --</option>
                  {availablePlots.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.plot_number} — {p.size_sqm} SQM ({fmtNgn(p.total_price)})
                    </option>
                  ))}
                </select>
              </div>

              {form.plot_id && (
                <>
                  <div className="p-4 rounded-xl bg-purple-soft/60 border border-purple-brand/20 text-xs space-y-1">
                    <p className="font-semibold text-purple-brand flex items-center gap-1.5">
                      <Building2 size={13} /> Corporate Bank Transfer Account
                    </p>
                    <p className="text-charcoal">
                      <strong>Bank:</strong> Zenith Bank Plc ·{" "}
                      <strong>Account Name:</strong> De Reality Spec Ltd. ·{" "}
                      <strong>Account No:</strong> 1017506001
                    </p>
                    {selectedPlot && (
                      <p className="text-charcoal-muted">
                        Plot Price: {fmtNgn(selectedPlot.total_price)} (Partial or full deposit accepted)
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-charcoal mb-1">
                      Amount Transferred (₦)
                    </label>
                    <input
                      type="number"
                      value={form.amount}
                      onChange={(e) =>
                        setForm({ ...form, amount: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 text-sm border border-border-light rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-charcoal mb-1">
                      Upload Proof of Transfer Receipt (PNG/JPG/PDF)
                    </label>
                    <label className="flex items-center justify-center gap-2 p-4 border-2 border-dashed border-border-light rounded-xl cursor-pointer hover:bg-canvas-subtle transition-colors text-xs text-charcoal-muted">
                      <Upload size={15} />
                      {uploading
                        ? "Uploading receipt..."
                        : receiptFileName
                        ? `Uploaded: ${receiptFileName}`
                        : "Click to select bank transfer receipt"}
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadReceipt(f);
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
                  : form.plot_id
                  ? "Submit Registration & Proof of Transfer"
                  : "Complete Investor Registration"}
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
                {form.plot_id
                  ? "Your plot has been placed in Pending Verification while our accounts team confirms your transfer receipt."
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
