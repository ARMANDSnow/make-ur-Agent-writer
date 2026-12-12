"""Validate and normalize a novel job submitted over HTTP."""

from __future__ import annotations

from typing import Any, Dict, Optional, Tuple

from .. import review_tier, run_params
from . import job_policy

INVALID_TIER = "invalid WRITE_REVIEW_TIER; expected one of: high, low, mid"


def _validated_run_params(step: str, params: Dict[str, Any]) -> Tuple[Optional[str], Dict[str, Any]]:
    if step in job_policy.continuation.STEPS:
        try:
            return None, job_policy.continuation.validate_request(step, params).model_dump()
        except (ValueError, TypeError):
            return "invalid continuation request", {}
    # iter060 (Codex B): timeout_minutes applies to every step (jobs._timeout_deadline
    # reads it off the job params), but only write-book/plan-chapters ran any
    # param validation — so a non-finite/negative timeout slipped through on
    # every other step and silently disabled the timeout guard (a NaN deadline
    # makes every `monotonic > deadline` False). Reject it at the boundary for
    # all steps, mirroring _float_param's finite guard (iter058 #6b).
    raw_timeout = params.get("timeout_minutes")
    if raw_timeout is not None and raw_timeout != "":
        # iter063 ③: cap at 1440min (24h) to match the wizard's two entry points.
        # An unbounded finite timeout (e.g. 1e9) is a fake deadline that never
        # fires — the maximum closes the sibling hole to Codex-B's NaN guard.
        error, _ = _float_param(params, "timeout_minutes", 0.0, minimum=0.0, maximum=1440.0)
        if error:
            return error, {}
    if step == "auto-pipeline-greenfield":
        error, out = _validate_auto_pipeline_params(params)
    elif step == "write-book":
        error, out = _validate_write_book_params(params)
    elif step == "plan-chapters":
        error, out = _validate_plan_chapters_params(params)
    elif step in ("prepare-greenfield", "rebuild-for-start"):
        error, out = _validate_prepare_params(step, params)
    elif step == "prepare-import":
        out: Dict[str, Any] = {}
        error, timeout = _float_param(
            params,
            "timeout_minutes",
            0.0,
            minimum=0.0,
            maximum=1440.0,
        )
        if error:
            return error, {}
        if timeout > 0:
            out["timeout_minutes"] = timeout
        error = None
    else:
        error, out = None, dict(params)
    if error:
        return error, {}
    return _with_model_request_limit(step, params, out)


def _validate_auto_pipeline_params(params: Dict[str, Any]) -> Tuple[Optional[str], Dict[str, Any]]:
    """Validate the entire composite job before its preparation phase starts."""
    out: Dict[str, Any] = {}
    for key in ("force", "skip_extract"):
        error, value = _bool_param(params, key, False)
        if error:
            return error, {}
        out[key] = value
    for key, default, maximum in (
        ("chapters", 1, run_params.INT_CAPS["chapters"][2]),
        ("plan_chapters_target", None, run_params.INT_CAPS["target_chapters"][2]),
        ("extract_limit", 5, run_params.MAX_EXTRACT_CHAPTERS),
    ):
        value = params.get(key, default)
        if value is None and key != "chapters":
            out[key] = None
            continue
        error, out[key] = run_params.validate_strict_int(value, key, minimum=1, maximum=maximum)
        if error:
            return error, {}
    target = out["plan_chapters_target"]
    if target is not None and target < out["chapters"]:
        return "plan_chapters_target must cover all requested chapters", {}
    return None, out


def _with_model_request_limit(
    step: str,
    incoming: Dict[str, Any],
    validated: Dict[str, Any],
) -> Tuple[Optional[str], Dict[str, Any]]:
    """Resolve a finite provider-attempt cap for every Web novel model step.

    Browser values are never trusted: an explicit value must be an integer no
    greater than the step-specific maximum (and the worker enforces
    it again). Writing defaults scale with chapters independently, so an
    old browser cannot silently create an uncapped real-model job.
    """

    default = job_policy.default_model_request_limit(step, validated.get("chapters", 1))
    if default is None:
        return None, validated
    raw = incoming.get("max_model_requests", default)
    error, value = _model_request_int_value(raw)
    if error:
        return error, {}
    maximum = job_policy.MAX_MODEL_REQUESTS_PER_JOB if step == "write-book" else default
    if value > maximum:
        return (
            f"max_model_requests must be between 1 and {maximum} for {step}",
            {},
        )
    out = dict(validated)
    out["max_model_requests"] = value
    execution_defaults = job_policy.default_novel_execution_limits(step)
    if execution_defaults is None:
        return None, out
    default_budget, default_timeout = execution_defaults
    execution_maxima = job_policy.max_novel_execution_limits(step) or execution_defaults
    max_budget, max_timeout = execution_maxima
    budget_input = dict(incoming)
    if "budget_cny" not in budget_input:
        budget_input["budget_cny"] = default_budget
    budget_error, budget = _float_param(
        budget_input,
        "budget_cny",
        default_budget,
        minimum=0.000001,
        maximum=max_budget,
    )
    if budget_error:
        return budget_error, {}
    timeout_input = dict(incoming)
    if "timeout_minutes" not in timeout_input:
        timeout_input["timeout_minutes"] = default_timeout
    timeout_error, timeout = _float_param(
        timeout_input,
        "timeout_minutes",
        default_timeout,
        minimum=0.000001,
        maximum=max_timeout,
    )
    if timeout_error:
        return timeout_error, {}
    out["budget_cny"] = budget
    out["timeout_minutes"] = timeout
    return None, out


