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
} from "lucide-react";
import { apiFetch, BACKEND_ORIGIN } from "@/lib/api";
import { fmtNgn, fmtDate, downloadCsv } from "@/lib/format";
import { usePortalContext } from "@/app/(portal)/context";

interface PaymentItem {
  id: string;
  plot_id: string;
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
  property: string;
  total: number;
  paid: number;
  balance: number;
  due_date?: string;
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
  const [debtors, setDebtors] = useState<Record<string, DebtorItem[]>>({
    overdue: [],
    due: [],
    in_future: [],
    no_due_date: [],
  });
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
      setDebtors(
        deb || { overdue: [], due: [], in_future: [], no_due_date: [] }
      );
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
      await apiFetch("/crm/email/send", {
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
      notify("ok", `Reminder email logged/dispatched to ${d.client_email}`);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to send reminder");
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
                p.plot_number || "",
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
                        <p className="text-[11px] text-charcoal-faint font-mono">
                          {p.plot_number || "—"}
                        </p>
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
                    "Total",
                    "Paid",
                    "Balance",
                    "Due Date",
                    "Action",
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
                      <td className="px-4 py-3">{fmtNgn(d.total)}</td>
                      <td className="px-4 py-3 text-green-stat">
                        {fmtNgn(d.paid)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-red-stat">
                        {fmtNgn(d.balance)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {d.due_date || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => handleSendDebtorReminder(d)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-purple-brand text-white rounded-lg hover:bg-purple-deep"
                        >
                          <Mail size={12} /> Send Email Reminder
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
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
