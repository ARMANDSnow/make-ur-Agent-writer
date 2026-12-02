"""Source import, starting point and knowledge preparation commands."""

from __future__ import annotations

from argparse import Namespace
from functools import partial
from pathlib import Path

from .common import command


def register(sub) -> None:
    normalize_cmd = command(sub, "normalize", normalize_command)
    normalize_cmd.add_argument(
        "--lang",
        default=None,
        help="Force script language (zh/en). Default: auto-detect per file.",
    )

    split_cmd = command(sub, "split", split_command)
    split_cmd.add_argument(
        "--lang",
        default=None,
        help="Force script language (zh/en). Default: auto-detect per file.",
    )

    epub_import_cmd = command(sub, "epub-import", epub_import_command)
    epub_import_cmd.add_argument("--src", required=True, help="Path to source .epub file.")
    epub_import_cmd.add_argument("--out", required=True, help="Output txt filename (written under <workspace>/小说txt/).")
    epub_import_cmd.add_argument(
        "--book-filter",
        default=None,
        help="Optional regex; only spine entries whose path matches are extracted (e.g. 'part00(09|1[0-9])' to pick Book 1 out of a bundle).",
    )

    command(sub, "retry-failures", retry_failures_command)

    extract = command(sub, "extract", extract_command)
    extract.add_argument("--volume", default="all")
    extract.add_argument("--limit", type=int, default=None)
    extract.add_argument("--force", action="store_true")
    extract.add_argument(
        "--no-chunk", action="store_true",
        help="iter055: 每章强制单次抽取(绕过分块),诊断分块边界漏抽/合并失真",
    )
    extract.add_argument(
        "--per-chapter-attempts", type=int, default=None,
        help="iter055: 整章级重试次数(救分块合并失败,在 call 级超时重试之上);缺省不整章重试",
    )

    command(sub, "compress", compress_command)

    # Only these explicitly registered services may generate proposals.
    for name, service in (
        ("bootstrap-facts", "bootstrap_global_facts"),
        ("bootstrap-graph", "bootstrap_entity_graph"),
        ("bootstrap-anchor", "bootstrap_continuation_anchor"),
        ("bootstrap-style", "bootstrap_style_examples"),
        ("bootstrap-personas", "bootstrap_personas"),
        ("bootstrap-source-excerpts", "bootstrap_source_excerpts"),
    ):
        proposal = command(sub, name, partial(bootstrap_command, service=service))
        proposal.add_argument("--force", action="store_true")

    apply_bootstrap_cmd = command(sub, "apply-bootstrap", apply_bootstrap_command)
    apply_bootstrap_cmd.add_argument("--name", required=True)
    apply_bootstrap_cmd.add_argument("--confirm", action="store_true")

    rebuild_cmd = command(sub, "rebuild-for-start", rebuild_for_start_command)
    rebuild_cmd.add_argument(
        "--window", type=int, default=10,
        help="K-chapter window before+incl start to ensure extracted (default 10, matches coverage 闸)",
    )
    rebuild_cmd.add_argument(
        "--reextract", action="store_true",
        help="re-extract window chapters even if already extracted (default: fill gaps only)",
    )
    rebuild_cmd.add_argument(
        "--no-apply", action="store_true",
        help="build entity_graph/anchor proposals but don't auto-apply (review then apply-bootstrap)",
    )
    rebuild_cmd.add_argument(
        "--no-chunk", action="store_true",
        help="iter055: 窗口章节强制单次抽取(绕过分块),配合 --reextract 诊断分块漏抽",
    )

    ingest_cmd = command(sub, "ingest-to-start", ingest_to_start_command)
    ingest_cmd.add_argument(
        "start",
        help="chapter_id or volume_id to bound ingestion at; corpus is physically truncated to <= this",
    )

    init_book = command(sub, "init-book", init_book_command)
    init_book.add_argument("--skip-extract", action="store_true")
    init_book.add_argument("--extract-limit", type=int, default=10)
    init_book.add_argument("--force", action="store_true")

    set_start_cmd = command(sub, "set-start-point", set_start_point_command)
    set_start_cmd.add_argument(
        "name",
        help="chapter_id (e.g. longzu_3_3_ch020) or volume_id (e.g. longzu_4)",
    )

    command(sub, "show-start-point", show_start_point_command)

    command(sub, "clear-start-point", clear_start_point_command)


