"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  User,
  Users,
  DollarSign,
  Copy,
  Check,
  Link2,
  UserPlus,
  Mail,
  Trash2,
  Sparkles,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn, fmtDate } from "@/lib/format";
import { usePortalContext } from "@/app/(portal)/context";

interface ExternalReferrerItem {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  referral_code: string;
  notes?: string | null;
  is_active: boolean;
  created_at?: string;
  client_referrals: number;
  verified_client_referrals: number;
  event_referrals: number;
  verified_event_referrals: number;
}

interface TypedMentionItem {
  source: string;
  lead_name: string;
  lead_email: string;
  referred_by_text: string;
  created_at?: string;
}

interface EventLinkOption {
  id: string;
  title: string;
  slug: string;
}

interface AgentTreeNode {
  id: string;
  name: string;
  email: string;
  role: string;
  referral_code?: string;
  referrals: number;
  total_earned: number;
  unpaid_earned: number;
  settled_earned: number;
  children: AgentTreeNode[];
}

function TreeNode({
  agent,
  depth = 0,
}: {
  agent: AgentTreeNode;
  depth?: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const [copied, setCopied] = useState(false);
  const hasChildren = agent.children && agent.children.length > 0;

  const copyLink = () => {
    if (!agent.referral_code) return;
    const url = `${window.location.origin}/register?ref=${agent.referral_code}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className={depth > 0 ? "ml-6 border-l border-border-light pl-4" : ""}
    >
      <div className="bg-canvas rounded-xl border border-border-light p-4 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {hasChildren ? (
              <button
                onClick={() => setExpanded((e) => !e)}
                className="p-1 text-charcoal-muted hover:text-charcoal rounded"
              >
                {expanded ? (
                  <ChevronDown size={16} />
                ) : (
                  <ChevronRight size={16} />
                )}
              </button>
            ) : (
              <div className="w-6" />
            )}
            <div className="w-9 h-9 rounded-full bg-purple-soft flex items-center justify-center">
              <User size={16} className="text-purple-brand" />
            </div>
            <div>
              <p className="text-sm font-semibold text-charcoal">
                {agent.name}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                {agent.referral_code && (
                  <span className="text-[11px] text-purple-brand font-mono font-semibold">
                    {agent.referral_code}
                  </span>
                )}
                <span className="text-[11px] px-2 py-0.5 bg-canvas-subtle rounded text-charcoal-muted">
                  {agent.role}
                </span>
              </div>
            </div>
          </div>

          {agent.referral_code && (
            <button
              onClick={copyLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-border-light rounded-lg hover:bg-canvas-subtle"
            >
              {copied ? (
                <>
                  <Check size={12} className="text-green-stat" /> Copied Link
                </>
              ) : (
                <>
                  <Copy size={12} /> Copy Referral Link
                </>
              )}
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3 mt-4 ml-9">
          <div className="flex items-center gap-2">
            <Users size={13} className="text-charcoal-faint" />
            <div>
              <p className="text-[11px] text-charcoal-faint">Clients Referred</p>
              <p className="text-sm font-semibold text-charcoal">
                {agent.referrals}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <DollarSign size={13} className="text-amber-stat" />
            <div>
              <p className="text-[11px] text-charcoal-faint">Unpaid Comm.</p>
              <p className="text-sm font-semibold text-amber-stat">
                {fmtNgn(agent.unpaid_earned)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <DollarSign size={13} className="text-green-stat" />
            <div>
              <p className="text-[11px] text-charcoal-faint">Settled</p>
              <p className="text-sm font-semibold text-green-stat">
                {fmtNgn(agent.settled_earned)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {hasChildren && expanded && (
        <div>
          {agent.children.map((child) => (
            <TreeNode key={child.id} agent={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function AgentTree() {
  const { currentUser } = usePortalContext();
  const [tab, setTab] = useState<"staff" | "external">("staff");
  const [tree, setTree] = useState<AgentTreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedSelf, setCopiedSelf] = useState(false);

  const [extReferrers, setExtReferrers] = useState<ExternalReferrerItem[]>([]);
  const [typedMentions, setTypedMentions] = useState<TypedMentionItem[]>([]);
  const [events, setEvents] = useState<EventLinkOption[]>([]);
  const [sharePath, setSharePath] = useState("/register");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [newRef, setNewRef] = useState({
    full_name: "",
    email: "",
    phone: "",
    referral_code: "",
    code_prefix: "DRS-REF",
    notes: "",
    send_welcome_email: true,
  });

  const notify = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 5000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [treeRes, extRes, evRes] = await Promise.all([
        apiFetch("/agents/tree").catch(() => []),
        apiFetch("/referrals/external").catch(() => ({ referrers: [], typed_mentions: [] })),
        apiFetch("/events/").catch(() => []),
      ]);
      setTree(treeRes || []);
      setExtReferrers(extRes?.referrers || []);
      setTypedMentions(extRes?.typed_mentions || []);
      setEvents((evRes || []).map((e: EventLinkOption) => ({ id: e.id, title: e.title, slug: e.slug })));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const res = await apiFetch("/referrals/external", {
        method: "POST",
        body: JSON.stringify({
          ...newRef,
          referral_code: newRef.referral_code.trim() || null,
          share_base_url: typeof window !== "undefined" ? window.location.origin : undefined,
        }),
      });
      notify(
        "ok",
        `Created referrer ${res.full_name} (${res.referral_code})${
          res.email_status ? ` — Email: ${res.email_status}` : ""
        }`
      );
      setNewRef({
        full_name: "",
        email: "",
        phone: "",
        referral_code: "",
        code_prefix: "DRS-REF",
        notes: "",
        send_welcome_email: true,
      });
      await loadData();
    } catch (err: unknown) {
      notify("err", err instanceof Error ? err.message : "Failed to add referrer");
    } finally {
      setCreating(false);
    }
  };

  const buildShareUrl = (code: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const sep = sharePath.includes("?") ? "&" : "?";
    return `${origin}${sharePath}${sep}ref=${code}`;
  };

  const flatten = (nodes: AgentTreeNode[]): AgentTreeNode[] =>
    nodes.flatMap((n) => [n, ...flatten(n.children || [])]);
  const allAgents = flatten(tree);
  const totalUnpaid = allAgents.reduce((s, a) => s + a.unpaid_earned, 0);
  const totalSettled = allAgents.reduce((s, a) => s + a.settled_earned, 0);

  const myLink =
    typeof window !== "undefined" && currentUser?.referral_code
      ? `${window.location.origin}/register?ref=${currentUser.referral_code}`
      : "";

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-charcoal">
            Agents & Referral Network
          </h2>
          <p className="text-sm text-charcoal-muted">
            Staff hierarchy, external referral advocates, shareable links, and attribution tracking
          </p>
        </div>
        {myLink && (
          <button
            onClick={() => {
              navigator.clipboard.writeText(myLink);
              setCopiedSelf(true);
              setTimeout(() => setCopiedSelf(false), 2000);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
          >
            {copiedSelf ? <Check size={14} /> : <Link2 size={14} />}
            {copiedSelf ? "Copied Your Referral URL" : `Your Link: ?ref=${currentUser?.referral_code}`}
          </button>
        )}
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

      <div className="flex gap-2 border-b border-border-light">
        <button
          onClick={() => setTab("staff")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === "staff"
              ? "border-purple-brand text-purple-brand"
              : "border-transparent text-charcoal-muted hover:text-charcoal"
          }`}
        >
          Staff & Agent Hierarchy ({allAgents.length})
        </button>
        <button
          onClick={() => setTab("external")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === "external"
              ? "border-purple-brand text-purple-brand"
              : "border-transparent text-charcoal-muted hover:text-charcoal"
          }`}
        >
          External Referrers / Advocates ({extReferrers.length})
        </button>
      </div>

      {tab === "staff" && (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="bg-canvas rounded-xl border border-border-light p-5">
              <p className="text-xs text-charcoal-muted">Registered Staff Agents</p>
              <p className="text-2xl font-semibold text-charcoal mt-1">
                {allAgents.length}
              </p>
            </div>
            <div className="bg-canvas rounded-xl border border-border-light p-5">
              <p className="text-xs text-charcoal-muted">Unpaid Commissions</p>
              <p className="text-2xl font-semibold text-amber-stat mt-1">
                {fmtNgn(totalUnpaid)}
              </p>
            </div>
            <div className="bg-canvas rounded-xl border border-border-light p-5">
              <p className="text-xs text-charcoal-muted">Settled Commissions</p>
              <p className="text-2xl font-semibold text-green-stat mt-1">
                {fmtNgn(totalSettled)}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-charcoal-muted">
              Loading agent hierarchy...
            </div>
          ) : tree.length === 0 ? (
            <div className="bg-canvas rounded-xl border border-border-light p-10 text-center text-sm text-charcoal-muted">
              No staff with referral codes found. Assign referral codes to staff in Staff & Roles.
            </div>
          ) : (
            <div>
              {tree.map((agent) => (
                <TreeNode key={agent.id} agent={agent} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === "external" && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateExternal}
            className="bg-canvas rounded-xl border border-border-light p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2">
                <UserPlus size={15} className="text-purple-brand" />
                Issue External Referrer Link & Code
              </h3>
              <span className="text-xs text-charcoal-muted">
                For non-staff advocates, community partners & past buyers requesting a link
              </span>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                required
                placeholder="Full Name *"
                value={newRef.full_name}
                onChange={(e) => setNewRef({ ...newRef, full_name: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
              <input
                required
                type="email"
                placeholder="Email Address *"
                value={newRef.email}
                onChange={(e) => setNewRef({ ...newRef, email: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
              <input
                placeholder="Phone Number"
                value={newRef.phone}
                onChange={(e) => setNewRef({ ...newRef, phone: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                placeholder="Code Prefix (default DRS-REF)"
                value={newRef.code_prefix}
                onChange={(e) => setNewRef({ ...newRef, code_prefix: e.target.value.toUpperCase() })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas font-mono"
              />
              <input
                placeholder="Custom Code (optional, auto-generated if blank)"
                value={newRef.referral_code}
                onChange={(e) =>
                  setNewRef({ ...newRef, referral_code: e.target.value.toUpperCase() })
                }
                className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas font-mono"
              />
              <input
                placeholder="Notes (optional)"
                value={newRef.notes}
                onChange={(e) => setNewRef({ ...newRef, notes: e.target.value })}
                className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-charcoal-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={newRef.send_welcome_email}
                  onChange={(e) =>
                    setNewRef({ ...newRef, send_welcome_email: e.target.checked })
                  }
                  className="accent-purple-brand"
                />
                Automatically email referral code & shareable link via Nodemailer
              </label>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-xs font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg disabled:opacity-50"
              >
                {creating ? "Creating..." : "Create Referrer & Generate Link"}
              </button>
            </div>
          </form>

          {/* Target Destination Picker + Referrer List */}
          <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
            <div className="px-5 py-4 border-b border-border-faint flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-charcoal">
                Active & Registered Referrers ({extReferrers.length})
              </h4>
              <label className="flex items-center gap-2 text-xs text-charcoal-muted">
                <span>Link destination:</span>
                <select
                  value={sharePath}
                  onChange={(e) => setSharePath(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-border-light rounded-lg bg-canvas text-charcoal"
                >
                  <option value="/register">Main Registration (/register)</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={`/events/${ev.slug}`}>
                      Event: {ev.title} (/events/{ev.slug})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {extReferrers.length === 0 ? (
              <p className="p-8 text-center text-sm text-charcoal-muted">
                No external referrers created yet. Add one above to generate their unique link.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-canvas-subtle border-b border-border-faint">
                    <tr>
                      {["Name & Contact", "Code", "Client Referrals", "Event Referrals", "Status", "Actions"].map((h) => (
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
                    {extReferrers.map((r) => (
                      <tr key={r.id} className="border-b border-border-faint last:border-0 hover:bg-canvas-subtle">
                        <td className="px-4 py-3">
                          <p className="font-medium text-charcoal">{r.full_name}</p>
                          <p className="text-xs text-charcoal-muted">
                            {r.email} {r.phone ? `· ${r.phone}` : ""}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-purple-brand font-semibold">
                          {r.referral_code}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-semibold text-charcoal">{r.client_referrals}</span>{" "}
                          <span className="text-charcoal-faint">({r.verified_client_referrals} verified)</span>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-semibold text-charcoal">{r.event_referrals}</span>{" "}
                          <span className="text-charcoal-faint">({r.verified_event_referrals} verified)</span>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/referrals/external/${r.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ is_active: !r.is_active }),
                              });
                              loadData();
                            }}
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                              r.is_active
                                ? "bg-green-stat/10 text-green-stat"
                                : "bg-canvas-subtle text-charcoal-faint"
                            }`}
                          >
                            {r.is_active ? "Active" : "Paused"}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(buildShareUrl(r.referral_code));
                                setCopiedId(r.id);
                                setTimeout(() => setCopiedId(null), 1800);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-border-light rounded-md hover:border-purple-brand hover:text-purple-brand"
                            >
                              {copiedId === r.id ? <Check size={12} className="text-green-stat" /> : <Copy size={12} />}
                              {copiedId === r.id ? "Copied" : "Copy Link"}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const sep = sharePath.includes("?") ? "&" : "?";
                                  const target_path = `${sharePath}${sep}ref=${r.referral_code}`;
                                  const res = await apiFetch("/short-links/", {
                                    method: "POST",
                                    body: JSON.stringify({
                                      target_path,
                                      label: `${r.full_name} (${r.referral_code})`,
                                      reuse_existing: true,
                                    }),
                                  });
                                  const shortUrl = `${window.location.origin}/s/${res.code}`;
                                  navigator.clipboard.writeText(shortUrl);
                                  notify("ok", `Copied short referral link: ${shortUrl}`);
                                } catch (err: unknown) {
                                  notify("err", err instanceof Error ? err.message : "Could not shorten link");
                                }
                              }}
                              title="Generate & copy short /s/... link"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-border-light rounded-md hover:border-purple-brand hover:text-purple-brand"
                            >
                              <Link2 size={12} /> Short Link
                            </button>
                            <button
                              type="button"
                              disabled={sendingId === r.id}
                              onClick={async () => {
                                setSendingId(r.id);
                                try {
                                  const res = await apiFetch(`/referrals/external/${r.id}/send-link`, {
                                    method: "POST",
                                    body: JSON.stringify({
                                      share_base_url: window.location.origin,
                                      target_path: sharePath,
                                    }),
                                  });
                                  notify("ok", `Email ${res.status} to ${r.email}`);
                                } catch (err: unknown) {
                                  notify("err", err instanceof Error ? err.message : "Email failed");
                                } finally {
                                  setSendingId(null);
                                }
                              }}
                              title="Email referral link"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-border-light rounded-md hover:border-purple-brand hover:text-purple-brand disabled:opacity-50"
                            >
                              <Mail size={12} /> Email
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!confirm(`Delete external referrer ${r.full_name}?`)) return;
                                await apiFetch(`/referrals/external/${r.id}`, { method: "DELETE" });
                                loadData();
                              }}
                              className="p-1 text-charcoal-faint hover:text-red-stat"
                              title="Remove referrer"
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

          {/* Typed Referrer Mentions */}
          {typedMentions.length > 0 && (
            <div className="bg-canvas rounded-xl border border-border-light p-5 space-y-3">
              <h4 className="text-sm font-semibold text-charcoal flex items-center gap-2">
                <Sparkles size={14} className="text-amber-stat" />
                Typed Referrers Waiting for Official Codes ({typedMentions.length})
              </h4>
              <p className="text-xs text-charcoal-muted">
                Leads/attendees typed these people by name/phone when they didn&apos;t have a code yet. Issue them a link anytime they ask:
              </p>
              <div className="divide-y divide-border-faint">
                {typedMentions.map((m, i) => (
                  <div key={`${m.lead_email}-${i}`} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-charcoal">Referred by: &ldquo;{m.referred_by_text}&rdquo;</span>
                      <span className="text-charcoal-muted ml-2">
                        (Lead: {m.lead_name} · {m.lead_email} · {m.created_at ? fmtDate(m.created_at) : ""})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNewRef((prev) => ({
                          ...prev,
                          full_name: m.referred_by_text,
                        }));
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="px-2.5 py-1 text-xs font-medium bg-purple-soft text-purple-brand rounded-md hover:bg-purple-brand hover:text-white transition-colors"
                    >
                      + Issue Link for {m.referred_by_text}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
