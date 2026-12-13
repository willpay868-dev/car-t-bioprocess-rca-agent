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

## Sample Output

![LOT-009 deviation report — Stage 3 mechanistic RCA, wet-lab CAPAs, and ALCOA+ HITL sign-off](docs/sample-output.png)

*Verified live run, Dec 8, 2026 — LOT-009, Critic Gate PASS_VERIFIED, 4/4 cited PMIDs, 0 hallucinations. Full report: [docs/car-t-deviation-report-DEV-CART-2026-Q4-LOT-009.pdf](docs/car-t-deviation-report-DEV-CART-2026-Q4-LOT-009.pdf). Run record: [docs/verified-run-2026-12-08.md](docs/verified-run-2026-12-08.md). (This page is a viewport capture starting at Stage 3; the Doc ID header and Critic Gate banner are not in this image. HITL MSAT & QA sign-off still required — unsigned.)*

## The 4 agents

1. **Computational Analysis** — population z-scores `z = (x - μ) / σ` across
   Day 7 VCD, Viability, Lactate, Osmolality, and Fold Expansion. Flags lots
   with `|z| > 2.0` as Out-of-Trend (OOT). One consistent method, stated on
   every run: μ and σ on the full 10-lot population unless baseline-excluded
   stats are explicitly requested.
2. **Literature & Grounding** — live NCBI PubMed E-Utilities (`esearch` +
   `esummary`) for peer-reviewed T-cell metabolic papers.
3. **Hypothesis & CAPA Synthesizer** — cross-references OOT telemetry against
   retrieved abstracts, proposes one mechanistic root cause plus wet-lab CAPAs.
   Output is a `VerifiedRCAReport` JSON object.
4. **Verification & Critic Gate** — deterministic audit: 100% of cited PMIDs
   must exist in the fetched payload before HITL QA sign-off. A fake or
   missing PMID fails the gate by design.

## Python / SciPy implementation

[`python/`](python/) contains a Python/SciPy implementation of the same
four-stage swarm ([`python/bio_agent_swarm.py`](python/bio_agent_swarm.py)):
NumPy/SciPy z-score OOT detection, live NCBI PubMed E-Utilities grounding,
deterministic hypothesis/CAPA synthesis (Gemini prose enhancement optional,
env-gated), and the same deterministic fail-closed Critic Gate. It uses one
consistent leave-one-out baseline z-score method (each lot scored against
the other lots), so LOT-009 lactate z = +20.81 — see
[`python/README.md`](python/README.md) for why that differs from the Build
app's full-population +2.97. Verified Dec 11, 2026: 11/11 tests pass; live
run Critic Gate PASS_VERIFIED (4/4 cited PMIDs); `--simulate-fake-pmid` run
FAILED with the fabricated citation blocked, as designed. Sample telemetry;
mandatory QA HITL sign-off still required (unsigned).

## Links

- AI Studio project: `CAR-T-Bioprocess-RCA-Agent`
  (Project ID `gen-lang-client-0043674623`)
- Playground prompt (this repo's draft, saved Dec 8, 2026):
  https://aistudio.google.com/prompts/1A8nAB8RER50pzbMvO4Ift2si5QdgTM-p
- Build app preview:
  https://aistudio.google.com/apps/d841e6fa-e81d-4345-85e3-9779bc6ec08a?showPreview=true
- Original History prompt:
  https://aistudio.google.com/prompts/1uBVH63S8d2RJ4YDRDvAN8_HKa0U8aUw6

## Verified live run — Dec 8, 2026

See [docs/verified-run-2026-12-08.md](docs/verified-run-2026-12-08.md) for the
full record.

- **Critic Gate: PASS_VERIFIED — 4/4 cited PMIDs, 0 hallucinations.**
- Query: `(CAR-T OR T cell expansion) AND (lactate OR osmolality) AND
  (viability OR exhaustion)`
- Target lot **LOT-009**: lactate 3.40 g/L, osmolality 368 mOsm/kg,
  VCD 2.1×10⁶/mL, viability 76.4%, fold expansion 14.2x — OOT on all five.
- Doc ID: `DEV-CART-2026-Q4-LOT-009`. Engine: gemini-4-hydrogen.
- HITL MSAT & QA sign-off still required (unsigned).

## Files in this repo

- `playground/car-t-rca-playground-prompt.md` — System Instructions, the three
  function declarations (`compute_bioreactor_zscores`,
  `search_pubmed_eutils`, `export_alcoa_deviation_pdf`), the
  `VerifiedRCAReport` JSON schema, and the 10-lot Day 7 default telemetry.
- `docs/verified-run-2026-12-08.md` — the verified live-run record: PMIDs,
  LOT-009 telemetry, mechanism, and CAPAs.
- `python/` — Python/SciPy implementation (`bio_agent_swarm.py`), tests, and
  generated deviation reports (real run + fake-PMID simulation).
- `README.md` — this file.

## What is NOT in this repo

- **Any API key.** Never commit API keys. The project-scoped Gemini key lives
  in AI Studio; using it in Playground requires billing setup, which is not
  enabled. The live runs here went through the Build preview, not the key —
  which is also why the project's Gemini API Logs show 0 logs.

## Known notes before a demo

- The chart limits in the Build app use baseline-excluded stats while the
  reported Max OOT Z (+2.97σ) uses full-population stats. On baseline stats,
  LOT-009 lactate is +20.81σ. The Python implementation in `python/` uses
  one consistent leave-one-out baseline method throughout; the Build app
  display still mixes the two frames.
- Run results live only in the Build preview's client-side state — navigating
  away resets it. Export the PDF (or save the run record) before leaving.
- Gemini intermittently returns 503 overload on Stage 2; retry the run.
