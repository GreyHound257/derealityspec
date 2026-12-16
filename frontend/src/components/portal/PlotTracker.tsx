"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Search,
  Filter,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Check,
  AlertCircle,
  Pencil,
  Loader2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn } from "@/lib/format";
import { sanitizeSvgClient } from "@/lib/sanitize";
import { usePlotLiveSync } from "@/lib/usePlotLiveSync";
import { usePortalContext } from "@/app/(portal)/context";

type PlotStatus = "available" | "reserved" | "pending" | "sold" | "revoked";

interface EstateOption {
  id: string;
  name: string;
  location?: string;
  svg_master_plan?: string | null;
}

interface PlotItem {
  id: string;
  estate_id: string;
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
  status: PlotStatus;
  client_id?: string;
  client_name?: string;
  prototype_name?: string;
}

interface ClientOption {
  id: string;
  full_name: string;
  email: string;
}

const statusConfig: Record<
  PlotStatus,
  { color: string; label: string; bg: string; text: string }
> = {
  available: {
    color: "#16A34A",
    label: "Available",
    bg: "bg-green-stat/10",
    text: "text-green-stat",
  },
  reserved: {
    color: "#D97706",
    label: "Reserved",
    bg: "bg-amber-stat/10",
    text: "text-amber-stat",
  },
  pending: {
    color: "#EAB308",
    label: "Pending Verification",
    bg: "bg-amber-stat/10",
    text: "text-amber-stat",
  },
  sold: {
    color: "#CC0000",
    label: "Sold",
    bg: "bg-red-stat/10",
    text: "text-red-stat",
  },
  revoked: {
    color: "#6B7280",
    label: "Revoked",
    bg: "bg-charcoal/10",
    text: "text-charcoal-muted",
  },
};