def normalize_command(args: Namespace) -> None:
    from src.text_normalizer import normalize_all

    normalize_all(lang=getattr(args, "lang", None))


def split_command(args: Namespace) -> None:
    from src.chapter_splitter import split_all

    split_all(lang=getattr(args, "lang", None))


def epub_import_command(args: Namespace) -> None:
    from src import paths
    from src.epub_to_txt import extract_epub, render_extract_result

    out_path = paths.raw_txt_dir() / args.out if paths.workspace_name() else Path("小说txt") / args.out
    result = extract_epub(Path(args.src).expanduser(), out_path, book_filter=args.book_filter)
    print(render_extract_result(result), end="")


def retry_failures_command(args: Namespace) -> None:
    from src.extractor import retry_failures

    results = retry_failures()
    print(f"Retried failure chapters: {len(results)}")


def extract_command(args: Namespace) -> None:
    from src.extractor import extract_all

    extract_all(
        volume=args.volume, limit=args.limit, force=args.force,
        no_chunk=args.no_chunk, per_chapter_attempts=args.per_chapter_attempts,
    )


def compress_command(args: Namespace) -> None:
    from src.compressor import compress_all

    compress_all()


def bootstrap_command(args: Namespace, *, service: str) -> None:
    from src import auto_bootstrap

    result = getattr(auto_bootstrap, service)(force=args.force)
    print(_render_bootstrap_result(result), end="")


def apply_bootstrap_command(args: Namespace) -> None:
    from src.cli_apply_bootstrap import apply_bootstrap, render_apply_bootstrap_result

    print(render_apply_bootstrap_result(apply_bootstrap(args.name, confirm=args.confirm)), end="")


def rebuild_for_start_command(args: Namespace) -> None:
    from src.auto_pipeline import rebuild_for_start
    from src.extractor import ExtractionBatchFailure

    def _rebuild_progress(step: str, fraction: float) -> None:
        print(f"[rebuild-for-start] {int(fraction * 100):3d}% {step}")

    try:
        result = rebuild_for_start(
            window=args.window,
            reextract=args.reextract,
            apply=not args.no_apply,
            no_chunk=args.no_chunk,
            progress_cb=_rebuild_progress,
        )
    except (ValueError, ExtractionBatchFailure) as exc:
        # iter054c: ExtractionBatchFailure aborts before compress/bootstrap so
        # we never build the base on a silently-degraded extraction set.
        print(f"ERROR: {exc}")
        raise SystemExit(1)
    print(
        f"[rebuild-for-start] done · start={result['start_chapter_id']!r} "
        f"window={result['window_chapter_ids']}"
    )


def ingest_to_start_command(args: Namespace) -> None:
    from src.auto_pipeline import ingest_to_start

    try:
        result = ingest_to_start(args.start)
    except ValueError as exc:
        print(f"ERROR: {exc}")
        raise SystemExit(1)
    print(
        f"ingest-to-start done · start={result['start_chapter_id']!r} "
        f"kept={result['kept_chapters']} dropped={result['dropped_chapters']} "
        f"truncated={result['truncated_volumes']} deleted={result['deleted_volumes']}"
    )


def init_book_command(args: Namespace) -> None:
    results = init_book_pipeline(skip_extract=args.skip_extract, extract_limit=args.extract_limit, force=args.force)
    print(_render_init_book_results(results), end="")


