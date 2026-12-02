  // ===== page: reviews ====================================================
  async function initReviews() {
    const box = document.getElementById("reviews-panel");
    if (!box) return;
    box.innerHTML = skeleton(6);
    try {
      const data = await fetchJson(wsUrl("/reviews"));
      const chs = Array.isArray(data.chapters) ? data.chapters.filter(function (item) {
        return item && typeof item === "object" && Number.isSafeInteger(Number(item.chapter)) && Number(item.chapter) > 0;
      }) : [];
      if (!chs.length) {
        box.innerHTML = emptyState("尚无评审记录", "生成草稿后这里会列出每章评审结果。", "");
        return;
      }
      const rows = chs.map((c) => {
        const detail = "/w/" + encodeURIComponent(ws) + "/chapter/" + c.chapter;
        const issueRows = [];
        const agentRows = Array.isArray(c.agent_reviews) ? c.agent_reviews.filter(function (item) { return item && typeof item === "object" && !Array.isArray(item); }) : [];
        agentRows.forEach(function (review) {
          (Array.isArray(review.issues) ? review.issues : []).slice(0, 20).forEach(function (issue) { issueRows.push({ issue: issue, fallback: "context" }); });
        });
        (Array.isArray(c.lint_issues) ? c.lint_issues : []).slice(0, 20).forEach(function (issue) { issueRows.push({ issue: issue, fallback: "prose" }); });
        (Array.isArray(c.rewrite_suggestions) ? c.rewrite_suggestions : []).slice(0, 20).forEach(function (issue) { issueRows.push({ issue: issue, fallback: "context" }); });
        if (!issueRows.length && c.needs_human_review === true) issueRows.push({ issue: {}, fallback: "context" });
        if (!issueRows.length) {
          return '<article class="review-issue-card card"><div class="card-header"><div><p class="eyebrow ornament">第 ' + Number(c.chapter) + ' 章</p><h2>未发现需要查看的问题</h2></div><span class="badge no-dot">已检查</span></div>' +
            '<div class="card-body"><p>已保存的检查记录中暂无人物、时间、地点、设定或前后文问题。</p></div>' +
            '<div class="card-footer"><a class="btn btn-secondary" href="' + detail + '#review">查看位置</a></div></article>';
        }
        return issueRows.map(function (entry, index) {
          const raw = entry.issue && typeof entry.issue === "object" && !Array.isArray(entry.issue) ? entry.issue : {};
          const key = [raw.category, raw.type, raw.rule_id].filter(function (value) { return typeof value === "string"; }).join(" ").toLowerCase();
          let category = entry.fallback;
          if (/person|character|relationship|人物|角色|关系/.test(key)) category = "person";
          else if (/time|chron|时间|时序/.test(key)) category = "time";
          else if (/place|location|地点|场景/.test(key)) category = "place";
          else if (/setting|canon|world|fidelity|设定|世界/.test(key)) category = "setting";
          const labels = {
            person: ["人物关系需要确认", "人物身份、关系或行为与已保存设定可能不一致。"],
            time: ["时间顺序需要确认", "事件先后或时间衔接需要回到正文核对。"],
            place: ["地点信息需要确认", "场景位置或人物所在地点需要回到正文核对。"],
            setting: ["故事设定需要确认", "本章内容与已保存的世界或人物设定可能不一致。"],
            prose: ["文字表达需要确认", "文字表达中有一处需要回到正文查看。"],
            context: ["前后文需要确认", "本章与前后章节的承接有一处需要查看。"],
          };
          const sev = typeof raw.severity === "string" ? raw.severity.toLowerCase() : "";
          const severity = /critical|blocker|major|high|严重|高/.test(sev) ? "严重" : /minor|medium|warn|一般|中/.test(sev) ? "一般" : /info|low|提示|低/.test(sev) ? "提示" : "程度待确认";
          const rawState = typeof raw.status === "string" ? raw.status.toLowerCase() : "";
          const state = !rawState || /open|pending|unresolved|需要查看/.test(rawState) ? "需要查看" : /resolved|closed|已检查/.test(rawState) ? "已检查" : "状态待确认";
          const copy = labels[category] || labels.context;
          return '<article class="review-issue-card card">' +
            '<div class="card-header"><div><p class="eyebrow ornament">第 ' + Number(c.chapter) + ' 章 · 问题 ' + (index + 1) + '</p><h2>' + copy[0] + '</h2></div>' +
            '<div class="cluster"><span class="badge no-dot">严重程度：' + severity + '</span><span class="badge no-dot">' + state + '</span></div></div>' +
            '<div class="card-body"><p>' + copy[1] + '</p><dl class="review-safe-meta"><div><dt>对应位置</dt><dd>第 ' + Number(c.chapter) + ' 章</dd></div><div><dt>处理状态</dt><dd>' + state + '</dd></div></dl></div>' +
            '<div class="card-footer"><a class="btn btn-secondary" href="' + detail + '#review">查看位置</a></div></article>';
        }).join("");
      }).join("");
      box.innerHTML = '<div class="review-issue-list">' + rows + '</div>';
    } catch (err) {
      box.innerHTML = publicLoadError("内容检查没有读取成功", "已保存章节不受影响。请重新加载后再查看。", '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>');
    }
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

  function renderCostByChapter(box, rows) {
    const safeRows = rows.filter(function (r) { return r && typeof r === "object" && Number.isSafeInteger(Number(r.chapter)) && Number(r.chapter) > 0; });
    if (!safeRows.length) { box.innerHTML = '<p class="muted">暂无可汇总记录。</p>'; return; }
    const knownCosts = safeRows.map(function (r) { return typeof r.cost_cny === "number" && Number.isFinite(r.cost_cny) && r.cost_cny >= 0 ? r.cost_cny : null; }).filter(function (value) { return value != null; });
    const max = knownCosts.length ? Math.max.apply(null, knownCosts.concat([0.001])) : 1;
    const lines = safeRows.map((r) => {
      const cost = r.cost_cny;
      const knownCost = typeof cost === "number" && Number.isFinite(cost) && cost >= 0;
      const pct = knownCost ? Math.round((cost / max) * 100) : 0;
      return (
        '<div style="display:grid;grid-template-columns:56px 1fr 80px;gap:8px;align-items:center;margin-bottom:6px">' +
        '<span class="muted" style="text-align:right">第 ' + r.chapter + ' 章</span>' +
        '<div class="progress" style="height:14px"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
        '<span class="insight-value">' + (knownCost ? '¥' + cost.toFixed(3) : '费用待确认') +
        ' · ' + safePublicCount(r.calls) + ' 条记录</span>' +
        '</div>'
      );
    }).join("");
    box.innerHTML = lines;
  }

  function renderCacheByModel(box, rows) {
    const safeRows = rows.filter(function (r) { return r && typeof r === "object"; });
    if (!safeRows.length) { box.innerHTML = '<p class="muted">暂无可汇总记录。</p>'; return; }
    const lines = safeRows.map((r, index) => {
      const ratio = r.hit_ratio;
      const pct = typeof ratio === "number" && Number.isFinite(ratio) && ratio >= 0 && ratio <= 1 ? Math.round(ratio * 100) : null;
      return (
        '<div class="kv-list compact" style="margin-bottom:8px">' +
        '<div class="k">生成配置</div><div class="v">配置 ' + (index + 1) + '</div>' +
        '<div class="k">保存记录</div><div class="v">' + safePublicCount(r.calls) + ' 条</div>' +
        '<div class="k">缓存复用比例</div><div class="v">' +
        '<div class="progress" style="display:inline-block;width:120px;vertical-align:middle">' +
        '<div class="progress-fill" style="width:' + (pct == null ? 0 : pct) + '%"></div></div> ' + (pct == null ? '比例待确认' : pct + '%') + '</div>' +
        '</div>'
      );
    }).join("");
    box.innerHTML = lines;
  }

  function renderSubscores(box, rows) {
    const safeRows = rows.filter(function (r) { return r && typeof r === "object" && Number.isSafeInteger(Number(r.chapter)) && Number(r.chapter) > 0; });
    if (!safeRows.length) { box.innerHTML = '<p class="muted">暂无可汇总记录。</p>'; return; }
    const score = (v) => {
      if (typeof v !== "number" || !Number.isFinite(v)) return "暂无记录";
      return v.toFixed(2);
    };
    box.innerHTML = '<div class="insight-score-list">' + safeRows.map(function (r) {
      return '<article class="insight-score-card"><h3>第 ' + Number(r.chapter) + ' 章</h3><dl>' +
        '<div><dt>剧情</dt><dd>' + score(r.plot) + '</dd></div>' +
        '<div><dt>文笔</dt><dd>' + score(r.prose) + '</dd></div>' +
        '<div><dt>设定一致性</dt><dd>' + score(r.fidelity) + '</dd></div>' +
        '<div><dt>综合结果</dt><dd>' + score(r.total) + '</dd></div>' +
        '<div><dt>已保存检查记录</dt><dd>' + safePublicCount(r.agents) + ' 条</dd></div>' +
        '</dl></article>';
    }).join("") + '</div>';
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
  async function initJobs() {
    bindCtaActions();
    ensureJobCancelDelegate();
    const recentBox = document.getElementById("jobs-recent");
    const logsBox = document.getElementById("jobs-logs");
    if (recentBox) recentBox.innerHTML = skeleton(4);
    if (logsBox) logsBox.innerHTML = "";
    try {
      const data = await fetchJson(wsUrl("/jobs/recent?n=20"));
      const items = Array.isArray(data.jobs) ? data.jobs : [];
      if (!items.length) {
        recentBox.innerHTML = emptyState("还没有任务记录", "从创作工作台开始一个阶段后，会在这里显示已保存进度。", '<a class="btn btn-primary" href="' + wsHref("/workbench") + '">进入创作工作台</a>');
      } else {
        const byId = new Map();
        const rows = items.map((job) => {
          byId.set(job.job_id || "", job);
          const status = String(job.status || "unknown").toLowerCase();
          const group = status === "running" || status === "pending" ? "active" : status === "succeeded" ? "done" : "attention";
          let action = "";
          if (group === "active") {
            action = '<button type="button" class="btn btn-secondary" data-cancel-job="' + escapeHtml(job.job_id || "") + '">请求取消</button>';
          } else if (status === "succeeded") {
            const chapter = jobChapterNumber(job);
            action = chapter
              ? '<a class="btn btn-primary" href="' + wsHref("/chapter/" + chapter) + '">打开章节</a>'
              : '<a class="btn btn-primary" href="' + wsHref("/workbench") + '">查看结果</a>';
          } else if (status === "lost" || !STATUS_LABELS[status]) {
            action = '<button type="button" class="btn btn-secondary" data-refresh-jobs>刷新状态</button>';
          } else if (jobActionKind(job) === "retry_exhausted") {
            action = renderJobPageCta("retry_exhausted", job);
          } else if (job.retryable === true) {
            const paid = isPaidNovelJobStep(job.step);
            action = '<button type="button" class="btn ' + (paid ? "btn-paid" : "btn-secondary") + '" data-job-retry="' + escapeHtml(job.job_id || "") + '"' + (paid ? ' data-ui-action="paid"' : '') + '>重新开始</button>';
          } else {
            action = renderJobPageCta(jobActionKind(job), job) || '<a class="btn btn-secondary" href="' + wsHref("/workbench") + '">返回工作台</a>';
          }
          return (
            '<article class="job-record-card" data-job-card data-job-group="' + group + '">' +
            '<div class="job-record-main"><p class="eyebrow ornament">任务</p><h2>' + escapeHtml(stepLabel(job.step)) + '</h2>' +
            '<p class="muted">最近更新：' + escapeHtml(formatJobTimestamp(job.finished_at || job.started_at)) + '</p></div>' +
            '<div class="job-record-state">' + statusBadge(status) +
            (group === "active" && Number.isFinite(Number(job.progress))
              ? '<p>当前进度：' + Math.max(0, Math.min(100, Math.round(Number(job.progress) * 100))) + '%</p>'
              : '<p>' + escapeHtml(jobActionableSummary(job)) + '</p>') + '</div>' +
            '<div class="job-record-action">' + action + '</div></article>'
          );
        }).join("");
        recentBox.innerHTML = '<div class="job-record-list">' + rows + '</div><div id="jobs-empty-filter" hidden></div>';
        recentBox.onclick = function (ev) {
          if (ev.target.closest("[data-refresh-jobs]")) { initJobs(); return; }
          const retry = ev.target.closest("[data-job-retry]");
          if (retry) {
            retryJob(byId.get(retry.getAttribute("data-job-retry") || ""), retry);
          }
        };
        bindJobFilters();
      }
    } catch (err) {
      recentBox.innerHTML = publicLoadError("任务状态没有读取成功", "已保存内容不受影响；不会自动重新开始任何任务。", '<button type="button" class="btn btn-secondary" data-refresh-jobs>刷新状态</button>');
      recentBox.onclick = function (ev) { if (ev.target.closest("[data-refresh-jobs]")) initJobs(); };
    }
  }
  function bindJobFilters() {
    const buttons = Array.from(document.querySelectorAll("[data-job-filter]"));
    const cards = Array.from(document.querySelectorAll("[data-job-card]"));
    const live = document.getElementById("jobs-filter-status");
    function apply(filter) {
      let shown = 0;
      cards.forEach(function (card) {
        const visible = filter === "all" || card.dataset.jobGroup === filter;
        card.hidden = !visible;
        if (visible) shown += 1;
      });
      buttons.forEach(function (button) {
        const active = button.dataset.jobFilter === filter;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      const empty = document.getElementById("jobs-empty-filter");
      if (empty) {
        empty.hidden = shown !== 0;
        empty.innerHTML = shown ? "" : emptyState("当前筛选没有任务", "切换到其他分类，或刷新已保存状态。", '<button type="button" class="btn btn-secondary" data-job-filter="all">查看全部</button>');
      }
      if (live) live.textContent = "显示 " + shown + " 项任务。";
    }
    buttons.forEach(function (button) { button.addEventListener("click", function () { apply(button.dataset.jobFilter || "all"); }); });
    const recentBox = document.getElementById("jobs-recent");
    if (recentBox) recentBox.addEventListener("click", function (ev) {
      if (ev.target.closest("#jobs-empty-filter [data-job-filter]")) apply("all");
    });
    apply("all");
  }
