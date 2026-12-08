import { useState } from "react";
import type { StageRunState } from "../types";

interface SwarmPipelineProps {
  stageStates: [StageRunState, StageRunState, StageRunState, StageRunState];
  latenciesMs: {
    stage1: number | null;
    stage2: number | null;
    stage3: number | null;
    stage4: number | null;
    total: number | null;
  };
  isRunning: boolean;
}

const STAGE_DEFINITIONS = [
  {
    num: 1,
    title: "01. Computational Analysis Agent",
    subtitle: "Dual-Frame Population Z-Score & Baseline SPC",
    description:
      "Scans Day 7 VCD, Viability, Lactate, Osmolality, and Fold Expansion using population SD (σ_N) to flag |z| > 2.0 excursions without outlier masking.",
    engine: "Stats Engine · σ_N",
    contract:
      "Computes population z-score z = (x - μ_pop) / σ_pop across all incoming lots, isolates |z| > 2.0 excursions, then derives in-spec baseline limits μ_base ± 2σ_base.",
  },
  {
    num: 2,
    title: "02. Literature & Grounding Agent",
    subtitle: "Sequential NCBI PubMed E-Utilities Proxy",
    description:
      "Queries esearch.fcgi followed by esummary.fcgi (400 ms rate-limit spacing) via the backend proxy to retrieve peer-reviewed PMIDs and metadata.",
    engine: "NCBI E-Utils Proxy",
    contract:
      "Executes sequential REST queries to NCBI PubMed E-Utilities and locks the returned PMIDs and article metadata as the sole ground-truth bibliography.",
  },
  {
    num: 3,
    title: "03. Hypothesis & CAPA Synthesizer",
    subtitle: "Gemini Structured Mechanistic Reasoning",
    description:
      "Synthesizes Stage 1 metabolic/osmotic deviations with Stage 2 PubMed findings to output root-cause mechanisms and 3 wet-lab CAPA actions.",
    engine: "Gemini 4 Hydrogen · JSON",
    contract:
      "Binds statistical OOT excursions to retrieved biological mechanisms and separates literature-grounded facts from MSAT-proposed operational control limits.",
  },
  {
    num: 4,
    title: "04. Verification & Critic Gate",
    subtitle: "Deterministic Citation Audit & Release Control",
    description:
      "Cross-checks 100% of cited PMIDs verbatim against the Stage 2 NCBI payload before unlocking ALCOA+ deviation report export.",
    engine: "Deterministic Gate",
    contract:
      "Sets critic_audit_status to PASS_VERIFIED only when every cited PMID matches the Stage 2 payload verbatim; blocks release on any ungrounded citation.",
  },
] as const;

function stateLabel(state: StageRunState): { text: string; tone: string } {
  switch (state) {
    case "RUNNING":
      return { text: "▲ RUNNING", tone: "text-amber-400" };
    case "DONE":
      return { text: "✔ VERIFIED", tone: "text-emerald-400" };
    case "BLOCKED":
      return { text: "✖ BLOCKED", tone: "text-rose-400" };
    case "READY":
      return { text: "● READY", tone: "text-cyan-400" };
    default:
      return { text: "○ IDLE", tone: "text-slate-500" };
  }
}

export function SwarmPipeline({
  stageStates,
  latenciesMs,
  isRunning,
}: SwarmPipelineProps) {
  const [inspectedStage, setInspectedStage] = useState<number>(1);

  const stageLatencyList = [
    latenciesMs.stage1,
    latenciesMs.stage2,
    latenciesMs.stage3,
    latenciesMs.stage4,
  ];
  const activeDef =
    STAGE_DEFINITIONS.find((s) => s.num === inspectedStage) ??
    STAGE_DEFINITIONS[0];

  return (
    <section
      id="pipeline"
      className="no-print bg-[#0B0F17] border border-slate-800 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-b border-slate-800/80 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100 tracking-tight">
            4-Agent Digital Assembly Line
          </h2>
          <p className="text-sm text-slate-400 mt-0.5">
            Select any stage to inspect its verification contract.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-400">
          Pipeline Latency:{" "}
          <span className="text-slate-200 font-semibold">
            {latenciesMs.total !== null ? `${latenciesMs.total} ms` : "Standby"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {STAGE_DEFINITIONS.map((stage, idx) => {
          const state = stageStates[idx];
          const status = stateLabel(state);
          const isSelected = inspectedStage === stage.num;
          const latency = stageLatencyList[idx];

          const borderTone =
            state === "BLOCKED"
              ? "border-rose-500/80"
              : state === "RUNNING"
                ? "border-amber-400/80"
                : state === "DONE"
                  ? "border-emerald-500/60"
                  : isSelected
                    ? "border-cyan-500/70"
                    : "border-slate-800 hover:border-slate-700";

          return (
            <button
              key={stage.num}
              type="button"
              onClick={() => setInspectedStage(stage.num)}
              className={`text-left bg-[#0F141F] border ${borderTone} rounded-lg p-4 transition-colors duration-150 flex flex-col justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-mono mb-2">
                  <span className={status.tone}>{status.text}</span>
                  <span className="text-slate-500 tabular-nums">
                    {latency !== null ? `${latency} ms` : "-- ms"}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-100">
                  {stage.title}
                </h3>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                  {stage.description}
                </p>
              </div>
              <div className="mt-4 pt-2.5 border-t border-slate-800/80 text-[11px] font-mono text-slate-500">
                {stage.engine}
              </div>
            </button>
          );
        })}
      </div>

      {/* Sequential Handoff Connector Bus */}
      <div className="hidden xl:block px-8">
        <svg
          className="w-full h-5"
          viewBox="0 0 1000 20"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            x1="100"
            y1="10"
            x2="900"
            y2="10"
            stroke="#1e293b"
            strokeWidth="2"
          />
          <line
            x1="100"
            y1="10"
            x2="900"
            y2="10"
            stroke={stageStates[3] === "BLOCKED" ? "#f43f5e" : "#06b6d4"}
            strokeWidth="2"
            strokeOpacity={isRunning ? "1" : "0.4"}
            className={isRunning ? "svg-flow-active" : ""}
          />
          <circle cx="100" cy="10" r="4" fill="#06b6d4" />
          <circle cx="366" cy="10" r="4" fill="#38bdf8" />
          <circle cx="633" cy="10" r="4" fill="#f59e0b" />
          <circle
            cx="900"
            cy="10"
            r="4"
            fill={stageStates[3] === "BLOCKED" ? "#f43f5e" : "#10b981"}
          />
        </svg>
      </div>

      {/* Contract Inspector */}
      <div className="pt-2 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 text-xs">
        <p className="text-slate-300 leading-relaxed">
          <span className="font-mono text-cyan-400 font-semibold mr-2">
            Stage {activeDef.num} Contract ·
          </span>
          {activeDef.contract}
        </p>
        <span className="font-mono text-slate-500 whitespace-nowrap shrink-0">
          {activeDef.subtitle}
        </span>
      </div>
    </section>
  );
}
