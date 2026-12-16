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
  Pencil,
  Image as ImageIcon,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn, downloadCsv } from "@/lib/format";
import { sanitizeSvgClient } from "@/lib/sanitize";
import { usePortalContext } from "@/app/(portal)/context";
import SpreadsheetImporter from "./SpreadsheetImporter";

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
  image_url?: string;
  status?: string;
  is_public: boolean;
  svg_master_plan?: string;
  commission_tiers_json?: { tier: number; label: string; pct: number }[] | null;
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
  prototype_id?: string;
  plot_number: string;
  street_name?: string;
  svg_id?: string;
  size_sqm: number;
  rate_per_sqm: number;
  total_price: number;
  discount?: number;
  interest?: number;
  markup?: number;
  status: string;
  client_id?: string;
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
    "details" | "prototypes" | "plots" | "sales-sheet" | "import" | "new"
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
    total_land_size_sqm: "0",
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

  // Edit Estate state
  const [editingEstate, setEditingEstate] = useState(false);
  const [editEst, setEditEst] = useState({
    name: "",
    total_land_size_sqm: "",
    size_unit: "SQM",
    location: "",
    detailed_address: "",
    title_document: "",
    description: "",
    status: "active",
    is_public: true,
    made_for: [] as string[],
    features: [] as string[],
    featureInput: "",
    commissionMode: "inherit" as "inherit" | "custom",
    commission_tiers_json: [] as { tier: number; label: string; pct: number }[],
  });

  // Edit Prototype state
  const [editingProtoId, setEditingProtoId] = useState<string | null>(null);
  const [editProto, setEditProto] = useState({
    name: "",
    nickname: "",
    plot_size_sqm: "500",
    rate_per_sqm: "0",
    base_price: "0",
    development_levy: "0",
    infrastructure_levy: "0",
  });

  // Add / Edit Plot state
  const [showAddPlot, setShowAddPlot] = useState(false);
  const [newPlot, setNewPlot] = useState({
    plot_number: "",
    street_name: "",
    svg_id: "",
    prototype_id: "",
    size_sqm: "500",
    rate_per_sqm: "15000",
    total_price: "7500000",
  });
  const [editingPlotId, setEditingPlotId] = useState<string | null>(null);
  const [editPlot, setEditPlot] = useState({
    plot_number: "",
    street_name: "",
    svg_id: "",
    prototype_id: "",
    size_sqm: "500",
    rate_per_sqm: "0",
    total_price: "0",
    discount: "0",
    interest: "0",
    markup: "0",
    status: "available",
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

  // SVG preview & overwrite confirmation state
  const [svgPending, setSvgPending] = useState<{
    file: File;
    detected_count: number;
    streets: string[];
    sample_plots: { plot_number: string; street_name?: string; svg_id: string }[];
    existing_plots_count: number;
    existing_payments_count: number;
    requires_confirmation: boolean;
    digitizedFromImage?: boolean;
    previewSvgText?: string;
  } | null>(null);
  const [svgDefaults, setSvgDefaults] = useState({
    size_sqm: "500",
    rate_per_sqm: "15000",
    price: "7500000",
  });
  const [svgUploading, setSvgUploading] = useState(false);

  const handleSvgSelect = async (file: File) => {
    if (!selectedEstate) return;
    const isRaster =
      /\.(png|jpg|jpeg|webp)$/i.test(file.name) ||
      /^image\/(png|jpeg|webp)$/i.test(file.type);
    const fd = new FormData();
    fd.append("file", file);
    if (isRaster) {
      fd.append("prefix", "Plot");
    }
    try {
      const endpoint = isRaster
        ? `/estates/${selectedEstate.id}/svg/digitize`
        : `/estates/${selectedEstate.id}/svg/preview`;
      const preview = await apiFetch(endpoint, {
        method: "POST",
        body: fd,
      });
      let targetFile = file;
      if (isRaster && preview?.svg_text) {
        const baseName = file.name.replace(/\.[^.]+$/, "");
        targetFile = new File([preview.svg_text], `${baseName}-digitized.svg`, {
          type: "image/svg+xml",
        });
      }
      setSvgPending({
        file: targetFile,
        ...preview,
        digitizedFromImage: isRaster,
        previewSvgText: preview?.svg_text,
      });
    } catch (e: unknown) {
      notify(
        "err",
        e instanceof Error ? e.message : "Could not inspect layout file"
      );
    }
  };

  const handleConfirmSvgUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstate || !svgPending) return;
    setSvgUploading(true);
    const fd = new FormData();
    fd.append("file", svgPending.file);
    fd.append("confirm_overwrite", "true");
    fd.append("default_size_sqm", String(Number(svgDefaults.size_sqm) || 500));
    fd.append("default_rate_per_sqm", String(Number(svgDefaults.rate_per_sqm) || 0));
    fd.append("default_price", String(Number(svgDefaults.price) || 0));
    try {
      await apiFetch(`/estates/${selectedEstate.id}/svg`, {
        method: "POST",
        body: fd,
      });
      const countMsg =
        svgPending.detected_count > 0
          ? `SVG Master Plan uploaded — ${svgPending.detected_count} plot(s) synced`
          : "SVG Master Plan uploaded";
      notify("ok", countMsg);
      setSvgPending(null);
      await loadEstates(selectedEstate.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "SVG upload failed");
    } finally {
      setSvgUploading(false);
    }
  };

  const handleImageUpload = async (file: File) => {
    if (!selectedEstate) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      await apiFetch(`/estates/${selectedEstate.id}/image`, {
        method: "POST",
        body: fd,
      });
      notify("ok", "Estate showcase photo updated");
      await loadEstates(selectedEstate.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Image upload failed");
    }
  };

  const startEditEstate = (est: Estate) => {
    setEditEst({
      name: est.name,
      total_land_size_sqm: String(est.total_land_size_sqm ?? 0),
      size_unit: est.size_unit || "SQM",
      location: est.location || "",
      detailed_address: est.detailed_address || "",
      title_document: est.title_document || "",
      description: est.description || "",
      status: est.status || "active",
      is_public: est.is_public,
      made_for: est.made_for || [],
      features: est.features || [],
      featureInput: "",
      commissionMode: est.commission_tiers_json != null ? "custom" : "inherit",
      commission_tiers_json: est.commission_tiers_json || [],
    });
    setEditingEstate(true);
  };

  const handleSaveEstateEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstate) return;
    try {
      await apiFetch(`/estates/${selectedEstate.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editEst.name,
          total_land_size_sqm: Number(editEst.total_land_size_sqm) || 0,
          size_unit: editEst.size_unit,
          location: editEst.location,
          detailed_address: editEst.detailed_address || null,
          title_document: editEst.title_document || null,
          description: editEst.description || null,
          status: editEst.status,
          is_public: editEst.is_public,
          made_for: editEst.made_for,
          features: editEst.features,
          commission_tiers_json:
            editEst.commissionMode === "inherit" ? null : editEst.commission_tiers_json,
        }),
      });
      notify("ok", "Estate details updated");
      setEditingEstate(false);
      await loadEstates(selectedEstate.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to update estate");
    }
  };

  const startEditProto = (pr: Prototype) => {
    setEditingProtoId(pr.id);
    setEditProto({
      name: pr.name,
      nickname: pr.nickname || "",
      plot_size_sqm: String(pr.plot_size_sqm ?? 500),
      rate_per_sqm: String(pr.rate_per_sqm ?? 0),
      base_price: String(pr.base_price ?? 0),
      development_levy: String(pr.development_levy ?? 0),
      infrastructure_levy: String(pr.infrastructure_levy ?? 0),
    });
  };

  const handleSaveProtoEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstate || !editingProtoId) return;
    try {
      await apiFetch(`/estates/${selectedEstate.id}/prototypes/${editingProtoId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editProto.name,
          nickname: editProto.nickname || null,
          plot_size_sqm: Number(editProto.plot_size_sqm) || 0,
          rate_per_sqm: Number(editProto.rate_per_sqm) || 0,
          base_price: Number(editProto.base_price) || 0,
          development_levy: Number(editProto.development_levy) || 0,
          infrastructure_levy: Number(editProto.infrastructure_levy) || 0,
        }),
      });
      notify("ok", "Prototype updated");
      setEditingProtoId(null);
      await loadEstateChildren(selectedEstate.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to update prototype");
    }
  };

  const handleCreateSinglePlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstate) return;
    try {
      await apiFetch(`/estates/${selectedEstate.id}/plots`, {
        method: "POST",
        body: JSON.stringify({
          plot_number: newPlot.plot_number,
          street_name: newPlot.street_name || null,
          svg_id: newPlot.svg_id || newPlot.plot_number,
          prototype_id: newPlot.prototype_id || null,
          size_sqm: Number(newPlot.size_sqm) || 500,
          rate_per_sqm: Number(newPlot.rate_per_sqm) || 0,
          total_price: Number(newPlot.total_price) || 0,
        }),
      });
      notify("ok", `Plot ${newPlot.plot_number} created`);
      setShowAddPlot(false);
      setNewPlot({ ...newPlot, plot_number: "", svg_id: "" });
      await loadEstates(selectedEstate.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to create plot");
    }
  };

  const startEditPlot = (p: Plot) => {
    setEditingPlotId(p.id);
    setEditPlot({
      plot_number: p.plot_number,
      street_name: p.street_name || "",
      svg_id: p.svg_id || p.plot_number,
      prototype_id: p.prototype_id || "",
      size_sqm: String(p.size_sqm),
      rate_per_sqm: String(p.rate_per_sqm),
      total_price: String(p.total_price),
      discount: String(p.discount ?? 0),
      interest: String(p.interest ?? 0),
      markup: String(p.markup ?? 0),
      status: p.status,
    });
  };

  const handleSavePlotEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstate || !editingPlotId) return;
    try {
      await apiFetch(`/estates/${selectedEstate.id}/plots/${editingPlotId}`, {
        method: "PATCH",
        body: JSON.stringify({
          plot_number: editPlot.plot_number,
          street_name: editPlot.street_name || null,
          svg_id: editPlot.svg_id || editPlot.plot_number,
          prototype_id: editPlot.prototype_id || null,
          size_sqm: Number(editPlot.size_sqm) || 0,
          rate_per_sqm: Number(editPlot.rate_per_sqm) || 0,
          total_price: Number(editPlot.total_price) || 0,
          discount: Number(editPlot.discount) || 0,
          interest: Number(editPlot.interest) || 0,
          markup: Number(editPlot.markup) || 0,
          status: editPlot.status,
        }),
      });
      notify("ok", `Plot ${editPlot.plot_number} updated`);
      setEditingPlotId(null);
      await loadEstates(selectedEstate.id);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to update plot");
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
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab("import")}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-border-light bg-canvas hover:border-purple-brand text-charcoal rounded-lg transition-colors"
          >
            <FileSpreadsheet size={15} className="text-purple-brand" />
            Import Sheet
          </button>
          <button
            onClick={() => setTab("new")}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg transition-colors"
          >
            <Plus size={15} />
            New Estate
          </button>
        </div>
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
          {tab === "import" ? (
            <div className="p-6">
              <SpreadsheetImporter
                estates={estates}
                defaultEstateId={selectedId}
                onImported={() => loadEstates(selectedId || undefined)}
              />
            </div>
          ) : tab === "new" ? (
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
                    Initial Land Size (auto-updates from plots)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      placeholder="0 (auto-calculated from plots)"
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
                    className="px-4 py-2 text-xs font-medium bg-[#1E293B] hover:bg-[#334155] text-white rounded-lg transition-colors"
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
                    {
                      id: "import",
                      label: "Sheet Migration",
                      icon: Upload,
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

              {/* Tab 1: Basic Info / Edit Estate */}
              {tab === "details" && (
                editingEstate ? (
                  <form onSubmit={handleSaveEstateEdit} className="p-6 space-y-5">
                    <div className="flex items-center justify-between border-b border-border-faint pb-3">
                      <h3 className="text-base font-semibold text-charcoal">
                        Edit Estate: {selectedEstate.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setEditingEstate(false)}
                        className="text-xs text-charcoal-muted hover:text-charcoal"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-charcoal mb-1">Estate Name *</label>
                        <input
                          required
                          value={editEst.name}
                          onChange={(e) => setEditEst({ ...editEst, name: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-charcoal mb-1">Location *</label>
                        <input
                          required
                          value={editEst.location}
                          onChange={(e) => setEditEst({ ...editEst, location: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-charcoal mb-1">Detailed Address</label>
                        <input
                          value={editEst.detailed_address}
                          onChange={(e) => setEditEst({ ...editEst, detailed_address: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-charcoal mb-1">Title Document</label>
                        <input
                          value={editEst.title_document}
                          onChange={(e) => setEditEst({ ...editEst, title_document: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-charcoal mb-1">
                          Land Size {selectedEstate.total_plots > 0 ? "(Auto-summed from plots)" : ""}
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            disabled={selectedEstate.total_plots > 0}
                            value={
                              selectedEstate.total_plots > 0
                                ? String(selectedEstate.total_land_size_sqm)
                                : editEst.total_land_size_sqm
                            }
                            onChange={(e) => setEditEst({ ...editEst, total_land_size_sqm: e.target.value })}
                            className="flex-1 px-3 py-2 text-sm border border-border-light rounded-lg disabled:bg-canvas-subtle disabled:text-charcoal-muted"
                          />
                          <select
                            disabled={selectedEstate.total_plots > 0}
                            value={selectedEstate.total_plots > 0 ? "SQM" : editEst.size_unit}
                            onChange={(e) => setEditEst({ ...editEst, size_unit: e.target.value })}
                            className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas disabled:bg-canvas-subtle disabled:text-charcoal-muted"
                          >
                            <option value="SQM">SQM</option>
                            <option value="Acres">Acres</option>
                            <option value="Hectares">Hectares</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-charcoal mb-1">Status</label>
                          <select
                            value={editEst.status}
                            onChange={(e) => setEditEst({ ...editEst, status: e.target.value })}
                            className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                          >
                            <option value="active">Active</option>
                            <option value="sold_out">Sold Out</option>
                            <option value="draft">Draft</option>
                          </select>
                        </div>
                        <div className="flex items-end pb-2">
                          <label className="inline-flex items-center gap-2 text-xs font-medium text-charcoal cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editEst.is_public}
                              onChange={(e) => setEditEst({ ...editEst, is_public: e.target.checked })}
                            />
                            Show on Public Site
                          </label>
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1.5">Made For (Zoning)</label>
                      <div className="flex flex-wrap gap-3">
                        {MADE_FOR_OPTIONS.map((opt) => {
                          const checked = editEst.made_for.includes(opt);
                          return (
                            <label key={opt} className="inline-flex items-center gap-1.5 text-xs text-charcoal cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setEditEst({
                                    ...editEst,
                                    made_for: checked
                                      ? editEst.made_for.filter((x) => x !== opt)
                                      : [...editEst.made_for, opt],
                                  })
                                }
                              />
                              {opt}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-charcoal mb-1">Features</label>
                      <div className="flex gap-2 mb-2">
                        <input
                          value={editEst.featureInput}
                          onChange={(e) => setEditEst({ ...editEst, featureInput: e.target.value })}
                          placeholder="Add feature..."
                          className="flex-1 px-3 py-2 text-sm border border-border-light rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!editEst.featureInput.trim()) return;
                            setEditEst({
                              ...editEst,
                              features: [...editEst.features, editEst.featureInput.trim()],
                              featureInput: "",
                            });
                          }}
                          className="px-4 py-2 text-xs font-medium bg-[#1E293B] hover:bg-[#334155] text-white rounded-lg transition-colors"
                        >
                          Add
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {editEst.features.map((f) => (
                          <span
                            key={f}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-canvas-subtle border border-border-light rounded-full text-xs"
                          >
                            {f}
                            <button
                              type="button"
                              onClick={() =>
                                setEditEst({
                                  ...editEst,
                                  features: editEst.features.filter((x) => x !== f),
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
                      <label className="block text-xs font-medium text-charcoal mb-1">Description</label>
                      <textarea
                        rows={3}
                        value={editEst.description}
                        onChange={(e) => setEditEst({ ...editEst, description: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
                      />
                    </div>
                    <div className="p-4 rounded-xl bg-canvas-subtle border border-border-faint space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-charcoal">
                            Estate Commission Tiers Override
                          </p>
                          <p className="text-[11px] text-charcoal-muted">
                            Use company defaults or define 0, 1, 2, or 3+ tiers specific to this estate.
                          </p>
                        </div>
                        <select
                          value={editEst.commissionMode}
                          onChange={(e) =>
                            setEditEst({
                              ...editEst,
                              commissionMode: e.target.value as "inherit" | "custom",
                            })
                          }
                          className="px-2.5 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                        >
                          <option value="inherit">Inherit Company Default</option>
                          <option value="custom">Custom Tiers for This Estate</option>
                        </select>
                      </div>
                      {editEst.commissionMode === "custom" && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-charcoal-muted">
                              {editEst.commission_tiers_json.length === 0
                                ? "0% commission on this estate (No tiers)"
                                : `${editEst.commission_tiers_json.length} tier(s) active`}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditEst({
                                  ...editEst,
                                  commission_tiers_json: [
                                    ...editEst.commission_tiers_json,
                                    {
                                      tier: editEst.commission_tiers_json.length + 1,
                                      label:
                                        editEst.commission_tiers_json.length === 0
                                          ? "Realtor"
                                          : `Upline ${editEst.commission_tiers_json.length}`,
                                      pct: editEst.commission_tiers_json.length === 0 ? 10 : 3,
                                    },
                                  ],
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-purple-soft text-purple-brand rounded-md font-medium"
                            >
                              <Plus size={11} /> Add Tier
                            </button>
                          </div>
                          {editEst.commission_tiers_json.map((t, i) => (
                            <div key={i} className="grid grid-cols-12 gap-2 items-center">
                              <span className="col-span-2 text-[11px] font-mono text-charcoal-muted">
                                Tier {i + 1}
                              </span>
                              <input
                                value={t.label}
                                onChange={(e) => {
                                  const next = [...editEst.commission_tiers_json];
                                  next[i] = { ...next[i], tier: i + 1, label: e.target.value };
                                  setEditEst({ ...editEst, commission_tiers_json: next });
                                }}
                                className="col-span-6 px-2.5 py-1.5 text-xs border border-border-light rounded"
                              />
                              <div className="col-span-3 flex items-center gap-1">
                                <input
                                  type="number"
                                  step="0.1"
                                  min={0}
                                  max={100}
                                  value={t.pct}
                                  onChange={(e) => {
                                    const next = [...editEst.commission_tiers_json];
                                    next[i] = {
                                      ...next[i],
                                      tier: i + 1,
                                      pct: Number(e.target.value) || 0,
                                    };
                                    setEditEst({ ...editEst, commission_tiers_json: next });
                                  }}
                                  className="w-full px-2 py-1.5 text-xs border border-border-light rounded"
                                />
                                <span className="text-xs text-charcoal-muted">%</span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditEst({
                                    ...editEst,
                                    commission_tiers_json: editEst.commission_tiers_json
                                      .filter((_, idx) => idx !== i)
                                      .map((item, idx) => ({ ...item, tier: idx + 1 })),
                                  })
                                }
                                className="col-span-1 text-charcoal-faint hover:text-red-stat flex justify-center"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        className="px-5 py-2 text-sm font-medium bg-purple-brand text-white rounded-lg"
                      >
                        Save Estate Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingEstate(false)}
                        className="px-4 py-2 text-sm text-charcoal-muted border border-border-light rounded-lg"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="p-6 space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <h3 className="text-lg font-semibold text-charcoal">
                          {selectedEstate.name}
                        </h3>
                        <p className="text-xs text-charcoal-muted mt-0.5">
                          {selectedEstate.location || "Location not set"} ·{" "}
                          {selectedEstate.title_document || "No title document"}
                          {selectedEstate.detailed_address ? ` · ${selectedEstate.detailed_address}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-border-light rounded-lg cursor-pointer hover:bg-canvas-subtle">
                          <ImageIcon size={13} />
                          Upload Photo
                          <input
                            type="file"
                            accept=".png,.jpg,.jpeg,.webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleImageUpload(f);
                            }}
                          />
                        </label>
                        <button
                          onClick={() => startEditEstate(selectedEstate)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-purple-brand text-white rounded-lg hover:bg-purple-deep"
                        >
                          <Pencil size={13} />
                          Edit Estate
                        </button>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-4">
                      <div className="p-4 rounded-xl bg-canvas-subtle border border-border-faint">
                        <p className="text-xs text-charcoal-muted">Land Size</p>
                        <p className="text-lg font-semibold text-charcoal mt-1">
                          {selectedEstate.total_land_size_sqm.toLocaleString()}{" "}
                          {selectedEstate.size_unit}
                        </p>
                        {selectedEstate.total_plots > 0 && (
                          <p className="text-[11px] text-charcoal-faint mt-0.5">
                            Auto-summed from {selectedEstate.total_plots} plot(s)
                          </p>
                        )}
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
                )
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
                              <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                                <button
                                  onClick={() => startEditProto(pr)}
                                  className="text-charcoal-faint hover:text-purple-brand"
                                  title="Edit prototype"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  onClick={async () => {
                                    if (!confirm(`Delete prototype "${pr.name}"?`)) return;
                                    try {
                                      await apiFetch(
                                        `/estates/${selectedEstate.id}/prototypes/${pr.id}`,
                                        { method: "DELETE" }
                                      );
                                      notify("ok", `Prototype "${pr.name}" deleted`);
                                      await loadEstateChildren(selectedEstate.id);
                                    } catch (err: unknown) {
                                      notify("err", err instanceof Error ? err.message : "Failed to delete prototype");
                                    }
                                  }}
                                  className="text-charcoal-faint hover:text-red-stat"
                                  title="Delete prototype"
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

                  {editingProtoId && (
                    <form
                      onSubmit={handleSaveProtoEdit}
                      className="p-4 rounded-xl bg-purple-soft/40 border border-purple-brand/30 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-semibold text-charcoal">
                          Edit Prototype: {editProto.name}
                        </h4>
                        <button
                          type="button"
                          onClick={() => setEditingProtoId(null)}
                          className="text-xs text-charcoal-muted hover:text-charcoal"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-4 gap-3">
                        <input
                          required
                          placeholder="Name"
                          value={editProto.name}
                          onChange={(e) => setEditProto({ ...editProto, name: e.target.value })}
                          className="sm:col-span-2 px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          placeholder="Nickname"
                          value={editProto.nickname}
                          onChange={(e) => setEditProto({ ...editProto, nickname: e.target.value })}
                          className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          placeholder="Size (SQM)"
                          value={editProto.plot_size_sqm}
                          onChange={(e) => setEditProto({ ...editProto, plot_size_sqm: e.target.value })}
                          className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          placeholder="Rate / SQM (₦)"
                          value={editProto.rate_per_sqm}
                          onChange={(e) => setEditProto({ ...editProto, rate_per_sqm: e.target.value })}
                          className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          placeholder="Base Price (₦)"
                          value={editProto.base_price}
                          onChange={(e) => setEditProto({ ...editProto, base_price: e.target.value })}
                          className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          placeholder="Development Levy (₦)"
                          value={editProto.development_levy}
                          onChange={(e) => setEditProto({ ...editProto, development_levy: e.target.value })}
                          className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          placeholder="Infrastructure Levy (₦)"
                          value={editProto.infrastructure_levy}
                          onChange={(e) => setEditProto({ ...editProto, infrastructure_levy: e.target.value })}
                          className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                        >
                          Save Prototype
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingProtoId(null)}
                          className="px-4 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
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
                        Upload .SVG or .PNG/.JPG (CV Trace)
                        <input
                          type="file"
                          accept=".svg,image/svg+xml,.png,.jpg,.jpeg,.webp"
                          className="hidden"
                          onClick={(e) => {
                            (e.target as HTMLInputElement).value = "";
                          }}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSvgSelect(f);
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {/* SVG Overwrite Confirmation Warning Modal/Banner */}
                  {svgPending && (
                    <form
                      onSubmit={handleConfirmSvgUpload}
                      className="p-5 rounded-xl bg-amber-stat/10 border-2 border-amber-stat/40 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h4 className="text-sm font-semibold text-charcoal">
                            Confirm SVG Master Plan Import &amp; Plot Overwrite
                          </h4>
                          <p className="text-xs text-charcoal-muted mt-1">
                            File: <strong>{svgPending.file.name}</strong>
                            {svgPending.digitizedFromImage && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-purple-soft text-purple-brand font-semibold">
                                OpenCV Traced
                              </span>
                            )}{" "}
                            · Detected{" "}
                            <strong>{svgPending.detected_count}</strong> interactive plot shape(s)
                            {svgPending.streets.length > 0
                              ? ` across ${svgPending.streets.length} block(s): ${svgPending.streets.join(", ")}`
                              : ""}
                            .
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSvgPending(null)}
                          className="text-xs text-charcoal-muted hover:text-charcoal"
                        >
                          Cancel
                        </button>
                      </div>

                      {svgPending.previewSvgText && (
                        <div className="p-3 rounded-lg bg-canvas border border-border-light max-h-56 overflow-hidden">
                          <p className="text-[11px] text-charcoal-muted mb-1.5 font-medium">
                            CV Vectorized Layout Preview:
                          </p>
                          <div
                            className="w-full h-44 flex items-center justify-center [&>svg]:max-h-44 [&>svg]:w-auto"
                            dangerouslySetInnerHTML={{ __html: sanitizeSvgClient(svgPending.previewSvgText) }}
                          />
                        </div>
                      )}

                      {svgPending.existing_plots_count > 0 && svgPending.detected_count > 0 && (
                        <div className="p-3 rounded-lg bg-red-stat/10 border border-red-stat/30 text-xs text-red-stat">
                          <strong>Warning:</strong> Confirming will permanently{" "}
                          <strong>overwrite {svgPending.existing_plots_count} existing plot(s)</strong>{" "}
                          in <strong>{selectedEstate.name}</strong> with the{" "}
                          <strong>{svgPending.detected_count} plot(s)</strong> parsed from this SVG
                          {svgPending.existing_payments_count > 0
                            ? ` (including removing ${svgPending.existing_payments_count} linked payment record(s))`
                            : ""}
                          . This cannot be undone.
                        </div>
                      )}

                      {svgPending.detected_count === 0 && (
                        <div className="p-3 rounded-lg bg-canvas border border-border-light text-xs text-charcoal-muted">
                          No shape elements with <code>id</code> attributes were detected in this SVG. The SVG image will be attached without overwriting your existing plots.
                        </div>
                      )}

                      {svgPending.detected_count > 0 && (
                        <>
                          <div className="grid sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[11px] font-medium text-charcoal mb-1">
                                Default Plot Size (SQM)
                              </label>
                              <input
                                type="number"
                                required
                                value={svgDefaults.size_sqm}
                                onChange={(e) =>
                                  setSvgDefaults({ ...svgDefaults, size_sqm: e.target.value })
                                }
                                className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-charcoal mb-1">
                                Default Rate / SQM (₦)
                              </label>
                              <input
                                type="number"
                                value={svgDefaults.rate_per_sqm}
                                onChange={(e) =>
                                  setSvgDefaults({ ...svgDefaults, rate_per_sqm: e.target.value })
                                }
                                className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-charcoal mb-1">
                                Default Total Price (₦)
                              </label>
                              <input
                                type="number"
                                required
                                value={svgDefaults.price}
                                onChange={(e) =>
                                  setSvgDefaults({ ...svgDefaults, price: e.target.value })
                                }
                                className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                              />
                            </div>
                          </div>

                          {svgPending.sample_plots.length > 0 && (
                            <div className="text-[11px] text-charcoal-muted">
                              Sample IDs:{" "}
                              <span className="font-mono">
                                {svgPending.sample_plots
                                  .map((sp) => `${sp.plot_number}${sp.street_name ? ` (${sp.street_name})` : ""}`)
                                  .join(", ")}
                              </span>
                            </div>
                          )}
                        </>
                      )}

                      <div className="flex items-center gap-3">
                        <button
                          type="submit"
                          disabled={svgUploading}
                          className="px-4 py-2 text-xs font-medium bg-red-stat hover:opacity-90 text-white rounded-lg disabled:opacity-50"
                        >
                          {svgUploading
                            ? "Uploading & Importing..."
                            : svgPending.existing_plots_count > 0 && svgPending.detected_count > 0
                            ? "Yes, Overwrite Existing Plots & Upload SVG"
                            : "Confirm & Upload SVG"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSvgPending(null)}
                          className="px-4 py-2 text-xs font-medium border border-border-light rounded-lg bg-canvas"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Plots Table */}
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-charcoal-muted">
                      {plots.length} plot(s) in {selectedEstate.name}. Click edit to change plot number, street, size, rate, or price.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAddPlot(!showAddPlot)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1E293B] hover:bg-[#334155] text-white rounded-lg transition-colors"
                    >
                      <Plus size={13} />
                      Add Single Plot
                    </button>
                  </div>

                  {showAddPlot && (
                    <form
                      onSubmit={handleCreateSinglePlot}
                      className="p-4 rounded-xl bg-canvas-subtle border border-border-light space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-charcoal uppercase tracking-wider">
                          Add Single Plot
                        </h4>
                        <button
                          type="button"
                          onClick={() => setShowAddPlot(false)}
                          className="text-xs text-charcoal-muted"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-4 gap-2.5">
                        <input
                          required
                          placeholder="Plot # (e.g. RG-015)"
                          value={newPlot.plot_number}
                          onChange={(e) => setNewPlot({ ...newPlot, plot_number: e.target.value })}
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          placeholder="Street Name"
                          value={newPlot.street_name}
                          onChange={(e) => setNewPlot({ ...newPlot, street_name: e.target.value })}
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          placeholder="SVG Element ID (optional)"
                          value={newPlot.svg_id}
                          onChange={(e) => setNewPlot({ ...newPlot, svg_id: e.target.value })}
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <select
                          value={newPlot.prototype_id}
                          onChange={(e) => {
                            const pr = prototypes.find((x) => x.id === e.target.value);
                            setNewPlot({
                              ...newPlot,
                              prototype_id: e.target.value,
                              size_sqm: pr ? String(pr.plot_size_sqm) : newPlot.size_sqm,
                              rate_per_sqm: pr ? String(pr.rate_per_sqm) : newPlot.rate_per_sqm,
                              total_price: pr ? String(pr.base_price) : newPlot.total_price,
                            });
                          }}
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        >
                          <option value="">-- Optional Prototype --</option>
                          {prototypes.map((pr) => (
                            <option key={pr.id} value={pr.id}>{pr.name}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          required
                          placeholder="Size (SQM)"
                          value={newPlot.size_sqm}
                          onChange={(e) => setNewPlot({ ...newPlot, size_sqm: e.target.value })}
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          required
                          placeholder="Rate / SQM (₦)"
                          value={newPlot.rate_per_sqm}
                          onChange={(e) => setNewPlot({ ...newPlot, rate_per_sqm: e.target.value })}
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <input
                          type="number"
                          required
                          placeholder="Total Price (₦)"
                          value={newPlot.total_price}
                          onChange={(e) => setNewPlot({ ...newPlot, total_price: e.target.value })}
                          className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                        >
                          Save Plot
                        </button>
                      </div>
                    </form>
                  )}

                  {editingPlotId && (
                    <form
                      onSubmit={handleSavePlotEdit}
                      className="p-4 rounded-xl bg-purple-soft/40 border border-purple-brand/30 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-semibold text-charcoal">
                          Edit Plot: {editPlot.plot_number}
                        </h4>
                        <button
                          type="button"
                          onClick={() => setEditingPlotId(null)}
                          className="text-xs text-charcoal-muted hover:text-charcoal"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Plot Number *</label>
                          <input
                            required
                            value={editPlot.plot_number}
                            onChange={(e) => setEditPlot({ ...editPlot, plot_number: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Street Name</label>
                          <input
                            value={editPlot.street_name}
                            onChange={(e) => setEditPlot({ ...editPlot, street_name: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">SVG ID</label>
                          <input
                            value={editPlot.svg_id}
                            onChange={(e) => setEditPlot({ ...editPlot, svg_id: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Prototype</label>
                          <select
                            value={editPlot.prototype_id}
                            onChange={(e) => setEditPlot({ ...editPlot, prototype_id: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          >
                            <option value="">-- None --</option>
                            {prototypes.map((pr) => (
                              <option key={pr.id} value={pr.id}>{pr.name}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Size (SQM) *</label>
                          <input
                            type="number"
                            required
                            value={editPlot.size_sqm}
                            onChange={(e) => setEditPlot({ ...editPlot, size_sqm: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Rate / SQM (₦)</label>
                          <input
                            type="number"
                            value={editPlot.rate_per_sqm}
                            onChange={(e) => setEditPlot({ ...editPlot, rate_per_sqm: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Total Price (₦) *</label>
                          <input
                            type="number"
                            required
                            value={editPlot.total_price}
                            onChange={(e) => setEditPlot({ ...editPlot, total_price: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Status</label>
                          <select
                            value={editPlot.status}
                            onChange={(e) => setEditPlot({ ...editPlot, status: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          >
                            <option value="available">Available</option>
                            <option value="reserved">Reserved</option>
                            <option value="pending">Pending</option>
                            <option value="sold">Sold</option>
                            <option value="revoked">Revoked</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Discount (₦)</label>
                          <input
                            type="number"
                            value={editPlot.discount}
                            onChange={(e) => setEditPlot({ ...editPlot, discount: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Interest (₦)</label>
                          <input
                            type="number"
                            value={editPlot.interest}
                            onChange={(e) => setEditPlot({ ...editPlot, interest: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-charcoal mb-1">Markup (₦)</label>
                          <input
                            type="number"
                            value={editPlot.markup}
                            onChange={(e) => setEditPlot({ ...editPlot, markup: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas"
                          />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-medium bg-purple-brand text-white rounded-lg"
                        >
                          Save Plot Changes
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPlotId(null)}
                          className="px-4 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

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
                            <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                              <button
                                onClick={() => startEditPlot(p)}
                                className="text-charcoal-faint hover:text-purple-brand"
                                title="Edit plot"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                onClick={async () => {
                                  if (!confirm(`Delete plot "${p.plot_number}"?`)) return;
                                  try {
                                    await apiFetch(
                                      `/estates/${selectedEstate.id}/plots/${p.id}`,
                                      { method: "DELETE" }
                                    );
                                    notify("ok", `Plot "${p.plot_number}" deleted`);
                                    await loadEstates(selectedEstate.id);
                                  } catch (err: unknown) {
                                    notify("err", err instanceof Error ? err.message : "Failed to delete plot");
                                  }
                                }}
                                className="text-charcoal-faint hover:text-red-stat"
                                title="Delete plot"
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
