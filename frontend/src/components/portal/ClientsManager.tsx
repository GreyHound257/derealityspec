"use client";

import { useEffect, useState } from "react";
import {
  Users,
  Plus,
  ShoppingCart,
  Building2,
  DollarSign,
  Printer,
  Check,
  X,
  Trash2,
  Pencil,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn, fmtDate } from "@/lib/format";
import { usePortalContext } from "@/app/(portal)/context";

interface Client {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  address?: string;
  permanent_address?: string;
  office_address?: string;
  marital_status?: string;
  occupation?: string;
  next_of_kin_name?: string;
  next_of_kin_phone?: string;
  next_of_kin_address?: string;
  dob?: string;
  referred_by_id?: string;
  referred_by_name?: string;
  estate_id?: string;
  estate_name?: string;
  status: string;
  created_at: string;
}

interface Estate {
  id: string;
  name: string;
}

interface Plot {
  id: string;
  plot_number: string;
  size_sqm: number;
  total_price: number;
  status: string;
}

interface AgentOption {
  id: string;
  full_name: string;
  referral_code?: string;
}

interface ClientProperty {
  plot_id: string;
  estate_id: string;
  estate_name: string;
  prototype_name: string;
  plot_number: string;
  allocation_ref?: string;
  size_sqm: number;
  amount: number;
  discount: number;
  interest: number;
  markup: number;
  amount_purchased: number;
  amount_paid: number;
  balance: number;
  status: string;
  payments: {
    id: string;
    amount: number;
    payment_method: string;
    bank_description?: string;
    payment_date: string;
    status: string;
  }[];
  installments: {
    id: string;
    due_date: string;
    percentage: number;
    amount_due: number;
    is_paid: boolean;
  }[];
}

interface ServiceItem {
  id: string;
  service_type: string;
  amount: number;
  payment_method: string;
  notes?: string;
  status: string;
  created_at: string;
}

const SERVICE_TYPES = [
  "Application Form",
  "Change of Ownership",
  "Legal Search",
  "Development Levy",
  "Infrastructure Levy",
  "Swapping Payment",
  "Other Services",
];

