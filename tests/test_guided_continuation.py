"""Synthetic, provider-free walkthrough of the guided Web flow."""
from __future__ import annotations

import json
import os
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from src import auto_pipeline, cli_workspace, continuation as arc, continuation_reading, llm_client, paths
from src import reviewer, start_point, writer
from src.continuation_usage import Usage
from src.web import jobs, routes, workspace_meta
from src.web.workspace_ctx import use_workspace


def turn():
    return arc.PlotCheck(kind="fate", question="守门人是否离开？", options=[
        {"action": "留下", "impact": "保留旧有关系"},
        {"action": "远行", "impact": "下一章要独自行动"},
    ])


class GuidedContinuation(unittest.TestCase):
    def setUp(self):
        jobs.reset_for_tests()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.dict(os.environ, OPENAI_MODEL="mock", DRAGON_RAJA_SKIP_DOTENV="1",
                                     MOCK_WRITER_CHARS="", WORKSPACE_NAME=""))
        self.enterContext(patch.object(paths, "WORKSPACE_DIR", Path(tmp.name)))
        self.addCleanup(jobs.reset_for_tests)
        cli_workspace.init_workspace("guided")
        self.enterContext(use_workspace("guided"))
        self.base = "/api/workspace/guided"
        (paths.raw_txt_dir() / "book.txt").write_text("".join(
            f"第{i}章 合成章{i}\n" + ("海鸥" if i in {1, 14} else "潮水") +
            ("港口的测量员记录今天的气温。" * 40) + "\n" for i in range(1, 15)
        ), encoding="utf-8")
        jobs._step_prepare_import({}, lambda *a: None)
        self.rows = json.loads(paths.chapter_manifest_path().read_text())
        self.assertEqual(len(self.rows), 14)
        self.cut = self.rows[12]["chapter_id"]
        start_point.set_start_point(self.cut)

    def api(self, suffix, payload=None, status=200):
        method = "GET" if payload is None else "POST"
        code, _, body = routes.dispatch(method, self.base + suffix,
                                        json.dumps(payload).encode() if payload else b"",
                                        {"content-type": "application/json"})
        self.assertEqual(code, status, body[:300])
        return json.loads(body)

    def state(self):
        return self.api("/continuation")

    def launch(self, step, params):
        return self.api("/run", {"step": step, "params": params}, 202)["job_id"]

    def wait(self, job):
        end = time.monotonic() + 30
        while time.monotonic() < end:
            info = self.api("/job/" + job)
            if info["status"] in jobs.TERMINAL_STATUSES and not jobs.workspace_busy("guided"):
                return info
            time.sleep(.01)
        self.fail("guided job did not finish")

    def run_action(self, action, status="succeeded", **kw):
        request = {"action": action, "revision": self.state()["revision"], **kw}
        job = self.launch(arc.PREPARE if action == "prepare" else arc.WRITE, request)
        info = self.wait(job)
        self.assertEqual(info["status"], status, info)
        self.assertFalse(info.get("params"))
        self.assertFalse(info.get("retryable"))
        return self.state()

    def prepare(self):
        return self.run_action("prepare", wishes="海鸥")

    def test_author_approval_rolls_forward_without_rewriting(self):
        s = self.prepare()
        self.assertEqual(s["phase"], "ready")
        self.assertEqual(s["coverage"]["recent"], list(range(4, 14)))
        self.assertEqual(s["coverage"]["earlier"], [1])
        self.assertEqual(s["coverage"]["matches"]["1"][0]["term"], "海鸥")
        self.assertFalse((paths.extracted_dir() / (self.rows[13]["chapter_id"] + ".json")).exists())
        self.assertFalse(paths.outline_path().exists())
        self.assertFalse(paths.chapter_plan_path().exists())
        self.assertEqual(s["usage"]["models"][0]["usd"], 0)
        calls = s["usage"]["models"][0]["calls"]
        s["direction"]["main"] = "作者选定的长线"
        saved = self.run_action("confirm", chapters=4, direction=s["direction"])
        self.assertEqual((saved["phase"], saved["written"], saved["through"]), ("done", 4, 4))
        self.assertIn("作者选定的长线", paths.outline_path().read_text())
        self.assertGreater(saved["usage"]["models"][0]["calls"], calls)
        self.assertEqual(len(arc._load_chapter_plan()), 4)
        before = {p: p.read_bytes() for p in paths.drafts_dir().glob("chapter_*.md")}
        self.assertEqual(len(before), 4)
        extended = self.run_action("extend", chapters=1)
        self.assertEqual(extended["written"], 5)
        self.assertTrue(all(p.read_bytes() == data for p, data in before.items()))
        with patch.object(arc, "_check_turn", side_effect=AssertionError):
            self.run_action("confirm", "blocked", chapters=4, direction=s["direction"], revision=s["revision"])
        self.assertEqual(self.state()["written"], 5)

    def test_turn_before_third_chapter_and_author_override(self):
        s = self.prepare()
        original = arc._check_turn
        def gate(state, item):
            if state.written == 2 and not state.decisions:
                return turn()
            return original(state, item)
        with patch.object(arc, "_check_turn", side_effect=gate):
            pause = self.run_action("confirm", "blocked", chapters=4, direction=s["direction"])
            self.assertEqual(pause["phase"], "choice")
            self.assertEqual(pause["written"], 2)
            self.assertEqual(len(pause["pending"]["options"]), 2)
            self.assertFalse((paths.drafts_dir() / "chapter_03.md").exists())
            self.assertIn("story_decision_required",
                          arc.book_runner.check_write_readiness(chapters=1, resume_from=3)["blockers"])
            plan = arc._load_chapter_plan()
            jobs.reset_for_tests()
            self.assertEqual(self.state()["pending"], pause["pending"])
            with patch.object(arc.plot_planner, "generate_chapter_plan", wraps=arc.plot_planner.generate_chapter_plan) as planner:
                self.run_action("extend", "blocked", chapters=2)
                planner.assert_not_called()
                answer = "派出信使，守门人原地等待"
                final = self.run_action("decide", answer=answer)
                self.assertIn(answer, planner.call_args.kwargs["author_guidance"])
            self.assertEqual((final["written"], final["through"], final["phase"]), (4, 4, "done"))
            self.assertEqual(final["decisions"][0]["answer"], answer)
            amended = arc._load_chapter_plan()
            self.assertIn(answer, amended[3]["plot_purpose"])
            for n in (1, 2):
                self.assertEqual(amended[n], plan[n])
            self.assertNotIn(answer, json.dumps(self.api("/jobs/recent"), ensure_ascii=False))
            self.run_action("decide", "blocked", revision=pause["revision"], answer=answer)

    def test_usage_and_known_pricing_are_mandatory(self):
        meter = Usage()
        with (llm_client.llm_deadline_scope(time.monotonic() + 3),
              llm_client.llm_request_limit_scope(1, required=True),
              llm_client.llm_usage_meter_scope(meter.record)):
            with self.assertRaises(llm_client.LLMPricingUnavailable):
                llm_client._claim_model_request("no-price")
            llm_client._claim_model_request("deepseek")
            with self.assertRaises(llm_client.LLMRequestLimitExceeded):
                llm_client._claim_model_request("deepseek")
        for name in ("deepseek/deepseek-chat", "openai/gpt-5.5"):
            meter.record(dict(status="ok", model=name, usage_reliable=True, prompt_tokens=1_000_000,
                              cache_read_tokens=200_000, response_tokens=100_000))
        meter.record(dict(status="retry_error", model="deepseek/deepseek-chat", usage_unknown=True))
        meter.record(dict(status="error", model="deepseek/deepseek-chat"))
        view = Usage.load().view()
        a, b = view["models"]
        self.assertAlmostEqual(a["usd"], 0.27 * .8 + .07 * .2 + 1.1 * .1)
        self.assertAlmostEqual(b["usd"], 5 * .8 + .5 * .2 + 30 * .1)
        self.assertAlmostEqual(b["cny"], b["usd"] * 6.7)
        self.assertEqual((a["unavailable"], a["calls"]), (1, 2))

    def test_unsupported_and_conflicting_requests_never_start(self):
        rev = self.state()["revision"]
        prep = {"action": "prepare", "revision": rev}
        for params in ({"action": "confirm", "revision": rev, "chapters": True},
                       {**prep, "budget_cny": 0}, {**prep, "timeout_minutes": 0},
                       {**prep, "force": True}, {**prep, "wishes": "\x00"},
                       {**prep, "max_model_requests": 99999}, {**prep, "revision": "bad"}):
            self.api("/run", {"step": arc.PREPARE, "params": params}, 400)
        start_point.clear_start_point()
        self.assertEqual(self.state()["phase"], "start")
        self.api("/run", {"step": arc.PREPARE, "params": prep}, 409)
        workspace_meta.write("guided", type="novel", creation_mode="greenfield")
        self.api("/continuation", status=404)
        self.api("/run", {"step": arc.PREPARE, "params": prep}, 409)
        self.assertFalse(jobs.recent_jobs("guided"))

    def test_same_book_old_confirmation_after_edit_or_cut_is_blocked(self):
        s = self.prepare()
        paths.kb_path().write_text("editor changed knowledge")
        self.assertEqual(self.state()["phase"], "changed")
        job = self.launch(arc.WRITE, dict(action="confirm", revision=s["revision"], chapters=1,
                                         direction=s["direction"]))
        self.assertEqual(self.wait(job)["status"], "blocked")
        self.assertFalse(paths.outline_path().exists())
        start_point.set_start_point(self.rows[5]["chapter_id"])
        self.assertEqual(self.state()["phase"], "changed")

    def test_atomic_cut_does_not_replace_another_tabs_selection(self):
        start_point.clear_start_point()
        old = self.state()
        self.assertEqual(old["phase"], "start")
        s = self.run_action("prepare", cut=self.cut)
        self.assertEqual(s["phase"], "ready")
        self.assertEqual(s["start"], self.cut)
        with patch.object(arc, "prepare") as generate:
            self.run_action("prepare", "blocked", cut=self.rows[7]["chapter_id"], revision=old["revision"])
            generate.assert_not_called()
        self.assertEqual(self.state()["start"], self.cut)

    def test_unknown_provider_outcome_never_replays(self):
        exc = llm_client.LLMProviderFailure(reason="submission_unknown", error_type="test",
                                             attempts=1, trace_id="a" * 32)
        with patch.object(arc, "prepare", side_effect=exc) as call:
            s = self.run_action("prepare", "failed", wishes="private instruction")
            self.assertEqual(s["phase"], "unknown")
            self.run_action("prepare", "blocked")
            self.assertEqual(call.call_count, 1)
        self.assertNotIn("private instruction", json.dumps(self.api("/jobs/recent")))

    def test_all_model_inputs_stop_at_cut_even_with_later_cached_extractions(self):
        # Before the guided flow, the persona builder sampled the head of
        # two entire volumes, including the not-yet-authorized chapters.
        late = self.rows[13]["chapter_id"]
        respond = llm_client.LLMClient._mock_json
        write = llm_client.LLMClient._mock_text

        def cancel_late(client, model, messages):
            if model.__name__ == "Direction":
                raise jobs.JobCancelled()
            result = respond(client, model, messages)
            if model.__name__ == "PersonasProposal":
                result.protagonist_name = "later-persona"
            if model.__name__ == "ChapterExtraction" and result.chapter_id == late:
                result.summary = "later-cache-marker"
            return result

        with patch.object(llm_client.LLMClient, "_mock_json", cancel_late):
            retry = self.run_action("prepare", "aborted", cut=late)
        self.assertEqual(retry["phase"], "fresh")
        self.assertIn("later-persona", paths.personas_path().read_text())
        self.assertIn("later-cache-marker", (paths.extracted_dir() / (late + ".json")).read_text())
        calls = []

        def capture(client, model, messages):
            calls.append((model.__name__, json.dumps(messages, ensure_ascii=False)))
            return respond(client, model, messages)

        def capture_text(client, messages):
            calls.append((client.task, json.dumps(messages, ensure_ascii=False)))
            return write(client, messages)

        with (patch.object(llm_client.LLMClient, "_mock_json", capture),
              patch.object(llm_client.LLMClient, "_mock_text", capture_text)):
            s = self.run_action("prepare", cut=self.rows[1]["chapter_id"])
            self.assertEqual(s["coverage"]["recent"], [1, 2])
            self.assertEqual(s["coverage"]["earlier"], [])
            self.run_action("confirm", direction=s["direction"], chapters=1)
        self.assertIn("PersonasProposal", {k for k, _ in calls})
        self.assertIn("PlotCheck", {k for k, _ in calls})
        self.assertIn("write", {k for k, _ in calls})
        for k, prompt in calls:
            for marker in ("合成章14", "later-cache-marker", "later-persona"):
                self.assertFalse(marker in prompt, f"late chapter in {k} prompt")
        self.assertEqual(set(json.loads(paths.index_path().read_text())["chapters"]),
                         {r["chapter_id"] for r in self.rows[:2]})
        self.assertTrue((paths.extracted_dir() / (late + ".json")).exists())

    def test_keyword_recall_diversifies_and_limits_older_evidence(self):
        words = ["海鸥", "灯塔", "船长", "渔火", "海港", "木船"]
        queries = [continuation_reading.Query(topic="伏笔", term=t) for t in words]
        rows = [{"sample": t} for t in [*words, "海鸥和船长", "灯塔"]]
        with patch.object(continuation_reading.chapter_splitter, "chapter_text",
                          side_effect=lambda row, **_: row["sample"]):
            selected = continuation_reading.select_earlier(rows, queries, lambda *_: None)
        self.assertEqual(list(selected), [7, 2, 4, 5])
        self.assertEqual([q.term for q in selected[7]], ["海鸥", "船长"])

    def test_live_usage_cancel_and_resume_only_the_remaining_chapters(self):
        s = self.prepare()
        started, release = threading.Event(), threading.Event()
        original = arc._check_turn

        def wait_at_second(state, item):
            if state.written == 1:
                started.set()
                if not release.wait(10):
                    raise TimeoutError
            return original(state, item)

        with patch.object(arc, "_check_turn", side_effect=wait_at_second):
            job = self.launch(arc.WRITE, dict(action="confirm", revision=s["revision"], chapters=4,
                                              direction=s["direction"]))
            try:
                self.assertTrue(started.wait(10))
                live = self.state()
                self.assertEqual((live["phase"], live["written"], live["through"]), ("running", 1, 4))
                self.assertEqual(live["jobs"][0]["job_id"], job)
                self.assertNotIn("params", live["jobs"][0])
                self.assertGreater(live["usage"]["models"][0]["prompt"], s["usage"]["models"][0]["prompt"])
                self.assertIsNotNone(jobs.request_cancel(job, workspace="guided"))
                self.assertTrue(self.state()["jobs"][0]["cancel_requested"])
            finally:
                release.set()
            self.assertEqual(self.wait(job)["status"], "aborted")
        paused = self.state()
        self.assertEqual((paused["phase"], paused["stop"], paused["written"]), ("paused", "cancelled", 1))
        self.assertEqual(arc._drafts(), {1})
        first = paths.drafts_dir() / "chapter_01.md"
        before = first.stat().st_mtime_ns
        done = self.run_action("resume")
        self.assertEqual((done["phase"], done["written"], done["through"]), ("done", 4, 4))
        self.assertEqual(first.stat().st_mtime_ns, before)

    def test_ambiguous_failure_snapshot_cannot_be_resumed(self):
        s = self.prepare()
        failure = dict(status="failed", failure_reason="submission_unknown")
        with patch.object(arc.book_runner, "_run_write_book_unlocked", return_value=failure) as write:
            failed = self.run_action("confirm", "failed", direction=s["direction"], chapters=2)
            self.assertEqual((failed["phase"], failed["stop"]), ("unknown", "submission_unknown"))
            self.run_action("resume", "blocked")
            self.assertEqual(write.call_count, 1)

    def test_cached_api_usage_and_degraded_accounting(self):
        meter = Usage()
        client = llm_client.LLMClient()
        client.model = "openai/gpt-5.5"
        with (llm_client.llm_deadline_scope(time.monotonic() + 5),
              llm_client.llm_request_limit_scope(2, required=True),
              llm_client.llm_usage_meter_scope(meter.record)):
            client._try_log_call("complete_text", "ok", time.monotonic(), response={"usage": {
                "prompt_tokens": 1000, "completion_tokens": 100, "prompt_tokens_details": {"cached_tokens": 500},
            }})
            row = self.state()["usage"]["models"][0]
            self.assertEqual((row["prompt"], row["cached"], row["output"]), (1000, 500, 100))
            self.assertAlmostEqual(row["usd"], .00575)
            client._try_log_call("complete_text", "ok", time.monotonic(), response={"usage": {}})
            with self.assertRaises(llm_client.LLMAccountingUnavailable):
                llm_client._claim_model_request(client.model)
        row = self.state()["usage"]["models"][0]
        self.assertEqual((row["calls"], row["unavailable"], row["output"]), (2, 1, 100))

    def test_changed_memory_invalidates_an_unsubmitted_decision(self):
        s = self.prepare()
        with patch.object(arc, "_check_turn", return_value=turn()):
            ask = self.run_action("confirm", "blocked", direction=s["direction"], chapters=1)
        paths.drafts_dir().mkdir(exist_ok=True)
        paths.rolling_summary_path().write_text("{}")
        self.run_action("decide", "blocked", revision=ask["revision"], answer="保留旧有关系")
        self.assertEqual(self.state()["phase"], "recheck")
        self.assertIsNone(self.state()["pending"])
        self.run_action("decide", "blocked", answer="保留旧有关系")
        self.assertFalse(arc._drafts())
        with patch.object(arc, "_check_turn", side_effect=jobs.JobTimeout("timeout after replan")):
            self.assertEqual(self.run_action("recheck", "failed")["phase"], "paused")
        self.assertTrue(arc.needs_decision())
        self.assertIn("story_decision_required", arc.book_runner.check_write_readiness(chapters=1)["blockers"])
        with self.assertRaisesRegex(ValueError, "story_decision_required"):
            writer.write_chapters(chapters=1, resume_from=1)
        self.assertEqual(self.run_action("resume")["phase"], "done")
        self.assertFalse(arc.needs_decision())

    def test_first_chapter_choice_includes_the_promised_impact(self):
        s = self.prepare()
        with patch.object(arc, "_check_turn", return_value=turn()):
            self.run_action("confirm", "blocked", direction=s["direction"], chapters=1)
        self.assertFalse(arc._drafts())
        done = self.run_action("decide", answer="远行")
        self.assertEqual(done["decisions"][0]["impact"], "下一章要独自行动")
        self.assertIn("下一章要独自行动", arc._load_chapter_plan()[1]["plot_purpose"])

    def test_existing_work_and_linked_state_are_not_replaced(self):
        old = self.state()
        paths.drafts_dir().mkdir(exist_ok=True)
        partial = paths.drafts_dir() / "chapter_01.partial.md"
        partial.write_text("prior partial")
        self.assertEqual(self.state()["phase"], "existing")
        job = self.launch(arc.PREPARE, {"action": "prepare", "revision": old["revision"]})
        self.assertEqual(self.wait(job)["status"], "blocked")
        self.assertEqual(partial.read_text(), "prior partial")
        state_path = paths.workspace_root() / "outputs/continuation.json"
        state_path.symlink_to(partial)
        self.assertTrue(arc.needs_decision())
        self.api("/continuation", status=409)
        self.assertEqual(partial.read_text(), "prior partial")

    def test_midway_draft_change_stops_approval_and_blocks_old_tab(self):
        s = self.prepare()
        done = self.run_action("confirm", direction=s["direction"], chapters=2)
        first = paths.drafts_dir() / "chapter_01.md"
        first.write_text("changed manuscript")
        self.assertEqual(self.state()["phase"], "review")
        self.assertEqual(arc.shelf_phase(), "review")
        self.assertEqual(routes._workspace_overview("guided")["guided"], "review")
        self.run_action("extend", "blocked", revision=done["revision"], chapters=2)
        self.assertEqual(arc._drafts(), {1, 2})
        self.assertEqual(first.read_text(), "changed manuscript")
        meta = first.with_suffix(".meta.json")
        meta.unlink()
        meta.symlink_to(first)
        self.api("/continuation", status=409)

    def test_another_book_cannot_reuse_a_plan_or_meter(self):
        s = self.prepare()
        cli_workspace.init_workspace("other")
        with use_workspace("other"):
            self.assertNotEqual(s["revision"], arc.view()["revision"])
            self.assertEqual(arc.view()["usage"]["models"], [])
            self.assertIsNone(arc.view()["direction"])
            self.assertFalse(arc.needs_decision())
        self.assertEqual(self.state()["revision"], s["revision"])

    def test_legacy_knowledge_and_unscoped_sources_are_preserved(self):
        old = self.state()["revision"]
        for artifact in (paths.kb_path(), paths.entity_graph_path(), paths.personas_path(),
                         paths.continuation_anchor_path(), paths.style_examples_dir() / "style.md",
                         paths.extracted_dir() / (self.rows[0]["chapter_id"] + ".json")):
            artifact.parent.mkdir(parents=True, exist_ok=True)
            artifact.write_text("previous manual content")
            self.assertEqual(self.state()["phase"], "existing")
            with patch.object(arc, "prepare") as generate:
                job = self.launch(arc.PREPARE, dict(action="prepare", revision=old))
                self.assertEqual(self.wait(job)["status"], "blocked")
                generate.assert_not_called()
            self.assertEqual(artifact.read_text(), "previous manual content")
            artifact.unlink()

    def test_changed_source_or_creation_mode_blocks_execution(self):
        s = self.prepare()
        text = next(paths.normalized_dir().glob("*.txt"))
        text.write_text(text.read_text().replace("潮水", "海水"))
        self.assertEqual(self.state()["phase"], "changed")
        payload = dict(action="confirm", revision=s["revision"], chapters=1, direction=s["direction"])
        self.assertEqual(self.wait(self.launch(arc.WRITE, payload))["status"], "blocked")
        self.assertFalse(paths.outline_path().exists())
        workspace_meta.write("guided", type="novel", creation_mode="greenfield")
        with patch.object(arc, "_load") as read:
            self.assertEqual(arc.run(arc.WRITE, payload, lambda *_: None)["status"], "blocked")
            read.assert_not_called()

    def test_edited_plan_supersedes_a_choice_only_after_explicit_handoff(self):
        s = self.prepare()
        with patch.object(arc, "_check_turn", return_value=turn()):
            self.run_action("confirm", "blocked", direction=s["direction"], chapters=2)
        self.assertTrue(arc.needs_decision())
        with self.assertRaisesRegex(ValueError, "story_decision_required"):
            writer.write_chapters(chapters=1, resume_from=1)
        with self.assertRaisesRegex(auto_pipeline.AutoPipelineInputError, "story_decision_required"):
            auto_pipeline.run_auto_pipeline()
        path = "/continuation/handoff"
        self.api(path, {"revision": self.state()["revision"], "confirm": True}, 409)
        arc.plot_planner.apply_chapter_plan_item_edit(1, {"plot_purpose": "改动未写细纲"})
        changed = self.state()
        self.assertEqual(changed["phase"], "changed")
        self.assertTrue(arc.needs_decision())
        self.api(path, {"revision": changed["handoff_revision"]}, 400)
        arc.plot_planner.apply_chapter_plan_item_edit(1, {"plot_purpose": "再次调整"})
        self.api(path, {"revision": changed["handoff_revision"], "confirm": True}, 409)
        before = paths.chapter_plan_path().read_bytes()
        release = {"revision": self.state()["handoff_revision"], "confirm": True}
        with patch.object(arc.LLMClient, "complete_json", side_effect=AssertionError):
            self.assertEqual(self.api(path, release)["phase"], "manual")
            self.api(path, release, 409)
        self.assertFalse(arc.needs_decision())
        self.assertEqual(paths.chapter_plan_path().read_bytes(), before)
        self.assertEqual(self.state()["phase"], "manual")
        self.assertFalse(arc._drafts())

    def test_replan_failure_cannot_fall_back_to_the_unapproved_branch(self):
        s = self.prepare()
        with patch.object(arc, "_check_turn", return_value=turn()):
            self.run_action("confirm", "blocked", direction=s["direction"], chapters=1)
        with patch.object(arc.plot_planner, "generate_chapter_plan", side_effect=jobs.JobCancelled()):
            stopped = self.run_action("decide", "aborted", answer="远行")
        self.assertEqual(stopped["phase"], "paused")
        self.assertTrue(arc.needs_decision())
        self.assertIn("story_decision_required", arc.book_runner.check_write_readiness(chapters=1)["blockers"])
        self.assertEqual(self.run_action("resume")["phase"], "done")
        self.assertFalse(arc.needs_decision())
        self.assertIn("远行", arc._load_chapter_plan()[1]["plot_purpose"])

    def test_local_deadline_is_resumable_and_model_change_is_not_a_review(self):
        s = self.prepare()
        with patch.object(arc, "_check_turn", side_effect=jobs.JobTimeout("timeout after 120 minute(s)")):
            stopped = self.run_action("confirm", "failed", direction=s["direction"], chapters=1)
        self.assertEqual((stopped["phase"], stopped["stop"]), ("paused", "job_timeout"))
        self.assertEqual(self.run_action("resume")["phase"], "done")
        with patch.object(arc.book_runner, "_expected_write_model", return_value="mock-new"):
            self.assertEqual(self.state()["phase"], "model_changed")

    def test_ambiguous_options_and_long_history(self):
        bad = turn().model_dump()
        bad["options"].append({"action": " 留下 ", "impact": "失去旧有关系"})
        with self.assertRaises(ValueError):
            arc.PlotCheck(**bad)
        s = self.prepare()
        with patch.object(arc, "_check_turn", return_value=turn()):
            self.run_action("confirm", "blocked", direction=s["direction"], chapters=1)
            self.run_action("decide", "blocked", answer="旧" * 1000)
        self.run_action("decide", answer="最新决定")
        block = reviewer._review_plan_block(arc._load_chapter_plan()[1])
        self.assertIn("最新决定", block)

    def test_known_price_and_local_blockers_are_checked_before_spending(self):
        s = self.prepare()
        def config(task):
            return {"model": "openai/mock-preview" if task == "write" else "mock"}
        with patch.object(arc, "resolved_model_config", side_effect=config):
            stopped = self.run_action("confirm", "blocked", direction=s["direction"], chapters=1)
        self.assertEqual(stopped["stop"], "pricing_unavailable")
        self.assertEqual(stopped["usage"], s["usage"])
        with patch.object(arc.foreshadowing, "overdue_must_resolve", return_value=[{}]):
            paused = self.run_action("resume", "blocked")
        self.assertEqual(paused["stop"], "foreshadowing_overdue")
        self.assertEqual(paused["usage"], s["usage"])
        with patch.object(arc.book_runner, "check_write_readiness", return_value={"status": "blocked"}), \
                patch.object(arc, "_check_turn") as check:
            self.assertEqual(self.run_action("resume", "blocked")["stop"], "preflight_failed")
            check.assert_not_called()
        failed = {"status": "failed", "failure_reason": "provider_unavailable"}
        with patch.object(arc.book_runner, "_run_write_book_unlocked", return_value=failed):
            stopped = self.run_action("resume", "blocked")
        self.assertEqual(stopped["stop"], "provider_unavailable")
        self.assertEqual(self.run_action("resume")["phase"], "done")

    def test_unnamed_priced_variants_keep_distinct_totals(self):
        meter = Usage()
        names = ["openrouter/deepseek/deepseek-r1-0528", "openrouter/deepseek/deepseek-chat-v3-0324"]
        for name in names:
            meter.record(dict(status="ok", model=name, usage_reliable=True, prompt_tokens=35, response_tokens=1))
        first, second = Usage.load().view()["models"]
        self.assertNotEqual(first["name"], second["name"])
        self.assertEqual(first["prompt"], 35)
        self.assertEqual(second["prompt"], 35)
