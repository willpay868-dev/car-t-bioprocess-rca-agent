import express from "express";
import type { Request, Response } from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_ID = "gemini-4-hydrogen";

interface BioreactorLot {
  lot_id: string;
  day7_vcd_e6_ml: number;
  viability_pct: number;
  lactate_g_L: number;
  osmolality_mOsm: number;
  fold_expansion: number;
}

type MetricKey =
  | "day7_vcd_e6_ml"
  | "viability_pct"
  | "lactate_g_L"
  | "osmolality_mOsm"
  | "fold_expansion";

interface OotParameter {
  parameter: string;
  metric_key: MetricKey;
  lot_id: string;
  measured_value: number;
  pop_mean: number;
  baseline_mean: number;
  z_score: number;
}

interface FlaggedLot {
  lot_id: string;
  max_abs_z: number;
  oot_parameters: OotParameter[];
}

interface PubMedArticle {
  pmid: string;
  title: string;
  journal: string;
  pubdate: string;
  url: string;
}

interface GeminiSynthesis {
  deviating_lot_id: string;
  mechanistic_root_cause: string;
  cited_pmids: string[];
  recommended_capa_actions: string[];
  critic_notes: string;
}

const METRIC_LABELS: Record<MetricKey, string> = {
  day7_vcd_e6_ml: "Day 7 VCD (10^6 cells/mL)",
  viability_pct: "Viability (%)",
  lactate_g_L: "Lactate (g/L)",
  osmolality_mOsm: "Osmolality (mOsm/kg)",
  fold_expansion: "Fold Expansion (x)",
};

const METRIC_KEYS: MetricKey[] = [
  "day7_vcd_e6_ml",
  "viability_pct",
  "lactate_g_L",
  "osmolality_mOsm",
  "fold_expansion",
];

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function computeLooSpc(lots: BioreactorLot[], zThreshold = 2.0) {
  // ONE z-score frame: leave-one-out (LOO) — each lot scored against the
  // mean / population SD (ddof=0) of the OTHER lots, |z| >= threshold
  // flags out-of-trend. Same method as the Python implementation
  // (python/bio_agent_swarm.py). Flagship fix, Dec 27, 2026: this
  // replaces the "dual-frame" version, which reported full-population
  // z-scores (LOT-009 lactate +2.97) alongside baseline-excluded chart
  // limits (+20.81 on the baseline frame). spc_metrics still reports
  // population stats and the in-spec baseline's ±2SD chart limits as
  // labeled descriptive context; every reported z-score is LOO, and
  // OotParameter.baseline_mean is that lot's own LOO baseline mean.
  const popStats: Record<string, { mean: number; std: number }> = {};

  for (const key of METRIC_KEYS) {
    const values = lots.map((lot) => Number(lot[key]));
    const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
    const variance =
      values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / values.length;
    popStats[key] = {
      mean,
      std: Math.sqrt(variance) || 1e-9,
    };
  }

  const flaggedLotsTemp: Array<{
    lot_id: string;
    max_abs_z: number;
    raw_z: Array<{
      key: MetricKey;
      measured: number;
      z: number;
      baseline_mean: number;
    }>;
  }> = [];
  const flaggedSet = new Set<string>();

  lots.forEach((lot, i) => {
    const rawZ: Array<{
      key: MetricKey;
      measured: number;
      z: number;
      baseline_mean: number;
    }> = [];
    let maxAbsZ = 0;

    for (const key of METRIC_KEYS) {
      const baseline = lots
        .filter((_, j) => j !== i)
        .map((l) => Number(l[key]));
      const bMean =
        baseline.reduce((acc, v) => acc + v, 0) / Math.max(baseline.length, 1);
      const bVar =
        baseline.reduce((acc, v) => acc + Math.pow(v - bMean, 2), 0) /
        Math.max(baseline.length, 1);
      const bStd = Math.sqrt(bVar) || 1e-9;
      const measured = Number(lot[key]);
      const z = Number(((measured - bMean) / bStd).toFixed(2));
      if (Math.abs(z) >= zThreshold) {
        rawZ.push({ key, measured, z, baseline_mean: bMean });
        if (Math.abs(z) > maxAbsZ) {
          maxAbsZ = Math.abs(z);
        }
      }
    }

    if (rawZ.length > 0) {
      flaggedSet.add(lot.lot_id);
      flaggedLotsTemp.push({
        lot_id: lot.lot_id,
        max_abs_z: Number(maxAbsZ.toFixed(2)),
        raw_z: rawZ,
      });
    }
  });

  const inSpecLots = lots.filter((l) => !flaggedSet.has(l.lot_id));
  const baselineSource = inSpecLots.length >= 2 ? inSpecLots : lots;

  const spcMetrics: Record<
    string,
    {
      pop_mean: number;
      pop_std: number;
      baseline_mean: number;
      baseline_std: number;
      control_limits_2sd: [number, number];
    }
  > = {};

  for (const key of METRIC_KEYS) {
    const bVals = baselineSource.map((l) => Number(l[key]));
    const bMean = bVals.reduce((acc, v) => acc + v, 0) / bVals.length;
    const bVar =
      bVals.reduce((acc, v) => acc + Math.pow(v - bMean, 2), 0) / bVals.length;
    const bStd = Math.sqrt(bVar);
    const lcl = Number(Math.max(0, bMean - 2 * bStd).toFixed(2));
    const ucl = Number((bMean + 2 * bStd).toFixed(2));

    spcMetrics[key] = {
      pop_mean: Number(popStats[key].mean.toFixed(3)),
      pop_std: Number(popStats[key].std.toFixed(3)),
      baseline_mean: Number(bMean.toFixed(2)),
      baseline_std: Number(bStd.toFixed(2)),
      control_limits_2sd: [lcl, ucl],
    };
  }

  // ALL flagged lots flow through, worst first — never truncated to
  // flagged_lots[0] (flagship fix, Dec 27, 2026).
  const flaggedLots: FlaggedLot[] = flaggedLotsTemp
    .map((item) => ({
      lot_id: item.lot_id,
      max_abs_z: item.max_abs_z,
      oot_parameters: item.raw_z.map((rz) => ({
        parameter: METRIC_LABELS[rz.key],
        metric_key: rz.key,
        lot_id: item.lot_id,
        measured_value: rz.measured,
        pop_mean: spcMetrics[rz.key].pop_mean,
        baseline_mean: Number(rz.baseline_mean.toFixed(3)),
        z_score: rz.z,
      })),
    }))
    .sort((a, b) => b.max_abs_z - a.max_abs_z);

  return {
    lot_count_total: lots.length,
    baseline_in_spec_count: inSpecLots.length,
    spc_metrics: spcMetrics,
    flagged_lots: flaggedLots,
  };
}

