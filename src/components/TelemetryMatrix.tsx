import { useState } from "react";
import type { ClientSpcResult, MetricKey } from "../types";
import { METRIC_KEYS, METRIC_META } from "../utils/spc";

interface TelemetryMatrixProps {
  spc: ClientSpcResult;
  selectedLotId: string;
  onSelectLot: (lotId: string) => void;
}

function cellHeatClass(zVal: number): string {
  const absZ = Math.abs(zVal);
  if (absZ > 2.0) {
    return "bg-rose-500/25 text-rose-200 border border-rose-500/50 font-semibold";
  }
  if (absZ >= 1.0) {
    return "bg-amber-500/15 text-amber-200";
  }
  return "text-slate-200";
}

export function TelemetryMatrix({
  spc,
  selectedLotId,
  onSelectLot,
}: TelemetryMatrixProps) {
  const [viewTab, setViewTab] = useState<"heatmap" | "dualframe">("heatmap");

  const selectedLot =
    spc.enrichedLots.find((l) => l.lot_id === selectedLotId) ??
    spc.primaryExcursion ??
    spc.enrichedLots[0];

  return (
    <section
      id="telemetry"
      className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
    >
      {/* Left 8 Cols: Heatmap Matrix or Leave-One-Out SPC Breakdown */}
      <div className="lg:col-span-8 bg-[#0B0F17] border border-slate-800 rounded-xl p-5 flex flex-col justify-between print-surface">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Stage 1 Bioreactor Telemetry &amp; Leave-One-Out SPC
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                All-lot population z-scores (σ_N) paired with outlier-excluded 9-lot baseline limits (|z| &gt; 2.0 flagged).
              </p>
            </div>

            <div className="no-print flex items-center p-1 bg-[#07090E] border border-slate-800 rounded-lg text-xs shrink-0">
              <button
                type="button"
                onClick={() => setViewTab("heatmap")}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  viewTab === "heatmap"
                    ? "bg-cyan-500 text-slate-950 font-semibold"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                Lot Z-Score Matrix
              </button>
              <button
                type="button"
                onClick={() => setViewTab("dualframe")}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  viewTab === "dualframe"
                    ? "bg-cyan-500 text-slate-950 font-semibold"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                Leave-One-Out SPC Table
              </button>
            </div>
          </div>

          {viewTab === "heatmap" ? (
            <div className="overflow-x-auto border border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="bg-[#07090E] text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3 font-medium">Lot ID</th>
                    {METRIC_KEYS.map((k) => (
                      <th key={k} className="py-2.5 px-3 font-medium">
                        {METRIC_META[k].shortLabel} ({METRIC_META[k].unit})
                      </th>
                    ))}
                    <th className="py-2.5 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {spc.enrichedLots.map((lot) => {
                    const isSelected = lot.lot_id === selectedLot?.lot_id;
                    return (
                      <tr
                        key={lot.lot_id}
                        onClick={() => onSelectLot(lot.lot_id)}
                        className={`cursor-pointer transition-colors ${
                          lot.isOOT
                            ? "bg-rose-950/35"
                            : isSelected
                              ? "bg-slate-800/60"
                              : "hover:bg-slate-900/70"
                        }`}
                      >
                        <td
                          className={`py-2 px-3 font-semibold whitespace-nowrap ${
                            lot.isOOT ? "text-rose-300" : "text-slate-100"
                          }`}
                        >
                          {lot.lot_id}
                        </td>
                        {METRIC_KEYS.map((k: MetricKey) => {
                          const zVal = lot.z[k];
                          const meta = METRIC_META[k];
                          return (
                            <td
                              key={k}
                              className={`py-2 px-3 ${cellHeatClass(zVal)}`}
                            >
                              <div>{Number(lot[k]).toFixed(meta.decimals)}</div>
                              <div className="text-[11px] opacity-80">
                                {zVal > 0 ? `+${zVal}` : zVal}σ
                              </div>
                            </td>
                          );
                        })}
                        <td className="py-2 px-3 whitespace-nowrap">
                          {lot.isOOT ? (
                            <span className="text-rose-400 font-semibold">
                              ▲ OOT (|z|&gt;2)
                            </span>
                          ) : (
                            <span className="text-emerald-400">● IN-SPEC</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="bg-[#07090E] text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3 font-medium">Parameter (Day 7)</th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Pop Mean (μ_pop)
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Pop SD (σ_pop)
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      {spc.primaryExcursion
                        ? `${spc.primaryExcursion.lot_id} z`
                        : "Max |z|"}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Base Mean (μ_base)
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Base SD (σ_base)
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Baseline ±2 SD (LCL, UCL)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {METRIC_KEYS.map((k) => {
                    const s = spc.spcMetrics[k];
                    const meta = METRIC_META[k];
                    const excursionZ = spc.primaryExcursion
                      ? spc.primaryExcursion.z[k]
                      : Math.max(...spc.enrichedLots.map((l) => Math.abs(l.z[k])));

                    return (
                      <tr key={k} className="hover:bg-slate-900/60">
                        <td className="py-2.5 px-3 text-slate-100 font-medium">
                          {meta.label} ({meta.unit})
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-300">
                          {s.pop_mean.toFixed(3)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-400">
                          {s.pop_std.toFixed(3)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-rose-400 font-semibold">
                          {excursionZ > 0 ? `+${excursionZ.toFixed(2)}` : excursionZ.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-emerald-300">
                          {s.baseline_mean.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-400">
                          {s.baseline_std.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-cyan-300">
                          ({s.control_limits_2sd[0].toFixed(2)},{" "}
                          {s.control_limits_2sd[1].toFixed(2)})
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            Population Lots: {spc.enrichedLots.length} · In-Spec Baseline:{" "}
            {spc.baselineInSpecCount}
          </span>
          <span className="font-mono text-slate-500">
            Click any lot row to inspect full parameter z-scores
          </span>
        </div>
      </div>

      {/* Right 4 Cols: Selected Lot Diagnostic Inspector */}
      <div className="lg:col-span-4 bg-[#0B0F17] border border-slate-800 rounded-xl p-5 flex flex-col justify-between print-surface">
        <div>
          <div className="flex items-baseline justify-between border-b border-slate-800/80 pb-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Lot Diagnostic · {selectedLot?.lot_id}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Measured values vs. population and in-spec baseline.
              </p>
            </div>
            <span
              className={`text-xs font-mono font-semibold ${
                selectedLot?.isOOT ? "text-rose-400" : "text-emerald-400"
              }`}
            >
              {selectedLot?.isOOT ? "▲ OOT EXCURSION" : "● IN-SPEC"}
            </span>
          </div>

          {selectedLot && (
            <div className="space-y-2.5">
              {METRIC_KEYS.map((k) => {
                const meta = METRIC_META[k];
                const stat = spc.spcMetrics[k];
                const val = Number(selectedLot[k]);
                const z = selectedLot.z[k];
                const isFlagged = Math.abs(z) > 2.0;

                return (
                  <div
                    key={k}
                    className={`p-3 rounded-lg border ${
                      isFlagged
                        ? "bg-rose-950/25 border-rose-500/50"
                        : "bg-[#0F141F] border-slate-800"
                    } flex items-center justify-between gap-3`}
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-200">
                        {meta.label}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                        Base μ {stat.baseline_mean.toFixed(2)} · Limits [
                        {stat.control_limits_2sd[0]}, {stat.control_limits_2sd[1]}]
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div
                        className={`text-sm font-semibold ${
                          isFlagged ? "text-rose-300" : "text-slate-100"
                        }`}
                      >
                        {val.toFixed(meta.decimals)}{" "}
                        <span className="text-[11px] text-slate-400 font-normal">
                          {meta.unit}
                        </span>
                      </div>
                      <div
                        className={`text-xs ${
                          isFlagged ? "text-rose-400 font-semibold" : "text-emerald-400"
                        }`}
                      >
                        z = {z > 0 ? `+${z}` : z}σ
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-400 leading-relaxed">
          Excluding confirmed OOT excursions from SPC limits prevents outlier masking (e.g., preserving Lactate UCL at{" "}
          <span className="font-mono text-slate-200">
            {spc.spcMetrics.lactate_g_L.control_limits_2sd[1]} g/L
          </span>
          ).
        </div>
      </div>
    </section>
  );
}
