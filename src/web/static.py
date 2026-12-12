"""Public job labels and the bundled assets for the local Web UI."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Mapping


USER_STATUS_LABELS = {
    "pending": "等待中",
    "queued": "等待中",
    "running": "处理中",
    "generating": "处理中",
    "succeeded": "已完成",
    "completed": "已完成",
    "ok": "已完成",
    "ready": "可以开始",
    "warn": "需要留意",
    "blocked": "需要补充",
    "failed": "未完成",
    "error": "未完成",
    "retry_error": "未完成",
    "aborted": "已取消",
    "cancelled": "已取消",
    "canceled": "已取消",
    "budget_exceeded": "额度不足",
    "stale": "需要更新",
    "lost": "状态待确认",
}


def user_status_label(status: object) -> str:
    """Return a user-facing status and fail closed for new enum values."""
    return USER_STATUS_LABELS.get(str(status or "").lower(), "状态待确认")


def job_actionable_summary(job: Mapping[str, Any]) -> str:
    status = str(job.get("status") or "?")
    icons = {
        "succeeded": "✓",
        "blocked": "!",
        "failed": "!",
        "lost": "?",
        "running": "…",
        "pending": "…",
        "aborted": "!",
        "budget_exceeded": "¥",
    }
    icon = icons.get(status, "•")
    if status == "succeeded":
        return icon + " 已完成"
    return icon + " " + user_status_label(status)


def jobActionableSummary(job: Mapping[str, Any]) -> str:
    return job_actionable_summary(job)


def _job_failure_line(job: Mapping[str, Any]) -> str:
    result = job.get("result_summary")
    summary = result if isinstance(result, Mapping) else {}
    first_blocked = summary.get("first_blocked")
    blocked = first_blocked if isinstance(first_blocked, Mapping) else {}
    if blocked and (blocked.get("reason") or blocked.get("error")):
        parts = []
        if blocked.get("chapter"):
            parts.append(f"ch{blocked.get('chapter')}")
        if blocked.get("reason"):
            parts.append(str(blocked.get("reason")))
        if blocked.get("error"):
            parts.append(str(blocked.get("error")))
        return " · ".join(parts)
    if summary.get("error"):
        return str(summary.get("error")).split("\n")[0]
    return str(job.get("error") or "").split("\n")[0]


_ASSETS = Path(__file__).with_name("assets")


def _asset(filename: str) -> str:
    return (_ASSETS / filename).read_text(encoding="utf-8")


# Keep a single request and one private lexical scope. Source files follow the
# page families that share state; no build tool or runtime network is required.
_DASHBOARD_PARTS = (
    "shell.js",
    "library.js",
    "navigation.js",
    "plan.js",
    "trash.js",
    "workbench.js",
    "continuation.js",
    "chapters.js",
    "activity.js",
    "studio.js",
    "boot.js",
)

_STYLE_PARTS = (
    "app.css", "studio.css", "library.css", "journey.css", "writing.css", "records.css",
)
CSS_BODY = "\n".join(map(_asset, _STYLE_PARTS))
JS_DASHBOARD = "(function () {\n" + "".join(map(_asset, _DASHBOARD_PARTS)) + "})();\n"
JS_WIZARD = _asset("wizard.js")
JS_SETTINGS = _asset("settings.js")


def frontispiece() -> bytes:
    """Only the landing page needs the print. No request path is interpolated."""
    return (_ASSETS / "crane.webp").read_bytes()
