import type {
  BioreactorLot,
  ClientSpcResult,
  EnrichedLot,
  MetricKey,
  SpcMetricSummary,
} from "../types";

export const DEFAULT_LOTS: BioreactorLot[] = [
  { lot_id: "LOT-001", day7_vcd_e6_ml: 4.8, viability_pct: 94.2, lactate_g_L: 1.1, osmolality_mOsm: 302, fold_expansion: 42.0 },
  { lot_id: "LOT-002", day7_vcd_e6_ml: 5.1, viability_pct: 95.0, lactate_g_L: 1.0, osmolality_mOsm: 298, fold_expansion: 45.5 },
  { lot_id: "LOT-003", day7_vcd_e6_ml: 4.6, viability_pct: 93.1, lactate_g_L: 1.2, osmolality_mOsm: 305, fold_expansion: 40.1 },
  { lot_id: "LOT-004", day7_vcd_e6_ml: 5.0, viability_pct: 94.8, lactate_g_L: 1.1, osmolality_mOsm: 300, fold_expansion: 44.2 },
  { lot_id: "LOT-005", day7_vcd_e6_ml: 4.9, viability_pct: 93.9, lactate_g_L: 1.3, osmolality_mOsm: 308, fold_expansion: 41.8 },
  { lot_id: "LOT-006", day7_vcd_e6_ml: 5.2, viability_pct: 95.4, lactate_g_L: 0.9, osmolality_mOsm: 296, fold_expansion: 47.0 },
  { lot_id: "LOT-007", day7_vcd_e6_ml: 4.7, viability_pct: 92.8, lactate_g_L: 1.2, osmolality_mOsm: 304, fold_expansion: 39.5 },
  { lot_id: "LOT-008", day7_vcd_e6_ml: 5.0, viability_pct: 94.5, lactate_g_L: 1.1, osmolality_mOsm: 301, fold_expansion: 43.9 },
  { lot_id: "LOT-009", day7_vcd_e6_ml: 2.1, viability_pct: 76.4, lactate_g_L: 3.4, osmolality_mOsm: 368, fold_expansion: 14.2 },
  { lot_id: "LOT-010", day7_vcd_e6_ml: 4.9, viability_pct: 94.1, lactate_g_L: 1.1, osmolality_mOsm: 303, fold_expansion: 43.1 },
];

export const DEFAULT_PUBMED_QUERY =
  "(CAR-T OR T cell expansion) AND (lactate OR osmolality) AND (viability OR exhaustion)";

export const METRIC_KEYS: MetricKey[] = [
  "day7_vcd_e6_ml",
  "viability_pct",
  "lactate_g_L",
  "osmolality_mOsm",
  "fold_expansion",
];

export const METRIC_META: Record<
  MetricKey,
  { label: string; shortLabel: string; unit: string; decimals: number }
> = {
  day7_vcd_e6_ml: {
    label: "Day 7 VCD",
    shortLabel: "VCD",
    unit: "10^6/mL",
    decimals: 2,
  },
  viability_pct: {
    label: "Viability",
    shortLabel: "Viability",
    unit: "%",
    decimals: 1,
  },
  lactate_g_L: {
    label: "Lactate",
    shortLabel: "Lactate",
    unit: "g/L",
    decimals: 2,
  },
  osmolality_mOsm: {
    label: "Osmolality",
    shortLabel: "Osmolality",
    unit: "mOsm/kg",
    decimals: 0,
  },
  fold_expansion: {
    label: "Fold Expansion",
    shortLabel: "Fold Exp.",
    unit: "x",
    decimals: 1,
  },
};

