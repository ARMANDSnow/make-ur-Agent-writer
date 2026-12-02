"""Chapter plan identity and on-disk validation shared by planning and writing."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Optional

from pydantic import ValidationError

from .schemas import ChapterPlan, model_to_dict
from .utils import read_json_optional, sha256_data


_ITEM_FINGERPRINT_FIELDS: tuple = (
    "chapter_no",
    "title",
    "opening_scene",
    "key_events",
    "relationships_in_play",
    "ending_hook",
    "target_chinese_chars",
    "plot_purpose",
)

# Iter 050: fields the structured edit endpoint may change. ``chapter_no``
# stays immutable (renumbering breaks append mode + draft filename mapping)
# and ``segments`` is not exposed in v1 (regenerate instead).
EDITABLE_PLAN_ITEM_FIELDS = frozenset(_ITEM_FINGERPRINT_FIELDS) - {"chapter_no"}


def chapter_plan_item_fingerprint(item: Dict[str, Any]) -> str:
    """Stable fingerprint for a single chapter plan item."""

    stable = {key: item[key] for key in _ITEM_FINGERPRINT_FIELDS if key in item}
    return sha256_data(stable)


def plan_fingerprint(data: Dict[str, Any]) -> str:
    """Bind written chapters to the arc and start point, allowing later appends."""
    payload = {
        "schema_version": 2,
        "overall_arc": data.get("overall_arc", ""),
        "start_chapter_id": data.get("start_chapter_id", ""),
        "start_point_fingerprint": data.get("start_point_fingerprint", ""),
    }
    return sha256_data(payload)


class ChapterPlanInvalid(ValueError):
    """An existing plan cannot identify its chapters unambiguously."""


def validate_plan(data: Any) -> ChapterPlan:
    if not isinstance(data, dict):
        raise ChapterPlanInvalid("chapter_plan.json is not a JSON object")
    try:
        plan = ChapterPlan(**data)
    except (ValidationError, TypeError) as exc:
        raise ChapterPlanInvalid("chapter_plan.json has an invalid chapter schema") from exc
    if any(isinstance(item.get("chapter_no"), bool) for item in data["chapters"]):
        raise ChapterPlanInvalid("chapter_no must be a positive integer")
    numbers = [item.chapter_no for item in plan.chapters]
    if len(set(numbers)) != len(numbers) or any(number < 1 for number in numbers):
        raise ChapterPlanInvalid("chapter_plan.json contains invalid or duplicate chapter numbers")
    return plan


def load_plan_index(path: Path) -> Optional[Dict[int, Dict[str, Any]]]:
    if not path.exists():
        return None
    plan = validate_plan(read_json_optional(path))
    return {item.chapter_no: model_to_dict(item) for item in plan.chapters}


def append_boundary(data: Dict[str, Any], from_chapter: int) -> int:
    """Validate the on-disk order before using list slices to preserve chapters."""
    plan = validate_plan(data)
    for expected, item in enumerate(plan.chapters, start=1):
        if item.chapter_no != expected:
            raise ChapterPlanInvalid("chapter_plan.json has a gap or is out of order")
    if not 0 <= from_chapter <= len(plan.chapters):
        raise ChapterPlanInvalid("from_chapter is outside the existing chapter plan")
    return from_chapter or len(plan.chapters)
