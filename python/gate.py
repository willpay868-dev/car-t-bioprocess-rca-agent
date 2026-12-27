"""Named-human sign-off gate for CAR-T RCA deviation reports.

The Critic Gate (bio_agent_swarm.critic_gate) verifies citations. This
gate governs what happens AFTER a report exists: a report may be signed
off only by a named human, in a named role (MSAT or QA), and only when
the Critic Gate passed. A report whose Critic Gate FAILED is blocked
forever — it can never be signed off through this gate. Both roles must
sign before the report status becomes "approved".

The shipped sample reports are UNSIGNED: sign-off status starts at
"awaiting_signoff" (Critic Gate passed) or "blocked" (Critic Gate
failed), and this module is the only path that can change it. Nothing
here signs anything by itself — approve_signoff requires an explicit
approver name supplied by the caller.
"""

from __future__ import annotations

import copy
from datetime import date

VALID_ROLES = ("MSAT", "QA")
_ROLE_SLOTS = {"MSAT": "msat_reviewer", "QA": "qa_reviewer"}


class SignoffBlocked(Exception):
    """Raised when a sign-off attempt is refused. `reason` is the named
    block reason (stable string, safe to assert in tests/evals)."""

    def __init__(self, reason: str, detail: str = ""):
        self.reason = reason
        self.detail = detail
        super().__init__(f"{reason}: {detail}" if detail else reason)


def signoff_status(report: dict) -> str:
    """Current sign-off status of a report dict.

    "approved"          — both MSAT and QA slots signed.
    "partially_signed"  — exactly one role signed.
    "awaiting_signoff"  — Critic Gate passed, nobody has signed.
    "blocked"           — Critic Gate FAILED; sign-off is impossible.
    """
    signoff = report.get("hitl_signoff", {})
    signed = [slot for slot in ("msat_reviewer", "qa_reviewer")
              if signoff.get(slot, {}).get("signature")]
    if len(signed) == 2:
        return "approved"
    if len(signed) == 1:
        return "partially_signed"
    if report.get("stage4_critic_gate", {}).get("verdict") == "PASS_VERIFIED":
        return "awaiting_signoff"
    return "blocked"


def approve_signoff(report: dict, approver_name: str, role: str,
                    on_date: str | None = None) -> dict:
    """Apply one named human sign-off to a report. Returns a NEW report
    dict (the input is not mutated).

    Block reasons (SignoffBlocked.reason):
      invalid_role            — role is not "MSAT" or "QA".
      missing_approver_name — approver_name is empty/blank.
      critic_gate_not_passed  — the Critic Gate verdict is not
                                PASS_VERIFIED; a blocked report can
                                never be signed off.
      role_already_signed     — that role has already signed this report.
    """
    if role not in VALID_ROLES:
        raise SignoffBlocked(
            "invalid_role",
            f"role must be one of {VALID_ROLES}, got {role!r}")
    if not approver_name or not str(approver_name).strip():
        raise SignoffBlocked(
            "missing_approver_name",
            "a named human approver is required; anonymous sign-off "
            "is not possible")
    verdict = report.get("stage4_critic_gate", {}).get("verdict")
    if verdict != "PASS_VERIFIED":
        raise SignoffBlocked(
            "critic_gate_not_passed",
            f"Critic Gate verdict is {verdict!r}; only PASS_VERIFIED "
            "reports may be signed off")
    slot = _ROLE_SLOTS[role]
    if report.get("hitl_signoff", {}).get(slot, {}).get("signature"):
        raise SignoffBlocked(
            "role_already_signed",
            f"the {role} reviewer slot is already signed")

    updated = copy.deepcopy(report)
    name = str(approver_name).strip()
    updated["hitl_signoff"][slot] = {
        "name": name,
        "signature": f"signed:{name}",
        "date": on_date or date.today().isoformat(),
    }
    updated["hitl_signoff"]["status"] = signoff_status(updated)
    return updated
