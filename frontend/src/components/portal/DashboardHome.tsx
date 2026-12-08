"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Building2,
  Users,
  DollarSign,
  Grid3X3,
  Clock,
  RefreshCw,
  Receipt,
  AlertCircle,
  FileText,
  Map,
  CreditCard,
  ArrowRight,
  Download,
} from "lucide-react";
import { PortalView, usePortalContext } from "@/app/(portal)/context";
import { apiFetch } from "@/lib/api";
import { fmtNgn, fmtNgnCompact, fmtDate, downloadCsv } from "@/lib/format";

interface Stats {
  estate_count: number;
  total_plots: number;
  plots_available: number;
  plots_reserved: number;
  plots_pending: number;
  plots_sold: number;
  plots_revoked: number;
  total_revenue_ngn: number;
  recoverables_ngn: number;
  total_expenses_ngn: number;
  pending_payments: number;
  unpaid_commissions_ngn: number;
  client_count: number;
  staff_count: number;
}

interface PaymentItem {
  id: string;
  client_name?: string;
  plot_number?: string;
  estate_name?: string;
  amount: number;
  payment_method: string;
  status: string;
  created_at: string;
}

interface AuditItem {
  id: string;
  actor_name: string;
  action: string;
  entity_type: string;
  details?: Record<string, unknown>;
  created_at: string;
}

interface EstateSummary {
  estate_id: string;
  estate_name: string;
  location: string;
  total_plots: number;
  sold_plots: number;
  available_plots: number;
  revenue_fully_paid: number;
  payables_partly_paid: number;
  recoverables_debts: number;
}

interface Props {
  onNavigate: (view: PortalView) => void;
}

