"""Ordered source chapters and workspace-bound reads for extraction and context."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Callable

from . import paths, workspace_files


def _identifier(value: Any) -> bool:
    return (
        isinstance(value, str) and bool(value.strip()) and value not in {".", ".."}
        and not any(char in value for char in ("/", "\\", "\x00"))
        and value.isprintable() and len(value.encode("utf-8", errors="replace")) <= 250
    )


def read_manifest(path: Path, *, required: bool = False) -> list[dict[str, Any]]:
    """Strict consumers need usable IDs. Ordering needs only a chapter identity."""
    root = paths.workspace_root()
    try:
        relative = path.relative_to(root)
        data = json.loads(workspace_files.read_text(
            paths.workspace_name() or "", relative.as_posix(), max_bytes=sys.maxsize, errors="strict",
        ))
    except FileNotFoundError:
        data = []
    except (ValueError, OSError, RecursionError):
        if required:
            raise ValueError("chapter manifest is unreadable") from None
        return []
    if isinstance(data, dict):
        data = data.get("chapters", data.get("entries"))
    if not isinstance(data, list) or not data:
        if required:
            if data != []:
                raise ValueError("chapter manifest has an invalid structure")
            raise FileNotFoundError("chapter manifest not found; run `python main.py normalize` then `python main.py split`")
        return []
    rows = []
    for row in data:
        if isinstance(row, dict) and _identifier(row.get("chapter_id")):
            if not required or _identifier(row.get("volume_id")):
                rows.append(row)
                continue
        if required:
            raise ValueError("chapter manifest contains an invalid chapter entry")
    return rows


def narrative_order(rows: list[dict[str, Any]]) -> dict[str, int]:
    order = {}
    for index, row in enumerate(rows):
        order.setdefault(row["chapter_id"], index)
    return order


def _line_number(value: Any) -> int:
    if isinstance(value, str) and value.isascii() and value.isdecimal() and len(value) <= 18:
        value = int(value)
    if type(value) is not int or value < 1:
        raise ValueError("invalid chapter line number")
    return value


def text_relative_path(value: Any, *, normalized: bool) -> Path:
    if not isinstance(value, str) or not value or "\x00" in value or "\\" in value:
        raise ValueError("invalid chapter text path")
    path = Path(value)
    allowed_dir = Path("data/normalized_texts") if normalized else Path("小说txt")
    if path.is_absolute():
        try:
            path = path.relative_to(paths.workspace_root())
        except ValueError:
            raise ValueError("chapter text is outside the workspace") from None
    elif len(path.parts) == 1:
        path = allowed_dir / path
    elif path.parent != allowed_dir and path.absolute().is_relative_to(paths.workspace_root()):
        path = path.absolute().relative_to(paths.workspace_root())
    if path.parent != allowed_dir or path.suffix.lower() != ".txt":
        raise ValueError("chapter text is outside its source directory")
    return path


def read_text_lines(relative: Path) -> list[str]:
    text = workspace_files.read_text(
        paths.workspace_name() or "", relative.as_posix(), max_bytes=sys.maxsize, errors="strict",
    )
    return text.splitlines(keepends=True)


def chapter_slice(entry: dict, *, normalized: bool, read_lines: Callable = read_text_lines) -> str:
    key = "normalized_file" if normalized else "source_file"
    path = text_relative_path(entry.get(key), normalized=normalized)
    first = _line_number(entry.get("start_line"))
    last = _line_number(entry.get("end_line"))
    if first > last:
        raise ValueError("invalid chapter line range")
    lines = read_lines(path)
    if last > len(lines):
        raise ValueError("chapter line range exceeds source text")
    selected = lines[first - 1:last]
    if normalized:
        return "\n".join(line.rstrip("\r\n\v\f\x1c\x1d\x1e\x85\u2028\u2029") for line in selected)
    return "".join(selected).replace("\r\n", "\n").replace("\r", "\n")


def validate_chapter_identity(entry: dict) -> None:
    if not _identifier(entry.get("chapter_id")) or not _identifier(entry.get("volume_id")):
        raise ValueError("invalid chapter or volume identity")


def validate_extraction_metadata(entry: dict) -> None:
    if not isinstance(entry.get("title"), str):
        raise ValueError("chapter manifest is missing its extraction title")
    # Older split-only manifests use the normalized file as provenance.
    try:
        text_relative_path(entry.get("source_file"), normalized=False)
    except ValueError:
        text_relative_path(entry.get("source_file"), normalized=True)
