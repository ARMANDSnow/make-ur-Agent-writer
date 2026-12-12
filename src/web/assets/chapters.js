  // ===== page: full-text search (iter075) =================================
  // XSS 安全高亮的根：后端只回原始片段文本 + 整数 offsets；这里全程用 DOM
  // (createElement/createTextNode) 构建，绝不 innerHTML 拼正文/用户输入。即使
  // 正文含 <script>/<img onerror> 也只当纯文本渲染。
  const SEARCH_SOURCE_LABELS = { original: "原文章节", draft: "续写章节", kb: "人物与故事资料" };

  function buildSnippet(snippet) {
    const frag = document.createDocumentFragment();
    // Python supplies code-point offsets. UTF-16 indices would split a
    // supplementary Han character or emoji preceding a match.
    const text = Array.from(String((snippet && snippet.text) || ""));
    const offs = (snippet && Array.isArray(snippet.offsets)) ? snippet.offsets : [];
    let cursor = 0;
    for (let i = 0; i < offs.length; i++) {
      const pair = offs[i];
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const start = pair[0], end = pair[1];
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) continue;
      if (start < cursor || end > text.length || start >= end) continue;  // 越界防御
      if (start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, start).join("")));
      const mark = document.createElement("mark");
      mark.appendChild(document.createTextNode(text.slice(start, end).join("")));
      frag.appendChild(mark);
      cursor = end;
    }
    if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor).join("")));
    return frag;
  }

  function renderSearchHit(hit) {
    const card = document.createElement("article");
    card.className = "search-hit card";
    const head = document.createElement("div");
    head.className = "search-hit-head";
    const badge = document.createElement("span");
    const source = Object.prototype.hasOwnProperty.call(SEARCH_SOURCE_LABELS, hit && hit.source) ? hit.source : "unknown";
    badge.className = "badge source-" + source;
    badge.textContent = SEARCH_SOURCE_LABELS[source] || "来源待确认";
    head.appendChild(badge);
    let titleEl;
    titleEl = document.createElement("span");
    titleEl.className = "search-hit-title";
    titleEl.textContent = typeof hit.title === "string" && hit.title.trim() ? hit.title.slice(0, 160) : "未命名内容";
    head.appendChild(titleEl);
    const count = document.createElement("span");
    count.className = "search-hit-count";
    count.textContent = safePublicCount(hit.match_count) + " 处";
    head.appendChild(count);
    card.appendChild(head);
    const snippets = Array.isArray(hit.snippets) ? hit.snippets : [];
    for (let i = 0; i < snippets.length; i++) {
      const p = document.createElement("p");
      p.className = "search-snippet";
      p.appendChild(buildSnippet(snippets[i]));
      card.appendChild(p);
    }
    const action = document.createElement("a");
    action.className = "btn btn-secondary search-hit-open";
    if (source === "draft" && Number.isSafeInteger(hit.chapter_no) && hit.chapter_no > 0) {
      action.href = wsHref("/chapter/" + Number(hit.chapter_no));
      action.textContent = "打开";
      action.setAttribute("aria-label", "打开第 " + hit.chapter_no + " 章");
    } else if (source === "kb") {
      action.href = wsHref("/workbench#stage-prepare-card");
      action.textContent = "前往设定";
    } else if (source === "original") {
      action.href = wsHref("/chapters?source=source");
      action.textContent = "查看原文目录";
    } else {
      return card;
    }
    card.appendChild(action);
    return card;
  }

  async function initSearch() {
    const input = document.getElementById("search-input");
    const box = document.getElementById("search-results");
    const summary = document.getElementById("search-summary");
    const sourcesBox = document.getElementById("search-sources");
    const clearButton = document.getElementById("search-clear");
    const submit = document.getElementById("search-submit");
    if (!input || !box || !summary) return;
    let timer = null, seq = 0;

    function selectedSources() {
      return Array.prototype.slice
        .call(sourcesBox ? sourcesBox.querySelectorAll("input:checked") : [])
        .map(function (c) { return c.value; });
    }
    function showEmpty(title, body) {
      box.innerHTML = "";                       // 静态文案，无用户输入拼接
      const div = document.createElement("div");
      div.className = "empty-state";
      const h = document.createElement("h3"); h.textContent = title;   // textContent 安全
      const p = document.createElement("p"); p.className = "muted"; p.textContent = body || "";
      div.appendChild(h); div.appendChild(p);
      box.appendChild(div);
    }

    function syncUrl(q, active) {
      // iter076（codex 低风险项）：q/sources 写回 URL（replaceState 不产生历史条目），
      // 刷新/分享链接可恢复检索状态。
      try {
        const params = new URLSearchParams(location.search || "");
        if (q) params.set("q", q); else params.delete("q");
        if (active && active.length && active.length < 3) params.set("sources", active.join(","));
        else params.delete("sources");
        const qs = params.toString();
        history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
      } catch (e) { /* URL API 不可用时静默跳过 */ }
    }

    async function run(fromEnter) {
      // iter076（codex 审查 iter075 #3）：seq 必须在任何 early return **之前**递增——
      // 否则清空输入/取消勾选后，慢的在途旧响应回来仍 mine===seq，把空态覆盖回结果。
      const mine = ++seq;
      const q = input.value.trim();
      summary.textContent = "";
      const active = selectedSources();
      syncUrl(q, active);
      if (!q) { showEmpty("输入关键词开始检索", "查找人物的初次登场，或回看一条伏笔出现过的章节。"); return; }
      // iter076（codex 低风险项）：单字自动检索扫描面大——防抖路径要求 ≥2 字，
      // Enter 显式检索仍允许单字。
      if (!fromEnter && Array.from(q).length < 2) {
        showEmpty("再输入一个字，或点击搜索", "查找单个字也可以直接按回车。");
        return;
      }
      if (!active.length) { showEmpty("请选择检索范围", "勾选上方原文 / 续写 / 知识库其中之一。"); return; }
      summary.textContent = "检索中…";
      let data;
      try {
        // sources 传给后端做范围检索：total_matches / truncated 因而反映真实范围。
        data = await fetchJson(wsUrl("/search?q=" + encodeURIComponent(q) +
          "&sources=" + encodeURIComponent(active.join(","))));
      } catch (err) {
        if (mine === seq) {
          box.innerHTML = publicLoadError("搜索没有完成", "已有本地内容不受影响。请保持当前条件并重试。", '<button type="button" class="btn btn-secondary" data-search-retry>重试搜索</button>');
          summary.textContent = "";
          const retry = box.querySelector("[data-search-retry]");
          if (retry) retry.addEventListener("click", function () { run(true); });
        }
        return;
      }
      if (mine !== seq) return;                  // 已被更新的查询覆盖，丢弃旧响应
      const hits = data.hits || [];              // 后端已按 sources 过滤，无需客户端二次过滤
      if (!hits.length) {
        summary.textContent = "";
        showEmpty("没有找到符合条件的内容", "当前关键词：“" + q + "”；范围：" + active.map(function (item) { return SEARCH_SOURCE_LABELS[item] || "来源待确认"; }).join("、") + "。可调整条件或清除筛选。");
        return;
      }
      // iter076：total_matches 现在是截断前全局真实数，截断提示注明展示面。
      let s = "共找到 " + safePublicCount(data.total_matches) + " 处，显示 " + hits.length + " 条结果";
      if (data.truncated) s += "（仅展示部分内容）";
      summary.textContent = s;
      const frag = document.createDocumentFragment();
      hits.forEach(function (h) { frag.appendChild(renderSearchHit(h)); });
      box.innerHTML = "";
      box.appendChild(frag);
    }

    let composing = false;
    function debouncedRun() {
      ++seq;  // Invalidate the previous response during the debounce window too.
      clearTimeout(timer);
      if (!composing) timer = setTimeout(run, 250);
    }
    function searchNow() { clearTimeout(timer); run(true); }
    input.addEventListener("compositionstart", function () { composing = true; ++seq; clearTimeout(timer); });
    input.addEventListener("compositionend", function () { composing = false; debouncedRun(); });
    input.addEventListener("input", debouncedRun);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.isComposing && !composing && e.keyCode !== 229) searchNow();
    });
    if (submit) submit.addEventListener("click", searchNow);
    if (sourcesBox) sourcesBox.addEventListener("change", debouncedRun);   // 勾选变即重渲（含防抖）
    if (clearButton) clearButton.addEventListener("click", function () {
      clearTimeout(timer); ++seq; input.value = "";
      if (sourcesBox) sourcesBox.querySelectorAll("input").forEach(function (item) { item.checked = true; });
      summary.textContent = ""; syncUrl("", selectedSources());
      showEmpty("输入关键词开始搜索", "可在章节、人物和故事资料中组合查找。");
      input.focus();
    });

    // iter076（codex 低风险项）：从 URL 恢复 q/sources——刷新不丢状态。恢复的 q
    // 视同显式检索（允许单字）。
    try {
      const params0 = new URLSearchParams(location.search || "");
      const src0 = (params0.get("sources") || "").trim();
      if (src0 && sourcesBox) {
        const want = src0.split(",");
        Array.prototype.slice.call(sourcesBox.querySelectorAll("input")).forEach(function (c) {
          c.checked = want.indexOf(c.value) !== -1;
        });
      }
      const q0 = (params0.get("q") || "").trim();
      if (q0) { input.value = q0; run(true); }
    } catch (e) { /* URL API 不可用时保持默认空态 */ }
  }

  // ===== page: chapters list ==============================================
  async function initChapters() {
    const box = document.getElementById("chapters-table");
    if (!box) return;
    box.innerHTML = skeleton(6);
    try {
      const [drafts, manifest] = await Promise.all([
        fetchJson(wsUrl("/drafts")),
        fetchJson(wsUrl("/manifest")),
      ]);
      const entries = Array.isArray(drafts.drafts) ? drafts.drafts : [];
      const titles = new Map();
      if (entries.some(d => d && d.variant === "final")) {
        // Draft summaries and review results do not carry titles. A plan
        // heading is a lookup aid only, never a claim about the saved text.
        const data = await fetchJson(wsUrl("/plan")).catch(() => null);
        const chapters = data && data.plan && data.plan.chapters;
        if (Array.isArray(chapters) && !(data.outline_consistency && data.outline_consistency.stale)) {
          for (const plan of chapters) {
            const number = planChapterNumber(plan);
            if (number && typeof plan.title === "string") {
              titles.set(number, plan.title.trim().slice(0, 120));
            }
          }
        }
      }
      renderChapters(box, entries, Array.isArray(manifest.chapters) ? manifest.chapters : [], titles);
    } catch (err) {
      box.innerHTML = renderErrorCard(err);
    }
    bindChapterFilter();
  }
  function renderChapters(box, drafts, manifest, titles) {
    if (!drafts.length && !manifest.length) {
      box.innerHTML = emptyState(
        "还没有章节",
        "开始写作后，可以在这里找到每一份已保存的正文。",
        '<a class="btn btn-secondary" href="' + wsHref("/") + '">回作品概览</a>'
      );
      return;
    }
    const rows = [];
    for (const d of drafts) {
      if (!d || !["final", "partial"].includes(d.variant)) continue;
      const chapterNo = d.chapter;
      if (!Number.isSafeInteger(chapterNo) || chapterNo < 1 || chapterNo > 9999) continue;
      const id = "第 " + chapterNo + " 章";
      const isPartial = d.variant === "partial";
      const title = !isPartial && titles.get(chapterNo);
      const detailHref = wsHref("/chapter/" + chapterNo);
      const state = isPartial ? '<span class="badge warn">临时稿</span>'
        : d.needs_human_review ? '<span class="badge warn">需复核</span>'
        : '<span class="chapter-verdict">评审记录 ' + verdictBadge(d.review_verdict || d.verdict) + '</span>';
      rows.push(
        '<article class="chapter-item" data-chapter-item data-source="drafts" data-number="' + chapterNo + '" data-title="' + escapeHtml(title || "") + '">' +
        '<div class="chapter-item-main"><h2>' + id + '</h2>' +
        (title ? '<p class="muted">细纲题名 · ' + escapeHtml(title) + '</p>' : '') + '</div>' +
        '<span class="chapter-length">' + (isPartial ? '临时内容' : '正文草稿') + ' · ' + safePublicCount(d.chars).toLocaleString("zh-CN") + ' 字</span>' +
        state + (isPartial
          ? '<details class="partial-preview"><summary>查看临时内容</summary><div role="status" aria-live="polite"></div></details>'
          : '<div class="chapter-item-action"><a class="btn btn-ghost" href="' + detailHref + '#edit" aria-label="编辑第 ' + chapterNo + ' 章">编辑</a>' +
            '<a class="btn btn-secondary" href="' + detailHref + '" aria-label="打开章节 · 第 ' + chapterNo + ' 章">打开章节</a></div>') + '</article>'
      );
    }
    manifest.forEach(function (ch, index) {
      const title = typeof ch.title === "string" && ch.title.trim() ? ch.title.trim().slice(0, 120) : "原文章节 " + (index + 1);
      rows.push(
        '<article class="chapter-item source" data-chapter-item data-source="source" data-number="' + (index + 1) + '" data-title="' + escapeHtml(title) + '">' +
        '<div class="chapter-item-main"><h2>' + escapeHtml(title) + '</h2></div>' +
        '<span class="chapter-length">原文 · ' + safePublicCount(ch.char_count).toLocaleString("zh-CN") + ' 字</span>' +
        '<span class="badge no-dot">只读</span></article>'
      );
    });
    box.innerHTML = '<div class="chapter-items" id="chapters-data-table">' + rows.join("") + '</div><div id="chapters-empty-filter" hidden></div>';
    // A partial draft is a read-only preview. Never send the user to a raw
    // API response containing failure metadata, or to the final draft editor.
    box.querySelectorAll(".partial-preview").forEach(function (fold) {
      const chapter = fold.closest("[data-chapter-item]").dataset.number;
      const body = fold.querySelector('[role="status"]');
      let loaded = false;
      fold.addEventListener("toggle", async function () {
        if (!fold.open || loaded) return;
        loaded = true;
        body.textContent = "正在读取临时稿…";
        try {
          const data = await fetchJson(wsUrl("/draft/" + chapter + "?variant=partial"));
          if (data.variant !== "partial" || data.chapter !== Number(chapter) || typeof data.content !== "string") throw new Error();
          body.textContent = data.content || "临时稿暂无内容。";
        } catch {
          loaded = false;
          body.textContent = "临时稿读取失败，收起后再展开即可重试。";
        }
      });
    });
  }
  function bindChapterFilter() {
    const search = document.getElementById("chapter-search");
    const toggles = document.querySelectorAll(".filter-toggle .btn");
    const sort = document.getElementById("chapter-sort");
    const clear = document.getElementById("chapter-clear-filter");
    const live = document.getElementById("chapter-filter-status");
    let mode = new URLSearchParams(location.search).get("source") === "source" ? "source" : "all";
    const parent = document.getElementById("chapters-data-table");
    const items = Array.from(document.querySelectorAll("[data-chapter-item]"));
    let order = "";
    function apply() {
      const q = (search && search.value || "").trim().toLowerCase();
      const number = /^(?:第\s*)?(\d+)\s*章?$/.exec(q);
      toggles.forEach(function (toggle) {
        const selected = toggle.dataset.mode === mode;
        toggle.classList.toggle("active", selected);
        toggle.setAttribute("aria-pressed", String(selected));
      });
      if (parent && sort && sort.value !== order) {
        order = sort.value;
        const direction = order === "number" ? 1 : -1;
        // Keep author drafts together above the separate source numbering.
        items.sort(function (a, b) {
          if (a.dataset.source !== b.dataset.source) return a.dataset.source === "drafts" ? -1 : 1;
          return direction * (Number(a.dataset.number) - Number(b.dataset.number));
        });
        items.forEach(function (item) { parent.appendChild(item); });
      }
      let shown = 0;
      items.forEach((tr) => {
        const isSource = tr.dataset.source === "source";
        const title = (tr.dataset.title || "").toLowerCase();
        const matchesQuery = number ? Number(tr.dataset.number) === Number(number[1]) : !q || title.includes(q);
        let matchesMode = true;
        if (mode === "drafts") matchesMode = !isSource;
        else if (mode === "source") matchesMode = isSource;
        const visible = matchesQuery && matchesMode;
        tr.hidden = !visible;
        if (visible) shown += 1;
      });
      const empty = document.getElementById("chapters-empty-filter");
      if (empty) {
        empty.hidden = shown !== 0;
        empty.innerHTML = shown ? "" : emptyState("没有符合条件的章节", "当前条件：" + (q ? "关键词“" + q + "”；" : "") + ({ all: "全部来源", drafts: "续写章节", source: "原文章节" }[mode] || "全部来源"), '<button type="button" class="btn btn-secondary" data-clear-chapter-filter>清除筛选</button>');
      }
      if (live) live.textContent = items.length ? "显示 " + shown + " / " + items.length + " 条目录" : "";
    }
    if (search) search.addEventListener("input", apply);
    if (sort) sort.addEventListener("change", apply);
    function reset() {
      if (search) search.value = "";
      mode = "all";
      if (sort) sort.value = "descending";
      apply();
      if (search) search.focus();
    }
    if (clear) clear.addEventListener("click", reset);
    document.addEventListener("click", function (ev) { if (ev.target.closest("[data-clear-chapter-filter]")) reset(); });
    toggles.forEach((btn) => {
      btn.addEventListener("click", () => {
        mode = btn.dataset.mode || "all";
        apply();
      });
    });
    apply();
  }

  // ===== page: chapter detail ============================================
  let chapterDetailRequest = 0;
  async function refreshChapterDetail(num) {
    const request = ++chapterDetailRequest;
    try {
      const data = await fetchJson(wsUrl("/draft/" + num));
      if (request === chapterDetailRequest) renderChapterDetail(data);
    } catch (err) {
      if (request === chapterDetailRequest) throw err;
    }
  }
  async function initChapterDetail() {
    bindHashTabs();
    bindLintJump();
    bindReaderTools();
    const num = window.CHAPTER_NO;
    if (!num) return;
    bindChapterReference(num);
    bindDraftEditor(num);
    try {
      await refreshChapterDetail(num);
    } catch (err) {
      renderChapterDetailLoadError(err);
    }
  }
  // Only typography is shared across chapters. Focus is transient and never
  // moves or copies the live editor, so the draft snapshot remains valid.
  function bindReaderTools() {
    const root = document.querySelector(".chapter-tabs");
    const smaller = document.getElementById("reader-smaller");
    const larger = document.getElementById("reader-larger");
    const output = document.getElementById("reader-size");
    const leading = document.getElementById("reader-leading");
    const focus = document.getElementById("reader-focus");
    if (!root || !smaller || !larger || !output || !leading || !focus) return;
    const storageKey = "novel-reader-type-v1";
    const sizes = [16, 18, 20, 22, 24];
    let size = 18;
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "{}");
      if (stored && sizes.includes(stored.size)) size = stored.size;
      if (stored && ["tight", "normal", "loose"].includes(stored.leading)) leading.value = stored.leading;
    } catch { /* Unavailable storage never blocks loading a chapter. */ }
    function updateType(persist) {
      root.style.setProperty("--reader-size", size / 16 + "rem");
      root.dataset.leading = leading.value;
      output.textContent = String(size);
      smaller.disabled = size === sizes[0];
      larger.disabled = size === sizes[sizes.length - 1];
      if (persist) {
        try { localStorage.setItem(storageKey, JSON.stringify({ size: size, leading: leading.value })); }
        catch { /* Use this chapter's in-memory setting. */ }
      }
    }
    updateType(false);
    smaller.addEventListener("click", function () { size = Math.max(sizes[0], size - 2); updateType(true); });
    larger.addEventListener("click", function () { size = Math.min(sizes[sizes.length - 1], size + 2); updateType(true); });
    leading.addEventListener("change", function () { updateType(true); });
    function setFocus(active) {
      document.body.classList.toggle("chapter-focus", active);
      focus.setAttribute("aria-pressed", String(active));
      focus.querySelector("span").textContent = active ? "退出专注" : "专注";
      root.querySelectorAll(".page-turns a[rel]").forEach(function (link) {
        link.search = active ? "?focus=1" : "";
      });
      const here = new URL(location.href);
      if (active) here.searchParams.set("focus", "1");
      else here.searchParams.delete("focus");
      history.replaceState(null, "", here.pathname + here.search + here.hash);
    }
    if (new URLSearchParams(location.search).get("focus") === "1") setFocus(true);
    focus.addEventListener("click", function () {
      setFocus(!document.body.classList.contains("chapter-focus"));
    });
    window.addEventListener("keydown", function (ev) {
      if (ev.key !== "Escape" || ev.isComposing || ev.keyCode === 229 || ev.defaultPrevented || ev.repeat ||
          !document.body.classList.contains("chapter-focus") ||
          document.querySelector('dialog[open], .modal-backdrop, [aria-modal="true"]')) return;
      setFocus(false);
    });
  }
  function bindChapterReference(num) {
    const fold = document.getElementById("chapter-reference");
    const body = document.getElementById("chapter-reference-body");
    if (!fold || !body) return;
    let loading = false;
    let loaded = false;
    fold.addEventListener("toggle", async function () {
      if (!fold.open || loading || loaded) return;
      loading = true;
      body.textContent = "正在读取本章细纲…";
      try {
        const data = await fetchJson(wsUrl("/plan"));
        const rows = data && data.plan && data.plan.chapters;
        const chapter = Array.isArray(rows) && rows.find(row => row && Number(row.chapter_no) === num);
        const events = chapter && Array.isArray(chapter.key_events)
          ? chapter.key_events.filter(event => typeof event === "string" && event.trim()) : [];
        body.innerHTML = planConsistencyNotice(data.outline_consistency);
        const textFields = chapter ? [chapter.plot_purpose, chapter.opening_scene, chapter.ending_hook] : [];
        const labels = ["本章目的", "开场", "结尾"];
        const hasDetail = textFields.some(value => typeof value === "string" && value.trim());
        if (!hasDetail && !events.length) {
          body.append("本章尚无已保存的情节细纲。");
        }
        for (const [index, value] of textFields.entries()) {
          if (typeof value !== "string" || !value.trim()) continue;
          const paragraph = document.createElement("p");
          paragraph.textContent = labels[index] + "：" + value.trim();
          body.appendChild(paragraph);
        }
        if (events.length) {
          const list = document.createElement("ol");
          for (const event of events) {
            const item = document.createElement("li");
            item.textContent = event;
            list.appendChild(item);
          }
          body.appendChild(list);
        }
        loaded = true;
      } catch {
        body.textContent = "细纲读取失败。收起后再次展开即可重试。";
      } finally {
        loading = false;
      }
    });
  }
  function renderChapterDetailLoadError(err) {
    const errorHtml = renderErrorCard(err);
    ["chapter-body", "tab-review", "tab-lint", "tab-style", "tab-advisor", "tab-history"].forEach((id) => {
      const box = document.getElementById(id);
      if (box) box.innerHTML = errorHtml;
    });
    const area = document.getElementById("draft-edit-area");
    const saveBtn = document.getElementById("draft-save");
    const saveReviewBtn = document.getElementById("draft-save-review");
    const statusBox = document.getElementById("draft-edit-status");
    if (area) {
      area.disabled = true;
      area.placeholder = "正文加载失败";
    }
    if (saveBtn) saveBtn.disabled = true;
    if (saveReviewBtn) saveReviewBtn.disabled = true;
    if (statusBox) statusBox.innerHTML = errorHtml;
  }
  // iter 050 (B1/B2): in-place draft edit + optional re-review job.
  function updateDraftCharacterCount(area) {
    const counter = document.getElementById("draft-character-count");
    if (!counter) return;
    const count = Array.from(area.value.replace(/\s/g, "")).length;
    counter.textContent = count.toLocaleString("zh-CN") + " 个非空白字符";
  }
  function bindDraftEditor(num) {
    const area = document.getElementById("draft-edit-area");
    const saveBtn = document.getElementById("draft-save");
    const saveReviewBtn = document.getElementById("draft-save-review");
    const statusBox = document.getElementById("draft-edit-status");
    if (!area || !saveBtn || !saveReviewBtn) return;
    function saveState(text, kind) {
      if (!statusBox) return;
      statusBox.className = "save-state " + (kind || "");
      statusBox.textContent = text;
    }
    area.addEventListener("input", function () {
      area.dataset.dirty = "1";
      updateDraftCharacterCount(area);
      saveState("有尚未保存的修改", "warn");
    });
    area.addEventListener("keydown", function (event) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey ||
          event.isComposing || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      if (!event.repeat && !saveBtn.disabled && area.dataset.dirty === "1") saveBtn.click();
    });
    async function saveDraft() {
      if (area.dataset.loaded !== "1") throw new Error("正文尚未加载成功");
      const content = area.value;
      if (!content.trim()) {
        saveState("没有保存成功。正文不能为空，修改仍保留。", "error");
        showToast("正文不能为空", "error");
        return null;
      }
      const submitted = captureEditSnapshot(area);
      ++chapterDetailRequest;
      const res = await putJson(wsUrl("/draft/" + num), { content: content, expected_sha256: area.dataset.version });
      if (!res || typeof res.draft_sha256 !== "string" || !res.draft_sha256) throw new Error("unconfirmed_draft");
      area.dataset.version = res.draft_sha256;
      if (!acknowledgeEditSnapshot(submitted)) { saveState("已保存提交时的正文；仍有新的修改尚未保存", "warn"); return null; }
      return res;
    }
    area._saveBeforeLeave = async function () {
      saveBtn.disabled = true;
      saveReviewBtn.disabled = true;
      saveState("正在保存", "busy");
      try {
        const res = await saveDraft();
        if (!res) return false;
        saveState("已保存", "success");
        showToast("第 " + num + " 章已保存；内容检查需要更新", "info");
        return true;
      } catch (err) {
        saveState("没有保存成功。正文可能已在别处更新；修改仍保留，请先复制备份并重新加载核对。", "error");
        return false;
      } finally {
        saveBtn.disabled = false;
        saveReviewBtn.disabled = false;
      }
    };
    registerDirtyEditor("draft", {
      label: "正文",
      isDirty: function () { return area.isConnected && area.dataset.dirty === "1"; },
      save: area._saveBeforeLeave,
      discard: function () { delete area.dataset.dirty; },
      focus: function () {
        if (document.getElementById("tab-edit").hidden) document.querySelector('.tab[data-tab="edit"]').click();
        area.focus();
      },
    });
    async function reloadSavedDraft() {
      try {
        await refreshChapterDetail(num);
      } catch {
        const message = "正文已保存，但阅读页和检查记录未能刷新。请保留编辑内容，稍后重新加载核对。";
        if (!area.dataset.dirty) saveState(message, "warn");
        showToast(message, "warn");
      }
    }
    saveBtn.addEventListener("click", async function () {
      setControlBusy(saveBtn, true, "正在保存");
      const saved = await area._saveBeforeLeave();
      setControlBusy(saveBtn, false);
      if (saved) await reloadSavedDraft();
    });
    saveReviewBtn.addEventListener("click", async function () {
      if (!area.value.trim()) {
        saveState("没有保存成功。正文不能为空，修改仍保留。", "error");
        showToast("正文不能为空", "error");
        return;
      }
      if (!await confirmPaidAction({
        title: "确认保存并重新检查",
        action: "将保存当前正文并重新进行本章内容检查。",
        scope: paidLimitScope("第 " + num + " 章", NOVEL_STAGE_LIMITS["write-book"]),
        preservation: "当前正文会先保存；原评审记录不会覆盖正文。",
      })) return;
      saveBtn.disabled = true;
      setControlBusy(saveReviewBtn, true, "正在保存");
      saveState("正在保存", "busy");
      let draftSaved = false;
      let reviewAccepted = false;
      try {
        const res = await saveDraft();
        if (!res) return;
        draftSaved = true;
        saveState("已保存，正在检查", "busy");
        const job = await postModelRun(wsUrl("/run"), {
          step: "review-chapter",
          params: Object.assign({ chapter: Number(num) }, NOVEL_STAGE_LIMITS["write-book"]),
        });
        if (!job || !job.job_id) throw new Error("unconfirmed_review");
        reviewAccepted = true;
        await pollJob(job.job_id, statusBox, null, reloadSavedDraft);
      } catch (err) {
        if (!draftSaved) {
          saveState("无法确认保存结果。编辑内容仍保留，请先核对正文。", "error");
        } else if (!reviewAccepted && err.status >= 400 && err.status < 500 && err.status !== 408) {
          saveState("已保存，但检查没有开始。请先检查任务记录与运行条件。", "warn");
        } else {
          saveState("正文已保存，检查结果待确认。请先核对任务记录，避免重复提交。", "warn");
          if (statusBox) statusBox.insertAdjacentHTML("beforeend", ' <a href="' + wsHref("/jobs") + '">查看任务记录</a>');
        }
      } finally {
        saveBtn.disabled = false;
        setControlBusy(saveReviewBtn, false);
      }
    });
  }
  function _asLineNumber(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  function _extractAnchorLine(anchor) {
    if (anchor == null) return null;
    if (typeof anchor === "number" || typeof anchor === "string") return _asLineNumber(anchor);
    if (typeof anchor === "object") {
      for (const k of ["paragraph", "line", "para", "index"]) {
        const n = _asLineNumber(anchor[k]);
        if (n != null) return n;
      }
    }
    return null;
  }
  function _extractIssueLine(issue) {
    const line = _asLineNumber(issue && issue.line);
    return line != null ? line : _extractAnchorLine(issue && issue.anchor);
  }
  function _findReadingLine(line) {
    let target = document.querySelector('.reading-body [data-line="' + line + '"]');
    if (!target) {
      const nodes = Array.from(document.querySelectorAll(".reading-body [data-line]"));
      target = nodes.find((el) => Number(el.getAttribute("data-line")) >= line) || nodes[nodes.length - 1];
    }
    return target || null;
  }
  function _highlightReadingLine(target) {
    if (!target) return;
    target.classList.remove("jump-highlight");
    void target.offsetWidth;
    target.classList.add("jump-highlight");
    setTimeout(function () { target.classList.remove("jump-highlight"); }, 4000);
  }
  function jumpToParagraph(line) {
    _highlightReadingLine(_findReadingLine(line));
    const tabBody = document.querySelector('.tab[data-tab="body"]');
    if (tabBody) tabBody.click();
    setTimeout(function () {
      const target = _findReadingLine(line);
      if (!target) return;
      target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
      _highlightReadingLine(target);
    }, 50);
  }
  function bindLintJump() {
    document.addEventListener("click", function (ev) {
      const li = ev.target.closest("li[data-jump-line]");
      if (!li) return;
      const line = Number(li.getAttribute("data-jump-line"));
      if (Number.isFinite(line)) jumpToParagraph(line);
    });
  }
  function fmtStyleNumber(value, digits) {
    const n = finiteStyleNumber(value);
    if (n == null) return "—";
    return n.toFixed(digits == null ? 3 : digits);
  }
  function isPlainObject(value) {
    if (value == null || Object.prototype.toString.call(value) !== "[object Object]") return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }
  function renderStyleRewriteAudit(rewriteMeta) {
    const rewriteCount = rewriteMeta ? finiteStyleNumber(rewriteMeta.style_rewrite_count) : null;
    const rewriteTriggered = Number.isFinite(rewriteCount) && rewriteCount >= 1;
    const before = rewriteMeta && isPlainObject(rewriteMeta.style_drift_before) ? rewriteMeta.style_drift_before : null;
    const after = rewriteMeta && isPlainObject(rewriteMeta.style_drift_after) ? rewriteMeta.style_drift_after : null;
    const improvement = rewriteMeta ? finiteStyleNumber(rewriteMeta.style_drift_improvement) : null;
    if (!rewriteTriggered && !(rewriteMeta && rewriteMeta.style_drift_unresolved === true)) return "";
    return '<h4>定向改写复测</h4>' +
      '<div class="kv-list compact">' +
      '<div class="k">结果</div><div class="v">' +
        (rewriteMeta && rewriteMeta.style_drift_unresolved === true ? "仍需调整" : "已完成") +
        (rewriteMeta && rewriteMeta.style_rewrite_applied === true ? " · 已采用" : " · 已回退") + "</div>" +
      '<div class="k">调整前</div><div class="v">' + (before ? styleDriftBadge(before) : "—") + "</div>" +
      '<div class="k">调整后</div><div class="v">' + (after ? styleDriftBadge(after) : "—") + "</div>" +
      '<div class="k">改善幅度</div><div class="v">' +
        (Number.isFinite(improvement) ? escapeHtml(improvement.toFixed(3)) : "—") + "</div>" +
      '<div class="k">是否仍需调整</div><div class="v">' +
        (rewriteMeta && rewriteMeta.style_drift_unresolved === true ? "是" : "否") + "</div>" +
      "</div>";
  }
  function renderStyleDriftPanel(drift, fingerprint, baselineHash, rewriteMeta) {
    const rewriteHtml = renderStyleRewriteAudit(rewriteMeta);
    if (!isPlainObject(drift) || !drift.status) {
      return '<div class="stack"><p class="muted">本章暂无文风漂移检测记录。</p>' + rewriteHtml + "</div>";
    }
    const score = drift.style_drift_score == null ? "—" : fmtStyleNumber(drift.style_drift_score, 3);
    const top = Array.isArray(drift.top_dimensions) ? drift.top_dimensions.filter(isPlainObject) : [];
    const skipped = Array.isArray(drift.skipped_dimensions) ? drift.skipped_dimensions.filter(isPlainObject) : [];
    const rows = top.map((d, index) => (
      "<tr>" +
      "<td>写作特征 " + (index + 1) + "</td>" +
      "<td>" + fmtStyleNumber(d.current_value, 3) + "</td>" +
      "<td>" + fmtStyleNumber(d.baseline_value, 3) + "</td>" +
      "<td>" + fmtStyleNumber(d.tolerance, 3) + "</td>" +
      "<td>" + fmtStyleNumber(d.normalized_delta, 3) + "</td>" +
      "<td>" + fmtStyleNumber(d.dimension_score, 3) + "</td>" +
      "</tr>"
    )).join("");
    const skippedHtml = skipped.length
      ? '<div class="muted">有 ' + skipped.length + ' 项写作特征暂未比较。</div>'
      : "";
    const table = rows
      ? tableScroll('<table><thead><tr><th>特征</th><th>当前</th><th>参考</th><th>容差</th><th>偏差</th><th>评分</th></tr></thead><tbody>' + rows + '</tbody></table>')
      : '<p class="muted">暂无可比较维度。</p>';
    return '<div class="stack">' +
      '<div class="kv-list compact">' +
      '<div class="k">偏离程度</div><div class="v">' + styleDriftBadge(drift) + "</div>" +
      '<div class="k">综合评分</div><div class="v">' + escapeHtml(score) + "</div>" +
      '<div class="k">检查状态</div><div class="v">' + (drift.status === "skipped" ? "未检查" : "已检查") + "</div>" +
      '<div class="k">参考风格</div><div class="v">' + (fingerprint ? "已建立" : "未建立") + "</div>" +
      '</div>' +
      '<h4>偏离最高维度</h4>' +
      table +
      skippedHtml +
      rewriteHtml +
      "</div>";
  }
  function renderChapterDetail(data) {
    const meta = isPlainObject(data && data.meta) ? data.meta : {};
    const review = isPlainObject(data && data.review) ? data.review : {};
    const num = safeOptionalCount(data && data.chapter);
    const editArea = document.getElementById("draft-edit-area");
    const saveBtn = document.getElementById("draft-save");
    const saveReviewBtn = document.getElementById("draft-save-review");
    if (!data || typeof data.content !== "string" || typeof data.draft_sha256 !== "string") throw new Error("正文加载数据不完整");
    if (editArea) {
      editArea.disabled = false;
      editArea.placeholder = "";
    }
    if (saveBtn) saveBtn.disabled = false;
    if (saveReviewBtn) saveReviewBtn.disabled = false;
    // header bar
    const head = document.getElementById("chapter-meta-bar");
    if (head) {
      const rewriteCount = safeOptionalCount(meta.rewrite_count);
      // Match /drafts (Python len on the current file). A past review can
      // still refer to the previous manuscript after a manual edit.
      const charCount = Array.from(data.content).length.toLocaleString("zh-CN");
      head.innerHTML =
        (meta.needs_human_review === true ? '<span class="badge warn">需复核</span>' : verdictBadge(meta.verdict || review.verdict)) +
        styleDriftBadge(meta.style_drift) +
        styleRewriteBadge(meta) +
        '<span class="badge no-dot">重写 ' + (rewriteCount == null ? "—" : rewriteCount) + " 次</span>" +
        '<span class="badge no-dot" title="当前保存稿，含标点和空白">' + charCount + " 字</span>";
    }
    // edit tab — populate unless the user is mid-edit (mirrors outline-md)
    if (editArea && !editArea.dataset.dirty && (editArea.dataset.loaded !== "1" || document.activeElement !== editArea)) {
      editArea.value = data.content;
      updateDraftCharacterCount(editArea);
      editArea.dataset.version = data.draft_sha256;
    }
    if (editArea) editArea.dataset.loaded = "1";
    // body — render as paragraphs
    const body = document.getElementById("chapter-body");
    if (body) {
      const lines = (typeof data.content === "string" ? data.content : "").split(/\n/);
      body.innerHTML = '<div class="reading-body">' +
        lines.map((line, idx) => {
          const sourceLine = idx + 1;
          if (!line.trim()) return "";
          if (line.startsWith("#")) {
            return '<h2 data-line="' + sourceLine + '">' + escapeHtml(line.replace(/^#+\s*/, "")) + "</h2>";
          }
          return '<p data-line="' + sourceLine + '">' + escapeHtml(line) + "</p>";
        }).join("") + "</div>";
    }
    // reviews tab
    const reviewsBox = document.getElementById("tab-review");
    if (reviewsBox) {
      const candidates = Array.isArray(review.agent_reviews) ? review.agent_reviews : (Array.isArray(meta.agent_reviews) ? meta.agent_reviews : []);
      const agents = candidates.filter(isPlainObject);
      if (!agents.length) {
        reviewsBox.innerHTML = '<p class="muted">本章暂无评审记录。</p>';
      } else {
        reviewsBox.innerHTML = agents.map(renderAgentReview).join("");
      }
    }
    // 文字检查 tab
    const lintBox = document.getElementById("tab-lint");
    if (lintBox) {
      const issues = Array.isArray(meta.lint_issues) ? meta.lint_issues.filter(isPlainObject) : [];
      if (!issues.length) {
        lintBox.innerHTML = '<p class="muted">没有文字检查提示。</p>';
      } else {
        const byRule = new Map();
        for (const it of issues) {
          const k = it.rule_id || it.rule || it.type || "misc";
          if (!byRule.has(k)) byRule.set(k, []);
          byRule.get(k).push(it);
        }
        const groups = [];
        for (const [_rule, list] of byRule.entries()) {
          groups.push(
            '<div class="lint-group">' +
            '<h4>检查项 · ' + list.length + "</h4>" +
            "<ul>" +
            list.map((it) => {
              const anchorLine = _extractIssueLine(it);
              return '<li' + (anchorLine != null ? ' class="link-cell" data-jump-line="' + anchorLine + '"' : "") + '>' +
                '<span class="severity ' + escapeHtml((it.severity || "").toLowerCase()) + '">' +
                escapeHtml({ low: "提示", info: "提示", mid: "注意", warn: "注意", high: "重要", error: "重要" }[String(it.severity || "").toLowerCase()] || "状态待确认") + '</span>' +
                '<span>' + escapeHtml(typeof it.message === "string" ? it.message : "此处需要检查") + '</span>' +
                (anchorLine != null ? '<button type="button" class="btn btn-ghost anchor" aria-label="前往正文第 ' + anchorLine + ' 行">第 ' + anchorLine + ' 行</button>' : '') +
                '</li>';
            }).join("") +
            "</ul>" +
            "</div>"
          );
        }
        lintBox.innerHTML = '<div class="stack">' + groups.join("") + "</div>";
      }
    }
    // style drift tab
    const styleBox = document.getElementById("tab-style");
    if (styleBox) {
      styleBox.innerHTML = renderStyleDriftPanel(meta.style_drift, meta.style_fingerprint, meta.baseline_hash, meta);
    }
    // 修改建议 tab
    const advBox = document.getElementById("tab-advisor");
    if (advBox) {
      const suggestions = Array.isArray(meta.rewrite_suggestions)
        ? meta.rewrite_suggestions.filter(isPlainObject)
        : [];
      if (!suggestions.length) {
        advBox.innerHTML = '<p class="muted">暂无改写建议。</p>';
      } else {
        advBox.innerHTML = '<div class="stack">' + suggestions.map((s) => (
          '<div class="advisor-item">' +
          '<span class="type">修改建议</span>' +
          '<div class="section">' + escapeHtml(typeof s.section === "string" ? s.section : "（整段）") + "</div>" +
          '<div class="guidance">' + escapeHtml(typeof s.guidance === "string" ? s.guidance : "") + "</div>" +
          "</div>"
        )).join("") + "</div>";
      }
    }
    // history tab (iter 074: + 多版本草稿 diff)
    const histBox = document.getElementById("tab-history");
    if (histBox) {
      const historyRewriteCount = safeOptionalCount(meta.rewrite_count);
      const historyRewriteRound = safeOptionalCount(meta.rewrite_round);
      histBox.innerHTML =
        '<div class="kv-list compact">' +
        '<div class="k">重写次数</div><div class="v">' + (historyRewriteCount == null ? "—" : historyRewriteCount) + "</div>" +
        '<div class="k">重写轮次</div><div class="v">' + (historyRewriteRound == null ? "—" : historyRewriteRound) + "</div>" +
        '<div class="k">是否润色</div><div class="v">' + (meta.polish_applied === true ? "是" : meta.polish_applied === false ? "否" : "状态待确认") + "</div>" +
        '<div class="k">历史快照</div><div class="v">' + (typeof meta.snapshot_path === "string" && meta.snapshot_path ? "已保留" : "无") + "</div>" +
        "</div>" +
        '<div class="diff-panel">' +
        '<h4>多版本对比</h4>' +
        '<div class="diff-controls">' +
        '<label>基准 <select id="diff-v1"></select></label>' +
        '<span class="diff-arrow">→</span>' +
        '<label>对比 <select id="diff-v2"></select></label>' +
        '<button type="button" id="diff-run" class="btn btn-secondary btn-sm">对比</button>' +
        '</div>' +
        '<div id="diff-output" class="diff-output muted">载入版本…</div>' +
        '</div>';
      loadChapterDiffVersions(num);
    }
  }
  // iter 074: chapter version diff (current draft vs archived retry snapshots)
  // iter076（codex 审查 iter074 #4）：diffSeq stale guard——连续切版本/重渲染时，
  // 慢的旧响应不得覆盖新选择的结果（与搜索页 seq 同款）。
  let diffSeq = 0;
  async function loadChapterDiffVersions(num) {
    const out = document.getElementById("diff-output");
    const s1 = document.getElementById("diff-v1");
    const s2 = document.getElementById("diff-v2");
    if (!out || !s1 || !s2) return;
    const mine = ++diffSeq;
    let versions;
    try {
      const data = await fetchJson(wsUrl("/chapter/" + num + "/versions"));
      versions = data.versions || [];
    } catch (err) {
      if (mine !== diffSeq) return;
      out.className = "diff-output";
      out.innerHTML = renderErrorCard(err);
      return;
    }
    if (mine !== diffSeq) return;
    const controls = document.querySelector(".diff-controls");
    if (versions.length < 2) {
      if (controls) controls.style.display = "none";
      out.className = "diff-output muted";
      out.textContent = versions.length
        ? "本章只有当前草稿一个版本，暂无历史快照可对比。"
        : "本章暂无草稿版本。";
      return;
    }
    if (controls) controls.style.display = "";
    const optHtml = versions.map(function (v) {
      return '<option value="' + escapeHtml(v.id) + '">' + escapeHtml(v.label) +
        (v.verdict ? "（" + escapeHtml(verdictLabel(v.verdict)) + "）" : "") + "</option>";
    }).join("");
    s1.innerHTML = optHtml;
    s2.innerHTML = optHtml;
    s1.value = versions[1].id;  // newest snapshot as baseline
    s2.value = versions[0].id;  // current draft
    const runBtn = document.getElementById("diff-run");
    if (runBtn) runBtn.onclick = function () { runChapterDiff(num); };
    // iter076（codex 审查 iter074 #4）：下拉变化即自动重跑——否则旧结果静默挂着
    // 与新选择不符（对齐搜索页「勾选变即重渲」的行为）。
    s1.onchange = function () { runChapterDiff(num); };
    s2.onchange = function () { runChapterDiff(num); };
    runChapterDiff(num);
  }
  async function runChapterDiff(num) {
    const out = document.getElementById("diff-output");
    const s1 = document.getElementById("diff-v1");
    const s2 = document.getElementById("diff-v2");
    if (!out || !s1 || !s2) return;
    const mine = ++diffSeq;                     // early return 前递增（同搜索页教训）
    const v1 = s1.value;
    const v2 = s2.value;
    if (v1 === v2) {
      out.className = "diff-output muted";
      out.textContent = "请选择两个不同的版本。";
      return;
    }
    out.className = "diff-output muted";
    out.textContent = "对比中…";
    let data;
    try {
      data = await fetchJson(wsUrl("/chapter/" + num + "/diff?v1=" +
        encodeURIComponent(v1) + "&v2=" + encodeURIComponent(v2)));
    } catch (err) {
      if (mine !== diffSeq) return;
      out.className = "diff-output";
      out.innerHTML = renderErrorCard(err);
      return;
    }
    if (mine !== diffSeq) return;               // 已被更新的对比覆盖，丢弃旧响应
    if (data.identical) {
      out.className = "diff-output muted";
      out.textContent = "两个版本内容一致。";
      return;
    }
    out.className = "diff-output";
    const rows = (data.diff_lines || []).map(function (ln) {
      return '<div class="diff-line diff-' + escapeHtml(ln.type || "ctx") + '">' +
        escapeHtml(ln.text || "") + "</div>";
    }).join("");
    out.innerHTML = '<div class="diff-view">' + rows + "</div>";
  }
  function renderAgentReview(a) {
    // iter042 schema evolution: current reviewer output writes `scores`;
    // older artifacts used `sub_scores`, so the UI accepts both.
    const scores = isPlainObject(a.scores) ? a.scores : {};
    const legacyScores = isPlainObject(a.sub_scores) ? a.sub_scores : {};
    const sub = Object.keys(scores).length ? scores : legacyScores;
    const scoreLabels = { plot: "剧情", prose: "文笔", fidelity: "设定一致性" };
    const bars = ["plot", "prose", "fidelity"].map((k) => {
      const v = sub[k];
      const numeric = finiteStyleNumber(v);
      const bounded = numeric == null ? null : Math.max(0, Math.min(10, numeric));
      const pct = bounded == null ? 0 : bounded * 10;
      return '<div class="subscore-bar"><span class="label">' + scoreLabels[k] + "</span>" +
        '<div class="track"><i style="width:' + pct + '%"></i></div>' +
        '<span class="val">' + (bounded == null ? "—" : escapeHtml(bounded.toFixed(1))) + "</span></div>";
    }).join("");
    const issueItems = Array.isArray(a.issues) ? a.issues : [];
    const issues = issueItems.slice(0, 6).map(function (it) {
      if (typeof it === "string" && it.trim()) return "<li>" + escapeHtml(it.trim()) + "</li>";
      if (it && typeof it === "object") {
        const text = [it.guidance, it.description, it.issue].find(function (value) {
          return typeof value === "string" && value.trim();
        });
        return "<li>" + escapeHtml(text ? text.trim() : "有一项评审建议需要处理") + "</li>";
      }
      return "<li>有一项评审建议需要处理</li>";
    }).join("");
    return (
      '<div class="review-card">' +
      '<div><div class="name">评审角色</div>' +
      '<div class="verdict">' + verdictBadge(a.verdict) +
      '<span class="muted" style="margin-left:6px">评分 ' + (finiteStyleNumber(a.score) == null ? "—" : escapeHtml(finiteStyleNumber(a.score).toFixed(1))) + "</span></div></div>" +
      '<div class="stack">' + bars +
      (issues ? '<details><summary class="muted">问题（' + issueItems.length + "）</summary><ul>" + issues + "</ul></details>" : "") +
      "</div></div>"
    );
  }
