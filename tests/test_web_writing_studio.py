"""Regression tests for the local reading desk. All book data is synthetic."""

from __future__ import annotations

from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
import tempfile
import unittest
from unittest import mock

from src import paths
from src.web import jobs, routes, static, templates, workspace_meta


class _Shell(HTMLParser):
    def __init__(self, html: str) -> None:
        super().__init__()
        self.ids: list[str] = []
        self.targets: list[str] = []
        self.assets: list[str] = []
        self.drawings: list[dict[str, str | None]] = []
        self.current = 0
        self.feed(html)

    def handle_starttag(self, tag: str, attrs) -> None:
        attributes = dict(attrs)
        if "id" in attributes:
            self.ids.append(attributes["id"])
        if attributes.get("aria-current") == "page":
            self.current += 1
        if tag in ("img", "script") and attributes.get("src"):
            self.assets.append(attributes["src"])
        if tag == "svg":
            self.drawings.append(attributes)
        for attr in ("for", "form", "aria-controls", "aria-describedby", "aria-labelledby"):
            if attributes.get(attr):
                self.targets.extend(attributes[attr].split())


class StudioPagesTests(unittest.TestCase):
    def test_legacy_image_keeps_its_exact_route_but_is_not_loaded(self):
        code, mime, body = routes.dispatch("GET", "/static/crane.webp")
        self.assertEqual((code, mime), (200, "image/webp"))
        self.assertEqual((body[:4], body[8:12]), (b"RIFF", b"WEBP"))
        self.assertLess(len(body), 650_000)
        for url in ("/static/library.js", "/static/crane.webp/extra", "/static/../templates.py"):
            self.assertNotEqual(routes.dispatch("GET", url)[0], 200, url)
        self.assertNotIn("crane.webp", templates.render_landing())
        self.assertNotIn("crane.webp", templates.render_index([]))
        self.assertNotRegex(static.CSS_BODY, r"@import|url\(['\"]?https?:")

    def test_composer_and_wizard_share_one_confirmation_form_per_mode(self):
        page = templates.render_landing()
        self.assertIn('id="desk-slot"', page)
        self.assertIn('id="desk-next"', page)
        self.assertIn('aria-keyshortcuts="Control+Enter Meta+Enter"', page)
        self.assertIn('id="desk-import"', page)
        for html in (page, templates.render_wizard()):
            for mode in ("premise", "novel"):
                self.assertIn(f'href="/wizard?type={mode}" data-create="{mode}"', html)
            for field in ("upload-file", "premise-text", "upload-workspace", "premise-workspace"):
                self.assertEqual(html.count(f'id="{field}"'), 1)
            self.assertEqual(html.count('src="/static/wizard.js"'), 1)
            self.assertEqual(html.count('method="post" autocomplete="off"'), 2)

    def test_shell_ids_labels_and_local_scripts_across_pages(self):
        with mock.patch.object(workspace_meta, "read", return_value={
            "type": "novel", "creation_mode": "continuation"
        }):
            pages = [
                templates.render_landing(), templates.render_index([]), templates.render_wizard(),
                templates.render_trash([]), templates.render_settings(),
                templates.render_workspace_chapter_detail("甲", 2, ["甲"]),
            ]
            for page in (
                templates.render_workspace_overview, templates.render_workspace_workbench,
                templates.render_workspace_plan, templates.render_workspace_continue,
                templates.render_workspace_jobs, templates.render_workspace_chapters,
                templates.render_workspace_search, templates.render_workspace_insights,
                templates.render_workspace_reviews, templates.render_guided_continuation,
            ):
                pages.append(page("甲", ["甲", "乙"]))
        for html in pages:
            with self.subTest(page=re.search(r'data-page="(\w+)"', html).group(1)):
                shell = _Shell(html)
                self.assertEqual(shell.current, 1)
                self.assertEqual(len(shell.ids), len(set(shell.ids)))
                self.assertFalse(set(shell.targets) - set(shell.ids), set(shell.targets) - set(shell.ids))
                self.assertTrue(all(src.startswith("/static/") for src in shell.assets))
                for drawing in shell.drawings:
                    self.assertEqual(drawing.get("aria-hidden"), "true")
                    self.assertNotIn("tabindex", drawing)
                self.assertEqual(html.count("data-jump-toggle"), 1)
                self.assertIn('aria-keyshortcuts="Control+K Meta+K"', html)

    def test_page_turns_match_only_neighboring_final_files_in_this_book(self):
        with tempfile.TemporaryDirectory() as root, mock.patch.object(paths, "WORKSPACE_DIR", Path(root)):
            for book in ("one", "two"):
                for sub in ("outputs/drafts", "data", "logs", "小说txt"):
                    (Path(root) / book / sub).mkdir(parents=True, exist_ok=True)
                workspace_meta.write(book, type="novel")
            drafts = Path(root) / "one/outputs/drafts"
            for name in ("chapter_01.md", "chapter_02.md", "chapter_03.partial.md", "chapter_04.md"):
                (drafts / name).touch()
            (Path(root) / "two/outputs/drafts/chapter_03.md").touch()

            def page():
                with mock.patch("src.web.routes._draft_summary", side_effect=AssertionError("no draft scan")):
                    status, _, html = routes.dispatch("GET", "/w/one/chapter/2")
                self.assertEqual(status, 200)
                return html.decode("utf-8")

            self.assertIn('href="/w/one/chapter/1" rel="prev"', page())
            self.assertNotIn('rel="next"', page())
            target = drafts / "chapter_03.md"
            target.symlink_to(drafts / "chapter_04.md")
            self.assertNotIn('rel="next"', page())
            target.unlink()
            target.touch()
            self.assertIn('href="/w/one/chapter/3" rel="next"', page())
            self.assertIn('class="sidebar-item active" href="/w/one/chapters"', page())

            def swapped(*args, **kwargs):
                (Path(root) / "one").rename(Path(root) / "old")
                (Path(root) / "two").rename(Path(root) / "one")
                return ["chapter_03.md"]

            with mock.patch.object(routes.workspace_files, "list_regular_names", side_effect=swapped):
                status, _, html = routes.dispatch("GET", "/w/one/chapter/2")
            self.assertEqual(status, 404)
            self.assertNotIn(b'rel="next"', html)

    def test_reconciliation_and_cancellation_have_minimal_views(self):
        job = {
            "status": "failed", "step": "write-book",
            "result_summary": {"failure_reason": "submission_unknown", "opaque": "never-render"},
            "cancel_reason": "private", "cancel_requested": True,
        }
        summary = jobs.public_job_view(job)
        self.assertEqual(summary["reconciliation_reason"], "submission_unknown")
        self.assertNotIn("result_summary", summary)
        self.assertNotIn("cancel_requested", jobs.public_job_summary_view(job))
        for status in ("pending", "running"):
            live = jobs.public_job_summary_view({**job, "status": status, "result_summary": {}})
            self.assertTrue(live["cancel_requested"])
            self.assertNotIn("cancel_reason", live)
            self.assertNotIn("reconciliation_reason", live)


