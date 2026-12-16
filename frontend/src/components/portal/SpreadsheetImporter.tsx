"use client";

import { useEffect, useState } from "react";
import {
  FileSpreadsheet,
  Upload,
  Check,
  X,
  Save,
  RefreshCw,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtNgn } from "@/lib/format";

interface EstateOpt {
  id: string;
  name: string;
}

interface FieldDef {
  key: string;
  label: string;
}

interface SheetInfo {
  name: string;
  row_count: number;
  headers: string[];
}

interface PreviewRow {
  sheet: string;
  row_num: number;
  full_name: string;
  allocation_ref?: string | null;
  plot_number?: string | null;
  estate_col_name?: string | null;
  email?: string | null;
  phone?: string | null;
  size_sqm: number;
  price: number;
  paid_bf: number;
  paid_mtd: number;
  paid_td: number;
  balance_left: number;
  levy_dd_inf: number;
  late_penalty: number;
  realtor_name?: string | null;
  realtor_pct?: number | null;
  upline1_name?: string | null;
  upline1_pct?: number | null;
  upline2_name?: string | null;
  upline2_pct?: number | null;
  matched_by: string;
  email_synthesized: boolean;
}

interface SavedPreset {
  name: string;
  workbook_mode: string;
  import_mode: string;
  payment_frequency: string;
  column_map: Record<string, string>;
}

