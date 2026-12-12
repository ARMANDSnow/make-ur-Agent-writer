  // ===== page: index ======================================================
  async function initIndex() {
    const shelf = document.getElementById("workspace-shelf");
    const stats = document.getElementById("shelf-stats");
    const search = document.getElementById("library-search");
    const live = document.getElementById("library-status");
    const controls = document.getElementById("library-controls");
    const noResults = document.getElementById("library-no-results");
    const create = document.getElementById("library-create");
    if (!shelf || !stats || !search || !live || !controls || !noResults || !create) return;
    shelf.setAttribute("aria-busy", "true");
    shelf.innerHTML = skeleton(4);
    try {
      const data = await fetchJson("/api/workspaces/overview");
      if (!data || !Array.isArray(data.workspaces)) throw new Error("作品列表格式不完整");
      const items = data.workspaces.filter(function (item) {
        return item && typeof item.name === "string" && item.name &&
          (item.type === "novel" || item.type === "unknown");
      });
      if (!items.length) {
        controls.hidden = true;
        create.hidden = true;
        shelf.innerHTML = renderEmptyShelf();
        live.textContent = "当前没有作品。";
        return;
      }
      // Sort once so filtering never changes the order of books with equal timestamps.
      items.sort(function (a, b) {
        return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
      });
      stats.textContent = items.length + " 部作品";
      shelf.innerHTML = items.map(renderWorkspaceCard).join("");
      controls.hidden = false;
      controls.disabled = false;
      const modeButtons = controls.querySelectorAll("[data-library-mode]");
      const viewButtons = controls.querySelectorAll("[data-library-view]");
      const cards = Array.from(shelf.children);
      let mode = "all";
      function filterBooks() {
        const query = search.value.trim().toLocaleLowerCase("zh-CN");
        let visible = 0;
        items.forEach(function (item, index) {
          const matches = (mode === "all" || (item.type === "novel" && item.creation_mode === mode)) &&
            item.name.toLocaleLowerCase("zh-CN").includes(query);
          cards[index].hidden = !matches;
          if (matches) visible++;
        });
        modeButtons.forEach(function (button) {
          button.setAttribute("aria-pressed", String(button.dataset.libraryMode === mode));
        });
        noResults.hidden = visible !== 0;
        live.textContent = "显示 " + visible + " 部作品，按最近更新排列。";
      }
      function setView(view) {
        shelf.dataset.view = view === "list" ? "list" : "covers";
        viewButtons.forEach(function (button) {
          button.setAttribute("aria-pressed", String(button.dataset.libraryView === shelf.dataset.view));
        });
      }
      // Remember only a display preference. The query, titles and work list stay in memory.
      let savedView;
      try { savedView = localStorage.getItem("novel-library-view"); } catch {}
      setView(savedView);
      filterBooks();
      search.addEventListener("input", filterBooks);
      modeButtons.forEach(function (button) {
        button.addEventListener("click", function () {
          mode = button.dataset.libraryMode;
          filterBooks();
        });
      });
      viewButtons.forEach(function (button) {
        button.addEventListener("click", function () {
          setView(button.dataset.libraryView);
          try { localStorage.setItem("novel-library-view", shelf.dataset.view); } catch {}
        });
      });
      noResults.querySelector("[data-clear-library-search]").addEventListener("click", function () {
        search.value = "";
        mode = "all";
        filterBooks();
        search.focus();
      });
    } catch (err) {
      controls.hidden = true;
      create.hidden = false;
      stats.textContent = "";
      shelf.innerHTML = publicLoadError(
        "作品列表没有读取成功",
        "已有本地作品不会因此改变。可以重新加载，或继续创建新作品。",
        '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>'
      );
      live.textContent = "作品列表没有读取成功。";
    } finally {
      shelf.removeAttribute("aria-busy");
    }
  }
  function renderEmptyShelf() {
    return '<div class="library-empty">' +
      '<svg aria-hidden="true" width="188" height="112" viewBox="0 0 188 112" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">' +
      '<circle cx="125" cy="42" r="25" fill="var(--accent)" stroke="none"/>' +
      '<path d="M7 93h174M19 97h96M125 97h38M34 102h41M34 93V26h12v67m-12-58h12m-12 3h12M34 80h12M46 93V16h15v77M46 23h15m-10 7v35m5-28v30M46 84h15"/>' +
      '<path fill="var(--ink)" d="M61 93V34h11v59z"/><path stroke="var(--paper)" d="M63 42h7m-7 41h7"/>' +
      '<path fill="var(--paper)" d="m72 33 13-3 15 60-13 3zM73 38l13-3m-2 48 13-3M100 93v-9h54v9z"/>' +
      '<path fill="var(--paper)" d="M107 84V73h53v11zm39-8h13m-46 0h19m11 4h15m-48 0h10m-18 8h19m18 0h13"/>' +
      '</svg><h2>书架还是空的</h2>' +
      '<p>从一句话开始原创，或接着已有的小说写下去。</p>' +
      '<div class="cluster"><a class="btn btn-primary" href="/wizard?type=novel">导入小说</a>' +
      '<a class="btn btn-secondary" href="/wizard?type=premise">创建原创故事</a></div></div>';
  }
  function publicLoadError(title, explanation, actions) {
    return '<div class="error-card" role="alert"><div class="error-card-head">' +
      '<span class="error-card-icon" aria-hidden="true">!</span><div class="error-card-copy">' +
      '<p class="error-card-title">' + escapeHtml(title) + '</p>' +
      '<p class="error-card-cause">' + escapeHtml(explanation) + '</p></div></div>' +
      '<div class="cluster error-card-actions">' + (actions || "") + '</div></div>';
  }
  function safePublicCount(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
  }
  function safeOptionalCount(value) {
    const number = finiteStyleNumber(value);
    return number != null && number >= 0 ? Math.floor(number) : null;
  }
  function publicDateLabel(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value)) return "尚无更新记录";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "尚无更新记录";
    return new Intl.DateTimeFormat("zh-CN", {
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
    }).format(date);
  }

  // The artwork is fixed, local and independent of the manuscript. Keep user
  // text out of SVG, URLs and style declarations. The adjacent heading names
  // the book for assistive technology even where the jacket title is clipped.
  // Build each line pattern once, sharing a single path across all jackets.
  const contours = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join("");
  const COVER_PRINTS = [
    `<circle cx="128" cy="139" r="54" fill="var(--flash)"/>
     <path fill="var(--tone)" d="M0 111a116 116 0 0 1 116 116v13H0z"/>
     <path stroke="currentColor" stroke-width=".85" d="${contours(21, i =>
       `M${i * 5} 243a86 86 0 0 1 86-86`)}"/>`,
    `<path fill="var(--tone)" d="M0 164 180 87v153H0z"/>
     <path fill="var(--flash)" d="m0 164 75-32v108H0zM75 132l105 52v56H75z"/>
     <path stroke="currentColor" d="${contours(20, i =>
       `M${i * 6 - 40} 240l105-108`)}"/>`,
    `<circle cx="43" cy="124" r="36" fill="var(--flash)"/>
     <path fill="var(--tone)" d="M0 176C65 192 77 71 180 112v128H0z"/>
     <path stroke="currentColor" stroke-width=".9" d="${contours(22, i =>
       `M-5 ${140 + i * 5}c66 36 91-89 195-45`)}"/>`,
    `<path fill="var(--tone)" d="M0 90h90v75H0zM90 165h90v75H90z"/>
     <path fill="var(--flash)" d="M0 165a75 75 0 0 1 75 75H0zM90 165a75 75 0 0 1 75-75h15v75z"/>
     <circle cx="90" cy="165" r="38" fill="currentColor"/>
     <path fill="var(--flash)" d="M90 127a38 38 0 0 1 0 76z"/>`,
    `<path fill="var(--tone)" d="M42 240v-80a70 70 0 0 1 140 0v80z"/>
     <circle cx="114" cy="172" r="47" fill="var(--flash)"/>
     <path stroke="currentColor" d="${contours(18, i =>
       `M${i * 4 - 17} 240v-65a${83 - i * 4} ${83 - i * 4} 0 0 1 ${166 - i * 8} 0v65`)}"/>`,
    `<path fill="var(--flash)" d="M0 186 111 85v54L0 240z"/>
     <path fill="var(--tone)" d="M111 85l69 50v105H0l111-101z"/>
     <path fill="currentColor" d="m111 139 69 50v51h-69z"/>
     <path stroke="var(--flash)" d="${contours(14, i =>
       `M111 ${141 + i * 7}l69 50`)}"/>`,
  ];
  function renderBookCover(name) {
    const letters = Array.from(String(name));
    let hash = 2166136261;
    for (const letter of letters) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619);
    const paletteCount = 6;
    const seed = hash >>> 0;
    const print = seed % paletteCount;
    const artwork = COVER_PRINTS[Math.floor(seed / paletteCount) % COVER_PRINTS.length];
    const size = letters.length <= 5 ? "short" : letters.length <= 14 ? "medium" : "long";
    return '<span class="book-cover print-' + print + '" aria-hidden="true">' +
      '<svg viewBox="0 0 180 240" fill="none" focusable="false">' + artwork + '</svg>' +
      '<span class="book-lettering ' + size + '">' + escapeHtml(name) + '</span></span>';
  }
  function guidedStage(w) {
    if (w.error || w.creation_mode !== "continuation") return "";
    const names = {
      fresh: "待整理前情", running: "查看生成进度", ready: "待确认走向", choice: "待决定剧情",
      paused: "连写已暂停", review: "待复核正文", done: "本次连写完成", unknown: "待核对任务",
      changed: "创作内容已变更", recheck: "待重新检查剧情", model_changed: "待核对模型配置",
    };
    return Object.prototype.hasOwnProperty.call(names, w.guided) ? names[w.guided] : "";
  }
  function shelfSummary(w) {
    const mode = w.creation_mode === "greenfield" ? "原创" :
      w.creation_mode === "continuation" ? "导入续写" : "创作方式待确认";
    const stages = {
      start: "选择续写起点", prepare: "准备设定", outline: "生成大纲",
      plan: "生成细纲", write: "撰写正文", done: "已完成",
    };
    const guided = guidedStage(w);
    const stage = guided || (!w.error && Object.prototype.hasOwnProperty.call(stages, w.workbench_stage)
      ? stages[w.workbench_stage] : "待确认");
    const chapters = !w.error && Number.isSafeInteger(w.draft_count) && w.draft_count >= 0
      ? w.draft_count + " 章" : "待确认";
    return { mode, stage, chapters, guided };
  }
  function renderWorkspaceCard(w) {
    const name = escapeHtml(w.name);
    if (w.type !== "novel") {
      return '<article class="public-work-card library-unknown"><h2>' + name + '</h2>' +
        '<p>作品类型待确认，确认前不会打开作品。</p>' +
        '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新读取</button></article>';
    }
    const { mode, stage, chapters, guided } = shelfSummary(w);
    const url = "/w/" + encodeURIComponent(w.name) + "/";
    const stageLink = guided
      ? '<a class="library-guided" href="' + url + 'continuation" title="进入自动续写" aria-label="' + stage + '，进入自动续写《' +
        name + '》">' + stage + ' <span aria-hidden="true">↗</span></a>'
      : stage;
    return '<article class="public-work-card">' +
      '<a class="library-entry" href="' + url + '" title="打开《' + name + '》的作品概览">' +
      '<span class="library-jacket">' + renderBookCover(w.name) + '</span>' +
      '<h2>' + name + '</h2><span class="library-mode">' + mode + '</span></a>' +
      '<dl class="library-meta"><div><dt>创作阶段</dt><dd>' + stageLink + '</dd></div>' +
      '<div><dt>正文草稿</dt><dd>' + chapters + '</dd></div>' +
      '<div class="library-date"><dt>最近更新</dt><dd>' + escapeHtml(publicDateLabel(w.updated_at)) + '</dd></div>' +
      '</dl></article>';
  }
  // ===== page: workspace overview =========================================
  async function initWorkspaceOverview() {
    const summary = document.getElementById("overview-summary");
    const remove = document.getElementById("delete-workspace-btn");
    const desk = document.querySelector(".overview-desk");
    if (!summary || !remove || !desk) return;
    document.getElementById("overview-cover").innerHTML = renderBookCover(ws);
    summary.innerHTML = skeleton(2);
    remove.addEventListener("click", function () {
      if (!remove.disabled) showDeleteModal(ws);
    });

    // A slow read begun while writing must not replace the post-job chapters.
    let edition = 0;
    let wasActive = null;
    async function loadPanel(id, path, render, greenfield) {
      const version = edition;
      const panel = document.getElementById(id);
      panel.innerHTML = skeleton(2);
      try {
        const data = await fetchJson(wsUrl(path));
        if (version === edition) panel.innerHTML = render(data, greenfield);
      } catch (err) {
        if (version === edition) panel.innerHTML = renderErrorCard(err);
      }
    }
    async function refreshOverview() {
      try {
        const data = await fetchJson("/api/workspaces/overview");
        const item = data.workspaces.find((w) => w && w.name === ws);
        if (!item || item.type !== "novel" || item.exists === false || item.error ||
            !["greenfield", "continuation"].includes(item.creation_mode)) throw Error("作品状态待确认");
        const active = renderOverview(item);
        if (wasActive === null || (wasActive && !active)) {
          edition++;
          const greenfield = item.creation_mode === "greenfield";
          loadPanel("overview-recent-chapter", "/drafts", renderOverviewChapters, greenfield);
          loadPanel("overview-detail-status", "/status", renderNovelStatusDetails, greenfield);
          loadPanel("overview-detail-cost", "/cost", renderNovelUsageDetails, greenfield);
        }
        wasActive = active;
        if (active) window.setTimeout(refreshOverview, 3000);
      } catch (err) {
        edition++;
        remove.disabled = true;
        desk.hidden = true;
        summary.hidden = true;
        document.getElementById("overview-blockers").hidden = true;
        document.getElementById("overview-mode-intro").textContent = "状态待确认";
        document.getElementById("overview-status-badge").textContent = "";
        document.getElementById("overview-next-action").innerHTML = publicLoadError(
          "没有读到完整的作品状态", "请重新加载，或从任务记录确认进度。已有内容未修改。",
          '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>' +
          '<a class="btn btn-ghost" href="' + wsHref("/jobs") + '">查看任务记录</a>'
        );
      }
    }
    await refreshOverview();
  }

  function renderOverviewChapters(data, greenfield) {
    // The list supplies chapter numbers, not edit times or fresh review evidence.
    if (!data || !Array.isArray(data.drafts)) throw Error("章节列表待确认");
    const drafts = data.drafts.filter((draft) => draft && Number.isSafeInteger(draft.chapter) &&
      draft.chapter > 0 && draft.chapter <= 9999 && draft.variant === "final");
    drafts.sort((a, b) => b.chapter - a.chapter);
    if (!drafts.length) {
      return '<p class="overview-no-chapters">' +
        (greenfield ? "还没有保存正文。" : "还没有保存续写章节。") +
        '写完第一章后，可以从这里打开稿件。</p>';
    }
    return drafts.slice(0, 3).map(function (draft) {
      const count = safeOptionalCount(draft.chars);
      return '<a class="overview-chapter" href="' + wsHref("/chapter/" + draft.chapter) + '">' +
        '<strong>第 ' + draft.chapter + ' 章</strong><span class="overview-leader" aria-hidden="true"></span>' +
        '<span>' + (count == null ? "打开章节" : count.toLocaleString("zh-CN") + " 字") + '</span>' +
        '<span aria-hidden="true">→</span></a>';
    }).join("");
  }

  function overviewNumbers(item) {
    function figure(label, number, unit) {
      const count = safeOptionalCount(number);
      return '<div><dt>' + label + '</dt><dd>' +
        (count == null ? "—" : count.toLocaleString("zh-CN") + ' <small>' + unit + '</small>') +
        '</dd></div>';
    }
    const total = safeOptionalCount(item.review_total);
    return (item.creation_mode === "continuation" ? '<dl class="overview-imported">' : '<dl>') +
      (item.creation_mode === "continuation" ? figure("原文章节", item.chapter_count, "章") : "") +
      figure("章节计划", item.plan && !item.plan.error ? item.plan.chapters : null, "章") +
      figure("正文草稿", item.draft_count, "章") +
      figure("历史评审通过", item.review_accepted, "/ " + (total == null ? "—" : total.toLocaleString("zh-CN"))) +
      '</dl>';
  }

  function renderOverview(item) {
    const readiness = item.readiness || {};
    const greenfield = item.creation_mode === "greenfield";
    const recent = item.recent_job;
    const stage = item.workbench_stage;
    const finalStage = stage === "write" || stage === "done";
    const active = Boolean(recent && ["pending", "running"].includes(recent.status));
    const incomplete = recent && ["failed", "blocked", "aborted", "budget_exceeded"].includes(recent.status);
    const knownJob = recent === null || active || incomplete || (recent && recent.status === "succeeded");
    const uncertain = !knownJob || isSubmissionUnknown(recent) ||
      !["start", "prepare", "outline", "plan", "write", "done"].includes(stage);
    const { mode, guided } = shelfSummary(item);
    const intro = document.getElementById("overview-mode-intro");
    const updated = publicDateLabel(item.updated_at);
    intro.textContent = mode + " · " + (updated === "尚无更新记录" ? updated : "更新于 " + updated);
    const statusEl = document.getElementById("overview-status-badge");
    if (uncertain) statusEl.textContent = "状态待确认";
    else if (active || incomplete) statusEl.innerHTML = statusBadge(recent.status);
    else if (finalStage && !guided) statusEl.innerHTML = statusBadge(readiness.status || "unknown");
    else statusEl.textContent = "";

    document.getElementById("delete-workspace-btn").disabled =
      Boolean(uncertain || active || item.guided === "unknown" || item.guided === "running");
    document.getElementById("overview-summary").innerHTML = overviewNumbers(item);
    const allBlockers = Array.isArray(readiness.blockers) ? readiness.blockers : [];
    const warnings = Array.isArray(readiness.warnings) ? readiness.warnings : [];
    const next = document.getElementById("overview-next-action");
    let hint, path = "/workbench", label = "进入创作工作台";
    if (uncertain) {
      hint = "任务状态待确认，请先查看任务记录。";
      path = "/jobs";
      label = "查看任务记录";
    } else if (!greenfield && (guided || (!item.guided && ["start", "prepare"].includes(stage)))) {
      hint = guided || "选择从哪一章接着写，再确认故事走向。";
      path = "/continuation";
      label = "进入自动续写";
    } else if (active) {
      hint = (recent.status === "pending" ? "等待开始" : "正在进行") + " · " + stepLabel(recent.step);
      path = "/jobs";
      label = "查看任务进度";
    } else if (incomplete) {
      hint = "上次任务未完成，请查看任务记录后继续。";
      path = "/jobs";
      label = "查看任务记录";
    } else if (stage === "start") {
      hint = "选择从哪一章接着写。";
      path = "/continue";
      label = "选择续写起点";
    } else if (!finalStage) {
      const stageHints = {
        prepare: greenfield ? "从故事立意开始，准备原创设定。" : "整理原作中的人物、设定和文风。",
        outline: "设定已准备好，下一步是确定故事大纲。",
        plan: "根据故事大纲，安排每一章的情节。",
      };
      hint = stageHints[stage];
    } else if (readiness.status === "ready") {
      hint = greenfield ? "可以开始写正文了。" : "可以续写下一章了。";
    } else if (readiness.status === "warn") {
      hint = "写作前，请留意下方的提示。";
    } else {
      hint = allBlockers.length ? readinessReasonText(allBlockers[0]) : "请先在工作台核对写作条件。";
    }
    const action = '<p>' + escapeHtml(hint) + '</p>' +
      '<a class="btn btn-primary" href="' + wsHref(path) + '">' + label + '<span aria-hidden="true">→</span></a>';
    // Polling must not remove a focused action if the destination hasn't changed.
    if (next.innerHTML !== action) next.innerHTML = action;

    // Before the writing stage the workbench itself is the route to these missing inputs.
    const blockers = finalStage ? allBlockers : allBlockers.filter(function (item) {
      const raw = String(item || "");
      return !(
        raw === "start_point_missing" || raw === "kb_missing" ||
        raw.startsWith("extraction:start_window_unextracted") ||
        raw.startsWith("outline_missing") || raw.startsWith("chapter_plan:") ||
        raw.includes("plan_item_missing")
      );
    });
    const box = document.getElementById("overview-blockers");
    box.hidden = !blockers.length && !warnings.length;
    box.innerHTML = (blockers.length ? '<div class="alert error"><strong>需要处理</strong>　' +
      groupedReadinessHtml(blockers, readinessReasonText, "") + '</div>' : "") +
      (warnings.length ? '<div class="alert warn"><strong>请留意</strong>　' +
      groupedReadinessHtml(warnings, readinessWarningText, "") + '</div>' : "");
    return active;
  }

  function overviewRows(rows) {
    return '<div class="kv-list compact">' + rows.map(function (row) {
      return '<div class="k">' + row[0] + '</div><div class="v">' + escapeHtml(row[1]) + '</div>';
    }).join("") + '</div>';
  }
  function overviewAmount(value, unit) {
    const count = safeOptionalCount(value);
    return count == null ? "待确认" : count.toLocaleString("zh-CN") + " " + unit;
  }
  function renderNovelStatusDetails(data, greenfield) {
    function done(step) {
      if (!step || typeof step.done !== "boolean") return "待确认";
      return step.done ? "已保存" : "尚未保存";
    }
    const rows = [
      ["原文整理", done(data.normalize)],
      ["章节切分", done(data.split)],
      ["设定整理", done(data.compress)],
      ["故事大纲", done(data.debate)],
      ["稿件（含临时稿）", overviewAmount(data.write && data.write.drafts, "份")],
      ["评审记录", overviewAmount(data.review && data.review.review_reports, "份")],
    ];
    return overviewRows(greenfield ? rows.slice(2) : rows);
  }
  function renderNovelUsageDetails(data, greenfield) {
    const rows = [
      ["原文章节", overviewAmount(data.chapters, "章")],
      ["原文字数", overviewAmount(data.source_chars, "字")],
      ["已记录生成调用", overviewAmount(data.llm_logged_calls, "次")],
      ["设定抽取任务", overviewAmount(data.extract_calls, "次")],
    ];
    return overviewRows(greenfield ? rows.slice(2) : rows);
  }
