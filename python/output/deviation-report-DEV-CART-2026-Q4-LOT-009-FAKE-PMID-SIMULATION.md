# CAR-T Bioprocess Deviation Report — OOT Investigation (DRAFT)

- **Doc ID:** DEV-CART-2026-Q4-LOT-009
- **Generated (UTC):** 2026-12-27T14:39:58.880995+00:00
- **Status:** DRAFT — proof-of-concept output on sample telemetry; not validated production software; mandatory QA Human-in-the-Loop sign-off required (unsigned).
- **Critic Gate:** **FAILED** (4/5 cited PMIDs verified; blocked: 99999999)

## Stage 1 — Computational OOT detection

Method: Leave-one-out baseline: each lot scored against mean/population-SD (ddof=0) of the other lots; |z| >= 2 = out-of-trend. One consistent method (fixes the TypeScript version's dual-frame full-population vs baseline-excluded mix).

| Lot | Parameter | Value | Baseline mean | Baseline SD | z | OOT |
|---|---|---|---|---|---|---|
| LOT-001 | Day 7 VCD | 4.8 x10^6 cells/mL | 4.611 | 0.905 | +0.21 | no |
| LOT-001 | Viability | 94.2 % | 92.222 | 5.651 | +0.35 | no |
| LOT-001 | Lactate | 1.1 g/L | 1.367 | 0.727 | -0.37 | no |
| LOT-002 | Day 7 VCD | 5.1 x10^6 cells/mL | 4.578 | 0.892 | +0.59 | no |
| LOT-002 | Viability | 95 % | 92.133 | 5.613 | +0.51 | no |
| LOT-002 | Lactate | 1 g/L | 1.378 | 0.722 | -0.52 | no |
| LOT-003 | Day 7 VCD | 4.6 x10^6 cells/mL | 4.633 | 0.907 | -0.04 | no |
| LOT-003 | Viability | 93.1 % | 92.344 | 5.681 | +0.13 | no |
| LOT-003 | Lactate | 1.2 g/L | 1.356 | 0.730 | -0.21 | no |
| LOT-004 | Day 7 VCD | 5 x10^6 cells/mL | 4.589 | 0.897 | +0.46 | no |
| LOT-004 | Viability | 94.8 % | 92.156 | 5.624 | +0.47 | no |
| LOT-004 | Lactate | 1.1 g/L | 1.367 | 0.727 | -0.37 | no |
| LOT-005 | Day 7 VCD | 4.9 x10^6 cells/mL | 4.600 | 0.902 | +0.33 | no |
| LOT-005 | Viability | 93.9 % | 92.256 | 5.662 | +0.29 | no |
| LOT-005 | Lactate | 1.3 g/L | 1.344 | 0.732 | -0.06 | no |
| LOT-006 | Day 7 VCD | 5.2 x10^6 cells/mL | 4.567 | 0.884 | +0.72 | no |
| LOT-006 | Viability | 95.4 % | 92.089 | 5.589 | +0.59 | no |
| LOT-006 | Lactate | 0.9 g/L | 1.389 | 0.716 | -0.68 | no |
| LOT-007 | Day 7 VCD | 4.7 x10^6 cells/mL | 4.622 | 0.906 | +0.09 | no |
| LOT-007 | Viability | 92.8 % | 92.378 | 5.684 | +0.07 | no |
| LOT-007 | Lactate | 1.2 g/L | 1.356 | 0.730 | -0.21 | no |
| LOT-008 | Day 7 VCD | 5 x10^6 cells/mL | 4.589 | 0.897 | +0.46 | no |
| LOT-008 | Viability | 94.5 % | 92.189 | 5.639 | +0.41 | no |
| LOT-008 | Lactate | 1.1 g/L | 1.367 | 0.727 | -0.37 | no |
| LOT-009 | Day 7 VCD | 2.1 x10^6 cells/mL | 4.911 | 0.179 | -15.69 | **YES** |
| LOT-009 | Viability | 76.4 % | 94.200 | 0.803 | -22.17 | **YES** |
| LOT-009 | Lactate | 3.4 g/L | 1.111 | 0.110 | +20.81 | **YES** |
| LOT-010 | Day 7 VCD | 4.9 x10^6 cells/mL | 4.600 | 0.902 | +0.33 | no |
| LOT-010 | Viability | 94.1 % | 92.233 | 5.655 | +0.33 | no |
| LOT-010 | Lactate | 1.1 g/L | 1.367 | 0.727 | -0.37 | no |

Dataset limitation: Per-lot osmolality and fold-expansion values were not recorded in the source docs and are not invented here; LOT-009 osmolality / fold expansion are documented reference values only. LOT-009 reference osmolality 368 mOsm/kg (baseline mean 301.89, 2SD upper limit 308.78); fold expansion 14.2x (baseline mean 43.01x).

## Stage 2 — Literature grounding (NCBI PubMed E-Utilities)

Source: RECORDED FIXTURE (tests/fixture_pubmed.json) — offline verification only, not a live NCBI fetch

Query: `(CAR-T OR T cell expansion) AND (lactate OR osmolality) AND (viability OR exhaustion)`

- PMID 43118945 — Metabolism as a Design Principle for Next-Generation CAR-Immune Cell Therapies in the Tumor Microenvironment (Eur J Haematol, 2026 Dec 1) — **cited**
- PMID 42849080 — Automating chimeric antigen receptor T-cell manufacturing across distinct platforms delivers similar cell quality, phenotype and function (Cytotherapy, 2026 Dec) — **cited**
- PMID 42844241 — Programmable CAR-engaging particles rewire human CAR T-cell signaling for sustainable ex vivo expansion (Nat Commun, 2026 Sep 7) — **cited**
- PMID 42840603 — The acidic tumor microenvironment in hepatocellular carcinoma: a barrier to adoptive cellular immunotherapy (Front Immunol, 2026) — **cited**
- PMID 42934437 — Effectiveness of NKG2D CAR-NK92 cells in targeting solid tumors: novel dynamic cytotoxicity analysis via real-time cell analysis (Cancer Immunol Immunother, 2026 Jul 28) — retrieved, not cited

## Stage 3 — Hypothesis & CAPA synthesis

Synthesis engine: deterministic-template

### Findings

- LOT-009 Day 7 VCD = 2.1 x10^6 cells/mL vs leave-one-out baseline mean 4.911 (SD 0.179), z = -15.69 — OUT OF TREND.
- LOT-009 Viability = 76.4 % vs leave-one-out baseline mean 94.200 (SD 0.803), z = -22.17 — OUT OF TREND.
- LOT-009 Lactate = 3.4 g/L vs leave-one-out baseline mean 1.111 (SD 0.110), z = +20.81 — OUT OF TREND.

### Mechanism

Out-of-trend excursion in LOT-009. Day 7 VCD reached 2.1 x10^6 cells/mL (leave-one-out baseline mean 4.911, z = -15.69): The depressed viable cell density indicates arrested or lost expansion over the culture period. Viability reached 76.4 % (leave-one-out baseline mean 94.200, z = -22.17): The viability loss is consistent with stress-induced cell death accumulating during expansion. Lactate reached 3.4 g/L (leave-one-out baseline mean 1.111, z = +20.81): Elevated extracellular lactate acidifies the culture milieu and suppresses T-cell proliferation and effector function. (PMID 43118945, 42849080) Likely contributors include uncompensated base addition, feed imbalance, or evaporation compounding any osmotic excursion. (PMID 42844241) Process variability across expansion workflows can further compromise consistent quality and yield. (PMID 42840603) Documented LOT-009 reference values (reference only — no per-lot baseline series exists, so no z-score is computed for them): osmolality 368 mOsm/kg vs baseline mean 301.89; fold expansion 14.2x vs baseline mean 43.01x.

### CAPAs

1. Small-scale DoE of activation/signaling reagents and metabolic supplementation to restore Day 7 VCD above the computed baseline 2SD lower limit (4.55 x10^6 cells/mL). (PMID 42849080, 42840603)
2. Audit and standardize closed-system bioreactor automation: pH control loops, base-addition deadbands, and gas/evaporation management, to restore viability above the computed baseline 2SD lower limit (92.6 %). (PMID 42840603)
3. Metabolite-triggered media exchange / perfusion: automated 50% media exchange on Day 4-5 whenever lactate approaches the computed baseline 2SD upper limit (1.33 g/L), so lactate is held in control before it compounds. (PMID 43118945, 42849080)

## Stage 4 — Critic Gate

- Verdict: **FAILED**
- Cited PMIDs: 43118945, 42849080, 42844241, 42840603, 99999999
- Ungrounded PMIDs blocked: 99999999
- Rule: Every cited PMID must exist in the fetched PubMed payload; zero citations or any absent PMID => FAILED (fail-closed). The gate checks citation existence, not relevance; relevance is judged by human QA at HITL sign-off.

## ALCOA+ attestation

- **attributable:** Generated by bio_agent_swarm.py (Python/SciPy proof-of-concept); synthesis engine: deterministic-template
- **legible:** JSON + Markdown exports
- **contemporaneous:** Timestamped at generation (generated_utc)
- **original:** Sample/default telemetry embedded in source; literature payload recorded in this report
- **accurate:** Z-scores recomputed deterministically; citations verified by fail-closed Critic Gate
- **complete_enduring_available:** Saved to output/ as JSON + Markdown

## HITL sign-off (UNSIGNED)

| Role | Name | Signature | Date |
|---|---|---|---|
| MSAT reviewer |  |  |  |
| QA reviewer |  |  |  |

UNSIGNED. No action may be taken on this draft until MSAT and QA review and sign. Sign-off is applied only through gate.approve_signoff (named approver, named role); a FAILED Critic Gate report can never be signed off.
