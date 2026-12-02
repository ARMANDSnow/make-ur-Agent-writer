"""Outline, chapter writing, review and continuity commands."""

from __future__ import annotations

import json
import sys
from argparse import Namespace
from pathlib import Path

from .common import command, validate_run_params, write_lock


def register(sub) -> None:
    debate_cmd = command(sub, "debate", debate_command)
    debate_cmd.add_argument(
        "--topic",
        default=None,
        help="Override the debate topic; defaults to the legacy validation-corpus topic.",
    )
    debate_cmd.add_argument(
        "--force",
        action="store_true",
        help="iter 053a: archive the existing outline/decisions/log trio to "
        "outputs/debate/snapshots/<ts>/ and debate from scratch (a plain rerun "
        "would resume via done_keys and silently change nothing)",
    )

    plan_chapters = command(sub, "plan-chapters", plan_chapters_command)
    plan_chapters.add_argument("--chapters", type=int, default=18)
    plan_chapters.add_argument("--force", action="store_true", help="overwrite existing chapter_plan.json")
    plan_chapters.add_argument("--append", type=int, default=0, dest="append_count",
                               help="iter 024: append K new chapters instead of overwriting")
    plan_chapters.add_argument("--from-chapter", type=int, default=0, dest="from_chapter",
                               help="iter 024: index after which to append (0 = current plan length)")
    plan_chapters.add_argument(
        "--require-start-point",
        action="store_true",
        help="iter 027: fail if start_chapter.json is missing before planning",
    )
    plan_chapters.add_argument(
        "--allow-stale-outline",
        action="store_true",
        help="iter 053a: escape hatch — plan from an outline whose recorded "
        "start point mismatches the current one (audit trail is written into "
        "chapter_plan.json). Default is to refuse (the 052 accident).",
    )

    write = command(sub, "write", write_command)
    write.add_argument("--chapters", type=int, default=18)
    write.add_argument("--resume-from", type=int, default=1)
    write.add_argument("--force", action="store_true")

    review = command(sub, "review", review_command)
    review.add_argument("--target", default="outputs/drafts")

    review_chapter = command(sub, "review-chapter", review_chapter_command)
    review_chapter.add_argument("chapter", type=int)

    apply_advance = command(sub, "apply-advance", apply_advance_command)
    apply_advance.add_argument("--chapter", type=int, required=True)
    apply_advance.add_argument("--proposal-idx", default=None)
    apply_advance.add_argument("--confirm", action="store_true")
    apply_advance.add_argument(
        "--auto-apply",
        action="store_true",
        help="Iter 019: select proposals whose confidence >= --min-confidence.",
    )
    apply_advance.add_argument(
        "--min-confidence",
        type=float,
        default=0.7,
        help="Iter 019: confidence threshold for --auto-apply (default 0.7).",
    )
    apply_advance.add_argument(
        "--allow-empty",
        action="store_true",
        help="Iter 019: exit 0 instead of erroring when no proposals are selected.",
    )

    fo_cmd = command(sub, "foreshadowing", foreshadowing_command, help="查看伏笔，或凭已审核正文人工确认回收/调整期限")
    fo_cmd.add_argument("action", choices=["list", "resolve", "ttl"])
    fo_cmd.add_argument("--id", dest="item_id", default="")
    fo_cmd.add_argument("--chapter", type=int, default=0)
    fo_cmd.add_argument("--evidence", default="", help="当前已审核正文中证明回收的原句")
    fo_cmd.add_argument("--ttl", type=int, default=12)
    fo_cmd.add_argument("--confirm", action="store_true")

    chapter_status_cmd = command(sub, "chapter-status", chapter_status_command)
    chapter_status_cmd.add_argument("chapter", type=int)
    chapter_status_cmd.add_argument("--json", action="store_true", default=True)
    chapter_status_cmd.add_argument("--validate-context", action="store_true")
    chapter_status_cmd.add_argument("--require-start-point", action="store_true")
    chapter_status_cmd.add_argument("--require-plan", action="store_true")
    chapter_status_cmd.add_argument("--require-external-review", action="store_true")


def debate_command(args: Namespace) -> None:
    from src.debater import run_debate

    topic = getattr(args, "topic", None)
    force = bool(getattr(args, "force", False))
    if topic:
        run_debate(topic=topic, force=force)
    else:
        run_debate(force=force)