class StudioInteractionTests(unittest.TestCase):
    """Run the shipped IIFE with the network disabled and a minimal document."""

    def check_js(self, body: str) -> None:
        prefix = r"""
const assert = require("node:assert/strict");
const location = new URL("http://127.0.0.1/w/alpha/");
let localStorage, history;
const window = { WORKSPACE_NAME: "alpha", location, addEventListener() {} };
const document = {
  readyState: "loading", addEventListener() {}, querySelectorAll() { return []; },
  querySelector() { return null; }, getElementById() { return null; }
};
let fetch = () => { throw Error("unexpected network call"); };
"""
        bundle, close = static.JS_DASHBOARD.rsplit("})();", 1)
        self.assertFalse(close.strip())
        script = prefix + bundle + "\n(async function () {\n" + body + r"""
})().catch(error => { console.error(error); process.exitCode = 1; });
})();
"""
        result = subprocess.run(
            ["node", "-"], input=script, text=True, capture_output=True, timeout=12, check=False
        )
        self.assertEqual(result.returncode, 0, result.stderr[:2000])

    def test_only_local_seeds_fill_an_empty_premise_without_submit(self):
        self.check_js(r"""
let edits = 0;
const field = { value: "", dispatchEvent(e) { assert.equal(e.type, "input"); ++edits; } };
document.getElementById = id => id === "premise-text" ? field : null;
for (const query of ["?idea=ferry", "?type=novel&idea=ferry", "?type=premise&idea=invalid"]) {
  location.search = query;
  applyStorySeed();
  assert.equal(field.value, "");
}
location.search = "?type=premise&idea=ferry";
applyStorySeed();
assert.match(field.value, /渡口/);
field.value = "作者自己的想法";
applyStorySeed();
assert.equal(field.value, "作者自己的想法");
assert.equal(edits, 1);
assert.equal(new Set(IDEA_GROUPS.flat().map(item => item[0])).size, IDEA_GROUPS.flat().length);
""")

    def test_story_ideas_append_without_overwriting_or_truncating(self):
        self.check_js(r"""
let edits = 0, choices = 0;
const error = {}, field = {
  maxLength: 10, value: "开头", focus() {},
  dispatchEvent(event) { assert.equal(event.type, "input"); edits++; },
  setSelectionRange(a, b) { assert.equal(a, this.value.length); assert.equal(a, b); },
};
document.getElementById = id => ({"premise-text": field, "desk-error": error})[id];
document.querySelector = selector => {
  assert.match(selector, /data-create="premise"/);
  return {click() { choices++; }};
};
addIdea("第一幕");
assert.equal(field.value, "开头\n第一幕");
addIdea("放不下的长句子");
assert.match(error.textContent, /上限/);
field.readOnly = true;
addIdea("结尾");
assert.equal(field.value, "开头\n第一幕");
assert.equal(edits, 1);
assert.equal(choices, 2);
""")

    def test_desk_keeps_controls_local_and_defers_preflight_until_confirmation(self):
        self.check_js(r"""
// A tiny event surface for the production wizard, including moving the
// original inputs. No sessionStorage, localStorage or network is available.
const nodes = new Map(), requests = [], historyEntries = [];
function node(id) {
  if (!nodes.has(id)) nodes.set(id, {
    id, value: "", defaultValue: "", dataset: {}, files: [], maxLength: 2000,
    classList: {toggle() {}}, events: {},
    addEventListener(key, fn) { (this.events[key] ||= []).push(fn); },
    fire(key, props={}) {
      for (const fn of this.events[key] || []) fn({preventDefault() {}, ...props});
    },
    click() { this.fire("click"); }, focus() { document.activeElement = this; },
    setAttribute(k,v) { this[k] = v; }, removeAttribute(k) { delete this[k]; },
    getAttribute(k) { return this[k]; }, setCustomValidity(v) { this.validityError = v; },
    reportValidity() { return !this.validityError; },
    append(...fields) { fields.forEach(f => f.parent = this); },
    contains(field) { return field.parent === this; },
    querySelectorAll() { return []; },
    querySelector(sel) {
      if (sel === "input[name=workspace]") return node(this.id + "-name");
      if (sel === "button[type=submit]") return node("submit");
      return {before: f => this.append(f)};
    },
  });
  return nodes.get(id);
}
const text = node("premise-text"), file = node("upload-file"), next = node("desk-next");
const panel = node("panel-type"), slot = node("desk-slot"), premiseForm = node("premise-form");
const mode = type => panel.fire("click", {button:0, target:{closest:()=>({dataset:{create:type}})}});
premiseForm.elements = {workspace: node("work"), expand: node("expand")};
premiseForm.elements.expand.checked = true;
node("wizard-form").elements = {workspace: node("upload-name")};
document.getElementById = node;
document.querySelector = s => s === "#desk-import span" ? node("file-label") : null;
document.addEventListener = (k,fn) => node("doc").addEventListener(k,fn);
window.addEventListener = (k,fn) => node("window").addEventListener(k,fn);
window.scrollTo = () => {};
location.pathname = "/";
history = {
  pushState(state, _, path) {
    this.state = state;
    historyEntries.push([state,path]);
    location.href = new URL(path, location);
  },
  replaceState(state, _, path) {
    historyEntries[historyEntries.length - 1] = [state,path];
    location.href = new URL(path, location);
  },
};
let release;
fetch = (url, options) => {
  requests.push([url,options]);
  return new Promise(resolve => { release = resolve; });
};
""" + static.JS_WIZARD + r"""
assert(slot.contains(node("premise-field")) && slot.contains(node("upload-field")));
next.click();
assert.match(node("desk-error").textContent, /构想/);
text.value = "小岛";
text.fire("input");
assert.equal(node("desk-count").textContent, "2 / 2000");
for (const props of [{}, {ctrlKey:true,isComposing:true}, {metaKey:true,keyCode:229}, {metaKey:true,repeat:true}])
  text.fire("keydown", {key:"Enter", ...props});
mode("novel");
file.files = [{name:"错误格式.doc",size:16}];
file.fire("change");
next.click();
assert.deepEqual(historyEntries, []);
assert.deepEqual(requests, []);
file.files = [{name:"手稿.txt",size:16}];
file.fire("change");
mode("premise");
text.fire("keydown", {key:"Enter", metaKey:true});
assert.deepEqual(historyEntries, [[{wizardChoice:true},"/wizard?type=premise"]]);
assert(premiseForm.contains(node("premise-field")) && text.required);
assert(node("submit").disabled);
// The quick-jump menu activates the hidden choice link on confirmation pages.
mode("novel");
assert.deepEqual(historyEntries, [[{wizardChoice:true},"/wizard?type=novel"]]);
assert(!node("panel-upload").hidden && node("panel-premise").hidden);
mode("premise");
assert.deepEqual(historyEntries, [[{wizardChoice:true},"/wizard?type=premise"]]);
assert(node("panel-upload").hidden && !node("panel-premise").hidden);
location.pathname = "/"; location.search = "";
node("window").fire("popstate");
assert.equal(text.value, "小岛");
assert.equal(file.files[0].name, "手稿.txt");
assert.equal(document.activeElement, text);
let guarded = false;
node("window").fire("beforeunload", {preventDefault(){guarded = true;}});
assert(guarded);
mode("novel");
next.click();
assert.deepEqual(historyEntries[1], [{wizardChoice:true},"/wizard?type=novel"]);
assert(node("wizard-form").contains(node("upload-field")));
for (const mode of ["premise", "novel"]) {
  location.href = "http://127.0.0.1/wizard/?type=" + mode;
  node("window").fire("popstate");
  assert.equal(node("panel-premise").hidden, mode !== "premise");
  assert.equal(node("panel-upload").hidden, mode !== "novel");
}
text.readOnly = true;
release({ok:true,json:async()=>({is_mock:true})});
await new Promise(resolve => setImmediate(resolve));
assert(node("submit").disabled, "late preflight must not reopen a reconciled draft");
assert.deepEqual(requests, [["/api/preflight", undefined]]);
""")
    def test_settings_accept_only_fields_acknowledged_by_server(self):
        self.check_js(r"""
const listeners = {}, inputs = [
  {name:"OPENAI_API_KEY",type:"password",value:"",nextElementSibling:{}},
  {name:"WRITE_MAX_TOKENS",type:"number",value:""},
];
const form = {
  getAttribute(name){ return this[name]; }, setAttribute(name,v){ this[name]=v; },
  querySelectorAll(){ return inputs; }, appendChild(){},
  addEventListener(type,fn){ listeners[type]=fn; },
  querySelector(s){ return inputs.find(x=>s.includes(x.name)); },
};
const banner={}, dirty={}, error={};
document.getElementById = id => ({
  "settings-form":form,"settings-error":error,"restart-banner":banner,"preferences-dirty":dirty,
})[id];
document.createElement = () => ({ querySelector: () => ({appendChild(){}}) });
let respond, sent;
fetch = async (path,opts) => {
  if (!opts) return {ok:true, json:async()=>({settings:{},is_mock:true})};
  sent = Object.keys(JSON.parse(opts.body));
  return {ok:true, json:async()=>respond()};
};
""" + "await " + static.JS_SETTINGS + r"""
const save = () => listeners.submit({preventDefault(){}});
inputs[0].value = "***"; inputs[1].value = "2500";
respond = () => ({saved:true, updated_keys:["WRITE_MAX_TOKENS"]});
await save();
assert.deepEqual(sent, ["OPENAI_API_KEY","WRITE_MAX_TOKENS"]);
assert.equal(inputs[0].value, "***");
assert.match(error.innerHTML, /未被接受/);
assert.equal(dirty.hidden,false);
respond = () => ({saved:true});
await save();
assert.deepEqual(sent, ["OPENAI_API_KEY"]);
assert.equal(banner.hidden,true);
assert.match(error.innerHTML, /无法确认/);
respond = () => ({saved:true,updated_keys:["OPENAI_API_KEY"]});
inputs[0].value = "synthetic";
const pending = save();
inputs[0].value = "edited-while-saving";
await pending;
assert.equal(inputs[0].value,"edited-while-saving");
assert.equal(dirty.hidden,false);
await save();
assert.equal(inputs[0].value,"");
assert.equal(dirty.hidden,true);
""")

    def test_cross_book_discard_is_deferred_until_actual_navigation(self):
        self.check_js(r"""
let count=0, destination="", leave;
const discard = () => ++count;
showLeaveGuardModal = (href,jobs,action) => {leave = action;};
navigateNow = href => {destination = href;};
fetch = async () => ({ok:true,json:async()=>({jobs:[{status:"running"}]})});
continueNavigation("/library","leave-workspace",discard);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(typeof leave, "function");
assert.equal(count,0);
assert.equal(destination,"");
leave();
assert.equal(count,1);
assert.equal(destination,"/library");
continueNavigation("/w/new/","switch-workspace",discard);
++leaveGuardSeq;
await new Promise(resolve=>setImmediate(resolve));
assert.equal(count,1);
assert.equal(destination,"/library");
""")

    def test_shelf_is_deterministic_and_unknown_books_are_inert(self):
        self.check_js(r"""
const name = 'x</span><img src=x>🪶';
const cover = renderBookCover(name);
assert.equal(renderBookCover(name), cover);
assert.match(cover, /&lt;img/);
assert.doesNotMatch(cover, /<img/);
assert.doesNotMatch(renderWorkspaceCard({name, type: "unknown"}), /href=|<img/);
const row = {name, type: "novel", creation_mode: "continuation", draft_count: 2, guided: "review"};
assert.match(recentBook(row), /\/continuation"/);
assert.match(renderWorkspaceCard(row), /待复核正文/);
assert.equal(shelfSummary({...row, error: true}).chapters, "待确认");
assert.equal(shelfSummary({...row, guided: "constructor", workbench_stage: "__proto__"}).stage, "待确认");
const chapters = renderOverviewChapters({drafts: [
  {chapter: 8, variant: "partial"}, {chapter: 4, variant: "final"},
  {chapter: 5, variant: "final"}, {chapter: 6, variant: "final"}, {chapter: 7, variant: "final"}
]});
assert.deepEqual(Array.from(chapters.matchAll(/\/chapter\/(\d+)/g), m=>m[1]), ["7","6","5"]);
""")

    def test_jump_has_no_submissions_offsite_links_or_unknown_targets(self):
        self.check_js(r"""
document.querySelectorAll = () => [
  { textContent: "本页", getAttribute: () => "/w/alpha/" },
  { textContent: "站外", getAttribute: () => "https://example.invalid/" },
  { textContent: "章节", getAttribute: () => "/w/alpha/chapters" },
];
const pages = jumpPages();
assert.deepEqual(pages.filter(p=>p.group==="当前作品").map(p=>p.label), ["章节"]);
assert.ok(pages.every(p=>p.href.startsWith("/") && !p.href.includes("/api/")));
assert.equal(classifyNavigation("/w/alpha/chapters"), "same-workspace");
assert.equal(classifyNavigation("/w/beta/"), "switch-workspace");
assert.equal(classifyNavigation("/wizard?type=novel"), "leave-workspace");
assert.equal(statusLabel("constructor"), "状态待确认");
assert.equal(stepLabel("__proto__"), "未识别步骤");
""")

    def test_search_highlights_python_codepoints_as_text(self):
        self.check_js(r"""
function node(tag) {
  return {tag, children:[], appendChild(n){ this.children.push(n); }};
}
document.createDocumentFragment=()=>node("fragment");
document.createElement=node;
document.createTextNode=value=>value;
const hit=buildSnippet({text:"🧭𠮷海风<script>",offsets:[[-1,2],[1,2],[2,4],[3,5],[7,99]]});
assert.deepEqual(hit.children.map(v=>typeof v==="string"?v:[v.tag,...v.children]),
  ["🧭",["mark","𠮷"],["mark","海风"],"<script>"]);
""")

    def test_jobs_keep_paid_retry_and_unknown_status_separate(self):
        self.check_js(r"""
const job = {job_id:"a".repeat(32),step:"write-book",status:"failed",retryable:true};
assert.match(jobRecord(job,0), /data-ui-action="paid"/);
for (const state of ["lost","submission_unknown","constructor","bad<x>"]) {
  const record = jobRecord({...job,status:state}, 1);
  assert.match(record, /data-refresh-jobs/);
  assert.doesNotMatch(record, /data-job-retry|<x>/);
}
assert.doesNotMatch(jobRecord({...job,job_id:'bad" id'}, 2), /data-job-retry/);
assert.doesNotMatch(jobRecord({...job,result_summary:{failure_reason:"submission_unknown"}},3), /data-job-retry/);
assert.match(jobRecord({...job,reconciliation_reason:"submission_unknown"},3), /提交状态未知/);
const waiting = jobRecord({...job,status:"running",cancel_requested:true}, 5);
assert.match(waiting, /disabled>已请求取消/);
assert.doesNotMatch(waiting, /data-cancel-job/);
const finished = jobRecord({...job,step:"continuation-write",status:"succeeded"}, 4);
assert.match(finished, /href="\/w\/alpha\/continuation"/);
assert.doesNotMatch(finished, /data-job-retry/);
""")

    def test_ambiguous_model_submission_and_known_rejection_stay_distinct(self):
        self.check_js(r"""
let calls = 0;
for (const status of [0, 202, 400, 408, 409, 503]) {
  fetch = async () => {
    ++calls;
    if (!status) throw Error("offline");
    return { ok: status === 202, status, async json() { return {}; } };
  };
  await assert.rejects(postModelRun("/run", {}), e =>
    [400, 409].includes(status) ? e.status === status : e.code === "submission_unknown");
}
assert.equal(calls, 6);
fetch = async () => ({ok:true, json:async () => ({job_id:"a".repeat(32)})});
assert.equal((await postModelRun("/run",{})).job_id,"a".repeat(32));
""")

    def test_refresh_preserves_edited_settings_and_entity_guards(self):
        self.check_js(r"""
const edited = {dataset: {dirty:"1"}, value:"原来的想法"};
const unchanged = {dataset: {dirty:"1"}, value:"旧的设定"};
const controls = {edited, unchanged};
const before = replacementSnapshot(controls);
edited.value = "请求期间的新想法";
fillSetting(edited, "新的结果", before);
fillSetting(unchanged, "新的结果", before);
assert.equal(edited.value, "请求期间的新想法");
assert.equal(edited.dataset.dirty, "1");
assert.equal(unchanged.value,"新的结果");
assert.ok(!unchanged.dataset.dirty);
const box = {innerHTML: "still editing",querySelector(){ return edited; }};
document.getElementById = id => id === "entity-panel" ? box : null;
showToast = () => {};
registerDirtyEditor("workbench-entity-0", {isDirty: () => true});
for (const fail of [true, false]) {
  fetch = async () => {
    if (fail) throw Error("offline");
    return {ok:true, json:async () => ({entities:[],relationships:[]})};
  };
  await renderEntityPanel();
  assert.equal(box.innerHTML, "still editing");
  assert.equal(dirtyEditors().length, 1);
}
""")

    def test_stage_recovery_opens_and_focuses_disclosure(self):
        self.check_js(r"""
let focused = false, seen = false;
const section = {tagName:"DETAILS", open:false,
  querySelector: () => ({focus() {focused = true;}}),
  scrollIntoView() {seen = this.open;}};
document.getElementById = id => id === "stage-plan-card" ? section : null;
gotoStage("stage-plan-card","plan-chapters-form");
assert.ok(seen && focused);
""")

    def test_review_groups_keep_real_destinations_and_hide_raw_fields(self):
        self.check_js(r"""
const issue = {category:"character",severity:"high",status:"unresolved",text:"PRIVATE",rule_id:"<script>"};
const row = reviewChapter({chapter:3,agent_reviews:[{issues:[issue,issue]}],
  lint_issues:[{status:"future"}],rewrite_suggestions:["PRIVATE"]});
assert.equal(row.attention, true);
assert.match(row.html, /人物关系 × 2/);
assert.match(row.html, /状态待确认/);
assert.match(row.html, /严重程度：严重/);
for (const key of ["review", "lint", "advisor"]) assert.ok(row.html.includes("/chapter/3#"+key));
assert.doesNotMatch(row.html, /PRIVATE|<script>/);
assert.equal(reviewChapter({chapter:2,needs_human_review:true}).attention, true);
assert.equal(reviewChapter({chapter:1,lint_issues:[{status:"resolved"}]}).attention, false);
""")

    def test_ledger_distinguishes_zero_from_missing_and_uses_fixed_labels(self):
        self.check_js(r"""
const box={};
renderCostByChapter(box,[{chapter:1,cost_cny:0,calls:2},{chapter:2,cost_cny:null},
  {chapter:3,cost_cny:0.0001},{chapter:"3<x>",cost_cny:5}]);
assert.match(box.innerHTML, /¥0\.0000/);
assert.match(box.innerHTML, /¥0\.0001/);
assert.match(box.innerHTML, /费用待确认/);
assert.doesNotMatch(box.innerHTML, /<x>|NaN|Infinity/);
renderCacheByModel(box,[{model:"PRIVATE",hit_ratio:0,cache_read_tokens:0,cache_write_tokens:0},
  {model:"PRIVATE",hit_ratio:0.123,calls:4,cache_read_tokens:123,cache_write_tokens:877}]);
assert.match(box.innerHTML,/暂无缓存记录/);
assert.match(box.innerHTML,/12\.3%/);
assert.doesNotMatch(box.innerHTML,/PRIVATE/);
renderSubscores(box, [{chapter:42,agents:1,plot:0,prose:null,fidelity:NaN,total:8}]);
assert.match(box.innerHTML,/0\.00/);
assert.match(box.innerHTML,/暂无记录/);
assert.match(box.innerHTML,/chapter\/42#review/);
""")

    def test_bookmark_and_count_use_book_order_not_duplicate_titles(self):
        self.check_js(r"""
const fields = {};
function element(id) {
  return fields[id] ||= {
    dataset:{},children:[],events:{},style:{setProperty(){}},setAttribute(k,v){this[k]=v},
    addEventListener(k,f){this.events[k]=f},hasAttribute(){return false},querySelectorAll(){return []}
  };
}
document.getElementById=element;
const chapters=Array.from({length:14}, (_,i)=>({
  title:"第 "+(1+i%7)+" 章",chapter_id:"s"+i,volume_id:Math.floor(i/7)
}));
const state={phase:"fresh",jobs:[],written:0,max_chapters:200,usage:{models:[]}};
const seen=[];
fetchJson=async url=>{ seen.push(url); return url.endsWith("/manifest")?{chapters}:state; };
const cut=element("arc-cut"), position=element("arc-position");
cut.validity={valid:true}; cut.selectedIndex=0;
await initGuidedContinuation();
element("arc-last").events.click();
assert.equal(cut.selectedIndex,14);
assert.equal(position.value,"14");
position.valueAsNumber=13;
position.events.input();
assert.equal(cut.selectedIndex,13);
assert.match(element("arc-cut-note").textContent,/4 至 13 章.+最多 3 章/);
assert.match(position["aria-valuetext"],/卷 2 · 第 6 章/);
cut.selectedIndex=1; cut.events.change();
assert.equal(position.value,"1");
assert.doesNotMatch(element("arc-cut-note").textContent,/回查最多/);
state.phase="done"; state.written=1998;
const count=element("arc-count");
count.validity={valid:true}; count.valueAsNumber=2; count.max=2;
await initGuidedContinuation();
assert.match(element("arc-main").innerHTML,/min="1" max="2"/);
assert.match(element("arc-range").textContent,/1999 至 2000 章/);
count.validity.valid=false; count.events.input();
assert.match(element("arc-range").textContent,/1 至 2/);
assert.ok(seen.every(url=>/\/(manifest|continuation)$/.test(url)));
""")

    def test_focus_remembers_typography_without_persisting_manuscript(self):
        self.check_js(r"""
const fields={}, links=[{},{}], classes=new Set();
const replacements=[], writes=[];
history={replaceState(a,b,url){ replacements.push(url); location.href=new URL(url, location.href).href; }};
localStorage={getItem:()=>"{malformed",setItem:(k,v)=>writes.push([k,JSON.parse(v)])};
const root={dataset:{},style:{setProperty(){}},querySelectorAll:()=>links};
document.body={classList:{toggle(k,active){if(active)classes.add(k);else classes.delete(k)},contains:k=>classes.has(k)}};
document.querySelector=sel=>sel===".chapter-tabs"?root:null;
document.getElementById=id=>fields[id]||={
  value:"normal",events:{},querySelector:()=>({}),addEventListener(k,f){this.events[k]=f},setAttribute(k,v){this[k]=v}
};
let key;
window.addEventListener=(name,listener)=>{ if(name==="keydown") key=listener; };
location.href="http://127.0.0.1/w/alpha/chapter/4#edit";
bindReaderTools();
for(let n=0;n<7;n++) fields["reader-larger"].events.click();
assert.equal(fields["reader-size"].textContent,"24");
assert.equal(fields["reader-larger"].disabled,true);
assert.deepEqual(writes.at(-1),["novel-reader-type-v1",{size:24,leading:"normal"}]);
fields["reader-focus"].events.click();
assert.ok(links.every(link=>link.search==="?focus=1"));
key({key:"Escape",isComposing:true});
assert.ok(classes.has("chapter-focus"));
key({key:"Escape",defaultPrevented:true});
assert.ok(classes.has("chapter-focus"));
key({key:"Escape"});
assert.equal(classes.size,0);
assert.match(replacements.at(-1),/\/chapter\/4#edit$/);
""")
