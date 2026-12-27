# CAR-T Bioprocess & Cell Therapy RCA Agent Swarm — Python / SciPy

A Python/SciPy implementation of the four-agent root-cause-analysis swarm for
autologous CAR-T out-of-trend (OOT) lot deviations. It mirrors the verified
TypeScript implementation in the public repo
[github.com/willpay868-dev/car-t-bioprocess-rca-agent](https://github.com/willpay868-dev/car-t-bioprocess-rca-agent)
(AI Studio Build app, Gemini 4) so the same pipeline exists in the
Python/SciPy stack: statistical OOT detection, live literature grounding,
hypothesis/CAPA synthesis, and a deterministic fail-closed citation gate.

**Honest status:** open-source **proof-of-concept** on **sample telemetry**.
Not validated production software. Every generated report is a draft
requiring **mandatory QA Human-in-the-Loop (HITL) sign-off** (the sign-off
block ships unsigned) before any use.

## Pipeline

1. **Computational OOT detection** — NumPy/SciPy z-scores over Day 7
   telemetry (VCD, viability, lactate; code accepts osmolality and fold
   expansion too — see dataset limitation below).
2. **Literature grounding** — live NCBI PubMed E-Utilities (`esearch` +
   `esummary`), query unchanged from the TypeScript swarm:
   `(CAR-T OR T cell expansion) AND (lactate OR osmolality) AND (viability OR exhaustion)`.
   Caller identified via `tool=car-t-rca-swarm`; email from the `NCBI_EMAIL`
   environment variable (placeholder default). NCBI rate limits respected.
3. **Hypothesis & CAPA synthesis** — deterministic template synthesis
   **computed from the Stage 1 results for whichever lots/parameters are
   actually flagged**, citing only PMIDs present in the fetched payload.
   Mechanism clauses are qualitative per parameter; every number (values,
   baseline means, z-scores, CAPA control limits) is taken from the
   computed `ParameterResult`s. *(Flagship fix, Dec 27, 2026: the earlier
   template hardcoded the LOT-009 narrative — 3.40 g/L / 368 mOsm/kg /
   14.2x and fixed CAPA thresholds — regardless of input. Removed;
   regression-tested in `tests/test_flagship_fixes.py`.)*
   Optional Gemini prose enhancement runs **only** if `GEMINI_API_KEY` is
   set in the environment (read from env, never stored; model overridable
   via `GEMINI_MODEL`). The pipeline runs fully without it, and the
   enhancement cannot change the cited-PMID list.
4. **Critic Gate** — deterministic, **fail-closed**. Every PMID cited in the
   report must exist in the fetched PubMed payload; any absent citation (or
   zero citations) → verdict `FAILED`, missing PMIDs listed, report never
   presented as verified. The gate verifies citation *existence*, not
   relevance — relevance is judged by human QA at HITL sign-off.
5. **Sign-off gate** (`gate.py`) — a report may be signed off only by a
   **named human** in a named role (MSAT or QA), only when the Critic
   Gate passed; both roles must sign before the status becomes
   `approved`. A FAILED report is `blocked` and can never be signed off.
   Block reasons are named: `critic_gate_not_passed`,
   `missing_approver_name`, `invalid_role`, `role_already_signed`.
   **The shipped sample reports are UNSIGNED** — sign-off is PENDING.

## Z-score method — one frame, both implementations

**Leave-one-out baseline:** each lot's z-score is computed against the mean
and population SD (ddof=0) of the *other* lots — the reference population
excluding the lot under test. |z| ≥ 2 flags out-of-trend.

The TypeScript Build app originally mixed two frames: chart control limits
used baseline-excluded statistics while the reported z used full-population
statistics, giving LOT-009 lactate z = +2.97. The Python implementation
always used **one consistent method**, so LOT-009 lactate z ≈ **+20.81**
(baseline mean 1.111 g/L, SD 0.110 g/L). In the Dec 27, 2026 flagship
upgrade the TypeScript app was brought onto the same LOO frame (verified:
its client now reports LOT-009 lactate z = +20.81, VCD −15.69,
viability −22.17 — identical to this implementation), and the eval's
`frame_consistency_loo` case recomputes every z-score with an independent
implementation to keep it that way.

## Dataset limitation (stated plainly)

The verified default dataset is 10 lots × 3 parameters (Day 7 VCD /
viability / lactate) from the verified Dec 8, 2026 run. Per-lot osmolality
and fold-expansion values were never recorded in the source docs, so they
are **not invented here**: the code accepts all five parameters, ships the
verified three-parameter dataset as default, and carries LOT-009's
documented osmolality (368 mOsm/kg, baseline mean 301.89, 2SD upper limit
308.78) and fold expansion (14.2x, baseline mean 43.01x) as reference
values in the report only. LOT-009 is OOT on VCD, viability, and lactate
under the leave-one-out method.

## How to run

Requires Python 3.12 with `numpy`, `scipy`, `requests` (no other deps; PDF
export is skipped — neither reportlab nor fpdf2 is required or installed).

```bash
# Full live pipeline (fetches PubMed live; writes JSON + Markdown to output/)
python3 bio_agent_swarm.py

# Prove the Critic Gate blocks a fabricated citation (verdict must be FAILED)
python3 bio_agent_swarm.py --simulate-fake-pmid

# Offline verification against the recorded Dec 8, 2026 payload
python3 bio_agent_swarm.py --offline-fixture tests/fixture_pubmed.json

# Tests (22: engine, dynamic-synthesis fixes, sign-off gate)
python3 -m pytest tests -q        # or: python3 -m unittest discover -s tests -v

# Golden eval (11 cases: pipeline, gates, sign-off, frame consistency)
python3 eval/run_eval.py
```

Output: ALCOA+-structured deviation report (Doc ID
`DEV-CART-2026-Q4-LOT-009`) as JSON + Markdown in `output/`, with
telemetry/z-scores, cited PMIDs with titles/journals, CAPAs, gate verdict,
and an unsigned HITL MSAT/QA sign-off block. Exit code 0 only on
`PASS_VERIFIED`.

Optional environment variables: `NCBI_EMAIL` (caller identification for
NCBI), `GEMINI_API_KEY` + `GEMINI_MODEL` (optional Stage 3 prose
enhancement). No secrets are stored in this codebase.

## Relationship to the public TypeScript repo

The public repo is the AI Studio Build app (TypeScript/Express, Gemini 4
Hydrogen) with verified live runs on Dec 8, 2026 (Critic Gate
`PASS_VERIFIED`, 4/4 PMIDs). This Python/SciPy implementation is a local
rebuild of the same four-stage design with two deliberate changes: the
single consistent leave-one-out z-score method, and deterministic template
synthesis as the default Stage 3 (Gemini optional) so the full pipeline —
including the fail-closed gate — runs and is testable offline. As of the
Dec 27, 2026 flagship upgrade, the TypeScript app uses the same LOO frame
and passes **all** flagged lots through Stage 1 → synthesis → report (the
earlier `flagged_lots[0]` truncation is fixed in `server.ts`,
`src/utils/spc.ts`, `src/types.ts`, `src/components/RcaReportSection.tsx`;
verified with `tsc --noEmit` and a production build).
