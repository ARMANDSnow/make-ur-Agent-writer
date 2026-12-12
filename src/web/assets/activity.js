  // ===== page: reviews ====================================================
  function hasChapter(row) {
    return row && Number.isSafeInteger(row.chapter) && row.chapter > 0;
  }
  async function initReviews() {
    const box = document.getElementById("reviews-panel");
    if (!box) return;
    box.innerHTML = skeleton(6);
    try {
      const data = await fetchJson(wsUrl("/reviews"));
      const chapters = Array.isArray(data.chapters) ? data.chapters.filter(hasChapter) : [];
      if (!chapters.length) {
        box.innerHTML = emptyState("尚无评审记录", "生成草稿后，这里会列出每章的检查结果。", "");
        return;
      }
      const reviewed = chapters.map(reviewChapter);
      const attention = reviewed.filter((row) => row.attention).length;
      box.innerHTML =
        '<div class="review-summary"><p>共 <strong>' + chapters.length + '</strong> 章记录</p>' +
        '<label class="field-check"><input type="checkbox" id="reviews-needed">仅看待核对章节（' + attention + '）</label></div>' +
        '<div class="review-issue-list">' + reviewed.map((row) => row.html).join("") + '</div>' +
        '<p class="muted" id="no-pending-reviews" role="status" hidden>已保存的记录中暂无待核对章节。</p>';
      const toggle = box.querySelector("#reviews-needed");
      const cards = box.querySelectorAll(".review-chapter");
      toggle.addEventListener("change", function () {
        cards.forEach(function (card, i) { card.hidden = toggle.checked && !reviewed[i].attention; });
        box.querySelector("#no-pending-reviews").hidden = !toggle.checked || attention > 0;
      });
    } catch (err) {
      box.innerHTML = publicLoadError("内容检查没有读取成功", "已保存章节不受影响。请重新加载后再查看。", '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>');
    }
  }

  // Only project known categories and fixed labels. A review may contain
  // arbitrary manuscript text and service diagnostics in its other fields.
  function reviewIssue(issue, fallback) {
    const raw = issue && typeof issue === "object" && !Array.isArray(issue) ? issue : {};
    const key = [raw.category, raw.type, raw.rule_id].filter((value) => typeof value === "string").join(" ").toLowerCase();
    let category = fallback;
    if (/person|character|relationship|人物|角色|关系/.test(key)) category = "person";
    else if (/time|chron|时间|时序/.test(key)) category = "time";
    else if (/place|location|地点|场景/.test(key)) category = "place";
    else if (/setting|canon|world|fidelity|设定|世界/.test(key)) category = "setting";
    const labels = {
      person: ["人物关系", "核对人物身份、关系与行为。"],
      time: ["时间顺序", "核对事件先后与时间衔接。"],
      place: ["地点信息", "核对场景与人物所在地点。"],
      setting: ["故事设定", "核对世界观与已保存的设定。"],
      prose: ["文字表达", "查看文字检查中的提示。"],
      context: ["前后文", "核对本章与前后章节的承接。"],
    };
    const sev = typeof raw.severity === "string" ? raw.severity.toLowerCase() : "";
    const severity = /^(critical|blocker|major|high|严重|高)$/.test(sev) ? "严重" :
      /^(minor|medium|warning|warn|一般|中)$/.test(sev) ? "一般" :
      /^(info|low|提示|低)$/.test(sev) ? "提示" : "程度待确认";
    const status = typeof raw.status === "string" ? raw.status.toLowerCase() : "";
    const state = !status || /^(open|pending|unresolved|需要查看)$/.test(status) ? "需要查看" :
      /^(resolved|closed|已检查)$/.test(status) ? "已检查" : "状态待确认";
    const copy = labels[category] || labels.context;
    return { category, title: copy[0], note: copy[1], severity, state };
  }
  function reviewChapter(row) {
    const groups = new Map();
    const name = "第 " + row.chapter + " 章";
    const path = wsHref("/chapter/" + row.chapter);
    const manual = row.needs_human_review === true;
    let total = 0;
    function collect(list, source) {
      if (!Array.isArray(list)) return;
      for (const raw of list) {
        const issue = reviewIssue(raw, source === "lint" ? "prose" : "context");
        const key = [source, issue.category, issue.severity, issue.state].join("/");
        if (!groups.has(key)) groups.set(key, { ...issue, source, count: 0 });
        ++groups.get(key).count;
        ++total;
      }
    }
    const reviews = Array.isArray(row.agent_reviews) ? row.agent_reviews : [];
    reviews.forEach((review) => collect(review && review.issues, "review"));
    collect(row.lint_issues, "lint");
    collect(row.rewrite_suggestions, "advisor");
    const items = Array.from(groups.values());
    const attention = manual || items.some((issue) => issue.state !== "已检查");
    const summary = manual ? "需要人工复核" : total ? (attention ? "有待核对项目" : "已检查") : "暂无问题记录";
    const html = items.map(function (item) {
      const sourceLabel = { review: "内容检查", lint: "文字检查", advisor: "修改建议" }[item.source];
      return '<li class="review-issue-card"><strong>' + item.title + (item.count > 1 ? " × " + item.count : "") + '</strong>' +
        '<span class="muted">' + item.note + '</span>' +
        '<span class="badge ' + (item.severity === "严重" ? "danger" : "no-dot") + '">严重程度：' + item.severity + '</span>' +
        '<span>' + item.state + '</span><a href="' + path + '#' + item.source + '" aria-label="' + sourceLabel +
        '，' + name + item.title + '">' + sourceLabel + ' ↗</a></li>';
    }).join("");
    return {
      attention: attention,
      html: '<article class="review-chapter"><header><h2>' + name + '</h2>' +
        '<span class="badge ' + (attention ? "warn" : "no-dot") + '">' + summary + '</span>' +
        '<a class="btn btn-secondary" href="' + path + '#review" aria-label="查看位置，' + name + '对应位置">查看位置</a></header>' +
        (total ? '<details' + (attention && items.length <= 3 ? ' open' : '') + '><summary>' + total +
          ' 条检查提示</summary><ul>' + html + '</ul></details>' : "") + '</article>',
    };
  }

  // ===== page: insights ==================================================
  async function initInsights() {
    const costBox = document.getElementById("insights-cost");
    const cacheBox = document.getElementById("insights-cache");
    const subBox = document.getElementById("insights-subscores");
    if (!costBox || !cacheBox || !subBox) return;
    costBox.innerHTML = skeleton(4);
    cacheBox.innerHTML = skeleton(3);
    subBox.innerHTML = skeleton(5);
    try {
      const data = await fetchJson(wsUrl("/insights"));
      renderCostByChapter(costBox, Array.isArray(data.cost_by_chapter) ? data.cost_by_chapter : []);
      renderCacheByModel(cacheBox, Array.isArray(data.cache_by_model) ? data.cache_by_model : []);
      renderSubscores(subBox, Array.isArray(data.subscores) ? data.subscores : []);
    } catch (err) {
      costBox.innerHTML = publicLoadError("创作数据没有读取成功", "已保存记录不受影响。请重新加载后再查看。", '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>');
      cacheBox.innerHTML = "";
      subBox.innerHTML = "";
    }
  }

  function recordCount(value) {
    return Number.isSafeInteger(value) && value >= 0 ? value + " 条" : "记录数待确认";
  }
  function ledgerLine(label, calls, value, pct) {
    const bar = pct === null ? '<div class="ledger-rule unknown"></div>' :
      '<div class="ledger-rule"><span style="width:' + pct + '%"></span></div>';
    return '<div class="ledger-row"><span>' + label + '</span>' +
      '<span class="muted">' + recordCount(calls) + '</span><strong>' + value + '</strong>' + bar + '</div>';
  }
  function renderCostByChapter(box, rows) {
    const safeRows = rows.filter(hasChapter);
    if (!safeRows.length) { box.innerHTML = '<p class="muted">暂无可汇总记录。</p>'; return; }
    const known = (cost) => Number.isFinite(cost) && cost >= 0;
    const max = safeRows.reduce((peak, row) => known(row.cost_cny) ? Math.max(peak, row.cost_cny) : peak, 0);
    box.innerHTML = safeRows.map((row) => {
      const cost = row.cost_cny;
      const pct = known(cost) ? (max ? cost / max * 100 : 0) : null;
      return ledgerLine("第 " + row.chapter + " 章", row.calls, known(cost) ? "¥" + cost.toFixed(4) : "费用待确认", pct);
    }).join("");
  }
  function renderCacheByModel(box, rows) {
    const safeRows = rows.filter((row) => row && typeof row === "object" && !Array.isArray(row));
    if (!safeRows.length) { box.innerHTML = '<p class="muted">暂无可汇总记录。</p>'; return; }
    box.innerHTML = safeRows.map((row, index) => {
      const ratio = row.hit_ratio;
      const empty = row.cache_read_tokens === 0 && row.cache_write_tokens === 0;
      const pct = !empty && Number.isFinite(ratio) && ratio >= 0 && ratio <= 1 ? Math.round(ratio * 1000) / 10 : null;
      return ledgerLine("配置 " + (index + 1), row.calls,
        empty ? "暂无缓存记录" : pct === null ? "比例待确认" : pct + "%", pct);
    }).join("");
  }
  function renderSubscores(box, rows) {
    const safeRows = rows.filter(hasChapter);
    if (!safeRows.length) { box.innerHTML = '<p class="muted">暂无可汇总记录。</p>'; return; }
    const metrics = [["剧情", "plot"], ["文笔", "prose"], ["设定一致性", "fidelity"], ["综合结果", "total"]];
    const headers = metrics.map(([label]) => '<th scope="col">' + label + '</th>').join("");
    const body = safeRows.map((row) => {
      const cells = metrics.map(([label, key]) => {
        const value = Number.isFinite(row[key]) ? row[key].toFixed(2) : '<span class="muted">暂无记录</span>';
        return '<td><span aria-hidden="true">' + label + '</span>' + value + '</td>';
      }).join("");
      return '<tr><th scope="row"><a href="' + wsHref("/chapter/" + row.chapter) + '#review">第 ' + row.chapter +
        ' 章</a></th>' + cells + '<td><span aria-hidden="true">检查记录</span>' + recordCount(row.agents) + '</td></tr>';
    }).join("");
    box.innerHTML = '<table class="insight-score-list" aria-label="各章内容检查分项"><thead><tr>' +
      '<th scope="col">章节</th>' + headers + '<th scope="col">检查记录</th></tr></thead><tbody>' + body + '</tbody></table>';
  }

  // ===== page: jobs =======================================================
  function formatJobTimestamp(value) {
    const seconds = Number(value);
    if (!isFinite(seconds) || seconds <= 0) return "—";
    try {
      return new Date(seconds * 1000).toLocaleString("zh-CN", {
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
        hour12: false,
      });
    } catch (_err) {
      return "—";
    }
  }
  function renderLlmCallSummary(rows) {
    if (!rows.length) return '<p class="muted">尚无生成调用记录。</p>';
    const body = rows.map(function (call) {
      const prompt = Number(call.prompt_tokens) || 0;
      const response = Number(call.response_tokens) || 0;
      const duration = Number(call.duration_ms);
      return '<tr>' +
        '<td>' + escapeHtml(stepLabel(call.task || call.operation || "")) + '</td>' +
        '<td>' + statusBadge(call.status || "unknown") + '</td>' +
        '<td>' + (isFinite(duration) ? escapeHtml((duration / 1000).toFixed(1) + " 秒") : "—") + '</td>' +
        '<td>' + escapeHtml(String(prompt)) + ' / ' + escapeHtml(String(response)) + '</td>' +
        '<td>' + escapeHtml(String(call.attempt || 1)) + '</td>' +
        '</tr>';
    }).join("");
    return tableScroll('<table class="table table-wide"><thead><tr>' +
      '<th>任务</th><th>状态</th><th>耗时</th><th>输入 / 输出文字用量</th><th>尝试</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>');
  }
  function jobRecordAction(job, status, group, key) {
    const knownId = typeof job.job_id === "string" && /^[a-f0-9]{32}$/.test(job.job_id);
    if (group === "active" && knownId) {
      if (job.cancel_requested) return '<button type="button" class="btn btn-secondary" disabled>已请求取消</button>';
      return '<button type="button" class="btn btn-secondary" data-cancel-job="' + job.job_id + '">请求取消</button>';
    }
    if (group === "done") {
      const chapter = jobChapterNumber(job);
      if (Number.isSafeInteger(chapter) && chapter > 0) {
        return '<a class="btn btn-secondary" href="' + wsHref("/chapter/" + chapter) + '">打开章节</a>';
      }
      const guided = job.step === "continuation-prepare" || job.step === "continuation-write";
      return '<a class="btn btn-secondary" href="' + wsHref(guided ? "/continuation" : "/workbench") + '">查看结果</a>';
    }
    if (!knownId || status === "lost" || isSubmissionUnknown(job) ||
        !Object.prototype.hasOwnProperty.call(STATUS_LABELS, status) ||
        !Object.prototype.hasOwnProperty.call(STEP_LABELS, job.step)) {
      return '<button type="button" class="btn btn-secondary" data-refresh-jobs>刷新状态</button>';
    }
    if (jobActionKind(job) === "retry_exhausted") return renderJobPageCta("retry_exhausted", job);
    if (job.retryable === true) {
      const paid = isPaidNovelJobStep(job.step);
      return '<button type="button" class="btn ' + (paid ? "btn-paid" : "btn-secondary") +
        '" data-job-retry="' + key + '"' + (paid ? ' data-ui-action="paid"' : '') + '>重新开始</button>';
    }
    return renderJobPageCta(jobActionKind(job), job) || '<a class="btn btn-secondary" href="' + wsHref("/workbench") + '">返回工作台</a>';
  }
  function jobRecord(job, key) {
    const status = isSubmissionUnknown(job) ? "submission_unknown" : String(job.status || "unknown").toLowerCase();
    const group = ["running", "pending", "queued", "generating"].includes(status) ? "active" :
      ["succeeded", "completed", "ok"].includes(status) ? "done" : "attention";
    const stamp = formatJobTimestamp(job.finished_at || job.started_at);
    const detail = job.result_summary && job.result_summary.failure_reason;
    const failure = Object.prototype.hasOwnProperty.call(FRONT_ERROR_CATALOG, detail) ? FRONT_ERROR_CATALOG[detail].title : "";
    let note = "";
    if (group === "active" && Number.isFinite(job.progress)) {
      note = "当前进度 " + Math.max(0, Math.min(100, Math.round(job.progress * 100))) + "%";
    } else if (group === "attention" && failure) {
      note = failure;
    }
    return '<article class="job-record-card" data-job-card data-job-group="' + group + '">' +
      '<div class="job-record-main"><h2>' + escapeHtml(stepLabel(job.step)) + '</h2>' +
      '<span class="muted">' + escapeHtml(stamp) + '</span></div>' +
      '<div class="job-record-state">' + statusBadge(status) + (note ? '<p>' + escapeHtml(note) + '</p>' : "") + '</div>' +
      '<div class="job-record-action">' + jobRecordAction(job, status, group, key) + '</div></article>';
  }
  async function initJobs() {
    bindCtaActions();
    ensureJobCancelDelegate();
    const recentBox = document.getElementById("jobs-recent");
    const refresh = document.getElementById("jobs-refresh");
    if (!recentBox || recentBox.getAttribute("aria-busy") === "true") return;
    recentBox.setAttribute("aria-busy", "true");
    if (refresh) {
      refresh.disabled = true;
      refresh.setAttribute("aria-busy", "true");
      refresh.onclick = initJobs;
    }
    if (!recentBox.firstElementChild) recentBox.innerHTML = skeleton(4);
    try {
      const data = await fetchJson(wsUrl("/jobs/recent?n=20"));
      if (!Array.isArray(data.jobs)) throw new Error("invalid_jobs");
      const items = data.jobs.filter((job) => job && typeof job === "object" && !Array.isArray(job));
      recentBox.innerHTML = items.length
        ? '<div class="job-record-list">' + items.map(jobRecord).join("") + '</div><div id="jobs-empty-filter" hidden></div>'
        : emptyState("还没有任务记录", "从创作工作台开始一个阶段后，会在这里显示已保存进度。", '<a class="btn btn-primary" href="' + wsHref("/workbench") + '">进入创作工作台</a>');
      recentBox.onclick = function (ev) {
        if (ev.target.closest("[data-refresh-jobs]")) { initJobs(); return; }
        const retry = ev.target.closest("[data-job-retry]");
        if (retry) retryJob(items[Number(retry.dataset.jobRetry)], retry);
      };
      bindJobFilters();
    } catch (err) {
      recentBox.innerHTML = publicLoadError("任务状态没有读取成功", "已保存内容不受影响；不会自动重新开始任何任务。", '<button type="button" class="btn btn-secondary" data-refresh-jobs>刷新状态</button>');
      recentBox.onclick = function (ev) { if (ev.target.closest("[data-refresh-jobs]")) initJobs(); };
      bindJobFilters(true);
    } finally {
      recentBox.removeAttribute("aria-busy");
      if (refresh) {
        refresh.disabled = false;
        refresh.removeAttribute("aria-busy");
      }
    }
  }
  function bindJobFilters(failed) {
    const buttons = Array.from(document.querySelectorAll(".jobs-filter [data-job-filter]"));
    const cards = Array.from(document.querySelectorAll("[data-job-card]"));
    const live = document.getElementById("jobs-filter-status");
    const selected = buttons.find((button) => button.getAttribute("aria-pressed") === "true");
    const matches = (card, filter) => filter === "all" || card.dataset.jobGroup === filter;
    function apply(filter) {
      let shown = 0;
      cards.forEach(function (card) {
        card.hidden = !matches(card, filter);
        if (!card.hidden) shown += 1;
      });
      buttons.forEach(function (button) {
        const active = button.dataset.jobFilter === filter;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      const empty = document.getElementById("jobs-empty-filter");
      if (empty) {
        empty.hidden = shown !== 0;
        empty.innerHTML = shown ? "" : emptyState("当前筛选没有任务", "切换到其他分类，或刷新已保存状态。", '<button type="button" class="btn btn-secondary">查看全部</button>');
        if (!shown) empty.querySelector("button").onclick = function () {
          apply("all");
          buttons[0].focus();
        };
      }
      if (live) live.textContent = failed ? "任务状态没有读取成功" : "显示 " + shown + " 项任务。";
    }
    buttons.forEach(function (button) {
      const filter = button.dataset.jobFilter;
      const badge = button.querySelector("span") || document.createElement("span");
      badge.textContent = failed ? "—" : cards.filter((card) => matches(card, filter)).length;
      button.appendChild(badge);
      button.disabled = !!failed;
      button.onclick = function () { apply(filter); };
    });
    apply(selected ? selected.dataset.jobFilter : "all");
  }
