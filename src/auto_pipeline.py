"""iter 026: 9-step SOP orchestration shared by CLI and WebUI.

This module is the single source of truth for "run the whole pipeline from
a raw novel txt all the way to ``chapter_01.md``". The same function is
called by both:

* ``main.py auto-pipeline`` — a CLI one-liner that ``verify.sh`` upgrades
  to in place of the legacy ``run-all`` smoke (which skips bootstrap-apply
  and plan-chapters).
* ``src/web/jobs.py`` — the WebUI background worker invoked by the
  onboarding wizard. The wizard does NOT re-implement step sequencing in
  JS; it uploads the source file and then polls a single job whose worker
  runs ``run_auto_pipeline``.

Keeping the orchestration here (instead of duplicating it in the wizard)
prevents the CLI / GUI from drifting on step ordering, default arguments,
or what counts as a successful step.

Mock-only acceptance: every step ultimately calls into LLM-using modules
that already honor ``OPENAI_MODEL=mock``; the orchestrator itself does no
LLM calls.
"""

from __future__ import annotations

from typing import Any, Callable, Dict, List, Optional

from .auto_bootstrap import (
    bootstrap_all,
    bootstrap_continuation_anchor,
    bootstrap_entity_graph,
    bootstrap_personas,
)
from .chapter_splitter import split_all
from .cli_apply_bootstrap import apply_bootstrap
from .compressor import compress_all
from .debater import run_debate
from .extractor import extract_all
from .pipeline_progress import PipelineProgress, ProgressCallback
from .plot_planner import generate_chapter_plan
from .run_params import INT_CAPS, MAX_EXTRACT_CHAPTERS, validate_float, validate_strict_int
from .safe_errors import safe_exception_text
from .text_normalizer import normalize_all
from .writer import write_chapters


# Step labels are part of the public API: the WebUI's progress bar shows
# these to the user and tests assert progress_cb is called with these
# exact strings in this exact order. Reorder = breaking change.
STEPS = (
    "normalize",
    "split",
    "extract",
    "compress",
    "bootstrap",
    "apply-bootstrap",
    "debate",
    "plan-chapters",
    "write",
)


def prepare_source(progress: PipelineProgress) -> Dict[str, Any]:
    """Normalize and split the source before any model-backed step."""
    progress.begin("normalize")
    normalized = normalize_all()
    progress.begin("split")
    chapters = split_all()
    if not chapters:
        raise ValueError(
            "uploaded text produced 0 chapters after split; no recognizable "
            "chapter headings (第N章 / Chapter N) were found"
        )
    return {"normalize": normalized, "split": chapters}


