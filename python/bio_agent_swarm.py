#!/usr/bin/env python3
"""
CAR-T Bioprocess & Cell Therapy RCA Agent Swarm — Python / SciPy implementation.

Open-source proof-of-concept. NOT validated production software. Sample
telemetry only. Every report requires mandatory QA Human-in-the-Loop (HITL)
sign-off before any use.

Four stages, mirroring the verified TypeScript swarm
(github.com/willpay868-dev/car-t-bioprocess-rca-agent):

  Stage 1  Computational OOT detection (NumPy / SciPy z-scores).
  Stage 2  Literature grounding via live NCBI PubMed E-Utilities.
  Stage 3  Hypothesis & CAPA synthesis (deterministic template by default;
           optional Gemini enhancement only if GEMINI_API_KEY is set in the
           environment — the key is read from the environment, never stored).
  Stage 4  Critic Gate: deterministic, fail-closed citation verification.
           Every PMID cited in the report must exist in the fetched PubMed
           payload. Any absent citation (or zero citations) => FAILED, the
           missing PMIDs are listed, and the report is never presented as
           verified.

Z-SCORE METHOD (deliberate fix vs. the TypeScript version):
  Leave-one-out (LOO) baseline. Each lot's z-score is computed against the
  mean and population SD (ddof=0) of the OTHER lots — the reference
  population excluding the lot under test. |z| >= 2 flags out-of-trend.
  The TypeScript Build app mixed two frames (chart limits from
  baseline-excluded stats, reported z from full-population stats, giving
  LOT-009 lactate z = +2.97). This implementation uses ONE method
  everywhere: LOO, so LOT-009 lactate z ~= +20.8 (baseline mean 1.111 g/L,
  SD 0.110 g/L). The difference is intentional and documented.
  (The TypeScript app was brought onto the same LOO frame in the
  Dec 27, 2026 flagship upgrade — see README.)

STAGE 3 SYNTHESIS (flagship fix, Dec 27, 2026):
  The mechanism and CAPA text is computed from the actual Stage 1 results
  for whichever lots/parameters are flagged. The pre-flagship template
  hardcoded the LOT-009 narrative (3.40 g/L / 368 mOsm/kg / 14.2x and
  fixed CAPA thresholds) regardless of input; that hardcoding is removed.
  LOT-009's documented osmolality / fold-expansion reference values are
  quoted only when LOT-009 is actually flagged, and always labeled
  reference-only.

DATASET LIMITATION:
  The verified default dataset carries three parameters per lot (Day 7 VCD,
  viability, lactate) for 10 lots. Per-lot osmolality and fold-expansion
  values were never recorded in the source docs, so they are NOT invented
  here. The code accepts all five parameters; LOT-009's documented
  osmolality (368 mOsm/kg) and fold expansion (14.2x) are carried as
  reference values in the report only.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import requests
from scipy import stats

DOC_ID = "DEV-CART-2026-Q4-LOT-009"
PUBMED_QUERY = (
    "(CAR-T OR T cell expansion) AND (lactate OR osmolality) "
    "AND (viability OR exhaustion)"
)
OOT_Z_THRESHOLD = 2.0
FAKE_PMID = "99999999"  # injected only by --simulate-fake-pmid

# ---------------------------------------------------------------------------
# Verified default dataset — Day 7 telemetry, 10 lots.
# (VCD x10^6 cells/mL / viability % / lactate g/L), from the verified
# Dec 8, 2026 run record. Osmolality / fold-expansion per-lot values do not
# exist in the source docs and are therefore None, not invented.
# ---------------------------------------------------------------------------
PARAMETERS = {
    "vcd": {"label": "Day 7 VCD", "unit": "x10^6 cells/mL"},
    "viability": {"label": "Viability", "unit": "%"},
    "lactate": {"label": "Lactate", "unit": "g/L"},
    "osmolality": {"label": "Osmolality", "unit": "mOsm/kg"},
    "fold_expansion": {"label": "Fold expansion", "unit": "x"},
}

DEFAULT_TELEMETRY = [
    {"lot": "LOT-001", "vcd": 4.8, "viability": 94.2, "lactate": 1.10,
     "osmolality": None, "fold_expansion": None},
    {"lot": "LOT-002", "vcd": 5.1, "viability": 95.0, "lactate": 1.00,
     "osmolality": None, "fold_expansion": None},
    {"lot": "LOT-003", "vcd": 4.6, "viability": 93.1, "lactate": 1.20,
     "osmolality": None, "fold_expansion": None},
    {"lot": "LOT-004", "vcd": 5.0, "viability": 94.8, "lactate": 1.10,
     "osmolality": None, "fold_expansion": None},
    {"lot": "LOT-005", "vcd": 4.9, "viability": 93.9, "lactate": 1.30,
     "osmolality": None, "fold_expansion": None},
    {"lot": "LOT-006", "vcd": 5.2, "viability": 95.4, "lactate": 0.90,
     "osmolality": None, "fold_expansion": None},
    {"lot": "LOT-007", "vcd": 4.7, "viability": 92.8, "lactate": 1.20,
     "osmolality": None, "fold_expansion": None},
    {"lot": "LOT-008", "vcd": 5.0, "viability": 94.5, "lactate": 1.10,
     "osmolality": None, "fold_expansion": None},
    {"lot": "LOT-009", "vcd": 2.1, "viability": 76.4, "lactate": 3.40,
     "osmolality": None, "fold_expansion": None},
    {"lot": "LOT-010", "vcd": 4.9, "viability": 94.1, "lactate": 1.10,
     "osmolality": None, "fold_expansion": None},
]

# Documented LOT-009 reference values (verified-run record). Reference only:
# no per-lot baseline series exists, so no z-score is computed for these.
LOT009_REFERENCE = {
    "osmolality": {"value": 368, "unit": "mOsm/kg",
                   "baseline_mean": 301.89, "upper_2sd_limit": 308.78},
    "fold_expansion": {"value": 14.2, "unit": "x", "baseline_mean": 43.01},
}


# ---------------------------------------------------------------------------
# Stage 1 — Computational OOT detection (leave-one-out z-scores)
# ---------------------------------------------------------------------------
@dataclass
class ParameterResult:
    parameter: str
    value: float
    baseline_mean: float
    baseline_sd: float
    z: float
    p_two_tailed: float
    oot: bool


@dataclass
class LotResult:
    lot: str
    parameters: dict = field(default_factory=dict)

    @property
    def oot_parameters(self) -> list:
        return [p for p, r in self.parameters.items() if r.oot]


def loo_zscores(telemetry: list) -> list:
    """Leave-one-out z-scores per parameter.

    Each lot is scored against the mean / population SD (ddof=0) of the
    other lots with a recorded value for that parameter. Parameters with
    fewer than 3 recorded values, or zero baseline SD, are skipped.
    """
    results = {row["lot"]: LotResult(lot=row["lot"]) for row in telemetry}
    for param in PARAMETERS:
        recorded = [(row["lot"], float(row[param]))
                    for row in telemetry if row.get(param) is not None]
        if len(recorded) < 3:
            continue
        values = np.array([v for _, v in recorded], dtype=float)
        for i, (lot, value) in enumerate(recorded):
            baseline = np.delete(values, i)  # reference pop. excl. this lot
            mean = float(np.mean(baseline))
            sd = float(np.std(baseline, ddof=0))
            if sd == 0:
                continue
            z = (value - mean) / sd
            results[lot].parameters[param] = ParameterResult(
                parameter=param,
                value=value,
                baseline_mean=mean,
                baseline_sd=sd,
                z=float(z),
                p_two_tailed=float(2 * stats.norm.sf(abs(z))),
                oot=abs(z) >= OOT_Z_THRESHOLD,
            )
    return [results[row["lot"]] for row in telemetry]


# ---------------------------------------------------------------------------
# Stage 2 — Literature grounding via NCBI PubMed E-Utilities
# ---------------------------------------------------------------------------
EUTILS_BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"


def fetch_pubmed(query: str = PUBMED_QUERY, retmax: int = 5,
                 session: requests.Session | None = None) -> list:
    """esearch + esummary against live NCBI E-Utilities.

    tool/email params identify the caller per NCBI policy; email comes from
    the NCBI_EMAIL environment variable with a placeholder default. Calls
    are spaced to respect NCBI's rate limit (<=3 req/s without an API key).
    Returns [{pmid, title, journal, pubdate}, ...] in esearch order.
    """
    sess = session or requests.Session()
    common = {
        "tool": "car-t-rca-swarm",
        "email": os.environ.get("NCBI_EMAIL", "car-t-rca-swarm@example.com"),
    }

    def get(endpoint, params):
        last_exc = None
        for attempt in range(3):  # transient network/proxy failures retry
            try:
                resp = sess.get(f"{EUTILS_BASE}/{endpoint}",
                                params=params, timeout=30)
                resp.raise_for_status()
                return resp
            except requests.RequestException as exc:
                last_exc = exc
                time.sleep(1.0 * (attempt + 1))
        raise last_exc

    r = get("esearch.fcgi",
            {**common, "db": "pubmed", "term": query,
             "retmax": retmax, "retmode": "json"})
    pmids = r.json()["esearchresult"]["idlist"]
    if not pmids:
        return []
    time.sleep(0.34)  # NCBI rate-limit courtesy
    r = get("esummary.fcgi",
            {**common, "db": "pubmed",
             "id": ",".join(pmids), "retmode": "json"})
    summary = r.json()["result"]
    records = []
    for pmid in pmids:
        rec = summary.get(pmid, {})
        records.append({
            "pmid": str(pmid),
            "title": rec.get("title", "").strip(),
            "journal": rec.get("fulljournalname") or rec.get("source", ""),
            "pubdate": rec.get("pubdate", ""),
        })
    return records


def load_fixture(path: Path) -> list:
    """Recorded PubMed payload for offline verification (clearly labeled)."""
    data = json.loads(path.read_text())
    return data["records"]


# ---------------------------------------------------------------------------
# Stage 3 — Hypothesis & CAPA synthesis
# ---------------------------------------------------------------------------
# Qualitative mechanism clause per parameter. Every NUMBER in the synthesis
# comes from the Stage 1 ParameterResult values for the lots actually
# flagged; no lot-specific value is hardcoded here (flagship fix,
# Dec 27, 2026 — the pre-flagship template hardcoded the LOT-009 narrative
# and fixed CAPA thresholds regardless of input).
PARAMETER_MECHANISM = {
    "lactate": (
        "Elevated extracellular lactate acidifies the culture milieu and "
        "suppresses T-cell proliferation and effector function"
    ),
    "osmolality": (
        "Hyperosmolality imposes osmotic stress that impairs T-cell "
        "survival, function, and expansion"
    ),
    "viability": (
        "The viability loss is consistent with stress-induced cell death "
        "accumulating during expansion"
    ),
    "vcd": (
        "The depressed viable cell density indicates arrested or lost "
        "expansion over the culture period"
    ),
    "fold_expansion": (
        "The reduced fold expansion confirms the growth shortfall across "
        "the full culture period"
    ),
}


def _worst_result(oot_lots: list, param: str):
    """The flagged ParameterResult for param with the largest |z|."""
    best = None
    for lot in oot_lots:
        r = lot.parameters.get(param)
        if r is not None and r.oot and (best is None or abs(r.z) > abs(best.z)):
            best = r
    return best


def _capa_for_param(param: str, r, cite) -> str:
    """Parameter-keyed CAPA with limits computed from the baseline stats."""
    meta = PARAMETERS[param]
    upper = r.baseline_mean + 2 * r.baseline_sd
    lower = r.baseline_mean - 2 * r.baseline_sd
    if param == "lactate":
        return (
            "Metabolite-triggered media exchange / perfusion: automated "
            "50% media exchange on Day 4-5 whenever lactate approaches "
            f"the computed baseline 2SD upper limit ({upper:.2f} "
            f"{meta['unit']}), so lactate is held in control before it "
            "compounds." + cite(0, 1)
        )
    if param == "osmolality":
        return (
            "Cap cumulative base dosing and transition pH control to CO2 "
            "sparge modulation; hold osmolality inside the computed "
            f"baseline 2SD range ({lower:.0f}-{upper:.0f} {meta['unit']})."
            + cite(2)
        )
    if param == "vcd":
        return (
            "Small-scale DoE of activation/signaling reagents and "
            "metabolic supplementation to restore Day 7 VCD above the "
            f"computed baseline 2SD lower limit ({lower:.2f} "
            f"{meta['unit']})." + cite(1, 3)
        )
    if param == "viability":
        return (
            "Audit and standardize closed-system bioreactor automation: "
            "pH control loops, base-addition deadbands, and gas/"
            "evaporation management, to restore viability above the "
            f"computed baseline 2SD lower limit ({lower:.1f} "
            f"{meta['unit']})." + cite(3)
        )
    if param == "fold_expansion":
        return (
            "Review seeding density and feed strategy (continuous "
            "low-rate feeding instead of bolus additions) to restore "
            "fold expansion above the computed baseline 2SD lower limit "
            f"({lower:.1f} {meta['unit']})." + cite(1, 3)
        )
    return ""


def synthesize(oot_lots: list, records: list,
               simulate_fake_pmid: bool = False) -> dict:
    """Deterministic template synthesis, computed from Stage 1 results.

    Cites only PMIDs present in the fetched payload (up to 4, mirroring the
    TypeScript swarm; any remainder is reported as retrieved-not-cited).
    Citation relevance is a human QA judgment — the Critic Gate verifies
    existence in the payload, not relevance.
    """
    cited = [r["pmid"] for r in records[:4]]
    if simulate_fake_pmid:
        cited = cited + [FAKE_PMID]

    def cite(*idx):
        picked = [cited[i] for i in idx if i < len(cited)]
        return f" (PMID {', '.join(picked)})" if picked else ""

    findings = []
    for lot in oot_lots:
        for param in lot.oot_parameters:
            r = lot.parameters[param]
            meta = PARAMETERS[param]
            findings.append(
                f"{lot.lot} {meta['label']} = {r.value:g} {meta['unit']} "
                f"vs leave-one-out baseline mean {r.baseline_mean:.3f} "
                f"(SD {r.baseline_sd:.3f}), z = {r.z:+.2f} — OUT OF TREND."
            )

    if not oot_lots:
        return {
            "findings": findings,
            "mechanism": (
                "No out-of-trend parameters were detected on the recorded "
                "telemetry: every lot sits within |z| < 2.0 of its "
                "leave-one-out baseline on every recorded parameter. The "
                "process appears in a state of control for this dataset; "
                "no root-cause mechanism is proposed."
            ),
            "capas": [
                "Continue routine in-process monitoring on the recorded "
                "parameters; no corrective action is indicated by this "
                "dataset.",
                "Keep the leave-one-out OOT screen running per lot so a "
                "future excursion is caught at the first flagged "
                "parameter.",
            ],
            "cited_pmids": cited,
            "synthesis_engine": "deterministic-template",
        }

    lot_ids = [lot.lot for lot in oot_lots]
    oot_params = []
    for lot in oot_lots:
        for param in lot.oot_parameters:
            if param not in oot_params:
                oot_params.append(param)

    clauses = []
    for param in oot_params:
        r = _worst_result(oot_lots, param)
        meta = PARAMETERS[param]
        clauses.append(
            f"{meta['label']} reached {r.value:g} {meta['unit']} "
            f"(leave-one-out baseline mean {r.baseline_mean:.3f}, "
            f"z = {r.z:+.2f}): {PARAMETER_MECHANISM[param]}."
        )
    mechanism = (
        f"Out-of-trend excursion in {', '.join(lot_ids)}. "
        + " ".join(clauses)
        + f"{cite(0, 1)} Likely contributors include uncompensated base "
        "addition, feed imbalance, or evaporation compounding any "
        f"osmotic excursion.{cite(2)} Process variability across "
        "expansion workflows can further compromise consistent quality "
        f"and yield.{cite(3)}"
    )
    if "LOT-009" in lot_ids:
        ref = LOT009_REFERENCE
        mechanism += (
            " Documented LOT-009 reference values (reference only — no "
            "per-lot baseline series exists, so no z-score is computed "
            f"for them): osmolality {ref['osmolality']['value']} "
            f"{ref['osmolality']['unit']} vs baseline mean "
            f"{ref['osmolality']['baseline_mean']}; fold expansion "
            f"{ref['fold_expansion']['value']}"
            f"{ref['fold_expansion']['unit']} vs baseline mean "
            f"{ref['fold_expansion']['baseline_mean']}x."
        )

    capas = [_capa_for_param(param, _worst_result(oot_lots, param), cite)
             for param in oot_params]

    return {
        "findings": findings,
        "mechanism": mechanism,
        "capas": capas,
        "cited_pmids": cited,
        "synthesis_engine": "deterministic-template",
    }


def maybe_gemini_enhance(synthesis: dict, records: list) -> dict:
    """Optional Gemini rewrite of the mechanism prose.

    Runs ONLY if GEMINI_API_KEY is set in the environment. The key is read
    from the environment at call time and never stored or logged. Any
    failure falls back to the deterministic template. Citations are not
    touched: the cited-PMID list is unchanged, so the Critic Gate verdict
    cannot be affected by this step.
    """
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        return synthesis
    model = os.environ.get("GEMINI_MODEL", "gemini-4-hydrogen")
    prompt = (
        "Rewrite this CAR-T bioprocess root-cause mechanism paragraph for "
        "clarity. Keep every number and every (PMID ...) citation exactly "
        "as written. Do not add citations.\n\n" + synthesis["mechanism"]
    )
    try:
        r = requests.post(
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent",
            headers={"x-goog-api-key": api_key},
            json={"contents": [{"parts": [{"text": prompt}]}]},
            timeout=60,
        )
        r.raise_for_status()
        text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        if text.strip():
            synthesis = {**synthesis, "mechanism": text.strip(),
                         "synthesis_engine": f"gemini:{model} (template fallback armed)"}
    except Exception as exc:  # fail safe to the deterministic template
        synthesis = {**synthesis,
                     "synthesis_engine": f"deterministic-template "
                                         f"(Gemini enhancement failed: {type(exc).__name__})"}
    return synthesis


# ---------------------------------------------------------------------------
# Stage 4 — Critic Gate (deterministic, fail-closed)
# ---------------------------------------------------------------------------
def critic_gate(cited_pmids: list, records: list) -> dict:
    fetched = {r["pmid"] for r in records}
    missing = [p for p in cited_pmids if p not in fetched]
    passed = bool(cited_pmids) and not missing
    return {
        "verdict": "PASS_VERIFIED" if passed else "FAILED",
        "cited_pmids": cited_pmids,
        "verified_count": len(cited_pmids) - len(missing),
        "cited_count": len(cited_pmids),
        "ungrounded_pmids_blocked": missing,
        "hallucinations": len(missing),
        "rule": "Every cited PMID must exist in the fetched PubMed payload; "
                "zero citations or any absent PMID => FAILED (fail-closed). "
                "The gate checks citation existence, not relevance; "
                "relevance is judged by human QA at HITL sign-off.",
    }


# ---------------------------------------------------------------------------
# Report assembly (ALCOA+-structured, unsigned HITL sign-off)
# ---------------------------------------------------------------------------
def derive_doc_id(oot_lots: list) -> str:
    """Document ID derived from the lots actually flagged.

    One flagged lot -> DEV-CART-2026-Q4-<LOT>; none -> ...-IN-CONTROL;
    several -> DEV-CART-2026-Q4-MULTI-<n>-LOTS. (Pre-flagship, the LOT-009
    doc ID was emitted unconditionally.)
    """
    if not oot_lots:
        return "DEV-CART-2026-Q4-IN-CONTROL"
    if len(oot_lots) == 1:
        return f"DEV-CART-2026-Q4-{oot_lots[0].lot}"
    return f"DEV-CART-2026-Q4-MULTI-{len(oot_lots)}-LOTS"


def build_report(telemetry, lot_results, records, synthesis, gate,
                 literature_source: str, doc_id: str | None = None) -> dict:
    oot_lots = [lr for lr in lot_results if lr.oot_parameters]
    if doc_id is None:
        doc_id = derive_doc_id(oot_lots)
    return {
        "doc_id": doc_id,
        "title": "CAR-T Bioprocess Deviation Report — OOT Investigation (DRAFT)",
        "status": "DRAFT — proof-of-concept output on sample telemetry; "
                  "not validated production software; mandatory QA "
                  "Human-in-the-Loop sign-off required (unsigned).",
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "alcoa_plus": {
            "attributable": "Generated by bio_agent_swarm.py (Python/SciPy "
                            "proof-of-concept); synthesis engine: "
                            + synthesis["synthesis_engine"],
            "legible": "JSON + Markdown exports",
            "contemporaneous": "Timestamped at generation (generated_utc)",
            "original": "Sample/default telemetry embedded in source; "
                        "literature payload recorded in this report",
            "accurate": "Z-scores recomputed deterministically; citations "
                        "verified by fail-closed Critic Gate",
            "complete_enduring_available": "Saved to output/ as JSON + Markdown",
        },
        "z_score_method": "Leave-one-out baseline: each lot scored against "
                          "mean/population-SD (ddof=0) of the other lots; "
                          "|z| >= 2 = out-of-trend. One consistent method "
                          "(fixes the TypeScript version's dual-frame "
                          "full-population vs baseline-excluded mix).",
        "telemetry": telemetry,
        "lot009_reference_values": (
            LOT009_REFERENCE
            if any(lr.lot == "LOT-009" for lr in oot_lots) else None
        ),
        "dataset_limitation": "Per-lot osmolality and fold-expansion values "
                              "were not recorded in the source docs and are "
                              "not invented here; LOT-009 osmolality / fold "
                              "expansion are documented reference values only.",
        "stage1_oot_detection": [
            {
                "lot": lr.lot,
                "oot_parameters": lr.oot_parameters,
                "parameters": {
                    p: {"value": r.value, "baseline_mean": r.baseline_mean,
                        "baseline_sd": r.baseline_sd, "z": r.z,
                        "p_two_tailed": r.p_two_tailed, "oot": r.oot}
                    for p, r in lr.parameters.items()
                },
            }
            for lr in lot_results
        ],
        "oot_lots": [lr.lot for lr in oot_lots],
        "stage2_literature": {
            "source": literature_source,
            "query": PUBMED_QUERY,
            "retrieved": records,
            "retrieved_not_cited": [r["pmid"] for r in records
                                    if r["pmid"] not in synthesis["cited_pmids"]],
        },
        "stage3_synthesis": synthesis,
        "stage4_critic_gate": gate,
        "hitl_signoff": {
            "status": ("awaiting_signoff"
                       if gate["verdict"] == "PASS_VERIFIED" else "blocked"),
            "msat_reviewer": {"name": None, "signature": None, "date": None},
            "qa_reviewer": {"name": None, "signature": None, "date": None},
            "note": "UNSIGNED. No action may be taken on this draft until "
                    "MSAT and QA review and sign. Sign-off is applied only "
                    "through gate.approve_signoff (named approver, named "
                    "role); a FAILED Critic Gate report can never be "
                    "signed off.",
        },
    }


def render_markdown(report: dict) -> str:
    gate = report["stage4_critic_gate"]
    syn = report["stage3_synthesis"]
    lines = [
        f"# {report['title']}",
        "",
        f"- **Doc ID:** {report['doc_id']}",
        f"- **Generated (UTC):** {report['generated_utc']}",
        f"- **Status:** {report['status']}",
        f"- **Critic Gate:** **{gate['verdict']}** "
        f"({gate['verified_count']}/{gate['cited_count']} cited PMIDs verified"
        + (f"; blocked: {', '.join(gate['ungrounded_pmids_blocked'])}"
           if gate["ungrounded_pmids_blocked"] else "") + ")",
        "",
        "## Stage 1 — Computational OOT detection",
        "",
        f"Method: {report['z_score_method']}",
        "",
        "| Lot | Parameter | Value | Baseline mean | Baseline SD | z | OOT |",
        "|---|---|---|---|---|---|---|",
    ]
    for entry in report["stage1_oot_detection"]:
        for param, r in entry["parameters"].items():
            meta = PARAMETERS[param]
            lines.append(
                f"| {entry['lot']} | {meta['label']} | {r['value']:g} "
                f"{meta['unit']} | {r['baseline_mean']:.3f} | "
                f"{r['baseline_sd']:.3f} | {r['z']:+.2f} | "
                f"{'**YES**' if r['oot'] else 'no'} |"
            )
    limitation_line = f"Dataset limitation: {report['dataset_limitation']}"
    ref = report.get("lot009_reference_values")
    if ref:
        limitation_line += (
            f" LOT-009 reference osmolality {ref['osmolality']['value']} "
            f"mOsm/kg (baseline mean {ref['osmolality']['baseline_mean']}, "
            f"2SD upper limit {ref['osmolality']['upper_2sd_limit']}); "
            f"fold expansion {ref['fold_expansion']['value']}x "
            f"(baseline mean {ref['fold_expansion']['baseline_mean']}x)."
        )
    lines += [
        "",
        limitation_line,
        "",
        "## Stage 2 — Literature grounding (NCBI PubMed E-Utilities)",
        "",
        f"Source: {report['stage2_literature']['source']}",
        "",
        f"Query: `{report['stage2_literature']['query']}`",
        "",
    ]
    for rec in report["stage2_literature"]["retrieved"]:
        cited = rec["pmid"] in syn["cited_pmids"]
        lines.append(
            f"- PMID {rec['pmid']} — {rec['title']} "
            f"({rec['journal']}, {rec['pubdate']})"
            + (" — **cited**" if cited else " — retrieved, not cited")
        )
    lines += ["", "## Stage 3 — Hypothesis & CAPA synthesis", "",
              f"Synthesis engine: {syn['synthesis_engine']}", "",
              "### Findings", ""]
    lines += [f"- {f}" for f in syn["findings"]]
    lines += ["", "### Mechanism", "", syn["mechanism"], "", "### CAPAs", ""]
    lines += [f"{i}. {c}" for i, c in enumerate(syn["capas"], 1)]
    lines += [
        "", "## Stage 4 — Critic Gate", "",
        f"- Verdict: **{gate['verdict']}**",
        f"- Cited PMIDs: {', '.join(gate['cited_pmids']) or '(none)'}",
        f"- Ungrounded PMIDs blocked: "
        f"{', '.join(gate['ungrounded_pmids_blocked']) or 'none'}",
        f"- Rule: {gate['rule']}",
        "", "## ALCOA+ attestation", "",
    ]
    lines += [f"- **{k}:** {v}" for k, v in report["alcoa_plus"].items()]
    lines += [
        "", "## HITL sign-off (UNSIGNED)", "",
        "| Role | Name | Signature | Date |",
        "|---|---|---|---|",
        "| MSAT reviewer |  |  |  |",
        "| QA reviewer |  |  |  |",
        "",
        report["hitl_signoff"]["note"],
        "",
    ]
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Pipeline + CLI
# ---------------------------------------------------------------------------
def run_pipeline(simulate_fake_pmid: bool = False,
                 offline_fixture: Path | None = None,
                 output_dir: Path | None = None,
                 telemetry: list | None = None,
                 doc_id: str | None = None) -> dict:
    if telemetry is None:
        telemetry = DEFAULT_TELEMETRY
    lot_results = loo_zscores(telemetry)
    oot_lots = [lr for lr in lot_results if lr.oot_parameters]

    if offline_fixture is not None:
        records = load_fixture(offline_fixture)
        source = (f"RECORDED FIXTURE ({offline_fixture}) — offline "
                  "verification only, not a live NCBI fetch")
    else:
        records = fetch_pubmed()
        source = "Live NCBI PubMed E-Utilities (esearch + esummary)"

    synthesis = synthesize(oot_lots, records,
                           simulate_fake_pmid=simulate_fake_pmid)
    synthesis = maybe_gemini_enhance(synthesis, records)
    gate = critic_gate(synthesis["cited_pmids"], records)
    report = build_report(telemetry, lot_results, records, synthesis, gate,
                          literature_source=source, doc_id=doc_id)

    if output_dir is not None:
        output_dir.mkdir(parents=True, exist_ok=True)
        suffix = "-FAKE-PMID-SIMULATION" if simulate_fake_pmid else ""
        json_path = output_dir / f"deviation-report-{report['doc_id']}{suffix}.json"
        md_path = output_dir / f"deviation-report-{report['doc_id']}{suffix}.md"
        json_path.write_text(json.dumps(report, indent=2))
        md_path.write_text(render_markdown(report))
        report["_output_files"] = [str(json_path), str(md_path)]
    return report


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="CAR-T Bioprocess RCA Agent Swarm (Python/SciPy POC)")
    parser.add_argument("--simulate-fake-pmid", action="store_true",
                        help="Inject a fabricated citation to prove the "
                             "Critic Gate blocks it (verdict must be FAILED)")
    parser.add_argument("--offline-fixture", type=Path, default=None,
                        help="Use a recorded PubMed fixture instead of a "
                             "live NCBI fetch (offline verification only)")
    parser.add_argument("--output-dir", type=Path,
                        default=Path(__file__).parent / "output")
    args = parser.parse_args(argv)

    report = run_pipeline(simulate_fake_pmid=args.simulate_fake_pmid,
                          offline_fixture=args.offline_fixture,
                          output_dir=args.output_dir)
    gate = report["stage4_critic_gate"]
    print(f"Doc ID: {report['doc_id']}")
    print(f"OOT lots: {', '.join(report['oot_lots']) or 'none'}")
    for entry in report["stage1_oot_detection"]:
        if entry["oot_parameters"]:
            zs = ", ".join(
                f"{p} z={entry['parameters'][p]['z']:+.2f}"
                for p in entry["oot_parameters"])
            print(f"  {entry['lot']}: {zs}")
    print(f"Literature: {report['stage2_literature']['source']}")
    for rec in report["stage2_literature"]["retrieved"]:
        print(f"  PMID {rec['pmid']} — {rec['title']} ({rec['journal']})")
    print(f"Critic Gate: {gate['verdict']} "
          f"({gate['verified_count']}/{gate['cited_count']} verified"
          + (f"; blocked {gate['ungrounded_pmids_blocked']}"
             if gate["ungrounded_pmids_blocked"] else "") + ")")
    for path in report.get("_output_files", []):
        print(f"Wrote {path}")
    print("HITL MSAT/QA sign-off: UNSIGNED (mandatory before any use)")
    return 0 if gate["verdict"] == "PASS_VERIFIED" else 1


if __name__ == "__main__":
    sys.exit(main())
