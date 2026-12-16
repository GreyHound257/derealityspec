"use client";

import { useEffect, useState } from "react";
import {
  Download,
  Search,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Mail,
  Plus,
  Check,
  X,
  AlertTriangle,
  Percent,
} from "lucide-react";
import { apiFetch, BACKEND_ORIGIN } from "@/lib/api";
import { fmtNgn, fmtDate, downloadCsv } from "@/lib/format";
import { usePortalContext } from "@/app/(portal)/context";
import { hasUserPermission } from "@/lib/rbac";

interface PaymentItem {
  id: string;
  plot_id?: string | null;
  client_id?: string;
  amount: number;
  payment_method: string;
  bank_description?: string;
  payment_date?: string;
  status: string;
  proof_of_receipt_url?: string;
  created_at: string;
  client_name?: string;
  plot_number?: string;
  estate_name?: string;
}

interface DebtorItem {
  plot_id: string;
  client_id: string;
  client_name: string;
  client_email: string;
  client_phone: string;
  estate_name?: string;
  plot_number?: string;
  property: string;
  base_price?: number;
  interest?: number;
  total: number;
  paid: number;
  balance: number;
  monthly_due?: number;
  due_date?: string;
  due_soon?: boolean;
}

interface DebtorWarningsSummary {
  overdue_count: number;
  due_soon_count: number;
  days_before_due: number;
  default_interest_rate_pct: number;
}

interface ExpenseItem {
  id: string;
  expense_type: string;
  item: string;
  given_to_name?: string;
  amount: number;
  expense_date: string;
  description?: string;
  approved_by_name?: string;
}

