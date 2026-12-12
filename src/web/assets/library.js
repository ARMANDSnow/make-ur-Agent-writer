  // ===== page: index ======================================================
  async function initIndex() {
    const shelf = document.getElementById("workspace-shelf");
    const stats = document.getElementById("shelf-stats");
    const search = document.getElementById("library-search");
    const live = document.getElementById("library-status");
    if (!shelf) return;
    shelf.setAttribute("aria-busy", "true");
    shelf.innerHTML = skeleton(4);
    try {
      const data = await fetchJson("/api/workspaces/overview");
      if (!data || !Array.isArray(data.workspaces)) throw new Error("作品列表格式不完整");
      const items = data.workspaces.filter(function (item) {
        return item && typeof item === "object" && typeof item.name === "string";
      });
      if (!items.length) {
        shelf.innerHTML = emptyState(
          "书架还是空的",
          shelf.dataset.empty || "从一句话开新书或导入小说续写，开始你的第一部作品。",
          '<a class="btn btn-primary" href="/wizard?type=novel">创建小说作品</a>'
        );
        if (stats) stats.innerHTML = "";
        if (live) live.textContent = "当前没有作品。";
        return;
      }
      // Public timestamps use one sortable local ISO format. Keep the server's
      // stable order for ties and place entries without a timestamp last.
      items.sort(function (a, b) {
        return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
      });
      if (stats) stats.textContent = "共 " + items.length + " 部作品，按最近更新排列";
      function renderItems(query) {
        const normalized = String(query || "").trim().toLocaleLowerCase("zh-CN");
        const visible = normalized ? items.filter(function (item) {
          return item.name.toLocaleLowerCase("zh-CN").includes(normalized);
        }) : items;
        shelf.innerHTML = visible.length ? visible.map(renderWorkspaceCard).join("") : emptyState(
          "没有找到作品", "试试其他名称，或清除筛选查看全部作品。",
          '<button type="button" class="btn btn-secondary" data-clear-library-search>清除筛选</button>'
        );
        if (live) live.textContent = "显示 " + visible.length + " 部作品。";
      }
      renderItems(search ? search.value : "");
      if (search) {
        search.addEventListener("input", function () { renderItems(search.value); });
        shelf.addEventListener("click", function (event) {
          if (!event.target.closest("[data-clear-library-search]")) return;
          search.value = "";
          renderItems("");
          search.focus();
        });
      }
    } catch (err) {
      shelf.innerHTML = publicLoadError(
        "作品列表没有读取成功",
        "已有本地作品不会因此改变。可以重新加载，或继续创建新作品。",
        '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>' +
        '<a class="btn btn-primary" href="/wizard?type=novel">创建小说作品</a>'
      );
      if (live) live.textContent = "作品列表没有读取成功。";
    } finally {
      shelf.removeAttribute("aria-busy");
    }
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
  function guidedStage(w) {
    if (w.error || w.creation_mode !== "continuation") return "";
    const names = {
      fresh: "待整理前情", running: "查看生成进度", ready: "待确认走向", choice: "待决定剧情",
      paused: "连写已暂停", review: "待复核正文", done: "本次连写完成", unknown: "待核对任务",
      changed: "创作内容已变更", recheck: "待重新检查剧情", model_changed: "待核对模型配置",
    };
    return Object.prototype.hasOwnProperty.call(names, w.guided) ? names[w.guided] : "";
  }
  function renderWorkspaceCard(w) {
    const name = '<h2>' + escapeHtml(w.name) + '</h2>';
    if (w.type !== "novel") {
      return '<article class="public-work-card"><div>' + name +
        '</div><p>作品类型待确认，确认前不会打开作品。</p>' +
        '<div class="cluster public-work-actions"><button type="button" class="btn btn-secondary" data-cta-action="reload">重新读取</button></div></article>';
    }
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
    const url = "/w/" + encodeURIComponent(w.name) + "/";
    return '<article class="public-work-card">' +
      '<div class="shelf-book-title">' + name + '<span class="badge no-dot">' + mode + '</span></div>' +
      '<dl class="public-work-meta">' +
      '<div><dt>创作阶段</dt><dd>' + stage + '</dd></div>' +
      '<div><dt>正文草稿</dt><dd>' + chapters + '</dd></div>' +
      '<div><dt>最近更新</dt><dd>' + escapeHtml(publicDateLabel(w.updated_at)) + '</dd></div></dl>' +
      '<div class="cluster public-work-actions">' +
      (guided ? '<a class="btn btn-primary" href="' + url + 'continuation">进入自动续写</a>' +
        '<a class="btn btn-ghost" href="' + url + '">作品概览</a>' :
        '<a class="btn btn-primary" href="' + url + '">打开作品</a>') + '</div></article>';
  }
  // ===== page: workspace overview =========================================
  let overviewCreationMode = "continuation";
  async function initWorkspaceOverview() {
    const summary = document.getElementById("overview-summary");
    if (!summary) {
      initDeleteWorkspace();
      return;
    }
    if (summary) summary.innerHTML = skeleton(4);
    let wasActive = false;
    async function refreshOverview() {
      try {
        const data = await fetchJson("/api/workspaces/overview");
        const item = (data.workspaces || []).find((w) => w.name === ws);
        if (!item) throw new Error("作品状态未找到");
        renderOverview(item);
        const active = item.recent_job && (item.recent_job.status === "pending" || item.recent_job.status === "running");
        if (wasActive && !active) loadOverviewRecentChapter();
        wasActive = !!active;
        if (active && !item.error) window.setTimeout(refreshOverview, 3000);
      } catch (err) {
        if (summary) summary.innerHTML = renderErrorCard(err);
        const badge = document.getElementById("overview-status-badge");
        if (badge) badge.textContent = "状态待确认";
        const next = document.getElementById("overview-next-action");
        if (next) next.innerHTML = publicLoadError("任务状态没有读取成功", "请从任务记录确认进度，刷新页面后重试读取。", '<a class="btn btn-secondary" href="' + wsHref("/jobs") + '">查看任务记录</a>');
      }
    }
    await refreshOverview();
    loadOverviewRecentChapter();
    loadOverviewDetails();
    initDeleteWorkspace();
  }
  async function loadOverviewRecentChapter() {
    const box = document.getElementById("overview-recent-chapter");
    if (!box) return;
    box.innerHTML = skeleton(1);
    try {
      const data = await fetchJson(wsUrl("/drafts"));
      const drafts = Array.isArray(data.drafts) ? data.drafts.filter(function (draft) {
        const chapter = finiteStyleNumber(draft && draft.chapter);
        return chapter != null && Number.isInteger(chapter) && chapter > 0 && draft.variant !== "partial";
      }) : [];
      drafts.sort(function (a, b) { return Number(b.chapter) - Number(a.chapter); });
      if (!drafts.length) {
        box.innerHTML = emptyState(
          overviewCreationMode === "greenfield" ? "还没有保存正文" : "还没有保存续写章节",
          "完成正文阶段后，最近保存的章节会显示在这里。",
          '<a class="btn btn-primary" href="' + wsHref("/workbench") + '">进入创作工作台</a>'
        );
        return;
      }
      const chapter = Number(drafts[0].chapter);
      box.innerHTML = '<div class="card"><div class="card-body section-title"><div><h3>第 ' + chapter + ' 章</h3><p class="muted">内容来自已保存正文。</p></div><a class="btn btn-primary" href="' + wsHref("/chapter/" + chapter) + '">打开章节</a></div></div>';
    } catch (err) {
      box.innerHTML = publicLoadError("最近章节没有读取成功", "已保存内容不受影响，可从章节列表继续查找。", '<a class="btn btn-secondary" href="' + wsHref("/chapters") + '">打开章节列表</a>');
    }
  }
  function renderOverview(item) {
    const readiness = item.readiness && typeof item.readiness === "object" ? item.readiness : {};
    const greenfield = item.creation_mode === "greenfield";
    overviewCreationMode = greenfield ? "greenfield" : "continuation";
    const intro = document.getElementById("overview-mode-intro");
    if (intro) intro.textContent = greenfield
      ? "按原创开书阶段继续准备设定、大纲、细纲与正文。"
      : "从已导入原文选择起点，按续写阶段继续创作。";
    const stage = item.workbench_stage || (item.workbench && item.workbench.stage) || "prepare";
    const finalStage = stage === "write" || stage === "done";
    const statusEl = document.getElementById("overview-status-badge");
    const recent = item.recent_job;
    const active = !item.error && recent && (recent.status === "pending" || recent.status === "running");
    const incomplete = recent && ["failed", "blocked", "aborted", "budget_exceeded"].includes(recent.status);
    const uncertain = !!item.error || (recent && !["pending", "running", "succeeded", "failed", "blocked", "aborted", "budget_exceeded"].includes(recent.status));
    if (statusEl) {
      if (uncertain) statusEl.textContent = "状态待确认";
      else if (active || incomplete) statusEl.innerHTML = statusBadge(recent.status);
      else if (finalStage) statusEl.innerHTML = statusBadge(readiness.status || "blocked");
      else statusEl.textContent = "准备阶段";
    }
    const summary = document.getElementById("overview-summary");
    if (summary) {
      summary.innerHTML =
        '<div class="tile"><span class="k">' + (greenfield ? '创作素材' : '原文章节') + '</span><span class="v">' + safePublicCount(item.chapter_count) + '<span class="sub"> ' + (greenfield ? '项' : '章') + '</span></span></div>' +
        '<div class="tile"><span class="k">最近保存</span><span class="v">' + safePublicCount(item.draft_count) + '<span class="sub"> 章正文</span></span></div>' +
        '<div class="tile"><span class="k">评审通过</span><span class="v">' +
        safePublicCount(item.review_accepted) + '<span class="sub"> / ' + safePublicCount(item.review_total) + '</span></span></div>' +
        '<div class="tile"><span class="k">下一章准备</span><span class="v metric-small">' +
        (finalStage ? (readiness.status === "ready" ? "可以开始" : readiness.status === "warn" ? "需要留意" : readiness.status === "blocked" ? "需要补充" : "状态待确认") : "继续准备") + "</span></div>";
    }
    const nextAction = document.getElementById("overview-next-action");
    if (nextAction) {
      const status = readiness.status || "blocked";
      const blockers = readiness.blockers || [];
      const start = item.start_point && item.start_point.has_start_point
        ? "已设置"
        : "未设置";
      let hint = "";
      let cta = '<a class="btn btn-primary" href="/w/' + encodeURIComponent(ws) + '/workbench">进入创作工作台</a>';
      if (uncertain) {
        hint = "任务状态待确认，请先查看任务记录。";
        cta = '<a class="btn btn-primary" href="' + wsHref("/jobs") + '">查看任务记录</a>';
      } else if (incomplete) {
        hint = "上次任务未完成，请查看任务记录后继续。";
        cta = '<a class="btn btn-primary" href="' + wsHref("/jobs") + '">查看任务记录</a>';
      } else if (active) {
        hint = (recent.status === "pending" ? "等待开始：" : "正在处理：") + stepLabel(recent.step);
        cta = '<a class="btn btn-primary" href="' + wsHref("/jobs") + '">查看任务进度</a>';
      } else if (!finalStage) {
        const stageHints = {
          start: "先选择续写起点",
          prepare: greenfield ? "下一步：准备原创设定" : "下一步：整理续写设定",
          outline: "下一步：生成故事大纲",
          plan: "下一步：生成分章细纲",
        };
        hint = stageHints[stage] || "继续完成创作准备";
        if (stage === "start") cta = '<a class="btn btn-primary" href="/w/' + encodeURIComponent(ws) + '/continue">选择续写起点</a>';
      } else if (status === "ready") {
        hint = greenfield ? "一切就绪，可以开始写正文。" : "一切就绪，可以续写下一章。";
      } else if (status === "warn") {
        hint = "可以续写，但有可关注的提示。";
      } else {
        hint = blockers.length ? readinessReasonText(blockers[0]) : "存在阻断项，需先处理。";
        cta = '<a class="btn btn-primary" href="/w/' + encodeURIComponent(ws) + '/workbench">进入创作工作台</a>';
      }
      if (!greenfield && !uncertain && item.guided !== "manual" && (guidedStage(item) || stage === "start" || stage === "prepare")) {
        hint = guidedStage(item) || "从原作选定起点，确认故事走向后自动连写。";
        cta = '<a class="btn btn-primary" href="' + wsHref("/continuation") + '">进入自动续写</a>';
      }
      nextAction.innerHTML =
        '<h2>' + escapeHtml(hint) + '</h2>' +
        '<p class="hint">' + (greenfield ? '创作模式：原创开书' : '续写起点：' + escapeHtml(start)) + '，章节计划：' + safePublicCount((item.plan || {}).chapters) + ' 章</p>' +
        '<div class="cta-row">' + cta + '</div>';
    }
    const blockersBox = document.getElementById("overview-blockers");
    if (blockersBox) {
      const allBlockers = readiness.blockers || [];
      const blockers = finalStage ? allBlockers : allBlockers.filter(function (item) {
        const raw = String(item || "");
        return !(
          raw === "start_point_missing" || raw === "kb_missing" ||
          raw.startsWith("extraction:start_window_unextracted") ||
          raw.startsWith("outline_missing") || raw.startsWith("chapter_plan:") ||
          raw.includes("plan_item_missing")
        );
      });
      const warnings = readiness.warnings || [];
      const parts = [];
      if (blockers.length) {
        parts.push(
          '<div class="alert error"><strong>阻断：</strong>' +
          groupedReadinessHtml(blockers, readinessReasonText, "") + "</div>"
        );
      }
      if (warnings.length) {
        parts.push(
          '<div class="alert warn"><strong>警示：</strong>' +
          groupedReadinessHtml(warnings, readinessWarningText, "") + "</div>"
        );
      }
      blockersBox.innerHTML = parts.join("") ||
        '<div class="alert info">' + (finalStage ? '当前没有待处理问题，可以继续创作下一章。' : '当前阶段没有安全阻断，请按上方下一步继续准备。') + '</div>';
    }
  }
  async function loadOverviewDetails() {
    const statusBox = document.getElementById("overview-detail-status");
    const costBox = document.getElementById("overview-detail-cost");
    if (statusBox) {
      statusBox.innerHTML = skeleton(4);
      fetchJson(wsUrl("/status"))
        .then((d) => { statusBox.innerHTML = renderNovelStatusDetails(d); })
        .catch((e) => { statusBox.innerHTML = renderErrorCard(e); });
    }
    if (costBox) {
      costBox.innerHTML = skeleton(3);
      fetchJson(wsUrl("/cost"))
        .then((d) => { costBox.innerHTML = renderNovelUsageDetails(d); })
        .catch((e) => { costBox.innerHTML = renderErrorCard(e); });
    }
  }
  function renderNovelStatusDetails(data) {
    const rows = [
      ["原文整理", data && data.normalize && data.normalize.done ? "已完成" : "未开始"],
      ["章节切分", data && data.split && data.split.done ? "已完成" : "未开始"],
      ["设定整理", data && data.compress && data.compress.done ? "已完成" : "未开始"],
      ["故事大纲", data && data.debate && data.debate.done ? "已完成" : "未开始"],
      ["续写草稿", Number(data && data.write && data.write.drafts || 0) + " 章"],
      ["评审记录", Number(data && data.review && data.review.review_reports || 0) + " 份"],
    ];
    return '<div class="kv-list compact">' + rows.map(function (row) {
      return '<div class="k">' + row[0] + '</div><div class="v">' + escapeHtml(row[1]) + '</div>';
    }).join("") + '</div>';
  }
  function renderNovelUsageDetails(data) {
    const rows = [
      ["原文章节", Number(data && data.chapters || 0) + " 章"],
      ["原文字数", Number(data && data.source_chars || 0) + " 字"],
      ["已记录生成调用", Number(data && data.llm_logged_calls || 0) + " 次"],
      ["设定抽取任务", Number(data && data.extract_calls || 0) + " 次"],
    ];
    return '<div class="kv-list compact">' + rows.map(function (row) {
      return '<div class="k">' + row[0] + '</div><div class="v">' + escapeHtml(row[1]) + '</div>';
    }).join("") + '</div>';
  }


  function initDeleteWorkspace() {
    const btn = document.getElementById("delete-workspace-btn");
    if (!btn) return;
    btn.addEventListener("click", function () {
      showDeleteModal(ws);
    });
  }