export default function DashboardHome({ onNavigate }: Props) {
  const { currentUser } = usePortalContext();
  const [stats, setStats] = useState<Stats | null>(null);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [estateSummaries, setEstateSummaries] = useState<EstateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const { setPendingPaymentsCount } = usePortalContext();

  const loadAll = async () => {
    setLoading(true);
    setError("");
    try {
      const [s, p, a, es] = await Promise.all([
        apiFetch("/stats/"),
        apiFetch("/payments/?limit=6"),
        apiFetch("/audit/?limit=6"),
        apiFetch("/estates/summary/sales?include_rows=false"),
      ]);
      setStats(s);
      if (typeof s?.pending_payments === "number") {
        setPendingPaymentsCount(s.pending_payments);
      }
      setPayments(Array.isArray(p) ? p : []);
      setAuditLogs(Array.isArray(a) ? a : []);
      setEstateSummaries(Array.isArray(es) ? es : []);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load dashboard data"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const kpiCards = stats
    ? [
        {
          label: "Verified Revenue",
          value: fmtNgnCompact(stats.total_revenue_ngn),
          sub: `${fmtNgn(stats.recoverables_ngn)} recoverable balance`,
          icon: DollarSign,
          color: "text-green-stat",
          bg: "bg-green-stat/10",
        },
        {
          label: "Active Estates",
          value: String(stats.estate_count),
          sub: `${stats.total_plots} total plots (${stats.plots_available} available)`,
          icon: Building2,
          color: "text-purple-brand",
          bg: "bg-purple-soft",
        },
        {
          label: "Clients & Staff",
          value: String(stats.client_count),
          sub: `${stats.staff_count} active staff accounts`,
          icon: Users,
          color: "text-blue-stat",
          bg: "bg-blue-stat/10",
        },
        {
          label: "Pending Verification",
          value: String(stats.pending_payments),
          sub: `${fmtNgnCompact(stats.unpaid_commissions_ngn)} unpaid commissions`,
          icon: AlertCircle,
          color: "text-amber-stat",
          bg: "bg-amber-stat/10",
        },
      ]
    : [];

  const quickActions: {
    title: string;
    desc: string;
    icon: React.ElementType;
    view: PortalView;
    accent: string;
  }[] = [
    {
      title: "Estates & Prototypes",
      desc: "Create estates, define prototypes, and bulk-generate plots.",
      icon: Building2,
      view: "estates",
      accent: "text-purple-brand bg-purple-soft",
    },
    {
      title: "Clients & Sales",
      desc: "Register buyers, assign plots, record installments & services.",
      icon: Users,
      view: "clients",
      accent: "text-blue-stat bg-blue-stat/10",
    },
    {
      title: "Payments & Debtors",
      desc: "Approve bank transfer receipts and trigger debtor reminders.",
      icon: CreditCard,
      view: "payments",
      accent: "text-amber-stat bg-amber-stat/10",
    },
    {
      title: "Visual Plot Tracker",
      desc: "Inspect live estate plot availability and SVG master plans.",
      icon: Map,
      view: "plot-tracker",
      accent: "text-green-stat bg-green-stat/10",
    },
    {
      title: "CRM, Email & Letters",
      desc: "Send Nodemailer campaigns and generate allocation letters.",
      icon: FileText,
      view: "crm",
      accent: "text-red-stat bg-red-stat/10",
    },
    {
      title: "Agent Pay Ledger",
      desc: "Review agent referral conversions and settle commissions.",
      icon: Grid3X3,
      view: "agent-pay",
      accent: "text-purple-brand bg-purple-soft",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-charcoal">
            Welcome, {currentUser?.full_name ?? "Administrator"}
          </h1>
          <p className="text-sm text-charcoal-muted mt-0.5">
            De Reality Spec Enterprise Real Estate Management Overview
          </p>
        </div>
        <button
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-border-light rounded-lg bg-canvas text-charcoal hover:bg-canvas-subtle transition-colors disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          Refresh Data
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-stat/10 border border-red-stat/20 text-sm text-red-stat">
          {error}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="bg-canvas rounded-xl border border-border-light p-5 animate-pulse"
              >
                <div className="w-9 h-9 bg-border-faint rounded-lg mb-4" />
                <div className="h-7 bg-border-faint rounded w-24 mb-2" />
                <div className="h-3 bg-border-faint rounded w-40" />
              </div>
            ))
          : kpiCards.map((card, i) => (
              <motion.div
                key={card.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: i * 0.05 }}
                className="bg-canvas rounded-xl border border-border-light p-5"
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-medium text-charcoal-muted">
                    {card.label}
                  </span>
                  <div className={`p-2 rounded-lg ${card.bg}`}>
                    <card.icon size={16} className={card.color} />
                  </div>
                </div>
                <p className="text-2xl font-semibold text-charcoal tracking-tight">
                  {card.value}
                </p>
                <p className="text-xs text-charcoal-faint mt-1">{card.sub}</p>
              </motion.div>
            ))}
      </div>

      {/* Quick Launch Tiles (Modernized REMS Dashboard Hub) */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-charcoal-faint mb-3">
          Application Modules
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickActions.map((qa) => (
            <button
              key={qa.title}
              onClick={() => onNavigate(qa.view)}
              className="group text-left bg-canvas rounded-xl border border-border-light p-4 hover:border-purple-brand/40 hover:shadow-sm transition-all flex items-start gap-3.5"
            >
              <div className={`p-2.5 rounded-lg flex-shrink-0 ${qa.accent}`}>
                <qa.icon size={18} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-charcoal group-hover:text-purple-brand transition-colors">
                    {qa.title}
                  </p>
                  <ArrowRight
                    size={14}
                    className="text-charcoal-faint group-hover:translate-x-0.5 group-hover:text-purple-brand transition-all"
                  />
                </div>
                <p className="text-xs text-charcoal-muted mt-1 leading-relaxed">
                  {qa.desc}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Estate Inventory & Financial Summary Table */}
      <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
        <div className="px-5 py-4 border-b border-border-faint flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-charcoal">
              Estates Financial & Plot Summary
            </h3>
            <p className="text-xs text-charcoal-muted mt-0.5">
              Live plot inventory, collected revenue, and recoverable balances per estate
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                downloadCsv(
                  "estates-summary.csv",
                  [
                    "Estate",
                    "Location",
                    "Total Plots",
                    "Sold/Reserved",
                    "Available",
                    "Revenue (Fully Paid)",
                    "Payables (Partly Paid)",
                    "Recoverables (Debts)",
                  ],
                  estateSummaries.map((e) => [
                    e.estate_name,
                    e.location,
                    e.total_plots,
                    e.sold_plots,
                    e.available_plots,
                    e.revenue_fully_paid,
                    e.payables_partly_paid,
                    e.recoverables_debts,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-border-light rounded-lg text-charcoal hover:bg-canvas-subtle"
            >
              <Download size={13} />
              Export CSV
            </button>
            <button
              onClick={() => onNavigate("estates")}
              className="text-xs font-medium text-purple-brand hover:underline px-2 py-1"
            >
              Manage Estates
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border-faint bg-canvas-subtle">
                {[
                  "Estate",
                  "Total Plots",
                  "Sold / Assigned",
                  "Available",
                  "Revenue (Fully Paid)",
                  "Partly Paid",
                  "Recoverables (Debt)",
                ].map((h) => (
                  <th
                    key={h}
                    className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-5 py-3"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {estateSummaries.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-8 text-center text-sm text-charcoal-muted"
                  >
                    No estates found. Go to Estates Setup to create your first estate.
                  </td>
                </tr>
              ) : (
                estateSummaries.map((es) => (
                  <tr
                    key={es.estate_id}
                    className="border-b border-border-faint last:border-0 hover:bg-canvas-subtle transition-colors"
                  >
                    <td className="px-5 py-3">
                      <p className="text-sm font-medium text-charcoal">
                        {es.estate_name}
                      </p>
                      <p className="text-[11px] text-charcoal-faint">
                        {es.location || "Nigeria"}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-sm text-charcoal">
                      {es.total_plots}
                    </td>
                    <td className="px-5 py-3 text-sm font-medium text-red-stat">
                      {es.sold_plots}
                    </td>
                    <td className="px-5 py-3 text-sm font-medium text-green-stat">
                      {es.available_plots}
                    </td>
                    <td className="px-5 py-3 text-sm font-medium text-charcoal">
                      {fmtNgn(es.revenue_fully_paid)}
                    </td>
                    <td className="px-5 py-3 text-sm text-blue-stat font-medium">
                      {fmtNgn(es.payables_partly_paid)}
                    </td>
                    <td className="px-5 py-3 text-sm text-amber-stat font-medium">
                      {fmtNgn(es.recoverables_debts)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Split: Recent Payments + Live Audit Activity */}
      <div className="grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 bg-canvas rounded-xl border border-border-light overflow-hidden">
          <div className="px-5 py-4 border-b border-border-faint flex items-center justify-between">
            <h3 className="text-sm font-semibold text-charcoal">
              Recent Payments
            </h3>
            <button
              onClick={() => onNavigate("payments")}
              className="text-xs text-purple-brand hover:underline font-medium"
            >
              View All
            </button>
          </div>
          {payments.length === 0 ? (
            <div className="p-10 text-center">
              <Receipt size={28} className="mx-auto text-charcoal-faint mb-2" />
              <p className="text-sm text-charcoal-muted">
                No payment records yet.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border-faint bg-canvas-subtle">
                    <th className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-5 py-2.5">
                      Client
                    </th>
                    <th className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-5 py-2.5">
                      Plot
                    </th>
                    <th className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-5 py-2.5">
                      Amount
                    </th>
                    <th className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-5 py-2.5">
                      Status
                    </th>
                    <th className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-5 py-2.5 hidden sm:table-cell">
                      Date
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr
                      key={p.id}
                      className="border-b border-border-faint last:border-0 hover:bg-canvas-subtle"
                    >
                      <td className="px-5 py-3 text-sm font-medium text-charcoal">
                        {p.client_name || "—"}
                      </td>
                      <td className="px-5 py-3 text-xs text-charcoal-muted">
                        {p.plot_number || "—"}
                      </td>
                      <td className="px-5 py-3 text-sm font-medium text-charcoal">
                        {fmtNgn(p.amount)}
                      </td>
                      <td className="px-5 py-3">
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
                      <td className="px-5 py-3 text-xs text-charcoal-muted hidden sm:table-cell">
                        {fmtDate(p.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 bg-canvas rounded-xl border border-border-light overflow-hidden">
          <div className="px-5 py-4 border-b border-border-faint flex items-center justify-between">
            <h3 className="text-sm font-semibold text-charcoal">
              System Activity Log
            </h3>
            <button
              onClick={() => onNavigate("audit")}
              className="text-xs text-purple-brand hover:underline font-medium"
            >
              Audit Trail
            </button>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-10 text-center text-sm text-charcoal-muted">
              No audit events recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-border-faint">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-5 py-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-charcoal truncate">
                      {log.actor_name}
                    </p>
                    <p className="text-[11px] text-charcoal-muted mt-0.5">
                      {log.action.replace(/_/g, " ")} ({log.entity_type})
                    </p>
                  </div>
                  <span className="flex items-center gap-1 text-[10px] text-charcoal-faint flex-shrink-0">
                    <Clock size={10} />
                    {fmtDate(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