def set_start_point_command(args: Namespace) -> None:
    from src import start_point

    try:
        start_point.set_start_point(args.name)
        resolved = start_point.get_start_chapter_id()
        print(f"start point set: {args.name!r} → resolved chapter_id = {resolved!r}")
        # iter 054b: surface the extraction coverage闸 here, the earliest
        # point a stale base can be detected, instead of only at readiness
        # (053g, after debate/plan money is gone). Non-fatal report — the
        # hard blocker lives in plan-chapters; this just tells the user now.
        missing = start_point.extraction_coverage_failures(k=10)
        if missing:
            preview = ",".join(missing[:5])
            more = f" (+{len(missing) - 5} more)" if len(missing) > 5 else ""
            print(
                f"WARNING: extraction coverage gap before start: {preview}{more}\n"
                f"  run `python main.py extract --volume <起点所在卷>` "
                "(or `rebuild-for-start`) before plan-chapters — it will hard-block otherwise"
            )
    except ValueError as exc:
        print(f"ERROR: {exc}")
        raise SystemExit(1)


def show_start_point_command(args: Namespace) -> None:
    from src import start_point

    resolved = start_point.get_start_chapter_id()
    if resolved is None:
        print("no start point set (default behavior: iter 020 first-extracted-chapter sampling)")
    else:
        print(f"resolved chapter_id: {resolved}")
        before = start_point.chapters_before_start(3)
        if before:
            print(f"  chapters before start (3): {[c.get('chapter_id') for c in before]}")


def clear_start_point_command(args: Namespace) -> None:
    from src import start_point

    start_point.clear_start_point()
    print("start point cleared (now using iter 020 default behavior)")


def init_book_pipeline(skip_extract: bool = False, extract_limit: int | None = 10, force: bool = False):
    from src.auto_bootstrap import bootstrap_all
    from src.chapter_splitter import split_all
    from src.compressor import compress_all
    from src.extractor import extract_all
    from src.text_normalizer import normalize_all

    # iter 017: in workspace mode, resolve raw/normalized/manifest paths
    # through paths.py so init-book honors --book / WORKSPACE_NAME. In legacy
    # mode (no workspace), keep cwd-relative paths so iter 014-016 tests that
    # chdir into a tmp dir still work without modification.
    from src import paths

    if paths.workspace_name():
        raw_dir = paths.raw_txt_dir()
        normalized_dir = paths.normalized_dir()
        manifest_path = paths.chapter_manifest_path()
    else:
        raw_dir = Path("小说txt")
        normalized_dir = Path("data/normalized_texts")
        manifest_path = Path("data/chapter_manifest.json")
    if not raw_dir.exists() or not any(raw_dir.glob("*.txt")):
        raise FileNotFoundError(f"no txt files found in {raw_dir}")
    if not normalized_dir.exists() or not any(normalized_dir.glob("*.txt")):
        normalize_all()
    if not manifest_path.exists():
        split_all()
    if not skip_extract:
        extract_all(volume="all", limit=extract_limit, force=force)
    compress_all()
    return bootstrap_all(force=force)


def _render_bootstrap_result(result) -> str:
    from src.auto_bootstrap import proposal_summary

    lines = [f"{result['name']}: {result['status']}", f"path: {result['path']}"]
    if result.get("message"):
        lines.append(result["message"])
    else:
        lines.append(proposal_summary(result))
    return "\n".join(lines) + "\n"


def _render_init_book_results(results) -> str:
    from src.auto_bootstrap import proposal_summary

    lines = ["init-book proposals:"]
    for name, result in results.items():
        line = f"- {name}: {result['status']} ({result['path']})"
        if result.get("message"):
            line += f" - {result['message']}"
        else:
            line += f" - {proposal_summary(result)}"
        lines.append(line)
    lines.extend(
        [
            "",
            "Review and edit data/proposals/*.proposal.json, then apply each proposal explicitly:",
            "python3 main.py apply-bootstrap --name global_facts",
            "python3 main.py apply-bootstrap --name global_facts --confirm",
            "(repeat for entity_graph, continuation_anchor, style_examples, personas)",
        ]
    )
    return "\n".join(lines) + "\n"