def _run_prepare_steps(
    *,
    progress_cb: Optional[ProgressCallback] = None,
    total: int,
    emit_done: bool = False,
    skip_extract: bool = False,
    extract_limit: Optional[int] = 5,
    force: bool = False,
    budget_check: Optional[Callable[[], None]] = None,
) -> Dict[str, Any]:
    """Run the first 6 SOP steps (normalize → apply-bootstrap), shared by
    ``run_auto_pipeline`` (full 9-step run) and the WebUI workbench's
    ``prepare-greenfield`` composite step (stage ① only).

    iter 048a: the ``total`` denominator is parameterized so the same six
    steps render as ``index / 9`` inside the full pipeline (``total=9,
    emit_done=False`` — debate/plan/write still follow) OR remap to a
    standalone ``index / 6`` → ``("done", 1.0)`` bar for the workbench
    (``total=6, emit_done=True``). This keeps ``run_auto_pipeline``'s public
    progress contract byte-identical — see tests/test_auto_pipeline.py,
    which asserts the 9 step labels in order plus the ``("done", 1.0)``
    sentinel — while giving the composite step its own self-contained
    0→100% progress bar.

    Returns a dict keyed by the 6 prep step labels; the full pipeline keeps
    appending debate / plan-chapters / write to the same dict.
    """

    progress = PipelineProgress(STEPS, progress_cb, total=total)
    results = prepare_source(progress)

    progress.begin("extract")
    if skip_extract:
        results["extract"] = {"skipped": True}
    else:
        # iter058 #2: onboarding/prepare must NOT build the KB (compress →
        # bootstrap → debate → write) on a silently-degraded extraction set.
        # raise_on_failure=True aborts loudly; extracted chapters are already on
        # disk so a resume re-runs only the failures. Aligns with
        # rebuild_for_start, which already opts in.
        results["extract"] = extract_all(
            volume="all", limit=extract_limit, force=force, raise_on_failure=True,
            progress_cb=progress.within("extract"),
        )
        if budget_check is not None:
            budget_check()  # iter058 #1: stop before compress if extract blew the cap

    progress.begin("compress")
    results["compress"] = compress_all(progress_cb=progress.within("compress"))
    if budget_check is not None:
        budget_check()

    progress.begin("bootstrap")
    proposals = bootstrap_all(force=force, progress_cb=progress.within("bootstrap"))
    results["bootstrap"] = proposals
    if budget_check is not None:
        budget_check()

    # ``bootstrap_all`` returns a dict whose keys are exactly the proposal
    # names ``apply_bootstrap`` knows how to consume. Iterating the keys
    # keeps the two in sync — if bootstrap_all ever adds a proposal we'd
    # apply it automatically without code change here.
    #
    # Per-proposal try/except: in mock mode the LLM returns canned data
    # that may reference non-existent files (e.g. style_examples points
    # ``source_file`` at ``data/normalized_texts/mock.txt`` regardless of
    # what's actually on disk). In real mode a single proposal whose
    # schema is malformed also shouldn't kill the whole onboarding —
    # the writer can fall back to generic style guidance.
    #
    # Iter 026 code-review #4: catch only the failure modes a proposal
    # legitimately exhibits (missing source file / malformed payload).
    # PermissionError, KeyError, MemoryError, ImportError, etc. signal
    # a real environment problem and must propagate so the user sees a
    # trace_id that points to the root cause instead of cascading
    # 'apply_failed' → opaque downstream failure 3 steps later.
    progress.begin("apply-bootstrap")
    applied: Dict[str, Any] = {}
    for name in proposals.keys():
        try:
            applied[name] = apply_bootstrap(name, confirm=True)
        except (FileNotFoundError, ValueError) as exc:
            # ``json.JSONDecodeError`` is a ``ValueError`` subclass, so
            # corrupt-proposal-file failures also land here.
            applied[name] = {
                "name": name,
                "status": "apply_failed",
                "error": safe_exception_text(exc),
            }
    results["apply-bootstrap"] = applied

    if emit_done:
        progress.done()
    return results


class AutoPipelineInputError(ValueError):
    """An input or start-point prerequisite prevents the pipeline from starting."""


def _pipeline_count(value: Any, key: str, *, minimum: int, maximum: int | None) -> int:
    error, count = validate_strict_int(value, key, minimum=minimum, maximum=maximum)
    if error:
        raise AutoPipelineInputError(error)
    return count


def run_auto_pipeline(
    *,
    target_chapters: int = 1,
    progress_cb: Optional[ProgressCallback] = None,
    skip_extract: bool = False,
    extract_limit: Optional[int] = 5,
    force: bool = False,
    plan_chapters_target: Optional[int] = None,
    require_start_point: bool = False,
    budget_cny: float = 0.0,
) -> Dict[str, Any]:
    """Run the 9-step SOP under the workspace write lock."""
    from . import start_point
    from .workspace_lock import acquire_write_lock

    for key, value in (
        ("force", force), ("skip_extract", skip_extract), ("require_start_point", require_start_point),
    ):
        if not isinstance(value, bool):
            raise AutoPipelineInputError(f"{key} must be a boolean")

    _, minimum, maximum = INT_CAPS["chapters"]
    target_chapters = _pipeline_count(target_chapters, "target_chapters", minimum=minimum, maximum=maximum)
    if plan_chapters_target is not None:
        _, minimum, maximum = INT_CAPS["target_chapters"]
        plan_chapters_target = _pipeline_count(
            plan_chapters_target, "plan_chapters_target", minimum=minimum, maximum=maximum,
        )
        if plan_chapters_target < target_chapters:
            raise AutoPipelineInputError("plan_chapters_target must cover target_chapters")
    if extract_limit is not None:
        extract_limit = _pipeline_count(extract_limit, "extract_limit", minimum=1, maximum=MAX_EXTRACT_CHAPTERS)
    error, budget_cny = validate_float(budget_cny, "budget_cny")
    if error:
        raise AutoPipelineInputError(error)

    with acquire_write_lock(source="auto-pipeline"):
        from .continuation import needs_decision

        if needs_decision():
            raise AutoPipelineInputError("story_decision_required")
        if "start_point_missing" in start_point.enforce_consistency(require_start_point=require_start_point):
            raise AutoPipelineInputError("start point is required before auto-pipeline; run set-start-point first")
        return _run_auto_pipeline_unlocked(
            target_chapters=target_chapters,
            progress_cb=progress_cb,
            skip_extract=skip_extract,
            extract_limit=extract_limit,
            force=force,
            plan_chapters_target=plan_chapters_target,
            require_start_point=require_start_point,
            budget_cny=budget_cny,
        )


