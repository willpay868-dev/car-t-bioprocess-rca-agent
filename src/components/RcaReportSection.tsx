import { ExternalLink, Printer, ShieldAlert, ShieldCheck } from "lucide-react";
import type { ClientSpcResult, RcaApiResponse } from "../types";
import { METRIC_KEYS, METRIC_META } from "../utils/spc";

interface RcaReportSectionProps {
  rcaResult: RcaApiResponse | null;
  spc: ClientSpcResult;
  onExportPdf: () => void;
}

export function RcaReportSection({
  rcaResult,
  spc,
  onExportPdf,
}: RcaReportSectionProps) {
  const report = rcaResult?.stage3_4_report ?? null;
  const articles = rcaResult?.stage2_articles ?? [];
  const isVerified = report?.critic_audit_status === "PASS_VERIFIED";
  const isBlocked = report?.critic_audit_status === "FAIL_UNGROUNDED_CITATION";

  const citedSet = new Set(report?.cited_pmids ?? []);

  return (
    <section id="rca-report" className="space-y-6">
      {/* ALCOA+ Print-Only Formal Header */}
      <div className="hidden print-only border-b-2 border-slate-900 pb-4">
        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-bold text-slate-900">
            cGMP DEVIATION INVESTIGATION &amp; ROOT CAUSE ANALYSIS REPORT
          </h1>
          <span className="text-xs font-mono font-bold text-slate-900 border border-slate-900 px-2 py-0.5">
            ALCOA+ CONTROLLED RECORD
          </span>
        </div>
        <div className="mt-2 text-xs font-mono text-slate-800">
          Document Control ID: {rcaResult?.doc_control_id ?? "UNASSIGNED"} · Generated (UTC):{" "}
          {rcaResult?.timestamp_utc ?? new Date().toISOString()} · Critic Status:{" "}
          {report?.critic_audit_status ?? "PENDING"}
        </div>
      </div>

      {/* Stage 4 Critic Gate Banner + ALCOA+ PDF Export CTA */}
      <div
        className={`p-5 rounded-xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 print-surface ${
          isVerified
            ? "bg-emerald-950/25 border-emerald-500/40"
            : isBlocked
              ? "bg-rose-950/35 border-rose-500/50"
              : "bg-[#0B0F17] border-slate-800"
        }`}
      >
        <div className="flex items-start gap-3">
          {isVerified ? (
            <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
          ) : isBlocked ? (
            <ShieldAlert className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
          ) : (
            <ShieldCheck className="w-6 h-6 text-slate-500 shrink-0 mt-0.5" />
          )}
          <div>
            <div
              className={`text-sm font-semibold font-mono ${
                isVerified
                  ? "text-emerald-300"
                  : isBlocked
                    ? "text-rose-300"
                    : "text-slate-200"
              }`}
            >
              {isVerified
                ? "CRITIC GATE: PASS_VERIFIED (0 Hallucinations)"
                : isBlocked
                  ? "CRITIC GATE: FAIL_UNGROUNDED_CITATION"
                  : "CRITIC GATE: AWAITING SWARM RUN"}
            </div>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              {report
                ? report.critic_notes
                : "Click Run Live RCA Swarm to fetch peer-reviewed PubMed citations, synthesize Gemini root-cause hypotheses, and verify 100% citation fidelity."}
            </p>
            {rcaResult && (
              <div className="mt-1.5 text-[11px] font-mono text-slate-400">
                Doc ID: {rcaResult.doc_control_id} · Timestamp (UTC):{" "}
                {rcaResult.timestamp_utc} · Engine: {rcaResult.model_used}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onExportPdf}
          disabled={!isVerified}
          className={`no-print px-5 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed ${
            isVerified
              ? "bg-slate-100 hover:bg-white text-slate-950"
              : "bg-slate-800 text-slate-500"
          }`}
        >
          <Printer className="w-4 h-4" />
          <span>Export cGMP Deviation Report (PDF)</span>
        </button>
      </div>

      {/* Print-Only OOT Statistical Table */}
      <div className="hidden print-only border border-slate-300 rounded p-4 print-surface">
        <h3 className="text-sm font-bold text-slate-900 mb-2">
          Stage 1 Statistical Summary (Flagged lots:{" "}
          {spc.flaggedLots.length > 0
            ? spc.flaggedLots.map((l) => l.lot_id).join(", ")
            : "None"})
        </h3>
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-400">
              <th className="py-1 pr-3">Parameter</th>
              <th className="py-1 pr-3">Measured</th>
              <th className="py-1 pr-3">Baseline Mean</th>
              <th className="py-1 pr-3">Limits (±2 SD)</th>
              <th className="py-1">LOO Z-Score</th>
            </tr>
          </thead>
          <tbody>
            {METRIC_KEYS.map((k) => {
              const s = spc.spcMetrics[k];
              const target = spc.primaryExcursion ?? spc.enrichedLots[0];
              return (
                <tr key={k} className="border-b border-slate-200">
                  <td className="py-1 pr-3">{METRIC_META[k].label}</td>
                  <td className="py-1 pr-3">
                    {target[k]} {METRIC_META[k].unit}
                  </td>
                  <td className="py-1 pr-3">{s.baseline_mean}</td>
                  <td className="py-1 pr-3">
                    ({s.control_limits_2sd[0]}, {s.control_limits_2sd[1]})
                  </td>
                  <td className="py-1">
                    {target.z[k] > 0 ? `+${target.z[k]}` : target.z[k]}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Two-Column Stage 2 Bibliography & Stage 3 Synthesis/CAPA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Stage 2: Grounded PubMed Bibliography */}
        <div className="lg:col-span-5 bg-[#0B0F17] border border-slate-800 rounded-xl p-5 flex flex-col justify-between print-surface">
          <div>
            <div className="flex items-baseline justify-between border-b border-slate-800/80 pb-3 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Stage 2 · Grounded PubMed Literature
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Fetched directly from NCBI E-Utilities (esearch + esummary).
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {articles.length} Records
              </span>
            </div>

            {articles.length === 0 ? (
              <p className="text-xs text-slate-400 py-6">
                No PubMed payload fetched yet. Trigger{" "}
                <strong className="text-slate-200">Run Live RCA Swarm</strong>{" "}
                above to execute live literature retrieval.
              </p>
            ) : (
              <ul className="divide-y divide-slate-800/80">
                {articles.map((art) => {
                  const isCited = citedSet.has(art.pmid);
                  return (
                    <li key={art.pmid} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2 text-xs font-mono">
                        <a
                          href={art.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-cyan-400 hover:text-cyan-300 hover:underline inline-flex items-center gap-1 font-semibold"
                        >
                          PMID {art.pmid}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <span
                          className={
                            isCited ? "text-emerald-400" : "text-slate-500"
                          }
                        >
                          {isCited ? "✔ CITED & VERIFIED" : "RETRIEVED"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-200 mt-1 leading-relaxed">
                        {art.title}
                      </p>
                      <div className="text-[11px] font-mono text-slate-500 mt-1">
                        {art.journal} · {art.pubdate}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Stage 3: Mechanistic Root Cause & Wet-Lab CAPA + HITL Signatures */}
        <div className="lg:col-span-7 bg-[#0B0F17] border border-slate-800 rounded-xl p-5 flex flex-col justify-between print-surface">
          <div className="space-y-5">
            <div className="flex items-baseline justify-between border-b border-slate-800/80 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Stage 3 · Mechanistic Root Cause &amp; Wet-Lab CAPA
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Synthesized from leave-one-out SPC telemetry and verified PubMed citations.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400">
                Target: {report?.deviating_lot_id ?? spc.primaryExcursion?.lot_id ?? "ALL LOTS"}
              </span>
            </div>

            {!report ? (
              <p className="text-xs text-slate-400 py-6">
                Awaiting live Gemini synthesis. When run, Stage 3 pairs the Stage 1 OOT deviations with Stage 2 peer-reviewed literature and outputs 3 traceable wet-lab CAPA actions.
              </p>
            ) : (
              <>
                <div>
                  <h3 className="text-xs font-mono font-semibold text-cyan-400 mb-1.5">
                    Mechanistic Root-Cause Hypothesis ({report.deviating_lot_id})
                  </h3>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {report.mechanistic_root_cause}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-800/80">
                  <h3 className="text-xs font-mono font-semibold text-emerald-400 mb-2.5">
                    Recommended Wet-Lab CAPA Protocols (HITL Review)
                  </h3>
                  <ol className="list-decimal list-inside space-y-2.5 text-sm text-slate-300 leading-relaxed">
                    {report.recommended_capa_actions.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                </div>
              </>
            )}
          </div>

          {/* ALCOA+ Human-in-the-Loop QA/MSAT Signature Block */}
          <div className="mt-6 pt-4 border-t border-slate-800/80">
            <div className="text-xs font-mono text-amber-300 mb-4">
              ALCOA+ Attestation · Human-in-the-Loop (HITL) MSAT &amp; QA Sign-Off Required
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <div className="border-b border-slate-600 h-7" />
                <p className="text-xs text-slate-400 mt-1.5">
                  MSAT / Bioprocess Lead Signature &amp; UTC Date
                </p>
              </div>
              <div>
                <div className="border-b border-slate-600 h-7" />
                <p className="text-xs text-slate-400 mt-1.5">
                  Quality Assurance (QA) Reviewer Signature &amp; UTC Date
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Critic Gate Audit JSON */}
      {rcaResult && (
        <details className="no-print bg-[#0B0F17] border border-slate-800 rounded-xl p-4">
          <summary className="cursor-pointer text-xs font-mono text-slate-300 hover:text-white select-none">
            Inspect Stage 4 Critic Gate Audit Payload (JSON)
          </summary>
          <pre className="mt-3 p-4 rounded-lg bg-[#07090E] border border-slate-800 text-xs font-mono text-cyan-300 overflow-x-auto tabular-nums">
            {JSON.stringify(rcaResult.stage3_4_report, null, 2)}
          </pre>
        </details>
      )}
    </section>
  );
}
