# CAR-T Bioprocess RCA Agent Swarm

Human-gated 4-agent Root Cause Analysis (RCA) workflow for cGMP autologous CAR-T
manufacturing, built in Google AI Studio under the
`CAR-T-Bioprocess-RCA-Agent` project. Models draft and explain, deterministic
code verifies, and nothing is approved without human MSAT/QA sign-off — the
report stays unsigned until a person signs it.

It combines deterministic bioprocess outlier detection, live peer-reviewed
literature grounding via NCBI PubMed E-Utilities, and a deterministic citation
hallucination block (Critic Gate). No cited PMID may come from memory — every
citation must exist in the fetched NCBI payload, or the gate fails.

> ## Status — read this first (honest labels)
>
> - **Portfolio-grade proof-of-concept. NOT validated production software,
>   NOT a QMS, NOT connected to any plant or client system.**
> - All telemetry in this repo is **synthetic sample data** (the LOT-009
>   sample dataset). **No client, no revenue, no production use.**
> - **HITL sign-off is PENDING.** Every report ships UNSIGNED; MSAT and QA
>   sign-off is required before any use, and no sign-off has been given.
> - Flagship upgrade completed **Dec 27, 2026**: one consistent
>   leave-one-out z-score frame in both implementations (see below),
>   dynamic Stage 3 synthesis (no hardcoded lot narrative), all flagged
>   lots flow through the pipeline (no first-lot truncation), a named-human
>   sign-off gate (`python/gate.py`), 22 tests + 11 golden eval cases, and
>   CI (ruff / bandit / pytest / eval / `tsc --noEmit`).

## Sample Output

![LOT-009 deviation report — Stage 3 mechanistic RCA, wet-lab CAPAs, and ALCOA+ HITL sign-off](docs/sample-output.png)

*Verified live run, Dec 8, 2026 — LOT-009, Critic Gate PASS_VERIFIED, 4/4 cited PMIDs, 0 hallucinations. Full report: [docs/car-t-deviation-report-DEV-CART-2026-Q4-LOT-009.pdf](docs/car-t-deviation-report-DEV-CART-2026-Q4-LOT-009.pdf). Run record: [docs/verified-run-2026-12-08.md](docs/verified-run-2026-12-08.md). (This page is a viewport capture starting at Stage 3; the Doc ID header and Critic Gate banner are not in this image. HITL MSAT & QA sign-off still required — unsigned.)*

## The 4 agents

1. **Computational Analysis** — leave-one-out (LOO) z-scores
   `z = (x − μ_LOO) / σ_LOO`, where μ and σ are the mean and population SD
   of the *other* lots, across Day 7 VCD, Viability, Lactate, Osmolality,
   and Fold Expansion. Flags lots with `|z| ≥ 2.0` as Out-of-Trend (OOT).
   **One consistent method, stated on every run** — this is the frame both
   implementations have used since the Dec 27, 2026 flagship upgrade
   (before it, the Build app reported full-population z, +2.97 for
   LOT-009 lactate, alongside baseline-excluded chart limits; on the LOO
   frame LOT-009 lactate is +20.81).
2. **Literature & Grounding** — live NCBI PubMed E-Utilities (`esearch` +
   `esummary`) for peer-reviewed T-cell metabolic papers.
3. **Hypothesis & CAPA Synthesizer** — cross-references OOT telemetry against
   retrieved abstracts, proposes one mechanistic root cause plus wet-lab CAPAs.
   Output is a `VerifiedRCAReport` JSON object.
4. **Verification & Critic Gate** — deterministic audit: 100% of cited PMIDs
   must exist in the fetched payload before HITL QA sign-off. A fake or
   missing PMID fails the gate by design.

**All flagged lots flow through.** Stage 1 → synthesis → report carries
every flagged lot (the pre-upgrade server truncated this to
`flagged_lots[0]`). Doc IDs derive from the flagged lots: one lot →
`DEV-…-<LOT>`, none → `DEV-…-IN-CONTROL`, several → `DEV-…-MULTI-<n>-LOTS`.

## Python / SciPy implementation

[`python/`](python/) contains a Python/SciPy implementation of the same
four-stage swarm ([`python/bio_agent_swarm.py`](python/bio_agent_swarm.py)):
NumPy/SciPy leave-one-out z-score OOT detection, live NCBI PubMed
E-Utilities grounding, deterministic hypothesis/CAPA synthesis computed
from the actual Stage 1 results (Gemini prose enhancement optional,
env-gated), the same deterministic fail-closed Critic Gate, and a
named-human sign-off gate ([`python/gate.py`](python/gate.py)) — a report
can be signed only by a named MSAT/QA approver, only when the Critic Gate
passed, and a FAILED report can never be signed off.