def _model_request_int_value(value: Any) -> Tuple[Optional[str], int]:
    """Strict integer parser for a paid-attempt cap (no float truncation)."""

    return run_params.validate_strict_int(
        value,
        "max_model_requests",
        minimum=1,
        maximum=job_policy.MAX_MODEL_REQUESTS_PER_JOB,
    )


def _validate_prepare_params(step: str, params: Dict[str, Any]) -> Tuple[Optional[str], Dict[str, Any]]:
    """iter068 (Cluster D): prepare-greenfield / rebuild-for-start 参数守门。

    **关键 fail-open 修复**：``budget_cny`` 只在调用方**显式传入**时才校验并落字段。
    若像 ``_validate_write_book_params`` 那样无条件 ``out["budget_cny"]=budget``，
    缺省会被规范化成 0 —— jobs 层 ``_float_param(params,"budget_cny",
    _default_budget_cny())`` 见 key 在且为 0，便当成「显式无限额」，绕过
    NOVEL_DEFAULT_BUDGET_CNY 默认 cap。故：缺省→不写字段→jobs 层兜默认 cap；
    显式 0→uncapped（CLI 语义）。其余参数从空 ``out`` 重建（mirror 既有
    validator），未显式传的交给 handler 默认值。"""
    out: Dict[str, Any] = {}
    # 两个 step 可能携带的布尔开关；未传则不写，handler 读其自身默认。
    for key in ("force", "skip_extract", "reextract", "no_chunk", "apply"):
        if key in params:
            error, value = _bool_param(params, key, False)
            if error:
                return error, {}
            out[key] = value
    # extract_limit（prepare-greenfield）：显式 None = 不设上限；否则 >=1。
    if "extract_limit" in params:
        raw_limit = params.get("extract_limit")
        if raw_limit is None:
            out["extract_limit"] = None
        else:
            error, limit = _int_param(params, "extract_limit", 5, minimum=1, maximum=run_params.MAX_EXTRACT_CHAPTERS)
            if error:
                return error, {}
            out["extract_limit"] = limit
    # window（仅 rebuild-for-start）：起点窗口章数。
    if step == "rebuild-for-start" and "window" in params:
        error, window = _int_param(params, "window", 10, minimum=1, maximum=200)
        if error:
            return error, {}
        out["window"] = window
    # budget_cny：validate-only-if-present（上述 fail-open 守门）。
    raw_budget = params.get("budget_cny")
    if raw_budget is not None and str(raw_budget).strip() != "":
        error, budget = _float_param(params, "budget_cny", 0.0, minimum=0.0)
        if error:
            return error, {}
        out["budget_cny"] = budget
    # carry 已校验的 timeout_minutes（mirror write-book/plan-chapters，否则
    # jobs._timeout_deadline 不武装）。0 = 无 cap，不落字段。
    error, timeout = _float_param(params, "timeout_minutes", 0.0, minimum=0.0, maximum=1440.0)
    if error:
        return error, {}
    if timeout > 0:
        out["timeout_minutes"] = timeout
    return None, out


