  // ===== page: plan viewer ==============================================
  async function initPlan() {
    bindHashTabs();
    await loadPlanPage();
  }
  async function loadPlanPage() {
    const chBox = document.querySelector('[data-plan-pane="chapters"]');
    const olBox = document.querySelector('[data-plan-pane="outline"]');
    const dcBox = document.querySelector('[data-plan-pane="decisions"]');
    const sumBox = document.getElementById("plan-summary");
    if (chBox) chBox.innerHTML = skeleton(4);
    if (olBox) olBox.innerHTML = skeleton(3);
    if (dcBox) dcBox.innerHTML = skeleton(3);
    try {
      const data = await fetchJson(wsUrl("/plan"));
      planPageData = data;
      renderPlanSummary(sumBox, data);
      renderPlanChapters(chBox, data.plan || {}, data.draft_chapters || [], data.draft_verdicts || {});
      renderOutlineMarkdown(olBox, data.outline_md || "");
      renderDecisions(dcBox, data.decisions || {});
    } catch (err) {
      if (chBox) chBox.innerHTML = renderErrorCard(err);
      if (olBox) olBox.innerHTML = renderErrorCard(err);
      if (dcBox) dcBox.innerHTML = renderErrorCard(err);
    }
  }
  function planConsistencyNotice(consistency) {
    if (!consistency || !consistency.checked) return "";
    if (consistency.stale) {
      return '<p class="alert error">续写起点已经变化。请回到创作工作台重新生成大纲，再继续使用章节计划。</p>';
    }
    if (consistency.metadata_missing) {
      return '<p class="alert info">大纲状态需要确认。请回到创作工作台重新生成大纲后再继续。</p>';
    }
    return "";
  }
  function renderPlanSummary(box, data) {
    if (!box) return;
    const plan = data.plan || {};
    const drafts = data.draft_chapters || [];
    const targetRaw = safeOptionalCount(plan.target_chapters);
    const planRows = Array.isArray(plan.chapters) ? plan.chapters.filter(function (item) { return item && typeof item === "object" && !Array.isArray(item); }) : [];
    const target = targetRaw == null ? (planRows.length || null) : targetRaw;
    // iter 053a: outline↔start-point staleness warning (audit A5).
    const outlineWarn = planConsistencyNotice(data.outline_consistency);
    box.innerHTML =
      (plan.start_chapter_id ? '<span class="badge no-dot plan-anchor">续写起点已记录</span>' : "") +
      '<span class="badge no-dot">已写 ' + safePublicCount(drafts.length) + ' 章' + (target == null ? "" : ' · 计划 ' + target + ' 章') + '</span>' +
      outlineWarn;
    const anchor = box.querySelector(".plan-anchor");
    if (!anchor || typeof plan.start_chapter_id !== "string") return;
    fetchJson(wsUrl("/manifest")).then(function (data) {
      if (!anchor.isConnected || !Array.isArray(data.chapters)) return;
      const index = data.chapters.findIndex((chapter) => chapter && chapter.chapter_id === plan.start_chapter_id);
      if (index < 0) return;
      const title = data.chapters[index].title;
      anchor.textContent = "续写起点 · " + (typeof title === "string" && title.trim() ? title.trim() : "原文章节 " + (index + 1));
    }).catch(function () { /* A missing title must not block plan editing. */ });
  }
  // Legacy saved plans may have zero-padded chapter numbers. Only normalized
  // integers can reach links, editable chapter keys or the chapter picker.
  function planChapterNumber(item) {
    let number = item && item.chapter_no;
    if (typeof number === "string" && /^\d{1,4}$/.test(number)) number = Number(number);
    return Number.isSafeInteger(number) && number > 0 && number <= 9999 ? number : 0;
  }
  let planPageData = null;
  function renderPlanChapters(box, plan, draftChapters, draftVerdicts) {
    if (!box) return;
    const chapters = Array.isArray(plan && plan.chapters) ? plan.chapters.filter(planChapterNumber) : [];
    const arc = typeof (plan && plan.overall_arc) === "string" ? plan.overall_arc.slice(0, 4000) : "";
    if (!chapters.length) {
      box.innerHTML = emptyState("还没有章节计划", "完成大纲后，可以在创作工作台为各章安排情节。",
        '<a class="btn btn-secondary" href="' + wsHref("/workbench") + '">前往创作工作台</a>');
      return;
    }
    const draftArr = Array.isArray(draftChapters) ? draftChapters : [];
    const draftSet = new Set(draftArr.map((n) => Number(n)));
    const first = chapters.find(ch => !draftSet.has(planChapterNumber(ch))) || chapters[0];
    const arcHtml = arc
      ? '<div class="plan-arc"><h2>整体走向</h2><p>' + escapeHtml(arc) + '</p></div>'
      : '';
    const jump = chapters.length > 1
      ? '<label class="plan-jump">跳至章节<select id="plan-jump"><option value="">选择章节</option>' +
        chapters.map(c => '<option value="' + planChapterNumber(c) + '">第 ' + planChapterNumber(c) + ' 章 ' +
          escapeHtml(typeof c.title === "string" ? c.title.slice(0, 48) : "") + '</option>').join("") + '</select></label>'
      : '';
    const cards = chapters.map(function (c) {
      const no = planChapterNumber(c);
      const written = draftSet.has(no);
      const verdict = draftVerdicts && draftVerdicts[String(no)];
      const head =
        '<summary class="card-header"><span class="plan-title"><small>第 ' + no + ' 章</small>' +
        escapeHtml(typeof c.title === "string" && c.title.trim() ? c.title.slice(0, 160) : "未命名章节") + '</span>' +
        '<span class="cluster">' +
        (written ? '<span class="badge ready">已写</span>' : '<span class="badge no-dot">未写</span>') +
        (written && verdict ? '<span class="chapter-verdict">评审记录 ' + verdictBadge(verdict) + '</span>' : '') +
        '</span></summary>';
      const events = (Array.isArray(c.key_events) ? c.key_events.filter(function (item) { return typeof item === "string"; }) : []).map(function (e) {
        return '<li>' + escapeHtml(e) + '</li>';
      }).join("");
      const rels = (Array.isArray(c.relationships_in_play) ? c.relationships_in_play.filter(function (item) { return typeof item === "string"; }) : []).map(function (r) {
        return '<span class="badge no-dot">' + escapeHtml(r) + '</span>';
      }).join(" ");
      const body =
        '<div class="card-body"><dl class="plan-notes">' +
        (c.plot_purpose ? '<dt>本章作用</dt><dd>' + escapeHtml(c.plot_purpose) + '</dd>' : '') +
        (c.opening_scene ? '<dt>开场</dt><dd>' + escapeHtml(c.opening_scene) + '</dd>' : '') +
        (events ? '<dt>关键事件</dt><dd><ol>' + events + '</ol></dd>' : '') +
        (rels ? '<dt>涉及关系</dt><dd class="cluster">' + rels + '</dd>' : '') +
        (c.ending_hook ? '<dt>结尾</dt><dd>' + escapeHtml(c.ending_hook) + '</dd>' : '') +
        (c.target_chinese_chars ? '<dt>目标字数</dt><dd>' + escapeHtml(String(c.target_chinese_chars)) + '</dd>' : '') +
        '</dl><div class="form-actions">' +
        (written ? '<a class="btn btn-ghost" href="' + wsHref("/chapter/" + no) + '">阅读正文</a>' : '') +
        '<button type="button" class="btn btn-secondary" data-plan-page-edit="' + no + '">编辑章节计划</button></div>' +
        '</div>';
      return '<details class="card plan-entry" data-plan-chapter="' + no + '"' + (c === first ? ' open' : '') + '>' + head + body + '</details>';
    }).join("");
    box.innerHTML = arcHtml + jump + cards;
    const select = document.getElementById("plan-jump");
    if (select) select.addEventListener("change", function () {
      const number = Number(select.value);
      const section = box.querySelector('[data-plan-chapter="' + number + '"]');
      if (!section) return;
      section.open = true;
      section.querySelector("summary").focus();
      section.scrollIntoView({ block: "start" });
      select.value = "";
    });
    box.querySelectorAll("[data-plan-page-edit]").forEach(function (button) {
      button.addEventListener("click", function () { openPlanPageEditor(Number(button.dataset.planPageEdit), button); });
    });
  }
  function focusPlanEditButton(chapterNo) {
    setTimeout(function () {
      const target = document.querySelector('[data-plan-page-edit="' + chapterNo + '"]');
      if (target) {
        target.closest("details").open = true;
        target.focus();
      }
    }, 0);
  }
  function openPlanPageEditor(chapterNo, trigger) {
    const box = document.querySelector('[data-plan-pane="chapters"]');
    const chapters = Array.isArray(planPageData && planPageData.plan && planPageData.plan.chapters)
      ? planPageData.plan.chapters : [];
    const chapter = chapters.find(function (item) { return planChapterNumber(item) === chapterNo; });
    if (!box || !chapter) return;
    function value(id) { const el = document.getElementById(id); return el ? el.value.trim() : ""; }
    function listValue(id) { return value(id).split("\n").map(function (item) { return item.trim(); }).filter(Boolean); }
    box.innerHTML =
      '<form id="plan-page-editor" class="card plan-page-editor" aria-busy="false">' +
      '<div class="card-header"><div><h2 id="plan-page-editor-title" tabindex="-1">编辑第 ' + chapterNo + ' 章计划</h2></div></div>' +
      '<div class="card-body form-grid">' +
      '<div class="field"><label for="plan-page-title">章节标题</label><input id="plan-page-title" value="' + escapeHtml(chapter.title || "") + '"></div>' +
      '<div class="field"><label for="plan-page-opening">开场场景</label><textarea id="plan-page-opening" rows="3">' + escapeHtml(chapter.opening_scene || "") + '</textarea></div>' +
      '<div class="field"><label for="plan-page-events">核心事件（每行一项，共 2-7 项）</label><textarea id="plan-page-events" rows="5">' + escapeHtml((Array.isArray(chapter.key_events) ? chapter.key_events : []).join("\n")) + '</textarea></div>' +
      '<div class="field"><label for="plan-page-relations">重点关系（每行一项，可留空）</label><textarea id="plan-page-relations" rows="4">' + escapeHtml((Array.isArray(chapter.relationships_in_play) ? chapter.relationships_in_play : []).filter(function (item) { return typeof item === "string"; }).join("\n")) + '</textarea></div>' +
      '<div class="field"><label for="plan-page-hook">结尾承接</label><textarea id="plan-page-hook" rows="3">' + escapeHtml(chapter.ending_hook || "") + '</textarea></div>' +
      '<div class="field"><label for="plan-page-target">目标字数（2500-6000）</label><input id="plan-page-target" type="number" min="2500" max="6000" step="100" value="' + Number(chapter.target_chinese_chars || 4000) + '"></div>' +
      '<div class="field"><label for="plan-page-purpose">本章作用</label><textarea id="plan-page-purpose" rows="3">' + escapeHtml(chapter.plot_purpose || "") + '</textarea></div>' +
      '<div id="plan-page-error" role="status" aria-live="polite"></div>' +
      '<p class="muted">如果本章已有正文，保存后相关内容检查状态可能需要更新。</p>' +
      '<div class="form-actions"><button type="button" class="btn btn-ghost" id="plan-page-cancel">取消编辑</button><button type="submit" class="btn btn-primary" id="plan-page-save">保存章节计划</button></div>' +
      '</div></form>';
    const form = document.getElementById("plan-page-editor");
    let unregisterDirty = null;
    document.getElementById("plan-page-editor-title").focus();
    form.addEventListener("input", function () { form.dataset.dirty = "1"; });
    document.getElementById("plan-page-cancel").addEventListener("click", function () {
      if (unregisterDirty) unregisterDirty();
      renderPlanChapters(box, planPageData.plan || {}, planPageData.draft_chapters || [], planPageData.draft_verdicts || {});
      focusPlanEditButton(chapterNo);
    });
    async function savePlanPage() {
      const fields = {
        title: value("plan-page-title"), opening_scene: value("plan-page-opening"),
        key_events: listValue("plan-page-events"), relationships_in_play: listValue("plan-page-relations"),
        ending_hook: value("plan-page-hook"), target_chinese_chars: Number(value("plan-page-target")),
        plot_purpose: value("plan-page-purpose"),
      };
      const errorBox = document.getElementById("plan-page-error");
      if (!fields.title || !fields.opening_scene || !fields.ending_hook || !fields.plot_purpose || fields.key_events.length < 2 || fields.key_events.length > 7 || fields.target_chinese_chars < 2500 || fields.target_chinese_chars > 6000) {
        errorBox.innerHTML = '<div class="alert warn">请完整填写标题、开场、结尾承接和章节作用；核心事件需 2-7 项，目标字数需在 2500-6000 之间。</div>';
        return false;
      }
      setFormSubmitBusy(form, true, "正在保存");
      try {
        const submitted = captureEditSnapshot(form);
        const result = await putJson(wsUrl("/chapter-plan/" + chapterNo), { fields: fields });
        if (!acknowledgeEditSnapshot(submitted)) { setFormSubmitBusy(form, false); return false; }
        form.dataset.dirty = "0";
        if (unregisterDirty) unregisterDirty();
        const invalidated = Array.isArray(result.written_chapters_invalidated) ? result.written_chapters_invalidated : [];
        showToast(invalidated.length ? "章节计划已保存；相关内容检查状态需要更新" : "章节计划已保存", "info");
        await loadPlanPage();
        focusPlanEditButton(chapterNo);
        return true;
      } catch (err) {
        errorBox.innerHTML = publicLoadError("章节计划没有保存成功", "输入内容仍保留，请检查后重试。", "");
        setFormSubmitBusy(form, false);
        return false;
      }
    }
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      await savePlanPage();
    });
    unregisterDirty = registerDirtyEditor("plan-page", {
      label: "章节计划",
      isDirty: function () { return form.isConnected && form.dataset.dirty === "1"; },
      save: savePlanPage,
      discard: function () { form.dataset.dirty = "0"; },
      focus: function () {
        if (!form.isConnected) return;
        if (box.hidden) document.querySelector('.tab[data-tab="chapters"]').click();
        document.getElementById("plan-page-title").focus();
      },
    });
  }
  function renderOutlineMarkdown(box, md) {
    if (!box) return;
    if (!md || !md.trim()) {
      box.innerHTML = '<div class="empty-state"><h3>暂无可查看的大纲</h3><p class="muted">请回到创作工作台检查大纲准备状态。</p><a class="btn btn-secondary" href="' + wsHref('/workbench') + '">前往创作工作台</a></div>';
      return;
    }
    box.innerHTML = '<div class="card"><div class="card-body reading-body">' + _mdToHtml(md) + '</div></div>';
  }
  function _mdToHtml(md) {
    const lines = md.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let inList = false;
    function closeList() { if (inList) { out.push("</ul>"); inList = false; } }
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].replace(/\s+$/, "");
      if (!line.trim()) { closeList(); continue; }
      let m = /^(#{1,3})\s+(.*)$/.exec(line);
      if (m) {
        closeList();
        const level = m[1].length;
        out.push("<h" + level + ">" + escapeHtml(m[2]) + "</h" + level + ">");
        continue;
      }
      m = /^\-\s+(.*)$/.exec(line);
      if (m) {
        if (!inList) { out.push("<ul>"); inList = true; }
        out.push("<li>" + escapeHtml(m[1]) + "</li>");
        continue;
      }
      closeList();
      out.push("<p>" + escapeHtml(line) + "</p>");
    }
    closeList();
    return out.join("");
  }
  function renderDecisions(box, decisions) {
    if (!box) return;
    const votes = Array.isArray(decisions && decisions.votes) ? decisions.votes.filter(function (item) { return item && typeof item === "object" && !Array.isArray(item); }) : [];
    if (!votes.length) {
      box.innerHTML = '<p class="muted">尚无创作讨论记录。</p>';
      return;
    }
    const head =
      '<div class="alert info" style="margin-bottom:16px">' +
      '<strong>主题：</strong>' + escapeHtml(typeof decisions.topic === "string" ? decisions.topic.slice(0, 240) : "未命名") +
      '　·　<strong>讨论片段：</strong>' + escapeHtml(String(safePublicCount(decisions.transcript_items))) +
      '</div>';
    const cards = votes.map(function (v) {
      const fors = (Array.isArray(v["for"]) ? v["for"].filter(function (item) { return typeof item === "string"; }) : []).join("；") || "—";
      const againsts = (Array.isArray(v.against) ? v.against.filter(function (item) { return typeof item === "string"; }) : []).join("；") || "—";
      const agentRows = Array.isArray(v.agent_votes) ? v.agent_votes.filter(function (item) { return item && typeof item === "object" && !Array.isArray(item); }) : [];
      const agents = agentRows.map(function (a, index) {
        return '<li><strong>参与角色 ' + (index + 1) + '</strong> · ' +
          escapeHtml(a.position || "—") + '：' + escapeHtml(a.reason || "—") + '</li>';
      }).join("");
      return (
        '<div class="card" style="margin-bottom:12px">' +
        '<div class="card-header"><h3>' + escapeHtml(v.question || "(无问题)") + '</h3></div>' +
        '<div class="card-body">' +
        '<p><strong>裁决：</strong>' + escapeHtml(v.result || "—") + '</p>' +
        '<p><strong>支持：</strong>' + escapeHtml(fors) + '</p>' +
        '<p><strong>反对：</strong>' + escapeHtml(againsts) + '</p>' +
        (agents ? '<details><summary class="muted">参与角色（' + agentRows.length + '）</summary><ul>' + agents + '</ul></details>' : '') +
        '</div></div>'
      );
    }).join("");
    box.innerHTML = head + cards;
  }
