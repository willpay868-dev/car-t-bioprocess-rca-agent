import { useMemo, useRef, useState } from "react";
import { Download, Play, RotateCcw, Upload } from "lucide-react";
import { BioprocessCharts } from "./components/BioprocessCharts";
import { RcaReportSection } from "./components/RcaReportSection";
import { SwarmPipeline } from "./components/SwarmPipeline";
import { TelemetryMatrix } from "./components/TelemetryMatrix";
import type { BioreactorLot, RcaApiResponse, StageRunState } from "./types";
import {
  computeClientDualFrameSpc,
  DEFAULT_LOTS,
  DEFAULT_PUBMED_QUERY,
  parseTelemetryCsv,
} from "./utils/spc";

export default function App() {
  const [lots, setLots] = useState<BioreactorLot[]>(DEFAULT_LOTS);
  const [pubmedQuery, setPubmedQuery] = useState<string>(DEFAULT_PUBMED_QUERY);
  const [simulateFakePmid, setSimulateFakePmid] = useState<boolean>(false);
  const [selectedLotId, setSelectedLotId] = useState<string>("LOT-009");
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [rcaResult, setRcaResult] = useState<RcaApiResponse | null>(null);
  const [stageStates, setStageStates] = useState<
    [StageRunState, StageRunState, StageRunState, StageRunState]
  >(["READY", "IDLE", "IDLE", "IDLE"]);
  const [latenciesMs, setLatenciesMs] = useState<{
    stage1: number | null;
    stage2: number | null;
    stage3: number | null;
    stage4: number | null;
    total: number | null;
  }>({
    stage1: null,
    stage2: null,
    stage3: null,
    stage4: null,
    total: null,
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const spc = useMemo(() => computeClientDualFrameSpc(lots, 2.0), [lots]);

  const clearRunResults = () => {
    setRcaResult(null);
    setErrorMsg(null);
    setStageStates(["READY", "IDLE", "IDLE", "IDLE"]);
    setLatenciesMs({
      stage1: null,
      stage2: null,
      stage3: null,
      stage4: null,
      total: null,
    });
  };

  const handleCsvUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = parseTelemetryCsv(String(ev.target?.result ?? ""));
        const nextSpc = computeClientDualFrameSpc(parsed, 2.0);
        setLots(parsed);
        setSelectedLotId(
          nextSpc.primaryExcursion?.lot_id ?? parsed[0]?.lot_id ?? "LOT-001"
        );
        clearRunResults();
        setStatusNotice(
          `Loaded ${parsed.length} lots from ${file.name} (${nextSpc.flaggedLotIds.size} OOT lot flagged).`
        );
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to parse CSV file."
        );
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleCsv = () => {
    const headers = [
      "lot_id",
      "day7_vcd_e6_ml",
      "viability_pct",
      "lactate_g_L",
      "osmolality_mOsm",
      "fold_expansion",
    ];
    const rows = [
      headers.join(","),
      ...DEFAULT_LOTS.map((l) =>
        [
          l.lot_id,
          l.day7_vcd_e6_ml,
          l.viability_pct,
          l.lactate_g_L,
          l.osmolality_mOsm,
          l.fold_expansion,
        ].join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "cart_bioreactor_telemetry_sample.csv";
    link.click();
    URL.revokeObjectURL(url);
    setStatusNotice("Downloaded sample 10-lot CAR-T telemetry CSV.");
  };

  const handleResetDefault = () => {
    setLots(DEFAULT_LOTS);
    setSelectedLotId("LOT-009");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    clearRunResults();
    setStatusNotice("Restored default 10-lot autologous CAR-T dataset.");
  };

  const runLiveRcaSwarm = async () => {
    if (isRunning) return;
    setIsRunning(true);
    setErrorMsg(null);
    setStatusNotice(null);
    setStageStates(["RUNNING", "RUNNING", "IDLE", "IDLE"]);
    setLatenciesMs({
      stage1: null,
      stage2: null,
      stage3: null,
      stage4: null,
      total: null,
    });

    try {
      const response = await fetch("/api/run-rca", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: "CART-2026-Q4",
          lots,
          pubmedQuery,
          simulateFakePmid,
        }),
      });

      const payload = (await response.json()) as RcaApiResponse & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          payload.error || `RCA pipeline failed with HTTP ${response.status}`
        );
      }

      setRcaResult(payload);
      setLatenciesMs(payload.latencies_ms);
      const passed =
        payload.stage3_4_report.critic_audit_status === "PASS_VERIFIED";
      setStageStates(["DONE", "DONE", "DONE", passed ? "DONE" : "BLOCKED"]);
      setStatusNotice(
        passed
          ? `RCA Swarm verified in ${payload.latencies_ms.total} ms — Critic Gate passed with 0 hallucinations.`
          : `Critic Gate blocked release (${payload.stage3_4_report.ungrounded_pmids_blocked.join(
              ", "
            )} ungrounded).`
      );
    } catch (err: unknown) {
      setStageStates(["DONE", "BLOCKED", "IDLE", "IDLE"]);
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to run Live RCA Swarm."
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleExportPdf = () => {
    if (
      !rcaResult ||
      rcaResult.stage3_4_report.critic_audit_status !== "PASS_VERIFIED"
    ) {
      setErrorMsg(
        "Export blocked: Run Live RCA Swarm and pass Stage 4 Critic Gate before exporting an ALCOA+ deviation report."
      );
      return;
    }
    window.print();
  };

  const primaryOot = spc.primaryExcursion;
  const criticStatus = rcaResult?.stage3_4_report.critic_audit_status;

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100">
      {/* Three-Zone Top Bar */}
      <header className="no-print border-b border-slate-800/90 bg-[#07090E]/95 sticky top-0 z-30 backdrop-blur-sm">
        <div className="max-w-[1400px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#pipeline"
            className="text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            CAR-T Bioprocess RCA Swarm
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a
              href="#pipeline"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Pipeline
            </a>
            <a
              href="#charts"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Control Charts
            </a>
            <a
              href="#telemetry"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Telemetry
            </a>
            <a
              href="#rca-report"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              RCA &amp; CAPA
            </a>
          </nav>

          <button
            type="button"
            onClick={runLiveRcaSwarm}
            disabled={isRunning}
            className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold text-xs rounded-lg flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isRunning ? "Running Swarm..." : "Run Live RCA Swarm"}</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-6 py-8 space-y-8">
        {/* Workspace Hero & Telemetry KPI Strip */}
        <section className="no-print space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="max-w-3xl">
              <div className="text-xs font-mono text-slate-400 mb-2">
                Campaign CART-2026-Q4 · Autologous CAR-T Day 7 Expansion · Dual-Frame SPC &amp; NCBI PubMed Grounding
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-100 tracking-tight text-balance">
                CAR-T Bioprocess &amp; Cell Therapy RCA Agent Swarm
              </h1>
              <p className="text-sm text-slate-400 mt-2 leading-relaxed">
                Isolate Out-of-Trend bioreactor excursions using all-lot population z-scores (|z| &gt; 2.0), ground failure mechanisms in live NCBI PubMed literature, and gate ALCOA+ cGMP deviation reports through deterministic citation verification.
              </p>
            </div>
          </div>

          {/* 5-Column KPI Readout */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-[#0B0F17] border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">Batch Lots</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
                  {spc.enrichedLots.length}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">
                  lots
                </span>
              </div>
              <div className="text-xs font-mono text-slate-500 mt-1">
                {spc.baselineInSpecCount} in-spec baseline
              </div>
            </div>

            <div className="bg-[#0B0F17] border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">Primary OOT Lot</div>
              <div
                className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
                  primaryOot ? "text-rose-400" : "text-emerald-400"
                }`}
              >
                {primaryOot ? primaryOot.lot_id : "NONE"}
              </div>
              <div className="text-xs font-mono text-slate-500 mt-1">
                {primaryOot
                  ? `Max |z| = ${primaryOot.maxAbsZ}σ`
                  : "All |z| ≤ 2.0"}
              </div>
            </div>

            <div className="bg-[#0B0F17] border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">Excursion Lactate</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-semibold font-mono tabular-nums text-amber-400">
                  {(primaryOot?.lactate_g_L ?? spc.spcMetrics.lactate_g_L.baseline_mean).toFixed(2)}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">
                  g/L
                </span>
              </div>
              <div className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
                UCL {spc.spcMetrics.lactate_g_L.control_limits_2sd[1]} g/L
              </div>
            </div>

            <div className="bg-[#0B0F17] border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">Excursion Osmolality</div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-semibold font-mono tabular-nums text-cyan-400">
                  {primaryOot?.osmolality_mOsm ?? spc.spcMetrics.osmolality_mOsm.baseline_mean}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">
                  mOsm/kg
                </span>
              </div>
              <div className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
                UCL {spc.spcMetrics.osmolality_mOsm.control_limits_2sd[1]} mOsm
              </div>
            </div>

            <div className="col-span-2 lg:col-span-1 bg-[#0B0F17] border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">Stage 4 Critic Gate</div>
              <div
                className={`mt-1.5 text-lg font-semibold font-mono ${
                  criticStatus === "PASS_VERIFIED"
                    ? "text-emerald-400"
                    : criticStatus === "FAIL_UNGROUNDED_CITATION"
                      ? "text-rose-400"
                      : "text-slate-300"
                }`}
              >
                {criticStatus ?? "STANDBY"}
              </div>
              <div className="text-xs font-mono text-slate-500 mt-1">
                {rcaResult
                  ? `${rcaResult.stage3_4_report.cited_pmids.length} cited PMIDs`
                  : "Awaiting live swarm"}
              </div>
            </div>
          </div>

          {/* Controls Toolbar */}
          <div className="bg-[#0B0F17] border border-slate-800 rounded-xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="csv-upload"
                  className="font-medium text-slate-300"
                >
                  Batch Telemetry CSV
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleDownloadSampleCsv}
                    className="text-cyan-400 hover:text-cyan-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Sample CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>
              </div>
              <label
                htmlFor="csv-upload"
                className="flex items-center justify-between bg-[#07090E] border border-slate-700 hover:border-slate-600 rounded-lg px-3 py-2 text-xs text-slate-300 cursor-pointer transition-colors"
              >
                <span className="truncate">Upload bioreactor CSV (6 columns)</span>
                <Upload className="w-3.5 h-3.5 text-cyan-400 shrink-0 ml-2" />
                <input
                  id="csv-upload"
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleCsvUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="lg:col-span-5 space-y-1.5">
              <label
                htmlFor="pubmed-query"
                className="block text-xs font-medium text-slate-300"
              >
                NCBI PubMed E-Utilities Query
              </label>
              <input
                id="pubmed-query"
                type="text"
                value={pubmedQuery}
                onChange={(e) => setPubmedQuery(e.target.value)}
                className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="lg:col-span-3 space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">
                Critic Gate Guardrail Test
              </span>
              <label className="flex items-center justify-between bg-[#07090E] border border-slate-700 hover:border-rose-500/50 rounded-lg px-3 py-2 text-xs text-slate-200 cursor-pointer transition-colors">
                <span>
                  Simulate Fake PMID{" "}
                  <code className="font-mono text-rose-400">99999999</code>
                </span>
                <input
                  type="checkbox"
                  checked={simulateFakePmid}
                  onChange={(e) => setSimulateFakePmid(e.target.checked)}
                  className="w-4 h-4 accent-rose-500 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-rose-950/35 border border-rose-500/50 text-rose-200 text-xs leading-relaxed"
            >
              <strong className="font-semibold">Pipeline Notice:</strong>{" "}
              {errorMsg}
            </div>
          )}

          {statusNotice && !errorMsg && (
            <div className="px-4 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-300">
              {statusNotice}
            </div>
          )}
        </section>

        {/* Stage 1-4 Pipeline Topology */}
        <SwarmPipeline
          stageStates={stageStates}
          latenciesMs={latenciesMs}
          isRunning={isRunning}
        />

        {/* Multi-Series Control Chart + Phase-Plane Operating Envelope */}
        <BioprocessCharts
          spc={spc}
          selectedLotId={selectedLotId}
          onSelectLot={setSelectedLotId}
        />

        {/* Multivariate Z-Score Matrix + Dual-Frame SPC Table + Diagnostic Inspector */}
        <TelemetryMatrix
          spc={spc}
          selectedLotId={selectedLotId}
          onSelectLot={setSelectedLotId}
        />

        {/* Stage 2 PubMed Grounding + Stage 3 CAPA + Stage 4 Critic Gate + ALCOA+ Print */}
        <RcaReportSection
          rcaResult={rcaResult}
          spc={spc}
          onExportPdf={handleExportPdf}
        />
      </main>
    </div>
  );
}
