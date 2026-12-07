"use client";

import { useEffect, useState } from "react";
import {
  Building2,
  Plus,
  Trash2,
  Upload,
  Layers,
  Grid3X3,
  FileSpreadsheet,
  Map,
  Download,
  Check,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn, downloadCsv } from "@/lib/format";
import { usePortalContext } from "@/app/(portal)/context";

interface Estate {
  id: string;
  name: string;
  total_land_size_sqm: number;
  size_unit: string;
  title_document?: string;
  location?: string;
  description?: string;
  detailed_address?: string;
  made_for?: string[];
  features?: string[];
  is_public: boolean;
  svg_master_plan?: string;
  total_plots: number;
  available_plots: number;
  sold_plots: number;
}

interface Prototype {
  id: string;
  name: string;
  nickname?: string;
  bedspace?: number;
  bathroom?: number;
  parking_space?: number;
  kitchen?: number;
  plot_size_sqm: number;
  rate_per_sqm: number;
  base_price: number;
  development_levy: number;
  infrastructure_levy: number;
}

interface Plot {
  id: string;
  plot_number: string;
  street_name?: string;
  svg_id?: string;
  size_sqm: number;
  rate_per_sqm: number;
  total_price: number;
  status: string;
  client_name?: string;
  prototype_name?: string;
}

interface EstateSummaryRow {
  sn: number;
  prototype: string;
  nickname: string;
  plot_number: string;
  price_tag: number;
  sold_to: string;
  discount: number;
  interest: number;
  markup: number;
  sold_amount: number;
  amount_paid: number;
  balance: number;
  status: string;
}

const MADE_FOR_OPTIONS = [
  "Land",
  "House",
  "Shop",
  "Warehouse",
  "Plaza",
  "School",
  "Mortgage",
  "Land Banking",
];

