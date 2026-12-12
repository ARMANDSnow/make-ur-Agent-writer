  // Author decisions live in the book, never in replayable job parameters.
  // The only submit path is an explicit form confirmation. Polling is read-only.
  async function initGuidedContinuation() {
    const el = id => document.getElementById(id);
    const main = el("arc-main");
    const message = el("arc-message");
    const currency = el("arc-currency");
    const fields = [["main", "故事主线"], ["ending", "结局方向"], ["characters", "重要人物的命运"]];
    const esc = value => escapeHtml(String(value == null ? "" : value));
    const number = n => Number(n || 0).toLocaleString("zh-CN");
    const chapterLink = n => '<a href="' + wsHref("/chapter/" + encodeURIComponent(n)) + '">第 ' + esc(n) + ' 章</a>';
    let rows = [];
    let volumes = [];
    let current = null;
    let busy = false;
    let dirty = false;
    let cancelling = "";
    let tracked = "";
    let sourceKey = "";
    let referenceKey = "";
    let usageKey = "";
    let timer;
    try { if (localStorage.getItem("novel-cost-unit") === "usd") currency.value = "usd"; } catch {}
    currency.addEventListener("change", () => {
      try { localStorage.setItem("novel-cost-unit", currency.value); } catch {}
      if (current) renderUsage(current.usage);
    });
    window.addEventListener("beforeunload", event => {
      if (dirty) { event.preventDefault(); event.returnValue = ""; }
    });
    main.addEventListener("input", () => { dirty = true; });

    function renderUsage(usage) {
      const unit = currency.value;
      const key = JSON.stringify([usage, unit]);
      if (usageKey === key) return;
      const cost = value => (unit === "usd" ? "$" : "¥") + Number(value).toLocaleString("zh-CN", {
        maximumFractionDigits: 8, minimumFractionDigits: 2
      });
      const total = usage.models.reduce((sum, m) => sum + m[unit], 0);
      const tokens = usage.models.reduce((sum, m) => sum + m.prompt + m.output, 0);
      const incomplete = usage.models.some(m => m.unavailable);
      el("arc-usage").innerHTML = '<div class="arc-total"><strong>' + cost(total) + '</strong><span>' +
        number(tokens) + ' tokens</span></div>' +
        (incomplete ? '<p class="alert warn">部分请求未返回可靠用量，合计只包含已知用量。</p>' : '') +
        usage.models.map(m => {
          // Cache hits are part of the input, never add them to the total.
          const all = m.prompt + m.output;
          const bar = all ? '<div class="arc-meter" aria-hidden="true">' +
            [m.prompt - m.cached, m.cached, m.output].map(n =>
              '<span style="width:' + (100 * n / all) + '%"></span>').join("") + '</div>' : "";
          return '<div class="arc-model"><div class="arc-model-title"><strong>' +
            esc(m.name === "mock" ? "离线模拟" : m.name) + '</strong><span>' +
            number(m.calls) + ' 次 · ' + cost(m[unit]) + '</span></div>' + bar +
            '<dl><div><dt>输入合计</dt><dd>' + number(m.prompt) + '</dd></div>' +
            '<div><dt>未缓存输入</dt><dd>' + number(m.prompt - m.cached) + '</dd></div>' +
            '<div><dt>缓存命中</dt><dd>' + number(m.cached) + '</dd></div>' +
            '<div><dt>输出</dt><dd>' + number(m.output) + '</dd></div></dl></div>';
        }).join("");
      usageKey = key;
    }
    function panel(title, body) {
      return '<div class="arc-heading"><h2>' + esc(title) +
        '</h2></div><div class="arc-body">' + body + '</div>';
    }
    function chapterName(i) {
      const row = rows[i - 1];
      const volume = row && volumes.length > 1 ? "卷 " + (volumes.indexOf(row.volume_id) + 1) + " · " : "";
      return volume + (row && row.title || "第 " + i + " 章");
    }
    function renderSide(s) {
      renderUsage(s.usage);
      const coverage = s.coverage;
      const source = el("arc-source");
      const reference = el("arc-reference");
      source.hidden = !coverage;
      if (coverage && sourceKey !== JSON.stringify(coverage)) {
        sourceKey = JSON.stringify(coverage);
        const all = coverage.recent.concat(coverage.earlier);
        const label = "已整理 " + all.length + " 章前情";
        const range = coverage.recent.length > 1 ? ' · 全书第 ' + coverage.recent[0] + ' 至 ' + coverage.recent.at(-1) + ' 章' : '';
        source.innerHTML = panel(label, '<p class="arc-from">接续自 ' + esc(chapterName(coverage.recent.at(-1))) + '</p>' +
          '<details><summary>近期 ' + coverage.recent.length + ' 章' + esc(range) + '</summary><ul>' +
          coverage.recent.map(i => '<li>' + esc(chapterName(i)) + '</li>').join("") + '</ul></details>' +
          (coverage.earlier.length ? '<div><strong>另回查 ' + coverage.earlier.length + ' 章</strong><ul>' +
            coverage.earlier.map(i => '<li>' + esc(chapterName(i)) + '<small>' +
              esc(coverage.matches[i].map(q => q.topic + " · " + q.term).join("、")) + '</small></li>').join("") + '</ul></div>'
            : '<small>没有需要额外回查的章节。</small>'));
      }
      reference.hidden = !s.direction || s.phase === "ready";
      const version = JSON.stringify([s.direction, s.decisions]);
      if (!reference.hidden && version !== referenceKey) {
        referenceKey = version;
        reference.innerHTML = panel("已确认的走向", fields.map(([key, title]) =>
          '<div><strong>' + title + '</strong><p>' + esc(s.direction[key]) + '</p></div>').join("") +
          (s.decisions || []).map(d => '<div><strong>第 ' + esc(d.chapter) + ' 章的决定</strong><p>' +
            esc(d.question) + '</p><p>' + esc(d.answer) + '</p>' +
            (d.impact ? '<small>影响 · ' + esc(d.impact) + '</small>' : '') + '</div>').join(""));
      }
      const history = el("arc-history");
      if (history.dataset.written !== String(s.written)) {
        history.dataset.written = String(s.written);
        history.innerHTML = s.written ? '<div class="arc-heading"><h2>已写章节</h2>' +
          (s.written > 12 ? '<a href="' + wsHref("/chapters") + '">全部 ' + esc(s.written) + ' 章</a>' : "") +
          '</div><div class="arc-chapters">' +
          Array.from({length: Math.min(12, s.written)}, (_, i) => chapterLink(s.written - i)).join("") + '</div>' : "";
      }
    }
    function renderSteps(s, job) {
      const steps = el("arc-steps");
      steps.hidden = ["changed", "existing", "manual", "unknown"].includes(s.phase);
      if (steps.hidden) return;
      const index = job && job.step === "continuation-prepare" ? 0 :
        job && job.step === "continuation-write" ? 2 :
        s.phase === "ready" ? 1 : s.through || s.pending ? 2 : 0;
      Array.from(steps.children).forEach((li, i) => {
        li.classList.toggle("complete", i < index);
        if (i === index) li.setAttribute("aria-current", "step");
        else li.removeAttribute("aria-current");
      });
    }
    function form(action, fieldsHtml, label) {
      return '<form class="stack" data-arc="' + action + '">' + fieldsHtml +
        '<div class="form-actions"><button type="submit" class="btn btn-paid" data-ui-action="paid">' +
        label + '</button></div></form>';
    }
    function countField(s) {
      const max = Math.min(s.max_chapters, 2000 - (s.written || 0));
      return '<div class="field arc-count"><label for="arc-count">本次连写章数</label>' +
        '<input id="arc-count" name="count" type="number" min="1" max="' + max + '" required value="' +
        Math.min(5, max) + '" aria-describedby="arc-range arc-count-note">' +
        '<span id="arc-range" aria-live="polite"></span>' +
        '<small id="arc-count-note">写完这一批后停下。已确认的故事走向会保留。</small></div>';
    }
    function bindCount(s) {
      const count = el("arc-count");
      if (!count) return;
      function update() {
        el("arc-range").textContent = count.validity.valid
          ? "续写第 " + (s.written + 1) + " 至 " + (s.written + count.valueAsNumber) + " 章"
          : "请输入 1 至 " + count.max + " 的整数";
      }
      count.addEventListener("input", update);
      update();
    }
    function chapterPicker(s) {
      return '<div class="field"><label for="arc-cut">从这一章结束后开始</label>' +
        '<div class="arc-cut-row"><select id="arc-cut" name="cut" required aria-describedby="arc-cut-note">' +
        '<option value="">选择原文章节</option>' + rows.map((r, i) => '<option value="' + esc(r.chapter_id) + '"' +
          (s.start === r.chapter_id ? ' selected' : '') + '>' + esc(chapterName(i + 1)) + '</option>').join("") +
        '</select><button type="button" id="arc-last" class="btn btn-secondary">选末章</button></div>' +
        '<div class="arc-ribbon"><input id="arc-position" type="range" min="0" max="' + rows.length +
        '" step="1" value="0" aria-label="按全书顺序选择起点" aria-describedby="arc-cut-note">' +
        '<div class="arc-ribbon-caption"><span id="arc-selection"></span><span>共 ' + number(rows.length) +
        ' 章</span></div></div><small id="arc-cut-note"></small></div>';
    }
    function bindChapterPicker() {
      // The select is authoritative. The bookmark only adjusts the selected
      // option by book order, including repeated chapter numbers across volumes.
      const cut = el("arc-cut");
      const position = el("arc-position");
      function update() {
        const end = cut.selectedIndex;
        position.value = String(end);
        position.setAttribute("aria-valuetext", end ? chapterName(end) : "尚未选择起点");
        position.style.setProperty("--arc-position", (100 * end / rows.length) + "%");
        el("arc-selection").textContent = end ? "全书第 " + number(end) + " 章" : "拖动书签选章";
        const lookback = end ? Math.min(4, Math.max(0, end - 10)) : 4;
        el("arc-cut-note").textContent = (end
          ? "将整理全书第 " + number(Math.max(1, end - 9)) + (end > 1 ? " 至 " + number(end) : "") + " 章"
          : "先整理截至起点的最近 10 章") +
          (lookback ? "，再按线索回查最多 " + lookback + " 章" : "") + "。起点后的原文不参与规划。";
      }
      function select(i) {
        cut.selectedIndex = i;
        update();
        dirty = true;
        if (cut.validity.valid && cut.hasAttribute("aria-invalid")) {
          cut.dispatchEvent(new Event("input", {bubbles: true}));
        }
      }
      cut.addEventListener("change", update);
      position.addEventListener("input", () => select(position.valueAsNumber));
      el("arc-last").addEventListener("click", () => select(rows.length));
      update();
    }
    function renderIdle(s) {
      const fallback = '<a href="' + wsHref("/jobs") + '">查看任务记录</a>';
      const reason = {
        cancelled: "已取消任务，之前完成的部分已保留。",
        request_limit_exhausted: "本次任务已达到请求次数上限，未再发出新请求。",
        job_timeout: "本次任务已到最长运行时间。",
        submission_unknown: "模型服务可能已收到上次请求。请核对任务和服务商用量，避免重复计费。",
        accounting_unavailable: "无法核实上次用量，已停止后续请求。请核对任务和服务商账单。",
        pricing_unavailable: "当前模型没有可用的 API 单价。请先在设置里更换模型。",
        preflight_failed: "写前检查未通过，请在分步工作台查看待处理项。",
        foreshadowing_overdue: "有到期的伏笔需要核对。请先确认前文是否已回收，再继续连写。",
        provider_unavailable: "模型服务暂时不可用，请检查服务状态。",
        context_too_large: "当前上下文超出模型可用长度，请核对模型配置或缩短设定。",
        response_validation_failed: "模型没有返回完整的结构化内容，已停止生成。",
        generation_failed: "本次生成未完成，请先核对任务记录。"
      }[s.stop];
      if (reason) errorNotice(reason);
      if (s.phase === "start" || s.phase === "fresh") {
        if (!rows.length) {
          main.innerHTML = panel("没有可用章节", "请先检查导入任务和切章结果。" + fallback);
          return;
        }
        main.innerHTML = panel("从哪里接着写", form("prepare", chapterPicker(s) +
          '<div class="field"><label for="arc-wishes">想看的情节和禁区（可选）</label>' +
          '<textarea id="arc-wishes" name="wishes" rows="4" maxlength="1200" placeholder="想保留哪段关系？有什么事不能发生？">' +
          esc(s.wishes) + '</textarea></div>', "回查前情，拟定走向"));
        bindChapterPicker();
      } else if (s.phase === "ready") {
        const coverageLink = s.coverage ? '<a class="arc-coverage-link" href="#arc-source">查看已整理的 ' +
          (s.coverage.recent.length + s.coverage.earlier.length) + ' 章前情</a>' : '';
        main.innerHTML = panel("确认故事走向", form("confirm",
          '<p class="muted">可以直接改写下面三项。确认后，AI 会分批拟细纲，逐章写作并审稿。' + coverageLink + '</p>' +
          (s.wishes ? '<details class="arc-wishes"><summary>你对续写的要求</summary><p>' + esc(s.wishes) + '</p></details>' : '') +
          fields.map(([key, title]) => '<div class="field"><label for="arc-field-' + key + '">' + title +
            '</label><textarea rows="3" maxlength="1200" required id="arc-field-' + key + '" name="' + key + '">' +
            esc(s.direction[key]) + '</textarea></div>').join("") + countField(s), "按此走向连写"));
        bindCount(s);
      } else if (s.phase === "choice") {
        main.innerHTML = panel("第 " + (s.written + 1) + " 章需要你决定", form("decide",
          '<p class="arc-question">' + esc(s.pending.question) + '</p>' +
          '<div class="arc-options">' + s.pending.options.map((o, i) =>
            '<button type="button" class="arc-option" aria-pressed="false" data-choice="' + i + '">' +
            '<strong>' + esc(o.action) + '</strong><span>影响 · ' + esc(o.impact) + '</span></button>').join("") + '</div>' +
          '<div class="field"><label for="arc-answer">选择上方方案，或写下自己的决定</label>' +
          '<textarea id="arc-answer" name="answer" required maxlength="1200" rows="3"></textarea>' +
          '<small>已写章节保留。会按你的决定调整未写细纲，继续写到第 ' + esc(s.through) + ' 章。</small></div>', "按我的决定继续"));
        const answer = el("arc-answer");
        answer.addEventListener("input", () => {
          main.querySelectorAll("[data-choice]").forEach((button, i) => {
            button.setAttribute("aria-pressed", String(answer.value.trim() === s.pending.options[i].action));
          });
        });
      } else if (s.phase === "done") {
        main.innerHTML = panel("已写至第 " + s.written + " 章",
          '<p>本次连写与审稿已完成。可以先读' + chapterLink(s.written) + '，或沿着已确认的走向继续。</p>' +
          (s.written < 2000 ? form("extend", countField(s), "继续连写") : ""));
        bindCount(s);
      } else if (s.phase === "recheck") {
        main.innerHTML = panel("前情已有修改", form("recheck",
          '<p>之前的问题基于修改前的章节，已经失效。将按最新内容重拟未写细纲，重新判断是否有重要分歧。</p>',
          "重新检查并继续"));
      } else if (s.phase === "paused") {
        main.innerHTML = panel("连写已暂停", form("resume",
          '<p>已完成 ' + esc(s.written) + ' 章。请先查看停止原因，继续时沿用原定范围，写到第 ' + esc(s.through) +
          ' 章。</p>' + fallback, "继续未完成章节"));
      } else if (s.phase === "model_changed") {
        main.innerHTML = panel("写作配置和已写章节不一致",
          '<p>请切回生成这些章节时的写作模型，再回到本页。重新审稿无法改变原稿使用的模型或审稿档位。</p>' +
          '<a href="' + wsHref("/workbench") + '">查看分步工作台</a>');
      } else if (s.phase === "review") {
        main.innerHTML = panel("有章节需要复核",
          '<p>从最早待处理章开始，编辑正文并选择「保存并重新检查」。检查通过后回到这里继续。</p>' +
          '<a href="' + wsHref("/chapters") + '">打开章节列表</a>');
      } else if (s.handoff_revision) {
        main.innerHTML = panel("创作内容已变更",
          '<p>上次的选择对应旧起点、设定或细纲。你可以结束这次连写，自行调整细纲并处理分歧。所有已有内容都会保留。</p>' +
          '<form class="stack" data-arc="handoff"><label class="field-check"><input type="checkbox" required> ' +
          '我会在分步工作台处理这次分歧，不再恢复这次连写</label>' +
          '<div class="form-actions"><button type="submit" class="btn btn-secondary">结束连写，转到分步创作</button></div>' +
          '<small>只更改本地创作方式，不写正文，不调用模型。</small></form>');
      } else if (["changed", "existing", "manual"].includes(s.phase)) {
        const why = s.phase === "manual" ? "已结束这次自动连写，已有内容已保留。" :
          "当前已有设定、规划或稿件，或续写起点已改变。为避免覆盖，请从分步工作台继续。";
        main.innerHTML = panel("保留已有创作内容", '<p>' + why + '</p>' +
          '<a href="' + wsHref("/workbench") + '">进入分步工作台</a>');
      } else {
        main.innerHTML = panel("需要核对任务", '上次任务或费用状态不明，已暂停新的模型请求。' + fallback);
      }
    }
    function renderActive(s, job) {
      const pct = Math.max(0, Math.min(100, Math.round(job.progress * 100) || 0));
      const writing = job.step === "continuation-write";
      const status = currentStepLabel(job.current_step, job.step, job.status);
      const cancellingNow = cancelling === job.job_id || job.cancel_requested;
      const range = writing && s.through ? '已完成 ' + s.written + ' / ' + s.through + ' 章' : stepLabel(job.step);
      const guided = writing || job.step === "continuation-prepare";
      if (!el("arc-progress") || main.dataset.job !== job.job_id) {
        main.dataset.job = job.job_id;
        main.innerHTML = panel(range, '<div class="arc-progress"><span id="arc-status" role="status"></span>' +
          '<progress id="arc-progress" aria-label="本次进度" max="100"></progress></div>' +
          (guided ? '<p>可以离开本页。请保持本地服务运行，已完成的内容会保留。</p>' :
            '<p>本书有其他任务正在运行，结束后将自动更新。</p>') +
          '<div class="cluster"><a href="' + wsHref("/jobs") + '">任务详情</a>' +
          (guided ? '<button type="button" id="arc-stop" class="btn btn-ghost btn-sm"></button>' : '') + '</div>');
      }
      main.querySelector("h2").textContent = range;
      const text = status + ' · 本次进度 ' + pct + '%';
      if (el("arc-status").textContent !== text) el("arc-status").textContent = text;
      el("arc-progress").value = pct;
      if (guided) {
        el("arc-stop").disabled = !!cancellingNow;
        el("arc-stop").textContent = cancellingNow ? "已请求取消" : "请求取消";
      }
    }
    function errorNotice(text) {
      message.innerHTML = '<div class="alert warn">' + esc(text) +
        ' <a href="' + wsHref("/jobs") + '">查看任务记录</a> · <a href="' +
        wsHref("/continuation") + '">重新读取</a></div>';
    }
    async function refresh() {
      clearTimeout(timer);
      try {
        const next = await fetchJson(wsUrl("/continuation"));
        if (!next || !Array.isArray(next.jobs) || !next.phase) throw Error();
        const active = next.jobs[0];
        if (next.jobs.length && (!active || !active.job_id || !["pending", "running"].includes(active.status))) throw Error();
        if (active && !tracked) tracked = active.job_id;
        if (tracked && (!active || active.job_id !== tracked)) {
          const last = await fetchJson(wsUrl("/job/" + encodeURIComponent(tracked)));
          if (last.job_id !== tracked || !["succeeded", "blocked", "failed", "aborted", "budget_exceeded"].includes(last.status)) throw Error();
          tracked = "";
          if (last.status === "failed") errorNotice("任务未完成。请先核对失败原因。");
          if (last.status === "aborted") errorNotice("任务已取消，完成的部分仍然保留。");
          if (last.status === "blocked" && !["choice", "review", "paused"].includes(next.phase)) {
            errorNotice("已停止，可能是创作内容有更新或前置检查未通过。");
          }
          if (active) tracked = active.job_id;
        }
        current = next;
        renderSteps(next, active);
        renderSide(next);
        if (active) {
          renderActive(next, active);
          timer = setTimeout(refresh, 1300);
        } else {
          renderIdle(next);
          busy = false;
        }
      } catch {
        el("arc-steps").hidden = true;
        main.innerHTML = panel("暂时无法确认当前进度", "请核对任务状态。页面不会自动重新提交。");
        errorNotice("未能读取续写状态。");
      }
    }
    main.addEventListener("click", async event => {
      const pick = event.target.closest("[data-choice]");
      if (pick && el("arc-answer")) {
        const answer = el("arc-answer");
        answer.value = current.pending.options[Number(pick.dataset.choice)].action;
        answer.dispatchEvent(new Event("input", {bubbles: true}));
        answer.focus();
      }
      if (event.target.closest("#arc-stop") && tracked && cancelling !== tracked) {
        const jobId = tracked;
        cancelling = jobId;
        el("arc-stop").disabled = true;
        try {
          await postJson(wsUrl("/job/" + encodeURIComponent(jobId) + "/cancel"), {});
        } catch {
          if (tracked === jobId) {
            cancelling = "";
            errorNotice("取消请求尚未确认。");
          }
        }
      }
    });
    main.addEventListener("submit", async event => {
      event.preventDefault();
      const f = event.target;
      if (busy || tracked || !current || !f.dataset.arc) return;
      const action = f.dataset.arc;
      if (action === "handoff" && current.handoff_revision) {
        busy = true;
        const submit = f.querySelector("button");
        setControlBusy(submit, true, "正在转到分步创作");
        try {
          const result = await postJson(wsUrl("/continuation/handoff"), {
            confirm: true, revision: current.handoff_revision
          });
          if (result.phase !== "manual") throw Error();
          dirty = false;
          requestNavigation(wsHref("/workbench"));
        } catch {
          submit.removeAttribute("aria-busy");
          submit.textContent = "请重新读取";
          errorNotice("创作内容可能已变化，请重新读取再确认。");
        }
        return;
      }
      const data = new FormData(f);
      const params = {action: action, revision: current.revision};
      const prep = action === "prepare";
      const step = prep ? "continuation-prepare" : "continuation-write";
      const limits = current.limits[step];
      const cut = data.get("cut");
      if (prep) {
        params.cut = cut;
        params.wishes = data.get("wishes").trim();
      }
      if (data.has("count")) params.chapters = Number(data.get("count"));
      const texts = action === "confirm" ? fields.map(pair => pair[0]) : action === "decide" ? ["answer"] : [];
      for (const key of texts) {
        if (!data.get(key).trim()) {
          f.elements.namedItem(key).focus();
          message.textContent = "请先补全内容。";
          return;
        }
        if (key === "answer") params.answer = data.get(key).trim();
        else (params.direction || (params.direction = {}))[key] = data.get(key).trim();
      }
      busy = true;
      message.textContent = "";
      const end = params.chapters ? current.written + params.chapters : current.through;
      const accepted = await confirmPaidAction({
        metered: true,
        title: prep ? "确认整理前情" : "确认并连写",
        action: prep ? "从「" + f.elements.cut.selectedOptions[0].text + "」之后接续。整理原作并生成走向，确认走向前不会写正文。"
          : "续写第 " + (current.written + 1) + " 至 " + end + " 章。遇到新的主线或人物命运选择会暂停。",
        scope: "按实际调用计费，不设金额上限。最多 " + limits.requests + " 次请求，最长 " + limits.minutes + " 分钟。",
        preservation: "真实生成会将所需材料发送给已配置的模型服务。可随时请求取消，已生成内容会保留。",
      });
      if (!accepted) { busy = false; return; }
      const submit = f.querySelector('button[type="submit"]');
      setControlBusy(submit, true, "正在提交");
      f.querySelectorAll("input,textarea,button,select").forEach(control => { control.disabled = true; });
      try {
        const job = await postModelRun(wsUrl("/run"), {step: step, params: params});
        if (!job || !job.job_id) throw Error();
        dirty = false;
        tracked = job.job_id;
        await refresh();
      } catch {
        submit.removeAttribute("aria-busy");
        submit.textContent = "等待核对任务";
        errorNotice("请求未确认，请先核对任务。为避免重复计费，已停止提交。");
        message.scrollIntoView({block: "nearest"});
      }
    });
    try {
      rows = (await fetchJson(wsUrl("/manifest"))).chapters;
      volumes = Array.from(new Set(rows.map(row => row.volume_id)));
      await refresh();
    } catch {
      main.innerHTML = panel("未能读取章节目录", "请检查导入是否完成。");
      errorNotice("章节目录暂不可用。");
    }
  }
