"""Decision and durable markers for chapters rejected by the review panel."""

from __future__ import annotations

import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from .utils import read_json_optional, write_json


def parse_panel_policy(raw: Any, *, emit_stderr: bool = True) -> Dict[str, Any]:
    """iter076 HIGH#1：读 agents.yaml 的 ``panel_block_policy``。

    缺失/坏值一律回落保守默认（halt / halt / 0 = 与历史行为一致：重试耗尽即停
    全书）。枚举值宽容 ``-``/``_`` 与大小写差异。

    iter077 P0-3：**显式给出但解析失败**的值不再静默回落——收集进返回值的
    ``config_warnings``（默认同时打一行 stderr），preflight 据此前置校验；
    「配了 caveat_continue 却 max_panel_rejections<=0」的自相矛盾组合（caveat
    永不触发、等效 halt）同样告警。键缺失走默认**不**告警。"""
    raw = raw or {}
    config_warnings: List[str] = []
    if not isinstance(raw, dict):
        config_warnings.append(
            f"panel_block_policy 配置块应为 mapping，得到 {type(raw).__name__}：全部回落保守默认 halt/halt/0"
        )
        raw = {}

    def _enum(key: str, allowed: tuple, default: str) -> str:
        raw_val = raw.get(key)
        val = str(raw_val or default).strip().lower().replace("-", "_")
        if val in allowed:
            return val
        config_warnings.append(
            f"panel_block_policy.{key}={raw_val!r} 非法（可选 {'/'.join(allowed)}）：回落 '{default}'"
        )
        return default

    raw_max = raw.get("max_panel_rejections")
    if isinstance(raw_max, bool):
        # yaml 裸 true/false 会被 int() 静默变 1/0——这是配置手误不是配额。
        config_warnings.append(
            f"panel_block_policy.max_panel_rejections={raw_max!r} 是布尔值（yaml 手误？）：回落 0"
        )
        max_rejections = 0
    else:
        try:
            max_rejections = int(raw_max or 0)
        except (TypeError, ValueError, OverflowError):
            config_warnings.append(
                f"panel_block_policy.max_panel_rejections={raw_max!r} 无法解析为整数：回落 0"
            )
            max_rejections = 0
        if max_rejections < 0:
            config_warnings.append(
                f"panel_block_policy.max_panel_rejections={raw_max!r} 为负：按 0 处理"
            )
            max_rejections = 0
    policy: Dict[str, Any] = {
        "on_soft_reject": _enum("on_soft_reject", ("halt", "caveat_continue"), "halt"),
        "max_panel_rejections": max_rejections,
        "on_hard_reject": _enum(
            "on_hard_reject", ("halt", "force_once", "caveat_continue"), "halt"
        ),
    }
    if (
        "caveat_continue" in (policy["on_soft_reject"], policy["on_hard_reject"])
        and policy["max_panel_rejections"] <= 0
    ):
        config_warnings.append(
            "panel_block_policy: 配了 caveat_continue 但 max_panel_rejections<=0，"
            "caveat 永不触发（等效 halt）；两键需一起设"
        )
    policy["config_warnings"] = config_warnings
    if emit_stderr:
        for msg in config_warnings:
            print(f"[panel_block_policy] WARN: {msg}", file=sys.stderr)
    return policy


def _mark_panel_halted(drafts_dir: Path, chapter_no: int, *, reason: str) -> None:
    """iter077 审查修复：把「重试耗尽/硬拦 → halt 停机」的分诊结论落盘到 meta。

    只追加 ``panel_halted`` 字段；`_archive_chapter_artifacts`（force/caveat 后
    重写）搬走 meta 即自然清除。resume 时 `_is_resumable_stale_reject` 据此
    拒绝自动重写，保持 exhausted-halt 章的 BookRunBlocked 原语义。"""
    meta_path = Path(drafts_dir) / f"chapter_{chapter_no:02d}.meta.json"
    meta = read_json_optional(meta_path, {})
    if not isinstance(meta, dict):
        meta = {}
    meta["panel_halted"] = {"reason": reason, "at": datetime.now(timezone.utc).isoformat()}
    write_json(meta_path, meta)


