"""Deterministic review decisions shared by live reviews and persisted chapters."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Dict, List, Optional


def _coerce_score(value: Any) -> Optional[float]:
    """iter078 P1-1: defensive score parsing shared by the sub-score
    nesting repair and the weighted aggregation.

    Accepts int / float / numeric strings (``"8"``, ``"7.5"`` — LLMs
    routinely quote numbers in JSON; dropping them used to fall back to
    the neutral default 7, a fail-open). Rejects bool (``float(True)``
    is 1.0 and poisons the average silently), non-finite values
    (``int(nan)`` raises ValueError / ``int(inf)`` raises OverflowError
    and used to crash the whole review inside the nesting repair), and
    anything unparsable (``"high"``, ``"8/10"`` — no fuzzy parsing).
    Clamps to the 0-10 scale. Returns None when the value is unusable.
    """
    if isinstance(value, bool):
        return None
    if not isinstance(value, (int, float, str)):
        return None
    try:
        num = float(value)
    except (ValueError, OverflowError):
        return None
    if not math.isfinite(num):
        return None
    return max(0.0, min(10.0, num))


def _agent_weighted_score(review: Dict[str, Any]) -> float:
    # iter078 P1-1: scores here are usually pydantic-validated ints, but
    # fallback / synthetic review dicts bypass AgentReview — run every
    # value through _coerce_score so NaN/Inf can never reach the average
    # (NaN propagates through sum and makes every >= comparison False).
    scores = review.get("scores")
    if isinstance(scores, dict):
        plot = _coerce_score(scores.get("plot", 0))
        prose = _coerce_score(scores.get("prose", 0))
        fidelity = _coerce_score(scores.get("fidelity", 0))
        if None not in (plot, prose, fidelity):
            if (plot, prose, fidelity) != (7.0, 7.0, 7.0) or review.get("score") in (None, 7):
                return plot * 0.4 + prose * 0.3 + fidelity * 0.3
    coerced = _coerce_score(review.get("score", 0))
    return 0.0 if coerced is None else coerced


def _weighted_panel_score(reviews: List[Dict[str, Any]]) -> float:
    if not reviews:
        return 0.0
    total = sum(_agent_weighted_score(r) for r in reviews)
    if not math.isfinite(total):
        return 0.0
    return round(total / len(reviews), 2)


def has_hard_synthetic_reject(report: Any) -> bool:
    """Read the explicit flag or reconstruct it from a legacy panel."""
    if not isinstance(report, dict):
        return False
    if isinstance(report.get("hard_reject"), bool):
        return report["hard_reject"]
    reviews = report.get("agent_reviews")
    if not isinstance(reviews, list):
        return False
    return any(
        isinstance(r, dict) and r.get("_synthetic") and r.get("verdict") == "Reject"
        for r in reviews
    )


@dataclass(frozen=True)
class PanelDecision:
    verdict: str
    hard_reject: bool
    score: float
    approve_count: int
    votes: int


def aggregate_panel(reviews: List[dict], *, panel_size: int, thresholds: dict) -> PanelDecision:
    votes = [review for review in reviews
             if not review.get("_synthetic") and review.get("verdict") in ("Approve", "Reject")]
    approve_count = sum(review["verdict"] == "Approve" for review in votes)
    score = _weighted_panel_score(votes)
    hard_reject = has_hard_synthetic_reject({"agent_reviews": reviews})
    if panel_size < 5:
        passed = approve_count == len(votes)
    else:
        passed = (approve_count >= thresholds["min_approve_count"]
                  and score >= thresholds["min_panel_score"])
    verdict = "Approve" if votes and passed and not hard_reject else "Reject"
    return PanelDecision(verdict, hard_reject, score, approve_count, len(votes))


def context_mismatches(actual: dict, expected: Optional[dict], *, prefix: str = "") -> List[str]:
    """Compare plan identity, tolerating missing model/tier on pre-fingerprint drafts."""
    if not expected:
        return []
    mismatches = []
    for key in ("start_chapter_id", "start_point_fingerprint", "chapter_plan_item_fingerprint",
                "plan_fingerprint", "model", "review_tier"):
        wanted = str(expected.get(key) or "")
        found = str(actual.get(key) or "")
        if key in ("model", "review_tier") and not found:
            continue
        if wanted and found != wanted:
            mismatches.append(f"{prefix}{key}_mismatch")
    return mismatches