Verified Dec 27, 2026: **22/22 tests pass** (`python/tests/`), **golden
eval 11/11** (`python/eval/` — including traps: fabricated PMID blocked,
zero-citation fail-closed, capability narrative checked against a
different flagged lot, sign-off refused on a gate-failed report, and an
independent recomputation of every z-score). Sample outputs in
`python/output/` were regenerated with the fixed code against the
recorded Dec 8, 2026 PubMed fixture (labeled as fixture runs, not live
fetches). See [`python/README.md`](python/README.md) for detail.

## Links

- AI Studio project: `CAR-T-Bioprocess-RCA-Agent`
  (Project ID `gen-lang-client-0043674623`)
- Playground prompt (this repo's draft, saved Dec 8, 2026):
  https://aistudio.google.com/prompts/1A8nAB8RER50pzbMvO4Ift2si5QdgTM-p
- Build app preview:
  https://aistudio.google.com/apps/d841e6fa-e81d-4345-85e3-9779bc6ec08a?showPreview=true
- Original History prompt:
  https://aistudio.google.com/prompts/1uBVH63S8d2RJ4YDRDvAN8_HKa0U8aUw6
- A Lovable browser demo (synthetic cases, labeled SYNTHETIC DATA /
  BROWSER DEMO / NOT THE HOSTED APP) is staged but **not yet published —
  the Lovable workspace is out of credits** (checked Dec 27, 2026). The
  AI Studio preview above is the current live demo surface.

## Verified live run — Dec 8, 2026

See [docs/verified-run-2026-12-08.md](docs/verified-run-2026-12-08.md) for the
full record.

- **Critic Gate: PASS_VERIFIED — 4/4 cited PMIDs, 0 hallucinations.**
- Query: `(CAR-T OR T cell expansion) AND (lactate OR osmolality) AND
  (viability OR exhaustion)`
- Target lot **LOT-009**: lactate 3.40 g/L, osmolality 368 mOsm/kg,
  VCD 2.1×10⁶/mL, viability 76.4%, fold expansion 14.2x — OOT on all five
  (osmolality and fold expansion are documented reference values from the
  run record; the Python dataset carries the three recorded parameters
  per lot and does not invent the other two).
- Doc ID: `DEV-CART-2026-Q4-LOT-009`. Engine: gemini-4-hydrogen.
- HITL MSAT & QA sign-off still required (unsigned).

## Files in this repo

- `playground/car-t-rca-playground-prompt.md` — System Instructions, the three
  function declarations (`compute_bioreactor_zscores`,
  `search_pubmed_eutils`, `export_alcoa_deviation_pdf`), the
  `VerifiedRCAReport` JSON schema, and the 10-lot Day 7 default telemetry.
- `docs/verified-run-2026-12-08.md` — the verified live-run record: PMIDs,
  LOT-009 telemetry, mechanism, and CAPAs.
- `python/` — Python/SciPy implementation (`bio_agent_swarm.py`), sign-off
  gate (`gate.py`), tests (22), golden eval (11 cases), and generated
  deviation reports (fixture run + fake-PMID simulation).
- `server.ts`, `src/` — the AI Studio Build app (TypeScript/Express/React),
  on the same LOO frame since Dec 27, 2026.
- `.github/workflows/ci.yml` — CI: ruff, bandit, pytest, golden eval,
  `tsc --noEmit`.
- `README.md` — this file.

## What is NOT in this repo

- **Any API key.** Never commit API keys. The project-scoped Gemini key lives
  in AI Studio; using it in Playground requires billing setup, which is not
  enabled. The live runs here went through the Build preview, not the key —
  which is also why the project's Gemini API Logs show 0 logs.

## Known notes before a demo

- ~~The chart limits in the Build app use baseline-excluded stats while the
  reported Max OOT Z (+2.97σ) uses full-population stats.~~ **Fixed
  Dec 27, 2026:** both the Build app and the Python implementation now use
  the single leave-one-out frame for every reported z-score (LOT-009
  lactate +20.81σ in both). Chart ±2SD limits remain the in-spec
  baseline's limits and are labeled as chart limits, not z-scores.
- Run results live only in the Build preview's client-side state — navigating
  away resets it. Export the PDF (or save the run record) before leaving.
- Gemini intermittently returns 503 overload on Stage 2; retry the run.
