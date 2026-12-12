"""HTML page templates with shared sidebar + topbar shell.

Information architecture:

* ``/`` — writing desk.
* ``/library`` — workspace shelf (no workspace context).
* ``/wizard`` — onboarding (no workspace context).
* ``/settings`` — global .env editor (no workspace context).
* ``/w/<name>`` — workspace overview (sidebar shows section list).
* ``/w/<name>/continue`` — start-point + plan + write-book cockpit.
* ``/w/<name>/chapters`` — manifest + drafts list.
* ``/w/<name>/chapter/<n>`` — single-chapter detail (text / review /
  lint / advisor / history tabs).
* ``/w/<name>/reviews`` — aggregated reviews.
* ``/w/<name>/jobs`` — task history + log tail.

Templates compose three pieces: ``_render_shell`` writes the
``<!doctype>`` + sidebar + topbar wrapper; each page builds its main
HTML and hands it to the shell. We keep ``string.Template`` semantics
for the outermost shell so ``${...}`` JS literals in iter 025-style
embedded scripts continue to escape via ``$$``.
"""

from __future__ import annotations

import json
from html import escape
from string import Template
from typing import Iterable, List, Optional, Sequence

from .. import readiness_catalog
from ._naming import WORKSPACE_NAME_HTML_PATTERN
from .icons import BRAND, FAVICON, PRINT_CORNER, RIVER, icon
from .jobs import _default_budget_cny

# iter063 Part C: the readiness catalog is a build-time constant; serialize it
# once so the injected window.READINESS_CATALOG is identical on every page.
# Escape ``<`` to ``<`` so the data can never break out of the inline
# <script> (e.g. a future label containing "</script>") — structurally safe
# regardless of catalog edits, not relying on the data staying ``<``-free.
# json.loads round-trips ``<`` back to ``<``, so the catalog is unchanged.
_READINESS_CATALOG_JSON = json.dumps(readiness_catalog.KINDS, ensure_ascii=False).replace("<", "\\u003c")


def _format_budget(value: float) -> str:
    """Render 10.0 as "10" but keep real decimals (5.5 stays "5.5")."""
    return f"{value:g}"


def _write_budget_default() -> float:
    """Clamp the configurable legacy default to iter166's paid Web cap."""

    value = float(_default_budget_cny())
    return value if 0 < value <= 6.0 else 6.0


# ---------------------------------------------------------------------------
# Shell
# ---------------------------------------------------------------------------

_BASE_TPL = Template(
    """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>$TITLE</title>
<link rel="icon" href="$FAVICON">
<script>document.documentElement.classList.add("js");</script>
<link rel="stylesheet" href="/static/app.css">
</head>
<body data-page="$PAGE_KIND">
<div class="app $APP_CLASS">
  <a class="skip-content" href="#main-content">跳到主要内容</a>
  $SIDEBAR
  <div class="sidebar-overlay" data-sidebar-close></div>
  <div class="main">
    <header class="topbar">
      $NAV_TOGGLE
      $HOME
      <nav class="breadcrumb" aria-label="当前位置">$BREADCRUMB</nav>
      <button type="button" class="jump-toggle" aria-haspopup="dialog" aria-label="快速跳转"
              aria-keyshortcuts="Control+K Meta+K" data-jump-toggle hidden>
        $SEARCH <span>快速跳转</span><kbd>Ctrl K</kbd>
      </button>
      <div class="topbar-actions-wrap">
        <button type="button" class="btn btn-icon topbar-menu-toggle" data-topbar-menu-toggle aria-label="打开页面操作" aria-controls="topbar-actions" aria-expanded="false">$MORE</button>
        <div class="topbar-actions" id="topbar-actions">$TOPBAR_ACTIONS</div>
      </div>
    </header>
    <main class="page" id="main-content" tabindex="-1">
      <noscript>编辑、保存和读取作品记录需要开启浏览器的 JavaScript。</noscript>
      $MAIN
    </main>
    <div class="toast-stack" id="toast-stack" aria-live="polite"></div>
  </div>
</div>
<script>
window.PAGE_KIND = "$PAGE_KIND";
window.WORKSPACE_NAME = "$WORKSPACE";
window.CHAPTER_NO = $CHAPTER_NO;
window.READINESS_CATALOG = $READINESS_CATALOG;
</script>
<script src="/static/app.js"></script>
$EXTRA_SCRIPTS
</body>
</html>
"""
)


def _render_shell(
    *,
    title: str,
    page_kind: str,
    main_html: str,
    breadcrumb_html: str,
    topbar_actions_html: str = "",
    sidebar_html: str = "",
    workspace: str = "",
    chapter_no: Optional[int] = None,
    extra_scripts: str = "",
) -> str:
    ui_scope = "ui-novel" if workspace else "ui-public"
    wordmark = BRAND + '<span class="wordmark">续写工作台</span>'
    home = (
        '<a class="btn btn-icon home-btn" href="/" data-leave-guard aria-label="回首页" title="回首页">'
        + (icon("home") if workspace else wordmark) + '</a>'
    )
    if page_kind == "landing":
        home = f'<span class="home-btn">{wordmark}</span>'
    nav_toggle = ""
    if sidebar_html:
        nav_toggle = (
            '<button type="button" class="btn btn-icon nav-toggle" data-sidebar-toggle '
            'aria-label="打开侧栏" aria-controls="app-sidebar" aria-expanded="false">'
            + icon("menu") + '</button>'
        )
    if ui_scope == "ui-public" or page_kind == "chapter_detail":
        breadcrumb_html = breadcrumb_html.replace(
            'class="here"', 'class="here" aria-current="page"', 1
        )
    return _BASE_TPL.substitute(
        TITLE=escape(title),
        FAVICON=FAVICON,
        HOME=home,
        NAV_TOGGLE=nav_toggle,
        SEARCH=icon("search"),
        MORE=icon("more"),
        APP_CLASS=ui_scope if sidebar_html else f"no-context {ui_scope}",
        SIDEBAR=sidebar_html,
        BREADCRUMB=breadcrumb_html,
        TOPBAR_ACTIONS=topbar_actions_html,
        MAIN=main_html,
        PAGE_KIND=escape(page_kind),
        WORKSPACE=escape(workspace),
        CHAPTER_NO=str(chapter_no) if chapter_no is not None else "null",
        READINESS_CATALOG=_READINESS_CATALOG_JSON,
        EXTRA_SCRIPTS=extra_scripts,
    )


# ---------------------------------------------------------------------------
# Reused fragments
# ---------------------------------------------------------------------------


_WORKSPACE_SECTIONS: Sequence[tuple[str, str, str]] = (
    ("overview", "作品概览", ""),
    ("continuation", "自动续写", "continuation"),
    ("workbench", "创作工作台", "workbench"),
    ("continue", "批量续写", "continue"),
    ("plan", "故事规划", "plan"),
    ("chapters", "章节列表", "chapters"),
    ("search", "内容搜索", "search"),  # iter075: 跨章全文检索（章节的姊妹操作）
    ("reviews", "内容检查", "reviews"),
    ("insights", "创作数据", "insights"),
    ("jobs", "任务记录", "jobs"),
)


def _sidebar(workspaces: Iterable[str], active_workspace: str = "", active_section: str = "") -> str:
    items = []
    for name in workspaces:
        active = name == active_workspace
        cls = "sidebar-item active" if active else "sidebar-item"
        guard = "" if active else " data-leave-guard"
        items.append(
            f'<a class="{cls}" href="/w/{escape(name)}/"{guard}>'
            f'{icon("bookmark")}<span>{escape(name)}</span></a>'
        )
    work_html = "\n".join(items) or '<p class="muted">尚无作品</p>'
    sections = []
    if active_workspace:
        from . import workspace_meta

        guided = workspace_meta.read(active_workspace).get("creation_mode") == "continuation"
        sections.append(f'<p class="sidebar-title">{escape(active_workspace)}</p>')
        for key, label, suffix in _WORKSPACE_SECTIONS:
            if key == "continuation" and not guided:
                continue
            if key == "plan":
                sections.append('<p>文稿</p>')
            if key == "reviews":
                sections.append('<p>检查与记录</p>')
            caption = icon(key) + f'<span>{escape(label)}</span>'
            if key == active_section:
                sections.append(f'<span class="sidebar-item active" aria-current="page">{caption}</span>')
            else:
                href = f"/w/{escape(active_workspace)}/{suffix}"
                parent = " active" if key == "chapters" and active_section == "chapter_detail" else ""
                sections.append(
                    f'<a class="sidebar-item{parent}" href="{href}" data-leave-guard>{caption}</a>'
                )
    return (
        '<aside class="sidebar" id="app-sidebar" aria-label="作品导航">'
        '<div class="sidebar-head">'
        f'<a class="brand" href="/library" data-leave-guard>{BRAND}续写工作台</a>'
        '<button type="button" class="btn btn-icon drawer-close" data-sidebar-close '
        f'aria-label="关闭侧栏">{icon("close")}</button></div>'
        '<nav class="sidebar-section" aria-label="当前作品">'
        + "".join(sections)
        + '</nav>'
        + RIVER
        + '<details class="sidebar-library">'
        f'<summary>{icon("library")}切换作品<span>{len(items)}</span></summary>'
        f'<div class="sidebar-library-list">{work_html}</div>'
        '</details>'
        f'<a class="sidebar-back" href="/library" data-leave-guard>{icon("arrow")}返回书架</a>'
        '</aside>'
    )


