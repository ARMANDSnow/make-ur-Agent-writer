"""Project status, preflight, reports and style measurements."""

from __future__ import annotations

import json
from argparse import Namespace

from .common import command, write_lock


def register(sub) -> None:
    command(sub, "status", status_command)

    command(sub, "manifest-report", manifest_report_command)

    command(sub, "review-summary", review_summary_command)

    check_reports = command(sub, "check-reports", check_reports_command)
    check_reports.add_argument("--update", action="store_true")

    check_manifest = command(sub, "check-manifest", check_manifest_command)
    check_manifest.add_argument("--strict", action="store_true")

    command(sub, "estimate-cost", estimate_cost_command)

    command(sub, "preflight", preflight_command)

    style_fp = command(sub, "style-fingerprint", style_fingerprint_command)
    style_fp_sub = style_fp.add_subparsers(dest="style_fingerprint_command", required=True)
    style_fp_sub.add_parser("build-baseline")
    style_fp_inspect = style_fp_sub.add_parser("inspect-draft")
    style_fp_inspect.add_argument("--chapter", type=int, required=True)

    style_drift = command(sub, "style-drift", style_drift_command)
    style_drift.add_argument("--chapter", type=int, required=True)

    style_drift_report = command(sub, "style-drift-report", style_drift_report_command)
    style_drift_report.add_argument("--limit", type=int, default=10)


def status_command(args: Namespace) -> None:
    from src.observability import status_report

    print(status_report(), end="")


def manifest_report_command(args: Namespace) -> None:
    from src.observability import generate_manifest_report

    path = generate_manifest_report()
    print(f"Manifest report written: {path}")


def review_summary_command(args: Namespace) -> None:
    from src.observability import generate_review_summary

    summary, path = generate_review_summary()
    print(path.read_text(encoding="utf-8"), end="")
    print(f"\nReview summary written: {path}")


def check_reports_command(args: Namespace) -> None:
    from src.observability import check_report_snapshots

    result = check_report_snapshots(update=args.update)
    if args.update:
        print(f"Report snapshots updated: {', '.join(result['checked'])}")
    elif result["ok"]:
        print(f"Report snapshots OK: {', '.join(result['checked'])}")
    else:
        print("Report snapshots differ:")
        for diff in result["mismatches"].values():
            print(diff, end="" if diff.endswith("\n") else "\n")
        raise SystemExit(1)


def check_manifest_command(args: Namespace) -> None:
    from src.observability import check_manifest_integrity, render_manifest_check

    result = check_manifest_integrity(strict=args.strict)
    print(render_manifest_check(result), end="")
    if not result["ok"]:
        raise SystemExit(1)


def estimate_cost_command(args: Namespace) -> None:
    from src.cost_estimator import estimate_cost, render_cost_estimate

    print(render_cost_estimate(estimate_cost()), end="")


def preflight_command(args: Namespace) -> None:
    from src.preflight import render_preflight, run_preflight

    report = run_preflight()
    print(render_preflight(report), end="")
    if report["status"] == "fail":
        raise SystemExit(1)


def style_fingerprint_command(args: Namespace) -> None:
    from src.style_fingerprint import build_baseline, inspect_draft

    if args.style_fingerprint_command == "build-baseline":
        result = build_baseline()
    else:
        result = inspect_draft(args.chapter)
    print(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False))


def style_drift_command(args: Namespace) -> None:
    from src.style_drift import analyze_chapter

    # Hold the workspace lock across draft read, drift calculation,
    # and meta merge so a manual re-analysis cannot persist a verdict
    # for an obsolete draft over a concurrently completed writer run.
    with write_lock("cli-style-drift"):
        result = analyze_chapter(args.chapter)
    print(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False))


def style_drift_report_command(args: Namespace) -> None:
    from src.style_drift import style_drift_report

    result = style_drift_report(limit=args.limit)
    print(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False))
