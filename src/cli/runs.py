"""Whole-book runs, readiness and driver commands."""

from __future__ import annotations

import json
import sys
from argparse import Namespace

from .common import command, validate_run_params, write_lock


def register(sub) -> None:
    write_book = command(sub, "write-book", write_book_command)
    write_book.add_argument("--chapters", type=int, default=1)
    write_book.add_argument("--force", action="store_true")
    write_book.add_argument("--max-retries", type=int, default=2)
    write_book.add_argument("--budget-cny", type=float, default=0.0)
    write_book.add_argument("--min-confidence", type=float, default=0.7)
    write_book.add_argument("--no-auto-advance", action="store_true")

    readiness = command(sub, "write-readiness", write_readiness_command)
    readiness.add_argument("--chapters", type=int, required=True)
    for parser in (write_book, readiness):
        parser.add_argument("--resume-from", type=int, default=1)
        parser.add_argument("--replan-every", type=int, default=0)
        parser.add_argument("--allow-missing-start-point", action="store_true")
        parser.add_argument("--allow-missing-plan", action="store_true")
        parser.add_argument("--skip-external-review", action="store_true")
        parser.add_argument("--tier", choices=["high", "mid", "low"], default=None)

    run_all = command(sub, "run-all", run_all_command)
    run_all.add_argument("--chapters", type=int, default=18)
    run_all.add_argument("--extract-limit", type=int, default=None)
    run_all.add_argument("--force", action="store_true")

    auto_cmd = command(sub, "auto-pipeline", auto_pipeline_command)
    auto_cmd.add_argument("--chapters", type=int, default=1)
    auto_cmd.add_argument("--extract-limit", type=int, default=5)
    auto_cmd.add_argument("--skip-extract", action="store_true")
    auto_cmd.add_argument("--force", action="store_true")
    auto_cmd.add_argument(
        "--plan-chapters",
        type=int,
        default=None,
        help="Override chapter_plan size. None lets the planner default to max(chapters, 5).",
    )
    auto_cmd.add_argument(
        "--require-start-point",
        action="store_true",
        help=(
            "Refuse to plan/write if no start_chapter.json is set. Recommended"
            " when resuming an existing book; not needed for greenfield first runs."
        ),
    )
    auto_cmd.add_argument(
        "--allow-missing-start-point",
        action="store_true",
        help="Explicitly opt out of the start-point gate (default behavior).",
    )

    drive_cmd = command(sub, "drive-book", drive_book_command)
    drive_cmd.add_argument("action", choices=["start", "status", "resume", "stop", "report"])
    drive_cmd.add_argument("--chapters", type=int, default=30)
    drive_cmd.add_argument("--resume-from", type=int, default=1)
    drive_cmd.add_argument("--segment-size", type=int, default=5)
    drive_cmd.add_argument("--replan-every", type=int, default=0)
    drive_cmd.add_argument(
        "--plan-target",
        type=int,
        default=0,
        help="initial chapter_plan length when missing (0 = min(10, last chapter))",
    )
    drive_cmd.add_argument("--budget-cny", type=float, default=None, help="driver-level total budget; <=0 = no cap")
    drive_cmd.add_argument("--tier", choices=["high", "mid", "low"], default=None)
    drive_cmd.add_argument("--max-retries", type=int, default=2)
    drive_cmd.add_argument("--skip-debate", action="store_true")
    drive_cmd.add_argument(
        "--force-debate",
        action="store_true",
        help="iter 053a: archive the old debate trio + rerun debate from "
        "scratch, then archive the downstream chapter_plan.json so ensure-plan "
        "regenerates it from the fresh outline. Mutually exclusive with "
        "--skip-debate. One-shot: a later resume does NOT re-force unless "
        "passed again.",
    )
    drive_cmd.add_argument("--require-start-point", action="store_true")
    drive_cmd.add_argument("--allow-missing-start-point", action="store_true")
    drive_cmd.add_argument("--allow-missing-plan", action="store_true")
    drive_cmd.add_argument("--skip-external-review", action="store_true")
    drive_cmd.add_argument("--pause-after-segment", type=int, default=None)
    drive_cmd.add_argument("--step-timeout-minutes", type=int, default=None)
    drive_cmd.add_argument("--debate-timeout-minutes", type=int, default=None)
    drive_cmd.add_argument("--plan-timeout-minutes", type=int, default=None)
    drive_cmd.add_argument("--write-timeout-minutes", type=int, default=None)
    drive_cmd.add_argument("--on-blocked", choices=["stop", "force-once"], default=None)
    drive_cmd.add_argument("--detach", action="store_true")
    drive_cmd.add_argument("--confirm-real-run", action="store_true")
    drive_cmd.add_argument("--json", action="store_true")
    drive_cmd.add_argument(
        "--cmd-prefix",
        default=None,
        help="test hook: replace 'python main.py [--book X]' subprocess prefix",
    )