def _topbar_actions(*, current: str = "") -> str:
    items = []
    for key, label in (("trash", "回收站"), ("settings", "设置"), ("wizard", "新建作品")):
        if key == current or (key == "wizard" and current in {"index", "landing"}):
            continue
        action = "btn-primary" if key == "wizard" else "btn-ghost"
        glyph = "plus" if key == "wizard" else key
        items.append(
            f'<a class="btn {action}" href="/{key}" data-leave-guard aria-label="{label}" title="{label}">'
            f'{icon(glyph)}<span>{label}</span></a>'
        )
    return "".join(items)


def render_workspace_type_unknown(name: str, workspaces: Iterable[str]) -> str:
    """Fail-closed page for present but unreadable workspace metadata."""
    main = (
        '<section class="section"><div class="empty-state">'
        '<span class="ornament" aria-hidden="true"></span><h3>作品类型待确认</h3>'
        '<p class="muted">暂时无法确认这部作品是当前主线支持的小说类型，因此没有打开创作页面。作品内容没有被修改。</p>'
        '<div class="cta cluster"><a class="btn btn-secondary" href="/library">返回作品列表</a>'
        '<button type="button" class="btn btn-ghost" data-cta-action="reload">重新读取</button></div>'
        '</div></section>'
    )
    return _render_shell(
        title=f"{name} · 状态待确认",
        page_kind="workspace_empty",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html="",
        workspace="",
    )


def _crumbs(parts: Sequence[tuple[str, Optional[str]]]) -> str:
    """Render breadcrumbs. Each part is (label, href or None for current)."""
    pieces = []
    for i, (label, href) in enumerate(parts):
        if i:
            pieces.append('<span class="sep">/</span>')
        if href is None:
            pieces.append(f'<span class="here">{escape(label)}</span>')
        elif i == 0:
            # iter070: the first crumb ("书架"→/library) is an in-app "leave this
            # workspace" exit; mark it so the leave-guard delegate can intercept
            # it while a job runs. Later crumbs stay within the workspace.
            pieces.append(f'<a href="{href}" data-leave-guard>{escape(label)}</a>')
        else:
            pieces.append(f'<a href="{href}">{escape(label)}</a>')
    return "".join(pieces)


# ---------------------------------------------------------------------------
# Page: shelf (index)
# ---------------------------------------------------------------------------


def render_index(workspaces: Iterable[str]) -> str:
    names: List[str] = list(workspaces)
    main = f"""
    <header class="page-header library-header">
      <div class="titles">
        <h1>我的书架</h1>
        <span id="shelf-stats"></span>
      </div>
      <a class="btn btn-primary" id="library-create" href="/wizard">{icon("plus")}新建作品</a>
    </header>
    <fieldset id="library-controls" disabled{"" if names else " hidden"}>
      <legend class="sr-only">筛选与显示</legend>
      <div class="library-toolbar">
        <div class="library-modes" role="group" aria-label="按创作方式筛选">
          <button type="button" data-library-mode="all" aria-pressed="true">全部</button>
          <button type="button" data-library-mode="greenfield" aria-pressed="false">原创</button>
          <button type="button" data-library-mode="continuation" aria-pressed="false">导入续写</button>
        </div>
        <label class="library-search" for="library-search">
          {icon("search")}
          <span class="sr-only">查找作品</span>
          <input id="library-search" type="search" placeholder="搜索作品名" autocomplete="off">
        </label>
        <div class="library-views" role="group" aria-label="书架视图">
          <button type="button" data-library-view="covers" aria-label="封面视图" title="封面视图" aria-pressed="true">
            {icon("overview")}
          </button>
          <button type="button" data-library-view="list" aria-label="列表视图" title="列表视图" aria-pressed="false">
            {icon("list")}
          </button>
        </div>
      </div>
    </fieldset>
    <section class="library-results" aria-label="作品列表">
      <div id="library-status" class="sr-status" role="status" aria-live="polite"></div>
      <div id="workspace-shelf" class="workspace-list"></div>
      <div id="library-no-results" hidden>
        <h2>没有找到作品</h2>
        <p>试试其他名称，或清除筛选查看全部作品。</p>
        <button type="button" class="btn btn-secondary" data-clear-library-search>清除筛选</button>
      </div>
    </section>"""
    return _render_shell(
        title="作品列表 · 续写工作台",
        page_kind="index",
        main_html=main,
        breadcrumb_html=_crumbs([("首页", "/"), ("书架", None)]),
        topbar_actions_html=_topbar_actions(current="index"),
        sidebar_html="",
    )


# ---------------------------------------------------------------------------
# Page: trash
# ---------------------------------------------------------------------------


def render_trash(workspaces: Iterable[str]) -> str:
    main = """
    <header class="page-header">
      <div class="titles">
        <h1>已删除的作品</h1>
        <p class="muted">恢复后，作品会回到书架。永久删除需要再次输入作品名称，确认后无法撤销。</p>
      </div>
      <a class="btn btn-secondary" href="/library">返回书架</a>
    </header>
    <div id="trash-list" class="trash-list" aria-live="polite"></div>
    """
    return _render_shell(
        title="回收站 · 写作工作台",
        page_kind="trash",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), ("回收站", None)]),
        topbar_actions_html=_topbar_actions(current="trash"),
        sidebar_html="",
        workspace="",
    )


# ---------------------------------------------------------------------------
# Page: workspace overview
# ---------------------------------------------------------------------------


def render_workspace_overview(name: str, workspaces: Iterable[str]) -> str:
    main = _novel_overview_main(name)
    return _render_shell(
        title=f"{name} · 概览",
        page_kind="workspace_overview",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="overview"),
        workspace=name,
    )


def _novel_overview_main(name: str) -> str:
    base = f"/w/{escape(name)}"
    return f"""
    <header class="overview-front">
      <div id="overview-cover" aria-hidden="true"></div>
      <div class="overview-title">
        <div class="overview-byline">
          <span id="overview-mode-intro">正在读取作品…</span>
          <span id="overview-status-badge"></span>
        </div>
        <h1>{escape(name)}</h1>
      </div>
      <div id="overview-next-action"></div>
    </header>
    <div id="overview-summary" aria-label="创作进度" role="group"></div>
    <section id="overview-blockers" aria-label="待处理问题" hidden></section>
    <div class="overview-desk">
      <section>
        <header>
          <h2>已写章节</h2>
          <a class="btn btn-ghost btn-sm" href="{base}/chapters">全部章节{icon("arrow")}</a>
        </header>
        <div id="overview-recent-chapter"></div>
      </section>
      <section>
        <header>
          <h2>创作记录</h2>
          <a class="btn btn-ghost btn-sm" href="{base}/plan">章节计划{icon("arrow")}</a>
        </header>
        <details>
          <summary>准备情况</summary>
          <div id="overview-detail-status"></div>
        </details>
        <details>
          <summary>内容概况</summary>
          <div id="overview-detail-cost"></div>
        </details>
      </section>
    </div>
    <footer class="work-management">
      <button type="button" class="btn btn-danger btn-sm" id="delete-workspace-btn" disabled>删除作品…</button>
    </footer>"""




# ---------------------------------------------------------------------------
# Removed feature boundary: workspace pages below are novel-only.
# ---------------------------------------------------------------------------




















# ---------------------------------------------------------------------------
# Page: continue (cockpit)
# ---------------------------------------------------------------------------