export default function ClientsManager() {
  const { globalSearch } = usePortalContext();
  const [clients, setClients] = useState<Client[]>([]);
  const [estates, setEstates] = useState<Estate[]>([]);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<
    "profile" | "new-property" | "properties" | "services" | "create"
  >("profile");

  const [properties, setProperties] = useState<ClientProperty[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [availPlots, setAvailPlots] = useState<Plot[]>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // New Client form
  const [newClient, setNewClient] = useState({
    full_name: "",
    email: "",
    phone: "",
    address: "",
    permanent_address: "",
    office_address: "",
    marital_status: "Single",
    occupation: "",
    next_of_kin_name: "",
    next_of_kin_phone: "",
    next_of_kin_address: "",
    dob: "",
    referred_by_id: "",
    estate_id: "",
  });

  // New Property Sale form
  const [saleForm, setSaleForm] = useState({
    estate_id: "",
    plot_id: "",
    allocation_ref: "",
    discount: "0",
    interest: "0",
    markup: "0",
    initial_payment: "0",
    payment_method: "Bank Transfer",
    bank_description: "",
    plan_frequency: "monthly",
    plan_duration_months: "6",
    start_date: new Date().toISOString().slice(0, 10),
    due_date: "",
  });

  // Balance payment modal
  const [payBalancePlot, setPayBalancePlot] = useState<ClientProperty | null>(
    null
  );
  const [balanceAmt, setBalanceAmt] = useState("");
  const [balanceBank, setBalanceBank] = useState("Bank Transfer");

  // Service payment form
  const [svcForm, setSvcForm] = useState({
    service_type: "Application Form",
    amount: "10000",
    payment_method: "Bank Transfer",
    notes: "",
  });

  // Edit Client Profile
  const [editingClient, setEditingClient] = useState(false);
  const [editClientForm, setEditClientForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    address: "",
    permanent_address: "",
    office_address: "",
    marital_status: "",
    occupation: "",
    dob: "",
    next_of_kin_name: "",
    next_of_kin_phone: "",
    next_of_kin_address: "",
  });

  const startEditClient = (c: Client) => {
    setEditClientForm({
      full_name: c.full_name,
      email: c.email,
      phone: c.phone || "",
      address: c.address || "",
      permanent_address: c.permanent_address || "",
      office_address: c.office_address || "",
      marital_status: c.marital_status || "",
      occupation: c.occupation || "",
      dob: c.dob || "",
      next_of_kin_name: c.next_of_kin_name || "",
      next_of_kin_phone: c.next_of_kin_phone || "",
      next_of_kin_address: c.next_of_kin_address || "",
    });
    setEditingClient(true);
  };

  const handleSaveClientEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    try {
      await apiFetch(`/clients/${selectedClient.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: editClientForm.full_name,
          email: editClientForm.email,
          phone: editClientForm.phone || null,
          address: editClientForm.address || null,
          permanent_address: editClientForm.permanent_address || null,
          office_address: editClientForm.office_address || null,
          marital_status: editClientForm.marital_status || null,
          occupation: editClientForm.occupation || null,
          dob: editClientForm.dob || null,
          next_of_kin_name: editClientForm.next_of_kin_name || null,
          next_of_kin_phone: editClientForm.next_of_kin_phone || null,
          next_of_kin_address: editClientForm.next_of_kin_address || null,
        }),
      });
      notify("ok", "Client profile updated");
      setEditingClient(false);
      await loadClients(selectedClient.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to update client");
    }
  };

  const notify = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  };

  const loadClients = async (keepId?: string) => {
    try {
      const [cli, est, ag] = await Promise.all([
        apiFetch("/clients/"),
        apiFetch("/estates/"),
        apiFetch("/agents/"),
      ]);
      setClients(cli || []);
      setEstates(est || []);
      setAgents(ag || []);
      const target = keepId || selectedId || cli?.[0]?.id || null;
      setSelectedId(target);
      if (target) await loadClientDetails(target);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to load clients");
    }
  };

  const loadClientDetails = async (cid: string) => {
    try {
      const [props, svcs] = await Promise.all([
        apiFetch(`/clients/${cid}/properties`),
        apiFetch(`/clients/${cid}/services`),
      ]);
      setProperties(props || []);
      setServices(svcs || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadClients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!saleForm.estate_id) {
      setAvailPlots([]);
      return;
    }
    apiFetch(`/estates/${saleForm.estate_id}/plots`)
      .then((list: Plot[]) =>
        setAvailPlots((list || []).filter((p) => p.status === "available"))
      )
      .catch(() => setAvailPlots([]));
  }, [saleForm.estate_id]);

  const selectedClient = clients.find((c) => c.id === selectedId) || null;

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created: Client = await apiFetch("/clients/", {
        method: "POST",
        body: JSON.stringify({
          ...newClient,
          referred_by_id: newClient.referred_by_id || null,
          estate_id: newClient.estate_id || null,
        }),
      });
      notify("ok", `Client "${created.full_name}" registered`);
      setNewClient({
        full_name: "",
        email: "",
        phone: "",
        address: "",
        permanent_address: "",
        office_address: "",
        marital_status: "Single",
        occupation: "",
        next_of_kin_name: "",
        next_of_kin_phone: "",
        next_of_kin_address: "",
        dob: "",
        referred_by_id: "",
        estate_id: "",
      });
      setTab("profile");
      await loadClients(created.id);
    } catch (e: unknown) {
      notify(
        "err",
        e instanceof Error ? e.message : "Failed to register client"
      );
    }
  };

  const handleAssignProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient || !saleForm.plot_id) return;
    const chosenPlot = availPlots.find((p) => p.id === saleForm.plot_id);
    const netPrice = Math.max(
      0,
      (chosenPlot?.total_price || 0) -
        Number(saleForm.discount || 0) +
        Number(saleForm.interest || 0) +
        Number(saleForm.markup || 0)
    );
    const initial = Number(saleForm.initial_payment || 0);
    const remaining = Math.max(0, netPrice - initial);

    try {
      await apiFetch(`/clients/${selectedClient.id}/purchase`, {
        method: "POST",
        body: JSON.stringify({
          plot_id: saleForm.plot_id,
          allocation_ref: saleForm.allocation_ref || null,
          discount: Number(saleForm.discount || 0),
          interest: Number(saleForm.interest || 0),
          markup: Number(saleForm.markup || 0),
          initial_payment: initial,
          payment_method: saleForm.payment_method,
          bank_description: saleForm.bank_description || null,
          plan_frequency: saleForm.plan_frequency,
          plan_duration_months:
            saleForm.plan_frequency !== "custom" && saleForm.plan_frequency !== "outright"
              ? Number(saleForm.plan_duration_months || 6)
              : null,
          start_date: saleForm.start_date || null,
          installments:
            saleForm.plan_frequency === "custom" && remaining > 0 && saleForm.due_date
              ? [
                  {
                    due_date: saleForm.due_date,
                    percentage: netPrice > 0 ? Math.round((remaining / netPrice) * 10000) / 100 : 100,
                    amount_due: remaining,
                  },
                ]
              : [],
        }),
      });
      notify("ok", "Property sale recorded");
      setSaleForm({
        estate_id: "",
        plot_id: "",
        allocation_ref: "",
        discount: "0",
        interest: "0",
        markup: "0",
        initial_payment: "0",
        payment_method: "Bank Transfer",
        bank_description: "",
        plan_frequency: "monthly",
        plan_duration_months: "6",
        start_date: new Date().toISOString().slice(0, 10),
        due_date: "",
      });
      setTab("properties");
      await loadClientDetails(selectedClient.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Sale assignment failed");
    }
  };

  const handlePayBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient || !payBalancePlot) return;
    try {
      await apiFetch("/payments/", {
        method: "POST",
        body: JSON.stringify({
          plot_id: payBalancePlot.plot_id,
          client_id: selectedClient.id,
          amount: Number(balanceAmt),
          payment_method: balanceBank,
          auto_approve: true,
        }),
      });
      notify("ok", "Balance payment recorded & approved");
      setPayBalancePlot(null);
      setBalanceAmt("");
      await loadClientDetails(selectedClient.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Payment failed");
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    try {
      await apiFetch(`/clients/${selectedClient.id}/services`, {
        method: "POST",
        body: JSON.stringify({
          service_type: svcForm.service_type,
          amount: Number(svcForm.amount),
          payment_method: svcForm.payment_method,
          notes: svcForm.notes || null,
        }),
      });
      notify("ok", `${svcForm.service_type} recorded`);
      setSvcForm({ ...svcForm, notes: "" });
      await loadClientDetails(selectedClient.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to record service");
    }
  };

  const handlePrintReceipt = (prop: ClientProperty) => {
    if (!selectedClient) return;
    const w = window.open("", "_blank", "width=760,height=640");
    if (!w) return;
    w.document.write(`
      <html><head><title>Payment Receipt - ${prop.plot_number}</title>
      <style>body{font-family:Arial,sans-serif;padding:36px;color:#222}h1{color:#003366;margin-bottom:4px}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #ddd;padding:10px;text-align:left;font-size:13px}th{background:#f5f7fa}</style>
      </head><body>
      <h1>De Reality Spec Ltd.</h1>
      <p>Official Property Payment Statement</p><hr/>
      <p><strong>Client:</strong> ${selectedClient.full_name} (${selectedClient.email})</p>
      <p><strong>Property:</strong> ${prop.estate_name} — Plot ${prop.plot_number} (${prop.size_sqm} SQM)</p>
      <p><strong>Purchased Amount:</strong> ${fmtNgn(prop.amount_purchased)} | <strong>Paid:</strong> ${fmtNgn(prop.amount_paid)} | <strong>Balance:</strong> ${fmtNgn(prop.balance)}</p>
      <table><thead><tr><th>Date</th><th>Method</th><th>Reference/Bank</th><th>Amount</th><th>Status</th></tr></thead>
      <tbody>${prop.payments
        .map(
          (p) =>
            `<tr><td>${p.payment_date}</td><td>${p.payment_method}</td><td>${
              p.bank_description || "-"
            }</td><td>${fmtNgn(p.amount)}</td><td>${p.status}</td></tr>`
        )
        .join("")}</tbody></table>
      <script>window.print();</script>
      </body></html>
    `);
    w.document.close();
  };

  const filteredClients = clients.filter(
    (c) =>
      !globalSearch ||
      c.full_name.toLowerCase().includes(globalSearch.toLowerCase()) ||
      c.email.toLowerCase().includes(globalSearch.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-charcoal">
            Clients & Property Sales
          </h2>
          <p className="text-sm text-charcoal-muted">
            Manage client profiles, allocate plots, track balances & payment schedules, and bill services
          </p>
        </div>
        <button
          onClick={() => setTab("create")}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg"
        >
          <Plus size={15} />
          Register Client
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

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left Client Directory */}
        <div className="lg:col-span-3 bg-canvas rounded-xl border border-border-light overflow-hidden self-start">
          <div className="px-4 py-3 border-b border-border-faint">
            <span className="text-xs font-semibold uppercase tracking-wider text-charcoal-faint">
              Clients ({filteredClients.length})
            </span>
          </div>
          {filteredClients.length === 0 ? (
            <div className="p-6 text-center text-xs text-charcoal-muted">
              No clients registered yet.
            </div>
          ) : (
            <div className="divide-y divide-border-faint max-h-[600px] overflow-y-auto">
              {filteredClients.map((c, idx) => {
                const active = c.id === selectedId && tab !== "create";
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSelectedId(c.id);
                      if (tab === "create") setTab("profile");
                      loadClientDetails(c.id);
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      active
                        ? "bg-purple-soft text-purple-brand font-medium"
                        : "hover:bg-canvas-subtle text-charcoal"
                    }`}
                  >
                    <p className="text-sm truncate">
                      {idx + 1}. {c.full_name}
                    </p>
                    <p className="text-[11px] text-charcoal-faint truncate mt-0.5">
                      {c.phone || c.email}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Client Workspace */}
        <div className="lg:col-span-9 bg-canvas rounded-xl border border-border-light overflow-hidden">
          {tab === "create" ? (
            <form onSubmit={handleCreateClient} className="p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-border-faint pb-3">
                <h3 className="text-base font-semibold text-charcoal">
                  Register New Client
                </h3>
                {selectedClient && (
                  <button
                    type="button"
                    onClick={() => setTab("profile")}
                    className="text-xs text-charcoal-muted"
                  >
                    Cancel
                  </button>
                )}
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <input
                  required
                  name="client_full_name"
                  autoComplete="off"
                  placeholder="Full Name *"
                  value={newClient.full_name}
                  onChange={(e) =>
                    setNewClient({ ...newClient, full_name: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <input
                  required
                  type="email"
                  placeholder="Email Address *"
                  value={newClient.email}
                  onChange={(e) =>
                    setNewClient({ ...newClient, email: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <input
                  placeholder="Phone Number"
                  value={newClient.phone}
                  onChange={(e) =>
                    setNewClient({ ...newClient, phone: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <input
                  placeholder="Home Address"
                  value={newClient.address}
                  onChange={(e) =>
                    setNewClient({ ...newClient, address: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <input
                  placeholder="Permanent Address"
                  value={newClient.permanent_address}
                  onChange={(e) =>
                    setNewClient({
                      ...newClient,
                      permanent_address: e.target.value,
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <input
                  placeholder="Office Address"
                  value={newClient.office_address}
                  onChange={(e) =>
                    setNewClient({
                      ...newClient,
                      office_address: e.target.value,
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <select
                  value={newClient.marital_status}
                  onChange={(e) =>
                    setNewClient({
                      ...newClient,
                      marital_status: e.target.value,
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                </select>
                <input
                  placeholder="Occupation"
                  value={newClient.occupation}
                  onChange={(e) =>
                    setNewClient({ ...newClient, occupation: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <input
                  type="date"
                  title="Date of Birth"
                  value={newClient.dob}
                  onChange={(e) =>
                    setNewClient({ ...newClient, dob: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <input
                  placeholder="Next of Kin Name"
                  value={newClient.next_of_kin_name}
                  onChange={(e) =>
                    setNewClient({
                      ...newClient,
                      next_of_kin_name: e.target.value,
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <input
                  placeholder="Next of Kin Phone"
                  value={newClient.next_of_kin_phone}
                  onChange={(e) =>
                    setNewClient({
                      ...newClient,
                      next_of_kin_phone: e.target.value,
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <input
                  placeholder="Next of Kin Address"
                  value={newClient.next_of_kin_address}
                  onChange={(e) =>
                    setNewClient({
                      ...newClient,
                      next_of_kin_address: e.target.value,
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg"
                />
                <select
                  value={newClient.referred_by_id}
                  onChange={(e) =>
                    setNewClient({
                      ...newClient,
                      referred_by_id: e.target.value,
                    })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="">-- Referring Agent (Optional) --</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.full_name} ({a.referral_code})
                    </option>
                  ))}
                </select>
                <select
                  value={newClient.estate_id}
                  onChange={(e) =>
                    setNewClient({ ...newClient, estate_id: e.target.value })
                  }
                  className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                >
                  <option value="">-- Interested Estate --</option>
                  {estates.map((es) => (
                    <option key={es.id} value={es.id}>
                      {es.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
              >
                Save Client Profile
              </button>
            </form>
          ) : selectedClient ? (
            <>
              {/* Client Banner & Tabs (like video scene17311) */}
              <div className="bg-purple-brand text-white px-6 pt-5 pb-0">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="text-lg font-semibold">
                      {selectedClient.full_name}
                    </h3>
                    <p className="text-xs text-white/70">
                      {selectedClient.email} ·{" "}
                      {selectedClient.phone || "No phone"}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-white/15 capitalize">
                    {selectedClient.status.replace("_", " ")}
                  </span>
                </div>
                <div className="flex items-center gap-1 overflow-x-auto">
                  {[
                    { id: "profile", label: "Profile", icon: Users },
                    {
                      id: "new-property",
                      label: "New Property",
                      icon: ShoppingCart,
                    },
                    {
                      id: "properties",
                      label: `Properties (${properties.length})`,
                      icon: Building2,
                    },
                    { id: "services", label: "Services", icon: DollarSign },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setTab(t.id as typeof tab)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-t-lg transition-colors whitespace-nowrap ${
                        tab === t.id
                          ? "bg-canvas text-purple-brand"
                          : "text-white/75 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      <t.icon size={14} />
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Profile Tab */}
              {tab === "profile" && (
                editingClient ? (
                  <form onSubmit={handleSaveClientEdit} className="p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-border-faint pb-2">
                      <h4 className="text-sm font-semibold text-charcoal">
                        Edit Client Profile
                      </h4>
                      <button
                        type="button"
                        onClick={() => setEditingClient(false)}
                        className="text-xs text-charcoal-muted"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3 text-sm">
                      <input
                        required
                        name="edit_client_full_name"
                        autoComplete="off"
                        placeholder="Full Name *"
                        value={editClientForm.full_name}
                        onChange={(e) => setEditClientForm({ ...editClientForm, full_name: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        required
                        type="email"
                        placeholder="Email *"
                        value={editClientForm.email}
                        onChange={(e) => setEditClientForm({ ...editClientForm, email: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Phone"
                        value={editClientForm.phone}
                        onChange={(e) => setEditClientForm({ ...editClientForm, phone: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Home Address"
                        value={editClientForm.address}
                        onChange={(e) => setEditClientForm({ ...editClientForm, address: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Permanent Address"
                        value={editClientForm.permanent_address}
                        onChange={(e) => setEditClientForm({ ...editClientForm, permanent_address: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Office Address"
                        value={editClientForm.office_address}
                        onChange={(e) => setEditClientForm({ ...editClientForm, office_address: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Marital Status"
                        value={editClientForm.marital_status}
                        onChange={(e) => setEditClientForm({ ...editClientForm, marital_status: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Occupation"
                        value={editClientForm.occupation}
                        onChange={(e) => setEditClientForm({ ...editClientForm, occupation: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Date of Birth (YYYY-MM-DD)"
                        value={editClientForm.dob}
                        onChange={(e) => setEditClientForm({ ...editClientForm, dob: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Next of Kin Name"
                        value={editClientForm.next_of_kin_name}
                        onChange={(e) => setEditClientForm({ ...editClientForm, next_of_kin_name: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Next of Kin Phone"
                        value={editClientForm.next_of_kin_phone}
                        onChange={(e) => setEditClientForm({ ...editClientForm, next_of_kin_phone: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                      <input
                        placeholder="Next of Kin Address"
                        value={editClientForm.next_of_kin_address}
                        onChange={(e) => setEditClientForm({ ...editClientForm, next_of_kin_address: e.target.value })}
                        className="px-3 py-2 border border-border-light rounded-lg"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                      >
                        Save Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingClient(false)}
                        className="px-4 py-2 text-xs border border-border-light rounded-lg"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                <div className="p-6 grid sm:grid-cols-2 gap-6 text-sm">
                  <div className="space-y-3">
                    {[
                      ["Name", selectedClient.full_name],
                      ["Phone", selectedClient.phone || "—"],
                      ["Email", selectedClient.email],
                      ["Home Address", selectedClient.address || "—"],
                      [
                        "Permanent Address",
                        selectedClient.permanent_address || "—",
                      ],
                      ["Office Address", selectedClient.office_address || "—"],
                    ].map(([k, v]) => (
                      <div
                        key={k}
                        className="flex justify-between border-b border-border-faint pb-2"
                      >
                        <span className="text-charcoal-muted">{k}</span>
                        <span className="font-medium text-charcoal text-right">
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-3">
                    {[
                      ["Marital Status", selectedClient.marital_status || "—"],
                      ["Occupation", selectedClient.occupation || "—"],
                      ["Date of Birth", selectedClient.dob || "—"],
                      ["Next of Kin", selectedClient.next_of_kin_name || "—"],
                      [
                        "Next of Kin Phone",
                        selectedClient.next_of_kin_phone || "—",
                      ],
                      [
                        "Next of Kin Address",
                        selectedClient.next_of_kin_address || "—",
                      ],
                      [
                        "Referred By",
                        selectedClient.referred_by_name || "Direct",
                      ],
                    ].map(([k, v]) => (
                      <div
                        key={k}
                        className="flex justify-between border-b border-border-faint pb-2"
                      >
                        <span className="text-charcoal-muted">{k}</span>
                        <span className="font-medium text-charcoal text-right">
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="sm:col-span-2 flex justify-between items-center pt-2">
                    <button
                      onClick={() => startEditClient(selectedClient)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-purple-brand text-white rounded-lg"
                    >
                      <Pencil size={13} /> Edit Profile
                    </button>
                    <button
                      onClick={async () => {
                        if (!confirm(`Delete client "${selectedClient.full_name}"?`)) return;
                        try {
                          await apiFetch(`/clients/${selectedClient.id}`, {
                            method: "DELETE",
                          });
                          notify("ok", "Client deleted");
                          setSelectedId(null);
                          await loadClients();
                        } catch (err: unknown) {
                          notify("err", err instanceof Error ? err.message : "Failed to delete client");
                        }
                      }}
                      className="inline-flex items-center gap-1.5 text-xs text-red-stat hover:underline"
                    >
                      <Trash2 size={13} /> Delete Client
                    </button>
                  </div>
                </div>
                )
              )}

              {/* New Property Sale Tab */}
              {tab === "new-property" && (
                <form onSubmit={handleAssignProperty} className="p-6 space-y-4">
                  <h4 className="text-sm font-semibold text-charcoal">
                    Assign & Sell Plot to {selectedClient.full_name}
                  </h4>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">
                        Select Estate *
                      </label>
                      <select
                        required
                        value={saleForm.estate_id}
                        onChange={(e) =>
                          setSaleForm({
                            ...saleForm,
                            estate_id: e.target.value,
                            plot_id: "",
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      >
                        <option value="">-- Select Estate --</option>
                        {estates.map((es) => (
                          <option key={es.id} value={es.id}>
                            {es.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">
                        Select Available Plot *
                      </label>
                      <select
                        required
                        value={saleForm.plot_id}
                        onChange={(e) =>
                          setSaleForm({ ...saleForm, plot_id: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      >
                        <option value="">-- Select Plot --</option>
                        {availPlots.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.plot_number} ({p.size_sqm} SQM —{" "}
                            {fmtNgn(p.total_price)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">
                        Discount (₦)
                      </label>
                      <input
                        type="number"
                        value={saleForm.discount}
                        onChange={(e) =>
                          setSaleForm({ ...saleForm, discount: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">
                        Markup / Interest (₦)
                      </label>
                      <input
                        type="number"
                        value={saleForm.markup}
                        onChange={(e) =>
                          setSaleForm({ ...saleForm, markup: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">
                        Initial Payment (₦)
                      </label>
                      <input
                        type="number"
                        required
                        value={saleForm.initial_payment}
                        onChange={(e) =>
                          setSaleForm({
                            ...saleForm,
                            initial_payment: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">
                        Payment Method
                      </label>
                      <select
                        value={saleForm.payment_method}
                        onChange={(e) =>
                          setSaleForm({
                            ...saleForm,
                            payment_method: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      >
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Cash Deposit">Cash Deposit</option>
                        <option value="Cheque">Cheque</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">
                        Bank / Reference Description
                      </label>
                      <input
                        placeholder="e.g. Zenith Corporate 1012345678"
                        value={saleForm.bank_description}
                        onChange={(e) =>
                          setSaleForm({
                            ...saleForm,
                            bank_description: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">
                        Reg. No / Allocation Ref (Optional)
                      </label>
                      <input
                        placeholder="e.g. DRSL/ABJ/014"
                        value={saleForm.allocation_ref}
                        onChange={(e) =>
                          setSaleForm({ ...saleForm, allocation_ref: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">
                        Payment Plan Frequency
                      </label>
                      <select
                        value={saleForm.plan_frequency}
                        onChange={(e) =>
                          setSaleForm({ ...saleForm, plan_frequency: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      >
                        <option value="monthly">Monthly Installments</option>
                        <option value="weekly">Weekly Installments</option>
                        <option value="biweekly">Bi-Weekly Installments</option>
                        <option value="bimonthly">Bi-Monthly (Every 2 Months)</option>
                        <option value="quarterly">Quarterly</option>
                        <option value="yearly">Yearly</option>
                        <option value="outright">Outright (Full Payment)</option>
                        <option value="custom">Custom Single Due Date</option>
                      </select>
                    </div>
                    {saleForm.plan_frequency !== "outright" &&
                      saleForm.plan_frequency !== "custom" && (
                        <>
                          <div>
                            <label className="block text-xs font-medium text-charcoal mb-1">
                              Plan Duration (Months)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={240}
                              value={saleForm.plan_duration_months}
                              onChange={(e) =>
                                setSaleForm({
                                  ...saleForm,
                                  plan_duration_months: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-charcoal mb-1">
                              Schedule Start Date
                            </label>
                            <input
                              type="date"
                              value={saleForm.start_date}
                              onChange={(e) =>
                                setSaleForm({ ...saleForm, start_date: e.target.value })
                              }
                              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                            />
                          </div>
                        </>
                      )}
                    {saleForm.plan_frequency === "custom" && (
                      <div>
                        <label className="block text-xs font-medium text-charcoal mb-1">
                          Next Balance Due Date (if installment)
                        </label>
                        <input
                          type="date"
                          value={saleForm.due_date}
                          onChange={(e) =>
                            setSaleForm({ ...saleForm, due_date: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                        />
                      </div>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
                  >
                    Confirm Property Sale
                  </button>
                </form>
              )}

              {/* Properties & Payment History Tab (like video scene18391) */}
              {tab === "properties" && (
                <div className="p-6 space-y-6">
                  {properties.length === 0 ? (
                    <p className="text-sm text-charcoal-muted text-center py-8">
                      No properties assigned to this client yet.
                    </p>
                  ) : (
                    properties.map((prop) => (
                      <div
                        key={prop.plot_id}
                        className="border border-border-light rounded-xl overflow-hidden"
                      >
                        <div className="px-5 py-3.5 bg-canvas-subtle border-b border-border-faint flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-charcoal">
                              {prop.estate_name} — Plot {prop.plot_number}
                              {prop.allocation_ref && (
                                <span className="ml-2 text-xs font-mono px-2 py-0.5 rounded bg-purple-soft text-purple-brand">
                                  Ref: {prop.allocation_ref}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-charcoal-muted">
                              {prop.prototype_name || `${prop.size_sqm} SQM`}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {prop.balance > 0 && (
                              <button
                                onClick={() => {
                                  setPayBalancePlot(prop);
                                  setBalanceAmt(String(prop.balance));
                                }}
                                className="px-3 py-1.5 text-xs font-medium bg-purple-brand text-white rounded-lg"
                              >
                                Pay Balance
                              </button>
                            )}
                            <button
                              onClick={() => handlePrintReceipt(prop)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-border-light rounded-lg bg-canvas hover:bg-canvas-subtle"
                            >
                              <Printer size={12} /> Print Receipt
                            </button>
                          </div>
                        </div>

                        <div className="p-5 space-y-4">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div>
                              <span className="text-charcoal-faint">Amount</span>
                              <p className="font-semibold text-charcoal">
                                {fmtNgn(prop.amount)}
                              </p>
                            </div>
                            <div>
                              <span className="text-charcoal-faint">
                                Discount
                              </span>
                              <p className="font-semibold text-charcoal">
                                {fmtNgn(prop.discount)}
                              </p>
                            </div>
                            <div>
                              <span className="text-charcoal-faint">
                                Amount Paid
                              </span>
                              <p className="font-semibold text-green-stat">
                                {fmtNgn(prop.amount_paid)}
                              </p>
                            </div>
                            <div>
                              <span className="text-charcoal-faint">
                                Balance
                              </span>
                              <p className="font-semibold text-amber-stat">
                                {fmtNgn(prop.balance)}
                              </p>
                            </div>
                          </div>

                          {prop.payments.length > 0 && (
                            <div>
                              <p className="text-xs font-semibold text-charcoal mb-2">
                                Payment Details
                              </p>
                              <table className="w-full text-xs border border-border-faint">
                                <thead className="bg-canvas-subtle">
                                  <tr>
                                    <th className="text-left px-3 py-2">Date</th>
                                    <th className="text-left px-3 py-2">
                                      Amount Paid
                                    </th>
                                    <th className="text-left px-3 py-2">
                                      Method
                                    </th>
                                    <th className="text-left px-3 py-2">
                                      Bank/Description
                                    </th>
                                    <th className="text-left px-3 py-2">
                                      Status
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {prop.payments.map((pay) => (
                                    <tr
                                      key={pay.id}
                                      className="border-t border-border-faint"
                                    >
                                      <td className="px-3 py-2">
                                        {pay.payment_date}
                                      </td>
                                      <td className="px-3 py-2 font-medium">
                                        {fmtNgn(pay.amount)}
                                      </td>
                                      <td className="px-3 py-2">
                                        {pay.payment_method}
                                      </td>
                                      <td className="px-3 py-2">
                                        {pay.bank_description || "—"}
                                      </td>
                                      <td className="px-3 py-2 capitalize">
                                        {pay.status}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {prop.installments.length > 0 && (
                            <div>
                              <p className="text-xs font-semibold text-charcoal mb-2">
                                Installment Schedule
                              </p>
                              <table className="w-full text-xs border border-border-faint">
                                <thead className="bg-canvas-subtle">
                                  <tr>
                                    <th className="text-left px-3 py-2">
                                      Due Date
                                    </th>
                                    <th className="text-left px-3 py-2">
                                      Percentage
                                    </th>
                                    <th className="text-left px-3 py-2">
                                      Amount Due
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {prop.installments.map((inst) => (
                                    <tr
                                      key={inst.id}
                                      className="border-t border-border-faint"
                                    >
                                      <td className="px-3 py-2">
                                        {inst.due_date}
                                      </td>
                                      <td className="px-3 py-2">
                                        {inst.percentage}%
                                      </td>
                                      <td className="px-3 py-2 font-medium">
                                        {fmtNgn(inst.amount_due)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}

                  {payBalancePlot && (
                    <form
                      onSubmit={handlePayBalance}
                      className="p-4 rounded-xl bg-purple-soft/50 border border-purple-brand/20 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-charcoal">
                          Pay Balance — Plot {payBalancePlot.plot_number}
                        </p>
                        <button
                          type="button"
                          onClick={() => setPayBalancePlot(null)}
                          className="text-xs text-charcoal-muted"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-3">
                        <input
                          type="number"
                          required
                          value={balanceAmt}
                          onChange={(e) => setBalanceAmt(e.target.value)}
                          placeholder="Amount (₦)"
                          className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                        <select
                          value={balanceBank}
                          onChange={(e) => setBalanceBank(e.target.value)}
                          className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                        >
                          <option value="Bank Transfer">Bank Transfer</option>
                          <option value="Cash Deposit">Cash Deposit</option>
                          <option value="Cheque">Cheque</option>
                        </select>
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                      >
                        Record Balance Payment
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Services Tab (matching video scene17881) */}
              {tab === "services" && (
                <div className="p-6 space-y-6">
                  <form
                    onSubmit={handleAddService}
                    className="p-4 rounded-xl bg-canvas-subtle border border-border-faint space-y-3"
                  >
                    <h4 className="text-sm font-semibold text-charcoal">
                      Record Client Service Fee
                    </h4>
                    <div className="grid sm:grid-cols-3 gap-3">
                      <select
                        value={svcForm.service_type}
                        onChange={(e) =>
                          setSvcForm({
                            ...svcForm,
                            service_type: e.target.value,
                          })
                        }
                        className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      >
                        {SERVICE_TYPES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        required
                        placeholder="Amount (₦)"
                        value={svcForm.amount}
                        onChange={(e) =>
                          setSvcForm({ ...svcForm, amount: e.target.value })
                        }
                        className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      />
                      <input
                        placeholder="Notes (optional)"
                        value={svcForm.notes}
                        onChange={(e) =>
                          setSvcForm({ ...svcForm, notes: e.target.value })
                        }
                        className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                    >
                      Record Service Payment
                    </button>
                  </form>

                  <table className="w-full text-xs border border-border-faint rounded-xl overflow-hidden">
                    <thead className="bg-canvas-subtle border-b border-border-faint">
                      <tr>
                        <th className="text-left px-4 py-2.5">Service</th>
                        <th className="text-left px-4 py-2.5">Amount</th>
                        <th className="text-left px-4 py-2.5">Method</th>
                        <th className="text-left px-4 py-2.5">Date</th>
                        <th className="text-left px-4 py-2.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {services.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-4 py-6 text-center text-charcoal-muted"
                          >
                            No service payments recorded yet.
                          </td>
                        </tr>
                      ) : (
                        services.map((s) => (
                          <tr
                            key={s.id}
                            className="border-b border-border-faint last:border-0"
                          >
                            <td className="px-4 py-2.5 font-medium text-charcoal">
                              {s.service_type}
                            </td>
                            <td className="px-4 py-2.5 font-semibold">
                              {fmtNgn(s.amount)}
                            </td>
                            <td className="px-4 py-2.5">{s.payment_method}</td>
                            <td className="px-4 py-2.5">
                              {fmtDate(s.created_at)}
                            </td>
                            <td className="px-4 py-2.5 text-charcoal-muted">
                              {s.notes || "—"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div className="p-12 text-center text-sm text-charcoal-muted">
              Select a client or click &ldquo;Register Client&rdquo;.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
