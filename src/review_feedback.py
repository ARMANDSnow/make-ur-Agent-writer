"""Translate one review into rewrite instructions and durable failure reasons."""

from typing import Any, Dict, Iterator, List


def _actionable_issues(review: dict) -> Iterator:
    """A blocking issue stays actionable even when its reviewer voted to approve."""
    rejected = review.get("verdict") == "Reject"
    for issue in review.get("issues", []):
        if rejected or (isinstance(issue, dict) and str(issue.get("severity", "")).lower() == "block"):
            yield issue


def _format_lint_feedback(lint_issues: List[Dict[str, Any]]) -> str:
    """Iter 022 B2: lint feedback for writer rewrite loop.

    Groups not_x_but_y hits with explicit per-line line numbers + excerpts
    so the rewriter sees exactly which sentences to fix, not just an
    abstract "you hit the rule N times". Other rules keep their original
    one-line format.
    """
    nxy_issues = [i for i in lint_issues if i.get("rule") == "not_x_but_y"]
    other_issues = [i for i in lint_issues if i.get("rule") != "not_x_but_y"]
    parts: List[str] = []

    if nxy_issues:
        total = nxy_issues[0].get("count", len(nxy_issues))
        parts.append(
            f"【关键】上一稿命中 AI 对比强调句式 {total} 次，超过阈值。"
            f"必须把下列每一处都改写为：(a) 动作描述、(b) 感官比喻、或 (c) 断句+重复"
            f"——任选其一。注意：本反馈不重复违规字面以免污染你的输出，"
            f"请按行号回到正文定位并改写。"
        )
        # Iter 022 fix: list line numbers only (no excerpt content) to avoid
        # priming the rewriter on the literal "不是X是Y" pattern. Each
        # violation just gets its line number — the rewriter has the full
        # draft and can locate the line itself.
        line_nos = [str(issue.get("line", "?")) for issue in nxy_issues]
        parts.append(f"  违规行号: {', '.join(line_nos)}")

    for issue in other_issues:
        rule = issue.get("rule", "lint")
        count = issue.get("count")
        count_text = f"，命中 {count} 次" if isinstance(count, int) else ""
        anchor = issue.get("anchor") or issue.get("excerpt", "")
        parts.append(
            f"[规则 {rule}{count_text}] {issue.get('message', '')} "
            f"锚点：'{anchor}'。"
        )
    return "\n".join(parts)


def _review_feedback(report: Dict[str, Any]) -> str:
    """Render blocking issues, required revisions, advisor notes and optional suggestions."""
    parts: List[str] = []
    for issue in report.get("lint_issues", []):
        parts.append(_format_lint_feedback([issue]))

    block_lines: List[str] = []
    major_lines: List[str] = []
    optional_lines: List[str] = []
    for review in report.get("agent_reviews", []):
        name = review.get("agent_name", "reviewer")
        is_reject = review.get("verdict") == "Reject"
        for issue in _actionable_issues(review):
            if isinstance(issue, dict):
                severity = str(issue.get("severity", "major")).lower()
                line = (
                    f"[{name}] "
                    f"{issue.get('rule_id', 'issue')} / {issue.get('severity', 'major')} / "
                    f"{issue.get('anchor', '')}: {issue.get('message', '')}"
                )
                if severity == "block":
                    block_lines.append(line)
                elif severity == "minor":
                    optional_lines.append(line)
                else:
                    major_lines.append(line)
            else:
                major_lines.append(f"[{name}] {issue}")
        if is_reject:
            for suggestion in review.get("suggestions", []):
                optional_lines.append(f"[{name}] suggestion: {suggestion}")

    if block_lines:
        parts.append("## 评审 block 级违例（逐条禁令，本稿必须全部规避）")
        for i, line in enumerate(block_lines, 1):
            parts.append(f"{i}. {line}")
    if major_lines:
        parts.append("## 必须处理的修改建议")
        parts.extend(major_lines)
    # Iter 024 P1: advisor's structured RewriteSuggestion list gets a
    # dedicated section so the rewriter prioritizes it. Empty list (or
    # missing key) → no advisor block. 节标题与 [:5] 截断是既有契约。
    suggs = report.get("rewrite_suggestions") or []
    if suggs:
        parts.append("## 改写顾问建议（按优先级，必须在下一稿处理）")
        for i, s in enumerate(suggs[:5], 1):
            if not isinstance(s, dict):
                continue
            advisor = s.get("_advisor", "改写顾问")
            section = str(s.get("section") or "").strip()
            op = str(s.get("type") or "rewrite").strip()
            guidance = str(s.get("guidance") or "").strip()
            parts.append(
                f"{i}. [{advisor}] [{op}] {section}: {guidance}"
            )
    if optional_lines:
        parts.append("## 可选优化")
        parts.extend(optional_lines)
    return "\n".join(p for p in parts if p)


def _blocking_reasons(report: Dict[str, Any]) -> List[Dict[str, Any]]:
    reasons: List[Dict[str, Any]] = []
    for issue in report.get("lint_issues", []):
        if issue.get("severity") == "error":
            reasons.append(
                {
                    "reviewer": "deterministic_linter",
                    "rule_id": issue.get("rule"),
                    "severity": "block",
                    "anchor": issue.get("excerpt", ""),
                    "suggestion": issue.get("message", ""),
                }
            )
    for review in report.get("agent_reviews", []):
        suggestions = review.get("suggestions", [])
        for issue in _actionable_issues(review):
            if isinstance(issue, dict):
                reasons.append(
                    {
                        "reviewer": review.get("agent_name", "reviewer"),
                        "rule_id": issue.get("rule_id"),
                        "severity": issue.get("severity", "major"),
                        "anchor": issue.get("anchor", ""),
                        "suggestion": issue.get("message") or (suggestions[0] if suggestions else ""),
                    }
                )
            else:
                reasons.append(
                    {
                        "reviewer": review.get("agent_name", "reviewer"),
                        "rule_id": None,
                        "severity": "major",
                        "anchor": "",
                        "suggestion": str(issue),
                    }
                )
    return reasons