export default function PlotTracker() {
  const { selectedEstateId, setSelectedEstateId } = usePortalContext();
  const [estates, setEstates] = useState<EstateOption[]>([]);
  const [activeEstateId, setActiveEstateId] = useState<string>("");
  const [plots, setPlots] = useState<PlotItem[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [selectedPlot, setSelectedPlot] = useState<PlotItem | null>(null);
  const [filter, setFilter] = useState<PlotStatus | "all">("all");
  const [zoom, setZoom] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [hoveredPlot, setHoveredPlot] = useState<PlotItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [assignClientId, setAssignClientId] = useState("");
  const [feedback, setFeedback] = useState("");
  const [loadingPlots, setLoadingPlots] = useState(true);
  const [editingDetails, setEditingDetails] = useState(false);
  const [plotForm, setPlotForm] = useState({
    plot_number: "",
    street_name: "",
    svg_id: "",
    size_sqm: "",
    rate_per_sqm: "",
    total_price: "",
    discount: "0",
    interest: "0",
    markup: "0",
  });
  const svgHostRef = useRef<HTMLDivElement>(null);

  const openPlotDetailsEdit = (p: PlotItem) => {
    setPlotForm({
      plot_number: p.plot_number,
      street_name: p.street_name || "",
      svg_id: p.svg_id || p.plot_number,
      size_sqm: String(p.size_sqm),
      rate_per_sqm: String(p.rate_per_sqm),
      total_price: String(p.total_price),
      discount: String(p.discount ?? 0),
      interest: String(p.interest ?? 0),
      markup: String(p.markup ?? 0),
    });
    setEditingDetails(true);
  };

  const handleSavePlotDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlot || !activeEstateId) return;
    setSaving(true);
    setFeedback("");
    try {
      const updated: PlotItem = await apiFetch(
        `/estates/${activeEstateId}/plots/${selectedPlot.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            plot_number: plotForm.plot_number,
            street_name: plotForm.street_name || null,
            svg_id: plotForm.svg_id || plotForm.plot_number,
            size_sqm: Number(plotForm.size_sqm) || 0,
            rate_per_sqm: Number(plotForm.rate_per_sqm) || 0,
            total_price: Number(plotForm.total_price) || 0,
            discount: Number(plotForm.discount) || 0,
            interest: Number(plotForm.interest) || 0,
            markup: Number(plotForm.markup) || 0,
          }),
        }
      );
      setPlots((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setSelectedPlot(updated);
      setEditingDetails(false);
      setFeedback(`Plot ${updated.plot_number} details saved`);
    } catch (e: unknown) {
      setFeedback(e instanceof Error ? e.message : "Failed to save plot details");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    setLoadingPlots(true);
    Promise.all([apiFetch("/estates/"), apiFetch("/clients/")])
      .then(([estList, cliList]) => {
        setEstates(estList || []);
        setClients(cliList || []);
        const initial =
          selectedEstateId || (estList?.[0]?.id ? estList[0].id : "");
        setActiveEstateId(initial);
        if (!initial) setLoadingPlots(false);
      })
      .catch(() => setLoadingPlots(false));
  }, [selectedEstateId]);

  useEffect(() => {
    if (!activeEstateId) return;
    setSelectedPlot(null);
    setLoadingPlots(true);
    apiFetch(`/estates/${activeEstateId}/plots`)
      .then((data: PlotItem[]) => setPlots(data || []))
      .catch(() => setPlots([]))
      .finally(() => setLoadingPlots(false));
  }, [activeEstateId]);

  const liveSynced = usePlotLiveSync((evt) => {
    if (!activeEstateId) return;
    if (evt.estate_id && evt.estate_id !== activeEstateId) return;
    apiFetch(`/estates/${activeEstateId}/plots`)
      .then((data: PlotItem[]) => setPlots(data || []))
      .catch(() => {});
  });

  const activeEstate = estates.find((e) => e.id === activeEstateId) || null;
  const hasPlotsLoaded = plots.length > 0;

  // Inject raw SVG into host DOM only when estate SVG changes or finishes mounting (never on hover/selection)
  useEffect(() => {
    const container = svgHostRef.current;
    if (!container || loadingPlots) return;
    if (!activeEstate?.svg_master_plan || !hasPlotsLoaded) {
      container.innerHTML = "";
      return;
    }
    container.innerHTML = sanitizeSvgClient(activeEstate.svg_master_plan);
  }, [activeEstate?.id, activeEstate?.svg_master_plan, hasPlotsLoaded, loadingPlots]);

  // Bind dynamic colors, labels, and click/hover handlers when estate has a custom SVG master plan
  useEffect(() => {
    if (loadingPlots || !activeEstate?.svg_master_plan || !hasPlotsLoaded || !svgHostRef.current) return;
    const container = svgHostRef.current;
    const rootSvg = container.querySelector("svg") as SVGSVGElement | null;
    if (rootSvg) {
      rootSvg.style.width = "100%";
      rootSvg.style.height = "auto";
      rootSvg.style.display = "block";
      // Remove previously injected centroid labels before re-attaching
      rootSvg.querySelectorAll(".drs-svg-label").forEach((n) => n.remove());
    }

    plots.forEach((p) => {
      const targetId = p.svg_id || p.plot_number;
      const el = container.querySelector(`[id="${CSS.escape(targetId)}"]`) as
        | SVGGraphicsElement
        | null;
      if (el) {
        const cfg = statusConfig[p.status] || statusConfig.available;
        const matchesFilter = filter === "all" || p.status === filter;
        const matchesSearch =
          !searchQuery ||
          p.plot_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (p.client_name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
          (p.street_name || "").toLowerCase().includes(searchQuery.toLowerCase());
        const highlighted = matchesFilter && matchesSearch;
        const isSelected = selectedPlot?.id === p.id;

        el.style.pointerEvents = "all";
        el.style.fill = cfg.color;
        el.style.fillOpacity = !highlighted ? "0.08" : isSelected ? "0.65" : "0.28";
        el.style.stroke = isSelected ? "#111827" : cfg.color;
        el.style.strokeWidth = isSelected ? "3" : "1.4";
        el.style.strokeOpacity = highlighted ? "1" : "0.25";
        el.style.cursor = "pointer";
        el.style.transition = "fill-opacity 0.15s ease, stroke-width 0.15s ease";

        el.onclick = () => {
          setSelectedPlot(p);
          setAssignClientId(p.client_id || "");
          setEditingDetails(false);
          setFeedback("");
        };
        el.onmouseenter = () => {
          setHoveredPlot(p);
          if (!isSelected) {
            el.style.fillOpacity = "0.5";
          }
        };
        el.onmouseleave = () => {
          setHoveredPlot(null);
          if (!isSelected) {
            el.style.fillOpacity = !highlighted ? "0.08" : "0.28";
          }
        };

        // Add crisp centroid label inside each plot shape
        if (rootSvg && typeof el.getBBox === "function") {
          try {
            const bbox = el.getBBox();
            if (bbox.width > 18 && bbox.height > 14) {
              const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
              const shortText = p.plot_number
                .replace(/^block-/i, "")
                .replace(/-plot-/i, "-");
              label.setAttribute("x", String(bbox.x + bbox.width / 2));
              label.setAttribute("y", String(bbox.y + bbox.height / 2 + 3));
              label.setAttribute("text-anchor", "middle");
              label.setAttribute("class", "drs-svg-label");
              label.style.fontSize = Math.max(8, Math.min(13, bbox.width / 5)) + "px";
              label.style.fontWeight = "600";
              label.style.fill = "rgb(var(--drs-charcoal))";
              label.style.pointerEvents = "none";
              label.style.userSelect = "none";
              label.style.opacity = highlighted ? "0.9" : "0.25";
              label.textContent = shortText;
              rootSvg.appendChild(label);
            }
          } catch {
            // ignore getBBox errors on hidden nodes
          }
        }
      }
    });
  }, [activeEstate, plots, selectedPlot, filter, searchQuery, loadingPlots]);

  const filteredPlots = plots.filter((p) => {
    if (filter !== "all" && p.status !== filter) return false;
    if (
      searchQuery &&
      !p.plot_number.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !(p.client_name || "").toLowerCase().includes(searchQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const counts = {
    available: plots.filter((p) => p.status === "available").length,
    reserved: plots.filter(
      (p) => p.status === "reserved" || p.status === "pending"
    ).length,
    sold: plots.filter((p) => p.status === "sold").length,
  };

  const handleStatusChange = async (newStatus: PlotStatus) => {
    if (!selectedPlot || !activeEstateId) return;
    setSaving(true);
    setFeedback("");
    try {
      const updated: PlotItem = await apiFetch(
        `/estates/${activeEstateId}/plots/${selectedPlot.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: newStatus,
            client_id:
              newStatus === "available" || newStatus === "revoked"
                ? null
                : assignClientId || selectedPlot.client_id || null,
          }),
        }
      );
      setPlots((prev) =>
        prev.map((x) => (x.id === updated.id ? updated : x))
      );
      setSelectedPlot(updated);
      setFeedback(`Plot ${updated.plot_number} updated to ${updated.status}`);
    } catch (e: unknown) {
      setFeedback(
        e instanceof Error ? e.message : "Failed to update plot status"
      );
    } finally {
      setSaving(false);
    }
  };

  // Layout grid coordinates for auto-generated parcel map
  const cols = 8;

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header & Estate Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-semibold text-charcoal">
              Visual Plot Tracker
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                liveSynced
                  ? "bg-green-stat/10 text-green-stat"
                  : "bg-canvas-subtle text-charcoal-faint border border-border-light"
              }`}
              title={liveSynced ? "WebSocket live sync active" : "Manual refresh / fallback"}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveSynced ? "bg-green-stat animate-pulse" : "bg-charcoal-faint"
                }`}
              />
              {liveSynced ? "Live Sync" : "Synced"}
            </span>
          </div>
          <p className="text-sm text-charcoal-muted">
            Interactive estate parcel inventory — gated inside REMS Portal
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeEstateId}
            onChange={(e) => {
              setActiveEstateId(e.target.value);
              setSelectedEstateId(e.target.value);
            }}
            className="px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas font-medium text-charcoal focus:outline-none focus:border-purple-brand"
          >
            {estates.map((est) => (
              <option key={est.id} value={est.id}>
                {est.name} {est.location ? `(${est.location})` : ""}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-faint"
            />
            <input
              type="text"
              placeholder="Plot # or buyer..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-2 text-sm border border-border-light rounded-lg bg-canvas focus:outline-none focus:border-purple-brand w-44"
            />
          </div>

          <div className="flex items-center gap-1 bg-canvas border border-border-light rounded-lg p-0.5">
            {(["all", "available", "reserved", "pending", "sold"] as const).map(
              (f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors capitalize ${
                    filter === f
                      ? "bg-purple-brand text-white"
                      : "text-charcoal-muted hover:text-charcoal"
                  }`}
                >
                  {f}
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Counts */}
      <div className="grid grid-cols-3 gap-4">
        <div className="flex items-center justify-between p-4 rounded-xl border border-border-light bg-canvas">
          <div>
            <p className="text-2xl font-semibold text-green-stat">
              {counts.available}
            </p>
            <p className="text-xs text-charcoal-muted mt-0.5">
              Available Plots
            </p>
          </div>
          <span className="w-3 h-3 rounded-full bg-green-stat" />
        </div>
        <div className="flex items-center justify-between p-4 rounded-xl border border-border-light bg-canvas">
          <div>
            <p className="text-2xl font-semibold text-amber-stat">
              {counts.reserved}
            </p>
            <p className="text-xs text-charcoal-muted mt-0.5">
              Reserved / Pending
            </p>
          </div>
          <span className="w-3 h-3 rounded-full bg-amber-stat" />
        </div>
        <div className="flex items-center justify-between p-4 rounded-xl border border-border-light bg-canvas">
          <div>
            <p className="text-2xl font-semibold text-red-stat">
              {counts.sold}
            </p>
            <p className="text-xs text-charcoal-muted mt-0.5">Sold Plots</p>
          </div>
          <span className="w-3 h-3 rounded-full bg-red-stat" />
        </div>
      </div>

      {/* Main Split: SVG Map + Management Panel */}
      <div className="grid lg:grid-cols-4 gap-6">
        <div className="lg:col-span-3 bg-canvas rounded-xl border border-border-light overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-faint flex items-center justify-between">
            <div className="flex items-center gap-3">
              <h3 className="text-sm font-semibold text-charcoal">
                {activeEstate?.name || "Estate Map"}
              </h3>
              {hoveredPlot && (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-canvas-subtle border border-border-light text-charcoal">
                  {hoveredPlot.plot_number} · {hoveredPlot.size_sqm} SQM ·{" "}
                  {fmtNgn(hoveredPlot.total_price)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setZoom((z) => Math.min(z + 0.2, 2.2))}
                className="p-1.5 text-charcoal-muted hover:text-charcoal rounded-md hover:bg-canvas-subtle"
              >
                <ZoomIn size={16} />
              </button>
              <button
                onClick={() => setZoom((z) => Math.max(z - 0.2, 0.6))}
                className="p-1.5 text-charcoal-muted hover:text-charcoal rounded-md hover:bg-canvas-subtle"
              >
                <ZoomOut size={16} />
              </button>
              <button
                onClick={() => setZoom(1)}
                className="p-1.5 text-charcoal-muted hover:text-charcoal rounded-md hover:bg-canvas-subtle"
              >
                <RotateCcw size={16} />
              </button>
            </div>
          </div>

          <div className="p-5 overflow-auto max-h-[620px] bg-canvas-subtle/40">
            {loadingPlots ? (
              <div className="py-20 flex flex-col items-center justify-center gap-2 text-charcoal-muted">
                <Loader2 size={24} className="animate-spin text-purple-brand" />
                <span className="text-xs font-medium">Loading estate plots &amp; map...</span>
              </div>
            ) : plots.length === 0 ? (
              <div className="py-16 text-center text-sm text-charcoal-muted">
                No plots found in this estate. Add or bulk-generate plots in Estates Setup.
              </div>
            ) : activeEstate?.svg_master_plan ? (
              <div
                ref={svgHostRef}
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: "top left",
                  transition: "transform 0.2s",
                }}
              />
            ) : (
              <div
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: "top left",
                  transition: "transform 0.2s",
                }}
              >
                <svg
                  viewBox={`0 0 ${cols * 76 + 32} ${
                    Math.ceil(filteredPlots.length / cols) * 62 + 56
                  }`}
                  className="w-full h-auto min-w-[540px]"
                >
                  <text
                    x={(cols * 76 + 32) / 2}
                    y="18"
                    textAnchor="middle"
                    className="fill-charcoal-faint text-[9px] uppercase tracking-widest"
                  >
                    Estate Access Road — {activeEstate?.name}
                  </text>
                  <line
                    x1="16"
                    y1="26"
                    x2={cols * 76 + 16}
                    y2="26"
                    stroke="#D1D5DB"
                    strokeWidth="1.5"
                    strokeDasharray="5,4"
                  />

                  {filteredPlots.map((plot, idx) => {
                    const col = idx % cols;
                    const row = Math.floor(idx / cols);
                    const x = col * 76 + 16;
                    const y = row * 62 + 40;
                    const cfg =
                      statusConfig[plot.status] || statusConfig.available;
                    const isSelected = selectedPlot?.id === plot.id;

                    return (
                      <g
                        key={plot.id}
                        onClick={() => {
                          setSelectedPlot(plot);
                          setAssignClientId(plot.client_id || "");
                          setFeedback("");
                        }}
                        onMouseEnter={() => setHoveredPlot(plot)}
                        onMouseLeave={() => setHoveredPlot(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={x}
                          y={y}
                          width={68}
                          height={52}
                          rx={6}
                          fill={cfg.color}
                          fillOpacity={isSelected ? 0.38 : 0.16}
                          stroke={cfg.color}
                          strokeWidth={isSelected ? 2.2 : 1}
                          strokeOpacity={isSelected ? 1 : 0.5}
                        />
                        <text
                          x={x + 34}
                          y={y + 24}
                          textAnchor="middle"
                          className="text-[9px] font-semibold fill-charcoal pointer-events-none select-none"
                        >
                          {plot.plot_number}
                        </text>
                        <text
                          x={x + 34}
                          y={y + 37}
                          textAnchor="middle"
                          className="text-[7px] fill-charcoal-muted pointer-events-none select-none"
                        >
                          {plot.size_sqm} SQM
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          <div className="px-5 py-3 border-t border-border-faint flex flex-wrap items-center gap-5 bg-canvas">
            {Object.entries(statusConfig).map(([key, cfg]) => (
              <div key={key} className="flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-sm"
                  style={{ backgroundColor: cfg.color, opacity: 0.45 }}
                />
                <span className="text-[11px] text-charcoal-muted">
                  {cfg.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Plot Management Sidebar */}
        <div className="bg-canvas rounded-xl border border-border-light self-start">
          <div className="px-5 py-4 border-b border-border-faint">
            <h3 className="text-sm font-semibold text-charcoal">
              Plot Inspector
            </h3>
          </div>
          <div className="p-5">
            {selectedPlot ? (
              <motion.div
                key={selectedPlot.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-4"
              >
                <div className="text-center p-4 bg-canvas-subtle rounded-lg border border-border-faint">
                  <p className="text-lg font-semibold text-charcoal font-mono">
                    {selectedPlot.plot_number}
                  </p>
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium mt-1 ${
                      (
                        statusConfig[selectedPlot.status] ||
                        statusConfig.available
                      ).bg
                    } ${
                      (
                        statusConfig[selectedPlot.status] ||
                        statusConfig.available
                      ).text
                    }`}
                  >
                    {
                      (
                        statusConfig[selectedPlot.status] ||
                        statusConfig.available
                      ).label
                    }
                  </span>
                </div>

                <div className="space-y-2.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-charcoal-muted">Size</span>
                    <span className="font-medium text-charcoal">
                      {selectedPlot.size_sqm} SQM
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-charcoal-muted">Total Price</span>
                    <span className="font-semibold text-purple-brand">
                      {fmtNgn(selectedPlot.total_price)}
                    </span>
                  </div>
                  {selectedPlot.street_name && (
                    <div className="flex justify-between">
                      <span className="text-charcoal-muted">Street</span>
                      <span className="font-medium text-charcoal">
                        {selectedPlot.street_name}
                      </span>
                    </div>
                  )}
                  {selectedPlot.client_name && (
                    <div className="flex justify-between">
                      <span className="text-charcoal-muted">Assigned To</span>
                      <span className="font-medium text-charcoal text-right">
                        {selectedPlot.client_name}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-2">
                  {!editingDetails ? (
                    <button
                      type="button"
                      onClick={() => openPlotDetailsEdit(selectedPlot)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium border border-border-light rounded-lg text-charcoal hover:bg-canvas-subtle"
                    >
                      <Pencil size={12} />
                      Edit Plot Details
                    </button>
                  ) : (
                    <form
                      onSubmit={handleSavePlotDetails}
                      className="p-3 rounded-lg bg-canvas-subtle border border-border-light space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase text-charcoal">Edit Plot</span>
                        <button
                          type="button"
                          onClick={() => setEditingDetails(false)}
                          className="text-[11px] text-charcoal-muted"
                        >
                          Cancel
                        </button>
                      </div>
                      <input
                        required
                        placeholder="Plot Number"
                        value={plotForm.plot_number}
                        onChange={(e) => setPlotForm({ ...plotForm, plot_number: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-border-light rounded bg-canvas"
                      />
                      <input
                        placeholder="Street Name"
                        value={plotForm.street_name}
                        onChange={(e) => setPlotForm({ ...plotForm, street_name: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-border-light rounded bg-canvas"
                      />
                      <input
                        placeholder="SVG Element ID"
                        value={plotForm.svg_id}
                        onChange={(e) => setPlotForm({ ...plotForm, svg_id: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-border-light rounded bg-canvas"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          required
                          placeholder="Size (SQM)"
                          value={plotForm.size_sqm}
                          onChange={(e) => setPlotForm({ ...plotForm, size_sqm: e.target.value })}
                          className="px-2.5 py-1.5 text-xs border border-border-light rounded bg-canvas"
                        />
                        <input
                          type="number"
                          placeholder="Rate / SQM"
                          value={plotForm.rate_per_sqm}
                          onChange={(e) => setPlotForm({ ...plotForm, rate_per_sqm: e.target.value })}
                          className="px-2.5 py-1.5 text-xs border border-border-light rounded bg-canvas"
                        />
                      </div>
                      <input
                        type="number"
                        required
                        placeholder="Total Price (₦)"
                        value={plotForm.total_price}
                        onChange={(e) => setPlotForm({ ...plotForm, total_price: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-border-light rounded bg-canvas"
                      />
                      <button
                        type="submit"
                        disabled={saving}
                        className="w-full py-1.5 text-xs font-medium bg-purple-brand text-white rounded"
                      >
                        Save Details
                      </button>
                    </form>
                  )}
                </div>

                <div className="pt-3 border-t border-border-faint space-y-2.5">
                  <label className="block text-xs font-medium text-charcoal">
                    Assign Client (Optional)
                  </label>
                  <select
                    value={assignClientId}
                    onChange={(e) => setAssignClientId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                  >
                    <option value="">-- Unassigned --</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name}
                      </option>
                    ))}
                  </select>

                  <label className="block text-xs font-medium text-charcoal pt-1">
                    Update Plot Status
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      ["available", "reserved", "pending", "sold", "revoked"] as PlotStatus[]
                    ).map((st) => (
                      <button
                        key={st}
                        disabled={saving}
                        onClick={() => handleStatusChange(st)}
                        className={`py-2 px-2 text-xs font-medium rounded-lg border transition-colors capitalize ${
                          selectedPlot.status === st
                            ? "bg-purple-brand text-white border-purple-brand"
                            : "border-border-light text-charcoal hover:bg-canvas-subtle"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {feedback && (
                  <div className="p-2.5 rounded-lg bg-green-stat/10 text-green-stat text-xs flex items-center gap-1.5">
                    <Check size={13} />
                    {feedback}
                  </div>
                )}
              </motion.div>
            ) : (
              <div className="text-center py-10">
                <Filter size={24} className="mx-auto text-charcoal-faint mb-3" />
                <p className="text-sm text-charcoal-muted">
                  Click any plot on the map to inspect or update status
                </p>
                <div className="mt-4 flex items-center justify-center gap-1 text-[11px] text-charcoal-faint">
                  <AlertCircle size={12} />
                  Every change is audit-logged
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