def render_guided_continuation(name: str, workspaces: Iterable[str]) -> str:
    base = f"/w/{escape(name)}"
    main = f"""
    <header class="page-header">
      <div class="titles"><h1>自动续写</h1>
        <p class="muted">你定走向，AI 逐章写作和审稿。遇到重大分歧时，由你决定。</p>
      </div>
      <a class="btn btn-secondary" href="{base}/workbench">分步创作</a>
    </header>
    <ol id="arc-steps" aria-label="续写步骤" hidden>
      <li>选择起点</li><li>确认走向</li><li>连写与审稿</li>
    </ol>
    <div class="arc-desk">
      <div class="arc-manuscript">
        <div id="arc-message" role="alert"></div>
        <section id="arc-main" class="card"><div class="card-body" role="status">正在读取作品…</div></section>
        <section id="arc-history" aria-label="已写章节"></section>
      </div>
      <aside class="arc-margin" aria-label="本书续写资料">
        <section id="arc-source" hidden></section>
        <section class="arc-ledger">
          <div class="arc-heading"><h2>模型用量</h2>
            <select id="arc-currency" aria-label="费用币种"><option value="cny">人民币</option><option value="usd">美元</option></select>
          </div>
          <div id="arc-usage"><p class="muted">等待用量数据…</p></div>
          <p class="arc-note">仅统计本书的自动续写。费用按模型单价估算，1 美元折合 6.7 元。</p>
        </section>
        <section id="arc-reference" hidden></section>
        <nav class="arc-links" aria-label="查看本书记录">
          <a href="{base}/chapters">章节列表</a>
          <a href="{base}/jobs">任务记录</a>
        </nav>
      </aside>
    </div>"""
    return _render_shell(
        title=f"{name} · 自动续写", page_kind="continuation", main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, base + "/"), ("自动续写", None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="continuation"),
        workspace=name,
    )


def render_workspace_continue(name: str, workspaces: Iterable[str]) -> str:
    main = (
        '<header class="page-header">'
        '<div class="titles">'
        '<h1>批量续写</h1>'
        '<p class="muted">确认续写起点和章节计划后，按同一组设置连续写作。开始前会检查可用额度。</p>'
        '</div>'
        '<div class="cluster"><span class="badge no-dot">高级入口</span><div id="readiness-pill"></div></div>'
        '</header>'

        f'<div class="advanced-entry-note" role="note">还没有细纲？<a href="/w/{escape(name)}/workbench" data-leave-guard>去创作工作台分步准备 {icon("arrow")}</a></div>'

        '<section class="continue-flow">'
        # step 1 — start point
        '<div class="flow-step">'
        '<div class="step-mark">1</div>'
        '<div class="card">'
        '<div class="card-header"><h3 class="ornament">确认续写起点</h3>'
        '<span class="muted">从哪一章之后承接故事</span></div>'
        '<div class="card-body">'
        '<form id="start-point-form" class="form-grid-2">'
        '<div class="field"><label for="start-point-select">起点</label>'
        '<select name="start_point" id="start-point-select"><option>载入中…</option></select></div>'
        '<div class="form-actions" style="align-items:flex-end">'
        '<button type="submit" class="btn btn-secondary">保存起点</button>'
        '</div>'
        '</form>'
        '<div id="start-point-status"></div>'
        '</div></div></div>'

        # step 2 — plan
        '<div class="flow-step">'
        '<div class="step-mark">2</div>'
        '<div class="card">'
        '<div class="card-header"><h3 class="ornament">维护章节计划</h3>'
        '<span class="muted">仅在现有计划不再适用时重新生成</span></div>'
        '<div class="card-body">'
        '<form id="plan-form" class="form-grid-2">'
        '<div class="field"><label for="plan-target-chapters">计划章节数</label>'
        '<input id="plan-target-chapters" name="target_chapters" type="number" min="1" max="200" value="5"></div>'
        '<div class="form-actions" style="align-items:flex-end">'
        '<button type="submit" id="plan-submit" class="btn btn-paid" data-ui-action="paid">重新生成并覆盖计划</button>'
        '</div>'
        '</form>'
        '<div id="plan-status"></div>'
        '</div></div></div>'

        # step 3 — write book
        '<div class="flow-step">'
        '<div class="step-mark">3</div>'
        '<div class="card">'
        '<div class="card-header"><h3 class="ornament">设置批量续写</h3>'
        '<span class="muted">确认章节范围、写作方式与检查严格程度</span></div>'
        '<div class="card-body">'
        '<form id="write-book-form" class="stack">'
        '<div class="field"><span class="field-label">写作方式</span>'
        '<div class="filter-toggle" id="write-preset-toggle" role="group" aria-label="选择写作方式">'
        '<button type="button" class="btn" data-write-preset="trial" aria-pressed="false">试写</button>'
        '<button type="button" class="btn active" data-write-preset="production" aria-pressed="true">生产</button>'
        '<button type="button" class="btn" data-write-preset="strict" aria-pressed="false">严格</button>'
        '</div></div>'
        '<div class="form-grid">'
        '<div class="field"><label for="continue-chapters">续写章节数</label><input id="continue-chapters" name="chapters" type="number" min="1" value="1" aria-describedby="continue-chapters-help"><small id="continue-chapters-help">本次连续处理的章节数量。</small></div>'
        '<div class="field"><label for="continue-resume">续写起始章</label><input id="continue-resume" name="resume_from" type="number" min="1" value="1"></div>'
        '<div class="field"><label for="continue-tier">检查严格程度</label>'
        '<select id="continue-tier" name="tier">'
        '<option value="low">快速 · 宽松通过（使用额度较少）</option>'
        '<option value="mid" selected>标准 · 平衡通过（默认）</option>'
        '<option value="high">严格 · 发布门槛</option>'
        '</select></div>'
        '</div>'
        '<details class="details-fold">'
        '<summary>高级参数</summary>'
        '<div class="form-grid">'
        '<div class="field"><label for="continue-budget">本次可用额度（人民币）</label><input id="continue-budget" name="budget_cny" type="number" min="0.1" max="6" step="any" value="6" aria-describedby="continue-budget-help"><small id="continue-budget-help">正文阶段最高 6 元；额度耗尽后停止新的模型请求。</small></div>'
        '<div class="field"><label for="continue-timeout">最长等待时间（分钟）</label><input id="continue-timeout" name="timeout_minutes" type="number" min="1" max="45" value="30" aria-describedby="continue-timeout-help"><small id="continue-timeout-help">到时后停止继续等待，已经保存的内容仍会保留。</small></div>'
        '<div class="field"><label for="continue-request-limit">模型请求上限</label><input id="continue-request-limit" name="max_model_requests" type="number" min="1" max="160" value="20" aria-describedby="continue-request-limit-help"><small id="continue-request-limit-help">默认每章 20 次，可调至任务上限 160 次；重写也计入，预算或时限也可能使任务提前停止。</small></div>'
        '<div class="field"><label for="continue-replan">每几章重规划</label><input id="continue-replan" name="replan_every" type="number" min="0" value="0"></div>'
        '<div class="field"><label for="continue-retries">最大重试</label><input id="continue-retries" name="max_retries" type="number" min="0" value="2"></div>'
        '<div class="field"><label for="continue-confidence">推进置信度</label><input id="continue-confidence" name="min_confidence" type="number" min="0" max="1" step="0.05" value="0.7"></div>'
        '</div>'
        '<label class="field-check"><input name="auto_advance" type="checkbox" checked> 自动推进实体状态</label>'
        '<small>开始前会自动检查当前运行方式与可用额度。</small>'
        '</details>'
        '<div class="form-actions" style="justify-content:space-between">'
        '<span></span>'
        '<button type="submit" id="write-book-submit" class="btn btn-paid" data-ui-action="paid">检查并继续</button>'
        '</div>'
        '</form>'
        '<div id="write-book-status"></div>'
        '</div>'
        '<div class="card-footer">'
        '<a class="btn btn-ghost btn-sm" href="/w/' + escape(name) + '/jobs">查看任务历史</a>'
        '</div>'
        '</div></div>'
        '</section>'

        # sidebar: readiness + recent jobs
        '<section class="section">'
        '<div class="grid cols-2">'
        '<div class="card">'
        '<div class="card-header"><h3 class="ornament">就绪检查</h3></div>'
        '<div class="card-body" id="readiness-panel"></div>'
        '</div>'
        '<div class="card">'
        '<div class="card-header"><h3 class="ornament">最近任务</h3></div>'
        '<div class="card-body" id="recent-jobs"></div>'
        '</div>'
        '</div>'
        '</section>'
    )
    return _render_shell(
        title=f"{name} · 续写",
        page_kind="continue",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, f"/w/{escape(name)}/"), ("续写", None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="continue"),
        workspace=name,
    )


