import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from src.extractor import ExtractionBatchFailure, extract_all, retry_failures
from src.llm_client import LLMClient, LLMProviderFailure


class ExtractorFailureIsolationTests(unittest.TestCase):
    def test_batch_validates_selected_text_before_any_request(self) -> None:
        from src import paths, start_point
        from src.utils import write_json
        from src.web.workspace_ctx import use_workspace

        with tempfile.TemporaryDirectory() as tmp, patch("src.paths.WORKSPACE_DIR", Path(tmp)), use_workspace("sample"):
            root = paths.workspace_root()
            normalized = paths.normalized_dir()
            normalized.mkdir(parents=True)
            (normalized / "v.txt").write_text("first\nsecond\n", encoding="utf-8")
            other = Path(tmp) / "neighbor.txt"
            other.write_text("unrelated", encoding="utf-8")
            (normalized / "linked.txt").symlink_to(other)
            row = {"chapter_id": "one", "volume_id": "v", "title": "one", "source_file": "v.txt",
                   "normalized_file": "data/normalized_texts/v.txt", "start_line": 1, "end_line": 1}
            for change in (
                {"normalized_file": str(other)}, {"normalized_file": "linked.txt"},
                {"volume_id": []}, {"chapter_id": "../invalid"}, {"end_line": 3},
                {"end_line": True}, {"start_line": 2, "end_line": 1}, {"title": None},
                {"chapter_id": "one"},
            ):
                with self.subTest(change=change):
                    bad = {**row, "chapter_id": "two", **change}
                    write_json(paths.chapter_manifest_path(), {"entries": [row, bad]})
                    with patch("src.extractor.LLMClient") as client:
                        with self.assertRaises((ValueError, OSError)):
                            extract_all(force=True)
                        client.assert_not_called()
            # Source-only legacy rows also stay inside the selected workspace.
            write_json(paths.chapter_manifest_path(), [{**row, "normalized_file": "", "source_file": str(other)}])
            self.assertEqual(start_point.load_chapter_text("one"), "")
            self.assertFalse((root / "data" / "extracted_jsons" / "one.json").exists())

    def test_cached_chapter_still_skips_missing_source_text(self) -> None:
        from src import paths
        from src.utils import write_json
        from src.web.workspace_ctx import use_workspace

        with tempfile.TemporaryDirectory() as tmp, patch("src.paths.WORKSPACE_DIR", Path(tmp)), use_workspace("sample"):
            write_json(paths.chapter_manifest_path(), [{"chapter_id": "one", "volume_id": "v"}])
            cached = {"chapter_id": "one", "volume_id": "v", "summary": "saved"}
            write_json(paths.extracted_dir() / "one.json", cached)
            with patch("src.extractor.chapter_text") as read, patch.object(LLMClient, "complete_json") as complete:
                self.assertEqual(extract_all(), [cached])
                read.assert_not_called()
                complete.assert_not_called()

    def test_concurrent_cache_published_after_snapshot_is_used_before_model(self) -> None:
        from src import paths
        from src.utils import write_json
        from src.web.workspace_ctx import use_workspace

        with tempfile.TemporaryDirectory() as tmp, patch("src.paths.WORKSPACE_DIR", Path(tmp)), use_workspace("sample"):
            paths.normalized_dir().mkdir(parents=True)
            (paths.normalized_dir() / "v.txt").write_text("first\n", encoding="utf-8")
            row = {"chapter_id": "one", "volume_id": "v", "title": "first", "source_file": "v.txt",
                   "normalized_file": "v.txt", "start_line": 1, "end_line": 1}
            write_json(paths.chapter_manifest_path(), [row])
            cached = {"chapter_id": "one", "volume_id": "v", "summary": "concurrent"}
            output = paths.extracted_dir() / "one.json"

            def publish_cache(_step, _fraction):
                write_json(output, cached)

            with patch.object(LLMClient, "complete_json") as complete:
                self.assertEqual(extract_all(progress_cb=publish_cache), [cached])
                complete.assert_not_called()
            self.assertEqual(json.loads(output.read_bytes()), cached)

            with patch.object(LLMClient, "complete_json") as complete:
                with self.assertRaisesRegex(ValueError, "cached extraction changed"):
                    extract_all(progress_cb=lambda _step, _fraction: output.unlink())
                complete.assert_not_called()

    def test_later_cache_and_rolling_artifacts_checked_before_first_request(self) -> None:
        from src import paths
        from src.utils import write_json
        from src.web.workspace_ctx import use_workspace

        with tempfile.TemporaryDirectory() as tmp, patch("src.paths.WORKSPACE_DIR", Path(tmp)), use_workspace("sample"):
            paths.normalized_dir().mkdir(parents=True)
            (paths.normalized_dir() / "v.txt").write_text("text\n", encoding="utf-8")
            row = {"chapter_id": "one", "volume_id": "v", "title": "", "source_file": "v.txt",
                   "normalized_file": "v.txt", "start_line": 1, "end_line": 1}
            write_json(paths.chapter_manifest_path(), [row, {**row, "chapter_id": "two", "volume_id": "v2"}])
            other = Path(tmp) / "neighbor.json"
            write_json(other, {"summary": "not in this workspace"})
            for path in (paths.extracted_dir() / "two.json", paths.rolling_summaries_dir() / "v2.json"):
                path.parent.mkdir(parents=True, exist_ok=True)
                for link in (False, True):
                    with self.subTest(artifact=path.name, link=link):
                        if link:
                            path.symlink_to(other)
                        else:
                            path.write_text("[", encoding="utf-8")
                        with patch("src.extractor.LLMClient") as client:
                            with self.assertRaises((ValueError, OSError)):
                                extract_all()
                            client.assert_not_called()
                        path.unlink()

    def test_submission_unknown_aborts_batch_before_next_chapter(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.enterContext(patch("src.paths.ROOT", root))
            norm_dir = root / "data" / "normalized_texts"
            norm_dir.mkdir(parents=True)
            normalized = norm_dir / "book.txt"
            normalized.write_text("第一章\n正文\n第二章\n正文\n", encoding="utf-8")
            manifest = [
                {
                    "chapter_id": f"book_ch00{number}",
                    "volume_id": "book",
                    "source_file": "synthetic.txt",
                    "normalized_file": str(normalized),
                    "title": f"chapter {number}",
                    "start_line": 1 if number == 1 else 3,
                    "end_line": 2 if number == 1 else 4,
                    "char_count": 10,
                }
                for number in (1, 2)
            ]
            terminal = LLMProviderFailure(
                reason="submission_unknown",
                error_type="TimeoutError",
                attempts=1,
            )
            with patch("src.extractor.load_manifest", return_value=manifest), patch(
                "src.extractor.EXTRACTED_DIR", root / "extracted"
            ), patch("src.extractor.FAILURES_DIR", root / "failures"), patch(
                "src.extractor.ROLLING_DIR", root / "rolling"
            ), patch.object(LLMClient, "complete_json", side_effect=terminal) as complete:
                with self.assertRaises(LLMProviderFailure) as raised:
                    extract_all(volume="all", force=True)
            self.assertIs(raised.exception, terminal)
            self.assertEqual(complete.call_count, 1)

    def test_one_chapter_fails_others_continue(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            fail_dir = tmp / "extraction_failures"
            extracted_dir = tmp / "extracted_jsons"
            rolling_dir = tmp / "rolling_summaries"
            extracted_dir.mkdir(parents=True)

            self.enterContext(patch("src.paths.ROOT", tmp))
            norm_dir = tmp / "data" / "normalized_texts"
            norm_dir.mkdir(parents=True)
            norm_file = norm_dir / "longzu_1.txt"
            norm_file.write_text("第一章 开始\n章节正文内容\n更多内容\n第二章 继续\n第二章正文\n更多内容\n", encoding="utf-8")

            manifest = [
                {
                    "chapter_id": "longzu_1_ch001",
                    "volume_id": "longzu_1",
                    "source_file": "test.txt",
                    "normalized_file": str(norm_file),
                    "title": "第一章 开始",
                    "start_line": 1,
                    "end_line": 3,
                    "char_count": 30,
                },
                {
                    "chapter_id": "longzu_1_ch002",
                    "volume_id": "longzu_1",
                    "source_file": "test.txt",
                    "normalized_file": str(norm_file),
                    "title": "第二章 继续",
                    "start_line": 4,
                    "end_line": 6,
                    "char_count": 30,
                },
            ]

            original_complete_json = LLMClient.complete_json

            def failing_json(self, messages, response_model):
                user = "\n".join(m.get("content", "") for m in messages if m.get("role") == "user")
                if "longzu_1_ch001" in user:
                    raise RuntimeError("simulated extract failure")
                return original_complete_json(self, messages, response_model)

            with patch("src.extractor.load_manifest", return_value=manifest), patch(
                "src.extractor.EXTRACTED_DIR", extracted_dir
            ), patch("src.extractor.FAILURES_DIR", fail_dir), patch(
                "src.extractor.ROLLING_DIR", rolling_dir
            ), patch(
                "src.llm_client.LLMClient.complete_json", failing_json
            ):
                results = extract_all(volume="all", force=True)

            self.assertEqual(len(results), 1)
            self.assertEqual(results[0]["chapter_id"], "longzu_1_ch002")

            failure_file = fail_dir / "longzu_1_ch001.json"
            self.assertTrue(failure_file.exists())
            failure_data = json.loads(failure_file.read_text(encoding="utf-8"))
            self.assertEqual(failure_data["chapter_id"], "longzu_1_ch001")
            self.assertIn("operation_failed:RuntimeError", failure_data["error"])
            self.assertNotIn("simulated extract failure", failure_data["error"])
            self.assertIn("last_error", failure_data)
            self.assertEqual(failure_data["retry_count"], 1)
            self.assertTrue((rolling_dir / "longzu_1.json").exists())

    def test_raise_on_failure_surfaces_batch_after_processing_all(self) -> None:
        # iter054c: raise_on_failure=True must (a) still process every chapter
        # (the one that succeeds is written to disk — batch not aborted mid-way),
        # then (b) raise ExtractionBatchFailure exposing the failed ids, so
        # rebuild-for-start aborts instead of bootstrapping a degraded base.
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            fail_dir = tmp / "extraction_failures"
            extracted_dir = tmp / "extracted_jsons"
            rolling_dir = tmp / "rolling_summaries"
            extracted_dir.mkdir(parents=True)
            self.enterContext(patch("src.paths.ROOT", tmp))
            norm_dir = tmp / "data" / "normalized_texts"
            norm_dir.mkdir(parents=True)
            norm_file = norm_dir / "longzu_1.txt"
            norm_file.write_text(
                "第一章 开始\n章节正文内容\n更多内容\n第二章 继续\n第二章正文\n更多内容\n",
                encoding="utf-8",
            )
            manifest = [
                {
                    "chapter_id": "longzu_1_ch001",
                    "volume_id": "longzu_1",
                    "source_file": "test.txt",
                    "normalized_file": str(norm_file),
                    "title": "第一章 开始",
                    "start_line": 1,
                    "end_line": 3,
                    "char_count": 30,
                },
                {
                    "chapter_id": "longzu_1_ch002",
                    "volume_id": "longzu_1",
                    "source_file": "test.txt",
                    "normalized_file": str(norm_file),
                    "title": "第二章 继续",
                    "start_line": 4,
                    "end_line": 6,
                    "char_count": 30,
                },
            ]
            original_complete_json = LLMClient.complete_json

            def failing_json(self, messages, response_model):
                user = "\n".join(m.get("content", "") for m in messages if m.get("role") == "user")
                if "longzu_1_ch001" in user:
                    raise RuntimeError("simulated extract failure")
                return original_complete_json(self, messages, response_model)

            with patch("src.extractor.load_manifest", return_value=manifest), patch(
                "src.extractor.EXTRACTED_DIR", extracted_dir
            ), patch("src.extractor.FAILURES_DIR", fail_dir), patch(
                "src.extractor.ROLLING_DIR", rolling_dir
            ), patch(
                "src.llm_client.LLMClient.complete_json", failing_json
            ):
                with self.assertRaises(ExtractionBatchFailure) as ctx:
                    extract_all(volume="all", force=True, raise_on_failure=True)

            # failure fact exposed to the caller
            self.assertEqual(ctx.exception.failed_ids, ["longzu_1_ch001"])
            self.assertEqual(ctx.exception.extracted, 1)
            # the chapter that DID succeed was still written (batch ran to the end)
            self.assertTrue((extracted_dir / "longzu_1_ch002.json").exists())
            self.assertTrue((fail_dir / "longzu_1_ch001.json").exists())

    def test_retry_failures_clears_failure_after_success(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            fail_dir = tmp / "extraction_failures"
            extracted_dir = tmp / "extracted_jsons"
            rolling_dir = tmp / "rolling_summaries"
            fail_dir.mkdir(parents=True)
            extracted_dir.mkdir(parents=True)
            self.enterContext(patch("src.paths.ROOT", tmp))
            norm_dir = tmp / "data" / "normalized_texts"
            norm_dir.mkdir(parents=True)
            norm_file = norm_dir / "longzu_1.txt"
            norm_file.write_text("第一章 开始\n正文\n", encoding="utf-8")
            (fail_dir / "longzu_1_ch001.json").write_text(
                json.dumps({"chapter_id": "longzu_1_ch001", "retry_count": 1}), encoding="utf-8"
            )
            manifest = [
                {
                    "chapter_id": "longzu_1_ch001",
                    "volume_id": "longzu_1",
                    "source_file": "test.txt",
                    "normalized_file": str(norm_file),
                    "title": "第一章 开始",
                    "start_line": 1,
                    "end_line": 2,
                    "char_count": 10,
                }
            ]
            with patch("src.extractor.load_manifest", return_value=manifest), patch(
                "src.extractor.EXTRACTED_DIR", extracted_dir
            ), patch("src.extractor.FAILURES_DIR", fail_dir), patch("src.extractor.ROLLING_DIR", rolling_dir):
                results = retry_failures()
            self.assertEqual(len(results), 1)
            self.assertFalse((fail_dir / "longzu_1_ch001.json").exists())
            self.assertTrue((extracted_dir / "longzu_1_ch001.json").exists())

    def test_existing_rolling_summary_is_used_in_prompt(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            extracted_dir = tmp / "extracted_jsons"
            rolling_dir = tmp / "rolling_summaries"
            extracted_dir.mkdir(parents=True)
            rolling_dir.mkdir(parents=True)
            (rolling_dir / "longzu_1.json").write_text(
                json.dumps({"previous_summaries": ["prev summary"], "volume_summary": "volume state"}),
                encoding="utf-8",
            )
            self.enterContext(patch("src.paths.ROOT", tmp))
            norm_dir = tmp / "data" / "normalized_texts"
            norm_dir.mkdir(parents=True)
            norm_file = norm_dir / "longzu_1.txt"
            norm_file.write_text("第一章 开始\n正文\n", encoding="utf-8")
            manifest = [
                {
                    "chapter_id": "longzu_1_ch001",
                    "volume_id": "longzu_1",
                    "source_file": "test.txt",
                    "normalized_file": str(norm_file),
                    "title": "第一章 开始",
                    "start_line": 1,
                    "end_line": 2,
                    "char_count": 10,
                }
            ]
            captured = {}

            def capture_json(self, messages, response_model):
                captured["prompt"] = "\n".join(m.get("content", "") for m in messages)
                return LLMClient._mock_json(self, response_model, messages)

            with patch("src.extractor.load_manifest", return_value=manifest), patch(
                "src.extractor.EXTRACTED_DIR", extracted_dir
            ), patch("src.extractor.ROLLING_DIR", rolling_dir), patch(
                "src.llm_client.LLMClient.complete_json", capture_json
            ):
                extract_all(volume="all", force=True)
            self.assertIn("prev summary", captured["prompt"])
            self.assertIn("volume state", captured["prompt"])


if __name__ == "__main__":
    unittest.main()
