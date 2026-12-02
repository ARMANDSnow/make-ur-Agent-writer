import io
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import main


class CliIntegrationTests(unittest.TestCase):
    def run_cli(self, argv):
        with patch("sys.argv", ["main.py"] + argv):
            buf = io.StringIO()
            with redirect_stdout(buf):
                main.main()
            return buf.getvalue()

    def test_workspace_is_checked_after_loading_configuration(self) -> None:
        def inject_workspace():
            os.environ.setdefault("WORKSPACE_NAME", "configured-book")

        with patch.dict(os.environ), patch("src.config.load_dotenv_if_available", side_effect=inject_workspace), \
                patch("src.paths.probe_workspace_identity", return_value=None) as probe, \
                patch("src.cli.diagnostics.status_command") as status, redirect_stderr(io.StringIO()):
            os.environ.pop("WORKSPACE_NAME", None)
            for argv, expected in ((["status"], "configured-book"), (["--book", "explicit-book", "status"], "explicit-book")):
                with self.subTest(argv=argv), self.assertRaises(SystemExit) as stopped:
                    self.run_cli(argv)
                self.assertEqual(stopped.exception.code, 2)
                probe.assert_called_with(expected)
            status.assert_not_called()

    def test_auto_pipeline_cli_rejects_invalid_range_before_preparation(self) -> None:
        with patch("src.auto_pipeline._run_prepare_steps") as prepare, redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as stopped:
                self.run_cli(["auto-pipeline", "--chapters", "2", "--plan-chapters", "1"])
            self.assertEqual(stopped.exception.code, 2)
            prepare.assert_not_called()

    def test_cli_can_parse_commands_without_loading_model_or_web_services(self) -> None:
        result = subprocess.run(
            [
                sys.executable, "-c",
                "import main, sys\n"
                "args = main.build_parser().parse_args(['write-book'])\n"
                "assert callable(args.handler)\n"
                "assert not {'src.llm_client', 'litellm', 'src.web.server'} & sys.modules.keys()",
            ],
            cwd=Path(main.__file__).parent,
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(result.returncode, 0, msg=result.stderr)

    def test_write_and_readiness_forward_the_same_range_and_gates(self) -> None:
        options = ["--chapters", "7", "--resume-from", "4", "--replan-every", "2",
                   "--allow-missing-start-point", "--skip-external-review", "--tier", "mid"]
        expected = {
            "chapters": 7, "resume_from": 4, "replan_every": 2, "require_plan": True,
            "require_start_point": False, "require_external_review": False, "tier": "mid",
        }
        with patch("src.book_runner.check_write_readiness", return_value={}) as readiness:
            self.run_cli(["write-readiness", *options])
        readiness.assert_called_once_with(**expected)
        with patch("src.book_runner.run_write_book", return_value={}) as write:
            self.run_cli(["write-book", *options])
        for field, value in expected.items():
            self.assertEqual(write.call_args.kwargs[field], value, field)

    def test_status_manifest_review_and_cost_commands_dispatch(self) -> None:
        with patch("src.observability.status_report", return_value="# status\n"):
            self.assertIn("# status", self.run_cli(["status"]))
        with patch("src.observability.generate_manifest_report", return_value="data/chapter_manifest.md"):
            self.assertIn("Manifest report written", self.run_cli(["manifest-report"]))
        with patch("src.observability.generate_review_summary") as mock_summary:
            class FakePath:
                def read_text(self, encoding="utf-8"):
                    return "# review\n"

                def __str__(self):
                    return "outputs/reviews/review_summary.md"

            mock_summary.return_value = ({}, FakePath())
            self.assertIn("# review", self.run_cli(["review-summary"]))
        with patch("src.observability.check_report_snapshots", return_value={"checked": ["a.md"], "updated": False, "ok": True, "mismatches": {}}):
            self.assertIn("Report snapshots OK", self.run_cli(["check-reports"]))
        with patch(
            "src.observability.check_manifest_integrity",
            return_value={
                "chapters": 1,
                "volumes": {"v": 1},
                "errors": [],
                "warnings": [],
                "strict": False,
                "ok": True,
            },
        ):
            self.assertIn("Manifest Check", self.run_cli(["check-manifest"]))
        with patch(
            "src.cost_estimator.estimate_cost",
            return_value={
                "chapters": 0,
                "source_chars": 0,
                "estimated_source_tokens": 0,
                "llm_logged_calls": 0,
                "actual_prompt_tokens": 0,
                "actual_response_tokens": 0,
                "cache_read_tokens": 0,
                "cache_write_tokens": 0,
                "extract_calls": 0,
                "compress_calls": 0,
                "debate_calls": 36,
                "review_calls_per_written_chapter": 7,
                "note": "n",
            },
        ):
            self.assertIn("Cost Estimate", self.run_cli(["estimate-cost"]))
        with patch("src.preflight.run_preflight", return_value={"status": "ok", "fatal": [], "warn": [], "info": [], "next_steps": ["next"]}):
            self.assertIn("PREFLIGHT: ok", self.run_cli(["preflight"]))

    def test_check_reports_exits_nonzero_on_drift(self) -> None:
        with patch("src.observability.check_report_snapshots") as check:
            check.return_value = {
                "checked": ["a.md"],
                "updated": False,
                "ok": False,
                "mismatches": {"a.md": "--- a.md\n+++ a.md\n"},
            }
            with self.assertRaises(SystemExit) as raised:
                self.run_cli(["check-reports"])
            self.assertEqual(raised.exception.code, 1)

    def test_check_manifest_exits_nonzero_on_errors(self) -> None:
        with patch("src.observability.check_manifest_integrity") as check:
            check.return_value = {
                "chapters": 1,
                "volumes": {"v": 1},
                "errors": ["bad"],
                "warnings": [],
                "strict": False,
                "ok": False,
            }
            with self.assertRaises(SystemExit) as raised:
                self.run_cli(["check-manifest"])
            self.assertEqual(raised.exception.code, 1)

    def test_preflight_exits_nonzero_on_fatal(self) -> None:
        with patch(
            "src.preflight.run_preflight",
            return_value={"status": "fail", "fatal": ["bad"], "warn": [], "info": [], "next_steps": ["fix"]},
        ):
            with self.assertRaises(SystemExit) as raised:
                self.run_cli(["preflight"])
            self.assertEqual(raised.exception.code, 1)

    def test_run_all_small_mock_dispatches_steps(self) -> None:
        with patch("src.text_normalizer.normalize_all") as normalize, patch("src.chapter_splitter.split_all") as split, patch(
            "src.extractor.extract_all"
        ) as extract, patch("src.compressor.compress_all") as compress, patch("src.debater.run_debate") as debate, patch(
            "src.writer.write_chapters"
        ) as write:
            self.run_cli(["run-all", "--extract-limit", "2", "--chapters", "1", "--force"])
        normalize.assert_called_once()
        split.assert_called_once()
        extract.assert_called_once_with(volume="all", limit=2, force=True)
        compress.assert_called_once()
        debate.assert_called_once()
        write.assert_called_once_with(chapters=1, force=True)

    def test_init_book_runs_extract_compress_and_bootstrap(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cwd = os.getcwd()
            os.chdir(tmp)
            try:
                (Path("小说txt")).mkdir()
                (Path("小说txt") / "book.txt").write_text("text", encoding="utf-8")
                (Path("data") / "normalized_texts").mkdir(parents=True)
                (Path("data") / "normalized_texts" / "book.txt").write_text("text", encoding="utf-8")
                (Path("data") / "chapter_manifest.json").write_text("[]", encoding="utf-8")
                order = []
                with patch("src.extractor.extract_all", side_effect=lambda **kwargs: order.append("extract")) as extract, patch(
                    "src.compressor.compress_all", side_effect=lambda: order.append("compress")
                ), patch(
                    "src.auto_bootstrap.bootstrap_all",
                    side_effect=lambda force=False: order.append("bootstrap")
                    or {
                        "global_facts": {"name": "global_facts", "status": "written", "path": "p", "data": {"facts": []}},
                        "entity_graph": {"name": "entity_graph", "status": "written", "path": "p", "data": {}},
                        "continuation_anchor": {
                            "name": "continuation_anchor",
                            "status": "written",
                            "path": "p",
                            "data": {},
                        },
                        "style_examples": {"name": "style_examples", "status": "written", "path": "p", "data": {}},
                    },
                ):
                    main.init_book_pipeline(extract_limit=10)
                extract.assert_called_once_with(volume="all", limit=10, force=False)
                self.assertEqual(order, ["extract", "compress", "bootstrap"])
            finally:
                os.chdir(cwd)

    def test_init_book_skip_extract_does_not_call_extract(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cwd = os.getcwd()
            os.chdir(tmp)
            try:
                (Path("小说txt")).mkdir()
                (Path("小说txt") / "book.txt").write_text("text", encoding="utf-8")
                (Path("data") / "normalized_texts").mkdir(parents=True)
                (Path("data") / "normalized_texts" / "book.txt").write_text("text", encoding="utf-8")
                (Path("data") / "chapter_manifest.json").write_text("[]", encoding="utf-8")
                with patch("src.extractor.extract_all") as extract, patch("src.compressor.compress_all"), patch(
                    "src.auto_bootstrap.bootstrap_all",
                    return_value={
                        "global_facts": {"name": "global_facts", "status": "written", "path": "p", "data": {"facts": []}},
                        "entity_graph": {"name": "entity_graph", "status": "written", "path": "p", "data": {}},
                        "continuation_anchor": {
                            "name": "continuation_anchor",
                            "status": "written",
                            "path": "p",
                            "data": {},
                        },
                        "style_examples": {"name": "style_examples", "status": "written", "path": "p", "data": {}},
                    },
                ):
                    main.init_book_pipeline(skip_extract=True)
                extract.assert_not_called()
            finally:
                os.chdir(cwd)

    def test_debate_cli_topic_overrides_default(self) -> None:
        """Iter 016: `python3 main.py debate --topic "..."` must forward the
        topic to run_debate; absent --topic, default kwarg is used so the
        legacy validation-corpus topic still applies for the original
        workflow.
        """

        with patch("src.debater.run_debate") as run_debate:
            self.run_cli(["debate", "--topic", "雪后山门"])
            run_debate.assert_called_once_with(topic="雪后山门", force=False)
            run_debate.reset_mock()
            self.run_cli(["debate"])
            run_debate.assert_called_once_with(force=False)
            # iter 053a: --force 透传（归档三件套 + 全新辩论）。
            run_debate.reset_mock()
            self.run_cli(["debate", "--force"])
            run_debate.assert_called_once_with(force=True)

    def test_init_book_bootstrap_all_returns_six_proposal_keys(self) -> None:
        """Iter 016 + iter 026 code-review #3: bootstrap_all() must
        produce all six proposals so the wizard / auto-pipeline path
        gets source_excerpts too (it was previously only reachable via
        the standalone ``bootstrap-source-excerpts`` CLI subcommand).
        """

        from src.auto_bootstrap import bootstrap_all

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data" / "extracted_jsons").mkdir(parents=True)
            (root / "data" / "normalized_texts").mkdir(parents=True)
            (root / "data" / "normalized_texts" / "book.txt").write_text("第一行\n第二行\n", encoding="utf-8")
            results = bootstrap_all(root=root)
            self.assertEqual(
                set(results.keys()),
                {
                    "global_facts",
                    "entity_graph",
                    "continuation_anchor",
                    "style_examples",
                    "personas",
                    "source_excerpts",
                },
            )
            # The personas proposal must hit "written" status (mock LLM) and
            # the proposal file must exist on disk (assert inside the tmpdir
            # context so the path is still valid).
            personas = results["personas"]
            self.assertEqual(personas["status"], "written")
            self.assertTrue(Path(personas["path"]).exists())
            # Iter 026 code-review #3: source_excerpts also lands on disk.
            self.assertEqual(results["source_excerpts"]["status"], "written")
            self.assertTrue(Path(results["source_excerpts"]["path"]).exists())

    def test_book_flag_sets_workspace_name_env(self) -> None:
        """Iter 017: ``--book <name>`` is stripped from argv and exported as
        ``WORKSPACE_NAME`` so downstream ``paths.*`` calls see the workspace.
        """
        from src import paths

        saved = os.environ.get("WORKSPACE_NAME")
        try:
            os.environ.pop("WORKSPACE_NAME", None)
            # workspace-list is a fast read-only path that returns immediately
            # without touching the filesystem when workspaces/ is empty.
            self.run_cli(["--book", "abc", "workspace-list"])
            self.assertEqual(os.environ.get("WORKSPACE_NAME"), "abc")
            self.assertEqual(paths.workspace_name(), "abc")
        finally:
            if saved is None:
                os.environ.pop("WORKSPACE_NAME", None)
            else:
                os.environ["WORKSPACE_NAME"] = saved

    def test_workspace_init_creates_directory_structure(self) -> None:
        """Iter 017: workspace-init produces the four canonical subdirs."""
        from src import paths

        saved_ws = paths.WORKSPACE_DIR
        saved_env = os.environ.get("WORKSPACE_NAME")
        try:
            os.environ.pop("WORKSPACE_NAME", None)
            with tempfile.TemporaryDirectory() as tmp:
                paths.WORKSPACE_DIR = Path(tmp)
                # workspace_init reads paths.WORKSPACE_DIR at call time.
                out = self.run_cli(["workspace-init", "demo"])
                self.assertIn("workspace-init demo: created", out)
                for sub in ("小说txt", "data", "outputs", "logs"):
                    self.assertTrue((Path(tmp) / "demo" / sub).is_dir(), f"missing subdir: {sub}")
        finally:
            paths.WORKSPACE_DIR = saved_ws
            if saved_env is not None:
                os.environ["WORKSPACE_NAME"] = saved_env

    def test_workspace_import_dry_run_does_not_move(self) -> None:
        """Iter 017: workspace-import-current --dry-run lists planned moves
        but does not touch the filesystem."""
        from src import cli_workspace, paths

        saved_root_ws = paths.WORKSPACE_DIR
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            paths.WORKSPACE_DIR = tmp_path / "workspaces"
            # cli_workspace inspects ROOT directly for src dirs; use a stub
            # root with a data/ subdir that has a sentinel file.
            with patch.object(cli_workspace, "ROOT", tmp_path):
                (tmp_path / "data").mkdir()
                sentinel = tmp_path / "data" / "sentinel.json"
                sentinel.write_text("{}", encoding="utf-8")
                try:
                    result = cli_workspace.import_current("dry_target", dry_run=True)
                    self.assertTrue(result["dry_run"])
                    self.assertTrue(sentinel.exists(), "dry-run must not delete source")
                    target_data = paths.WORKSPACE_DIR / "dry_target" / "data"
                    self.assertFalse(target_data.exists(), "dry-run must not create target")
                finally:
                    paths.WORKSPACE_DIR = saved_root_ws

    def test_workspace_show_does_not_follow_unsafe_canonical_dir(self) -> None:
        from src import cli_workspace, paths

        saved_root_ws = paths.WORKSPACE_DIR
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            paths.WORKSPACE_DIR = base / "workspaces"
            target = paths.WORKSPACE_DIR / "unsafe"
            outside = base / "outside"
            target.mkdir(parents=True)
            outside.mkdir()
            marker = outside / "chapter_manifest.json"
            marker.write_text("outside", encoding="utf-8")
            (target / "data").symlink_to(outside, target_is_directory=True)
            try:
                summary = cli_workspace.show_workspace("unsafe")
                self.assertFalse(summary["exists"])
                self.assertEqual(marker.read_text(encoding="utf-8"), "outside")
            finally:
                paths.WORKSPACE_DIR = saved_root_ws

    def test_workspace_init_rejects_dangling_target_symlink(self) -> None:
        from src import cli_workspace, paths

        saved_root_ws = paths.WORKSPACE_DIR
        with tempfile.TemporaryDirectory() as tmp:
            paths.WORKSPACE_DIR = Path(tmp)
            target = paths.WORKSPACE_DIR / "unsafe"
            target.symlink_to(paths.WORKSPACE_DIR / "missing", target_is_directory=True)
            try:
                with self.assertRaises(FileExistsError):
                    cli_workspace.init_workspace("unsafe")
                self.assertTrue(target.is_symlink())
            finally:
                paths.WORKSPACE_DIR = saved_root_ws

    def test_workspace_import_rejects_legacy_canonical_symlink(self) -> None:
        from src import cli_workspace, paths

        saved_root_ws = paths.WORKSPACE_DIR
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            paths.WORKSPACE_DIR = base / "workspaces"
            paths.WORKSPACE_DIR.mkdir()
            outside = base / "outside"
            outside.mkdir()
            marker = outside / "marker.json"
            marker.write_text("outside", encoding="utf-8")
            (base / "data").symlink_to(outside, target_is_directory=True)
            try:
                with patch.object(cli_workspace, "ROOT", base):
                    with self.assertRaisesRegex(ValueError, "missing or unsafe"):
                        cli_workspace.import_current("target", dry_run=True)
                self.assertEqual(marker.read_text(encoding="utf-8"), "outside")
                self.assertFalse((paths.WORKSPACE_DIR / "target").exists())
            finally:
                paths.WORKSPACE_DIR = saved_root_ws


if __name__ == "__main__":
    unittest.main()