def render_workspace_workbench(name: str, workspaces: Iterable[str]) -> str:
    """Four manuscript sections. Opening or closing a section preserves its editors."""
    esc = escape(name)
    main = (
        '<header class="page-header">'
        '<div class="titles">'
        '<h1>单章创作工作台</h1>'
        '<p class="muted">展开任一阶段查看内容。每次开始生成前都会请你确认。</p>'
        '</div>'
        '<div id="workbench-stage-pill"></div>'
        '</header>'

        # iter062: clickable step rail — jump back to any done/current stage;
        # locked stages are non-interactive. Filled by refreshWorkbench().
        '<div class="writing-spread"><div class="stage-index">'
        '<ol class="stepbar" id="workbench-stepbar" aria-label="四阶段进度"></ol>'
        '<div class="workbench-running-note" role="note">任务开始后可以离开此页，随时从「任务记录」查看进度。</div></div>'

        '<section class="continue-flow" aria-label="分步创作">'
        # stage ① 设定 (prepare-greenfield)
        '<div class="flow-step">'
        '<details class="card workbench-stage-card" id="stage-prepare-card">'
        '<summary class="card-header"><span class="stage-heading">准备设定</span>'
        # iter068 (Cluster A): id hooks so refreshWorkbench() can rewrite the
        # copy for an existing-book continuation (重建续写底座) vs greenfield.
        '<span class="muted" id="prepare-subtitle">梳理人物与世界观</span></summary>'
        '<div class="card-body">'
        '<form id="prepare-form" class="form-grid-2">'
        '<div class="field stage-source"><strong>故事来源</strong>'
        '<div class="muted" id="prepare-hint">正在读取作品信息…</div></div>'
        '<div class="field"><label for="prepare-budget-input">本阶段预算上限（元）</label>'
        '<input id="prepare-budget-input" name="budget_cny" type="number" min="0.1" max="3" step="any" value="3" required>'
        '<span class="muted">额度不足时可调整后重试；开始前会再次确认额度。</span></div>'
        '<div class="form-actions" style="align-items:flex-end">'
        '<button type="submit" id="prepare-submit" class="btn btn-paid" data-ui-action="paid" data-workbench-mutation disabled>生成设定</button>'
        '</div>'
        '</form>'
        '<div id="prepare-status"></div>'
        # iter 051a: expansion-stale hint (KB older than the edited expansion)
        '<div id="expansion-stale-hint"></div>'
        # iter 050 (B3): on-demand KB / entity_graph editor
        '<div class="form-actions" style="margin-top:12px">'
        '<button type="button" id="settings-toggle" class="btn btn-ghost btn-sm" data-workbench-mutation disabled aria-controls="settings-panel" aria-expanded="false">查看与编辑设定</button>'
        '</div>'
        '<div id="settings-panel" hidden>'
        # iter 051a: structured premise expansion editor (data/premise_expansion.json)
        '<section id="expansion-panel" aria-labelledby="expansion-heading" hidden>'
        '<div class="field"><h3 id="expansion-heading">立意扩写稿</h3>'
        '<div id="expansion-empty" class="muted" hidden>尚未生成扩写稿；可点「重新扩写」生成，或直接填写后保存。</div></div>'
        '<div class="field"><label for="exp-genre-tone">题材基调</label>'
        '<input type="text" id="exp-genre-tone" maxlength="300"></div>'
        '<div class="field"><label for="exp-protagonist">主角卡</label>'
        '<textarea id="exp-protagonist" rows="3" maxlength="2000"></textarea></div>'
        '<div class="field"><label for="exp-world-notes">世界观要点（每行一条）</label>'
        '<textarea id="exp-world-notes" rows="3"></textarea></div>'
        '<div class="field"><label for="exp-central-conflict">主冲突</label>'
        '<textarea id="exp-central-conflict" rows="2" maxlength="2000"></textarea></div>'
        '<div class="field"><label for="exp-ending-anchor">结局锚点</label>'
        '<textarea id="exp-ending-anchor" rows="2" maxlength="1000"></textarea></div>'
        '<div class="field"><label for="exp-arc-hints">前期弧线提示（每行一条）</label>'
        '<textarea id="exp-arc-hints" rows="3"></textarea></div>'
        '<div class="form-actions" style="justify-content:flex-end">'
        '<button type="button" id="expansion-regen" class="btn btn-paid btn-sm" data-ui-action="paid">重新扩写</button>'
        '<button type="button" id="expansion-save" class="btn btn-secondary btn-sm" data-workbench-mutation disabled>保存扩写稿</button>'
        '</div>'
        '<div id="expansion-status"></div>'
        '<hr class="divider"></section>'
        '<div id="knowledge-panel">'
        '<div class="field"><label for="kb-md">作品知识库（可编辑）</label>'
        '<textarea id="kb-md" rows="12"></textarea></div>'
        '<p class="muted">保存设定后，工作台会按依赖链提示重新生成大纲 / 细纲；'
        '已写正文与其评审记录不受影响。</p>'
        '<div class="form-actions" style="justify-content:flex-end">'
        '<button type="button" id="kb-save" class="btn btn-secondary btn-sm" data-workbench-mutation disabled>保存知识库</button>'
        '</div>'
        '<div id="entity-panel" style="margin-top:12px"></div></div>'
        # iter 056: 作家风格卡（仅 premise 自创书；JS 据 workbench has_start_point gate）
        '<details class="details-fold" id="style-card-fold" style="margin-top:12px" hidden>'
        '<summary class="card-header">作家风格卡 <span class="muted">（仅自创书，注入写作笔法）</span></summary>'
        '<div id="style-card-body">'
        '<p class="muted" style="margin:8px 0">从预置库选一张，或上传样本提取；可在下方编辑器微调。仅从立意创建的作品生效，下一章写作时应用。</p>'
        '<div id="style-preset-grid" class="grid cols-3"></div>'
        '<details style="margin-top:12px"><summary class="muted">没有合适的？从写作样本提取</summary>'
        '<div class="field" style="margin-top:8px"><label for="style-sample-text">粘贴写作样本（≥200 字；只提炼笔法，不复制情节）</label>'
        '<textarea id="style-sample-text" rows="5"></textarea></div>'
        '<div class="field"><label for="style-sample-file">或上传文本文件（.txt / .md）</label>'
        '<input type="file" id="style-sample-file" accept=".txt,.md"></div>'
        '<div class="form-actions"><button type="button" id="style-extract-btn" class="btn btn-paid btn-sm" data-ui-action="paid">提取风格卡</button></div>'
        '<div id="style-extract-status"></div>'
        '</details>'
        '<hr class="divider">'
        '<div id="style-card-empty" class="muted" hidden>尚未设定风格卡；从上方选预置或提取样本，或直接填写后保存。</div>'
        '<div class="field"><label for="style-name">风格卡名称</label>'
        '<input type="text" id="style-name" maxlength="40"></div>'
        '<div class="field"><label for="style-category">流派定位</label>'
        '<input type="text" id="style-category" maxlength="40"></div>'
        '<div class="field"><label for="style-rhythm">叙事节奏</label>'
        '<textarea id="style-rhythm" rows="2" maxlength="200"></textarea></div>'
        '<details><summary class="muted">更多风格维度</summary>'
        '<div class="field" style="margin-top:8px"><label for="style-sentence">句式特征</label>'
        '<textarea id="style-sentence" rows="2" maxlength="200"></textarea></div>'
        '<div class="field"><label for="style-diction">用词偏好</label>'
        '<textarea id="style-diction" rows="2" maxlength="200"></textarea></div>'
        '<div class="field"><label for="style-imagery">意象比喻</label>'
        '<textarea id="style-imagery" rows="2" maxlength="300"></textarea></div>'
        '<div class="field"><label for="style-dialogue">对话风格</label>'
        '<textarea id="style-dialogue" rows="2" maxlength="300"></textarea></div>'
        '<div class="field"><label for="style-subtext">含蓄度</label>'
        '<textarea id="style-subtext" rows="2" maxlength="300"></textarea></div>'
        '<div class="field"><label for="style-narration">叙述视角</label>'
        '<textarea id="style-narration" rows="2" maxlength="200"></textarea></div>'
        '<div class="field"><label for="style-signatures">标志性笔法（每行一条）</label>'
        '<textarea id="style-signatures" rows="3"></textarea></div>'
        '<div class="field"><label for="style-taboo">规避笔法（每行一条）</label>'
        '<textarea id="style-taboo" rows="2"></textarea></div>'
        '</details>'
        '<div class="form-actions" style="justify-content:flex-end">'
        '<button type="button" id="style-save" class="btn btn-secondary btn-sm" data-workbench-mutation disabled>保存风格卡</button>'
        '</div>'
        '<div id="style-card-status"></div>'
        '</div>'
        '</details>'
        '</div>'
        '</div></details></div>'

        # stage ② 大纲 (debate) + editable outline
        '<div class="flow-step">'
        '<details class="card workbench-stage-card" id="stage-outline-card">'
        '<summary class="card-header"><span class="stage-heading">生成大纲</span>'
        '<span class="muted">确定全书的走向</span></summary>'
        '<div class="card-body">'
        '<form id="outline-form" class="form-grid-2">'
        '<div class="field stage-source"><strong>全书大纲</strong>'
        '<div class="muted">根据已有设定梳理主线。生成后可直接修改并保存。</div></div>'
        '<div class="field"><label for="outline-budget-input">本阶段预算上限（元）</label>'
        '<input id="outline-budget-input" name="budget_cny" type="number" min="0.1" max="33" step="any" value="8" required>'
        '<span class="muted">额度不足时可调整后重试；开始前会再次确认额度。</span></div>'
        '<div class="form-actions" style="align-items:flex-end">'
        '<button type="submit" id="outline-submit" class="btn btn-paid" data-ui-action="paid" data-workbench-mutation disabled>生成大纲</button>'
        '</div>'
        '</form>'
        '<div id="outline-status"></div>'
        '<div class="field" style="margin-top:12px"><label for="outline-md">大纲内容（可编辑）</label>'
        '<textarea id="outline-md" rows="12" placeholder="生成后在此查看 / 编辑大纲，然后点保存…"></textarea></div>'
        '<div class="form-actions" style="justify-content:flex-end">'
        '<button type="button" id="outline-save" class="btn btn-secondary" data-workbench-mutation disabled>保存大纲</button>'
        '</div>'
        '</div></details></div>'

        # stage ③ 细纲 (plan-chapters)
        '<div class="flow-step">'
        '<details class="card workbench-stage-card" id="stage-plan-card">'
        '<summary class="card-header"><span class="stage-heading">生成细纲</span>'
        '<span class="muted">安排每章的开场、事件和结尾</span></summary>'
        '<div class="card-body">'
        '<form id="plan-chapters-form" class="form-grid-2">'
        '<div class="field"><label for="plan-target-chapters">计划章节数</label>'
        '<input id="plan-target-chapters" name="target_chapters" type="number" min="1" max="200" value="5"></div>'
        '<div class="field"><label for="plan-budget-input">本阶段预算上限（元）</label>'
        '<input id="plan-budget-input" name="budget_cny" type="number" min="0.1" max="10" step="any" value="2" required>'
        '<span class="muted">额度不足时可调整后重试；开始前会再次确认额度。</span></div>'
        '<div class="form-actions" style="align-items:flex-end">'
        '<button type="submit" id="plan-chapters-submit" class="btn btn-paid" data-ui-action="paid" data-workbench-mutation disabled>生成细纲</button>'
        '</div>'
        '</form>'
        '<div id="plan-chapters-status"></div>'
        '<div id="plan-chapters-preview" class="muted" style="margin-top:12px">尚未生成细纲。</div>'
        '</div>'
        '<div class="card-footer">'
        '<a class="btn btn-ghost btn-sm" href="/w/' + esc + '/plan">查看细纲详情 →</a>'
        '</div>'
        '</details></div>'

        # stage ④ 正文 (write-book)
        '<div class="flow-step">'
        '<details class="card workbench-stage-card" id="stage-write-card">'
        '<summary class="card-header"><span class="stage-heading">撰写正文</span>'
        '<span class="muted">逐章写作与评审</span></summary>'
        '<div class="card-body">'
        '<form id="write-book-form" class="form-grid">'
        '<div class="field"><label for="write-chapters-input">写几章</label>'
        '<input id="write-chapters-input" name="chapters" type="number" min="1" value="1"></div>'
        '<div class="field"><label for="write-tier-select">评审档位</label>'
        '<select id="write-tier-select" name="tier">'
        '<option value="low">快速 · 试写</option>'
        '<option value="mid" selected>标准 · 日常创作</option>'
        '<option value="high">严格 · 发布门槛</option>'
        '</select></div>'
        # iter166: every paid Web write is bounded; keep a smaller configured
        # project default but never render zero or exceed the single-job cap.
        '<div class="field"><label for="write-budget-input">预算上限（元）</label>'
        '<input id="write-budget-input" name="budget_cny" type="number" min="0.1" max="6" step="any" value="'
        + _format_budget(_write_budget_default()) + '">'
        '<span class="muted">正文与失败稿恢复均为单章最高 6 元；额度耗尽后不再发起新的模型请求。</span>'
        '</div>'
        '<div class="field"><label for="write-timeout-input">最长等待（分钟）</label>'
        '<input id="write-timeout-input" name="timeout_minutes" type="number" min="1" max="45" value="45">'
        '</div>'
        '<div class="field"><label for="write-request-limit">模型请求上限</label>'
        '<input id="write-request-limit" name="max_model_requests" type="number" min="1" max="160" value="20"><small>默认每章 20 次，可调至任务上限 160 次；重写也计入。</small>'
        '</div>'
        '<div class="form-actions" style="align-items:flex-end">'
        '<button type="submit" id="write-book-submit" class="btn btn-paid" data-ui-action="paid" data-workbench-mutation disabled>开始写书</button>'
        '<button type="button" id="write-recovery-submit" class="btn btn-paid" data-ui-action="paid" data-cta-action="retry_write_book" data-workbench-mutation hidden disabled>归档并重新生成本章</button>'
        '<a id="write-book-open-chapter" class="btn btn-primary" href="/w/' + esc + '/chapters" hidden>打开章节</a>'
        '</div>'
        '</form>'
        '<div id="write-book-status"></div>'
        '</div>'
        '<div class="card-footer">'
        '<a class="btn btn-ghost btn-sm" href="/w/' + esc + '/chapters">查看章节</a>'
        '</div>'
        '</details></div>'
        '</section></div>'
    )
    return _render_shell(
        title=f"{name} · 工作台",
        page_kind="workbench",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, f"/w/{escape(name)}/"), ("工作台", None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="workbench"),
        workspace=name,
    )