def plan_chapters_command(args: Namespace) -> None:
    from src import readiness_catalog
    from src.plot_planner import OutlineStale, generate_chapter_plan

    # iter064 #1 / iter066 #5: args.chapters here means target_chapters,
    # validated under that field name (not the write-book chapters cap). The
    # cap is 1..2000, aligned with chapters/plan_target so a long drive-book
    # run (plan_target = chapters + resume_from - 1) no longer self-blocks
    # when it shells out to `plan-chapters --chapters <plan_target>`. The
    # WebUI keeps its own 1..200 single-request cap independently in
    # routes._validate_plan_chapters_params (decoupled on purpose).
    validate_run_params(
        {
            "target_chapters": args.chapters,
            "append_count": args.append_count,
            "from_chapter": args.from_chapter,
        },
        fields=("target_chapters", "append_count", "from_chapter"),
    )

    # Iter 024: if --append is set without explicit --from-chapter,
    # auto-resolve to current plan length so common usage doesn't
    # need to track the chapter count manually.
    from_chapter = args.from_chapter
    if args.append_count > 0 and from_chapter == 0:
        from src import paths
        from src.utils import read_json

        plan_path = paths.chapter_plan_path() if paths.workspace_name() else Path("outputs/debate/chapter_plan.json")
        from_chapter = len((read_json(plan_path, {}) or {}).get("chapters", []))
    try:
        data = generate_chapter_plan(
            target_chapters=args.chapters,
            force=args.force,
            append_count=args.append_count,
            from_chapter=from_chapter,
            require_start_point=args.require_start_point,
            allow_stale_outline=args.allow_stale_outline,
        )
    except OutlineStale as exc:
        # iter064 #2: surface the same friendly outline_stale card the WebUI
        # shows (sourced from readiness_catalog) instead of a raw traceback,
        # then exit 4 to match the other "blocked" CLI arms.
        fields = readiness_catalog.KINDS.get(exc.kind, {})
        print(
            f"[plan-chapters] blocked ({exc.kind}): "
            f"{fields.get('label', '大纲与当前起点不一致')}",
            file=sys.stderr,
        )
        print(f"  {fields.get('cause', str(exc))}", file=sys.stderr)
        if fields.get("cta_label"):
            print(f"  下一步：{fields['cta_label']}", file=sys.stderr)
        print(f"  详情：{exc}", file=sys.stderr)
        raise SystemExit(4)
    mode = f"append +{args.append_count} from ch{from_chapter}" if args.append_count > 0 else "fresh"
    print(f"chapter_plan.json written ({mode}): {len(data['chapters'])} chapters")
    print(f"overall_arc: {str(data['overall_arc'])[:200]}")


def write_command(args: Namespace) -> None:
    from src.writer import write_chapters

    validate_run_params(vars(args), fields=("chapters", "resume_from"))
    with write_lock("cli-write"):
        write_chapters(chapters=args.chapters, force=args.force, resume_from=args.resume_from)


def review_command(args: Namespace) -> None:
    from src.reviewer import review_target

    with write_lock("cli-review"):
        review_target(Path(args.target), enforce_relationship_checklist=True)


def review_chapter_command(args: Namespace) -> None:
    from src import paths
    from src.reviewer import review_target

    drafts_dir = paths.drafts_dir() if paths.workspace_name() else Path("outputs/drafts")
    with write_lock("cli-review-chapter"):
        review_target(drafts_dir / f"chapter_{args.chapter:02d}.md", enforce_relationship_checklist=True)


def apply_advance_command(args: Namespace) -> None:
    from src.cli_apply_advance import apply_advance_cli, render_apply_advance_result

    # iter 019: validate flag combinations. --auto-apply and --proposal-idx
    # are mutually exclusive; one of them must be provided.
    if args.auto_apply and args.proposal_idx is not None:
        raise SystemExit("--auto-apply and --proposal-idx are mutually exclusive")
    if not args.auto_apply and args.proposal_idx is None:
        raise SystemExit("--proposal-idx is required unless --auto-apply is set")

    with write_lock("cli-apply-advance"):
        result = apply_advance_cli(
            args.chapter,
            args.proposal_idx or "",
            confirm=args.confirm,
            auto_apply=args.auto_apply,
            min_confidence=args.min_confidence,
            allow_empty=args.allow_empty,
        )
    print(render_apply_advance_result(result), end="")


def foreshadowing_command(args: Namespace) -> None:
    from src import foreshadowing
    from src.workspace_lock import acquire_write_lock

    if args.action == "list":
        result = foreshadowing.load_registry()
    else:
        with acquire_write_lock(source="cli-foreshadowing"):
            if args.action == "resolve":
                result = foreshadowing.confirm_resolution(args.item_id, args.chapter, args.evidence, confirm=args.confirm)
            else:
                result = foreshadowing.configure_ttl(args.item_id, args.ttl, confirm=args.confirm)
    print(json.dumps(result, ensure_ascii=False))


def chapter_status_command(args: Namespace) -> None:
    from src import paths
    from src.chapter_status import chapter_status

    drafts_dir = paths.drafts_dir() if paths.workspace_name() else Path("outputs/drafts")
    status = chapter_status(
        args.chapter,
        drafts_dir,
        validate_context=args.validate_context,
        require_start_point=args.require_start_point,
        require_plan=args.require_plan,
        require_external_review=args.require_external_review,
    )
    print(json.dumps(status, ensure_ascii=False))