def _write_scope(args: Namespace) -> dict:
    """Pass exactly the same chapter range and gates to readiness and execution."""
    validate_run_params(vars(args), fields=("chapters", "resume_from", "replan_every"))
    return {
        "chapters": args.chapters,
        "resume_from": args.resume_from,
        "replan_every": args.replan_every,
        "require_start_point": not args.allow_missing_start_point,
        "require_plan": not args.allow_missing_plan,
        "require_external_review": not args.skip_external_review,
        "tier": args.tier,
    }


def write_book_command(args: Namespace) -> None:
    from src.book_runner import BookRunBlocked, run_write_book

    scope = _write_scope(args)
    validate_run_params(vars(args), fields=("max_retries", "budget_cny", "min_confidence"))
    try:
        result = run_write_book(
            **scope,
            force=args.force,
            max_retries=args.max_retries,
            budget_cny=args.budget_cny,
            min_confidence=args.min_confidence,
            auto_advance=not args.no_auto_advance,
        )
    except BookRunBlocked as exc:
        print(json.dumps({"status": "blocked", "error": str(exc)}, ensure_ascii=False))
        raise SystemExit(4)
    print(json.dumps(result, ensure_ascii=False))
    if result.get("status") == "blocked":
        raise SystemExit(4)
    if result.get("status") == "budget_exceeded":
        raise SystemExit(3)
    if result.get("status") == "failed":
        raise SystemExit(1)


def write_readiness_command(args: Namespace) -> None:
    from src.book_runner import check_write_readiness

    result = check_write_readiness(**_write_scope(args))
    print(json.dumps(result, ensure_ascii=False))
    if result.get("status") == "blocked":
        raise SystemExit(4)


def run_all_command(args: Namespace) -> None:
    from src.chapter_splitter import split_all
    from src.compressor import compress_all
    from src.continuation import needs_decision
    from src.debater import run_debate
    from src.extractor import extract_all
    from src.text_normalizer import normalize_all
    from src.writer import write_chapters

    with write_lock("cli-run-all"):
        if needs_decision():
            raise SystemExit("story_decision_required")
        normalize_all()
        split_all()
        extract_all(volume="all", limit=args.extract_limit, force=args.force)
        compress_all()
        run_debate()
        write_chapters(chapters=args.chapters, force=args.force)


def auto_pipeline_command(args: Namespace) -> None:
    from src.auto_pipeline import AutoPipelineInputError, run_auto_pipeline
    from src.workspace_lock import WorkspaceLocked

    def _cli_progress(step: str, fraction: float) -> None:
        # 0..1 → 0..100 with a fixed-width label so successive
        # lines stack readably in a terminal.
        print(f"[auto-pipeline] {int(fraction * 100):3d}% {step}")

    try:
        results = run_auto_pipeline(
            target_chapters=args.chapters,
            progress_cb=_cli_progress,
            skip_extract=args.skip_extract,
            extract_limit=args.extract_limit,
            force=args.force,
            plan_chapters_target=args.plan_chapters,
            require_start_point=bool(args.require_start_point),
        )
    except AutoPipelineInputError as exc:
        print(f"error: {exc}", file=sys.stderr)
        raise SystemExit(2) from exc
    except WorkspaceLocked as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(4)
    # Print a one-line summary of the write step so CI / verify.sh
    # can grep for it without parsing the per-step output.
    write_summary = results.get("write") or []
    print(f"[auto-pipeline] done · chapters_written={len(write_summary)}")


def drive_book_command(args: Namespace) -> None:
    from src.book_driver import main as drive_book_main

    raise SystemExit(drive_book_main(args))