# ---------------------------------------------------------------------------
# Page: plan viewer
# ---------------------------------------------------------------------------


def render_workspace_plan(name: str, workspaces: Iterable[str]) -> str:
    main = (
        '<header class="page-header">'
        '<div class="titles">'
        '<h1>故事规划</h1>'
        '<p class="muted">章节计划可以编辑。全局大纲和创作决定仅供查看。</p>'
        '</div>'
        '<div id="plan-summary" class="cluster"></div>'
        '</header>'
        '<section class="tabs">'
        '<div class="tab-list" aria-label="规划内容">'
        '<button class="tab active" data-tab="chapters">章节计划</button>'
        '<button class="tab" data-tab="outline">大纲</button>'
        '<button class="tab" data-tab="decisions">创作决定</button>'
        '</div>'
        '<div class="tab-panel active" id="tab-chapters" data-plan-pane="chapters">'
        '<p class="muted">载入中…</p></div>'
        '<div class="tab-panel" id="tab-outline" data-plan-pane="outline">'
        '<p class="muted">载入中…</p></div>'
        '<div class="tab-panel" id="tab-decisions" data-plan-pane="decisions">'
        '<p class="muted">载入中…</p></div>'
        '</section>'
    )
    return _render_shell(
        title=f"{name} · 计划",
        page_kind="plan",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, f"/w/{escape(name)}/"), ("计划", None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="plan"),
        workspace=name,
    )


# ---------------------------------------------------------------------------
# Page: chapters list
# ---------------------------------------------------------------------------


