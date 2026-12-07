"use client";

import { useEffect, useState } from "react";
import { Shield, Search, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";

interface AuditEntry {
  id: string;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id?: string;
  details?: Record<string, unknown>;
  created_at: string;
}

export default function AuditLogView() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [entityFilter, setEntityFilter] = useState("");
  const [search, setSearch] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const qs = entityFilter ? `?entity_type=${entityFilter}` : "";
      const data = await apiFetch(`/audit/${qs}`);
      setLogs(data || []);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityFilter]);

  const visible = logs.filter(
    (l) =>
      !search ||
      l.actor_name.toLowerCase().includes(search.toLowerCase()) ||
      l.action.toLowerCase().includes(search.toLowerCase()) ||
      JSON.stringify(l.details || {})
        .toLowerCase()
        .includes(search.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-charcoal">
            Immutable Audit Log
          </h2>
          <p className="text-sm text-charcoal-muted">
            Every login, estate creation, plot status change, payment approval, and commission settlement is recorded
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-border-light rounded-lg bg-canvas hover:bg-canvas-subtle"
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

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
              placeholder="Search actor, action, details..."
              className="pl-8 pr-3 py-2 text-sm border border-border-light rounded-lg w-64"
            />
          </div>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
          >
            <option value="">All Entities</option>
            <option value="plot">Plots</option>
            <option value="estate">Estates</option>
            <option value="payment">Payments</option>
            <option value="client">Clients</option>
            <option value="agent_pay">Agent Pay</option>
            <option value="user">Users / Staff</option>
            <option value="cms">CMS</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-canvas-subtle border-b border-border-faint">
              <tr>
                {["Actor", "Action", "Entity", "Details", "Timestamp"].map(
                  (h) => (
                    <th
                      key={h}
                      className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-5 py-3"
                    >
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-8 text-center text-charcoal-muted"
                  >
                    Loading audit log...
                  </td>
                </tr>
              ) : visible.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-10 text-center text-charcoal-muted"
                  >
                    <Shield
                      size={24}
                      className="mx-auto text-charcoal-faint mb-2"
                    />
                    No audit records match your filter.
                  </td>
                </tr>
              ) : (
                visible.map((l) => (
                  <tr
                    key={l.id}
                    className="border-b border-border-faint last:border-0 hover:bg-canvas-subtle"
                  >
                    <td className="px-5 py-3 font-medium text-charcoal">
                      {l.actor_name}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-purple-brand">
                      {l.action}
                    </td>
                    <td className="px-5 py-3 text-xs capitalize text-charcoal-muted">
                      {l.entity_type}
                    </td>
                    <td className="px-5 py-3 text-xs text-charcoal-muted max-w-md truncate">
                      {l.details ? JSON.stringify(l.details) : "—"}
                    </td>
                    <td className="px-5 py-3 text-xs text-charcoal-faint whitespace-nowrap">
                      {fmtDateTime(l.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