export default function EstatesManager() {
  const { setActiveView, setSelectedEstateId, globalSearch } =
    usePortalContext();
  const [estates, setEstates] = useState<Estate[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<
    "details" | "prototypes" | "plots" | "sales-sheet" | "new"
  >("details");

  const [prototypes, setPrototypes] = useState<Prototype[]>([]);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [salesRows, setSalesRows] = useState<EstateSummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // New Estate form
  const [newEst, setNewEst] = useState({
    name: "",
    total_land_size_sqm: "20000",
    size_unit: "SQM",
    location: "",
    title_document: "Governor's Consent",
    description: "",
    detailed_address: "",
    made_for: ["Land", "Land Banking"] as string[],
    features: ["Gated Community", "Perimeter Fencing", "Good Road Network"],
    featureInput: "",
  });

  // New Prototype form
  const [newProto, setNewProto] = useState({
    name: "",
    nickname: "",
    bedspace: "",
    bathroom: "",
    parking_space: "",
    kitchen: "",
    plot_size_sqm: "500",
    rate_per_sqm: "15000",
    base_price: "7500000",
    development_levy: "500000",
    infrastructure_levy: "350000",
  });

  // Bulk Plot generator form
  const [bulkPlot, setBulkPlot] = useState({
    prefix: "PLT",
    start_number: "1",
    count: "10",
    street_name: "Avenue 1",
    prototype_id: "",
    size_sqm: "500",
    rate_per_sqm: "15000",
    total_price: "7500000",
  });

  const notify = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  };

  const loadEstates = async (keepId?: string) => {
    setLoading(true);
    try {
      const list: Estate[] = await apiFetch("/estates/");
      setEstates(list);
      const target = keepId || selectedId || list[0]?.id || null;
      setSelectedId(target);
      if (target) {
        await loadEstateChildren(target);
      }
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to load estates");
    } finally {
      setLoading(false);
    }
  };

  const loadEstateChildren = async (estateId: string) => {
    try {
      const [protos, plts, sum] = await Promise.all([
        apiFetch(`/estates/${estateId}/prototypes`),
        apiFetch(`/estates/${estateId}/plots`),
        apiFetch("/estates/summary/sales"),
      ]);
      setPrototypes(protos);
      setPlots(plts);
      const match = (sum || []).find(
        (s: { estate_id: string }) => s.estate_id === estateId
      );
      setSalesRows(match?.rows || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadEstates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedEstate = estates.find((e) => e.id === selectedId) || null;

  const handleCreateEstate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created: Estate = await apiFetch("/estates/", {
        method: "POST",
        body: JSON.stringify({
          name: newEst.name,
          total_land_size_sqm: Number(newEst.total_land_size_sqm) || 0,
          size_unit: newEst.size_unit,
          location: newEst.location,
          title_document: newEst.title_document,
          description: newEst.description,
          detailed_address: newEst.detailed_address,
          made_for: newEst.made_for,
          features: newEst.features,
          is_public: true,
        }),
      });
      notify("ok", `Estate "${created.name}" created`);
      setNewEst({
        ...newEst,
        name: "",
        location: "",
        description: "",
        detailed_address: "",
      });
      setTab("details");
      await loadEstates(created.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to create estate");
    }
  };

  const handleCreatePrototype = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstate) return;
    try {
      await apiFetch(`/estates/${selectedEstate.id}/prototypes`, {
        method: "POST",
        body: JSON.stringify({
          name: newProto.name,
          nickname: newProto.nickname || null,
          bedspace: newProto.bedspace ? Number(newProto.bedspace) : null,
          bathroom: newProto.bathroom ? Number(newProto.bathroom) : null,
          parking_space: newProto.parking_space
            ? Number(newProto.parking_space)
            : null,
          kitchen: newProto.kitchen ? Number(newProto.kitchen) : null,
          plot_size_sqm: Number(newProto.plot_size_sqm) || 500,
          rate_per_sqm: Number(newProto.rate_per_sqm) || 0,
          base_price: Number(newProto.base_price) || 0,
          development_levy: Number(newProto.development_levy) || 0,
          infrastructure_levy: Number(newProto.infrastructure_levy) || 0,
        }),
      });
      notify("ok", "Prototype added");
      setNewProto({ ...newProto, name: "", nickname: "" });
      await loadEstateChildren(selectedEstate.id);
    } catch (e: unknown) {
      notify(
        "err",
        e instanceof Error ? e.message : "Failed to create prototype"
      );
    }
  };

  const handleBulkPlots = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstate) return;
    try {
      await apiFetch(`/estates/${selectedEstate.id}/plots/bulk`, {
        method: "POST",
        body: JSON.stringify({
          prefix: bulkPlot.prefix,
          start_number: Number(bulkPlot.start_number) || 1,
          count: Number(bulkPlot.count) || 10,
          street_name: bulkPlot.street_name || null,
          prototype_id: bulkPlot.prototype_id || null,
          size_sqm: Number(bulkPlot.size_sqm) || 500,
          rate_per_sqm: Number(bulkPlot.rate_per_sqm) || 0,
          total_price: Number(bulkPlot.total_price) || 0,
        }),
      });
      notify("ok", `${bulkPlot.count} plots generated`);
      await loadEstates(selectedEstate.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to generate plots");
    }
  };

  const handleSvgUpload = async (file: File) => {
    if (!selectedEstate) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      await apiFetch(`/estates/${selectedEstate.id}/svg`, {
        method: "POST",
        body: fd,
      });
      notify("ok", "SVG Master Plan uploaded");
      await loadEstates(selectedEstate.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "SVG upload failed");
    }
  };

  const handleDeleteEstate = async (id: string) => {
    if (!confirm("Delete this estate and all its plots?")) return;
    try {
      await apiFetch(`/estates/${id}`, { method: "DELETE" });
      notify("ok", "Estate deleted");
      setSelectedId(null);
      await loadEstates();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Delete failed");
    }
  };

  const filteredEstates = estates.filter(
    (e) =>
      !globalSearch ||
      e.name.toLowerCase().includes(globalSearch.toLowerCase()) ||
      (e.location || "").toLowerCase().includes(globalSearch.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-charcoal">Estates Setup</h2>
          <p className="text-sm text-charcoal-muted">
            Create estates, configure building/land prototypes, generate plots, and manage master plans
          </p>
        </div>
        <button
          onClick={() => setTab("new")}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg transition-colors"
        >
          <Plus size={15} />
          New Estate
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
        {/* Left Estate Selector List (like video scene10081) */}
        <div className="lg:col-span-3 bg-canvas rounded-xl border border-border-light overflow-hidden self-start">
          <div className="px-4 py-3.5 border-b border-border-faint flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-charcoal-faint">
              Estates ({filteredEstates.length})
            </span>
          </div>
          {loading ? (
            <div className="p-4 space-y-2">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-10 bg-border-faint rounded-lg animate-pulse"
                />
              ))}
            </div>
          ) : filteredEstates.length === 0 ? (
            <div className="p-6 text-center text-xs text-charcoal-muted">
              No estates yet. Click &ldquo;New Estate&rdquo; to create one.
            </div>
          ) : (
            <div className="divide-y divide-border-faint">
              {filteredEstates.map((est, idx) => {
                const active = est.id === selectedId && tab !== "new";
                return (
                  <button
                    key={est.id}
                    onClick={() => {
                      setSelectedId(est.id);
                      if (tab === "new") setTab("details");
                      loadEstateChildren(est.id);
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors flex items-start justify-between gap-2 ${
                      active
                        ? "bg-purple-soft text-purple-brand font-medium"
                        : "hover:bg-canvas-subtle text-charcoal"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm truncate">
                        {idx + 1}. {est.name}
                      </p>
                      <p className="text-[11px] text-charcoal-faint truncate mt-0.5">
                        {est.location || "No location"} · {est.available_plots}/
                        {est.total_plots} avail
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Workspace */}
        <div className="lg:col-span-9 bg-canvas rounded-xl border border-border-light overflow-hidden">
          {tab === "new" ? (
            <form onSubmit={handleCreateEstate} className="p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-border-faint pb-4">
                <div>
                  <h3 className="text-base font-semibold text-charcoal">
                    Create New Estate
                  </h3>
                  <p className="text-xs text-charcoal-muted">
                    Configure estate boundaries, zoning, and features
                  </p>
                </div>
                {selectedEstate && (
                  <button
                    type="button"
                    onClick={() => setTab("details")}
                    className="text-xs text-charcoal-muted hover:text-charcoal"
                  >
                    Cancel
                  </button>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Estate Name *
                  </label>
                  <input
                    required
                    value={newEst.name}
                    onChange={(e) =>
                      setNewEst({ ...newEst, name: e.target.value })
                    }
                    placeholder="e.g. Royal Gardens Phase 3"
                    className="w-full px-3 py-2 text-sm border border-border-light rounded-lg focus:outline-none focus:border-purple-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Estate Location *
                  </label>
                  <input
                    required
                    value={newEst.location}
                    onChange={(e) =>
                      setNewEst({ ...newEst, location: e.target.value })
                    }
                    placeholder="e.g. Ibeju-Lekki, Lagos"
                    className="w-full px-3 py-2 text-sm border border-border-light rounded-lg focus:outline-none focus:border-purple-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Land Size
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      required
                      value={newEst.total_land_size_sqm}
                      onChange={(e) =>
                        setNewEst({
                          ...newEst,
                          total_land_size_sqm: e.target.value,
                        })
                      }
                      className="flex-1 px-3 py-2 text-sm border border-border-light rounded-lg focus:outline-none focus:border-purple-brand"
                    />
                    <select
                      value={newEst.size_unit}
                      onChange={(e) =>
                        setNewEst({ ...newEst, size_unit: e.target.value })
                      }
                      className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                    >
                      <option value="SQM">SQM</option>
                      <option value="Acres">Acres</option>
                      <option value="Hectares">Hectares</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Title Document
                  </label>
                  <input
                    value={newEst.title_document}
                    onChange={(e) =>
                      setNewEst({ ...newEst, title_document: e.target.value })
                    }
                    placeholder="e.g. Governor's Consent / C of O"
                    className="w-full px-3 py-2 text-sm border border-border-light rounded-lg focus:outline-none focus:border-purple-brand"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-charcoal mb-2">
                  Made For (Zoning)
                </label>
                <div className="flex flex-wrap gap-3">
                  {MADE_FOR_OPTIONS.map((opt) => {
                    const checked = newEst.made_for.includes(opt);
                    return (
                      <label
                        key={opt}
                        className="inline-flex items-center gap-1.5 text-xs text-charcoal cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setNewEst({
                              ...newEst,
                              made_for: checked
                                ? newEst.made_for.filter((x) => x !== opt)
                                : [...newEst.made_for, opt],
                            })
                          }
                          className="rounded border-border-light"
                        />
                        {opt}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  Features
                </label>
                <div className="flex gap-2 mb-2">
                  <input
                    value={newEst.featureInput}
                    onChange={(e) =>
                      setNewEst({ ...newEst, featureInput: e.target.value })
                    }
                    placeholder="Add feature (e.g. Borehole, Paved Roads)"
                    className="flex-1 px-3 py-2 text-sm border border-border-light rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newEst.featureInput.trim()) return;
                      setNewEst({
                        ...newEst,
                        features: [
                          ...newEst.features,
                          newEst.featureInput.trim(),
                        ],
                        featureInput: "",
                      });
                    }}
                    className="px-4 py-2 text-xs font-medium bg-charcoal text-white rounded-lg"
                  >
                    Add Feature
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {newEst.features.map((f) => (
                    <span
                      key={f}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-canvas-subtle border border-border-light rounded-full text-xs text-charcoal"
                    >
                      {f}
                      <button
                        type="button"
                        onClick={() =>
                          setNewEst({
                            ...newEst,
                            features: newEst.features.filter((x) => x !== f),
                          })
                        }
                        className="text-red-stat"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={newEst.description}
                  onChange={(e) =>
                    setNewEst({ ...newEst, description: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                />
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg transition-colors"
              >
                Save Estate
              </button>
            </form>
          ) : selectedEstate ? (
            <>
              {/* Tabs Header */}
              <div className="border-b border-border-faint px-4 flex flex-wrap items-center justify-between gap-2 bg-canvas-subtle">
                <div className="flex items-center gap-1 overflow-x-auto">
                  {[
                    { id: "details", label: "Properties", icon: Building2 },
                    { id: "prototypes", label: "Prototypes", icon: Layers },
                    { id: "plots", label: "Plots & SVG", icon: Grid3X3 },
                    {
                      id: "sales-sheet",
                      label: "Sales Sheet",
                      icon: FileSpreadsheet,
                    },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setTab(t.id as typeof tab)}
                      className={`inline-flex items-center gap-1.5 px-4 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                        tab === t.id
                          ? "border-purple-brand text-purple-brand bg-canvas"
                          : "border-transparent text-charcoal-muted hover:text-charcoal"
                      }`}
                    >
                      <t.icon size={14} />
                      {t.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 py-2">
                  <button
                    onClick={() => {
                      setSelectedEstateId(selectedEstate.id);
                      setActiveView("plot-tracker");
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-purple-soft text-purple-brand rounded-lg hover:bg-purple-brand hover:text-white transition-colors"
                  >
                    <Map size={13} />
                    Open Plot Tracker
                  </button>
                  <button
                    onClick={() => handleDeleteEstate(selectedEstate.id)}
                    className="p-1.5 text-charcoal-faint hover:text-red-stat rounded-lg"
                    title="Delete estate"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {/* Tab 1: Basic Info */}
              {tab === "details" && (
                <div className="p-6 space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-charcoal">
                      {selectedEstate.name}
                    </h3>
                    <p className="text-xs text-charcoal-muted mt-0.5">
                      {selectedEstate.location || "Location not set"} ·{" "}
                      {selectedEstate.title_document || "No title document"}
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <div className="p-4 rounded-xl bg-canvas-subtle border border-border-faint">
                      <p className="text-xs text-charcoal-muted">Land Size</p>
                      <p className="text-lg font-semibold text-charcoal mt-1">
                        {selectedEstate.total_land_size_sqm.toLocaleString()}{" "}
                        {selectedEstate.size_unit}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-green-stat/5 border border-green-stat/15">
                      <p className="text-xs text-charcoal-muted">
                        Available Plots
                      </p>
                      <p className="text-lg font-semibold text-green-stat mt-1">
                        {selectedEstate.available_plots} /{" "}
                        {selectedEstate.total_plots}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-red-stat/5 border border-red-stat/15">
                      <p className="text-xs text-charcoal-muted">Sold Plots</p>
                      <p className="text-lg font-semibold text-red-stat mt-1">
                        {selectedEstate.sold_plots}
                      </p>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-6 text-sm">
                    <div className="space-y-3">
                      <div>
                        <p className="text-xs text-charcoal-faint">Made For</p>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {(selectedEstate.made_for || ["Land"]).map((m) => (
                            <span
                              key={m}
                              className="px-2 py-0.5 text-xs bg-purple-soft text-purple-brand rounded-md"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs text-charcoal-faint">
                          Description
                        </p>
                        <p className="text-charcoal-muted mt-1 leading-relaxed">
                          {selectedEstate.description ||
                            "No description provided."}
                        </p>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-charcoal-faint">
                        Estate Features
                      </p>
                      <ul className="mt-1.5 space-y-1.5">
                        {(selectedEstate.features || []).map((f) => (
                          <li
                            key={f}
                            className="text-xs text-charcoal flex items-center gap-2"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-green-stat" />
                            {f}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Estate Prototypes */}
              {tab === "prototypes" && (
                <div className="p-6 space-y-6">
                  <form
                    onSubmit={handleCreatePrototype}
                    className="p-4 rounded-xl bg-canvas-subtle border border-border-faint space-y-4"
                  >
                    <h4 className="text-sm font-semibold text-charcoal">
                      Add Estate Prototype
                    </h4>
                    <div className="grid sm:grid-cols-4 gap-3">
                      <input
                        required
                        placeholder="Prototype Name (e.g. 500 SQM Land)"
                        value={newProto.name}
                        onChange={(e) =>
                          setNewProto({ ...newProto, name: e.target.value })
                        }
                        className="sm:col-span-2 px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      />
                      <input
                        placeholder="Nickname (e.g. 5-BED)"
                        value={newProto.nickname}
                        onChange={(e) =>
                          setNewProto({ ...newProto, nickname: e.target.value })
                        }
                        className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      />
                      <input
                        type="number"
                        placeholder="Plot Size (SQM)"
                        value={newProto.plot_size_sqm}
                        onChange={(e) =>
                          setNewProto({
                            ...newProto,
                            plot_size_sqm: e.target.value,
                          })
                        }
                        className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      />
                      <input
                        type="number"
                        placeholder="Rate / SQM (₦)"
                        value={newProto.rate_per_sqm}
                        onChange={(e) =>
                          setNewProto({
                            ...newProto,
                            rate_per_sqm: e.target.value,
                          })
                        }
                        className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      />
                      <input
                        type="number"
                        placeholder="Base Price (₦)"
                        value={newProto.base_price}
                        onChange={(e) =>
                          setNewProto({
                            ...newProto,
                            base_price: e.target.value,
                          })
                        }
                        className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      />
                      <input
                        type="number"
                        placeholder="Development Levy (₦)"
                        value={newProto.development_levy}
                        onChange={(e) =>
                          setNewProto({
                            ...newProto,
                            development_levy: e.target.value,
                          })
                        }
                        className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      />
                      <input
                        type="number"
                        placeholder="Infrastructure Levy (₦)"
                        value={newProto.infrastructure_levy}
                        onChange={(e) =>
                          setNewProto({
                            ...newProto,
                            infrastructure_levy: e.target.value,
                          })
                        }
                        className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                    >
                      Save Prototype
                    </button>
                  </form>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border-faint bg-canvas-subtle">
                          {[
                            "Prototype",
                            "Nickname",
                            "Size (SQM)",
                            "Base Price",
                            "Dev Levy",
                            "Infra Levy",
                            "",
                          ].map((h) => (
                            <th
                              key={h}
                              className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-4 py-2.5"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {prototypes.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="px-4 py-6 text-center text-xs text-charcoal-muted"
                            >
                              No prototypes defined yet.
                            </td>
                          </tr>
                        ) : (
                          prototypes.map((pr) => (
                            <tr
                              key={pr.id}
                              className="border-b border-border-faint last:border-0"
                            >
                              <td className="px-4 py-3 font-medium text-charcoal">
                                {pr.name}
                              </td>
                              <td className="px-4 py-3 text-charcoal-muted">
                                {pr.nickname || "—"}
                              </td>
                              <td className="px-4 py-3 text-charcoal">
                                {pr.plot_size_sqm}
                              </td>
                              <td className="px-4 py-3 font-medium text-charcoal">
                                {fmtNgn(pr.base_price)}
                              </td>
                              <td className="px-4 py-3 text-charcoal-muted">
                                {fmtNgn(pr.development_levy)}
                              </td>
                              <td className="px-4 py-3 text-charcoal-muted">
                                {fmtNgn(pr.infrastructure_levy)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  onClick={async () => {
                                    await apiFetch(
                                      `/estates/${selectedEstate.id}/prototypes/${pr.id}`,
                                      { method: "DELETE" }
                                    );
                                    loadEstateChildren(selectedEstate.id);
                                  }}
                                  className="text-charcoal-faint hover:text-red-stat"
                                >
                                  <Trash2 size={14} />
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

              {/* Tab 3: Plots & SVG Upload */}
              {tab === "plots" && (
                <div className="p-6 space-y-6">
                  {/* Bulk generator + SVG Upload */}
                  <div className="grid md:grid-cols-3 gap-4">
                    <form
                      onSubmit={handleBulkPlots}
                      className="md:col-span-2 p-4 rounded-xl bg-canvas-subtle border border-border-faint space-y-3"
                    >
                      <h4 className="text-sm font-semibold text-charcoal">
                        Bulk Generate Plots
                      </h4>
                      <div className="grid sm:grid-cols-4 gap-2.5">
                        <input
                          required
                          placeholder="Prefix (e.g. RG)"
                          value={bulkPlot.prefix}
                          onChange={(e) =>
                            setBulkPlot({ ...bulkPlot, prefix: e.target.value })
                          }
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          required
                          placeholder="Start #"
                          value={bulkPlot.start_number}
                          onChange={(e) =>
                            setBulkPlot({
                              ...bulkPlot,
                              start_number: e.target.value,
                            })
                          }
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          required
                          placeholder="Count"
                          value={bulkPlot.count}
                          onChange={(e) =>
                            setBulkPlot({ ...bulkPlot, count: e.target.value })
                          }
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          placeholder="Street Name"
                          value={bulkPlot.street_name}
                          onChange={(e) =>
                            setBulkPlot({
                              ...bulkPlot,
                              street_name: e.target.value,
                            })
                          }
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <select
                          value={bulkPlot.prototype_id}
                          onChange={(e) => {
                            const pr = prototypes.find(
                              (x) => x.id === e.target.value
                            );
                            setBulkPlot({
                              ...bulkPlot,
                              prototype_id: e.target.value,
                              size_sqm: pr
                                ? String(pr.plot_size_sqm)
                                : bulkPlot.size_sqm,
                              rate_per_sqm: pr
                                ? String(pr.rate_per_sqm)
                                : bulkPlot.rate_per_sqm,
                              total_price: pr
                                ? String(pr.base_price)
                                : bulkPlot.total_price,
                            });
                          }}
                          className="sm:col-span-2 px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        >
                          <option value="">-- Optional Prototype --</option>
                          {prototypes.map((pr) => (
                            <option key={pr.id} value={pr.id}>
                              {pr.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          required
                          placeholder="SQM"
                          value={bulkPlot.size_sqm}
                          onChange={(e) =>
                            setBulkPlot({
                              ...bulkPlot,
                              size_sqm: e.target.value,
                            })
                          }
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          required
                          placeholder="Total Price (₦)"
                          value={bulkPlot.total_price}
                          onChange={(e) =>
                            setBulkPlot({
                              ...bulkPlot,
                              total_price: e.target.value,
                            })
                          }
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                      >
                        Generate Plots
                      </button>
                    </form>

                    <div className="p-4 rounded-xl bg-canvas-subtle border border-border-faint flex flex-col justify-between">
                      <div>
                        <h4 className="text-sm font-semibold text-charcoal">
                          SVG Master Plan
                        </h4>
                        <p className="text-xs text-charcoal-muted mt-1">
                          Upload an SVG layout where polygon/rect IDs match plot numbers (e.g.{" "}
                          <code>RG-A01</code>).
                        </p>
                        {selectedEstate.svg_master_plan && (
                          <span className="inline-flex items-center gap-1 mt-2 text-[11px] font-medium text-green-stat">
                            <Check size={12} /> Custom SVG attached
                          </span>
                        )}
                      </div>
                      <label className="mt-3 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-border-light rounded-lg bg-canvas cursor-pointer hover:bg-canvas-subtle">
                        <Upload size={13} />
                        Upload .SVG File
                        <input
                          type="file"
                          accept=".svg,image/svg+xml"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSvgUpload(f);
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {/* Plots Table */}
                  <div className="overflow-x-auto max-h-96 overflow-y-auto border border-border-faint rounded-xl">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-canvas-subtle border-b border-border-faint">
                        <tr>
                          {[
                            "Plot #",
                            "Street",
                            "Size",
                            "Price",
                            "Status",
                            "Buyer",
                            "",
                          ].map((h) => (
                            <th
                              key={h}
                              className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-4 py-2.5"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {plots.map((p) => (
                          <tr
                            key={p.id}
                            className="border-b border-border-faint last:border-0"
                          >
                            <td className="px-4 py-2.5 font-mono text-xs font-semibold text-charcoal">
                              {p.plot_number}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-charcoal-muted">
                              {p.street_name || "—"}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-charcoal">
                              {p.size_sqm} SQM
                            </td>
                            <td className="px-4 py-2.5 text-xs font-medium text-charcoal">
                              {fmtNgn(p.total_price)}
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                                  p.status === "available"
                                    ? "bg-green-stat/10 text-green-stat"
                                    : p.status === "sold"
                                    ? "bg-red-stat/10 text-red-stat"
                                    : "bg-amber-stat/10 text-amber-stat"
                                }`}
                              >
                                {p.status}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-xs text-charcoal-muted">
                              {p.client_name || "—"}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                onClick={async () => {
                                  await apiFetch(
                                    `/estates/${selectedEstate.id}/plots/${p.id}`,
                                    { method: "DELETE" }
                                  );
                                  loadEstates(selectedEstate.id);
                                }}
                                className="text-charcoal-faint hover:text-red-stat"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Tab 4: Sales Sheet (matching video scene19261) */}
              {tab === "sales-sheet" && (
                <div className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-charcoal-muted">
                      Full plot-by-plot sales ledger for{" "}
                      <strong>{selectedEstate.name}</strong>
                    </p>
                    <button
                      onClick={() =>
                        downloadCsv(
                          `${selectedEstate.name}-sales.csv`,
                          [
                            "S/N",
                            "Prototype",
                            "Plot",
                            "Price Tag",
                            "Sold To",
                            "Discount",
                            "Interest",
                            "Markup",
                            "Sold Amount",
                            "Amount Paid",
                            "Balance",
                          ],
                          salesRows.map((r) => [
                            r.sn,
                            r.prototype,
                            r.plot_number,
                            r.price_tag,
                            r.sold_to,
                            r.discount,
                            r.interest,
                            r.markup,
                            r.sold_amount,
                            r.amount_paid,
                            r.balance,
                          ])
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-purple-brand text-white rounded-lg"
                    >
                      <Download size={13} />
                      Export to CSV
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-border-faint rounded-xl">
                    <table className="w-full text-xs">
                      <thead className="bg-canvas-subtle border-b border-border-faint">
                        <tr>
                          {[
                            "S/N",
                            "Prototype",
                            "Plot",
                            "Price Tag",
                            "Sold To",
                            "Discount",
                            "Sold Amount",
                            "Paid",
                            "Balance",
                          ].map((h) => (
                            <th
                              key={h}
                              className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-3 py-2.5"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {salesRows.map((r) => (
                          <tr
                            key={r.plot_number}
                            className="border-b border-border-faint last:border-0 hover:bg-canvas-subtle"
                          >
                            <td className="px-3 py-2 text-charcoal-faint">
                              {r.sn}
                            </td>
                            <td className="px-3 py-2 text-charcoal">
                              {r.prototype}
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold text-charcoal">
                              {r.plot_number}
                            </td>
                            <td className="px-3 py-2">
                              {fmtNgn(r.price_tag)}
                            </td>
                            <td className="px-3 py-2 font-medium text-charcoal">
                              {r.sold_to || "—"}
                            </td>
                            <td className="px-3 py-2 text-charcoal-muted">
                              {fmtNgn(r.discount)}
                            </td>
                            <td className="px-3 py-2 font-medium">
                              {fmtNgn(r.sold_amount)}
                            </td>
                            <td className="px-3 py-2 text-green-stat font-medium">
                              {fmtNgn(r.amount_paid)}
                            </td>
                            <td className="px-3 py-2 text-amber-stat font-medium">
                              {fmtNgn(r.balance)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="p-12 text-center text-sm text-charcoal-muted">
              Select an estate on the left or create a new estate.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