def _run_auto_pipeline_unlocked(
    *,
    target_chapters: int = 1,
    progress_cb: Optional[ProgressCallback] = None,
    skip_extract: bool = False,
    extract_limit: Optional[int] = 5,
    force: bool = False,
    plan_chapters_target: Optional[int] = None,
    require_start_point: bool = False,
    budget_cny: float = 0.0,
) -> Dict[str, Any]:
    """Run the 9-step SOP end-to-end against the active workspace.

    The active workspace is resolved by ``src.paths.workspace_name()``,
    which reads ``WORKSPACE_NAME`` (or ``BOOK``) from the environment.
    The WebUI sets this via ``src.web.workspace_ctx.use_workspace``; the
    CLI honors ``--book`` via ``main._consume_book_pre_arg``.

    Args:
        target_chapters: How many chapters ``write_chapters`` should
            produce. Defaults to 1 because the wizard's first run only
            needs to prove ch1 lands; users grow the corpus afterward
            via ``write_book.sh``.
        progress_cb: Optional callback ``(step_label, fraction)`` invoked
            once per step boundary BEFORE the step runs. ``fraction`` is
            ``step_index / len(STEPS)`` so the UI can render a 9-segment
            progress bar. After the final step a sentinel call
            ``("done", 1.0)`` fires so consumers don't need a "did the
            last step finish" guard.
        skip_extract: When True, skip the extract step. Useful for tests
            that pre-seed ``data/extracted_jsons/`` or for re-runs after
            a partial failure.
        extract_limit: Per-call cap forwarded to ``extract_all``. None =
            no cap. Defaults to 5 to keep onboarding cheap in mock mode.
        force: Forwarded to extract / bootstrap / write where supported.
        plan_chapters_target: Override the chapter_plan size. None lets
            the planner use its built-in default (typically 5+ for usable
            outline depth). An explicit plan must cover the requested chapters.
        budget_cny: Optional CNY cost ceiling. 0 (default) = uncapped and
            byte-identical to the legacy path. When > 0, cost is settled via
            ``cost_estimator.estimate_cost_since`` after each LLM-spending step
            and ``book_runner.BudgetExceeded`` is raised on breach (stopping
            before the next step). iter058 #1: the onboarding wizard's budget
            field used to be silently dropped here.

    Returns:
        A dict keyed by step label whose values are each step's native
        return type (e.g. ``normalize`` returns the manifest list,
        ``apply-bootstrap`` returns a dict of per-proposal apply results).
        On exception the partial dict is NOT returned — the exception
        propagates and the caller decides how to surface it.
    """

    total = len(STEPS)

    from .cost_estimator import pipeline_budget_check
    _budget_check = None
    if budget_cny > 0:
        from .book_runner import _llm_log_line_count

        _budget_check = pipeline_budget_check(budget_cny, _llm_log_line_count())

    # iter 048a: steps 1-6 (normalize → apply-bootstrap) live in
    # _run_prepare_steps so the WebUI workbench can run just the prep phase
    # as its ``prepare-greenfield`` composite step. total=9 keeps fractions
    # byte-identical to the legacy inline version; emit_done=False because
    # debate/plan/write/done still follow below.
    results = _run_prepare_steps(
        progress_cb=progress_cb,
        total=total,
        emit_done=False,
        skip_extract=skip_extract,
        extract_limit=extract_limit,
        force=force,
        budget_check=_budget_check,
    )

    progress = PipelineProgress(STEPS, progress_cb)
    progress.begin("debate")
    # iter 054: debate was the ONLY pipeline step that dropped `force` —
    # plan-chapters and write below both forward it. Without this, an
    # `auto-pipeline --force` could not force a fresh debate: a stale /
    # inconsistent outputs/debate/ trio (e.g. a log truncated mid-run on a
    # prior pass, leaving debate_log.jsonl headless while decisions.json
    # carries fingerprint metadata) tripped run_debate's resume integrity
    # guard (debater.py:237) and aborted the whole pipeline — exactly the
    # deterministic verify.sh failure. force=True archives the old trio and
    # re-debates; the default (force=False) path stays byte-identical (resume).
    results["debate"] = run_debate(force=force, progress_cb=progress.within("debate"))
    if _budget_check is not None:
        _budget_check()

    progress.begin("plan-chapters")
    plan_target = plan_chapters_target
    if plan_target is None:
        # Ensure the plan is at least as long as what we're about to
        # write — writer needs chapter_plan[i] for chapter i.
        plan_target = max(target_chapters, 5)
    # Iter 027 bug-sweep F1: plumb require_start_point through so CLI callers
    # resuming an existing book enforce the same gate as scripts/write_book.sh.
    # Default False to preserve greenfield WebUI wizard onboarding (no prior
    # start point exists when a new book is first uploaded).
    results["plan-chapters"] = generate_chapter_plan(
        target_chapters=plan_target,
        force=force,
        require_start_point=require_start_point,
    )
    if _budget_check is not None:
        _budget_check()

    progress.begin("write")
    results["write"] = write_chapters(
        chapters=target_chapters, force=force, progress_cb=progress.within("write"),
        budget_check_cb=_budget_check,
    )
    if _budget_check is not None:
        _budget_check()

    progress.done()
    return results