def render_workspace_chapters(name: str, workspaces: Iterable[str]) -> str:
    main = (
        '<header class="page-header">'
        '<div class="titles">'
        '<h1>章节列表</h1>'
        '<p class="muted">打开草稿即可阅读、编辑并查看检查记录。原文目录仅供查阅。</p>'
        '</div>'
        f'<a class="btn btn-secondary" href="/w/{escape(name)}/search" data-leave-guard>搜索全文</a>'
        '</header>'
        '<section class="section">'
        '<div class="chapters-filter phase-d-toolbar">'
        '<div class="field"><label for="chapter-search">搜索章节</label><input type="search" id="chapter-search" placeholder="输入章号或标题" autocomplete="off"></div>'
        '<div class="field"><span class="field-label">来源</span><div class="filter-toggle cluster" role="group" aria-label="按章节来源筛选">'
        '<button type="button" class="btn btn-ghost btn-sm active" data-mode="all" aria-pressed="true">全部</button>'
        '<button type="button" class="btn btn-ghost btn-sm" data-mode="drafts" aria-pressed="false">续写章节</button>'
        '<button type="button" class="btn btn-ghost btn-sm" data-mode="source" aria-pressed="false">原文章节</button>'
        '</div></div>'
        '<div class="field"><label for="chapter-sort">排序</label><select id="chapter-sort"><option value="descending">章号倒序</option><option value="number">章号正序</option></select></div>'
        '<button type="button" class="btn btn-secondary" id="chapter-clear-filter">清除筛选</button>'
        '</div>'
        '<div id="chapter-filter-status" role="status" aria-live="polite"></div>'
        '<div id="chapters-table"></div>'
        '</section>'
    )
    return _render_shell(
        title=f"{name} · 章节",
        page_kind="chapters",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, f"/w/{escape(name)}/"), ("章节", None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="chapters"),
        workspace=name,
    )


# ---------------------------------------------------------------------------
# Page: full-text search (iter075)
# ---------------------------------------------------------------------------


def render_workspace_search(name: str, workspaces: Iterable[str]) -> str:
    # 三态容器均由 static.py 的 initSearch() 在客户端渲染：初始引导 → 检索中 →
    # 有结果 / 无结果 / 错误卡。后端只出骨架，正文/高亮全在前端 DOM 安全构建。
    main = (
        '<header class="page-header">'
        '<div class="titles">'
        '<h1>内容搜索</h1>'
        '<p class="muted">输入两个字即可自动检索。查找单字时，请按回车或点击搜索。</p>'
        '</div>'
        '</header>'
        '<section class="section">'
        '<div class="search-hero" role="search" aria-label="全文搜索">'
        '<div class="search-box-wrap">'
        '<span class="search-icon" aria-hidden="true"></span>'
        '<input type="search" id="search-input" class="search-box" '
        'aria-label="全文搜索关键词" '
        'placeholder="人名、地点或情节" autofocus enterkeyhint="search" '
        'autocomplete="off" spellcheck="false">'
        '<button type="button" class="btn btn-primary" id="search-submit">搜索</button>'
        '</div>'
        '<div class="search-sources cluster" id="search-sources" role="group" aria-label="搜索范围">'
        '<label><input type="checkbox" value="original" checked> 原文章节</label>'
        '<label><input type="checkbox" value="draft" checked> 续写章节</label>'
        '<label><input type="checkbox" value="kb" checked> 人物与故事资料</label>'
        '</div>'
        '<button type="button" class="btn btn-secondary" id="search-clear">清除筛选</button>'
        '</div>'
        '<p class="search-summary muted" id="search-summary" role="status" aria-live="polite"></p>'
        '<div id="search-results" class="search-results">'
        '<div class="empty-state"><span class="ornament" aria-hidden="true"></span>'
        '<h3>输入关键词开始检索</h3>'
        '<p class="muted">查找人物的初次登场，或回看一条伏笔出现过的章节。</p></div>'
        '</div>'
        '</section>'
    )
    return _render_shell(
        title=f"{name} · 搜索",
        page_kind="search",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, f"/w/{escape(name)}/"), ("搜索", None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="search"),
        workspace=name,
    )


# ---------------------------------------------------------------------------
# Page: chapter detail
# ---------------------------------------------------------------------------


def render_workspace_chapter_detail(
    name: str,
    chapter_no: int,
    workspaces: Iterable[str],
    *,
    adjacent_chapters: Sequence[int] = (),
) -> str:
    def turn(target: int, rel: str) -> str:
        if target not in adjacent_chapters:
            return ""
        label = "上一章" if rel == "prev" else "下一章"
        return (
            f'<a class="btn btn-ghost" data-leave-guard href="/w/{escape(name)}/chapter/{target}" '
            f'rel="{rel}" aria-label="{label}，第 {target} 章">{icon("arrow")}{label}</a>'
        )

    main = (
        '<header class="page-header">'
        '<div class="titles">'
        f'<h1>第 {chapter_no} 章</h1>'
        '<div class="chapter-meta-bar" id="chapter-meta-bar"></div>'
        '</div>'
        '<div class="topbar-actions">'
        f'<a class="btn btn-ghost btn-sm" href="/w/{escape(name)}/chapters" data-leave-guard>返回章节列表</a>'
        f'<a class="btn btn-ghost btn-sm" href="/w/{escape(name)}/" data-leave-guard>回作品概览</a>'
        '</div>'
        '</header>'
        '<section class="tabs chapter-tabs">'
        '<div class="tab-list" aria-label="章节内容">'
        '<button class="tab active" data-tab="body">正文</button>'
        '<button class="tab" data-tab="edit">编辑</button>'
        '<button class="tab" data-tab="review">内容检查</button>'
        '<button class="tab" data-tab="lint">文字检查</button>'
        '<button class="tab" data-tab="style">文风</button>'
        '<button class="tab" data-tab="advisor">修改建议</button>'
        '<button class="tab" data-tab="history">保存记录</button>'
        '</div>'
        '<div class="reader-ribbon" role="group" aria-label="阅读与编辑排版">'
        f'<span class="reader-folio" role="heading" aria-level="1">第 {chapter_no} 章</span>'
        '<div class="reader-type">'
        '<button type="button" class="btn btn-ghost" id="reader-smaller" aria-label="减小字号" title="减小字号">−</button>'
        '<output id="reader-size" aria-label="正文字号">18</output>'
        '<button type="button" class="btn btn-ghost" id="reader-larger" aria-label="增大字号" title="增大字号">＋</button>'
        '<select id="reader-leading" aria-label="正文行距" title="正文行距">'
        '<option value="tight">紧凑行距</option><option value="normal" selected>标准行距</option><option value="loose">宽松行距</option>'
        '</select></div>'
        '<button type="button" id="reader-focus" class="btn btn-ghost" aria-pressed="false" title="专注模式，按 Esc 退出">'
        '<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">'
        '<path d="M3 7V3h4m6 0h4v4m0 6v4h-4m-6 0H3v-4"/></svg><span>专注</span></button>'
        '</div>'
        '<div class="tab-panel active" id="tab-body">'
        '<p class="reader-unsaved" role="status">这里显示上次保存的正文。编辑页还有未保存的修改。</p>'
        '<div id="chapter-body" class="card"><div class="card-body">载入中…</div></div>'
        '<nav class="page-turns" aria-label="章节翻页">'
        f'{turn(chapter_no - 1, "prev")}'
        f'<a class="btn btn-ghost" data-leave-guard href="/w/{escape(name)}/chapters">{icon("list")}目录</a>'
        f'{turn(chapter_no + 1, "next")}'
        '</nav>'
        '</div>'
        # iter 050 (B1/B2): in-place draft edit + re-review
        '<div class="tab-panel" id="tab-edit">'
        '<div class="card"><div class="card-body editor-paper">'
        '<details class="chapter-reference" id="chapter-reference"><summary>对照本章细纲</summary>'
        '<div id="chapter-reference-body" aria-live="polite"></div></details>'
        '<div class="field"><div class="editor-heading"><label for="draft-edit-area">正文内容</label>'
        '<span id="draft-character-count" class="muted"></span></div>'
        '<textarea id="draft-edit-area" disabled rows="18" placeholder="载入中…" aria-describedby="draft-edit-help"></textarea></div>'
        '<p class="muted" id="draft-edit-help">保存后，本章及后文需要复核。请从最早修改章开始「保存并重新检查」。通过后按新稿更新故事记忆。</p>'
        '<div class="form-actions">'
        '<button type="button" id="draft-save" disabled class="btn btn-secondary" aria-keyshortcuts="Control+S Meta+S" title="编辑时按 Ctrl+S 或 ⌘S 保存">保存</button>'
        '<button type="button" id="draft-save-review" disabled class="btn btn-paid" data-ui-action="paid">保存并重新检查</button>'
        '</div>'
        '<div id="draft-edit-status" class="save-state" role="status" aria-live="polite">尚未修改</div>'
        '</div></div>'
        '</div>'
        '<div class="tab-panel" id="tab-review"><p class="muted">载入中…</p></div>'
        '<div class="tab-panel" id="tab-lint"><p class="muted">载入中…</p></div>'
        '<div class="tab-panel" id="tab-style"><p class="muted">载入中…</p></div>'
        '<div class="tab-panel" id="tab-advisor"><p class="muted">载入中…</p></div>'
        '<div class="tab-panel" id="tab-history"><p class="muted">载入中…</p></div>'
        '</section>'
    )
    return _render_shell(
        title=f"{name} · 第 {chapter_no} 章",
        page_kind="chapter_detail",
        main_html=main,
        breadcrumb_html=_crumbs([
            ("书架", "/library"),
            (name, f"/w/{escape(name)}/"),
            ("章节", f"/w/{escape(name)}/chapters"),
            (f"第 {chapter_no} 章", None),
        ]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="chapter_detail"),
        workspace=name,
        chapter_no=chapter_no,
    )


