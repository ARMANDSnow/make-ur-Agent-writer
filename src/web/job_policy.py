"""Execution limits and creation-mode rules for novel jobs."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from ..run_params import MAX_MODEL_REQUESTS_PER_JOB
from .. import continuation


@dataclass(frozen=True)
class StepLimits:
    requests: int
    budget_cny: float | None
    minutes: float
    max_budget_cny: float | None = None


# Each entry belongs to a model-backed step. All other steps are local.
MODEL_STEPS = {
    continuation.PREPARE: StepLimits(64, None, 60),
    continuation.WRITE: StepLimits(MAX_MODEL_REQUESTS_PER_JOB, None, 120),
    "extract": StepLimits(10, 3, 15),
    "compress": StepLimits(10, 3, 15),
    "bootstrap": StepLimits(10, 3, 15),
    "debate": StepLimits(45, 8, 60, 33),
    "plan-chapters": StepLimits(3, 2, 15, 10),
    "write-book": StepLimits(20, 6, 45, 32),
    "review-chapter": StepLimits(20, 6, 45),
    "draft-once-dev": StepLimits(20, 6, 45),
    "auto-pipeline-greenfield": StepLimits(160, 40, 120),
    "prepare-greenfield": StepLimits(10, 3, 15),
    "rebuild-for-start": StepLimits(32, 3, 15, 20),
    "expand-premise": StepLimits(2, 1, 15),
    "extract-style": StepLimits(2, 2, 15),
}


def default_model_request_limit(step: str, chapters: int = 1) -> int | None:
    limits = MODEL_STEPS.get(step)
    if limits is None:
        return None
    if step == "write-book":
        return min(MAX_MODEL_REQUESTS_PER_JOB, limits.requests * max(1, chapters))
    return limits.requests


def default_novel_execution_limits(step: str) -> tuple[float | None, float] | None:
    limits = MODEL_STEPS.get(step)
    return (limits.budget_cny, limits.minutes) if limits else None


def max_novel_execution_limits(step: str) -> tuple[float | None, float] | None:
    limits = MODEL_STEPS.get(step)
    return (limits.max_budget_cny or limits.budget_cny, limits.minutes) if limits else None


_START_GATED = {
    *continuation.STEPS,
    "extract", "compress", "bootstrap", "apply-bootstrap", "debate",
    "plan-chapters", "write-book", "review-chapter", "draft-once-dev", "rebuild-for-start",
}


class CreationModeConflict(RuntimeError):
    def __init__(self, code: str, detail: str):
        super().__init__(f"creation_mode_conflict:{code}")
        self.detail = detail


def bind_creation_mode(
    step: str, params: dict[str, Any], *, requires_start: bool, has_start: bool,
) -> dict[str, Any]:
    """Resolve mode-dependent options before a job can reserve a workspace."""
    if requires_start and step in {"prepare-greenfield", "auto-pipeline-greenfield", "expand-premise"}:
        raise CreationModeConflict("continuation_requires_start_point", "导入续写作品不能运行原创开书步骤；请先选择续写起点。")
    if not requires_start and step in {"prepare-import", "rebuild-for-start", *continuation.STEPS}:
        raise CreationModeConflict("greenfield_has_no_import_start", "原创作品没有原作续写起点，不能运行导入续写步骤。")
    selection = params.get("request", params) if step == continuation.PREPARE else {}
    selects_start = isinstance(selection, dict) and bool(selection.get("cut"))
    if requires_start and not has_start and not selects_start and step in _START_GATED:
        raise CreationModeConflict("start_point_required", "导入续写作品需要先选择续写起点；当前没有启动任务。")
    if step in {"plan-chapters", "write-book"}:
        if params.get("require_start_point", requires_start) is not requires_start:
            raise CreationModeConflict("require_start_point", "请求的续写起点策略与当前作品模式不一致。")
        return {**params, "require_start_point": requires_start}
    return params
