  // ===== page: continue (start-point + plan + write-book cockpit) =========
  let readinessTimer = null;
  let readinessRequestSeq = 0;
  let writeBookJobRunning = false;

  async function initContinue() {
    bindCtaActions();
    bindStartPoint();
    bindPlan();
    bindWriteBook();
    await populateStartPointSelect();
    await refreshReadiness();
    await refreshRecentJobsSidebar();
  }
  // iter 048b: four-stage workbench. Each stage fires its step job and the
  // next card is gated on the previous stage's artifact (GET /workbench).
  async function initWorkbench() {
    bindCtaActions();
    bindStageDisclosures();
    bindWriteRequestLimit(document.getElementById("write-book-form"));
    // iter068 (Cluster A): an existing book (has_start_point) must rebuild its
    // continuation base — NOT run greenfield onboarding. The stage ① job, and
    // the require_start_point gate on plan-chapters / write-book, all follow
    // lastWorkbenchStatus.has_start_point so the workbench never silently
    // bypasses the start-point consistency gate for a real continuation.
    const isGreenfield = function () {
      return !!(lastWorkbenchStatus && lastWorkbenchStatus.creation_mode === "greenfield");
    };
    bindWorkbenchStage("prepare-form", "prepare-submit", "prepare-status",
      function () { return isGreenfield() ? "prepare-greenfield" : "rebuild-for-start"; },
      function (form) {
        const limit = isGreenfield() ? NOVEL_STAGE_LIMITS["prepare-greenfield"] : NOVEL_STAGE_LIMITS["rebuild-for-start"];
        // rebuild = 补齐底座（reextract 默认 false，只补缺口）；greenfield = 强制重提。
        return Object.assign(isGreenfield() ? { force: true } : { window: 10 }, limit, { budget_cny: Number(form.elements.budget_cny.value) });
      });
    bindWorkbenchStage("outline-form", "outline-submit", "outline-status", "debate", function (form) {
      return Object.assign({}, NOVEL_STAGE_LIMITS.debate, { budget_cny: Number(form.elements.budget_cny.value) });
    });
    bindWorkbenchStage("plan-chapters-form", "plan-chapters-submit", "plan-chapters-status", "plan-chapters", function (form) {
      // require_start_point follows has_start_point: an existing book MUST enforce
      // the gate (else plan drifts off the real start); a greenfield premise has
      // no prior start point so it stays false.
      return Object.assign({ target_chapters: Number(form.elements.target_chapters.value || 5) }, NOVEL_STAGE_LIMITS["plan-chapters"], { budget_cny: Number(form.elements.budget_cny.value) });
    });
    bindWorkbenchStage("write-book-form", "write-book-submit", "write-book-status", "write-book", function (form) {
      return {
        chapters: Number(form.elements.chapters.value || 1),
        tier: form.elements.tier ? form.elements.tier.value || "mid" : "mid",
        budget_cny: form.elements.budget_cny ? Number(form.elements.budget_cny.value || NOVEL_STAGE_LIMITS["write-book"].budget_cny) : NOVEL_STAGE_LIMITS["write-book"].budget_cny,
        timeout_minutes: form.elements.timeout_minutes ? Number(form.elements.timeout_minutes.value || NOVEL_STAGE_LIMITS["write-book"].timeout_minutes) : NOVEL_STAGE_LIMITS["write-book"].timeout_minutes,
        max_model_requests: form.elements.max_model_requests ? Number(form.elements.max_model_requests.value || NOVEL_STAGE_LIMITS["write-book"].max_model_requests) : NOVEL_STAGE_LIMITS["write-book"].max_model_requests,
        require_plan: true,
      };
    });
    bindOutlineSave();
    bindSettingsPanel();
    await refreshWorkbench();
  }
  // iter 050 (B3): stage ① on-demand KB / entity_graph editor. Loads only
  // when the user opens the panel — no extra fetches on the refresh loop.
  let settingsPanelInvalidate = null;
  let workbenchBulkSaving = false;
  function showSettingsPanel(panel, toggle, visible) {
    panel.hidden = !visible;
    toggle.setAttribute("aria-expanded", String(visible));
    toggle.textContent = visible ? "收起设定" : "查看与编辑设定";
  }
  function focusWorkbenchField(field) {
    if (!field || !field.isConnected) return;
    const panel = field.closest("#settings-panel");
    if (panel && panel.hidden) showSettingsPanel(panel, document.getElementById("settings-toggle"), true);
    // Reveal existing controls without re-fetching or re-creating their values.
    for (let el = field.parentElement; el; el = el.parentElement) {
      if (el.tagName === "DETAILS") el.open = true;
    }
    field.focus();
  }
  function bindSettingsPanel() {
    const toggle = document.getElementById("settings-toggle");
    const panel = document.getElementById("settings-panel");
    const kbArea = document.getElementById("kb-md");
    const kbSave = document.getElementById("kb-save");
    if (!toggle || !panel || !kbArea || !kbSave) return;
    let loaded = false;
    async function loadPanelData() {
      const st = lastWorkbenchStatus;
      if (!st) return;
      const original = st.creation_mode === "greenfield";
      const hasExpansion = original || !!st.has_expansion;
      document.getElementById("expansion-panel").hidden = !hasExpansion;
      document.getElementById("expansion-regen").hidden = !original;
      document.getElementById("knowledge-panel").hidden = !st.has_kb;
      if (hasExpansion) await loadExpansionPanel();
      if (!st.has_kb) {
        await loadStyleCardPanel();
        return;
      }
      try {
        const kb = await fetchJson(wsUrl("/kb"));
        if (!kbArea.dataset.dirty && document.activeElement !== kbArea) {
          kbArea.value = kb.content || "";
        }
        loaded = true;
      } catch (err) {
        kbArea.placeholder = "知识库尚未生成；请检查当前步骤后重试。";
      }
      await renderEntityPanel();
      await loadStyleCardPanel();
    }
    // iter 050d (M-2): re-running stage ① regenerates KB + entity_graph —
    // an open panel must reload, or its relationship indices and content go
    // stale and a save would hit the wrong object (server echo-check is the
    // backstop; this keeps the UI honest proactively).
    settingsPanelInvalidate = function () {
      loaded = false;
      if (!panel.hidden) loadPanelData();
    };
    toggle.addEventListener("click", async function () {
      showSettingsPanel(panel, toggle, panel.hidden);
      if (panel.hidden || loaded) return;
      await loadPanelData();
    });
    bindExpansionPanel();
    bindStyleCardPanel();
    kbArea.addEventListener("input", function () { kbArea.dataset.dirty = "1"; });
    kbSave.addEventListener("click", async function () {
      if (!kbArea.value.trim()) {
        showToast("知识库不能为空", "error");
        return;
      }
      kbSave.disabled = true;
      try {
        const submitted = captureEditSnapshot(kbArea);
        await putJson(wsUrl("/kb"), { content: kbArea.value });
        if (!acknowledgeEditSnapshot(submitted)) return;
        showToast("知识库已保存；下游大纲 / 细纲将提示重新生成", "info");
        if (!workbenchBulkSaving) await refreshWorkbench();
      } catch (err) {
        showToast("保存失败：" + errTitle(err), "error");
      } finally {
        kbSave.disabled = false;
      }
    });
    registerDirtyEditor("workbench-kb", {
      label: "作品知识库",
      isDirty: function () { return kbArea.isConnected && kbArea.dataset.dirty === "1"; },
      save: function () { return clickAndAwaitClean(kbSave, function () { return kbArea.dataset.dirty === "1"; }); },
      discard: function () { delete kbArea.dataset.dirty; },
      focus: function () { focusWorkbenchField(kbArea); },
    });
  }
  // iter 051a: stage ① structured premise-expansion editor. Field ids map
  // 1:1 onto PremiseExpansion schema fields; list fields are one-per-line
  // textareas (same convention as the entity key_facts editor).
  const EXPANSION_FIELDS = [
    { id: "exp-genre-tone", key: "genre_tone", list: false },
    { id: "exp-protagonist", key: "protagonist", list: false },
    { id: "exp-world-notes", key: "world_notes", list: true },
    { id: "exp-central-conflict", key: "central_conflict", list: false },
    { id: "exp-ending-anchor", key: "ending_anchor", list: false },
    { id: "exp-arc-hints", key: "arc_hints", list: true },
  ];
  function expansionEls() {
    const els = {};
    for (const f of EXPANSION_FIELDS) {
      els[f.key] = document.getElementById(f.id);
      if (!els[f.key]) return null;
    }
    return els;
  }
  // Only a successful, explicitly requested replacement may acknowledge an
  // earlier edit. Text entered during the job or the follow-up read survives.
  function replacementSnapshot(els) {
    return new Map(Object.values(els).map(el => [el, el.value]));
  }
  function fillSetting(el, value, replacement) {
    if (replacement) {
      if (replacement.get(el) !== el.value) return;
    } else if (el.dataset.dirty || document.activeElement === el) return;
    el.value = value;
    delete el.dataset.dirty;
  }
  async function loadExpansionPanel(replacement) {
    const els = expansionEls();
    const emptyHint = document.getElementById("expansion-empty");
    if (!els) return;
    let data = null;
    try {
      data = await fetchJson(wsUrl("/premise-expansion"));
    } catch (err) {
      if (emptyHint) emptyHint.hidden = false;
      return;
    }
    if (!isPlainObject(data?.fields)) return;
    if (emptyHint) emptyHint.hidden = true;
    const fields = data.fields;
    for (const f of EXPANSION_FIELDS) {
      const el = els[f.key];
      const value = fields[f.key];
      fillSetting(el, f.list ? ((value || []).join("\n")) : (value || ""), replacement);
    }
    // iter 053: 扩写重试后仍有空字段 → 建议补全提示（052 实测 shudian052
    // genre_tone/world_notes/central_conflict 空着落盘、靠 personas 兜底）。
    const incomplete = (data && data._incomplete_fields) || [];
    const statusBox = document.getElementById("expansion-status");
    if (statusBox && incomplete.length) {
      statusBox.innerHTML =
        '<div class="alert warn" data-incomplete-hint="1">扩写稿有未补全字段：' +
        escapeHtml(incomplete.join("、")) +
        '。建议手工补全后保存，或点「重新扩写」。</div>';
    } else if (statusBox && statusBox.querySelector('[data-incomplete-hint]')) {
      // 铁律⑨ B-L5：补全后摘牌（只清自己的提示，不动保存 toast）。
      statusBox.innerHTML = '';
    }
  }
  function bindExpansionPanel() {
    const els = expansionEls();
    const save = document.getElementById("expansion-save");
    const regen = document.getElementById("expansion-regen");
    const box = document.getElementById("expansion-status");
    if (!els || !save || !regen) return;
    for (const f of EXPANSION_FIELDS) {
      els[f.key].addEventListener("input", function () { els[f.key].dataset.dirty = "1"; });
    }
    save.addEventListener("click", async function () {
      const fields = {};
      for (const f of EXPANSION_FIELDS) {
        const raw = els[f.key].value;
        fields[f.key] = f.list
          ? raw.split("\n").map(function (s) { return s.trim(); }).filter(function (s) { return s; })
          : raw.trim();
      }
      const hasContent = EXPANSION_FIELDS.some(function (f) {
        return f.list ? fields[f.key].length : fields[f.key];
      });
      if (!hasContent) {
        showToast("扩写稿不能全空", "error");
        return;
      }
      save.disabled = true;
      try {
        const submitted = captureEditSnapshot(els[EXPANSION_FIELDS[0].key], EXPANSION_FIELDS.map(function (f) { return els[f.key]; }));
        await putJson(wsUrl("/premise-expansion"), { fields: fields });
        if (!acknowledgeEditSnapshot(submitted)) return;
        showToast("扩写稿已保存；需重新生成作品知识与角色设定才会生效", "info");
        if (!workbenchBulkSaving) await refreshWorkbench();
      } catch (err) {
        showToast("保存失败：" + errTitle(err), "error");
      } finally {
        save.disabled = false;
      }
    });
    regen.addEventListener("click", async function () {
      if (!await confirmPaidAction({
        title: "确认重新扩写",
        action: "将重新生成立意扩写稿，并覆盖当前扩写稿（包括手工修改）。",
        scope: paidLimitScope("扩写稿 1 份", NOVEL_STAGE_LIMITS["expand-premise"]),
        preservation: "作品其它内容会保留；开始后可在任务记录中查看进度或请求取消。",
      })) return;
      setControlBusy(regen, true, "处理中");
      const replacement = replacementSnapshot(els);
      if (box) box.innerHTML = '<div class="alert info">正在重新扩写…</div>';
      try {
        const data = await postModelRun(wsUrl("/run"), {
          step: "expand-premise",
          params: Object.assign({ force: true }, NOVEL_STAGE_LIMITS["expand-premise"]),
        });
        setWorkbenchMutationLock(true);
        renderWorkbenchHydration("running", { job_id: data.job_id, step: "expand-premise", status: "pending" });
        await pollJob(data.job_id, box, regen, async function (job) {
          if (job.status === "succeeded") await loadExpansionPanel(replacement);
          await refreshWorkbench();
        });
      } catch (err) {
        workbenchRunError(box, err);
        setControlBusy(regen, false);
      }
    });
    registerDirtyEditor("workbench-expansion", {
      label: "立意扩写稿",
      isDirty: function () { return EXPANSION_FIELDS.some(function (f) { return els[f.key].isConnected && els[f.key].dataset.dirty === "1"; }); },
      save: function () { return clickAndAwaitClean(save, function () { return EXPANSION_FIELDS.some(function (f) { return els[f.key].dataset.dirty === "1"; }); }); },
      discard: function () { EXPANSION_FIELDS.forEach(function (f) { delete els[f.key].dataset.dirty; }); },
      focus: function () { focusWorkbenchField(els[EXPANSION_FIELDS[0].key]); },
    });
  }
  // iter 056: 作家风格卡面板（仅 premise 自创书；list 字段单 textarea 每行一条，
  // 同 expansion 约定）。提取走 pollJob，与「重新扩写」同构。
  const STYLE_FIELDS = [
    { id: "style-name", key: "name", list: false },
    { id: "style-category", key: "category", list: false },
    { id: "style-rhythm", key: "rhythm", list: false },
    { id: "style-sentence", key: "sentence", list: false },
    { id: "style-diction", key: "diction", list: false },
    { id: "style-imagery", key: "imagery", list: false },
    { id: "style-dialogue", key: "dialogue", list: false },
    { id: "style-subtext", key: "subtext", list: false },
    { id: "style-narration", key: "narration", list: false },
    { id: "style-signatures", key: "signatures", list: true },
    { id: "style-taboo", key: "taboo", list: true },
  ];
  function styleEls() {
    const els = {};
    for (const f of STYLE_FIELDS) {
      els[f.key] = document.getElementById(f.id);
      if (!els[f.key]) return null;
    }
    return els;
  }
  async function renderPresetGrid() {
    const grid = document.getElementById("style-preset-grid");
    if (!grid) return;
    let presets = [];
    try { presets = (await fetchJson(wsUrl("/style-presets"))).presets || []; } catch (err) { return; }
    let activeId = "";
    try { activeId = (await fetchJson(wsUrl("/writer-style"))).preset_id || ""; } catch (err) {}
    grid.innerHTML = presets.map(function (p) {
      const c = p.card || {};
      const active = p.id === activeId;
      return '<article class="card style-preset-card' + (active ? ' active' : '') + '">' +
        '<div class="card-body"><h4>' + escapeHtml(c.name || "") + '</h4>' +
        '<div><span class="badge no-dot">' + escapeHtml(c.category || "") + '</span>' +
        (active ? ' <span class="badge">使用中</span>' : '') + '</div>' +
        '<p class="muted">' + escapeHtml((c.rhythm || "").slice(0, 38)) + '</p></div>' +
        '<div class="card-footer"><button type="button" class="btn btn-ghost btn-sm" data-style-activate="' +
        escapeHtml(p.id) + '"' + (active ? " disabled" : "") + '>' + (active ? "已使用" : "用这张") + '</button></div>' +
        '</article>';
    }).join("");
  }
  async function loadStyleCardPanel(replacement) {
    const fold = document.getElementById("style-card-fold");
    if (!fold) return;
    const mode = lastWorkbenchStatus?.creation_mode;
    if (!["greenfield", "continuation"].includes(mode)) return;
    const body = document.getElementById("style-card-body");
    if (mode === "continuation") {
      // 续写书：给 empty-state 占位，避免「功能去哪了」的疑惑（前端审查 P2-F）
      fold.hidden = false;
      if (body) body.innerHTML = '<div class="empty-state">风格卡仅用于自创书<p class="muted">续写作品文风以原著为准。</p></div>';
      return;
    }
    fold.hidden = false;
    await renderPresetGrid();
    const els = styleEls();
    const empty = document.getElementById("style-card-empty");
    if (!els) return;
    let data = null;
    try { data = await fetchJson(wsUrl("/writer-style")); } catch (err) { if (empty) empty.hidden = false; return; }
    if (!isPlainObject(data?.fields)) return;
    if (empty) empty.hidden = true;
    const fields = data.fields;
    for (const f of STYLE_FIELDS) {
      const el = els[f.key];
      const v = fields[f.key];
      fillSetting(el, f.list ? ((v || []).join("\n")) : (v || ""), replacement);
    }
    const box = document.getElementById("style-card-status");
    const scrubbed = (data && data._scrubbed_fields) || [];
    if (box && scrubbed.length) {
      box.innerHTML = '<div class="alert warn">提取时检测到与样本重合的片段已自动剥离：' +
        escapeHtml(scrubbed.join("、")) + '。可手工补写后保存。</div>';
    } else if (box) { box.innerHTML = ""; }
  }
  function bindStyleCardPanel() {
    const els = styleEls();
    if (!els) return;
    const grid = document.getElementById("style-preset-grid");
    const save = document.getElementById("style-save");
    const extractBtn = document.getElementById("style-extract-btn");
    for (const f of STYLE_FIELDS) {
      els[f.key].addEventListener("input", function () { els[f.key].dataset.dirty = "1"; });
    }
    if (grid) grid.addEventListener("click", async function (ev) {
      const btn = ev.target.closest("[data-style-activate]");
      if (!btn) return;
      if (Object.values(els).some(el => el.dataset.dirty)) {
        showToast("风格卡有尚未保存的修改，请先保存再切换。", "warn");
        return;
      }
      const pid = btn.getAttribute("data-style-activate");
      const replacement = replacementSnapshot(els);
      btn.disabled = true;
      try {
        await postJson(wsUrl("/writer-style/activate"), { preset_id: pid });
        showToast("已应用风格卡；下一章写作时生效", "info");
        await loadStyleCardPanel(replacement);
      } catch (err) {
        showToast("应用失败：" + errTitle(err), "error");
        btn.disabled = false;
      }
    });
    if (save) save.addEventListener("click", async function () {
      const fields = {};
      for (const f of STYLE_FIELDS) {
        const raw = els[f.key].value;
        fields[f.key] = f.list
          ? raw.split("\n").map(function (s) { return s.trim(); }).filter(function (s) { return s; })
          : raw.trim();
      }
      const hasContent = STYLE_FIELDS.some(function (f) { return f.list ? fields[f.key].length : fields[f.key]; });
      if (!hasContent) { showToast("风格卡不能全空", "error"); return; }
      save.disabled = true;
      try {
        const submitted = captureEditSnapshot(els[STYLE_FIELDS[0].key], STYLE_FIELDS.map(function (f) { return els[f.key]; }));
        await putJson(wsUrl("/writer-style"), { fields: fields });
        if (!acknowledgeEditSnapshot(submitted)) return;
        showToast("风格卡已保存；下一章写作时生效", "info");
        await renderPresetGrid();
      } catch (err) {
        showToast("保存失败：" + errTitle(err), "error");
      } finally { save.disabled = false; }
    });
    if (extractBtn) extractBtn.addEventListener("click", async function () {
      const textEl = document.getElementById("style-sample-text");
      const fileEl = document.getElementById("style-sample-file");
      const box = document.getElementById("style-extract-status");
      const fd = new FormData();
      if (fileEl && fileEl.files && fileEl.files[0]) fd.append("sample", fileEl.files[0]);
      if (textEl && textEl.value.trim()) fd.append("text", textEl.value);
      if (!fd.has("sample") && !fd.has("text")) { showToast("请粘贴样本或选择文件", "error"); return; }
      if (!await confirmPaidAction({
        title: "确认提取写作风格",
        action: "将从你提供的样本中提取写作风格，并替换当前风格卡（包括手工修改）。",
        scope: paidLimitScope("风格卡 1 份", { max_model_requests: 2, budget_cny: 2, timeout_minutes: 15 }),
        preservation: "样本文本不会覆盖作品正文；开始后可在任务记录中查看进度。",
      })) return;
      setControlBusy(extractBtn, true, "处理中");
      const replacement = replacementSnapshot(els);
      if (box) box.innerHTML = '<div class="alert info">正在提取风格特征…</div>';
      try {
        const resp = await fetch(wsUrl("/writer-style/extract"), {
          method: "POST",
          headers: { "X-Model-Action-Intent": "extract-style-v1" },
          body: fd,
        });
        const data = await resp.json().catch(function () { return {}; });
        if (!resp.ok) throw _httpError(resp, data);
        if (!data?.job_id) throw new Error("unconfirmed_job");
        setWorkbenchMutationLock(true);
        renderWorkbenchHydration("running", { job_id: data.job_id, step: "extract-style", status: "pending" });
        await pollJob(data.job_id, box, extractBtn, async function (job) {
          if (job.status === "succeeded") {
            await loadStyleCardPanel(replacement);
            showToast("已提取风格卡；可微调后保存", "info");
          }
          await refreshWorkbench();
        });
      } catch (err) {
        workbenchRunError(box, modelSubmissionError(err));
        setControlBusy(extractBtn, false);
      }
    });
    registerDirtyEditor("workbench-style", {
      label: "作家风格卡",
      isDirty: function () { return STYLE_FIELDS.some(function (f) { return els[f.key].isConnected && els[f.key].dataset.dirty === "1"; }); },
      save: function () { return clickAndAwaitClean(save, function () { return STYLE_FIELDS.some(function (f) { return els[f.key].dataset.dirty === "1"; }); }); },
      discard: function () { STYLE_FIELDS.forEach(function (f) { delete els[f.key].dataset.dirty; }); },
      focus: function () { focusWorkbenchField(els[STYLE_FIELDS[0].key]); },
    });
  }
  let entityRequest = 0;
  async function renderEntityPanel() {
    const box = document.getElementById("entity-panel");
    if (!box) return;
    const request = ++entityRequest;
    let graph;
    try {
      graph = await fetchJson(wsUrl("/entity-graph"));
      if (!isPlainObject(graph)) throw new Error("invalid_graph");
    } catch (err) {
      if (request !== entityRequest) return;
      if (box.querySelector("input,textarea")) showToast("人物和关系未能刷新，当前输入已保留。", "warn");
      else box.innerHTML = '<p class="muted">人物和关系暂时无法读取。</p>';
      return;
    }
    if (request !== entityRequest) return;
    if (box.querySelector('[data-dirty="1"]') || box.contains(document.activeElement)) {
      showToast("已保留正在编辑的人物和关系。请保存后刷新，核对最新设定。", "warn");
      return;
    }
    const entities = (Array.isArray(graph.entities) ? graph.entities : []).filter(function (e) {
      return isPlainObject(e) && typeof e.id === "string" && e.id;
    });
    const rels = (Array.isArray(graph.relationships) ? graph.relationships : []).filter(isPlainObject);
    const entityNames = Object.create(null);
    entities.forEach(function (e) { entityNames[e.id] = typeof e.name === "string" && e.name ? e.name : "未命名人物"; });
    let html = '<div class="field"><label>实体（名称 / 核心事实 / 描写可编辑）</label></div>';
    entities.forEach(function (e, i) {
      const facts = (Array.isArray(e.key_facts) ? e.key_facts : []).filter(function (fact) { return typeof fact === "string"; }).join("\n");
      html += '<div class="card" style="margin-bottom:8px"><div class="card-body">' +
        '<div class="field"><label for="ent-name-' + i + '">名称</label>' +
        '<input type="text" id="ent-name-' + i + '" value="' + escapeHtml(typeof e.name === "string" ? e.name : "") + '"></div>' +
        '<div class="field"><label for="ent-facts-' + i + '">核心事实（每行一条）</label>' +
        '<textarea id="ent-facts-' + i + '" rows="3">' + escapeHtml(facts) + '</textarea></div>' +
        '<div class="field"><label for="ent-desc-' + i + '">描写</label>' +
        '<textarea id="ent-desc-' + i + '" rows="2">' + escapeHtml(typeof e.description === "string" ? e.description : "") + '</textarea></div>' +
        '<div class="form-actions" style="justify-content:flex-end">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-entity-save="' + i + '" data-entity-id="' + escapeHtml(String(e.id)) + '">保存实体</button>' +
        '</div></div></div>';
    });
    const activeRels = [];
    rels.forEach(function (r, idx) {
      const active = (Array.isArray(r.timeline) ? r.timeline : []).find(function (t) { return isPlainObject(t) && t.active === true; });
      if (active) activeRels.push({ idx: idx, rel: r, active: active });
    });
    if (activeRels.length) {
      html += '<div class="field"><label>活跃关系（当前状态可编辑）</label></div>';
      activeRels.forEach(function (item) {
        const r = item.rel;
        const src = entityNames[String(r.src_id)] || r.src_id || "?";
        const dst = entityNames[String(r.dst_id)] || r.dst_id || "?";
        html += '<div class="field" style="margin-bottom:8px">' +
          '<label for="rel-state-' + item.idx + '">' + escapeHtml(src + " ↔ " + dst) +
          ' <span class="muted">(' + escapeHtml(String(r.relation_type || "关系")) + ')</span></label>' +
          '<div style="display:flex;gap:4px">' +
          '<input type="text" id="rel-state-' + item.idx + '" value="' + escapeHtml(typeof item.active.state === "string" ? item.active.state : "") + '" style="flex:1">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-rel-save="' + item.idx + '"' +
          ' data-src-id="' + escapeHtml(String(r.src_id || "")) + '"' +
          ' data-dst-id="' + escapeHtml(String(r.dst_id || "")) + '">保存</button>' +
          '</div></div>';
      });
    }
    Array.from(dirtyEditorRegistry.keys()).forEach(function (key) {
      if (key.startsWith("workbench-entity-") || key.startsWith("workbench-rel-")) dirtyEditorRegistry.delete(key);
    });
    box.innerHTML = html;
    box.querySelectorAll("[data-entity-save]").forEach(function (btn) {
      const i = btn.dataset.entitySave;
      const inputs = [document.getElementById("ent-name-" + i), document.getElementById("ent-facts-" + i), document.getElementById("ent-desc-" + i)];
      inputs.forEach(function (input) { input.addEventListener("input", function () { input.dataset.dirty = "1"; }); });
      btn.addEventListener("click", async function () {
        const fields = {
          name: document.getElementById("ent-name-" + i).value.trim(),
          key_facts: document.getElementById("ent-facts-" + i).value.split("\n")
            .map(function (s) { return s.trim(); }).filter(function (s) { return s; }),
          description: document.getElementById("ent-desc-" + i).value.trim(),
        };
        if (!fields.name) {
          showToast("实体名称不能为空", "error");
          return;
        }
        btn.disabled = true;
        try {
          const submitted = captureEditSnapshot(inputs[0], inputs);
          await putJson(wsUrl("/entity/" + encodeURIComponent(btn.dataset.entityId)), { fields: fields });
          if (!acknowledgeEditSnapshot(submitted)) return;
          showToast("实体已保存：" + fields.name, "info");
        } catch (err) {
          showToast("保存失败：" + errTitle(err), "error");
        } finally {
          btn.disabled = false;
        }
      });
      registerDirtyEditor("workbench-entity-" + btn.dataset.entityId, {
        label: "实体“" + (inputs[0].value || "未命名") + "”",
        isDirty: function () { return inputs.some(function (input) { return input.isConnected && input.dataset.dirty === "1"; }); },
        save: function () { return clickAndAwaitClean(btn, function () { return inputs.some(function (input) { return input.dataset.dirty === "1"; }); }); },
        discard: function () { inputs.forEach(function (input) { delete input.dataset.dirty; }); },
        focus: function () { focusWorkbenchField(inputs[0]); },
      });
    });
    box.querySelectorAll("[data-rel-save]").forEach(function (btn) {
      const input = document.getElementById("rel-state-" + btn.dataset.relSave);
      input.addEventListener("input", function () { input.dataset.dirty = "1"; });
      btn.addEventListener("click", async function () {
        const idx = btn.dataset.relSave;
        const state = document.getElementById("rel-state-" + idx).value.trim();
        if (!state) {
          showToast("关系状态不能为空", "error");
          return;
        }
        btn.disabled = true;
        try {
          // iter 050d (M-2): echo src/dst so the server can detect a
          // regenerated graph (stale index) instead of editing the wrong rel.
          const submitted = captureEditSnapshot(input);
          await putJson(wsUrl("/relationship/" + idx), {
            state: state,
            src_id: btn.dataset.srcId || "",
            dst_id: btn.dataset.dstId || "",
          });
          if (!acknowledgeEditSnapshot(submitted)) return;
          showToast("关系状态已保存", "info");
        } catch (err) {
          showToast("保存失败：" + errTitle(err), "error");
          if (err.payload && err.payload.stale_index) {
            showToast("关系数据已变化；当前输入已保留，请核对后重试", "warn");
          }
        } finally {
          btn.disabled = false;
        }
      });
      registerDirtyEditor("workbench-rel-" + btn.dataset.relSave, {
        label: "人物关系",
        isDirty: function () { return input.isConnected && input.dataset.dirty === "1"; },
        save: function () { return clickAndAwaitClean(btn, function () { return input.dataset.dirty === "1"; }); },
        discard: function () { delete input.dataset.dirty; },
        focus: function () { focusWorkbenchField(input); },
      });
    });
  }
  function bindWorkbenchStage(formId, submitId, boxId, step, paramsFn) {
    const form = document.getElementById(formId);
    if (!form) return;
    const submit = document.getElementById(submitId);
    const box = document.getElementById(boxId);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!lastWorkbenchStatus) {
        if (box) box.innerHTML = publicLoadError("状态尚未读取完成", "所有操作保持锁定，请重新读取状态后再试。", "");
        return;
      }
      // iter068 (Cluster A): step may be a function so the same form can dispatch
      // a different job by current state — stage ① runs rebuild-for-start for an
      // existing book (has_start_point) but prepare-greenfield for a greenfield
      // premise. Resolved here at submit time, after refreshWorkbench populated
      // lastWorkbenchStatus.
      const stepName = typeof step === "function" ? step() : step;
      const params = paramsFn ? paramsFn(form) : {};
      if (stepName === "write-book") {
        setFormSubmitBusy(form, true, "正在检查");
        if (box) box.innerHTML = '<div class="alert info">正在检查是否可以继续…</div>';
        let readiness;
        try {
          readiness = await fetchJson(wsUrl("/readiness?chapters=" + encodeURIComponent(params.chapters || 1) + "&resume_from=1&replan_every=0"));
        } catch (err) {
          if (box) box.innerHTML = publicLoadError("续写入口检查失败", "没有开始生成，请稍后重试检查。", "");
          setFormSubmitBusy(form, false);
          return;
        }
        setFormSubmitBusy(form, false);
        if (!readiness || (readiness.status !== "ready" && readiness.status !== "warn")) {
          const primary = readiness && readiness.primary_blocker;
          const reason = primary && typeof primary.kind === "string"
            ? readinessReasonText(primary.kind)
            : "当前还不能开始正文，请先完成页面提示的准备步骤。";
          if (box) box.innerHTML = publicLoadError("需要先完成准备", reason, "");
          return;
        }
      }
      if (!await confirmPaidAction({
        title: "确认" + stepLabel(stepName),
        action: "将开始“" + stepLabel(stepName) + "”。",
        scope: paidLimitScope("当前阶段", params),
        preservation: "已有作品内容会保留；开始后可在任务记录中查看进度或请求取消。",
      })) return;
      setFormSubmitBusy(form, true, "处理中");
      if (box) box.innerHTML = '<div class="alert info">正在启动“' + escapeHtml(stepLabel(stepName)) + "”…</div>";
      try {
        const data = await postModelRun(wsUrl("/run"), { step: stepName, params: params });
        setWorkbenchMutationLock(true);
        renderWorkbenchHydration("running", { job_id: data.job_id, step: stepName, status: "pending" });
        await pollJob(data.job_id, box, submit, async job => {
          await refreshWorkbench();
          // iter 050d (M-2): stage ① rewrites KB/entity_graph — reload the
          // settings panel if it's open so indices don't go stale. Both the
          // greenfield and rebuild-for-start variants touch those artifacts.
          if (job.status === "succeeded" && (stepName === "prepare-greenfield" || stepName === "rebuild-for-start") && settingsPanelInvalidate) settingsPanelInvalidate();
        });
      } catch (err) {
        workbenchRunError(box, err);
      } finally {
        setFormSubmitBusy(form, false);
      }
    });
  }
  function bindOutlineSave() {
    const btn = document.getElementById("outline-save");
    const area = document.getElementById("outline-md");
    if (!btn || !area) return;
    area.addEventListener("input", function () {
      area.dataset.dirty = "1";
    });
    btn.addEventListener("click", async function () {
      if (!area.value.trim()) {
        showToast("大纲不能为空", "error");
        return;
      }
      btn.disabled = true;
      try {
        const submitted = captureEditSnapshot(area);
        await putJson(wsUrl("/outline"), { outline: area.value });
        if (!acknowledgeEditSnapshot(submitted)) return;
        showToast("大纲已保存", "info");
        if (!workbenchBulkSaving) await refreshWorkbench();
      } catch (err) {
        showToast("保存失败：" + errTitle(err), "error");
      } finally {
        btn.disabled = false;
      }
    });
    registerDirtyEditor("workbench-outline", {
      label: "故事大纲",
      isDirty: function () { return area.isConnected && area.dataset.dirty === "1"; },
      save: function () { return clickAndAwaitClean(btn, function () { return area.dataset.dirty === "1"; }); },
      discard: function () { delete area.dataset.dirty; },
      focus: function () { focusWorkbenchField(area); },
    });
  }
  function setStageEnabled(id, on) {
    const el = document.getElementById(id);
    if (el) el.disabled = !on;
  }
  // Native disclosures preserve each editor's DOM identity, including edits
  // made during a save. A repeated click on the same hash must also reopen it.
  function bindStageDisclosures() {
    function reveal(hash) {
      if (!/^#stage-(prepare|outline|plan|write)-card$/.test(hash)) return;
      const section = document.getElementById(hash.slice(1));
      if (section) section.open = true;
    }
    reveal(location.hash);
    window.addEventListener("hashchange", function () { reveal(location.hash); });
    document.addEventListener("click", function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest("a[href]");
      if (link) reveal(link.getAttribute("href"));
    }, true);
  }
  function renderStepbar(st) {
    const bar = document.getElementById("workbench-stepbar");
    if (!bar) return;
    const steps = [
      { key: "prepare", label: "准备设定", target: "stage-prepare-card", done: !!st.has_kb, locked: false },
      { key: "outline", label: "生成大纲", target: "stage-outline-card", done: !!st.has_outline, locked: !st.has_kb },
      { key: "plan", label: "生成细纲", target: "stage-plan-card", done: !!st.has_plan, locked: !st.has_outline },
      { key: "write", label: "撰写正文", target: "stage-write-card", done: st.stage === "done", locked: !st.has_plan },
    ];
    const currentKey = st.stage === "start" ? "prepare" : st.stage === "done" ? "write" : st.stage;
    const hasRequestedStage = steps.some(s => location.hash === "#" + s.target);
    steps.forEach(function (s) {
      const card = document.getElementById(s.target);
      const header = card && card.querySelector(".card-header");
      if (!card || !header) return;
      const current = currentKey === s.key;
      const running = Array.isArray(st.running_stages) && st.running_stages.indexOf(s.key) >= 0;
      const needsUpdate = s.key === "prepare" && st.expansion_stale === true;
      const needsStart = s.key === "prepare" && st.stage === "start";
      const state = running ? "正在处理" : needsStart ? "先选起点" : needsUpdate ? "需要更新" : s.done ? "已完成" : s.locked ? "未开始" : "可以开始";
      if (running || (current && bar.dataset.current !== currentKey && (bar.dataset.current || !hasRequestedStage))) {
        card.open = true;
      }
      card.dataset.stageState = running ? "running" : needsUpdate ? "stale" : s.done ? "completed" : current ? "current" : s.locked ? "not-started" : "ready";
      let marker = header.querySelector(".stage-state-label");
      if (!marker) {
        marker = document.createElement("span");
        marker.className = "badge no-dot stage-state-label";
        header.appendChild(marker);
      }
      marker.textContent = state;
    });
    bar.dataset.current = currentKey;
    bar.innerHTML = steps.map(function (s, index) {
      const current = currentKey === s.key;
      const state = s.locked ? "待准备" : s.done ? "已完成" : current ? "当前阶段" : "可进入";
      const cls = "step" + (s.locked ? " locked" : s.done ? " done" : current ? " current" : "");
      const label = '<span class="stage-number" aria-hidden="true">0' + (index + 1) + '</span>' +
        '<span>' + escapeHtml(s.label) + '</span><small>' + state + '</small>';
      if (s.locked) return '<li class="' + cls + '" aria-disabled="true">' + label + '</li>';
      return '<li class="' + cls + '"' + (current ? ' aria-current="step"' : '') +
        '><a href="#' + s.target + '">' + label + '</a></li>';
    }).join("");
  }
  let recoveredWorkbenchJobId = "";
  let acknowledgedUnknownJobId = "";
  function workbenchRunError(box, err) {
    if (err.code === "submission_unknown") {
      setWorkbenchMutationLock(true);
      renderWorkbenchHydration("reconcile");
    }
    if (box) box.innerHTML = renderErrorCard(err);
  }
  function setWorkbenchMutationLock(locked) {
    document.querySelectorAll('[data-workbench-mutation],#expansion-regen,#style-extract-btn,[data-style-activate],[data-entity-save],[data-rel-save],[data-plan-edit]').forEach(function (control) {
      control.dataset.workbenchLocked = locked ? "1" : "0";
      control.disabled = !!locked;
    });
  }
  function renderWorkbenchHydration(kind, job) {
    const note = document.querySelector(".workbench-running-note");
    if (!note) return;
    note.dataset.jobId = kind === "running" && job ? job.job_id : "";
    if (kind === "error" || kind === "reconcile") lastWorkbenchStatus = null;
    if (kind === "loading") {
      note.innerHTML = '<span class="muted">正在读取作品与任务状态…</span>';
    } else if (kind === "error") {
      note.innerHTML = '<div class="alert error">状态读取失败，所有修改操作已锁定。<button type="button" class="btn btn-secondary btn-sm" id="workbench-retry">重新读取</button></div>';
      const retry = document.getElementById("workbench-retry");
      if (retry) retry.addEventListener("click", refreshWorkbench);
    } else if (kind === "running" && job) {
      note.innerHTML = '<div class="alert info"><strong>' + escapeHtml(stepLabel(job.step)) + '正在处理</strong>。冲突操作已锁定。 ' +
        '<span id="workbench-active-progress">' + escapeHtml(statusLabel(job.status || "running")) + '</span> ' +
        '<a class="btn btn-secondary btn-sm" href="' + wsHref('/jobs') + '">查看任务</a> ' +
        '<button type="button" class="btn btn-ghost btn-sm" id="workbench-cancel-active"' + (job.cancel_requested ? ' disabled' : '') + '>请求取消</button></div>';
      const cancel = document.getElementById("workbench-cancel-active");
      if (cancel) cancel.addEventListener("click", async function () {
        cancel.disabled = true;
        try { await postJson(wsUrl("/job/" + job.job_id + "/cancel"), {}); showToast("已请求取消任务", "info"); }
        catch (err) { showToast(errTitle(err), "error"); cancel.disabled = false; }
      });
    } else if (kind === "reconcile") {
      note.innerHTML = '<div class="alert warn">任务状态无法确认，已停止刷新且不会自动重提。请前往任务记录核对后再继续。 ' +
        '<a class="btn btn-secondary btn-sm" href="' + wsHref('/jobs') + '" target="_blank" rel="noopener">查看任务</a>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="workbench-recheck">' +
        (job ? "已核对用量，重新读取状态" : "重新读取状态") + '</button></div>';
      const recheck = document.getElementById("workbench-recheck");
      if (recheck) recheck.addEventListener("click", function () {
        if (job) acknowledgedUnknownJobId = job.job_id;
        refreshWorkbench();
      });
    } else {
      note.textContent = "任务开始后可以离开此页，随时从「任务记录」查看进度。";
    }
  }
  function updateWorkbenchActiveJob(jobId, job) {
    const note = document.querySelector(".workbench-running-note");
    if (!note || note.dataset.jobId !== jobId) return;
    if (!job || job.job_id !== jobId || jobPollDisposition(job.status) === "invalid") {
      setWorkbenchMutationLock(true);
      renderWorkbenchHydration("error");
      return;
    }
    if (job.status === "lost" || isSubmissionUnknown(job)) {
      setWorkbenchMutationLock(true);
      renderWorkbenchHydration("reconcile", job.status === "failed" ? job : null);
      return;
    }
    const progress = document.getElementById("workbench-active-progress");
    if (progress) {
      const pct = Number.isFinite(Number(job.progress)) ? Math.round(Number(job.progress) * 100) + "%" : "";
      progress.textContent = statusLabel(job.status) + (pct ? " · " + pct : "");
    }
    const cancel = document.getElementById("workbench-cancel-active");
    if (cancel && (job.cancel_requested || jobPollDisposition(job.status) !== "active")) cancel.disabled = true;
  }
  async function watchRecoveredWorkbenchJob(job) {
    if (!job || !job.job_id || recoveredWorkbenchJobId === job.job_id) return;
    recoveredWorkbenchJobId = job.job_id;
    while (recoveredWorkbenchJobId === job.job_id) {
      await new Promise(function (resolve) { setTimeout(resolve, 1200); });
      if (recoveredWorkbenchJobId !== job.job_id) return;
      let current;
      try { current = await fetchJson(wsUrl("/job/" + job.job_id)); }
      catch (err) {
        const note = document.querySelector(".workbench-running-note");
        if (recoveredWorkbenchJobId !== job.job_id || !note || note.dataset.jobId !== job.job_id) return;
        renderWorkbenchHydration("error");
        recoveredWorkbenchJobId = "";
        return;
      }
      const note = document.querySelector(".workbench-running-note");
      if (recoveredWorkbenchJobId !== job.job_id || !note || note.dataset.jobId !== job.job_id) return;
      if (!current || current.job_id !== job.job_id || !["pending", "running", "succeeded", "failed", "blocked", "aborted", "budget_exceeded", "lost", "submission_unknown", "request_not_sent", "provider_rejected"].includes(current.status)) {
        renderWorkbenchHydration("error");
        recoveredWorkbenchJobId = "";
        return;
      }
      if (current.status === "lost" || isSubmissionUnknown(current)) {
        setWorkbenchMutationLock(true);
        renderWorkbenchHydration("reconcile", current.status === "failed" ? current : null);
        recoveredWorkbenchJobId = "";
        return;
      }
      updateWorkbenchActiveJob(job.job_id, current);
      if (current.status !== "pending" && current.status !== "running") {
        recoveredWorkbenchJobId = "";
        await refreshWorkbench();
        return;
      }
    }
  }
  async function refreshWorkbench() {
    setWorkbenchMutationLock(true);
    renderWorkbenchHydration("loading");
    let st;
    let activeJobs = [];
    let recentJob = null;
    try {
      const results = await Promise.all([
        fetchJson(wsUrl("/workbench")),
        fetchJson(wsUrl("/jobs/active")),
        fetchJson(wsUrl("/jobs/recent?n=1")),
      ]);
      st = results[0];
      const activeData = results[1];
      recentJob = results[2] && Array.isArray(results[2].jobs) ? results[2].jobs[0] || null : null;
      activeJobs = (Array.isArray(activeData.jobs) ? activeData.jobs : []).filter(function (job) { return job && (job.status === "pending" || job.status === "running"); });
      const stageByStep = {
        "prepare-greenfield": "prepare", "prepare-import": "prepare", "rebuild-for-start": "prepare",
        debate: "outline", "plan-chapters": "plan", "write-book": "write", "review-chapter": "write",
      };
      st.running_stages = activeJobs.map(function (job) {
        return stageByStep[String(job && job.step || "")] || "";
      }).filter(Boolean);
    } catch (err) {
      lastWorkbenchStatus = null;
      renderWorkbenchHydration("error");
      return;
    }
    const activeJob = activeJobs[0] || null;
    // Only an already terminal, identified job can be acknowledged locally.
    // Re-read the active pool and all stage prerequisites after acknowledgement.
    const uncertainFailure = recentJob?.status === "failed" && isSubmissionUnknown(recentJob) &&
      /^[a-f0-9]{32}$/.test(recentJob.job_id);
    const reconcileJob = !activeJob && recentJob && (
      (isSubmissionUnknown(recentJob) && !(uncertainFailure && recentJob.job_id === acknowledgedUnknownJobId)) ||
      (recentJob.status === "lost" && recentJob.reconciliation_reason === "worker_restart")
    );
    const pill = document.getElementById("workbench-stage-pill");
    if (pill) {
      const labels = { start: "待选起点", prepare: "设定", outline: "大纲", plan: "细纲", write: "正文", done: "已出稿" };
      // iter062: surface a single "next step" primary CTA next to the badge.
      const next = st.requires_start_point && !st.has_start_point ? { l: "选择续写起点", t: "" }
        : !st.has_kb ? { l: st.creation_mode === "greenfield" ? "生成设定" : "整理续写设定", t: "stage-prepare-card" }
        : !st.has_outline ? { l: "生成大纲", t: "stage-outline-card" }
        : !st.has_plan ? { l: "生成细纲", t: "stage-plan-card" }
        : st.write_state === "retry_required" ? { l: "处理失败稿", t: "stage-write-card" }
        : st.stage !== "done" ? { l: "撰写正文", t: "stage-write-card" }
        : null;
      const cta = next && next.t
        ? ' <a class="btn btn-secondary btn-sm" href="#' + next.t + '">前往' + escapeHtml(next.l) + "</a>"
        : next ? ' <a class="btn btn-primary btn-sm" href="' + wsHref('/continue') + '">' + escapeHtml(next.l) + "</a>"
        : ' <a class="btn btn-secondary btn-sm" href="' + wsHref("/chapters") + '">查看章节</a>';
      pill.innerHTML = '<span class="badge">' + escapeHtml(labels[st.stage] || "状态待确认") + "</span>" + cta;
    }
    renderStepbar(st);
    // iter 051a: KB older than the (edited) expansion → tell the user to
    // re-run stage ① instead of silently writing on stale settings.
    const expansionStaleHint = document.getElementById("expansion-stale-hint");
    if (expansionStaleHint) {
      expansionStaleHint.innerHTML = st.expansion_stale
        ? '<div class="alert warn">扩写稿已更新：请重新生成作品知识与角色设定，后续大纲与细纲会提示重建。</div>'
        : "";
    }
    // Gate each stage on its prerequisite artifact (mtime-validated server-side).
    setWorkbenchMutationLock(false);
    setStageEnabled("prepare-submit", !(st.requires_start_point && !st.has_start_point));
    setStageEnabled("settings-toggle", !!(st.has_kb || st.has_expansion));
    setStageEnabled("outline-submit", !!st.has_kb);
    setStageEnabled("outline-save", !!st.has_outline);
    setStageEnabled("plan-chapters-submit", !!st.has_outline);
    const writeSubmit = document.getElementById("write-book-submit");
    const recoverySubmit = document.getElementById("write-recovery-submit");
    const openChapter = document.getElementById("write-book-open-chapter");
    const retryRequired = st.write_state === "retry_required" && Number(st.retry_chapter) > 0;
    setStageEnabled("write-book-submit", !!st.has_plan && st.stage !== "done" && !retryRequired);
    setStageEnabled("write-recovery-submit", retryRequired);
    if (writeSubmit) writeSubmit.hidden = st.stage === "done" || retryRequired;
    if (recoverySubmit) {
      recoverySubmit.hidden = !retryRequired;
      if (retryRequired) recoverySubmit.setAttribute("data-write-recovery-chapter", String(st.retry_chapter));
      else recoverySubmit.removeAttribute("data-write-recovery-chapter");
    }
    if (openChapter) openChapter.hidden = st.stage !== "done";
    // iter 048c: re-label the plan-chapters button so users see that they're
    // RE-generating an existing plan (重生成 = re-plan from scratch, since the
    // backend already forces force=true; we drop the prior chapter_plan.json
    // and re-run generate_chapter_plan which calls _attach_plan_fingerprints,
    // so write-book's plan_fingerprint gate stays self-consistent — no手改
    // JSON or manual fingerprint plumbing involved).
    const planBtn = document.getElementById("plan-chapters-submit");
    if (planBtn) planBtn.textContent = st.has_plan ? "重新生成细纲" : "生成细纲";
    // Pull the read-only artifacts (outline + chapter_plan) in a single
    // fetch and refresh whatever sections have data. has_plan implies
    // has_outline in our gate, and outline_md回填 is gated on "user not editing".
    lastWorkbenchStatus = st;
    // iter068 (Cluster A): stage ① copy + submit label follow has_start_point —
    // an existing book rebuilds its continuation base, a greenfield premise
    // generates settings from scratch. Reset both branches so switching
    // workspaces never leaves stale copy.
    const prepareSubmit = document.getElementById("prepare-submit");
    const prepareSubtitle = document.getElementById("prepare-subtitle");
    const prepareHint = document.getElementById("prepare-hint");
    const prepareBudget = document.getElementById("prepare-budget-input");
    if (prepareBudget) prepareBudget.max = st.creation_mode === "greenfield" ? "3" : "20";
    if (st.creation_mode !== "greenfield") {
      if (prepareSubmit) prepareSubmit.textContent = "整理续写设定";
      if (prepareSubtitle) prepareSubtitle.textContent = st.has_start_point ? "整理起点附近的人物与前情" : "先选择从哪章之后开始续写";
      if (prepareHint) prepareHint.textContent = st.has_start_point ? "从续写起点往前，补齐近期章节中缺少的设定。" : "请先选择起点，再从原文中整理角色与故事背景。";
    } else {
      if (prepareSubmit) prepareSubmit.textContent = "生成设定";
      if (prepareSubtitle) prepareSubtitle.textContent = "从一句话立意展开人物与世界观";
      if (prepareHint) prepareHint.textContent = "根据开书时保存的立意，生成作品背景和角色设定。";
    }
    if (st.has_outline) {
      setWorkbenchMutationLock(true);
      // iter 050 (D4): explicit loading placeholder on first paint so an
      // empty box never reads as "no plan exists".
      const previewBox = document.getElementById("plan-chapters-preview");
      if (previewBox && !planPreviewLoaded && planEditingChapter == null) {
        previewBox.className = "muted";
        previewBox.textContent = "细纲加载中…";
      }
      let plan;
      try {
        plan = await fetchJson(wsUrl("/plan"));
      } catch (err) {
        renderWorkbenchHydration("error");
        return;
      }
      const area = document.getElementById("outline-md");
      if (area && !area.dataset.dirty && document.activeElement !== area) {
        if (typeof plan.outline_md === "string") area.value = plan.outline_md;
      }
      renderPlanPreview(plan && plan.plan, st);
      planPreviewLoaded = true;
    }
    if (reconcileJob) {
      setWorkbenchMutationLock(true);
      renderWorkbenchHydration("reconcile", uncertainFailure ? recentJob : null);
    } else if (activeJob) {
      setWorkbenchMutationLock(true);
      renderWorkbenchHydration("running", activeJob);
      watchRecoveredWorkbenchJob(activeJob);
    } else {
      recoveredWorkbenchJobId = "";
      setWorkbenchMutationLock(false);
      setStageEnabled("prepare-submit", !(st.requires_start_point && !st.has_start_point));
      setStageEnabled("settings-toggle", !!(st.has_kb || st.has_expansion));
      setStageEnabled("outline-submit", !!st.has_kb);
      setStageEnabled("outline-save", !!st.has_outline);
      setStageEnabled("plan-chapters-submit", !!st.has_outline);
      setStageEnabled("write-book-submit", !!st.has_plan && st.stage !== "done" && !retryRequired);
      setStageEnabled("write-recovery-submit", retryRequired);
      renderWorkbenchHydration("ready");
    }
  }
  // iter 050: structured per-chapter plan editing (workbench stage ③).
  // While an editor is open, periodic refreshes must not clobber the form.
  let planEditingChapter = null;
  let planPreviewLoaded = false;
  let lastPlanChapters = [];
  let lastWorkbenchStatus = null;
  function renderPlanPreview(plan, st) {
    const box = document.getElementById("plan-chapters-preview");
    if (!box) return;
    if (planEditingChapter != null) return;
    const chapters = (plan && plan.chapters) || [];
    lastPlanChapters = chapters;
    if (!chapters.length) {
      box.className = "muted";
      box.textContent = "尚未生成细纲。";
      return;
    }
    // iter 050 (D4): a plan that exists but failed the workbench mtime gate
    // (upstream KB/outline newer) renders greyed-out with an explicit stale
    // notice instead of masquerading as current.
    const stale = !!(st && st.has_plan === false);
    let html = "";
    if (stale) {
      html += '<p class="muted">细纲已过期（上游设定/大纲已更新），请重新生成。以下为旧细纲：</p>';
    }
    html += '<div class="kv-list compact"' + (stale ? ' style="opacity:.55"' : "") + '>';
    for (const ch of chapters) {
      const num = ch.chapter_no == null ? "?" : String(ch.chapter_no).padStart(2, "0");
      const title = ch.title || "(未命名)";
      const target = ch.target_chinese_chars ? "约 " + ch.target_chinese_chars + " 字" : "";
      html += '<div class="k">第' + escapeHtml(num) + '章</div>' +
        '<div class="v">' + escapeHtml(title) +
        (target ? ' <span class="muted">· ' + escapeHtml(target) + '</span>' : '') +
        (!stale && ch.chapter_no != null
          ? ' <button type="button" class="btn btn-ghost btn-sm" data-plan-edit="' + Number(ch.chapter_no) + '">编辑</button>'
          : '') +
        '</div>';
    }
    html += "</div>";
    box.className = "";
    box.innerHTML = html;
    box.querySelectorAll("[data-plan-edit]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openPlanEditor(Number(btn.dataset.planEdit));
      });
    });
  }
  function planEditorListRows(containerId, values, placeholder) {
    return values.map(function (value, i) {
      return '<div class="plan-edit-row" style="display:flex;gap:4px;margin-bottom:4px">' +
        '<input type="text" id="' + containerId + '-' + i + '" value="' + escapeHtml(value) + '" placeholder="' + escapeHtml(placeholder) + '" style="flex:1">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-row-del aria-label="删除此行">✕</button>' +
        '</div>';
    }).join("");
  }
  function bindPlanEditorList(container, placeholder, addBtn, max) {
    function markListDirty() {
      container.dispatchEvent(new Event("input", { bubbles: true }));
    }
    function rebindDel() {
      container.querySelectorAll("[data-row-del]").forEach(function (btn) {
        btn.onclick = function () {
          btn.parentElement.remove();
          markListDirty();
        };
      });
    }
    rebindDel();
    addBtn.addEventListener("click", function () {
      if (container.querySelectorAll("input").length >= max) {
        showToast("最多 " + max + " 条", "error");
        return;
      }
      const row = document.createElement("div");
      row.className = "plan-edit-row";
      row.style.cssText = "display:flex;gap:4px;margin-bottom:4px";
      row.innerHTML = '<input type="text" placeholder="' + escapeHtml(placeholder) + '" style="flex:1">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-row-del aria-label="删除此行">✕</button>';
      container.appendChild(row);
      rebindDel();
      markListDirty();
    });
  }
  function planEditorListValues(container) {
    return Array.from(container.querySelectorAll("input"))
      .map(function (inp) { return inp.value.trim(); })
      .filter(function (v) { return v; });
  }
  function openPlanEditor(chapterNo) {
    const box = document.getElementById("plan-chapters-preview");
    const ch = lastPlanChapters.find(function (c) { return c.chapter_no === chapterNo; });
    if (!box || !ch) return;
    planEditingChapter = chapterNo;
    const num = String(chapterNo).padStart(2, "0");
    const textField = function (id, label, value, textarea) {
      return '<div class="field">' +
        '<label for="' + id + '">' + escapeHtml(label) + '</label>' +
        (textarea
          ? '<textarea id="' + id + '" rows="2">' + escapeHtml(value || "") + '</textarea>'
          : '<input type="text" id="' + id + '" value="' + escapeHtml(value || "") + '">') +
        '</div>';
    };
    box.innerHTML =
      '<div class="plan-edit-form">' +
      '<p><strong>编辑第' + escapeHtml(num) + '章细纲</strong></p>' +
      textField("plan-edit-title", "章节标题", ch.title) +
      textField("plan-edit-opening", "开场场景（一句话）", ch.opening_scene, true) +
      '<div class="field"><label for="plan-edit-events-0">核心事件（2-7 条，本章必须发生）</label>' +
      '<div id="plan-edit-events">' + planEditorListRows("plan-edit-events", ch.key_events || [], "事件描述") + '</div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="plan-edit-events-add">＋ 添加事件</button></div>' +
      '<div class="field"><label for="plan-edit-rels-0">重点演进的关系（可空）</label>' +
      '<div id="plan-edit-rels">' + planEditorListRows("plan-edit-rels", ch.relationships_in_play || [], "人物与关系变化") + '</div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="plan-edit-rels-add">＋ 添加关系</button></div>' +
      textField("plan-edit-hook", "结尾钩子（留给下章承接）", ch.ending_hook, true) +
      '<div class="field"><label for="plan-edit-target">目标中文字数（2500-6000）</label>' +
      '<input type="number" id="plan-edit-target" min="2500" max="6000" step="100" value="' + Number(ch.target_chinese_chars || 4000) + '"></div>' +
      textField("plan-edit-purpose", "本章在全书弧线中的作用", ch.plot_purpose, true) +
      '<p class="muted">只能编辑本章内容。若要整体调整，请用「重新生成细纲」。</p>' +
      '<div style="display:flex;gap:8px;margin-top:8px">' +
      '<button type="button" class="btn btn-primary btn-sm" id="plan-edit-save">保存</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="plan-edit-cancel">取消</button>' +
      '</div></div>';
    box.className = "";
    const editorRoot = box.querySelector(".plan-edit-form");
    let unregisterDirty = null;
    editorRoot.addEventListener("input", function () { editorRoot.dataset.dirty = "1"; });
    bindPlanEditorList(document.getElementById("plan-edit-events"), "事件描述", document.getElementById("plan-edit-events-add"), 7);
    bindPlanEditorList(document.getElementById("plan-edit-rels"), "人物与关系变化", document.getElementById("plan-edit-rels-add"), 20);
    document.getElementById("plan-edit-cancel").addEventListener("click", function () {
      if (unregisterDirty) unregisterDirty();
      planEditingChapter = null;
      refreshWorkbench();
    });
    document.getElementById("plan-edit-save").addEventListener("click", async function () {
      const saveBtn = this;
      const fields = {
        title: document.getElementById("plan-edit-title").value.trim(),
        opening_scene: document.getElementById("plan-edit-opening").value.trim(),
        key_events: planEditorListValues(document.getElementById("plan-edit-events")),
        relationships_in_play: planEditorListValues(document.getElementById("plan-edit-rels")),
        ending_hook: document.getElementById("plan-edit-hook").value.trim(),
        target_chinese_chars: parseInt(document.getElementById("plan-edit-target").value, 10),
        plot_purpose: document.getElementById("plan-edit-purpose").value.trim(),
      };
      // Client-side pre-checks mirror ChapterPlanItem ranges; the server
      // (Pydantic) stays the source of truth.
      if (!fields.title || !fields.opening_scene || !fields.ending_hook || !fields.plot_purpose) {
        showToast("标题、开场、钩子、章节作用均不能为空", "error");
        return;
      }
      if (fields.key_events.length < 2 || fields.key_events.length > 7) {
        showToast("核心事件需要 2-7 条", "error");
        return;
      }
      if (!(fields.target_chinese_chars >= 2500 && fields.target_chinese_chars <= 6000)) {
        showToast("目标字数需在 2500-6000 之间", "error");
        return;
      }
      const draftCount = lastWorkbenchStatus ? lastWorkbenchStatus.draft_count || 0 : 0;
      if (draftCount > 0 && !window.confirm(
        "当前已写正文 " + draftCount + " 章。保存细纲修改后，这些章节的评审状态将过期，需要重写或重新评审。继续保存？"
      )) return;
      saveBtn.disabled = true;
      try {
        const submitted = captureEditSnapshot(editorRoot);
        const res = await putJson(wsUrl("/chapter-plan/" + chapterNo), { fields: fields });
        if (!acknowledgeEditSnapshot(submitted)) return;
        // Retire the old editor synchronously before async refresh detaches it.
        editorRoot.innerHTML = '<p class="muted" role="status">已保存，正在刷新章节计划…</p>';
        if (unregisterDirty) unregisterDirty();
        planEditingChapter = null;
        const invalidated = res.written_chapters_invalidated || [];
        showToast("第" + num + "章细纲已保存" +
          (invalidated.length ? "；已写章节（" + invalidated.join(", ") + "）评审状态已过期" : ""));
        refreshWorkbench();
      } catch (err) {
        showToast("保存失败：" + errTitle(err), "error");
      } finally {
        saveBtn.disabled = false;
      }
    });
    const savePlanButton = document.getElementById("plan-edit-save");
    unregisterDirty = registerDirtyEditor("workbench-inline-plan", {
      label: "第" + num + "章细纲",
      isDirty: function () { return editorRoot.isConnected && editorRoot.dataset.dirty === "1"; },
      save: function () { return clickAndAwaitClean(savePlanButton, function () { return editorRoot.dataset.dirty === "1"; }); },
      discard: function () { delete editorRoot.dataset.dirty; },
      focus: function () { focusWorkbenchField(editorRoot.querySelector("input,textarea")); },
    });
  }
  async function populateStartPointSelect() {
    const select = document.getElementById("start-point-select");
    if (!select) return;
    const submit = select.form.querySelector('button[type="submit"]');
    select.disabled = true;
    submit.disabled = true;
    try {
      const [manifestData, startData] = await Promise.all([
        fetchJson(wsUrl("/manifest")),
        fetchJson(wsUrl("/start-point")),
      ]);
      const chapters = Array.isArray(manifestData.chapters)
        ? manifestData.chapters.filter((ch) => ch && typeof ch.chapter_id === "string" && ch.chapter_id)
        : [];
      if (!chapters.length) {
        select.innerHTML = '<option value="">没有可供选择的原文章节</option>';
        return;
      }
      const current = (startData.start_point || {}).start_chapter_id ||
        (((startData.start_point || {}).manifest || {}).volume_id) || "";
      const byVolume = new Map();
      for (const ch of chapters) {
        const volume = ch.volume_id || "";
        if (!byVolume.has(volume)) byVolume.set(volume, []);
        byVolume.get(volume).push(ch);
      }
      let html = '<option value="">— 选择续写起点 —</option>';
      let volumeNo = 0;
      for (const [volume, entries] of byVolume.entries()) {
        const label = byVolume.size > 1 ? "第 " + (++volumeNo) + " 卷" : "原文";
        html += '<optgroup label="' + label + '">';
        if (volume) html += '<option value="' + escapeHtml(volume) + '">' + label + '末尾</option>';
        entries.forEach(function (ch, index) {
          const title = typeof ch.title === "string" && ch.title.trim() ? ch.title.trim() : "第 " + (index + 1) + " 章";
          html += '<option value="' + escapeHtml(ch.chapter_id) + '">' +
            (byVolume.size > 1 ? label + " · " : "") + escapeHtml(title) + "</option>";
        });
        html += "</optgroup>";
      }
      select.innerHTML = html;
      if (current) select.value = current;
      select.disabled = false;
      submit.disabled = false;
    } catch (err) {
      select.innerHTML = '<option value="">载入失败，请刷新重试</option>';
    }
  }
  function bindStartPoint() {
    const form = document.getElementById("start-point-form");
    if (!form) return;
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const selected = form.elements.start_point;
      if (selected.disabled) return;
      const value = selected.value;
      const label = selected.selectedOptions[0] && selected.selectedOptions[0].textContent;
      const box = document.getElementById("start-point-status");
      if (!box) return;
      if (!value) {
        box.innerHTML = '<div class="alert warn">请先选择一个起点</div>';
        return;
      }
      box.innerHTML = '<div class="alert info">正在保存…</div>';
      setFormSubmitBusy(form, true, "正在保存");
      selected.disabled = true;
      try {
        await postJson(wsUrl("/start-point"), { start_point: value });
        box.innerHTML = '<div class="alert info">已保存起点：' + escapeHtml(label) + "</div>";
        await refreshReadiness();
      } catch (err) {
        box.innerHTML = renderErrorCard(err);
      } finally {
        selected.disabled = false;
        setFormSubmitBusy(form, false);
      }
    });
  }
  function bindPlan() {
    const form = document.getElementById("plan-form");
    if (!form) return;
    const submit = document.getElementById("plan-submit");
    const box = document.getElementById("plan-status");
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const target = Number(form.elements.target_chapters.value || 5);
      if (!await confirmPaidAction({
        title: "确认重新生成计划",
        action: "将生成并覆盖未来章节计划。",
        scope: paidLimitScope("计划 " + target + " 章", NOVEL_STAGE_LIMITS["plan-chapters"]),
        preservation: "已有正文会保留；新计划生成后请复核再继续写作。",
      })) return;
      setControlBusy(submit, true, "处理中");
      box.innerHTML = '<div class="alert info">正在生成计划…</div>';
      try {
        const data = await postModelRun(wsUrl("/run"), {
          step: "plan-chapters",
          params: Object.assign({ target_chapters: target }, NOVEL_STAGE_LIMITS["plan-chapters"]),
        });
        await pollJob(data.job_id, box, submit, async () => {
          await refreshReadiness();
        });
      } catch (err) {
        box.innerHTML = renderErrorCard(err);
        setControlBusy(submit, false);
      }
    });
  }
  function bindWritePresets(form) {
    const toggle = document.getElementById("write-preset-toggle");
    if (!toggle) return;
    toggle.addEventListener("click", function (ev) {
      const btn = ev.target.closest("[data-write-preset]");
      if (!btn) return;
      const preset = WRITE_PRESETS[btn.getAttribute("data-write-preset") || ""];
      if (!preset) return;
      toggle.querySelectorAll("[data-write-preset]").forEach(function (item) {
        item.classList.toggle("active", item === btn);
        item.setAttribute("aria-pressed", item === btn ? "true" : "false");
      });
      if (form.elements.tier) form.elements.tier.value = preset.tier;
      if (form.elements.chapters) {
        form.elements.chapters.value = String(preset.chapters);
        form.elements.chapters.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (form.elements.max_retries) form.elements.max_retries.value = String(preset.max_retries);
      if (form.elements.budget_cny) form.elements.budget_cny.value = String(preset.budget_cny);
      if (form.elements.auto_advance) form.elements.auto_advance.checked = Boolean(preset.auto_advance);
      scheduleReadiness();
    });
  }
  function bindWriteRequestLimit(form) {
    if (!form || !form.elements.chapters || !form.elements.max_model_requests) return;
    const chapters = form.elements.chapters;
    const limit = form.elements.max_model_requests;
    let edited = false;
    limit.addEventListener("input", function () { edited = true; });
    function update() {
      const count = Number(chapters.value);
      if (!Number.isInteger(count) || count < 1) return;
      const defaultLimit = Math.min(160, count * 20);
      limit.max = "160";
      if (!edited) limit.value = String(defaultLimit);
    }
    chapters.addEventListener("input", update);
    update();
  }
  function bindWriteBook() {
    const form = document.getElementById("write-book-form");
    if (!form) return;
    bindWriteRequestLimit(form);
    const submit = document.getElementById("write-book-submit");
    const jobBox = document.getElementById("write-book-status");
    bindWritePresets(form);
    if (form.elements.resume_from) {
      form.elements.resume_from.addEventListener("input", function () {
        form.elements.resume_from.dataset.userEdited = "1";
      });
    }
    form.addEventListener("input", scheduleReadiness);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (readinessTimer) { clearTimeout(readinessTimer); readinessTimer = null; }
      const params = {
        chapters: Number(form.elements.chapters.value || 1),
        resume_from: Number(form.elements.resume_from.value || 1),
        max_retries: Number(form.elements.max_retries.value || 2),
        replan_every: Number(form.elements.replan_every.value || 0),
        budget_cny: Number(form.elements.budget_cny.value || 0),
        min_confidence: Number(form.elements.min_confidence.value || 0.7),
        timeout_minutes: Number(form.elements.timeout_minutes ? form.elements.timeout_minutes.value || 0 : 0),
        max_model_requests: Number(form.elements.max_model_requests ? form.elements.max_model_requests.value || 20 : 20),
        tier: form.elements.tier ? form.elements.tier.value || "mid" : "mid",
        auto_advance: Boolean(form.elements.auto_advance.checked),
        require_plan: true,
        require_external_review: true,
      };
      jobBox.innerHTML = '<div class="alert info">正在检查是否可以继续；尚未开始生成。</div>';
      const readiness = await refreshReadiness();
      if (!readiness || ["ready", "warn"].indexOf(readiness.status) === -1) {
        jobBox.innerHTML = '<div class="alert warn">检查未通过，没有开始生成。请先处理就绪检查中的提示。</div>';
        return;
      }
      if (!await confirmPaidAction({
        title: "确认开始续写",
        action: "将按当前写作与评审设置生成正文。",
        scope: "从第 " + params.resume_from + " 章开始，共 " + params.chapters + " 章；最多 " + params.max_model_requests + " 次模型请求；可用额度上限 " + params.budget_cny + " 元；最长等待 " + params.timeout_minutes + " 分钟",
        preservation: "将更新本次范围内的新正文和检查记录；已有内容会保留。开始后可查看进度或请求取消，取消前已保存的内容不会删除。",
      })) return;
      writeBookJobRunning = true;
      setFormSubmitBusy(form, true, "处理中");
      jobBox.innerHTML = '<div class="alert info">正在启动任务；已有设置会保留。</div>';
      try {
        const data = await postModelRun(wsUrl("/run"), { step: "write-book", params });
        await pollJob(data.job_id, jobBox, submit, async () => {
          writeBookJobRunning = false;
          setFormSubmitBusy(form, false);
          await refreshReadiness();
          await refreshRecentJobsSidebar();
        });
      } catch (err) {
        writeBookJobRunning = false;
        jobBox.innerHTML = renderErrorCard(err);
        setFormSubmitBusy(form, false);
      } finally {
        // pollJob deliberately renders and returns on polling transport errors.
        // Always release every submit control (including readiness CTAs using
        // form="write-book-form") even when no terminal job reached afterDone.
        writeBookJobRunning = false;
        setFormSubmitBusy(form, false);
      }
    });
  }
  function scheduleReadiness() {
    if (readinessTimer) clearTimeout(readinessTimer);
    readinessTimer = setTimeout(() => {
      readinessTimer = null;
      refreshReadiness();
    }, 500);
  }
  async function refreshReadiness() {
    const form = document.getElementById("write-book-form");
    const panel = document.getElementById("readiness-panel");
    const pill = document.getElementById("readiness-pill");
    const submit = document.getElementById("write-book-submit");
    if (!form || !panel) return;
    const chapters = form.elements.chapters ? form.elements.chapters.value || "1" : "1";
    const resumeFrom = form.elements.resume_from ? form.elements.resume_from.value || "1" : "1";
    const replanEvery = form.elements.replan_every ? form.elements.replan_every.value || "0" : "0";
    const requestSeq = ++readinessRequestSeq;
    try {
      const url = wsUrl("/readiness?chapters=" + encodeURIComponent(chapters) +
        "&resume_from=" + encodeURIComponent(resumeFrom) +
        "&replan_every=" + encodeURIComponent(replanEvery));
      const data = await fetchJson(url);
      if (requestSeq !== readinessRequestSeq) return;
      const nextChapter = Number(data.next_unapproved_chapter || 0);
      if (form.elements.resume_from && nextChapter > 0 &&
          form.elements.resume_from.dataset.userEdited !== "1" &&
          Number(form.elements.resume_from.value || 0) !== nextChapter) {
        form.elements.resume_from.value = String(nextChapter);
        return refreshReadiness();
      }
      panel.innerHTML = renderReadinessPanel(data);
      if (pill) pill.innerHTML = statusBadge(data.status || "blocked");
      const canProceed = data.status === "ready" || data.status === "warn";
      const submitControls = Array.prototype.slice.call(form.querySelectorAll('button[type="submit"]'));
      panel.querySelectorAll('[form="write-book-form"]').forEach(function (control) { submitControls.push(control); });
      submitControls.forEach(function (control) {
        control.disabled = writeBookJobRunning || !canProceed;
        control.title = writeBookJobRunning ? "有任务进行中，请等待完成" : (!canProceed ? "当前状态尚未确认，请先完成就绪检查" : "");
        if (writeBookJobRunning) setControlBusy(control, true, "处理中");
      });
      return data;
    } catch (err) {
      if (requestSeq !== readinessRequestSeq) return;
      panel.innerHTML = renderErrorCard(err);
      if (submit) { submit.disabled = true; submit.title = "续写入口检查失败，请稍后重试"; }
      return null;
    }
  }
  function renderReadinessPanel(data) {
    const blockers = data.blockers || [];
    const warnings = data.warnings || [];
    const status = data.status || "?";
    const canProceed = status === "ready" || status === "warn";
    const primary = data.primary_blocker || null;
    const kind = primary ? primary.kind : "";
    const cfg = ctaConfig(kind, primary || {});
    let html = '<div class="readiness-primary">' +
      '<div class="copy">' +
      '<h3>' + escapeHtml(status === "blocked" ? cfg.label : status === "warn" ? "可以续写，但有提示" : status === "ready" ? "续写入口已就绪" : "状态待确认") + "</h3>" +
      '<p>' + escapeHtml(status === "blocked" ? (cfg.hint || "请先处理阻断项。") : status === "warn" ? "建议看一眼检查提示，但不影响开始写作。" : status === "ready" ? "参数与前置内容都已通过检查。" : "没有开始生成，请刷新状态后再继续。") + "</p>" +
      "</div>" +
      '<div class="cluster">' +
      (status === "blocked" ? renderCtaButton(kind, primary || {}, "btn-primary") : canProceed ? '<button type="submit" form="write-book-form" class="btn btn-paid" data-ui-action="paid">检查并继续</button>' : '<button type="button" class="btn btn-secondary" data-cta-action="reload">刷新状态</button>') +
      "</div>" +
      "</div>";
    html += '<div class="kv-list compact readiness-status-row">' +
      '<div class="k">状态</div><div class="v">' + statusBadge(status) + "</div>" +
      '<div class="k">本次章节数</div><div class="v">' + escapeHtml(String(data.chapters || "?")) + "</div>" +
      '<div class="k">开始章节</div><div class="v">' + escapeHtml(String(data.resume_from || "?")) + "</div>" +
      '<div class="k">下一章</div><div class="v">' + escapeHtml(String(data.next_unapproved_chapter || "—")) + "</div>" +
      '<div class="k">细纲覆盖</div><div class="v">' + escapeHtml(String(data.plan_window || "?")) + "</div>" +
      "</div>";
    const details = [];
    const blockerDetails = groupedReadinessHtml(blockers, readinessReasonText, kind);
    const warningDetails = groupedReadinessHtml(warnings, readinessWarningText, "");
    if (blockerDetails) details.push('<div class="alert error">' + blockerDetails + "</div>");
    if (warningDetails) details.push('<div class="alert warn">' + warningDetails + "</div>");
    html += '<details class="details-fold readiness-diagnostics"><summary>检查详情</summary>' +
      (details.join("") || '<div class="alert info">没有阻断项也没有警示。</div>') +
      "</details>";
    return html;
  }
  async function refreshRecentJobsSidebar() {
    const box = document.getElementById("recent-jobs");
    if (!box) return;
    try {
      const data = await fetchJson(wsUrl("/jobs/recent?n=3"));
      const items = data.jobs || [];
      if (!items.length) {
        box.innerHTML = '<p class="muted">尚无历史任务</p>';
        return;
      }
      const current = items.filter(function (job) { return !historicalJobStatus(job.status); });
      const history = items.filter(function (job) { return historicalJobStatus(job.status); });
      const groups = [];
      if (current.length) {
        groups.push('<div class="sidebar-section"><h4>当前 / 最近完成</h4>' + current.map(renderSidebarJob).join("") + "</div>");
      }
      if (history.length) {
        groups.push('<div class="sidebar-section"><h4>历史</h4>' + history.map(renderSidebarJob).join("") + "</div>");
      }
      box.innerHTML = groups.join("") || '<p class="muted">尚无历史任务</p>';
    } catch (err) {
      box.innerHTML = renderErrorCard(err);
    }
  }
  function renderSidebarJob(job) {
    const isHistory = historicalJobStatus(job.status);
    return '<div class="kv-list compact sidebar-job' + (isHistory ? " history" : "") + '">' +
      '<div class="k">步骤</div><div class="v">' + escapeHtml(stepLabel(job.step)) + "</div>" +
      '<div class="k">状态</div><div class="v">' + (isHistory ? mutedStatusBadge(job.status || "?") : statusBadge(job.status || "?")) + "</div>" +
      '<div class="k">任务编号</div><div class="v"><code>' + escapeHtml((job.job_id || "").slice(0, 12)) + "…</code></div>" +
      (jobActionableSummary(job) ? '<div class="k">说明</div><div class="v">' + escapeHtml(jobActionableSummary(job).slice(0, 120)) + "</div>" : "") +
      "</div>";
  }
  function jobBlockedDetail(job) {
    const fb = job.result_summary && job.result_summary.first_blocked;
    if (!fb) return null;
    return { chapter: fb.chapter, reason: fb.reason, error: fb.error, status: fb.status };
  }
  function jobFailureLine(job) {
    const detail = jobBlockedDetail(job);
    if (detail && (detail.reason || detail.error)) {
      return [detail.chapter ? `ch${detail.chapter}` : null, detail.reason, detail.error]
        .filter(Boolean).join(' · ');
    }
    const summaryError = job.result_summary && job.result_summary.error;
    if (summaryError) return String(summaryError).split('\n')[0];
    return (job.error || '').split('\n')[0];
  }
  function jobActionableSummary(job) {
    const status = job.status || "?";
    const icons = {
      succeeded: "✓",
      blocked: "!",
      failed: "!",
      lost: "?",
      running: "…",
      pending: "…",
      aborted: "!",
      budget_exceeded: "¥",
    };
    const detail = jobBlockedDetail(job);
    const reason = detail && detail.reason ? detail.reason : "";
    const failureReason = job.result_summary && job.result_summary.failure_reason;
    const failureCard = failureReason && FRONT_ERROR_CATALOG[failureReason];
    const icon = icons[status] || "•";
    if (status === "succeeded") return icon + " 已完成" + (job.result_summary && job.result_summary.snapshot_path ? " · 快照已就绪" : "");
    return icon + " " + statusLabel(status) + (failureCard ? " · " + failureCard.title : "");
  }
  function jobActionKind(job) {
    const detail = jobBlockedDetail(job);
    const reason = detail && detail.reason ? detail.reason : "";
    if (reason === "retry_exhausted") {
      return job.step === "write-book" && detail && Number(detail.chapter) > 0 ? "retry_exhausted" : "";
    }
    if (CTA_ACTIONS[reason]) return reason;
    if (/fingerprint/.test(reason)) return "plan_fingerprint_stale";
    return "";
  }
  function resultSummaryRows(summary) {
    if (!summary || typeof summary !== "object") return '<p class="muted">无 result_summary。</p>';
    return '<div class="kv-list compact">' + Object.keys(summary).sort().map(function (key) {
      const value = summary[key];
      const rendered = value && typeof value === "object"
        ? "<pre>" + escapeHtml(JSON.stringify(value, null, 2)) + "</pre>"
        : escapeHtml(String(value == null ? "—" : value));
      return '<div class="k">' + escapeHtml(key) + '</div><div class="v">' + rendered + '</div>';
    }).join("") + "</div>";
  }
  function jobChapterNumber(job) {
    const partial = job.result_summary && job.result_summary.partial;
    if (partial && partial.chapter) return Number(partial.chapter);
    const blocked = job.result_summary && job.result_summary.first_blocked;
    if (blocked && blocked.chapter) return Number(blocked.chapter);
    const params = job.params || {};
    if (params.resume_from) return Number(params.resume_from);
    return 0;
  }
  function renderJobPageCta(kind, job) {
    if (!kind) return "";
    if (kind === "retry_exhausted") {
      const chapter = jobChapterNumber(job || {});
      if (!chapter) return "";
      return '<button type="button" class="btn btn-paid btn-sm" data-ui-action="paid" data-cta-action="retry_write_book" data-write-recovery-chapter="' +
        escapeHtml(String(chapter)) + '">查看并恢复</button>';
    }
    const cfg = ctaConfig(kind, {});
    // iter068 (Cluster E): route by the catalog cta_action to the page/anchor
    // that actually fixes the blocker, instead of hardcoding /plan vs /continue
    // (the old code sent outline_missing to the read-only /plan page).
    const target = ctaActionHref(cfg.action);
    return '<a class="btn btn-secondary btn-sm" href="' + target + '">' + escapeHtml(cfg.cta_label) + "</a>";
  }
  function renderJobDrawer(job) {
    const summary = job.result_summary || {};
    const partial = summary.partial || null;
    const chapter = jobChapterNumber(job);
    const actionKind = jobActionKind(job);
    const actions = [];
    if (partial && partial.chapter) {
      actions.push('<button type="button" class="btn btn-secondary btn-sm" data-job-partial="' + escapeHtml(String(partial.chapter)) + '">查看临时草稿</button>');
    }
    if (job.status === "succeeded" && chapter) {
      actions.push('<a class="btn btn-secondary btn-sm" href="' + wsHref("/chapter/" + chapter) + '">查看章节</a>');
    }
    const localDemoHref = localDemoTargetHref(job);
    if (job.status === "succeeded" && localDemoHref) {
      actions.push('<a class="btn btn-primary btn-sm" href="' + localDemoHref + '">打开演练交付</a>');
    }
    if (actionKind) actions.push(renderJobPageCta(actionKind, job));
    const retryStatuses = ["succeeded", "failed", "blocked", "aborted", "budget_exceeded"];
    const failureReason = summary && summary.failure_reason;
    if (actionKind !== "retry_exhausted" && job.retryable === true && retryStatuses.indexOf(job.status) >= 0 && failureReason !== "submission_unknown") {
      const paidRetry = isPaidNovelJobStep(job.step);
      actions.push('<button type="button" class="btn ' + (paidRetry ? "btn-paid" : "btn-secondary") +
        ' btn-sm"' + (paidRetry ? ' data-ui-action="paid"' : "") + ' data-job-retry="' +
        escapeHtml(job.job_id || "") + '">重新开始</button>');
    }
    return '<div class="job-drawer">' +
      (job.persistence_degraded === true
        ? '<div class="alert warn">任务状态的持久化记录不完整；请刷新任务页核对，服务重启后可能显示为状态丢失。</div>'
        : '') +
      '<div class="drawer-grid">' +
      '<div class="kv-list compact">' +
      '<div class="k">结果</div><div class="v">' + escapeHtml(jobActionableSummary(job)) + '</div>' +
      '<div class="k">问题编号</div><div class="v">' + escapeHtml(job.trace_id || "—") + (job.trace_id ? " " + copyButton(job.trace_id) : "") + '</div>' +
      '<div class="k">已保存内容</div><div class="v">' + (summary.snapshot_path ? "已保留快照" : "—") + '</div>' +
      '<div class="k">临时草稿</div><div class="v">' + (partial && partial.chapter ? '<button type="button" class="copy-btn" data-job-partial="' + escapeHtml(String(partial.chapter)) + '">第 ' + escapeHtml(String(partial.chapter)) + " 章临时草稿</button>" : "—") + '</div>' +
      '</div>' +
      '<div class="stack">' +
      '<p class="eyebrow">恢复动作</p>' +
      '<div class="cluster">' + (actions.join("") || '<span class="muted">暂无动作</span>') + '</div>' +
      '</div>' +
      '</div>' +
      '</div>';
  }
  function openPartialPreview(chapter) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="partial-title">' +
      '<div class="modal-header" id="partial-title">第 ' + escapeHtml(chapter) + ' 章临时草稿</div>' +
      '<div class="modal-body"><div class="alert info">正在载入…</div></div>' +
      '<div class="modal-footer">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>关闭</button>' +
      '</div></div>';
    const body = backdrop.querySelector(".modal-body");
    const footer = backdrop.querySelector(".modal-footer");
    // iter072 (#6): previously this modal had no Escape and no focus handling
    // at all; the shared helper grants it the trap + restore for free.
    const close = mountModal(backdrop);
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop || ev.target.hasAttribute("data-modal-close")) close();
    });
    fetchJson(wsUrl("/draft/" + encodeURIComponent(chapter) + "?variant=partial")).then(function (data) {
      const text = data.content || "";
      const preview = text.length > 2000 ? text.slice(0, 2000) + "\n…" : text;
      const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
      const href = URL.createObjectURL(blob);
      body.innerHTML = '<pre>' + escapeHtml(preview || "（空）") + "</pre>";
      footer.innerHTML =
      '<a class="btn btn-secondary" download="chapter_' + String(data.chapter || chapter).padStart(2, "0") + '.partial.md" href="' + href + '">下载完整草稿</a>' +
        '<button type="button" class="btn btn-ghost" data-modal-close>关闭</button>';
    }).catch(function (err) {
      body.innerHTML = renderErrorCard(err);
    });
  }
  function confirmPaidRetry(job) {
    return new Promise(function (resolve) {
      let settled = false;
      const backdrop = document.createElement("div");
      backdrop.className = "modal-backdrop";
      backdrop.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="paid-retry-title">' +
        '<div class="modal-header" id="paid-retry-title">确认重新开始</div>' +
        '<div class="modal-body">' +
        '<p>将按原任务范围重新开始“' + escapeHtml(stepLabel(job && job.step)) + '”。</p>' +
        '<div class="alert warn">如果当前启用了真实生成服务，这次操作可能使用人民币额度；原任务和已有内容会保留。</div>' +
        '<p><strong>本次范围：</strong>' + escapeHtml(paidLimitScope("原任务范围", (job && job.params) || {})) + '</p>' +
        '<p>开始后可在任务记录中查看进度或请求取消。</p>' +
        '</div><div class="modal-footer">' +
        '<button type="button" class="btn btn-ghost" data-modal-close>取消</button>' +
        '<button type="button" class="btn btn-paid" data-paid-retry-confirm>确认重新开始</button>' +
        '</div></div>';
      function finish(value) {
        if (settled) return;
        settled = true;
        close();
        resolve(value);
      }
      const close = mountModal(backdrop, {
        initialFocus: backdrop.querySelector("[data-modal-close]"),
        onClose: function () { if (!settled) { settled = true; resolve(false); } },
      });
      backdrop.addEventListener("click", function (ev) {
        if (ev.target === backdrop || ev.target.hasAttribute("data-modal-close")) finish(false);
      });
      backdrop.querySelector("[data-paid-retry-confirm]").addEventListener("click", function () { finish(true); });
    });
  }
  async function retryJob(job, btn) {
    if (!job || isSubmissionUnknown(job) || job.status === "lost" || job.retryable !== true) return;
    if (isPaidNovelJobStep(job.step) && !await confirmPaidRetry(job)) return;
    setControlBusy(btn, true, "处理中");
    try {
      const data = await postModelRun(wsUrl("/run"), { step: job.step, params: job.params || {} });
      showToast("已重新启动：" + stepLabel(job.step), "info");
      if (data && data.job_id) setTimeout(function () { initJobs(); }, 500);
    } catch (err) {
      if (err.code === "submission_unknown") {
        showToast("提交结果待确认，请先刷新任务记录，避免重复计费。", "warn");
        setControlBusy(btn, false);
        btn.disabled = true;
        return;
      }
      showToast("重试失败：" + errTitle(err), "error");
      setControlBusy(btn, false);
    }
  }
  // iter063 A1: render a terminal job failure / blocked state as a friendly
  // error card (human title + cause + CTA) instead of dumping the raw
  // "reason · error" line (e.g. "outline_stale · stale debate outline (…)").
  function renderJobFailureCard(job) {
    const detail = jobBlockedDetail(job);
    const reason = (detail && detail.reason) || "";
    const line = jobFailureLine(job);
    const failureReason = job.result_summary && job.result_summary.failure_reason;
    const failureCard = failureReason && FRONT_ERROR_CATALOG[failureReason];
    if (failureCard) {
      return renderErrorCard({ card: Object.assign({}, failureCard, {
        trace_id: job.trace_id || "",
      })});
    }
    // A DIRECT readiness-kind match → friendly kind card (title + cause + CTA).
    const direct = CTA_ACTIONS[reason];
    if (job.status === "blocked" && direct) {
      return renderErrorCard({ card: {
        code: reason,
        title: direct.label,
        cause: direct.hint || line || "",
        actions: direct.action ? [{ label: direct.cta_label, action: direct.action }] : [],
        trace_id: job.trace_id || "",
      }});
    }
    // failed / aborted / budget_exceeded / blocked-with-unrecognized-reason:
    // surface the REAL error line as the cause (don't mask it with a generic
    // retry hint), and offer a retry CTA via jobActionKind where it fits.
    const titles = { aborted: "任务已取消", budget_exceeded: "额度不足", lost: "任务状态待确认", blocked: "需要补充内容" };
    const fallback = CTA_ACTIONS[jobActionKind(job)];
    return renderErrorCard({ card: {
      code: job.status || "client_error",
      title: titles[job.status] || "任务未成功",
      cause: (fallback && fallback.hint) || "当前内容已保留。请检查页面提示后调整设置，再由你决定是否重新开始。",
      actions: fallback && fallback.action ? [{ label: fallback.cta_label, action: fallback.action }] : [],
      trace_id: job.trace_id || "",
    }});
  }
  // iter068 (Cluster C): one document-level delegate for the cancel buttons
  // pollJob renders. Bound once (guard flag). Cancel state is server-driven —
  // the next 1s poll reflects job.cancel_requested — so we only disable the
  // button locally to prevent double-submits. POSTs the existing cancel API.
  let jobCancelDelegateBound = false;
  function ensureJobCancelDelegate() {
    if (jobCancelDelegateBound) return;
    jobCancelDelegateBound = true;
    document.addEventListener("click", async function (ev) {
      const btn = ev.target && ev.target.closest ? ev.target.closest("[data-cancel-job]") : null;
      if (!btn) return;
      ev.preventDefault();
      const jobId = btn.getAttribute("data-cancel-job") || "";
      if (!jobId) return;
      btn.disabled = true;
      try {
        await postJson(wsUrl("/job/" + jobId + "/cancel"));
        btn.textContent = "已请求取消";
        showToast("已请求取消，等待当前不可中断步骤结束", "info");
      } catch (err) {
        btn.disabled = false;
        showToast("取消失败：" + errTitle(err), "error");
      }
    });
  }
  async function pollJob(jobId, box, submit, afterDone) {
    ensureJobCancelDelegate();
    let liveMetrics = null;
    while (true) {
      let job;
      try {
        job = await fetchJson(wsUrl("/job/" + jobId));
      } catch (err) {
        updateWorkbenchActiveJob(jobId, null);
        renderJobReconcile(box);
        setControlBusy(submit, false);
        return;
      }
      const disposition = job && job.job_id === jobId ? jobPollDisposition(job.status) : "invalid";
      if (disposition === "invalid") {
        updateWorkbenchActiveJob(jobId, null);
        renderJobReconcile(box);
        setControlBusy(submit, false);
        return null;
      }
      updateWorkbenchActiveJob(jobId, job);
      const pct = Math.max(0, Math.min(100, Math.round(Number(job.progress) * 100) || 0));
      // iter068 (Cluster C): a cancel control + jobs-page link on the live card,
      // so a long run can be stopped from wherever it's polled (workbench /
      // continue), not just the wizard. Honest copy about the cooperative-cancel
      // boundary — a synchronous litellm call can't be hard-killed mid-flight.
      const cancelPending = !!job.cancel_requested;
      let waited = "";
      if (typeof job.started_at === "number" && isFinite(job.started_at)) {
        waited = " · 已等待 " + Math.max(0, Math.round(Date.now() / 1000 - job.started_at)) + " 秒";
      }
      const metrics =
        '<div class="kv-list compact">' +
        '<div class="k">任务编号</div><div class="v"><code>' + escapeHtml(jobId) + "</code></div>" +
        '<div class="k">状态</div><div class="v">' + statusBadge(job.status || "?") + "</div>" +
        '<div class="k">当前步骤</div><div class="v">' + escapeHtml(currentStepLabel(job.current_step, job.step, job.status)) + "</div>" +
        '<div class="k">进度</div><div class="v">' + pct + "%</div>" +
        "</div>" +
        '<div class="progress"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
        (cancelPending && disposition === "active"
          ? '<div class="alert warn" style="margin-top:6px">已请求取消 · 当前步骤「' + escapeHtml(currentStepLabel(job.current_step, job.step, job.status)) + "」" + waited + "；最多再等当前一次不可中断调用或本地子进程结束。</div>"
          : "") +
        (job.persistence_degraded === true
          ? '<div class="alert warn" style="margin-top:6px">任务状态的持久化记录不完整；请打开任务页核对。</div>'
          : "");
      // Keep the live controls in place across polls, including their focus
      // and any cancellation submitted since the last server snapshot.
      if (disposition === "active" && liveMetrics && liveMetrics.isConnected) {
        liveMetrics.innerHTML = metrics;
        const cancel = box.querySelector("[data-cancel-job]");
        if (cancel && cancelPending) {
          cancel.disabled = true;
          cancel.textContent = "已请求取消";
        }
      } else {
        box.innerHTML = '<div data-job-metrics>' + metrics + '</div>' +
          '<div class="form-actions" style="margin-top:8px">' +
          (disposition === "active" ? '<button type="button" class="btn btn-ghost btn-sm" data-cancel-job="' + escapeHtml(jobId) + '"' +
            (cancelPending ? " disabled>已请求取消" : ">取消任务") + "</button>" : "") +
          ' <a class="btn btn-ghost btn-sm" data-leave-guard href="' + wsHref("/jobs") + '">任务页</a></div>';
        liveMetrics = box.querySelector("[data-job-metrics]");
      }
      if (disposition === "terminal") {
        const partial = job.result_summary && job.result_summary.partial;
        if (partial && partial.chapter) {
          const label = "第 " + String(partial.chapter) + " 章临时草稿";
          box.innerHTML += '<div class="alert warn" style="margin-top:8px">已保留临时草稿：' +
            '<a href="' + wsUrl("/draft/" + partial.chapter + "?variant=partial") + '">' +
            escapeHtml(label) + "</a></div>";
        }
        setControlBusy(submit, false);
        const finishedStepLabel = stepLabel(job.step || job.current_step);
        if (job.status === "succeeded") {
          showToast(finishedStepLabel + "已完成", "info");
        } else {
          // iter063 A1: friendly card (incl. CTA) instead of a raw reason dump.
          box.innerHTML += renderJobFailureCard(job);
          // Toast title mirrors the card: a direct readiness-kind label, else
          // the bare status (don't claim a fallback kind the card doesn't show).
          const d = jobBlockedDetail(job);
          const direct = CTA_ACTIONS[(d && d.reason) || ""];
          showToast(finishedStepLabel + " · " + (direct ? direct.label : statusLabel(job.status)), "error");
        }
        if (afterDone) await afterDone(job);
        return job;
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  function jobPollDisposition(status) {
    if (status === "pending" || status === "running") return "active";
    if (["succeeded", "blocked", "failed", "aborted", "lost", "budget_exceeded"].indexOf(status) >= 0) return "terminal";
    return "invalid";
  }
  function renderJobReconcile(box) {
    box.innerHTML = '<div class="alert warn">任务状态无法确认，已停止自动刷新。请刷新或前往任务页核对。</div>' +
      '<div class="cluster"><a class="btn btn-secondary btn-sm" data-leave-guard href="' + wsHref("/jobs") + '">打开任务页</a>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-cta-action="reload">刷新页面</button></div>';
  }
