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
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn } from "@/lib/format";
import { usePortalContext } from "@/app/(portal)/context";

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
  const [tree, setTree] = useState<AgentTreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedSelf, setCopiedSelf] = useState(false);

  useEffect(() => {
    apiFetch("/agents/tree")
      .then((data) => setTree(data || []))
      .catch(() => setTree([]))
      .finally(() => setLoading(false));
  }, []);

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
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-charcoal">
            Agents & Referral Network
          </h2>
          <p className="text-sm text-charcoal-muted">
            Multi-tier marketer hierarchy, referral links, and conversion tracking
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

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-canvas rounded-xl border border-border-light p-5">
          <p className="text-xs text-charcoal-muted">Registered Agents</p>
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
          No agents with referral codes found. Assign referral codes to staff in Staff & Roles.
        </div>
      ) : (
        <div>
          {tree.map((agent) => (
            <TreeNode key={agent.id} agent={agent} />
          ))}
        </div>
      )}
    </div>
  );
}
