import { useState } from "react";
import type { ClientSpcResult, EnrichedLot, MetricKey } from "../types";
import { METRIC_META } from "../utils/spc";

interface BioprocessChartsProps {
  spc: ClientSpcResult;
  selectedLotId: string;
  onSelectLot: (lotId: string) => void;
}

type ControlMode = "zscore" | "raw";

const RAW_METRIC_OPTIONS: MetricKey[] = [
  "lactate_g_L",
  "osmolality_mOsm",
  "fold_expansion",
  "day7_vcd_e6_ml",
  "viability_pct",
];

export function BioprocessCharts({
  spc,
  selectedLotId,
  onSelectLot,
}: BioprocessChartsProps) {
  const [controlMode, setControlMode] = useState<ControlMode>("zscore");
  const [rawMetric, setRawMetric] = useState<MetricKey>("lactate_g_L");
  const [hoveredLot, setHoveredLot] = useState<EnrichedLot | null>(null);

  const lots = spc.enrichedLots;
  const activeLot =
    hoveredLot ??
    lots.find((l) => l.lot_id === selectedLotId) ??
    spc.primaryExcursion ??
    lots[0];

  // Geometry for Chart 1: Multi-Series / Raw ±2 SD Control Chart
  const w1 = 680;
  const h1 = 280;
  const padL = 52;
  const padR = 22;
  const padT = 24;
  const padB = 36;
  const plotW1 = w1 - padL - padR;
  const plotH1 = h1 - padT - padB;

  const toX1 = (idx: number) =>
    padL + (idx / Math.max(lots.length - 1, 1)) * plotW1;

  // Z-Score scale [-3.6, +3.6]
  const zMin = -3.6;
  const zMax = 3.6;
  const toYZ = (zVal: number) =>
    padT + ((zMax - zVal) / (zMax - zMin)) * plotH1;

  // Raw scale for selected metric using baseline ±2 SD limits
  const metricSummary = spc.spcMetrics[rawMetric];
  const [lcl, ucl] = metricSummary.control_limits_2sd;
  const rawVals = lots.map((l) => Number(l[rawMetric]));
  const rawMinBound = Math.min(...rawVals, lcl);
  const rawMaxBound = Math.max(...rawVals, ucl);
  const rawSpan = rawMaxBound - rawMinBound || 1;
  const yMinRaw = rawMinBound - rawSpan * 0.14;
  const yMaxRaw = rawMaxBound + rawSpan * 0.14;
  const toYRaw = (val: number) =>
    padT + ((yMaxRaw - val) / (yMaxRaw - yMinRaw)) * plotH1;

  // Geometry for Chart 2: Metabolic-Osmotic Phase-Plane (Lactate vs Osmolality)
  const w2 = 520;
  const h2 = 280;
  const p2L = 54;
  const p2R = 20;
  const p2T = 22;
  const p2B = 40;
  const plotW2 = w2 - p2L - p2R;
  const plotH2 = h2 - p2T - p2B;

  const xLacMin = 0.5;
  const xLacMax = Math.max(3.8, ...lots.map((l) => l.lactate_g_L + 0.35));
  const yOsmMin = Math.min(280, ...lots.map((l) => l.osmolality_mOsm - 12));
  const yOsmMax = Math.max(385, ...lots.map((l) => l.osmolality_mOsm + 15));

  const toXPhase = (lac: number) =>
    p2L + ((lac - xLacMin) / (xLacMax - xLacMin)) * plotW2;
  const toYPhase = (osm: number) =>
    p2T + ((yOsmMax - osm) / (yOsmMax - yOsmMin)) * plotH2;

  const xAlertPx = toXPhase(1.8);
  const yOsmLimitPx = toYPhase(330);

  return (
    <section
      id="charts"
      className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
    >
      {/* Left 7 Cols: Multi-Series / Leave-One-Out Control Chart */}
      <div className="lg:col-span-7 bg-[#0B0F17] border border-slate-800 rounded-xl p-5 flex flex-col justify-between print-surface">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Bioprocess Statistical Control Chart
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {controlMode === "zscore"
                  ? "All-lot population z-scores (σ_N) across Lactate, Osmolality, and Fold Expansion with ±2.0 SD control corridor."
                  : `Raw ${METRIC_META[rawMetric].label} (${METRIC_META[rawMetric].unit}) plotted against 9-lot in-spec baseline limits (μ_base ± 2σ_base).`}
              </p>
            </div>

            <div className="no-print flex items-center gap-2 shrink-0">
              <div className="flex items-center p-1 bg-[#07090E] border border-slate-800 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setControlMode("zscore")}
                  className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    controlMode === "zscore"
                      ? "bg-cyan-500 text-slate-950 font-semibold"
                      : "text-slate-400 hover:text-slate-100"
                  }`}
                >
                  Z-Score (±2 SD)
                </button>
                <button
                  type="button"
                  onClick={() => setControlMode("raw")}
                  className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    controlMode === "raw"
                      ? "bg-cyan-500 text-slate-950 font-semibold"
                      : "text-slate-400 hover:text-slate-100"
                  }`}
                >
                  Raw Units
                </button>
              </div>
              {controlMode === "raw" && (
                <select
                  aria-label="Select raw metric"
                  value={rawMetric}
                  onChange={(e) => setRawMetric(e.target.value as MetricKey)}
                  className="bg-[#07090E] border border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-500 cursor-pointer"
                >
                  {RAW_METRIC_OPTIONS.map((k) => (
                    <option key={k} value={k}>
                      {METRIC_META[k].label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Interactive SVG Chart */}
          <div className="bg-[#07090E] border border-slate-800/90 rounded-lg p-3">
            <svg
              viewBox={`0 0 ${w1} ${h1}`}
              className="w-full h-64 cursor-crosshair select-none"
              role="img"
              aria-label="CAR-T Bioprocess Statistical Control Chart"
            >
              {controlMode === "zscore" ? (
                <>
                  {/* Shaded In-Control Corridor [-2, +2] */}
                  <rect
                    x={padL}
                    y={toYZ(2.0)}
                    width={plotW1}
                    height={toYZ(-2.0) - toYZ(2.0)}
                    fill="rgba(16, 185, 129, 0.08)"
                  />

                  {/* Y-axis ticks */}
                  {[-3, -2, 0, 2, 3].map((tick) => (
                    <g key={tick}>
                      <line
                        x1={padL}
                        y1={toYZ(tick)}
                        x2={w1 - padR}
                        y2={toYZ(tick)}
                        stroke={
                          Math.abs(tick) === 2
                            ? "#f43f5e"
                            : tick === 0
                              ? "#334155"
                              : "#1e293b"
                        }
                        strokeDasharray={Math.abs(tick) === 2 ? "5 4" : undefined}
                        strokeWidth={Math.abs(tick) === 2 ? 1.4 : 1}
                      />
                      <text
                        x={padL - 8}
                        y={toYZ(tick) + 4}
                        textAnchor="end"
                        fill={Math.abs(tick) === 2 ? "#fda4af" : "#64748b"}
                        fontSize="10"
                        fontFamily="JetBrains Mono"
                      >
                        {tick > 0 ? `+${tick}σ` : `${tick}σ`}
                      </text>
                    </g>
                  ))}

                  {/* Lactate Z */}
                  <polyline
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="2.2"
                    points={lots
                      .map((l, i) => `${toX1(i)},${toYZ(l.z.lactate_g_L)}`)
                      .join(" ")}
                  />
                  {/* Osmolality Z */}
                  <polyline
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2.2"
                    points={lots
                      .map((l, i) => `${toX1(i)},${toYZ(l.z.osmolality_mOsm)}`)
                      .join(" ")}
                  />
                  {/* Fold Expansion Z */}
                  <polyline
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2.2"
                    points={lots
                      .map((l, i) => `${toX1(i)},${toYZ(l.z.fold_expansion)}`)
                      .join(" ")}
                  />

                  {/* Interactive Points & Columns */}
                  {lots.map((l, i) => {
                    const cx = toX1(i);
                    const isActive = activeLot?.lot_id === l.lot_id;
                    return (
                      <g
                        key={l.lot_id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredLot(l)}
                        onMouseLeave={() => setHoveredLot(null)}
                        onClick={() => onSelectLot(l.lot_id)}
                      >
                        <line
                          x1={cx}
                          y1={padT}
                          x2={cx}
                          y2={h1 - padB}
                          stroke={isActive ? "#475569" : "transparent"}
                          strokeWidth="1"
                          strokeDasharray="3 3"
                        />
                        <circle
                          cx={cx}
                          cy={toYZ(l.z.lactate_g_L)}
                          r={l.isOOT || isActive ? 5 : 3.5}
                          fill={l.isOOT ? "#f43f5e" : "#f59e0b"}
                        />
                        <circle
                          cx={cx}
                          cy={toYZ(l.z.osmolality_mOsm)}
                          r={l.isOOT || isActive ? 5 : 3.5}
                          fill={l.isOOT ? "#f43f5e" : "#38bdf8"}
                        />
                        <circle
                          cx={cx}
                          cy={toYZ(l.z.fold_expansion)}
                          r={l.isOOT || isActive ? 5 : 3.5}
                          fill={l.isOOT ? "#f43f5e" : "#10b981"}
                        />
                        <text
                          x={cx}
                          y={h1 - 12}
                          textAnchor="middle"
                          fill={l.isOOT ? "#fda4af" : isActive ? "#f8fafc" : "#64748b"}
                          fontSize="10"
                          fontWeight={l.isOOT || isActive ? "700" : "400"}
                          fontFamily="JetBrains Mono"
                        >
                          {l.lot_id.replace("LOT-", "")}
                        </text>
                      </g>
                    );
                  })}
                </>
              ) : (
                <>
                  {/* Shaded Baseline Control Band [LCL, UCL] */}
                  <rect
                    x={padL}
                    y={toYRaw(ucl)}
                    width={plotW1}
                    height={Math.max(0, toYRaw(lcl) - toYRaw(ucl))}
                    fill="rgba(16, 185, 129, 0.09)"
                  />
                  {/* UCL */}
                  <line
                    x1={padL}
                    y1={toYRaw(ucl)}
                    x2={w1 - padR}
                    y2={toYRaw(ucl)}
                    stroke="#f43f5e"
                    strokeDasharray="5 4"
                    strokeWidth="1.5"
                  />
                  <text
                    x={padL - 8}
                    y={toYRaw(ucl) + 4}
                    textAnchor="end"
                    fill="#fda4af"
                    fontSize="10"
                    fontFamily="JetBrains Mono"
                  >
                    {ucl.toFixed(METRIC_META[rawMetric].decimals)}
                  </text>
                  {/* Baseline Mean */}
                  <line
                    x1={padL}
                    y1={toYRaw(metricSummary.baseline_mean)}
                    x2={w1 - padR}
                    y2={toYRaw(metricSummary.baseline_mean)}
                    stroke="#10b981"
                    strokeWidth="1.4"
                  />
                  <text
                    x={padL - 8}
                    y={toYRaw(metricSummary.baseline_mean) + 4}
                    textAnchor="end"
                    fill="#6ee7b7"
                    fontSize="10"
                    fontFamily="JetBrains Mono"
                  >
                    {metricSummary.baseline_mean.toFixed(
                      METRIC_META[rawMetric].decimals
                    )}
                  </text>
                  {/* LCL */}
                  <line
                    x1={padL}
                    y1={toYRaw(lcl)}
                    x2={w1 - padR}
                    y2={toYRaw(lcl)}
                    stroke="#f43f5e"
                    strokeDasharray="5 4"
                    strokeWidth="1.5"
                  />
                  <text
                    x={padL - 8}
                    y={toYRaw(lcl) + 4}
                    textAnchor="end"
                    fill="#fda4af"
                    fontSize="10"
                    fontFamily="JetBrains Mono"
                  >
                    {lcl.toFixed(METRIC_META[rawMetric].decimals)}
                  </text>

                  {/* Polyline */}
                  <polyline
                    fill="none"
                    stroke="#06b6d4"
                    strokeWidth="2.4"
                    points={lots
                      .map((l, i) => `${toX1(i)},${toYRaw(Number(l[rawMetric]))}`)
                      .join(" ")}
                  />

                  {lots.map((l, i) => {
                    const cx = toX1(i);
                    const val = Number(l[rawMetric]);
                    const cy = toYRaw(val);
                    const isActive = activeLot?.lot_id === l.lot_id;
                    const outOfBand = val > ucl || val < lcl;
                    return (
                      <g
                        key={l.lot_id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredLot(l)}
                        onMouseLeave={() => setHoveredLot(null)}
                        onClick={() => onSelectLot(l.lot_id)}
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={outOfBand || isActive ? 5.5 : 3.8}
                          fill={outOfBand ? "#f43f5e" : "#06b6d4"}
                          stroke={isActive ? "#ffffff" : "none"}
                          strokeWidth="1.5"
                        />
                        <text
                          x={cx}
                          y={h1 - 12}
                          textAnchor="middle"
                          fill={outOfBand ? "#fda4af" : isActive ? "#f8fafc" : "#64748b"}
                          fontSize="10"
                          fontWeight={outOfBand || isActive ? "700" : "400"}
                          fontFamily="JetBrains Mono"
                        >
                          {l.lot_id.replace("LOT-", "")}
                        </text>
                      </g>
                    );
                  })}
                </>
              )}
            </svg>
          </div>
        </div>

        {/* Legend & Live Coordinate Readout */}
        <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
          {controlMode === "zscore" ? (
            <div className="flex flex-wrap items-center gap-4 text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-amber-400 inline-block" /> Lactate
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-sky-400 inline-block" /> Osmolality
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-emerald-400 inline-block" /> Fold Exp.
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 border-t border-dashed border-rose-400 inline-block" /> ±2 SD
              </span>
            </div>
          ) : (
            <div className="text-slate-400 tabular-nums">
              Baseline Mean: <span className="text-emerald-400">{metricSummary.baseline_mean}</span> · ±2 SD Limits:{" "}
              <span className="text-rose-300">
                [{lcl}, {ucl}] {METRIC_META[rawMetric].unit}
              </span>
            </div>
          )}

          {activeLot && (
            <div className="text-slate-300 tabular-nums">
              {activeLot.lot_id}: Lac {activeLot.lactate_g_L.toFixed(2)} g/L ({activeLot.z.lactate_g_L > 0 ? "+" : ""}
              {activeLot.z.lactate_g_L}σ) · Osm {activeLot.osmolality_mOsm} mOsm · {activeLot.fold_expansion}x
            </div>
          )}
        </div>
      </div>

      {/* Right 5 Cols: Metabolic-Osmotic Phase-Plane Operating Envelope */}
      <div className="lg:col-span-5 bg-[#0B0F17] border border-slate-800 rounded-xl p-5 flex flex-col justify-between print-surface">
        <div>
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-100">
              Metabolic–Osmotic Operating Envelope
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Lactate vs. Osmolality (bubble radius = Fold Expansion). Clinical window ≤330 mOsm/kg &amp; ≤1.8 g/L.
            </p>
          </div>

          <div className="bg-[#07090E] border border-slate-800/90 rounded-lg p-3">
            <svg
              viewBox={`0 0 ${w2} ${h2}`}
              className="w-full h-64 cursor-crosshair select-none"
              role="img"
              aria-label="Metabolic Osmotic Phase Plane Scatter Plot"
            >
              {/* Preferred Operating Window */}
              <rect
                x={p2L}
                y={yOsmLimitPx}
                width={Math.max(0, xAlertPx - p2L)}
                height={Math.max(0, h2 - p2B - yOsmLimitPx)}
                fill="rgba(16, 185, 129, 0.08)"
              />
              {/* Hyperosmotic + Lactic Acidosis Excursion Quadrant */}
              <rect
                x={xAlertPx}
                y={p2T}
                width={Math.max(0, w2 - p2R - xAlertPx)}
                height={Math.max(0, yOsmLimitPx - p2T)}
                fill="rgba(244, 63, 94, 0.09)"
              />

              {/* Threshold Lines */}
              <line
                x1={p2L}
                y1={yOsmLimitPx}
                x2={w2 - p2R}
                y2={yOsmLimitPx}
                stroke="#10b981"
                strokeDasharray="5 4"
                strokeWidth="1.2"
              />
              <line
                x1={xAlertPx}
                y1={p2T}
                x2={xAlertPx}
                y2={h2 - p2B}
                stroke="#f59e0b"
                strokeDasharray="5 4"
                strokeWidth="1.2"
              />

              {/* Axes */}
              <line
                x1={p2L}
                y1={h2 - p2B}
                x2={w2 - p2R}
                y2={h2 - p2B}
                stroke="#334155"
                strokeWidth="1"
              />
              <line
                x1={p2L}
                y1={p2T}
                x2={p2L}
                y2={h2 - p2B}
                stroke="#334155"
                strokeWidth="1"
              />

              {/* Y ticks */}
              {[300, 330, 360].map((osm) => (
                <text
                  key={osm}
                  x={p2L - 8}
                  y={toYPhase(osm) + 4}
                  textAnchor="end"
                  fill={osm === 330 ? "#6ee7b7" : "#64748b"}
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  {osm}
                </text>
              ))}

              {/* X ticks */}
              {[1.0, 1.8, 2.5, 3.4].map((lac) => (
                <text
                  key={lac}
                  x={toXPhase(lac)}
                  y={h2 - p2B + 16}
                  textAnchor="middle"
                  fill={lac === 1.8 ? "#fcd34d" : "#64748b"}
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  {lac.toFixed(1)}
                </text>
              ))}

              <text
                x={(p2L + w2 - p2R) / 2}
                y={h2 - 6}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="10"
                fontFamily="JetBrains Mono"
              >
                Lactate (g/L)
              </text>

              {/* Region Labels */}
              <text
                x={p2L + 8}
                y={h2 - p2B - 8}
                fill="#6ee7b7"
                fontSize="9.5"
                fontFamily="JetBrains Mono"
              >
                PREFERRED WINDOW (≤330 mOsm, ≤1.8 g/L)
              </text>
              <text
                x={Math.min(xAlertPx + 8, w2 - p2R - 175)}
                y={p2T + 14}
                fill="#fda4af"
                fontSize="9.5"
                fontFamily="JetBrains Mono"
              >
                HYPEROSMOTIC + ACIDOSIS
              </text>

              {/* Lot Bubbles */}
              {lots.map((l) => {
                const cx = toXPhase(l.lactate_g_L);
                const cy = toYPhase(l.osmolality_mOsm);
                const radius = Math.max(5, Math.sqrt(Math.max(1, l.fold_expansion)) * 1.35);
                const isSelected = activeLot?.lot_id === l.lot_id;
                return (
                  <g
                    key={l.lot_id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredLot(l)}
                    onMouseLeave={() => setHoveredLot(null)}
                    onClick={() => onSelectLot(l.lot_id)}
                  >
                    <circle
                      cx={cx}
                      cy={cy}
                      r={radius}
                      fill={
                        l.isOOT
                          ? "rgba(244, 63, 94, 0.85)"
                          : "rgba(16, 185, 129, 0.65)"
                      }
                      stroke={isSelected ? "#ffffff" : l.isOOT ? "#fda4af" : "#34d399"}
                      strokeWidth={isSelected ? 2 : 1.2}
                    />
                    {l.isOOT && (
                      <text
                        x={cx - 10}
                        y={cy - radius - 6}
                        textAnchor="end"
                        fill="#fda4af"
                        fontSize="10"
                        fontWeight="700"
                        fontFamily="JetBrains Mono"
                      >
                        {l.lot_id}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-800/80 text-xs text-slate-400 flex items-center justify-between gap-2 font-mono">
          <span>Y: Osmolality (mOsm/kg)</span>
          <span>
            {spc.primaryExcursion
              ? `▲ ${spc.primaryExcursion.lot_id}: ${spc.primaryExcursion.lactate_g_L} g/L · ${spc.primaryExcursion.osmolality_mOsm} mOsm`
              : "● All lots inside operating window"}
          </span>
        </div>
      </div>
    </section>
  );
}