def _validate_write_book_params(params: Dict[str, Any]) -> Tuple[Optional[str], Dict[str, Any]]:
    out: Dict[str, Any] = {}
    # iter059 #6a: upper bounds so a pathological chapters=999999999 can't be
    # accepted (resource exhaustion). Caps are well above any real run; the
    # default path is unchanged. plan-chapters already capped target at 200.
    # iter064 #1: the cap numbers now live in src/run_params.INT_CAPS so the
    # CLI/driver enforce the exact same bounds (single source of truth).
    for key in run_params.WRITE_BOOK_INT_FIELDS:
        default, minimum, maximum = run_params.INT_CAPS[key]
        error, value = _int_param(params, key, default, minimum=minimum, maximum=maximum)
        if error:
            return error, {}
        out[key] = value
    error, budget = _float_param(params, "budget_cny", 0.0, minimum=0.0)
    if error:
        return error, {}
    error, confidence = _float_param(params, "min_confidence", 0.7, minimum=0.0, maximum=1.0)
    if error:
        return error, {}
    out["budget_cny"] = budget
    out["min_confidence"] = confidence
    raw_tier = params.get("tier")
    if raw_tier is not None and str(raw_tier).strip():
        try:
            out["tier"] = review_tier.resolve_tier(str(raw_tier))
        except ValueError:
            return INVALID_TIER, {}
    else:
        out["tier"] = review_tier.DEFAULT_TIER
    for key, default in (
        ("force", False),
        ("auto_advance", True),
        ("require_start_point", True),
        ("require_plan", True),
        ("require_external_review", True),
    ):
        error, value = _bool_param(params, key, default)
        if error:
            return error, {}
        out[key] = value
    if out["force"]:
        return "force write-book must use the dedicated write-recovery endpoint", {}
    # iter063 A5 (= 后端审查②): carry the validated timeout_minutes into the
    # rebuilt params. _validated_run_params validated it but this dict-rebuild
    # used to drop it, so jobs._timeout_deadline never armed — the longest step
    # silently ran without a timeout. Only carry a positive value (0 = no cap).
    error, timeout = _float_param(params, "timeout_minutes", 0.0, minimum=0.0, maximum=1440.0)
    if error:
        return error, {}
    if timeout > 0:
        out["timeout_minutes"] = timeout
    return None, out


def _validate_plan_chapters_params(params: Dict[str, Any]) -> Tuple[Optional[str], Dict[str, Any]]:
    raw_target = params.get("target_chapters", params.get("chapters", 5))
    error, target = _int_value(raw_target, "target_chapters", minimum=1, maximum=200)
    if error:
        return error, {}
    # iter 048b: honor require_start_point from params (default True keeps the
    # continue page's behavior) so the greenfield workbench can pass False —
    # otherwise plan-chapters hard-blocks on start_point_missing for a
    # premise-seeded book that has no prior start point.
    error, require_start = _bool_param(params, "require_start_point", True)
    if error:
        return error, {}
    out: Dict[str, Any] = {
        "target_chapters": target,
        "force": True,
        "append_count": 0,
        "from_chapter": 0,
        "require_start_point": require_start,
    }
    # iter063 A5 (= 后端审查②): carry the validated timeout_minutes (see
    # _validate_write_book_params). plan-chapters is the other long step whose
    # rebuilt params used to drop it.
    error, timeout = _float_param(params, "timeout_minutes", 0.0, minimum=0.0, maximum=1440.0)
    if error:
        return error, {}
    if timeout > 0:
        out["timeout_minutes"] = timeout
    return None, out


def _int_param(params: Dict[str, Any], key: str, default: int, *, minimum: int = 0, maximum: Optional[int] = None) -> Tuple[Optional[str], int]:
    return _int_value(params.get(key, default), key, minimum=minimum, maximum=maximum)


def _int_value(value: Any, key: str, *, minimum: int = 0, maximum: Optional[int] = None) -> Tuple[Optional[str], int]:
    # iter064 #1: thin wrapper over the core-level validator (src/run_params.py)
    # so the WebUI and the CLI/driver share one source of truth for the
    # finite/range guard (iter059 #6a/NEW-A). Behavior unchanged — the
    # finite-guard regression tests call this directly.
    return run_params.validate_int(value, key, minimum=minimum, maximum=maximum)


def _float_param(params: Dict[str, Any], key: str, default: float, *, minimum: float = 0.0, maximum: Optional[float] = None) -> Tuple[Optional[str], float]:
    # iter064 #1: thin wrapper over src/run_params.validate_float. allow_blank
    # stays False to preserve the original params-dict semantics (iter058 #6b:
    # reject NaN/±Infinity that otherwise disable the cost/timeout gates).
    return run_params.validate_float(
        params.get(key, default), key, default, minimum=minimum, maximum=maximum, allow_blank=False
    )


def _bool_param(params: Dict[str, Any], key: str, default: bool) -> Tuple[Optional[str], bool]:
    value = params.get(key, default)
    if isinstance(value, bool):
        return None, value
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in {"1", "true", "yes", "on"}:
            return None, True
        if lowered in {"0", "false", "no", "off"}:
            return None, False
    return f"{key} must be a boolean", False