def rebuild_for_start(
    *,
    window: int = 10,
    reextract: bool = False,
    no_chunk: bool = False,
    apply: bool = True,
    progress_cb: Optional[ProgressCallback] = None,
    budget_check: Optional[Callable[[], None]] = None,
    read_window: Optional[Callable[[set, Callable], list]] = None,
) -> Dict[str, Any]:
    """iter 054b: one-shot 底座 rebuild after set-start-point moves the start.

    Fills the longzu 4-step manual firefight (补提取 → recompress →
    bootstrap-graph --force → bootstrap-anchor --force → apply) that no single
    command orchestrated — 换书/换深起点 必重演 (AGENT_HANDOFF 缺口 A). Chains,
    in order:

      1. extract the K-chapter window before+incl the start (extract_all
         chapter_ids=) so the coverage 闸 passes and the base reflects the
         pre-start state. Fills gaps only unless ``reextract`` (extractions are
         start-agnostic chapter facts — re-running good ones just burns money).
      2. compress → KB.
      3. bootstrap-graph --force: rebuild the entity_graph proposal against the
         new start (its key_facts are now start-bounded — 054b base seal). The
         054b stale sidecar would force this anyway; --force is explicit.
      4. bootstrap-anchor --force: rebuild the continuation anchor.
      5. apply entity_graph + continuation_anchor (confirm=True) so the freshly
         built proposals become the live base (+ stamp their start sidecars).

    Requires a start point; greenfield has no source book to rebuild against
    (raises ValueError — 铁律④ no-start path untouched).
    """
    from . import start_point

    start = start_point.get_start_chapter_id()
    if not start:
        raise ValueError(
            "rebuild-for-start requires a start point; run `set-start-point` first"
        )
    # K chapters incl. start = (K-1) before start + the start chapter itself,
    # matching extraction_coverage_failures(k)'s [idx-k+1 : idx+1] window.
    before = start_point.chapters_before_start(k=max(0, window - 1))
    window_ids = {str(c.get("chapter_id")) for c in before if c.get("chapter_id")}
    window_ids.add(start)

    # A freshly imported workspace has no per-book persona binding yet.  The
    # next workbench stage (debate) deliberately refuses to fall back to the
    # legacy validation-corpus personas, so the rebuild transaction must fill
    # that prerequisite as well.  Existing, user-reviewed personas are kept
    # untouched when merely moving the continuation start point.
    from .persona_loader import load_personas

    needs_personas = read_window is not None or load_personas() is None
    labels = ["extract", "compress"]
    if needs_personas:
        labels.append("bootstrap-personas")
    labels += ["bootstrap-graph", "bootstrap-anchor"]
    if apply:
        if needs_personas:
            labels.append("apply-personas")
        labels += ["apply-entity-graph", "apply-anchor"]
    progress = PipelineProgress(labels, progress_cb)

    steps: Dict[str, Any] = {}
    progress.begin("extract")
    # iter054c: abort loudly if any window chapter fails to extract (e.g. relay
    # outage) rather than bootstrap a base on a silently-degraded set. Chapters
    # that did extract persist on disk, so a re-run resumes only the failures.
    steps["extract"] = read_window(window_ids, progress.within("extract")) if read_window else extract_all(
        volume="all", force=reextract, chapter_ids=window_ids, raise_on_failure=True,
        no_chunk=no_chunk, progress_cb=progress.within("extract"),
    )
    # iter068 (Cluster D): in-loop budget settle between LLM-spending stages so a
    # real model stops early on breach instead of running the whole window first.
    if budget_check is not None:
        budget_check()
    progress.begin("compress")
    # A selective reading must be carried through all downstream prompts.
    # Reopening the full corpus here would invalidate the coverage shown to the author.
    selection = {"selected": steps["extract"]} if read_window else {}
    steps["compress"] = compress_all(progress_cb=progress.within("compress"), **selection)
    if budget_check is not None:
        budget_check()
    if needs_personas:
        progress.begin("bootstrap-personas")
        steps["bootstrap_personas"] = bootstrap_personas(force=True, **selection)
        if budget_check is not None:
            budget_check()
    progress.begin("bootstrap-graph")
    steps["bootstrap_graph"] = bootstrap_entity_graph(force=True, **selection)
    if budget_check is not None:
        budget_check()
    progress.begin("bootstrap-anchor")
    steps["bootstrap_anchor"] = bootstrap_continuation_anchor(force=True)
    if budget_check is not None:
        budget_check()
    if apply:
        if needs_personas:
            progress.begin("apply-personas")
            steps["apply_personas"] = apply_bootstrap("personas", confirm=True)
        progress.begin("apply-entity-graph")
        steps["apply_entity_graph"] = apply_bootstrap("entity_graph", confirm=True)
        progress.begin("apply-anchor")
        steps["apply_anchor"] = apply_bootstrap("continuation_anchor", confirm=True)
    progress.done()
    return {
        "start_chapter_id": start,
        "window_chapter_ids": sorted(window_ids),
        "steps": steps,
    }


