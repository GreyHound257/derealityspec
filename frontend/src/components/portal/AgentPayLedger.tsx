"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Wallet, Check } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn, fmtDate } from "@/lib/format";

interface CommissionItem {
  id: string;
  agent_id?: string | null;
  external_referrer_id?: string | null;
  agent_name?: string;
  recipient_name?: string;
  tier?: number;
  tier_label?: string;
  payment_id: string;
  commission_percentage: number;
  payout_amount: number;
  status: string;
  created_at: string;
}

export default function AgentPayLedger() {
  const [items, setItems] = useState<CommissionItem[]>([]);
  const [filter, setFilter] = useState<"all" | "unpaid" | "settled">("all");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/agents/commissions");
      setItems(data || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSettle = async (id: string) => {
    try {
      await apiFetch(`/agents/commissions/${id}/settle`, { method: "PATCH" });
      setMsg("Commission marked as settled");
      setTimeout(() => setMsg(""), 3000);
      await load();
    } catch {
      // ignore
    }
  };

  const unpaidSum = items
    .filter((i) => i.status === "unpaid")
    .reduce((s, i) => s + i.payout_amount, 0);
  const settledSum = items
    .filter((i) => i.status === "settled")
    .reduce((s, i) => s + i.payout_amount, 0);

  const visible = items.filter((i) => filter === "all" || i.status === filter);

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-charcoal">
          Agent Pay Ledger
        </h2>
        <p className="text-sm text-charcoal-muted">
          Track unpaid and settled marketer commissions triggered by approved client payments
        </p>
      </div>

      {msg && (
        <div className="px-4 py-3 rounded-xl bg-green-stat/10 border border-green-stat/20 text-green-stat text-sm flex items-center gap-2">
          <Check size={15} />
          {msg}
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-canvas rounded-xl border border-border-light p-5">
          <p className="text-xs text-charcoal-muted">Total Commission Entries</p>
          <p className="text-2xl font-semibold text-charcoal mt-1">
            {items.length}
          </p>
        </div>
        <div className="bg-canvas rounded-xl border border-border-light p-5">
          <p className="text-xs text-charcoal-muted">Unpaid Balance</p>
          <p className="text-2xl font-semibold text-amber-stat mt-1">
            {fmtNgn(unpaidSum)}
          </p>
        </div>
        <div className="bg-canvas rounded-xl border border-border-light p-5">
          <p className="text-xs text-charcoal-muted">Total Settled</p>
          <p className="text-2xl font-semibold text-green-stat mt-1">
            {fmtNgn(settledSum)}
          </p>
        </div>
      </div>

      <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-faint flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet size={16} className="text-purple-brand" />
            <span className="text-sm font-semibold text-charcoal">
              Commission Ledger
            </span>
          </div>
          <div className="flex gap-1 bg-canvas-subtle p-1 rounded-lg">
            {(["all", "unpaid", "settled"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                  filter === f
                    ? "bg-purple-brand text-white"
                    : "text-charcoal-muted"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <table className="w-full text-sm">
          <thead className="bg-canvas-subtle border-b border-border-faint">
            <tr>
              {[
                "Agent",
                "Rate",
                "Payout Amount",
                "Status",
                "Date",
                "Action",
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
            {loading ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-charcoal-muted">
                  Loading commissions...
                </td>
              </tr>
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-charcoal-muted">
                  No commissions in this view yet. Commissions are generated automatically when referred client payments are approved.
                </td>
              </tr>
            ) : (
              visible.map((c) => (
                <tr
                  key={c.id}
                  className="border-b border-border-faint last:border-0 hover:bg-canvas-subtle"
                >
                  <td className="px-5 py-3 font-medium text-charcoal">
                    <div>{c.recipient_name || c.agent_name || "Agent"}</div>
                    <div className="text-[11px] text-charcoal-faint">
                      Tier {c.tier || 1} · {c.tier_label || ((c.tier || 1) > 1 ? `Upline ${(c.tier || 1) - 1}` : "Realtor")}
                      {c.external_referrer_id ? " (External)" : ""}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-charcoal-muted">
                    {c.commission_percentage}%
                  </td>
                  <td className="px-5 py-3 font-semibold text-charcoal">
                    {fmtNgn(c.payout_amount)}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                        c.status === "settled"
                          ? "bg-green-stat/10 text-green-stat"
                          : "bg-amber-stat/10 text-amber-stat"
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-charcoal-muted">
                    {fmtDate(c.created_at)}
                  </td>
                  <td className="px-5 py-3">
                    {c.status === "unpaid" ? (
                      <button
                        onClick={() => handleSettle(c.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium bg-green-stat/10 text-green-stat hover:bg-green-stat hover:text-white rounded-md transition-colors"
                      >
                        <CheckCircle2 size={12} /> Settle Payout
                      </button>
                    ) : (
                      <span className="text-xs text-charcoal-faint">Paid</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