export default function SpreadsheetImporter({
  estates,
  defaultEstateId,
  onImported,
}: {
  estates: EstateOpt[];
  defaultEstateId?: string | null;
  onImported?: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [fields, setFields] = useState<FieldDef[]>([]);
  const [presets, setPresets] = useState<SavedPreset[]>([]);
  const [selectedPreset, setSelectedPreset] = useState("");
  const [presetNameInput, setPresetNameInput] = useState("");

  const [workbookMode, setWorkbookMode] = useState<
    "one_estate_month_tabs" | "month_workbook_estate_tabs" | "mixed_single_sheet"
  >("one_estate_month_tabs");
  const [importMode, setImportMode] = useState<"migration" | "monthly_sync">("migration");
  const [paymentFreq, setPaymentFreq] = useState("monthly");
  const [estateId, setEstateId] = useState(defaultEstateId || "");
  const [customEstateName, setCustomEstateName] = useState("");
  const [autoCreateReferrers, setAutoCreateReferrers] = useState(true);

  const [sheets, setSheets] = useState<SheetInfo[]>([]);
  const [selectedSheets, setSelectedSheets] = useState<string[]>([]);
  const [sheetEstateMap, setSheetEstateMap] = useState<Record<string, string>>({});
  const [headers, setHeaders] = useState<string[]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [totalRows, setTotalRows] = useState(0);

  const [inspecting, setInspecting] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [resultSummary, setResultSummary] = useState<Record<string, unknown> | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (defaultEstateId && !estateId) setEstateId(defaultEstateId);
  }, [defaultEstateId, estateId]);

  useEffect(() => {
    apiFetch("/imports/presets")
      .then((res) => {
        if (Array.isArray(res?.fields)) setFields(res.fields);
        if (Array.isArray(res?.presets)) setPresets(res.presets);
      })
      .catch(() => {});
  }, []);

  const notify = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 6000);
  };

  const runInspect = async (
    targetFile: File,
    sheetsOverride?: string[],
    mapOverride?: Record<string, string>
  ) => {
    setInspecting(true);
    setResultSummary(null);
    try {
      const fd = new FormData();
      fd.append("file", targetFile);
      fd.append("selected_sheets_json", JSON.stringify(sheetsOverride ?? selectedSheets));
      fd.append("column_map_json", JSON.stringify(mapOverride ?? columnMap));
      const res = await apiFetch("/imports/inspect", { method: "POST", body: fd });
      setSheets(res.sheets || []);
      setSelectedSheets(res.selected_sheets || []);
      setHeaders(res.headers || []);
      setColumnMap(res.column_map || {});
      setPreview(res.preview || []);
      setTotalRows(res.total_detected_rows || 0);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Could not inspect spreadsheet");
    } finally {
      setInspecting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setFile(f);
    setSelectedSheets([]);
    setColumnMap({});
    await runInspect(f, [], {});
  };

  const handleApplyPreset = async (name: string) => {
    setSelectedPreset(name);
    const p = presets.find((x) => x.name === name);
    if (!p) return;
    setWorkbookMode(p.workbook_mode as typeof workbookMode);
    setImportMode(p.import_mode as typeof importMode);
    setPaymentFreq(p.payment_frequency || "monthly");
    setColumnMap(p.column_map || {});
    if (file) {
      await runInspect(file, selectedSheets, p.column_map || {});
    }
  };

  const handleSavePreset = async () => {
    if (!presetNameInput.trim()) {
      notify("err", "Enter a preset name first");
      return;
    }
    try {
      const res = await apiFetch("/imports/presets", {
        method: "POST",
        body: JSON.stringify({
          name: presetNameInput.trim(),
          workbook_mode: workbookMode,
          import_mode: importMode,
          payment_frequency: paymentFreq,
          column_map: columnMap,
        }),
      });
      setPresets(res.presets || []);
      setSelectedPreset(presetNameInput.trim());
      setPresetNameInput("");
      notify("ok", "Mapping preset saved for future sheets");
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to save preset");
    }
  };

  const handleCommit = async () => {
    if (!file) return;
    setCommitting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("workbook_mode", workbookMode);
      fd.append("import_mode", importMode);
      fd.append("payment_frequency", paymentFreq);
      if (estateId) fd.append("default_estate_id", estateId);
      if (customEstateName.trim()) fd.append("default_estate_name", customEstateName.trim());
      fd.append("selected_sheets_json", JSON.stringify(selectedSheets));
      fd.append("sheet_estate_map_json", JSON.stringify(sheetEstateMap));
      fd.append("column_map_json", JSON.stringify(columnMap));
      fd.append("auto_create_referrers", String(autoCreateReferrers));

      const res = await apiFetch("/imports/commit", { method: "POST", body: fd });
      setResultSummary(res);
      notify(
        "ok",
        `Import complete: ${res.created_clients} new & ${res.matched_clients} matched clients, ${res.payments_recorded} payments, ${res.commissions_logged} commissions.`
      );
      if (onImported) onImported();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Import commit failed");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-charcoal flex items-center gap-2">
            <FileSpreadsheet size={16} className="text-purple-brand" />
            Spreadsheet Migration & Monthly Sheet Importer (.xlsx / .csv)
          </h4>
          <p className="text-xs text-charcoal-muted mt-0.5">
            Import legacy Excel/CSV sheets into REMS with flexible column mapping, optional Reg. No, multi-tier Realtor/Upline commissions, and full schedule migration.
          </p>
        </div>
        {presets.length > 0 && (
          <select
            value={selectedPreset}
            onChange={(e) => handleApplyPreset(e.target.value)}
            className="px-3 py-1.5 text-xs border border-border-light rounded-lg bg-canvas text-charcoal"
          >
            <option value="">Load Saved Preset...</option>
            {presets.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name} ({p.import_mode})
              </option>
            ))}
          </select>
        )}
      </div>

      {msg && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 border ${
            msg.type === "ok"
              ? "bg-green-stat/10 border-green-stat/20 text-green-stat"
              : "bg-red-stat/10 border-red-stat/20 text-red-stat"
          }`}
        >
          {msg.type === "ok" ? <Check size={14} /> : <X size={14} />}
          {msg.text}
        </div>
      )}

      {/* Step 1: Upload & Modes */}
      <div className="grid md:grid-cols-2 gap-4 bg-canvas-subtle p-4 rounded-xl border border-border-light">
        <div className="space-y-3">
          <label className="block text-xs font-medium text-charcoal">
            1. Upload Workbook (.xlsx, .xlsm, or .csv)
          </label>
          <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-border-light rounded-xl cursor-pointer hover:border-purple-brand bg-canvas text-xs font-medium text-charcoal">
            <Upload size={14} className="text-purple-brand" />
            {file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : "Choose Spreadsheet File"}
            <input
              type="file"
              accept=".xlsx,.xlsm,.csv"
              className="hidden"
              onChange={handleFileChange}
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-charcoal-muted mb-1">
                Workbook Structure
              </label>
              <select
                value={workbookMode}
                onChange={(e) => setWorkbookMode(e.target.value as typeof workbookMode)}
                className="w-full px-2.5 py-2 text-xs border border-border-light rounded-lg bg-canvas"
              >
                <option value="one_estate_month_tabs">1 Estate workbook (Month tabs)</option>
                <option value="month_workbook_estate_tabs">1 Month workbook (Estate tabs)</option>
                <option value="mixed_single_sheet">Single sheet (Estate column)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-charcoal-muted mb-1">
                Import Mode
              </label>
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as typeof importMode)}
                className="w-full px-2.5 py-2 text-xs border border-border-light rounded-lg bg-canvas"
              >
                <option value="migration">Full Cutover Migration (TD/BF + Schedule)</option>
                <option value="monthly_sync">Monthly Sync (PAID MTD only)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {workbookMode === "one_estate_month_tabs" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-charcoal-muted mb-1">
                  Target Estate
                </label>
                <select
                  value={estateId}
                  onChange={(e) => setEstateId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-border-light rounded-lg bg-canvas"
                >
                  <option value="">-- Create / Type New Below --</option>
                  {estates.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-charcoal-muted mb-1">
                  Or New Estate Name
                </label>
                <input
                  placeholder="Auto-create if not listed"
                  value={customEstateName}
                  onChange={(e) => setCustomEstateName(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-border-light rounded-lg"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-charcoal-muted mb-1">
                Installment Plan Frequency
              </label>
              <select
                value={paymentFreq}
                onChange={(e) => setPaymentFreq(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-border-light rounded-lg bg-canvas"
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="biweekly">Bi-Weekly</option>
                <option value="bimonthly">Bi-Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
                <option value="outright">Outright (No Installments)</option>
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-xs text-charcoal cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCreateReferrers}
                  onChange={(e) => setAutoCreateReferrers(e.target.checked)}
                />
                Auto-create unknown Realtors
              </label>
            </div>
          </div>

          {sheets.length > 0 && (
            <div>
              <label className="block text-[11px] font-medium text-charcoal-muted mb-1">
                Worksheet Tabs ({selectedSheets.length} selected)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {sheets.map((s) => {
                  const active = selectedSheets.includes(s.name);
                  return (
                    <button
                      key={s.name}
                      type="button"
                      onClick={async () => {
                        const next = active
                          ? selectedSheets.filter((x) => x !== s.name)
                          : [...selectedSheets, s.name];
                        setSelectedSheets(next);
                        if (file && next.length > 0) await runInspect(file, next, columnMap);
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                        active
                          ? "bg-purple-brand text-white border-purple-brand"
                          : "bg-canvas text-charcoal-muted border-border-light"
                      }`}
                    >
                      {s.name} ({s.row_count})
                    </button>
                  );
                })}
              </div>
              {workbookMode === "month_workbook_estate_tabs" && selectedSheets.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {selectedSheets.map((sn) => (
                    <div key={sn} className="flex items-center gap-2 text-xs">
                      <span className="w-28 truncate font-medium text-charcoal">{sn}:</span>
                      <select
                        value={sheetEstateMap[sn] || ""}
                        onChange={(e) =>
                          setSheetEstateMap((prev) => ({ ...prev, [sn]: e.target.value }))
                        }
                        className="flex-1 px-2 py-1 text-xs border border-border-light rounded bg-canvas"
                      >
                        <option value="">Auto-create Estate &quot;{sn}&quot;</option>
                        {estates.map((est) => (
                          <option key={est.id} value={est.id}>
                            {est.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Step 2: Column Mapper */}
      {headers.length > 0 && (
        <div className="bg-canvas-subtle p-4 rounded-xl border border-border-light space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-xs font-semibold text-charcoal">
              2. Map Spreadsheet Columns (Auto-detected; adjust as needed)
            </h5>
            <div className="flex items-center gap-2">
              <input
                placeholder="Preset name..."
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                className="px-2.5 py-1 text-xs border border-border-light rounded-lg w-36"
              />
              <button
                type="button"
                onClick={handleSavePreset}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-border-light rounded-lg hover:border-purple-brand"
              >
                <Save size={11} /> Save Preset
              </button>
              <button
                type="button"
                disabled={inspecting || !file}
                onClick={() => file && runInspect(file, selectedSheets, columnMap)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-purple-soft text-purple-brand rounded-lg font-medium"
              >
                <RefreshCw size={11} className={inspecting ? "animate-spin" : ""} /> Refresh Preview
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {fields.map((f) => (
              <div key={f.key}>
                <label className="block text-[10px] font-medium text-charcoal-muted mb-0.5 truncate">
                  {f.label}
                </label>
                <select
                  value={columnMap[f.key] || ""}
                  onChange={(e) =>
                    setColumnMap((prev) => ({ ...prev, [f.key]: e.target.value }))
                  }
                  className="w-full px-2 py-1.5 text-xs border border-border-light rounded bg-canvas"
                >
                  <option value="">-- Skip / Not in sheet --</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step 3: Live Preview & Commit */}
      {preview.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-charcoal-muted">
              Showing first <strong>{preview.length}</strong> of <strong>{totalRows}</strong> detected rows
              {preview.some((r) => r.email_synthesized) && (
                <span className="ml-2 inline-flex items-center gap-1 text-amber-stat">
                  <AlertCircle size={11} /> Rows without email get a temporary placeholder until updated.
                </span>
              )}
            </p>
            <button
              type="button"
              disabled={committing || !file}
              onClick={handleCommit}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-purple-brand text-white rounded-lg hover:bg-purple-deep disabled:opacity-50"
            >
              {committing ? "Importing..." : `Import All ${totalRows} Rows`} <ArrowRight size={13} />
            </button>
          </div>

          <div className="border border-border-light rounded-xl overflow-x-auto max-h-80">
            <table className="w-full text-xs">
              <thead className="bg-canvas-subtle border-b border-border-light text-[11px] uppercase text-charcoal-faint">
                <tr>
                  <th className="text-left px-3 py-2">Buyer</th>
                  <th className="text-left px-3 py-2">Reg / Plot</th>
                  <th className="text-left px-3 py-2">Match</th>
                  <th className="text-right px-3 py-2">Price</th>
                  <th className="text-right px-3 py-2">Paid (TD / MTD)</th>
                  <th className="text-right px-3 py-2">Balance</th>
                  <th className="text-left px-3 py-2">Realtor / Uplines</th>
                  <th className="text-right px-3 py-2">Levies / Penalty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-faint">
                {preview.map((r, i) => (
                  <tr key={i} className="hover:bg-canvas-subtle">
                    <td className="px-3 py-2">
                      <div className="font-medium text-charcoal">{r.full_name}</div>
                      <div className="text-[10px] text-charcoal-faint">
                        {r.email || "placeholder email"} {r.phone ? `· ${r.phone}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {r.allocation_ref || r.plot_number || "Auto"}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          r.matched_by === "new"
                            ? "bg-blue-stat/10 text-blue-stat"
                            : "bg-green-stat/10 text-green-stat"
                        }`}
                      >
                        {r.matched_by}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{fmtNgn(r.price)}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      {fmtNgn(importMode === "migration" ? r.paid_td : r.paid_mtd)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{fmtNgn(r.balance_left)}</td>
                    <td className="px-3 py-2 text-[11px] text-charcoal-muted">
                      {[
                        r.realtor_name ? `${r.realtor_name}${r.realtor_pct ? ` (${r.realtor_pct}%)` : ""}` : null,
                        r.upline1_name ? `U1: ${r.upline1_name}${r.upline1_pct ? ` (${r.upline1_pct}%)` : ""}` : null,
                        r.upline2_name ? `U2: ${r.upline2_name}${r.upline2_pct ? ` (${r.upline2_pct}%)` : ""}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td className="px-3 py-2 text-right text-[11px]">
                      {r.levy_dd_inf > 0 ? `D&D ${fmtNgn(r.levy_dd_inf)}` : ""}
                      {r.late_penalty > 0 ? ` Pen ${fmtNgn(r.late_penalty)}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {resultSummary && (
        <div className="p-4 rounded-xl bg-green-stat/10 border border-green-stat/25 text-xs text-charcoal grid sm:grid-cols-4 gap-3">
          <div>
            <span className="text-charcoal-muted block">Clients Created / Matched</span>
            <strong>
              {String(resultSummary.created_clients)} new · {String(resultSummary.matched_clients)} updated
            </strong>
          </div>
          <div>
            <span className="text-charcoal-muted block">Plots & Payments</span>
            <strong>
              {String(resultSummary.created_plots)} plots · {String(resultSummary.payments_recorded)} payments
            </strong>
          </div>
          <div>
            <span className="text-charcoal-muted block">Commissions Logged</span>
            <strong>{String(resultSummary.commissions_logged)} multi-tier entries</strong>
          </div>
          <div>
            <span className="text-charcoal-muted block">Installments & Levies</span>
            <strong>
              {String(resultSummary.installments_created)} schedules · {String(resultSummary.levies_logged)} levies
            </strong>
          </div>
        </div>
      )}
    </div>
  );
}