async function searchPubMedSequential(
  query: string,
  maxResults = 5
): Promise<PubMedArticle[]> {
  const baseUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
  const searchUrl = `${baseUrl}/esearch.fcgi?db=pubmed&term=${encodeURIComponent(
    query
  )}&retmode=json&retmax=${maxResults}&tool=cart_rca_swarm`;

  const searchRes = await fetch(searchUrl, {
    headers: { Accept: "application/json" },
  });
  if (!searchRes.ok) {
    throw new Error(`NCBI E-Search returned HTTP ${searchRes.status}`);
  }

  const searchJson = (await searchRes.json()) as {
    esearchresult?: { idlist?: string[] };
  };
  const pmids = searchJson?.esearchresult?.idlist ?? [];
  if (pmids.length === 0) {
    return [];
  }

  // Respect NCBI E-Utilities 3 requests/second unauthenticated rate limit
  await sleep(400);

  const summaryUrl = `${baseUrl}/esummary.fcgi?db=pubmed&id=${encodeURIComponent(
    pmids.join(",")
  )}&retmode=json&tool=cart_rca_swarm`;
  const summaryRes = await fetch(summaryUrl, {
    headers: { Accept: "application/json" },
  });
  if (!summaryRes.ok) {
    throw new Error(`NCBI E-Summary returned HTTP ${summaryRes.status}`);
  }

  const summaryJson = (await summaryRes.json()) as {
    result?: Record<
      string,
      { title?: string; source?: string; pubdate?: string }
    >;
  };

  return pmids.map((pmid) => {
    const cleanPmid = String(pmid).replace(/[^0-9]/g, "");
    const doc = summaryJson?.result?.[pmid] ?? {};
    return {
      pmid: cleanPmid,
      title: doc.title || "Untitled PubMed Record",
      journal: doc.source || "PubMed Indexed Journal",
      pubdate: doc.pubdate || "Unknown Date",
      url: `https://pubmed.ncbi.nlm.nih.gov/${cleanPmid}/`,
    };
  });
}