export function computeClientLooSpc(
  lots: BioreactorLot[],
  zThreshold = 2.0
): ClientSpcResult {
  // ONE z-score frame: leave-one-out (LOO). Each lot is scored against
  // the mean / population SD (ddof=0) of the OTHER lots — the same method
  // as the Python implementation (python/bio_agent_swarm.py). Flagship
  // fix, Dec 27, 2026: the previous "dual-frame" version reported
  // full-population z-scores alongside baseline-excluded chart limits,
  // so e.g. LOT-009 lactate showed +2.97 (full population) where the
  // LOO frame gives +20.81. Chart limits below remain the in-spec
  // baseline's ±2SD limits (a chart annotation, labeled as such); every
  // reported z-score is LOO.
  const popStats = {} as Record<MetricKey, { mean: number; std: number }>;

  for (const key of METRIC_KEYS) {
    const vals = lots.map((l) => Number(l[key]));
    const mean = vals.reduce((a, b) => a + b, 0) / Math.max(vals.length, 1);
    const variance =
      vals.reduce((a, b) => a + Math.pow(b - mean, 2), 0) /
      Math.max(vals.length, 1);
    popStats[key] = { mean, std: Math.sqrt(variance) || 1e-9 };
  }

  const flaggedLotIds = new Set<string>();
  const enrichedLots: EnrichedLot[] = lots.map((lot, i) => {
    const z = {} as Record<MetricKey, number>;
    let isOOT = false;
    let maxAbsZ = 0;

    for (const key of METRIC_KEYS) {
      const baseline = lots
        .filter((_, j) => j !== i)
        .map((l) => Number(l[key]));
      const bMean =
        baseline.reduce((a, b) => a + b, 0) / Math.max(baseline.length, 1);
      const bVar =
        baseline.reduce((a, b) => a + Math.pow(b - bMean, 2), 0) /
        Math.max(baseline.length, 1);
      const bStd = Math.sqrt(bVar) || 1e-9;
      const valZ = Number(((Number(lot[key]) - bMean) / bStd).toFixed(2));
      z[key] = valZ;
      if (Math.abs(valZ) >= zThreshold) {
        isOOT = true;
      }
      if (Math.abs(valZ) > maxAbsZ) {
        maxAbsZ = Math.abs(valZ);
      }
    }

    if (isOOT) {
      flaggedLotIds.add(lot.lot_id);
    }

    return {
      ...lot,
      z,
      isOOT,
      maxAbsZ: Number(maxAbsZ.toFixed(2)),
    };
  });

  const inSpecLots = enrichedLots.filter((l) => !l.isOOT);
  const baselineSource = inSpecLots.length >= 2 ? inSpecLots : enrichedLots;

  const spcMetrics = {} as Record<MetricKey, SpcMetricSummary>;
  for (const key of METRIC_KEYS) {
    const bVals = baselineSource.map((l) => Number(l[key]));
    const bMean = bVals.reduce((a, b) => a + b, 0) / Math.max(bVals.length, 1);
    const bVar =
      bVals.reduce((a, b) => a + Math.pow(b - bMean, 2), 0) /
      Math.max(bVals.length, 1);
    const bStd = Math.sqrt(bVar);

    spcMetrics[key] = {
      pop_mean: Number(popStats[key].mean.toFixed(3)),
      pop_std: Number(popStats[key].std.toFixed(3)),
      baseline_mean: Number(bMean.toFixed(2)),
      baseline_std: Number(bStd.toFixed(2)),
      control_limits_2sd: [
        Number(Math.max(0, bMean - 2 * bStd).toFixed(2)),
        Number((bMean + 2 * bStd).toFixed(2)),
      ],
    };
  }

  // ALL flagged lots, worst first. Nothing is truncated to the first
  // flagged lot anywhere in the pipeline; primaryExcursion is kept only
  // as a display focus for charts (the flagged lot with the largest
  // |z|), never as a data filter.
  const flaggedLots = enrichedLots
    .filter((l) => l.isOOT)
    .sort((a, b) => b.maxAbsZ - a.maxAbsZ);

  return {
    spcMetrics,
    enrichedLots,
    flaggedLotIds,
    flaggedLots,
    baselineInSpecCount: inSpecLots.length,
    primaryExcursion: flaggedLots[0] ?? null,
  };
}

export function parseTelemetryCsv(csvText: string): BioreactorLot[] {
  const lines = csvText
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 3) {
    throw new Error("CSV must contain a header row and at least 2 bioreactor lots.");
  }

  const splitCsvLine = (line: string): string[] =>
    line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());

  const findIndex = (candidates: string[], fallbackIndex: number): number => {
    const idx = headers.findIndex((h) =>
      candidates.some((c) => h.includes(c))
    );
    return idx !== -1 ? idx : fallbackIndex;
  };

  const idxLot = findIndex(["lot_id", "lot id", "lot"], 0);
  const idxVcd = findIndex(["vcd"], 1);
  const idxVia = findIndex(["viability"], 2);
  const idxLac = findIndex(["lactate"], 3);
  const idxOsm = findIndex(["osmolality", "osm"], 4);
  const idxFold = findIndex(["fold"], 5);

  const parsed: BioreactorLot[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 6) {
      throw new Error(`Row ${i + 1} has fewer than 6 columns.`);
    }
    const lot: BioreactorLot = {
      lot_id: cols[idxLot] || `LOT-${String(i).padStart(3, "0")}`,
      day7_vcd_e6_ml: Number(cols[idxVcd]),
      viability_pct: Number(cols[idxVia]),
      lactate_g_L: Number(cols[idxLac]),
      osmolality_mOsm: Number(cols[idxOsm]),
      fold_expansion: Number(cols[idxFold]),
    };

    for (const key of METRIC_KEYS) {
      if (!Number.isFinite(lot[key])) {
        throw new Error(`Invalid numeric value for ${key} on row ${i + 1}.`);
      }
    }
    parsed.push(lot);
  }

  return parsed;
}