export default function SalesPayments() {
  const { currentUser } = usePortalContext();
  const [tab, setTab] = useState<"payments" | "debtors" | "expenses">(
    "payments"
  );
  const [debtorBucket, setDebtorBucket] = useState<
    "overdue" | "due" | "in_future" | "no_due_date"
  >("overdue");

  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [debtors, setDebtors] = useState<{
    overdue: DebtorItem[];
    due: DebtorItem[];
    in_future: DebtorItem[];
    no_due_date: DebtorItem[];
  }>({
    overdue: [],
    due: [],
    in_future: [],
    no_due_date: [],
  });
  const [debtorWarnings, setDebtorWarnings] = useState<DebtorWarningsSummary>({
    overdue_count: 0,
    due_soon_count: 0,
    days_before_due: 7,
    default_interest_rate_pct: 5,
  });
  const [penaltyTarget, setPenaltyTarget] = useState<DebtorItem | null>(null);
  const [penaltyForm, setPenaltyForm] = useState<{
    mode: "percent" | "fixed";
    base: "monthly" | "balance" | "total";
    value: string;
    note: string;
  }>({
    mode: "percent",
    base: "monthly",
    value: "5",
    note: "",
  });
  const [runningWarnings, setRunningWarnings] = useState(false);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [staff, setStaff] = useState<{ id: string; full_name: string }[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "approved" | "rejected"
  >("all");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Expense form
  const [expForm, setExpForm] = useState({
    expense_type: "AIRTIME",
    item: "",
    given_to_id: "",
    amount: "",
    expense_date: new Date().toISOString().slice(0, 10),
    description: "",
  });

  const notify = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  };

  const loadAll = async () => {
    try {
      const [pay, deb, exp, st] = await Promise.all([
        apiFetch("/payments/"),
        apiFetch("/clients/debtors/list"),
        apiFetch("/payments/expenses/list"),
        apiFetch("/staff/"),
      ]);
      setPayments(pay || []);
      setDebtors({
        overdue: deb?.overdue || [],
        due: deb?.due || [],
        in_future: deb?.in_future || [],
        no_due_date: deb?.no_due_date || [],
      });
      if (deb?.warnings) {
        setDebtorWarnings(deb.warnings);
      }
      setExpenses(exp || []);
      setStaff(st || []);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to load finance");
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApprove = async (id: string) => {
    try {
      await apiFetch(`/payments/${id}/approve`, {
        method: "PATCH",
        body: JSON.stringify({
          verified_by_admin_id: currentUser?.id,
          commission_percentage: 10.0,
        }),
      });
      notify("ok", "Payment approved, plot updated & agent commission logged");
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Approval failed");
    }
  };

  const handleReject = async (id: string) => {
    if (!confirm("Reject this pending payment receipt?")) return;
    try {
      await apiFetch(`/payments/${id}/reject`, { method: "PATCH" });
      notify("ok", "Payment rejected");
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Rejection failed");
    }
  };

  const handleSendDebtorReminder = async (d: DebtorItem) => {
    if (!d.client_email) {
      notify("err", "Client has no email address");
      return;
    }
    try {
      const resp = await apiFetch("/crm/email/send", {
        method: "POST",
        body: JSON.stringify({
          recipients: [d.client_email],
          subject: `Payment Balance Reminder — ${d.property}`,
          body_html: `<p>Dear ${d.client_name},</p><p>This is a reminder regarding your outstanding balance of <strong>${fmtNgn(
            d.balance
          )}</strong> on <strong>${d.property}</strong>${
            d.due_date ? ` (Due Date: ${d.due_date})` : ""
          }.</p><p>Regards,<br/>De Reality Spec Ltd.</p>`,
          category: "debtor",
        }),
      });
      const first = Array.isArray(resp?.results) ? resp.results[0] : null;
      if (first?.status === "failed") {
        notify("err", `Reminder failed: ${first.detail || "Check Email Logs"}`);
      } else {
        notify("ok", `Reminder email ${first?.status === "sent" ? "sent" : "logged"} to ${d.client_email}`);
      }
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to send reminder");
    }
  };

  const canApplyPenalty = hasUserPermission(
    currentUser,
    "approve_payments",
    "payment_authorization",
    "change_plot_price",
    "admin_manager",
    "director"
  );

  const openPenaltyModal = (d: DebtorItem) => {
    setPenaltyTarget(d);
    setPenaltyForm({
      mode: "percent",
      base: (d.monthly_due || 0) > 0 ? "monthly" : "balance",
      value: String(debtorWarnings.default_interest_rate_pct || 5),
      note: "",
    });
  };

  const previewPenaltyAmount = (() => {
    if (!penaltyTarget) return 0;
    const val = Number(penaltyForm.value) || 0;
    if (val <= 0) return 0;
    if (penaltyForm.mode === "fixed") return Math.round(val * 100) / 100;
    const baseAmt =
      penaltyForm.base === "monthly"
        ? penaltyTarget.monthly_due || 0
        : penaltyForm.base === "balance"
        ? penaltyTarget.balance
        : penaltyTarget.base_price ?? penaltyTarget.total;
    return Math.round(baseAmt * (val / 100) * 100) / 100;
  })();

  const handleApplyPenalty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!penaltyTarget) return;
    try {
      const res = await apiFetch(
        `/clients/debtors/${penaltyTarget.plot_id}/apply-penalty`,
        {
          method: "POST",
          body: JSON.stringify({
            mode: penaltyForm.mode,
            base: penaltyForm.base,
            value: Number(penaltyForm.value),
            note: penaltyForm.note || null,
          }),
        }
      );
      notify(
        "ok",
        `Added ${fmtNgn(res?.added_penalty || previewPenaltyAmount)} penalty to ${
          penaltyTarget.property
        }`
      );
      setPenaltyTarget(null);
      await loadAll();
    } catch (err: unknown) {
      notify(
        "err",
        err instanceof Error ? err.message : "Failed to apply penalty"
      );
    }
  };

  const handleRunAutoWarnings = async () => {
    setRunningWarnings(true);
    try {
      const res = await apiFetch("/crm/debtors/run-warnings", {
        method: "POST",
      });
      if (res?.enabled === false) {
        notify("err", res.message || "Debtor warnings are disabled in CRM");
      } else {
        notify(
          "ok",
          `Auto-Warning check complete: ${res.sent_count} sent, ${res.queued_count} queued, ${res.skipped_already_warned} already warned today`
        );
      }
    } catch (err: unknown) {
      notify(
        "err",
        err instanceof Error ? err.message : "Auto-warning dispatch failed"
      );
    } finally {
      setRunningWarnings(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/payments/expenses", {
        method: "POST",
        body: JSON.stringify({
          ...expForm,
          given_to_id: expForm.given_to_id || null,
          amount: Number(expForm.amount),
        }),
      });
      notify("ok", "Office expense recorded");
      setExpForm({
        ...expForm,
        item: "",
        amount: "",
        description: "",
      });
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to save expense");
    }
  };

  const approvedTotal = payments
    .filter((p) => p.status === "approved")
    .reduce((sum, p) => sum + p.amount, 0);
  const pendingTotal = payments
    .filter((p) => p.status === "pending")
    .reduce((sum, p) => sum + p.amount, 0);
  const expensesTotal = expenses.reduce((sum, e) => sum + e.amount, 0);

  const filteredPayments = payments.filter((p) => {
    if (statusFilter !== "all" && p.status !== statusFilter) return false;
    if (
      search &&
      !(p.client_name || "").toLowerCase().includes(search.toLowerCase()) &&
      !(p.plot_number || "").toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const activeDebtors = debtors[debtorBucket] || [];

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-charcoal">
            Payments, Debtors & Expenses
          </h2>
          <p className="text-sm text-charcoal-muted">
            Verify client receipts, follow up overdue installments, and record office expenses
          </p>
        </div>
        <button
          onClick={() =>
            downloadCsv(
              "payments-ledger.csv",
              ["Client", "Estate", "Plot", "Amount", "Method", "Status", "Date"],
              filteredPayments.map((p) => [
                p.client_name || "",
                p.estate_name || "",
                p.plot_number || "Pending Allocation",
                p.amount,
                p.payment_method,
                p.status,
                p.payment_date || p.created_at,
              ])
            )
          }
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-border-light rounded-lg bg-canvas text-charcoal hover:bg-canvas-subtle"
        >
          <Download size={14} />
          Export CSV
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

      {/* Summary Cards */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-canvas rounded-xl border border-border-light p-5">
          <p className="text-xs text-charcoal-muted">Approved Collections</p>
          <p className="text-2xl font-semibold text-green-stat mt-1">
            {fmtNgn(approvedTotal)}
          </p>
        </div>
        <div className="bg-canvas rounded-xl border border-border-light p-5">
          <p className="text-xs text-charcoal-muted">Pending Verification</p>
          <p className="text-2xl font-semibold text-amber-stat mt-1">
            {fmtNgn(pendingTotal)}
          </p>
        </div>
        <div className="bg-canvas rounded-xl border border-border-light p-5">
          <p className="text-xs text-charcoal-muted">Office Expenses</p>
          <p className="text-2xl font-semibold text-charcoal mt-1">
            {fmtNgn(expensesTotal)}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-border-light">
        {[
          { id: "payments", label: `Payments & Verification (${payments.length})` },
          {
            id: "debtors",
            label: `Debtors Reminder (${
              (debtors.overdue?.length || 0) + (debtors.due?.length || 0)
            } due)`,
          },
          { id: "expenses", label: `Office Expenses (${expenses.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === t.id
                ? "border-purple-brand text-purple-brand"
                : "border-transparent text-charcoal-muted hover:text-charcoal"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Payments Tab */}
      {tab === "payments" && (
        <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
          <div className="px-5 py-4 border-b border-border-faint flex flex-wrap items-center justify-between gap-3">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-faint"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client or plot..."
                className="pl-8 pr-3 py-2 text-sm border border-border-light rounded-lg bg-canvas w-60"
              />
            </div>
            <div className="flex items-center gap-1 bg-canvas-subtle p-1 rounded-lg border border-border-faint">
              {(["all", "pending", "approved", "rejected"] as const).map(
                (st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                      statusFilter === st
                        ? "bg-purple-brand text-white"
                        : "text-charcoal-muted"
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-canvas-subtle border-b border-border-faint">
                <tr>
                  {[
                    "Client",
                    "Estate / Plot",
                    "Amount",
                    "Method",
                    "Receipt",
                    "Status",
                    "Date",
                    "Actions",
                  ].map((h) => (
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
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-5 py-8 text-center text-sm text-charcoal-muted"
                    >
                      No payments match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr
                      key={p.id}
                      className="border-b border-border-faint last:border-0 hover:bg-canvas-subtle"
                    >
                      <td className="px-4 py-3 font-medium text-charcoal">
                        {p.client_name || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-charcoal">{p.estate_name || "—"}</p>
                        <p className="text-[11px] font-mono">
                          {p.plot_number ? (
                            <span className="text-charcoal-faint">{p.plot_number}</span>
                          ) : (
                            <span className="text-amber-stat font-sans font-medium">
                              Pending Plot Allocation
                            </span>
                          )}
                        </p>
                        {p.bank_description && (
                          <p className="text-[11px] text-charcoal-muted truncate max-w-[200px]" title={p.bank_description}>
                            {p.bank_description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-charcoal">
                        {fmtNgn(p.amount)}
                      </td>
                      <td className="px-4 py-3 text-xs text-charcoal-muted">
                        {p.payment_method}
                      </td>
                      <td className="px-4 py-3">
                        {p.proof_of_receipt_url ? (
                          <a
                            href={
                              p.proof_of_receipt_url.startsWith("http")
                                ? p.proof_of_receipt_url
                                : `${BACKEND_ORIGIN}${p.proof_of_receipt_url}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-purple-brand hover:underline"
                          >
                            View <ExternalLink size={11} />
                          </a>
                        ) : (
                          <span className="text-xs text-charcoal-faint">
                            Direct
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                            p.status === "approved"
                              ? "bg-green-stat/10 text-green-stat"
                              : p.status === "pending"
                              ? "bg-amber-stat/10 text-amber-stat"
                              : "bg-red-stat/10 text-red-stat"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-charcoal-muted">
                        {fmtDate(p.payment_date || p.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        {p.status === "pending" ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleApprove(p.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-green-stat/10 text-green-stat hover:bg-green-stat hover:text-white rounded-md transition-colors"
                            >
                              <CheckCircle2 size={12} /> Approve
                            </button>
                            <button
                              onClick={() => handleReject(p.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-red-stat/10 text-red-stat hover:bg-red-stat hover:text-white rounded-md transition-colors"
                            >
                              <XCircle size={12} /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-charcoal-faint">
                            Processed
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Debtors Tab (matching video scene20041) */}
      {tab === "debtors" && (
        <div className="space-y-4">
          {(debtorWarnings.overdue_count > 0 || debtorWarnings.due_soon_count > 0) && (
            <div className="p-4 rounded-xl bg-amber-stat/10 border border-amber-stat/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={18} className="text-amber-stat mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-charcoal">
                    Auto-Warning Alert: {debtorWarnings.overdue_count} Overdue ·{" "}
                    {debtorWarnings.due_soon_count} Due Within {debtorWarnings.days_before_due} Days
                  </p>
                  <p className="text-xs text-charcoal-muted mt-0.5">
                    Send deduplicated email warnings (max once per day per account) or review & apply a custom penalty per account below.
                  </p>
                </div>
              </div>
              <button
                onClick={handleRunAutoWarnings}
                disabled={runningWarnings}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-amber-stat text-white rounded-lg hover:opacity-90 disabled:opacity-60"
              >
                <Mail size={13} />
                {runningWarnings ? "Sending Warnings..." : "Send Auto-Warnings Now"}
              </button>
            </div>
          )}

          {penaltyTarget && (
            <form
              onSubmit={handleApplyPenalty}
              className="p-5 rounded-xl bg-canvas border-2 border-purple-brand/30 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-charcoal flex items-center gap-1.5">
                    <Percent size={14} className="text-purple-brand" />
                    Calculate &amp; Apply Penalty — {penaltyTarget.client_name}
                  </h4>
                  <p className="text-xs text-charcoal-muted mt-0.5">
                    {penaltyTarget.property} · Balance:{" "}
                    <strong>{fmtNgn(penaltyTarget.balance)}</strong> · This Month&apos;s Due:{" "}
                    <strong>{fmtNgn(penaltyTarget.monthly_due || 0)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPenaltyTarget(null)}
                  className="text-xs text-charcoal-muted hover:text-charcoal"
                >
                  Cancel
                </button>
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-charcoal mb-1">
                    Penalty Unit
                  </label>
                  <select
                    value={penaltyForm.mode}
                    onChange={(e) =>
                      setPenaltyForm({
                        ...penaltyForm,
                        mode: e.target.value as "percent" | "fixed",
                      })
                    }
                    className="w-full px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                  >
                    <option value="percent">Percent (%)</option>
                    <option value="fixed">Fixed Amount (₦)</option>
                  </select>
                </div>

                {penaltyForm.mode === "percent" && (
                  <div>
                    <label className="block text-[11px] font-medium text-charcoal mb-1">
                      Calculate % Based On
                    </label>
                    <select
                      value={penaltyForm.base}
                      onChange={(e) =>
                        setPenaltyForm({
                          ...penaltyForm,
                          base: e.target.value as "monthly" | "balance" | "total",
                        })
                      }
                      className="w-full px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                    >
                      <option value="monthly">
                        This Month&apos;s Due ({fmtNgn(penaltyTarget.monthly_due || 0)})
                      </option>
                      <option value="balance">
                        Remaining Balance ({fmtNgn(penaltyTarget.balance)})
                      </option>
                      <option value="total">
                        Total Plot Price ({fmtNgn(penaltyTarget.base_price ?? penaltyTarget.total)})
                      </option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-charcoal mb-1">
                    {penaltyForm.mode === "percent" ? "Rate (%)" : "Penalty Fee (₦)"}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={penaltyForm.value}
                    onChange={(e) =>
                      setPenaltyForm({ ...penaltyForm, value: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-charcoal mb-1">
                    Reason / Note (Optional)
                  </label>
                  <input
                    placeholder="e.g. Late Month 2 payment"
                    value={penaltyForm.note}
                    onChange={(e) =>
                      setPenaltyForm({ ...penaltyForm, note: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-charcoal">
                  Calculated Penalty:{" "}
                  <strong className="text-red-stat text-sm">
                    +{fmtNgn(previewPenaltyAmount)}
                  </strong>{" "}
                  <span className="text-charcoal-muted">
                    (New balance: {fmtNgn(penaltyTarget.balance + previewPenaltyAmount)})
                  </span>
                </p>
                <button
                  type="submit"
                  disabled={previewPenaltyAmount <= 0}
                  className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg hover:bg-purple-deep disabled:opacity-50"
                >
                  Apply Penalty to Account
                </button>
              </div>
            </form>
          )}

        <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
          <div className="grid grid-cols-4 bg-purple-brand text-white text-xs font-medium">
            {[
              { id: "overdue", label: `Over Due (${debtors.overdue?.length || 0})` },
              { id: "due", label: `Due (${debtors.due?.length || 0})` },
              { id: "in_future", label: `In Future (${debtors.in_future?.length || 0})` },
              { id: "no_due_date", label: `No Due Date (${debtors.no_due_date?.length || 0})` },
            ].map((b) => (
              <button
                key={b.id}
                onClick={() => setDebtorBucket(b.id as typeof debtorBucket)}
                className={`py-3 text-center transition-colors ${
                  debtorBucket === b.id
                    ? "bg-white text-purple-brand font-semibold"
                    : "hover:bg-white/10"
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-canvas-subtle border-b border-border-faint">
                <tr>
                  {[
                    "Client",
                    "Property",
                    "Total / Penalty",
                    "Monthly Due",
                    "Balance",
                    "Due Date",
                    "Actions",
                  ].map((h) => (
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
                {activeDebtors.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-8 text-center text-sm text-charcoal-muted"
                    >
                      No accounts in this category.
                    </td>
                  </tr>
                ) : (
                  activeDebtors.map((d) => (
                    <tr
                      key={d.plot_id}
                      className="border-b border-border-faint last:border-0"
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-charcoal">
                          {d.client_name}
                        </p>
                        <p className="text-[11px] text-charcoal-faint">
                          {d.client_email}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-charcoal">
                        {d.property}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="text-charcoal font-medium">{fmtNgn(d.total)}</p>
                        {(d.interest || 0) > 0 && (
                          <p className="text-[10px] text-amber-stat">
                            Incl. {fmtNgn(d.interest || 0)} penalty
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-charcoal">
                        {d.monthly_due && d.monthly_due > 0
                          ? fmtNgn(d.monthly_due)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 font-semibold text-red-stat">
                        {fmtNgn(d.balance)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p>{d.due_date || "—"}</p>
                        {d.due_soon && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-stat/15 text-amber-stat text-[10px] font-medium">
                            Due Soon
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            onClick={() => handleSendDebtorReminder(d)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-purple-brand text-white rounded-lg hover:bg-purple-deep"
                          >
                            <Mail size={12} /> Remind
                          </button>
                          {canApplyPenalty && (
                            <button
                              onClick={() => openPenaltyModal(d)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-amber-stat/40 text-amber-stat bg-amber-stat/10 rounded-lg hover:bg-amber-stat hover:text-white transition-colors"
                            >
                              <Percent size={12} /> Penalty
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {/* Office Expenses Tab (matching video scene14821) */}
      {tab === "expenses" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateExpense}
            className="lg:col-span-5 bg-canvas rounded-xl border border-border-light p-5 space-y-3.5 self-start"
          >
            <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2">
              <Plus size={15} /> New Office Expense
            </h3>
            <select
              value={expForm.expense_type}
              onChange={(e) =>
                setExpForm({ ...expForm, expense_type: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
            >
              {[
                "AIRTIME",
                "FUEL",
                "REPAIR",
                "UTILITIES",
                "MARKETING",
                "STATIONERY",
                "OTHER",
              ].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Item *"
              value={expForm.item}
              onChange={(e) => setExpForm({ ...expForm, item: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <select
              value={expForm.given_to_id}
              onChange={(e) =>
                setExpForm({ ...expForm, given_to_id: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
            >
              <option value="">-- Given To Staff (Optional) --</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                required
                placeholder="Amount (₦) *"
                value={expForm.amount}
                onChange={(e) =>
                  setExpForm({ ...expForm, amount: e.target.value })
                }
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
              <input
                type="date"
                required
                value={expForm.expense_date}
                onChange={(e) =>
                  setExpForm({ ...expForm, expense_date: e.target.value })
                }
                className="px-3 py-2 text-sm border border-border-light rounded-lg"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Description..."
              value={expForm.description}
              onChange={(e) =>
                setExpForm({ ...expForm, description: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
            >
              Save Expense
            </button>
          </form>

          <div className="lg:col-span-7 bg-canvas rounded-xl border border-border-light overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-canvas-subtle border-b border-border-faint">
                <tr>
                  {["Type", "Item", "Staff", "Amount", "Date"].map((h) => (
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
                {expenses.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-charcoal-muted"
                    >
                      No office expenses recorded yet.
                    </td>
                  </tr>
                ) : (
                  expenses.map((ex) => (
                    <tr
                      key={ex.id}
                      className="border-b border-border-faint last:border-0"
                    >
                      <td className="px-4 py-3 text-xs font-semibold text-purple-brand">
                        {ex.expense_type}
                      </td>
                      <td className="px-4 py-3 font-medium text-charcoal">
                        {ex.item}
                      </td>
                      <td className="px-4 py-3 text-xs text-charcoal-muted">
                        {ex.given_to_name || "—"}
                      </td>
                      <td className="px-4 py-3 font-semibold text-charcoal">
                        {fmtNgn(ex.amount)}
                      </td>
                      <td className="px-4 py-3 text-xs text-charcoal-muted">
                        {ex.expense_date}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