function validateLots(rawLots: unknown): BioreactorLot[] {
  if (!Array.isArray(rawLots) || rawLots.length < 2 || rawLots.length > 200) {
    throw new Error("Provide between 2 and 200 bioreactor lots.");
  }
  return rawLots.map((item, idx) => {
    if (!item || typeof item !== "object") {
      throw new Error(`Invalid lot object at index ${idx}.`);
    }
    const row = item as Record<string, unknown>;
    const lotId = String(row.lot_id ?? "").trim();
    if (!lotId || lotId.length > 64) {
      throw new Error(`Invalid lot_id at row ${idx + 1}.`);
    }
    const parsed: BioreactorLot = {
      lot_id: lotId,
      day7_vcd_e6_ml: Number(row.day7_vcd_e6_ml),
      viability_pct: Number(row.viability_pct),
      lactate_g_L: Number(row.lactate_g_L),
      osmolality_mOsm: Number(row.osmolality_mOsm),
      fold_expansion: Number(row.fold_expansion),
    };
    for (const key of METRIC_KEYS) {
      if (!Number.isFinite(parsed[key])) {
        throw new Error(`Non-numeric value for ${key} in lot ${lotId}.`);
      }
    }
    return parsed;
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, model: MODEL_ID });
  });

  app.post("/api/run-rca", async (req: Request, res: Response) => {
    const tTotalStart = performance.now();

    try {
      const body = (req.body ?? {}) as {
        lots?: unknown;
        pubmedQuery?: unknown;
        batchId?: unknown;
        simulateFakePmid?: unknown;
      };

      const lots = validateLots(body.lots);
      const pubmedQuery = String(body.pubmedQuery ?? "").trim();
      if (!pubmedQuery || pubmedQuery.length > 500) {
        return res
          .status(400)
          .json({ error: "PubMed query must be 1 to 500 characters." });
      }
      const batchId =
        String(body.batchId ?? "CART-2026-Q4")
          .replace(/[^A-Za-z0-9_-]/g, "")
          .slice(0, 40) || "CART-2026-Q4";
      const simulateFakePmid = Boolean(body.simulateFakePmid);

      // STAGE 1: Deterministic leave-one-out SPC (single z-score frame)
      const t1 = performance.now();
      const stage1 = computeLooSpc(lots, 2.0);
      const stage1Ms = Math.max(1, Math.round(performance.now() - t1));

      // ALL flagged lots flow into synthesis and the report — the
      // pre-flagship code truncated this to flagged_lots[0].
      const flaggedLots = stage1.flagged_lots;
      const deviatingLotIds = flaggedLots.map((l) => l.lot_id);

      // STAGE 2: Sequential Live NCBI PubMed Grounding
      const t2 = performance.now();
      const articles = await searchPubMedSequential(pubmedQuery, 5);
      const stage2Ms = Math.max(1, Math.round(performance.now() - t2));

      if (articles.length === 0) {
        return res.status(404).json({
          error:
            "NCBI PubMed returned 0 articles for this query. Broaden your search terms and re-run.",
        });
      }

      const validPmids = articles.map((a) => a.pmid);
      const validPmidSet = new Set(validPmids);

      // STAGE 3: Gemini Synthesis (server-side @google/genai)
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            "GEMINI_API_KEY is not configured in environment secrets. Add GEMINI_API_KEY in Settings > Secrets to run live Gemini RCA synthesis.",
        });
      }

      const t3 = performance.now();
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const stage1Context = {
        deviating_lot_ids: deviatingLotIds,
        flagged_lot_count: flaggedLots.length,
        flagged_lots: flaggedLots,
        baseline_in_spec_count: stage1.baseline_in_spec_count,
        spc_metrics: stage1.spc_metrics,
      };

      const prompt = `
You are the Lead Bioprocess & Computational Biology Agent Swarm executing a cGMP Root Cause Analysis (RCA) for autologous CAR-T manufacturing.

STAGE 1 LEAVE-ONE-OUT SPC TELEMETRY (z-scores vs leave-one-out baseline, |z| >= 2.0 flags Out-of-Trend):
${JSON.stringify(stage1Context, null, 2)}

STAGE 2 RETRIEVED PUBMED LITERATURE (SOLE GROUND TRUTH BIBLIOGRAPHY):
${JSON.stringify(articles, null, 2)}

INSTRUCTIONS:
1. If an Out-of-Trend (OOT) excursion is present, synthesize the statistical deviations in ALL flagged lots [${deviatingLotIds.join(", ") || "none — all lots in control"}], distinguishing shared excursion patterns from lot-specific ones, with the biological mechanisms supported by the retrieved Stage 2 PubMed articles (e.g., lactate accumulation, hyperosmolality, T-cell exhaustion or proliferation arrest). Set deviating_lot_id to the flagged lot with the largest excursion (the first flagged lot), or "NONE_IN_CONTROL" if no lot is flagged. If all lots are in control, confirm process stability and recommend preventive monitoring.
2. Propose exactly 3 concrete, actionable wet-lab CAPA / process development protocols. For strict ALCOA+ QA traceability, explicitly distinguish literature-grounded evidence (e.g., "(grounded in PMID ...)") from MSAT-proposed operational control thresholds (e.g., "(MSAT-proposed control parameter, mechanistically supported by PMID ...)").
3. CITATION RULE: In cited_pmids, include ONLY exact PMID strings present verbatim in [${validPmids.join(", ")}]. Never invent PMIDs or alter digits.
`.trim();

      const geminiResponse = await ai.models.generateContent({
        model: MODEL_ID,
        contents: prompt,
        config: {
          systemInstruction:
            "You are a deterministic cGMP CAR-T bioprocess root-cause analysis synthesizer. Output strictly valid JSON matching the requested schema and cite only PMIDs from the provided Stage 2 bibliography.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              deviating_lot_id: { type: Type.STRING },
              mechanistic_root_cause: { type: Type.STRING },
              cited_pmids: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              recommended_capa_actions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              critic_notes: { type: Type.STRING },
            },
            required: [
              "deviating_lot_id",
              "mechanistic_root_cause",
              "cited_pmids",
              "recommended_capa_actions",
              "critic_notes",
            ],
          },
        },
      });

      const rawText = (geminiResponse.text ?? "").trim();
      if (!rawText) {
        throw new Error("Gemini returned an empty response payload.");
      }

      const synthesis = JSON.parse(rawText) as GeminiSynthesis;
      const stage3Ms = Math.max(1, Math.round(performance.now() - t3));

      // STAGE 4: Deterministic Critic Gate
      const t4 = performance.now();
      const citedPmids = Array.isArray(synthesis.cited_pmids)
        ? synthesis.cited_pmids.map((id) => String(id).trim()).filter(Boolean)
        : [];

      if (simulateFakePmid) {
        citedPmids.push("99999999");
      }

      const ungroundedPmids = citedPmids.filter((id) => !validPmidSet.has(id));
      const passed = citedPmids.length > 0 && ungroundedPmids.length === 0;

      const criticStatus: "PASS_VERIFIED" | "FAIL_UNGROUNDED_CITATION" = passed
        ? "PASS_VERIFIED"
        : "FAIL_UNGROUNDED_CITATION";

      const criticNotes = passed
        ? `Stage 4 Deterministic Critic Gate PASSED (0 Hallucinations). ${citedPmids.length}/${citedPmids.length} cited PMIDs (${citedPmids.join(
            ", "
          )}) verified verbatim against live NCBI PubMed E-Summary payload.`
        : `BLOCKED BY DETERMINISTIC CRITIC GATE: ${
            ungroundedPmids.length > 0
              ? `Ungrounded PMID(s) detected [${ungroundedPmids.join(
                  ", "
                )}] absent from Stage 2 NCBI PubMed payload.`
              : "Zero verified PMIDs cited."
          } ALCOA+ release halted.`;

      const stage4Ms = Math.max(1, Math.round(performance.now() - t4));
      const totalMs = Math.max(1, Math.round(performance.now() - tTotalStart));

      const docControlId = `DEV-${batchId}-${
        flaggedLots.length === 0
          ? "IN-CONTROL"
          : flaggedLots.length === 1
            ? flaggedLots[0].lot_id
            : `MULTI-${flaggedLots.length}-LOTS`
      }`;

      return res.json({
        doc_control_id: docControlId,
        timestamp_utc: new Date().toISOString(),
        model_used: MODEL_ID,
        latencies_ms: {
          stage1: stage1Ms,
          stage2: stage2Ms,
          stage3: stage3Ms,
          stage4: stage4Ms,
          total: totalMs,
        },
        stage1_spc: stage1,
        stage2_articles: articles,
        stage3_4_report: {
          deviating_lot_id: synthesis.deviating_lot_id,
          deviating_lot_ids: deviatingLotIds,
          flagged_lots: flaggedLots,
          oot_parameters: flaggedLots.flatMap((l) => l.oot_parameters),
          mechanistic_root_cause: synthesis.mechanistic_root_cause,
          cited_pmids: citedPmids,
          ungrounded_pmids_blocked: ungroundedPmids,
          recommended_capa_actions: (
            synthesis.recommended_capa_actions ?? []
          ).slice(0, 3),
          critic_audit_status: criticStatus,
          critic_notes: criticNotes,
          hitl_qa_signoff_required: true,
        },
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Internal RCA pipeline failure";
      return res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `CAR-T Bioprocess RCA Swarm server listening on http://localhost:${PORT}`
    );
  });
}

startServer();
