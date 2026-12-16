"use client";

import { useEffect, useState } from "react";
import {
  Mail,
  FileText,
  Cake,
  Send,
  Plus,
  Printer,
  Trash2,
  Check,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import RichTextEditor from "@/components/portal/RichTextEditor";

interface Client {
  id: string;
  full_name: string;
  email: string;
  estate_id?: string;
}

interface Agent {
  id: string;
  full_name: string;
  email: string;
}

interface Estate {
  id: string;
  name: string;
}

interface EmailLog {
  id: string;
  recipient_email: string;
  subject: string;
  category: string;
  status: string;
  provider_response?: string;
  created_at: string;
}

interface LetterTemplate {
  id: string;
  name: string;
  letter_type: string;
  audience: string;
  body_html: string;
  terms_html?: string;
}

interface BirthdayClient {
  id: string;
  full_name: string;
  email: string;
  dob: string;
}

export default function CRMAndLetters() {
  const [tab, setTab] = useState<"messenger" | "automation" | "letters">(
    "messenger"
  );
  const [clients, setClients] = useState<Client[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [estates, setEstates] = useState<Estate[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);
  const [birthdays, setBirthdays] = useState<BirthdayClient[]>([]);
  const [templates, setTemplates] = useState<LetterTemplate[]>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Email Messenger state (Email ONLY - no SMS)
  const [audience, setAudience] = useState<
    "all_clients" | "by_estate" | "all_agents" | "custom"
  >("all_clients");
  const [filterEstateId, setFilterEstateId] = useState("");
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [customEmails, setCustomEmails] = useState("");
  const [recipientSearch, setRecipientSearch] = useState("");
  const [candidateVisibleCount, setCandidateVisibleCount] = useState(10);
  const [toVisibleCount, setToVisibleCount] = useState(6);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");

  // Automation settings
  const [debtorCfg, setDebtorCfg] = useState({
    welcome_message: "",
    payment_notification: "",
    debtor_reminder_message: "",
    notify_on_price_review: true,
    notify_debtors_on_due_date: true,
    days_before_due: 7,
    default_interest_rate_pct: 5,
  });
  const [bdayCfg, setBdayCfg] = useState({
    enabled: true,
    subject: "Happy Birthday from De Reality Spec Ltd.!",
    message: "",
  });

  // Letter Engine
  const [activeTemplateId, setActiveTemplateId] = useState<string>("");
  const [letterClientId, setLetterClientId] = useState<string>("");
  const [letterEstateId, setLetterEstateId] = useState<string>("");
  const [letterPlots, setLetterPlots] = useState<
    { id: string; plot_number: string; total_price: number }[]
  >([]);
  const [customEstateMode, setCustomEstateMode] = useState(false);
  const [letterVars, setLetterVars] = useState({
    client_name: "",
    plot_number: "",
    estate_name: "",
    amount: "",
    date: new Date().toISOString().slice(0, 10),
    reg_no: "",
  });
  const [renderedHtml, setRenderedHtml] = useState("");
  const [newTpl, setNewTpl] = useState({
    name: "",
    letter_type: "allocation",
    audience: "Clients",
    body_html:
      "<p>Dear {{client_name}},</p><p>Plot {{plot_number}} at {{estate_name}} ({{amount}}) on {{date}}.</p>",
    terms_html: "",
  });
  const [creatingTpl, setCreatingTpl] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{
    url?: string | null;
    reachable: boolean;
    smtp_configured: boolean;
    smtp_host?: string;
    from?: string | null;
  } | null>(null);

  const notify = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  };

  const loadAll = async () => {
    try {
      const [cli, ag, est, logs, crmSet, bdays, tpls, emStatus] = await Promise.all([
        apiFetch("/clients/"),
        apiFetch("/agents/"),
        apiFetch("/estates/"),
        apiFetch("/crm/email/logs"),
        apiFetch("/crm/settings"),
        apiFetch("/crm/birthdays"),
        apiFetch("/letters/templates"),
        apiFetch("/crm/email/status").catch(() => null),
      ]);
      if (emStatus) setEmailStatus(emStatus);
      setClients(cli || []);
      setAgents(ag || []);
      setEstates(est || []);
      setEmailLogs(logs || []);
      setBirthdays(bdays || []);
      setTemplates(tpls || []);
      if (tpls?.[0]?.id && !activeTemplateId) {
        setActiveTemplateId(tpls[0].id);
      }
      if (crmSet?.debtors_automation) setDebtorCfg(crmSet.debtors_automation);
      if (crmSet?.birthday_automation) setBdayCfg(crmSet.birthday_automation);
      setSelectedEmails((cli || []).map((c: Client) => c.email));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recompute candidate recipients when audience changes
  const candidateRecipients = (() => {
    if (audience === "all_clients") {
      return clients.map((c) => ({ name: c.full_name, email: c.email }));
    }
    if (audience === "by_estate") {
      return clients
        .filter((c) => !filterEstateId || c.estate_id === filterEstateId)
        .map((c) => ({ name: c.full_name, email: c.email }));
    }
    if (audience === "all_agents") {
      return agents.map((a) => ({ name: a.full_name, email: a.email }));
    }
    return [];
  })();

  const filteredCandidates = candidateRecipients.filter((r) => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
    );
  });

  const directoryByEmail = new Map<string, string>(
    [...clients, ...agents].map((p) => [p.email.toLowerCase(), p.full_name])
  );

  const activeRecipients: { email: string; name?: string }[] = (() => {
    const rawList =
      audience === "custom"
        ? customEmails
            .split(/[\n,;]+/)
            .map((x) => x.trim())
            .filter(Boolean)
        : selectedEmails;
    const seen = new Set<string>();
    const out: { email: string; name?: string }[] = [];
    for (const raw of rawList) {
      const key = raw.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ email: raw, name: directoryByEmail.get(key) });
    }
    return out;
  })();

  const removeRecipient = (targetEmail: string) => {
    const targetLower = targetEmail.toLowerCase();
    if (audience === "custom") {
      const remaining = customEmails
        .split(/[\n,;]+/)
        .map((x) => x.trim())
        .filter((x) => x && x.toLowerCase() !== targetLower);
      setCustomEmails(remaining.join(", "));
      return;
    }
    setSelectedEmails((prev) =>
      prev.filter((x) => x.toLowerCase() !== targetLower)
    );
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const recipients = activeRecipients.map((r) => r.email);
    if (recipients.length === 0) {
      notify("err", "Select at least one recipient");
      return;
    }
    if (!emailBody.replace(/<[^>]+>/g, "").trim()) {
      notify("err", "Please write your email message");
      return;
    }
    try {
      const resp = await apiFetch("/crm/email/send", {
        method: "POST",
        body: JSON.stringify({
          recipients,
          subject: emailSubject,
          body_html: emailBody,
          category: "manual",
        }),
      });
      const results: { email: string; status: string; detail?: string }[] = Array.isArray(resp?.results)
        ? resp.results
        : [];
      const sentCount = results.filter((r) => r.status === "sent").length;
      const queuedCount = results.filter((r) => r.status === "queued").length;
      const failed = results.filter((r) => r.status === "failed");
      if (failed.length > 0 && sentCount === 0 && queuedCount === 0) {
        notify("err", `Email dispatch failed: ${failed[0].detail || "Check SMTP / Nodemailer key"}`);
      } else if (failed.length > 0) {
        notify("err", `Sent ${sentCount}, failed ${failed.length}: ${failed[0].detail || "Check Email Logs"}`);
      } else if (resp.configured) {
        notify("ok", `Dispatched to ${sentCount || recipients.length} recipient(s) via Nodemailer API`);
        setEmailSubject("");
        setEmailBody("");
      } else {
        notify(
          "ok",
          `Saved ${queuedCount || recipients.length} email(s) to outbox log (set NODEMAILER_API_URL on backend to deliver live)`
        );
        setEmailSubject("");
        setEmailBody("");
      }
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Email dispatch failed");
    }
  };

  const handleSaveAutomation = async () => {
    try {
      await Promise.all([
        apiFetch("/crm/settings/debtors_automation", {
          method: "PUT",
          body: JSON.stringify({ value: debtorCfg }),
        }),
        apiFetch("/crm/settings/birthday_automation", {
          method: "PUT",
          body: JSON.stringify({ value: bdayCfg }),
        }),
      ]);
      notify("ok", "CRM & Birthday automation settings saved");
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Save failed");
    }
  };

  const handleSelectLetterEstate = async (estateId: string) => {
    if (estateId === "__custom__") {
      setCustomEstateMode(true);
      setLetterEstateId("");
      setLetterPlots([]);
      setLetterVars((prev) => ({ ...prev, estate_name: "" }));
      return;
    }
    setCustomEstateMode(false);
    setLetterEstateId(estateId);
    const est = estates.find((x) => x.id === estateId);
    setLetterVars((prev) => ({
      ...prev,
      estate_name: est?.name || "",
    }));
    if (!estateId) {
      setLetterPlots([]);
      return;
    }
    try {
      const plots = await apiFetch(`/estates/${estateId}/plots`);
      setLetterPlots(Array.isArray(plots) ? plots : []);
    } catch {
      setLetterPlots([]);
    }
  };

  const handleSelectLetterClient = async (clientId: string) => {
    setLetterClientId(clientId);
    const cli = clients.find((c) => c.id === clientId);
    if (!cli) return;
    setLetterVars((prev) => ({ ...prev, client_name: cli.full_name }));
    try {
      const props = await apiFetch(`/clients/${clientId}/properties`);
      if (Array.isArray(props) && props.length > 0) {
        const first = props[0];
        setCustomEstateMode(false);
        setLetterEstateId(first.estate_id || "");
        setLetterVars((prev) => ({
          ...prev,
          client_name: cli.full_name,
          estate_name: first.estate_name || prev.estate_name,
          plot_number: first.plot_number || prev.plot_number,
          reg_no: first.allocation_ref || prev.reg_no,
          amount:
            first.amount_purchased != null
              ? String(first.amount_purchased)
              : prev.amount,
        }));
        if (first.estate_id) {
          const plots = await apiFetch(`/estates/${first.estate_id}/plots`).catch(() => []);
          setLetterPlots(Array.isArray(plots) ? plots : []);
        }
      } else if (cli.estate_id) {
        await handleSelectLetterEstate(cli.estate_id);
      }
    } catch {
      // fallback to client name only
    }
  };

  const handleGenerateLetter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTemplateId) return;
    try {
      const res = await apiFetch(
        `/letters/templates/${activeTemplateId}/generate`,
        {
          method: "POST",
          body: JSON.stringify({
            client_name: letterVars.client_name,
            plot_number: letterVars.plot_number,
            estate_name: letterVars.estate_name,
            amount: letterVars.amount ? Number(letterVars.amount) : null,
            date: letterVars.date,
            reg_no: letterVars.reg_no || null,
          }),
        }
      );
      setRenderedHtml(res.rendered_html);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Generation failed");
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch("/letters/templates", {
        method: "POST",
        body: JSON.stringify(newTpl),
      });
      notify("ok", `Template "${created.name}" created`);
      setCreatingTpl(false);
      setActiveTemplateId(created.id);
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to create template");
    }
  };

  const handlePrintLetter = () => {
    if (!renderedHtml) return;
    const w = window.open("", "_blank", "width=850,height=1000");
    if (!w) return;
    w.document.write(
      `<!DOCTYPE html><html><head><title>Official Letter</title><style>@page{size:A4;margin:0;}html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style></head><body>${renderedHtml}<script>window.onload=function(){window.print();};<\/script></body></html>`
    );
    w.document.close();
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-charcoal">
          CRM, Nodemailer & Legal Letters
        </h2>
        <p className="text-sm text-charcoal-muted">
          Email-only client messaging via Nodemailer API, debtors/birthday triggers, and dynamic legal letter generation
        </p>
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

      {/* Tabs */}
      <div className="flex gap-2 border-b border-border-light">
        {[
          { id: "messenger", label: "Email Messenger (Nodemailer)", icon: Mail },
          {
            id: "automation",
            label: "Debtors & Birthday Automation",
            icon: Cake,
          },
          { id: "letters", label: "Legal Letter Engine", icon: FileText },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === t.id
                ? "border-purple-brand text-purple-brand"
                : "border-transparent text-charcoal-muted hover:text-charcoal"
            }`}
          >
            <t.icon size={15} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Email Messenger (like video scene12031, email-only) */}
      {tab === "messenger" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-canvas rounded-xl border border-border-light p-4 space-y-3 self-start">
            <h3 className="text-sm font-semibold text-charcoal">
              Select Recipients
            </h3>
            <select
              value={audience}
              onChange={(e) => {
                const next = e.target.value as typeof audience;
                setAudience(next);
                setCandidateVisibleCount(10);
                setToVisibleCount(6);
                if (next === "all_clients")
                  setSelectedEmails(clients.map((c) => c.email));
                if (next === "all_agents")
                  setSelectedEmails(agents.map((a) => a.email));
              }}
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
            >
              <option value="all_clients">All Clients</option>
              <option value="by_estate">Clients by Estate</option>
              <option value="all_agents">All Agents / Marketers</option>
              <option value="custom">Custom Emails</option>
            </select>

            {audience === "by_estate" && (
              <select
                value={filterEstateId}
                onChange={(e) => {
                  setFilterEstateId(e.target.value);
                  setCandidateVisibleCount(10);
                  setToVisibleCount(6);
                  const matches = clients
                    .filter(
                      (c) => !e.target.value || c.estate_id === e.target.value
                    )
                    .map((c) => c.email);
                  setSelectedEmails(matches);
                }}
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
              >
                <option value="">All Estates</option>
                {estates.map((es) => (
                  <option key={es.id} value={es.id}>
                    {es.name}
                  </option>
                ))}
              </select>
            )}

            {audience === "custom" ? (
              <textarea
                rows={4}
                placeholder="Comma or newline-separated emails..."
                value={customEmails}
                onChange={(e) => setCustomEmails(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
              />
            ) : (
              <div className="space-y-2">
                <input
                  value={recipientSearch}
                  onChange={(e) => {
                    setRecipientSearch(e.target.value);
                    setCandidateVisibleCount(10);
                  }}
                  placeholder="Search recipients by name or email..."
                  className="w-full px-2.5 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                />
                <div className="flex items-center justify-between text-[11px] text-charcoal-muted px-0.5">
                  <span>
                    {selectedEmails.length} of {candidateRecipients.length} selected
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedEmails(candidateRecipients.map((r) => r.email))
                      }
                      className="text-purple-brand hover:underline font-medium"
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedEmails([])}
                      className="text-charcoal-faint hover:text-charcoal hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-border-faint border border-border-faint rounded-lg">
                  {filteredCandidates.length === 0 ? (
                    <p className="p-3 text-xs text-charcoal-faint text-center">
                      No matching recipients found.
                    </p>
                  ) : (
                    filteredCandidates
                      .slice(0, candidateVisibleCount)
                      .map((r) => {
                        const checked = selectedEmails.includes(r.email);
                        return (
                          <label
                            key={r.email}
                            className="flex items-start gap-2.5 p-2.5 text-xs cursor-pointer hover:bg-canvas-subtle"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedEmails(
                                  checked
                                    ? selectedEmails.filter((x) => x !== r.email)
                                    : [...selectedEmails, r.email]
                                )
                              }
                              className="mt-0.5"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-charcoal truncate">
                                {r.name}
                              </p>
                              <p className="text-charcoal-faint truncate">
                                {r.email}
                              </p>
                            </div>
                          </label>
                        );
                      })
                  )}
                </div>
                {filteredCandidates.length > candidateVisibleCount && (
                  <button
                    type="button"
                    onClick={() => setCandidateVisibleCount((prev) => prev + 15)}
                    className="w-full py-1.5 text-xs font-medium text-purple-brand border border-border-light rounded-lg hover:bg-canvas-subtle transition"
                  >
                    View more ({filteredCandidates.length - candidateVisibleCount} more)
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 space-y-6">
            <form
              onSubmit={handleSendEmail}
              className="bg-canvas rounded-xl border border-border-light p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-charcoal">
                  Compose Email Dispatch
                </h3>
                <span
                  className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                    emailStatus?.smtp_configured
                      ? "bg-green-stat/10 text-green-stat"
                      : "bg-amber-stat/10 text-amber-stat"
                  }`}
                >
                  {emailStatus?.smtp_configured
                    ? `Nodemailer Ready (${emailStatus.smtp_host || "SMTP"})`
                    : emailStatus?.reachable
                    ? "Nodemailer Route Ready · Add SMTP_USER & SMTP_PASS"
                    : "Email Only · Nodemailer API"}
                </span>
              </div>

              {/* Queued Recipients ("To:") Preview with incremental View More */}
              <div className="rounded-lg border border-border-light bg-canvas-subtle p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-charcoal">
                    To ({activeRecipients.length}{" "}
                    {activeRecipients.length === 1 ? "recipient" : "recipients"})
                  </span>
                  {activeRecipients.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (audience === "custom") setCustomEmails("");
                        else setSelectedEmails([]);
                        setToVisibleCount(6);
                      }}
                      className="text-[11px] text-charcoal-faint hover:text-charcoal hover:underline"
                    >
                      Clear recipients
                    </button>
                  )}
                </div>

                {activeRecipients.length === 0 ? (
                  <p className="text-xs text-charcoal-faint">
                    No recipients selected yet — select recipients on the left or enter custom emails.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeRecipients.slice(0, toVisibleCount).map((r) => (
                      <span
                        key={r.email}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-canvas border border-border-light text-[11px] text-charcoal max-w-full"
                      >
                        <span className="truncate max-w-[230px]">
                          {r.name ? (
                            <>
                              <strong className="font-medium">{r.name}</strong>{" "}
                              <span className="text-charcoal-faint">
                                &lt;{r.email}&gt;
                              </span>
                            </>
                          ) : (
                            r.email
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeRecipient(r.email)}
                          title={`Remove ${r.email}`}
                          className="text-charcoal-faint hover:text-red-alert flex-shrink-0"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}

                    {activeRecipients.length > toVisibleCount && (
                      <button
                        type="button"
                        onClick={() => setToVisibleCount((prev) => prev + 10)}
                        className="px-2.5 py-1 rounded-full bg-purple-brand/10 text-purple-brand hover:bg-purple-brand/20 text-[11px] font-semibold transition"
                      >
                        View more (
                        {activeRecipients.length - toVisibleCount} remaining)
                      </button>
                    )}

                    {toVisibleCount > 6 && activeRecipients.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setToVisibleCount(6)}
                        className="px-2 py-1 text-[11px] text-charcoal-faint hover:text-charcoal hover:underline"
                      >
                        Show fewer
                      </button>
                    )}
                  </div>
                )}
              </div>

              <input
                required
                placeholder="Email Subject *"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
              />
              <RichTextEditor
                value={emailBody}
                onChange={setEmailBody}
                placeholder="Write your email message here..."
                minHeightClass="min-h-[160px]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg hover:bg-purple-deep"
              >
                <Send size={14} /> Send Email
              </button>
            </form>

            {/* Email Dispatch Log */}
            <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
              <div className="px-5 py-3 border-b border-border-faint">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal-faint">
                  Recent Email Dispatch Log
                </h4>
              </div>
              <table className="w-full text-xs">
                <thead className="bg-canvas-subtle border-b border-border-faint">
                  <tr>
                    <th className="text-left px-4 py-2">Recipient</th>
                    <th className="text-left px-4 py-2">Subject</th>
                    <th className="text-left px-4 py-2">Status</th>
                    <th className="text-left px-4 py-2">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {emailLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-6 text-center text-charcoal-muted"
                      >
                        No emails sent yet.
                      </td>
                    </tr>
                  ) : (
                    emailLogs.slice(0, 10).map((log) => (
                      <tr
                        key={log.id}
                        className="border-b border-border-faint last:border-0"
                      >
                        <td className="px-4 py-2 font-medium">
                          {log.recipient_email}
                        </td>
                        <td className="px-4 py-2">{log.subject}</td>
                        <td className="px-4 py-2 capitalize">{log.status}</td>
                        <td className="px-4 py-2 text-charcoal-muted">
                          {fmtDateTime(log.created_at)}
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

      {/* Tab 2: Debtors & Birthday Automation (matching scenes 00691 & 02671) */}
      {tab === "automation" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-canvas rounded-xl border border-border-light p-6 space-y-5">
            <h3 className="text-base font-semibold text-charcoal">
              Clients, Debtors & Birthday Email Automation
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Welcome Email Template
                </label>
                <textarea
                  rows={2}
                  value={debtorCfg.welcome_message}
                  onChange={(e) =>
                    setDebtorCfg({
                      ...debtorCfg,
                      welcome_message: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Payment Confirmation Email Template
                </label>
                <textarea
                  rows={2}
                  value={debtorCfg.payment_notification}
                  onChange={(e) =>
                    setDebtorCfg({
                      ...debtorCfg,
                      payment_notification: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Debtor Due Reminder Email Template
                </label>
                <textarea
                  rows={2}
                  value={debtorCfg.debtor_reminder_message}
                  onChange={(e) =>
                    setDebtorCfg({
                      ...debtorCfg,
                      debtor_reminder_message: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Birthday Greeting Message
                </label>
                <textarea
                  rows={3}
                  value={bdayCfg.message}
                  onChange={(e) =>
                    setBdayCfg({ ...bdayCfg, message: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1">
                    Auto-Warning Window (Days Before Due Date)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={debtorCfg.days_before_due ?? 7}
                    onChange={(e) =>
                      setDebtorCfg({
                        ...debtorCfg,
                        days_before_due: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1">
                    Suggested Default Penalty (%) for Calculator
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    value={debtorCfg.default_interest_rate_pct ?? 5}
                    onChange={(e) =>
                      setDebtorCfg({
                        ...debtorCfg,
                        default_interest_rate_pct: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-6 pt-1 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={debtorCfg.notify_on_price_review}
                    onChange={(e) =>
                      setDebtorCfg({
                        ...debtorCfg,
                        notify_on_price_review: e.target.checked,
                      })
                    }
                  />
                  Notify clients on Price Review
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={debtorCfg.notify_debtors_on_due_date}
                    onChange={(e) =>
                      setDebtorCfg({
                        ...debtorCfg,
                        notify_debtors_on_due_date: e.target.checked,
                      })
                    }
                  />
                  Notify debtors on payment due date
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bdayCfg.enabled}
                    onChange={(e) =>
                      setBdayCfg({ ...bdayCfg, enabled: e.target.checked })
                    }
                  />
                  Auto-send Birthday Emails
                </label>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleSaveAutomation}
                className="px-5 py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
              >
                Save Automation Settings
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiFetch("/crm/debtors/run-warnings", {
                      method: "POST",
                    });
                    notify(
                      "ok",
                      `Warnings checked: ${res.sent_count} sent, ${res.queued_count} queued, ${res.skipped_already_warned} skipped (already warned today)`
                    );
                    await loadAll();
                  } catch (e: unknown) {
                    notify(
                      "err",
                      e instanceof Error ? e.message : "Failed to run warnings"
                    );
                  }
                }}
                className="px-4 py-2.5 text-sm font-medium border border-amber-stat/40 text-amber-stat bg-amber-stat/10 rounded-lg hover:bg-amber-stat hover:text-white transition-colors"
              >
                Send Due/Overdue Warnings Now
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 bg-canvas rounded-xl border border-border-light p-5 self-start space-y-3">
            <h4 className="text-sm font-semibold text-charcoal flex items-center gap-2">
              <Cake size={16} className="text-red-stat" /> This Month&apos;s
              Birthday Clients
            </h4>
            {birthdays.length === 0 ? (
              <p className="text-xs text-charcoal-muted py-4">
                No clients with a birthday this month.
              </p>
            ) : (
              <div className="divide-y divide-border-faint">
                {birthdays.map((b) => (
                  <div
                    key={b.id}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-medium text-charcoal">
                        {b.full_name}
                      </p>
                      <p className="text-[11px] text-charcoal-faint">{b.dob}</p>
                    </div>
                    <button
                      onClick={async () => {
                        try {
                          const resp = await apiFetch("/crm/email/send", {
                            method: "POST",
                            body: JSON.stringify({
                              recipients: [b.email],
                              subject: bdayCfg.subject,
                              body_html: bdayCfg.message.replace(
                                "{{client_name}}",
                                b.full_name
                              ),
                              category: "birthday",
                            }),
                          });
                          const first = Array.isArray(resp?.results) ? resp.results[0] : null;
                          if (first?.status === "failed") {
                            notify("err", `Birthday greeting failed: ${first.detail || "Check Email Logs"}`);
                          } else {
                            notify(
                              "ok",
                              `Birthday greeting ${first?.status === "sent" ? "sent" : "queued"} for ${b.full_name}`
                            );
                          }
                          await loadAll();
                        } catch (err: unknown) {
                          notify("err", err instanceof Error ? err.message : "Failed to send greeting");
                        }
                      }}
                      className="px-2.5 py-1 text-[11px] bg-purple-soft text-purple-brand rounded-md font-medium"
                    >
                      Send Wish
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Dynamic Legal Letter Engine (matching scene01771) */}
      {tab === "letters" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-canvas rounded-xl border border-border-light p-4 space-y-3 self-start">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-charcoal">
                Letter Templates
              </h3>
              <button
                onClick={() => setCreatingTpl((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-purple-brand"
              >
                <Plus size={13} /> New
              </button>
            </div>
            <div className="divide-y divide-border-faint">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className={`py-2.5 px-3 rounded-lg flex items-center justify-between cursor-pointer ${
                    activeTemplateId === tpl.id
                      ? "bg-purple-soft text-purple-brand font-medium"
                      : "hover:bg-canvas-subtle"
                  }`}
                  onClick={() => setActiveTemplateId(tpl.id)}
                >
                  <div>
                    <p className="text-xs">{tpl.name}</p>
                    <p className="text-[10px] text-charcoal-faint uppercase">
                      {tpl.letter_type.replace("_", " ")} · {tpl.audience}
                    </p>
                  </div>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (!confirm(`Delete template "${tpl.name}"?`)) return;
                      try {
                        await apiFetch(`/letters/templates/${tpl.id}`, {
                          method: "DELETE",
                        });
                        notify("ok", `Deleted template "${tpl.name}"`);
                        await loadAll();
                      } catch (err: unknown) {
                        notify("err", err instanceof Error ? err.message : "Failed to delete template");
                      }
                    }}
                    className="text-charcoal-faint hover:text-red-stat"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-5">
            {creatingTpl ? (
              <form
                onSubmit={handleCreateTemplate}
                className="bg-canvas rounded-xl border border-border-light p-5 space-y-3"
              >
                <h4 className="text-sm font-semibold text-charcoal">
                  Create Letter Template
                </h4>
                <div className="grid sm:grid-cols-3 gap-3">
                  <input
                    required
                    placeholder="Template Name"
                    value={newTpl.name}
                    onChange={(e) =>
                      setNewTpl({ ...newTpl, name: e.target.value })
                    }
                    className="px-3 py-2 text-sm border border-border-light rounded-lg"
                  />
                  <select
                    value={newTpl.letter_type}
                    onChange={(e) =>
                      setNewTpl({ ...newTpl, letter_type: e.target.value })
                    }
                    className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                  >
                    <option value="allocation">Allocation Letter</option>
                    <option value="provisional_allocation">
                      Provisional Allocation
                    </option>
                    <option value="offer">Offer Letter</option>
                    <option value="appointment">Appointment Letter</option>
                    <option value="employment">Employment Letter</option>
                  </select>
                  <select
                    value={newTpl.audience}
                    onChange={(e) =>
                      setNewTpl({ ...newTpl, audience: e.target.value })
                    }
                    className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                  >
                    <option value="Clients">Clients</option>
                    <option value="Investors">Investors</option>
                    <option value="Staff">Staff</option>
                  </select>
                </div>
                <RichTextEditor
                  value={newTpl.body_html}
                  onChange={(html) => setNewTpl({ ...newTpl, body_html: html })}
                  placeholder="Write your official letter template..."
                  minHeightClass="min-h-[140px]"
                  variables={[
                    { token: "{{client_name}}", label: "Client Name" },
                    { token: "{{plot_number}}", label: "Plot No." },
                    { token: "{{estate_name}}", label: "Estate Name" },
                    { token: "{{reg_no}}", label: "Reg. No." },
                    { token: "{{amount}}", label: "Amount" },
                    { token: "{{date}}", label: "Date" },
                    { token: "{{company_name}}", label: "Company" },
                  ]}
                />
                <textarea
                  rows={2}
                  placeholder="Terms & Conditions (optional)"
                  value={newTpl.terms_html}
                  onChange={(e) =>
                    setNewTpl({ ...newTpl, terms_html: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                >
                  Save Template
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleGenerateLetter}
                className="bg-canvas rounded-xl border border-border-light p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-charcoal">
                    Generate Official Letter
                  </h4>
                  <select
                    value={letterClientId}
                    onChange={(e) => handleSelectLetterClient(e.target.value)}
                    className="px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas text-charcoal"
                  >
                    <option value="">Quick-fill from Client (optional)...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <input
                    required
                    name="letter_recipient_name"
                    autoComplete="off"
                    placeholder="Client / Staff Name *"
                    value={letterVars.client_name}
                    onChange={(e) =>
                      setLetterVars({
                        ...letterVars,
                        client_name: e.target.value,
                      })
                    }
                    className="px-3 py-2 text-sm border border-border-light rounded-lg"
                  />
                  <div className="space-y-1.5">
                    <select
                      required={!customEstateMode}
                      value={customEstateMode ? "__custom__" : letterEstateId}
                      onChange={(e) => handleSelectLetterEstate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                    >
                      <option value="">-- Select Estate * --</option>
                      {estates.map((est) => (
                        <option key={est.id} value={est.id}>
                          {est.name}
                        </option>
                      ))}
                      <option value="__custom__">Other / Custom Location...</option>
                    </select>
                    {customEstateMode && (
                      <input
                        required
                        placeholder="Enter Estate / Office Name *"
                        value={letterVars.estate_name}
                        onChange={(e) =>
                          setLetterVars({
                            ...letterVars,
                            estate_name: e.target.value,
                          })
                        }
                        className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg"
                      />
                    )}
                  </div>
                  {letterPlots.length > 0 ? (
                    <select
                      required
                      value={letterVars.plot_number}
                      onChange={(e) => {
                        const plotNo = e.target.value;
                        const matched = letterPlots.find((p) => p.plot_number === plotNo);
                        setLetterVars({
                          ...letterVars,
                          plot_number: plotNo,
                          amount: matched && !letterVars.amount ? String(matched.total_price) : letterVars.amount,
                        });
                      }}
                      className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                    >
                      <option value="">-- Select Plot # * --</option>
                      {letterPlots.map((p) => (
                        <option key={p.id} value={p.plot_number}>
                          {p.plot_number}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required
                      placeholder="Plot # (e.g. RG-A01) *"
                      value={letterVars.plot_number}
                      onChange={(e) =>
                        setLetterVars({
                          ...letterVars,
                          plot_number: e.target.value,
                        })
                      }
                      className="px-3 py-2 text-sm border border-border-light rounded-lg"
                    />
                  )}
                  <input
                    type="number"
                    placeholder="Amount (₦)"
                    value={letterVars.amount}
                    onChange={(e) =>
                      setLetterVars({ ...letterVars, amount: e.target.value })
                    }
                    className="px-3 py-2 text-sm border border-border-light rounded-lg"
                  />
                  <input
                    type="date"
                    value={letterVars.date}
                    onChange={(e) =>
                      setLetterVars({ ...letterVars, date: e.target.value })
                    }
                    className="px-3 py-2 text-sm border border-border-light rounded-lg"
                  />
                  <input
                    placeholder="Reg. No / File Ref (optional)"
                    value={letterVars.reg_no}
                    onChange={(e) =>
                      setLetterVars({ ...letterVars, reg_no: e.target.value })
                    }
                    className="px-3 py-2 text-sm border border-border-light rounded-lg"
                  />
                </div>
                <div className="flex gap-3">
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                  >
                    Preview Letter
                  </button>
                  {renderedHtml && (
                    <button
                      type="button"
                      onClick={handlePrintLetter}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-border-light rounded-lg"
                    >
                      <Printer size={13} /> Print / Save PDF
                    </button>
                  )}
                </div>
              </form>
            )}

            {renderedHtml && (
              <div className="bg-canvas-subtle rounded-xl border border-border-light p-3 shadow-sm">
                <iframe
                  title="Official Letter Preview"
                  sandbox=""
                  srcDoc={`<!DOCTYPE html><html><body style="margin:0;background:#fff;">${renderedHtml}</body></html>`}
                  className="w-full min-h-[780px] bg-white rounded-lg border border-border-faint"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