# ---------------------------------------------------------------------------
# Page: reviews aggregate
# ---------------------------------------------------------------------------


def render_workspace_reviews(name: str, workspaces: Iterable[str]) -> str:
    main = (
        '<header class="page-header">'
        '<div class="titles">'
        '<h1>内容检查</h1>'
        '<p class="muted">按章核对人物、时间、地点、设定与前后文问题。查看位置不会修改检查状态。</p>'
        '</div>'
        '</header>'
        '<section class="section">'
        '<div id="reviews-panel" aria-live="polite"></div>'
        '</section>'
    )
    return _render_shell(
        title=f"{name} · 评审",
        page_kind="reviews",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, f"/w/{escape(name)}/"), ("评审", None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="reviews"),
        workspace=name,
    )


# ---------------------------------------------------------------------------
# Page: insights
# ---------------------------------------------------------------------------


def render_workspace_insights(name: str, workspaces: Iterable[str]) -> str:
    main = """
    <header class="page-header">
      <div class="titles"><h1>创作数据</h1>
        <p class="muted">按已保存的生成与检查记录汇总。缺少数据时保留空缺。</p>
      </div>
      <span class="badge no-dot">只读统计</span>
    </header>
    <div class="insight-ledger">
      <section>
        <h2 class="ornament">每章额度</h2>
        <p class="muted">按人民币统计，条形长度以最大已知费用为准。</p>
        <div id="insights-cost"></div>
      </section>
      <section>
        <h2 class="ornament">内容复用情况</h2>
        <p class="muted">按生成配置统计缓存复用比例。</p>
        <div id="insights-cache"></div>
      </section>
    </div>
    <section class="review-scores">
      <h2 class="ornament">内容检查分项</h2>
      <div id="insights-subscores"></div>
    </section>
    """
    return _render_shell(
        title=f"{name} · 创作数据",
        page_kind="insights",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, f"/w/{escape(name)}/"), ("数据", None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="insights"),
        workspace=name,
    )


# ---------------------------------------------------------------------------
# Page: jobs history + log tail
# ---------------------------------------------------------------------------


def render_workspace_jobs(name: str, workspaces: Iterable[str]) -> str:
    main = f"""
    <header class="page-header">
      <div class="titles"><h1>任务记录</h1>
        <p class="muted">离开页面后任务仍会继续。这里按已保存状态显示最近 20 项任务。</p>
      </div>
      <button type="button" id="jobs-refresh" class="btn btn-secondary">{icon("refresh")} 刷新状态</button>
    </header>
    <div class="jobs-filter" role="group" aria-label="筛选任务">
      <button type="button" class="btn active" data-job-filter="all" aria-pressed="true">全部</button>
      <button type="button" class="btn" data-job-filter="active" aria-pressed="false">处理中</button>
      <button type="button" class="btn" data-job-filter="done" aria-pressed="false">已完成</button>
      <button type="button" class="btn" data-job-filter="attention" aria-pressed="false">需要处理</button>
    </div>
    <div id="jobs-filter-status" class="sr-status" role="status"></div>
    <div id="jobs-recent"></div>
    <div id="jobs-logs" hidden aria-hidden="true"></div>
    """
    return _render_shell(
        title=f"{name} · 任务",
        page_kind="jobs",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), (name, f"/w/{escape(name)}/"), ("任务", None)]),
        topbar_actions_html=_topbar_actions(),
        sidebar_html=_sidebar(workspaces, active_workspace=name, active_section="jobs"),
        workspace=name,
    )


# ---------------------------------------------------------------------------
# Page: wizard (onboarding upload)
# ---------------------------------------------------------------------------