def _count_existing_caveats(drafts_dir: Path) -> int:
    """盘面上已被 caveat 放行的章数。

    审查 A2a：caveat 预算必须**跨 run 累计**——``caveats`` 列表随 run 重建、
    resume 时 caveat 章走 skipped_caveat 不计数，若不把盘面存量计入，
    crash→supervisor 自动 resume 每轮都重置配额，max_panel_rejections 形同虚设
    （cap=2 的过夜跑重启 3 次理论可放行 8 章）。"""
    count = 0
    try:
        for meta_path in Path(drafts_dir).glob("chapter_*.meta.json"):
            meta = read_json_optional(meta_path, {})
            if isinstance(meta, dict) and meta.get("caveat_approved"):
                count += 1
    except OSError:
        pass
    return count


def _mark_caveat_approved(drafts_dir: Path, chapter_no: int, *, reason: str) -> None:
    """iter076 HIGH#1：把重试耗尽仍被拒的章标记为 caveat 放行。

    只追加字段：verdict 仍 Reject、needs_human_review 仍 True（早晨复查入口不变、
    web 投影不受影响）、正文与 draft_sha256 不动。chapter_status 据 ``caveat_approved``
    在 resume 时跳过该章。

    iter077 P0-2 断点B：lint 终败章盘面带 ``failure.json``，而 chapter_status 要求
    ``not failure`` 才认 caveat_approved（failure = 未分诊的硬失败）。caveat 放行
    就是分诊——把 marker 原子改名归档（``*.failure.caveat.json``，审计内容保留），
    否则该章 resume 时永远进不了 skipped_caveat，直接 BookRunBlocked（exit 4 终态）。
    归档失败时让 OSError 直接抛出（宁可本 run failed，也不留「caveat_approved=True
    但 failure 仍在」的半标记状态——那会伪装成放行成功、下次 resume 才炸）。"""
    meta_path = Path(drafts_dir) / f"chapter_{chapter_no:02d}.meta.json"
    meta = read_json_optional(meta_path, {})
    if not isinstance(meta, dict):
        meta = {}
    failure_path = Path(drafts_dir) / f"chapter_{chapter_no:02d}.failure.json"
    if failure_path.exists():
        archived = failure_path.with_name(f"chapter_{chapter_no:02d}.failure.caveat.json")
        os.replace(failure_path, archived)
        meta["caveat_archived_failure"] = archived.name
    meta["caveat_approved"] = True
    meta["caveat_reason"] = reason
    meta["caveat_at"] = datetime.now(timezone.utc).isoformat()
    write_json(meta_path, meta)


class RunReviewPanel:
    """Apply one policy and one cross-run allowance to old and newly written drafts."""

    def __init__(self, drafts_dir: Path, policy: dict):
        self.drafts_dir = drafts_dir
        self.policy = policy
        self.caveats: list[dict] = []
        self.previous_caveats = (
            _count_existing_caveats(drafts_dir) if policy["max_panel_rejections"] > 0 else 0
        )

    def settle_rejection(self, entry: dict, *, soft_halt_reason: str) -> dict | None:
        """Record the durable decision and return a blocker if writing must stop."""
        chapter = entry["chapter"]
        status = entry["status"]
        hard = bool(status.get("hard_reject"))
        action = self.policy["on_hard_reject" if hard else "on_soft_reject"]
        used = self.previous_caveats + len(self.caveats)
        if action != "caveat_continue" or used >= self.policy["max_panel_rejections"]:
            reason = "hard_reject" if hard else soft_halt_reason
            _mark_panel_halted(self.drafts_dir, chapter, reason=reason)
            return {"chapter": chapter, "reason": reason, "status": status}

        reason = "panel_hard_reject" if hard else "panel_soft_reject"
        _mark_caveat_approved(self.drafts_dir, chapter, reason=reason)
        self.caveats.append({
            "chapter": chapter,
            "hard_reject": hard,
            "verdict": status.get("verdict"),
            "rewrite_count": status.get("rewrite_count"),
        })
        entry["action"] += "_with_caveats"
        return None