def ingest_to_start(start_name: str) -> Dict[str, Any]:
    """iter 054d: physically bound the corpus to <= the start chapter.

    The production-default ingestion mode (用户拍板主线机制 — "做成机制保证"的
    直接兑现): the user is continuing their OWN book from a known break point,
    so post-start chapters should never enter the workspace at all. After
    normalize+split produce the full manifest, this:

      1. sets the start point (resolves ``start_name`` against the full
         manifest — chapter_id or volume_id, same as set-start-point);
      2. physically truncates each normalized-texts volume file to its
         before-start line limit (reusing start_point.before_start_line_limit:
         a volume entirely after the start is deleted; the start's own volume
         is truncated to the start chapter's end_line; volumes fully before the
         start are untouched);
      3. rewrites chapter_manifest.json to keep only chapters <= the start.

    Downstream extract/compress/bootstrap/excerpt/style/anchor then sample a
    corpus that PHYSICALLY contains no post-start content — the 054a/b
    is_after_start filters degrade to no-ops (纵深 backstop, not load-bearing).
    This is the structural fix the filters only approximate.

    The source txt under 小说txt/ is untouched, so the full corpus stays
    recoverable by re-running normalize+split with a later/no start (capstone
    keeps the full corpus and uses the 054a/b filter mode instead — 不互斥).

    Greenfield note: this is opt-in by command; the no-start ingestion path
    (auto-pipeline / wizard) is unchanged (铁律④).
    """
    from . import paths, start_point
    from .state import write_text_atomic
    from .utils import read_json, write_json

    normalize_all()
    split_all()
    manifest = read_json(paths.chapter_manifest_path(), []) or []
    if not manifest:
        raise ValueError(
            "ingest-to-start: no chapters after split; check the uploaded txt"
        )
    # set_start_point resolves chapter_id/volume_id against the full manifest
    # and raises ValueError if it matches neither.
    start_point.set_start_point(start_name)
    start_cid = start_point.get_start_chapter_id()
    start_idx = next(
        (i for i, c in enumerate(manifest) if str(c.get("chapter_id")) == start_cid),
        None,
    )
    if start_idx is None:
        raise ValueError(
            f"ingest-to-start: resolved start {start_cid!r} not found in manifest"
        )

    # Physically clamp each volume file. before_start_line_limit reads the
    # FULL manifest (still on disk — we rewrite it only after this loop), so
    # the per-volume limits are computed against the complete chapter map.
    norm_dir = paths.normalized_dir()
    truncated: List[str] = []
    deleted: List[str] = []
    for path in sorted(norm_dir.glob("*.txt")):
        limit = start_point.before_start_line_limit(path.name)
        if limit == 0:
            # whole volume is after the start → no legitimate content remains
            path.unlink()
            deleted.append(path.name)
        elif limit is not None:
            lines = path.read_text(encoding="utf-8").splitlines()
            if len(lines) > limit:
                write_text_atomic(path, "\n".join(lines[:limit]).strip() + "\n")
                truncated.append(path.name)

    kept = manifest[: start_idx + 1]
    write_json(paths.chapter_manifest_path(), kept)
    return {
        "start_chapter_id": start_cid,
        "kept_chapters": len(kept),
        "dropped_chapters": len(manifest) - len(kept),
        "truncated_volumes": truncated,
        "deleted_volumes": deleted,
    }