def render_wizard() -> str:
    # One naming rule for both creation paths and the server-side form handlers.
    def name_field(prefix: str) -> str:
        return f"""
        <div class="field">
          <label for="{prefix}-workspace">作品名</label>
          <input id="{prefix}-workspace" name="workspace" required maxlength="32"
            pattern="{WORKSPACE_NAME_HTML_PATTERN}" aria-describedby="{prefix}-workspace-help"
            title="使用中文、字母、数字或下划线，中间可以有短横线" placeholder="给作品起个名字">
          <small id="{prefix}-workspace-help">不超过 32 个字，支持中文、字母、数字、下划线，短横线只能放在中间。</small>
        </div>"""

    main = f"""
    <div class="wizard-sheet">
      <header class="page-header">
        <div class="titles"><h1>创建作品</h1></div>
        <div id="wizard-mode-card" role="status">正在确认运行方式…</div>
      </header>

      <section id="panel-type" aria-labelledby="type-title">
        <h2 id="type-title" tabindex="-1">选择创作方式</h2>
        <div id="type-form">
          <a class="wizard-choice" href="/wizard?type=novel" data-create="novel">
            <svg viewBox="0 0 320 148" aria-hidden="true" fill="none">
              <circle cx="197" cy="52" r="29" fill="#b64b34"/>
              <path fill="#c3c9bb" d="M12 87 93 36l51 30 25-8 38 15 28-24 73 38Z"/>
              <path fill="#7c9291" d="m41 85 50-20 20 4 15-6 34 13 24-9 14 5 31-12 53 25Z"/>
              <path fill="#35515a" d="m150 86 35-8 17 2 35-10 54 16Z"/>
              <path d="M15 90h290m-276 5h29m204 0h26m-24 5h13M56 41q7-2 12 4 1-7 9-10m-1 0q3-9 11-8m46 16q5-2 8 4 2-6 10-6"
                    stroke="#293f4b" stroke-width="1.4" stroke-linecap="round"/>
              <path fill="#263945" d="m50 116 36-34 74 21 74-21 36 34q-44-9-100 12h-20q-47-19-100-12Z"/>
              <path fill="#fff9ed" stroke="#263945" stroke-width="1.7" stroke-linejoin="round"
                    d="M160 123q-40-23-103-12l31-39q44-3 72 19 36-25 72-19l31 39q-63-11-103 12Z"/>
              <path stroke="#263945" stroke-width="1.5" d="M160 91v32M65 109q54-9 93 13m97-13q-48-10-92 12"/>
              <path stroke="#8a9083" d="M93 81q33 0 55 14m-60-8q32-2 57 11m-62-5q27-3 52 5m37-3q22-14 55-14m-52 17q27-13 57-11m-44 11q20-7 48-5"/>
              <path fill="#b64b34" d="m188 84 10-3q12 13 11 49l-7-6-6 8q4-32-8-48Z"/>
            </svg>
            <span class="choice-copy"><strong>从本地原文创建</strong>
              <span>导入已有小说，选一章接着写。</span>
              <small>TXT 或 EPUB</small>
            </span>
          </a>
          <a class="wizard-choice" href="/wizard?type=premise" data-create="premise">
            <svg viewBox="0 0 320 148" aria-hidden="true" fill="none">
              <circle cx="111" cy="55" r="32" fill="#cb8559"/>
              <path fill="#b6b0a0" d="m46 111 65-52 151 11-57 61Z"/>
              <path fill="#fff9ed" stroke="#273c48" stroke-width="1.6" d="m46 104 71-55 142 17-56 56Z"/>
              <path d="m70 94 133 15M81 86l130 15M92 78l127 15M103 70l123 15M114 62l120 15"
                    stroke="#c7c3b4" stroke-width="1.1"/>
              <path d="M95 89q29-28 29-15t18 3q8-6 4 1t13 1m-15 13q8-7 14-7"
                    stroke="#b64b34" stroke-width="1.8" stroke-linecap="round"/>
              <path fill="#273c48" d="M184 51 251 15q12-4 16 10l-61 46Z"/>
              <path fill="#ede1bc" d="m202 42 4-2 14 20-4 3Z"/>
              <path stroke="#c8cabb" d="m218 39 37-21"/>
              <path fill="#fbedd1" stroke="#273c48" stroke-width="2" stroke-linejoin="round"
                    d="m190 48 15 22-22 1-25 14 13-25Z"/>
              <circle cx="179" cy="69" r="3.5" fill="#273c48"/>
              <path stroke="#273c48" stroke-width="1.6" d="m158 85 21-16m14-17 12 17M36 115h43m-51-6h13m198 3h49m-58 6h23"/>
              <circle cx="115" cy="91" r="2" fill="#b64b34"/>
            </svg>
            <span class="choice-copy"><strong>创建原创故事</strong>
              <span>从一句话立意开始，构思新故事。</span>
              <small>可选 AI 扩写设定</small>
            </span>
          </a>
        </div>
        <div class="form-actions"><a class="btn btn-ghost" href="/library">返回书架</a></div>
      </section>

      <section class="card" id="panel-upload" hidden>
        <div class="card-header"><h2 tabindex="-1">导入本地原文</h2></div>
        <div class="card-body">
          <form id="wizard-form" enctype="multipart/form-data" class="stack">
            {name_field("upload")}
            <div class="field">
              <label for="upload-file">小说文件</label>
              <div class="wizard-upload">
                <svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="currentColor"
                     stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 20v4a3 3 0 0 0 3 3h18a3 3 0 0 0 3-3v-4M16 21V4m-7 7 7-7 7 7"/>
                </svg>
                <strong id="upload-file-label">选择小说文件，或拖放到这里</strong>
                <small id="upload-file-help">UTF-8 编码的 TXT 或 EPUB，小于 50 MB</small>
                <input id="upload-file" name="upload" type="file" accept=".epub,.txt" required
                       aria-describedby="upload-file-label upload-file-help">
              </div>
              <small>导入和切章都在本地完成。随后由你选择起点，确认前不会生成正文。</small>
            </div>
            <details class="wizard-advanced">
              <summary>高级选项</summary>
              <div class="field">
                <label for="upload-timeout">导入时限（分钟）</label>
                <input id="upload-timeout" name="timeout_minutes" type="number" min="0" max="1440" step="1"
                       placeholder="留空或填 0 即不限制">
              </div>
            </details>
            <div id="upload-error" role="alert"></div>
            <div class="form-actions">
              <button type="button" class="btn btn-ghost" data-back-to-type>返回</button>
              <button type="submit" class="btn btn-primary">导入并整理</button>
            </div>
          </form>
        </div>
      </section>

      <section class="card" id="panel-premise" hidden>
        <div class="card-header"><h2 tabindex="-1">写下故事立意</h2></div>
        <div class="card-body">
          <form id="premise-form" class="stack">
            {name_field("premise")}
            <div class="field">
              <label for="premise-text">一句话立意</label>
              <textarea id="premise-text" name="premise" rows="4" maxlength="2000" required
                        aria-describedby="premise-text-help" placeholder="主角是谁？想要什么？又有什么阻碍？"></textarea>
              <small id="premise-text-help">之后仍可在工作台修改设定。<span id="premise-length">0 / 2000</span></small>
            </div>
            <label class="field-check wizard-expand">
              <input type="checkbox" name="expand" checked>
              <span>自动扩写设定<small>交给 AI 拟一份设定稿。取消勾选将只保存立意。</small></span>
            </label>
            <div id="premise-error" role="alert"></div>
            <div class="form-actions">
              <button type="button" class="btn btn-ghost" data-back-to-type>返回</button>
              <button type="submit" class="btn btn-paid" data-ui-action="paid">从一句话开始</button>
            </div>
          </form>
        </div>
      </section>

      <section class="card" id="panel-progress" hidden>
        <div class="card-header"><h2 tabindex="-1">创建进度</h2></div>
        <div class="card-body" id="progress-body"><p class="muted" role="status">等待任务开始…</p></div>
      </section>
    </div>"""
    return _render_shell(
        title="新建作品 · 续写工作台",
        page_kind="wizard",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), ("新建作品", None)]),
        topbar_actions_html=_topbar_actions(current="wizard"),
        sidebar_html="",
        extra_scripts='<script src="/static/wizard.js"></script>',
    )


# ---------------------------------------------------------------------------
# Page: settings
# ---------------------------------------------------------------------------


def render_settings() -> str:
    main = f"""
    <div class="form-spread preferences">
      <div class="form-intro">
        <header class="page-header">
          <div class="titles"><h1>使用设置</h1>
            <p class="muted">这里的偏好适用于本机的所有小说。</p>
          </div>
        </header>
        <section class="mode-note">
          <h2>{icon("settings")} 当前运行方式</h2>
          <div id="settings-mode" class="public-mode-summary" role="status">正在读取…</div>
          <p class="muted">「离线模式」说明运行方式。「尚未开始」说明任务进度。</p>
        </section>
      </div>
      <section class="card preferences-sheet">
        <div class="card-header"><h2>创作偏好</h2>
          <span id="preferences-dirty" class="badge warn" hidden>修改未保存</span>
        </div>
        <div class="card-body">
          <form id="settings-form" class="stack" method="post" autocomplete="off" aria-describedby="settings-help"></form>
          <div id="settings-error" role="status"></div>
          <div id="restart-banner" role="status" hidden></div>
        </div>
        <div class="card-footer">
          <small id="settings-help">保存后，请重启本地服务让设置生效。</small>
          <button type="submit" form="settings-form" class="btn btn-primary" disabled>保存设置</button>
        </div>
      </section>
    </div>
    """
    return _render_shell(
        title="使用设置 · 续写工作台",
        page_kind="settings",
        main_html=main,
        breadcrumb_html=_crumbs([("书架", "/library"), ("设置", None)]),
        topbar_actions_html=_topbar_actions(current="settings"),
        sidebar_html="",
        extra_scripts='<script src="/static/settings.js"></script>',
    )


# ---------------------------------------------------------------------------
# Page: landing
# ---------------------------------------------------------------------------


def render_landing() -> str:
    main = f"""
    <header class="frontispiece">
      <div class="print-frame" aria-hidden="true">{PRINT_CORNER * 4}</div>
      <div class="front-copy">
        <time id="desk-date" hidden></time>
        <h1>写下一章<span aria-hidden="true">。</span></h1>
        <p>从一句灵感开始，或让未完的故事继续。</p>
        <div class="cluster">
          <a class="btn btn-primary" href="/wizard?type=novel">{icon("chapters")}导入续写</a>
          <a class="btn btn-secondary" href="/wizard?type=premise">{icon("continuation")}原创开书</a>
        </div>
      </div>
      <img class="front-print" src="/static/crane.webp" width="1536" height="1024"
           alt="" fetchpriority="high">
    </header>
    <section id="recent-works" aria-labelledby="recent-label" hidden>
      <div class="desk-heading">
        <h2 id="recent-label">最近创作</h2>
        <a href="/library">全部作品{icon("arrow")}</a>
      </div>
      <div class="recent-works-list"></div>
    </section>
    <section id="idea-drawer" aria-labelledby="ideas-label" hidden>
      <div class="desk-heading">
        <h2 id="ideas-label">灵感签</h2>
        <button type="button" id="shuffle-ideas">{icon("shuffle")}换一组</button>
      </div>
      <div class="idea-list" aria-live="polite"></div>
    </section>"""
    return _render_shell(
        title="续写工作台 · 小说创作与续写",
        page_kind="landing",
        main_html=main,
        breadcrumb_html=(
            '<span class="here">首页</span>'
            '<a href="/library" data-leave-guard>书架</a>'
        ),
        topbar_actions_html=_topbar_actions(current="landing"),
    )


# ---------------------------------------------------------------------------
# Legacy compatibility shim — older tests/external links still call
# ``templates.render_workspace(name)``. We keep that as an alias for the
# new "continue" page since that's where the original cockpit content
# lived (start-point form / plan form / write-book form). The dispatcher
# uses ``render_workspace_*`` directly.
# ---------------------------------------------------------------------------


def render_workspace(name: str, workspaces: Optional[Iterable[str]] = None) -> str:
    return render_workspace_continue(name, workspaces or [name])
