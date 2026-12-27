export type MetricKey =
  | "day7_vcd_e6_ml"
  | "viability_pct"
  | "lactate_g_L"
  | "osmolality_mOsm"
  | "fold_expansion";

export interface BioreactorLot {
  lot_id: string;
  day7_vcd_e6_ml: number;
  viability_pct: number;
  lactate_g_L: number;
  osmolality_mOsm: number;
  fold_expansion: number;
}

export interface SpcMetricSummary {
  pop_mean: number;
  pop_std: number;
  baseline_mean: number;
  baseline_std: number;
  control_limits_2sd: [number, number];
}

export interface EnrichedLot extends BioreactorLot {
  z: Record<MetricKey, number>;
  isOOT: boolean;
  maxAbsZ: number;
}

export interface ClientSpcResult {
  spcMetrics: Record<MetricKey, SpcMetricSummary>;
  enrichedLots: EnrichedLot[];
  flaggedLotIds: Set<string>;
  /** All flagged lots, worst (largest max |z|) first. Never truncated. */
  flaggedLots: EnrichedLot[];
  baselineInSpecCount: number;
  /** Display focus only: flaggedLots[0]. Never a data filter. */
  primaryExcursion: EnrichedLot | null;
}

export interface PubMedArticle {
  pmid: string;
  title: string;
  journal: string;
  pubdate: string;
  url: string;
}

export interface OotParameter {
  parameter: string;
  metric_key: MetricKey;
  lot_id: string;
  measured_value: number;
  pop_mean: number;
  baseline_mean: number;
  z_score: number;
}

export interface RcaApiResponse {
  doc_control_id: string;
  timestamp_utc: string;
  model_used: string;
  latencies_ms: {
    stage1: number;
    stage2: number;
    stage3: number;
    stage4: number;
    total: number;
  };
  stage1_spc: {
    lot_count_total: number;
    baseline_in_spec_count: number;
    spc_metrics: Record<MetricKey, SpcMetricSummary>;
    flagged_lots: Array<{
      lot_id: string;
      max_abs_z: number;
      oot_parameters: OotParameter[];
    }>;
  };
  stage2_articles: PubMedArticle[];
  stage3_4_report: {
    deviating_lot_id: string;
    /** Deterministic Stage 1 list of ALL flagged lots (not model output). */
    deviating_lot_ids: string[];
    flagged_lots: Array<{
      lot_id: string;
      max_abs_z: number;
      oot_parameters: OotParameter[];
    }>;
    oot_parameters: OotParameter[];
    mechanistic_root_cause: string;
    cited_pmids: string[];
    ungrounded_pmids_blocked: string[];
    recommended_capa_actions: string[];
    critic_audit_status: "PASS_VERIFIED" | "FAIL_UNGROUNDED_CITATION";
    critic_notes: string;
    hitl_qa_signoff_required: boolean;
  };
}

export type StageRunState = "READY" | "IDLE" | "RUNNING" | "DONE" | "BLOCKED";
