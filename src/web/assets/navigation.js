  // iter072 (#6): one focus-trap + dedup helper behind every modal. It records
  // the element that had focus, traps Tab/Shift+Tab inside the modal, closes on
  // Escape, restores focus to the trigger on close, and tears down any
  // already-open modal first so a double trigger can't stack two backdrops and
  // leak a keydown listener (settles iter071's deferred "全局 focus-trap + 模态
  // 去重" a11y debt). Caller queries its fields off `backdrop` first, then calls
  // mountModal (which appends to body + sets initial focus) and wires the
  // returned close() to its buttons / backdrop click.
  let _activeModalTeardown = null;
  function mountModal(backdrop, opts) {
    opts = opts || {};
    if (_activeModalTeardown) _activeModalTeardown();  // dedup: never stack modals
    if (_activeModalTeardown) {
      // A committed operation blocks dismissal. Settle incoming confirmations
      // as cancelled without replacing the owner of focus and the inert state.
      if (typeof opts.onClose === "function") opts.onClose();
      return function () {};
    }
    ++leaveGuardSeq;
    const previousActive = document.activeElement;
    function focusables() {
      return Array.prototype.slice.call(backdrop.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter(function (el) { return el.offsetParent !== null; });
    }
    function onKeyDown(ev) {
      if (ev.isComposing || ev.keyCode === 229) return;
      if (ev.key === "Escape") { ev.preventDefault(); close(); return; }
      if (ev.key !== "Tab") return;
      const els = focusables();
      if (!els.length) { ev.preventDefault(); return; }
      const first = els[0], last = els[els.length - 1];
      const act = document.activeElement;
      if (ev.shiftKey && (act === first || !backdrop.contains(act))) {
        ev.preventDefault(); last.focus();
      } else if (!ev.shiftKey && (act === last || !backdrop.contains(act))) {
        ev.preventDefault(); first.focus();
      }
    }
    let closed = false;
    function close() {
      if (closed) return;
      if (typeof opts.canClose === "function" && !opts.canClose()) return;
      closed = true;
      document.removeEventListener("keydown", onKeyDown);
      backdrop.remove();
      if (app && !wasInert) app.inert = false;
      if (_activeModalTeardown === close) _activeModalTeardown = null;
      if (previousActive && typeof previousActive.focus === "function") {
        try { previousActive.focus(); } catch (e) { /* trigger gone — ignore */ }
      }
      // iter073 (codex E): optional close hook so callers can reset state on
      // EVERY close path (stay button, backdrop click, AND Esc — which fires
      // this internal close directly). Backward-compatible: unset = no-op.
      if (typeof opts.onClose === "function") opts.onClose();
    }
    const app = document.querySelector(".app");
    const wasInert = app && app.inert;
    if (app) app.inert = true;
    if (app && app.classList.contains("ui-public")) backdrop.classList.add("ui-public");
    if (app && app.classList.contains("ui-novel")) backdrop.classList.add("ui-novel");
    document.body.appendChild(backdrop);
    document.addEventListener("keydown", onKeyDown);
    _activeModalTeardown = close;
    setTimeout(function () {
      if (closed) return;
      const target = opts.initialFocus || focusables()[0];
      if (target && typeof target.focus === "function") target.focus();
    }, 0);
    return close;
  }
  function confirmPaidAction(options) {
    return confirmAction(options, true);
  }
  window.uiConfirmWizardSwitch = function (action) {
    return confirmAction({title: "另一份草稿还没保存", action}, false);
  };
  function confirmAction(options, paid) {
    options = options || {};
    return new Promise(function (resolve) {
      let settled = false;
      const backdrop = document.createElement("div");
      backdrop.className = "modal-backdrop";
      backdrop.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="paid-action-title">' +
        '<div class="modal-header" id="paid-action-title">' + escapeHtml(options.title || "确认生成") + '</div>' +
        '<div class="modal-body"><p>' + escapeHtml(options.action || "将开始一次生成操作。") + '</p>' +
        (!paid ? "" : options.metered
          ? '<div class="alert warn">真实生成按模型用量计费。离线模拟不产生费用。</div>'
          : '<div class="alert warn">启用真实生成服务时，本次操作可能使用人民币额度；离线模式不会使用真实额度。</div>') +
        (paid ? '<p>' + escapeHtml(options.preservation || "已有内容会保留；开始后可在任务记录中查看进度或请求取消。") + '</p>' : '') +
        (options.scope ? '<p><strong>本次范围：</strong>' + escapeHtml(options.scope) + '</p>' : '') +
        '</div><div class="modal-footer">' +
        '<button type="button" class="btn btn-ghost" data-modal-close>取消</button>' +
        (paid ? '<button type="button" class="btn btn-paid" data-paid-action-confirm>确认并开始</button>'
          : '<button type="button" class="btn btn-primary" data-switch-confirm>只提交当前内容</button>') +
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
      backdrop.querySelector(paid ? "[data-paid-action-confirm]" : "[data-switch-confirm]").addEventListener("click", function () { finish(true); });
    });
  }
  function paidLimitScope(prefix, limits) {
    limits = limits || {};
    const parts = [];
    if (prefix) parts.push(prefix);
    if (Number(limits.max_model_requests) > 0) parts.push("最多 " + Number(limits.max_model_requests) + " 次模型请求");
    if (Number(limits.budget_cny) > 0) parts.push("额度上限 " + Number(limits.budget_cny) + " 元");
    if (Number(limits.timeout_minutes) > 0) parts.push("最长等待 " + Number(limits.timeout_minutes) + " 分钟");
    return parts.join("；");
  }
  window.uiConfirmPaidAction = confirmPaidAction;

  function showDeleteModal(name) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
      '<div class="modal-header" id="modal-title">删除作品 《' + escapeHtml(name) + '》</div>' +
      '<div class="modal-body">' +
      '<p>这一步会把整个作品移到回收站，已有内容会保留，之后仍可恢复。</p>' +
      '<p>为了避免误删，请在下方输入 <strong>' + escapeHtml(name) + '</strong> 以确认。</p>' +
      '<div class="field">' +
      '<label for="modal-confirm-input">作品名称</label>' +
      '<input type="text" id="modal-confirm-input" autocomplete="off" placeholder="' +
      escapeHtml(name) + '">' +
      '</div>' +
      '<div id="modal-error"></div>' +
      '</div>' +
      '<div class="modal-footer">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>取消</button>' +
      '<button type="button" class="btn btn-danger" id="modal-confirm-btn" disabled>确认删除</button>' +
      '</div>' +
      '</div>';
    const input = backdrop.querySelector("#modal-confirm-input");
    const confirmBtn = backdrop.querySelector("#modal-confirm-btn");
    const cancel = backdrop.querySelector("[data-modal-close]");
    const errBox = backdrop.querySelector("#modal-error");
    const closeModal = mountModal(backdrop, { initialFocus: input, canClose: function () { return !input.disabled; } });
    input.addEventListener("input", function () {
      confirmBtn.disabled = input.value !== name;
    });
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop || ev.target.hasAttribute("data-modal-close")) {
        closeModal();
      }
    });
    confirmBtn.addEventListener("click", async function () {
      if (input.value !== name || input.disabled) return;
      input.disabled = true;
      cancel.disabled = true;
      setControlBusy(confirmBtn, true, "正在移除");
      errBox.innerHTML = '<div class="alert info">正在移到回收站；已有内容会保留。</div>';
      try {
        const data = await postJson("/api/workspace/" + encodeURIComponent(name) + "/delete",
          { confirm: name });
        window.setPendingToastAndNavigate(
          { kind: "info", msg: "已将《" + name + "》移到回收站" },
          "/library"
        );
      } catch (err) {
        errBox.innerHTML = renderErrorCard(err);
        setControlBusy(confirmBtn, false);
        input.disabled = false;
        cancel.disabled = false;
      }
    });
  }

  // iter071: map internal step ids (jobs.py STEP_HANDLERS keys) to the Chinese
  // the user should actually see — raw ids like "write-book" must never leak
  // into user-facing copy (the leave-guard modal surfaced this). Unknown ids
  // fail closed for unknown ids so a new backend step cannot leak into UI.
  const STEP_LABELS = {
    "normalize": "规范化原文", "split": "切分章节", "extract": "抽取设定",
    "compress": "构建知识库", "bootstrap": "生成实体提案", "apply-bootstrap": "应用实体提案",
    "debate": "生成大纲", "plan-chapters": "规划章节", "write-book": "续写正文",
    "review-chapter": "评审章节", "draft-once-dev": "试写一章",
    "auto-pipeline": "导入并初始化作品", "auto-pipeline-greenfield": "一键开新书",
    "prepare-greenfield": "准备开新书", "prepare-import": "整理导入原文",
    "rebuild-for-start": "重建续写底座", "expand-premise": "扩写设定",
    "continuation-prepare": "回查前情并拟定走向", "continuation-write": "按走向连写",
    "extract-style": "提取文风",
  };
  function stepLabel(step) {
    return Object.prototype.hasOwnProperty.call(STEP_LABELS, step) ? STEP_LABELS[step] : "未识别步骤";
  }
  // iter166: ``job.step`` is a stable top-level job id, while
  // ``job.current_step`` is a progress token and may contain bounded dynamic
  // suffixes (chapter ids, proposal names, retry numbers).  Never feed the
  // latter through STEP_LABELS: that produced the user-visible
  // "未识别步骤" bug and risked exposing internal suffixes.  Recognise only
  // documented exact tokens/prefixes and otherwise fall back to the safe
  // top-level label (or the generic running copy).
  function currentStepLabel(currentStep, jobStep, status) {
    const terminal = String(status || "").toLowerCase();
    if (["succeeded", "failed", "blocked", "aborted", "budget_exceeded", "lost"].indexOf(terminal) >= 0) {
      return statusLabel(terminal);
    }
    const raw = String(currentStep || "");
    const exact = {
      direction: "拟定故事走向", "turn-check": "检查主线与人物命运",
      "extract:search": "检索早期线索", "extract:backfill": "回查前情",
      expand: "扩写故事设定", normalize: "规范化原文", split: "切分章节",
      extract: "抽取章节设定", compress: "构建作品知识库",
      bootstrap: "生成实体提案", "apply-bootstrap": "应用实体提案",
      debate: "生成故事大纲", "debate-decisions": "整理大纲决策",
      "debate-ballot": "汇总大纲投票", "debate-outline": "形成故事大纲",
      plan: "生成章节细纲", "plan-chapters": "生成章节细纲",
      write: "撰写章节正文", review: "评审章节", polish: "润色章节",
      "sync-meta": "整理评审结果", done: "完成当前任务",
      cancelled: "正在取消", timeout: "已到最长等待时间", blocked: "需要补充内容",
    };
    if (Object.prototype.hasOwnProperty.call(exact, raw)) return exact[raw];
    if (raw.startsWith("extract:")) return "抽取章节设定";
    if (raw.startsWith("compress:")) return "构建作品知识库";
    if (raw.startsWith("bootstrap:")) return "生成实体提案";
    if (raw.startsWith("debate-") || raw.startsWith("debate:")) return "生成故事大纲";
    if (/^chapter-\d+$/.test(raw)) return "准备章节正文";
    if (/^chapter-\d+(?:\/retry-\d+)?\/(?:write-attempt-\d+|review-attempt-\d+|review-done-attempt-\d+|polish|style-rewrite|style-rewrite-review|finalize|sync-meta|caveat_continue)$/.test(raw)) {
      if (/\/review(?:-done)?-attempt-\d+$/.test(raw) || raw.endsWith("/style-rewrite-review")) return "评审章节";
      if (raw.endsWith("/polish") || raw.endsWith("/style-rewrite")) return "润色章节";
      if (raw.endsWith("/sync-meta") || raw.endsWith("/finalize")) return "整理评审结果";
      return "撰写章节正文";
    }
    return Object.prototype.hasOwnProperty.call(STEP_LABELS, jobStep) ? STEP_LABELS[jobStep] : "任务处理中";
  }
  const PAID_NOVEL_JOB_STEPS = new Set([
    "continuation-prepare", "continuation-write",
    "extract", "compress", "bootstrap", "debate", "plan-chapters", "write-book",
    "review-chapter", "draft-once-dev", "auto-pipeline-greenfield",
    "auto-pipeline", "prepare-greenfield", "rebuild-for-start", "expand-premise", "extract-style",
  ]);
  function isPaidNovelJobStep(step) {
    return PAID_NOVEL_JOB_STEPS.has(String(step || ""));
  }

  // iter072 (#2): the leave-guard's primary button must name where it goes.
  // iter071 only split "/" (回首页) vs everything-else (去书架), so /trash,
  // /settings, /wizard and a sidebar workspace switch all mislabelled as
  // "去书架". Map each real destination; /w/{name}/ becomes "切到《name》".
  function leaveDestinationLabel(href) {
    if (href === "/") return "回首页";
    if (href === "/library") return "去书架";
    if (href === "/trash") return "去回收站";
    if (href === "/settings") return "去设置";
    if (href === "/wizard") return "去新建";
    // /w/{name}/... → switch workspace. Parse with string ops (the JS lives in
    // a non-raw Python string, where an escaped slash inside a regex literal
    // would trip a Python SyntaxWarning).
    const h = href || "";
    if (h.indexOf("/w/") === 0) {
      const rest = h.slice(3);
      const slash = rest.indexOf("/");
      let nm = slash >= 0 ? rest.slice(0, slash) : rest;
      if (nm) {
        try { nm = decodeURIComponent(nm); } catch (e) { /* stray % — use raw */ }
        return "切到《" + nm + "》";
      }
    }
    return "离开本页";
  }

  // iter070: leave-guard. The three in-app "leave this workspace" links (⌂→/,
  // brand & first breadcrumb→/library) carry data-leave-guard. On click we
  // SYNCHRONOUSLY preventDefault — an async job check can't beat the browser's
  // navigation otherwise — then ask /jobs/recent whether this workspace has a
  // pending/running job. None → navigate immediately. Active → a 3-way modal
  // (stay / cancel+leave / leave with jobs continuing in the background). We
  // only treat pending/running as active: historicalJobStatus() omits
  // "succeeded", so reusing it would falsely block a just-finished run. No
  // beforeunload — tab close / refresh stay unguarded (jobs survive anyway).
  let leaveGuardDelegateBound = false;
  // iter073 (codex E): guard the leave-check against an async race. Each click
  // bumps leaveGuardSeq and captures it; a /jobs/active response is honored only
  // if its seq is still the latest, so a slow first click can't navigate to its
  // (now-stale) destination after a second click. leaveGuardModalOpen collapses
  // rapid double-clicks to a single modal — the open modal keeps its ORIGINAL
  // destination and never silently jumps elsewhere.
  let leaveGuardSeq = 0;
  let leaveGuardModalOpen = false;
  const dirtyEditorRegistry = new Map();
  function registerDirtyEditor(key, editor) {
    dirtyEditorRegistry.set(key, editor);
    return function () { dirtyEditorRegistry.delete(key); };
  }
  function dirtyEditors() {
    return Array.from(dirtyEditorRegistry.values()).filter(function (editor) {
      try { return !!editor.isDirty(); } catch (e) { return false; }
    });
  }
  // A successful response acknowledges only the values actually submitted.
  function captureEditSnapshot(root, controls) {
    const fields = controls || (root.matches && root.matches("input,textarea,select")
      ? [root] : Array.from(root.querySelectorAll("input,textarea,select")));
    return { root: root, fields: fields, explicit: !!controls, values: fields.map(function (field) { return field.value; }) };
  }
  function acknowledgeEditSnapshot(snapshot) {
    if (!snapshot.root.isConnected || snapshot.fields.some(function (field) { return !field.isConnected; })) return false;
    const current = snapshot.explicit ? snapshot.fields : captureEditSnapshot(snapshot.root).fields;
    const changed = current.length !== snapshot.fields.length || current.some(function (field, index) {
      return field !== snapshot.fields[index] || field.value !== snapshot.values[index];
    });
    if (changed) {
      snapshot.root.dataset.dirty = "1";
      snapshot.fields.forEach(function (field) { field.dataset.dirty = "1"; });
      showToast("已保存提交时的内容；仍有新的修改尚未保存", "warn");
      return false;
    }
    delete snapshot.root.dataset.dirty;
    snapshot.fields.forEach(function (field) { delete field.dataset.dirty; });
    return true;
  }
  async function clickAndAwaitClean(button, isDirty) {
    if (!button || button.disabled) return false;
    button.click();
    for (let i = 0; i < 600; i++) {
      await new Promise(function (resolve) { setTimeout(resolve, 50); });
      if (!isDirty()) return true;
      if (i > 1 && !button.disabled) return false;
    }
    return false;
  }
  window.addEventListener("beforeunload", function (event) {
    if (!dirtyEditors().length) return;
    event.preventDefault();
    event.returnValue = "";
  });
  function classifyNavigation(href) {
    const target = new URL(href || window.location.href, window.location.href);
    const current = new URL(window.location.href);
    if (target.origin === current.origin && target.pathname === current.pathname && target.search === current.search) return "same-document";
    const prefix = window.WORKSPACE_NAME ? "/w/" + encodeURIComponent(window.WORKSPACE_NAME) + "/" : "";
    if (target.origin === current.origin && prefix && (target.pathname + "/").indexOf(prefix) === 0) return "same-workspace";
    if (target.origin === current.origin && target.pathname.indexOf("/w/") === 0) return "switch-workspace";
    return "leave-workspace";
  }
  function navigateNow(href) { window.location.href = href; }
  function ensureLeaveGuardDelegate() {
    if (leaveGuardDelegateBound) return;
    leaveGuardDelegateBound = true;
    // New edits supersede any earlier intent to leave while checking active jobs.
    document.addEventListener("input", function () { ++leaveGuardSeq; });
    document.addEventListener("click", function (ev) {
      const link = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
      if (!link) return;
      if (!window.WORKSPACE_NAME) return;  // no workspace context → nothing to guard
      if (link.target === "_blank" || link.hasAttribute("download")) return;
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button === 1) return;
      const href = link.getAttribute("href") || "/";
      ev.preventDefault();  // synchronous — must precede the async check
      requestNavigation(href);
    });
  }
  function guardedNavigate(href) {
    requestNavigation(href);
  }
  function requestNavigation(href) {
    if (leaveGuardModalOpen) return;
    ++leaveGuardSeq; // Invalidate a pending cross-workspace check even on a same-book jump.
    const kind = classifyNavigation(href);
    if (kind === "same-document") { navigateNow(href); return; }
    const dirty = dirtyEditors();
    if (dirty.length) {
      leaveGuardModalOpen = true;
      showDirtyLeaveModal(href, kind, dirty);
      return;
    }
    continueNavigation(href, kind);
  }
  function continueNavigation(href, kind, discard) {
    function leave(toast) {
      if (discard) discard();
      if (toast) window.setPendingToastAndNavigate(toast, href);
      else navigateNow(href);
    }
    if (kind === "same-document" || kind === "same-workspace") { leave(); return; }
    const seq = ++leaveGuardSeq;
    checkLeaveGuard(href, seq, leave);
  }
  function showDirtyLeaveModal(href, kind, editors) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="dirty-leave-title">' +
      '<div class="modal-header" id="dirty-leave-title">还有未保存的修改</div>' +
      '<div class="modal-body"><p>' + escapeHtml(editors.map(function (editor) { return editor.label; }).join('、')) +
      '尚未保存。可以继续编辑、放弃修改，或保存全部后继续。</p>' +
      '<div id="dirty-leave-error" role="status" aria-live="polite"></div></div>' +
      '<div class="modal-footer modal-footer-equal">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>继续编辑</button>' +
      '<button type="button" class="btn btn-danger" data-discard-dirty>放弃修改</button>' +
      '<button type="button" class="btn btn-primary" data-save-dirty-leave>保存全部并继续</button>' +
      '</div></div>';
    const stayBtn = backdrop.querySelector("[data-modal-close]");
    const discardBtn = backdrop.querySelector("[data-discard-dirty]");
    const saveLeaveBtn = backdrop.querySelector("[data-save-dirty-leave]");
    const errorBox = backdrop.querySelector("#dirty-leave-error");
    let saving = false;
    const closeModal = mountModal(backdrop, {
      initialFocus: stayBtn,
      canClose: function () { return !saving; },
      onClose: function () {
        leaveGuardModalOpen = false;
        const first = editors[0];
        if (first && first.focus) first.focus();
      },
    });
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop || ev.target.hasAttribute("data-modal-close")) closeModal();
    });
    discardBtn.addEventListener("click", function () {
      closeModal();
      continueNavigation(href, kind, function () {
        editors.forEach(function (editor) { if (editor.discard) editor.discard(); });
      });
    });
    saveLeaveBtn.addEventListener("click", async function () {
      if (saving) return;
      saving = true;
      setControlBusy(saveLeaveBtn, true, "正在保存");
      discardBtn.disabled = true;
      stayBtn.disabled = true;
      const failed = [];
      workbenchBulkSaving = true;
      try {
        for (const editor of editors) {
          let stillDirty = false;
          try { stillDirty = !!editor.isDirty(); } catch (e) { stillDirty = true; }
          if (!stillDirty) continue;
          try { if (!editor.save || !(await editor.save())) failed.push(editor); }
          catch (e) { failed.push(editor); }
        }
      } finally {
        workbenchBulkSaving = false;
        saving = false;
      }
      dirtyEditors().forEach(function (editor) { if (failed.indexOf(editor) === -1) failed.push(editor); });
      if (!failed.length) {
        closeModal();
        continueNavigation(href, kind);
        return;
      }
      errorBox.textContent = failed.map(function (editor) { return editor.label; }).join('、') + "没有保存成功；输入仍保留。";
      setControlBusy(saveLeaveBtn, false);
      discardBtn.disabled = false;
      stayBtn.disabled = false;
      saveLeaveBtn.focus();
    });
  }
  async function checkLeaveGuard(href, seq, leave) {
    let active = [];
    try {
      // iter071 (codex F2): /jobs/active reads the in-memory pool directly, so a
      // just-enqueued pending job (started_at=None) can't be truncated out the
      // way /jobs/recent?n=10 could once enough terminal rows piled up. The
      // endpoint already returns only pending/running; the filter is a harmless
      // double guard against any future shape drift.
      const data = await fetchJson(wsUrl("/jobs/active"));
      if (seq !== leaveGuardSeq) return;  // a newer click superseded this one
      active = (data.jobs || []).filter(function (j) {
        return j.status === "pending" || j.status === "running";
      });
    } catch (err) {
      if (seq !== leaveGuardSeq) return;
      leave();  // fail open — don't trap the user on a fetch error
      return;
    }
    if (seq !== leaveGuardSeq) return;
    if (!active.length) {
      leave();
      return;
    }
    leaveGuardModalOpen = true;
    showLeaveGuardModal(href, active, leave);
  }
  function showLeaveGuardModal(href, activeJobs, leave) {
    const n = activeJobs.length;
    const leaveLabel = leaveDestinationLabel(href);
    // iter071 (codex F5): show Chinese step names (续写正文…), never raw ids.
    const steps = activeJobs.map(function (j) { return stepLabel(j.step); }).join("、");
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    // iter071 (codex F6): modal-footer-equal makes the three choices equal-width
    // and single-line; labels are kept short ("取消并离开"/"去书架") so they don't
    // wrap into the ragged, mismatched buttons the 3-way modal showed before. The
    // "任务后台继续" caveat lives in the body copy, so the leave button needn't
    // repeat it.
    backdrop.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="leave-guard-title">' +
      '<div class="modal-header" id="leave-guard-title">当前作品有任务正在运行</div>' +
      '<div class="modal-body">' +
      '<p>《' + escapeHtml(window.WORKSPACE_NAME) + '》还有 ' + n + ' 个任务在跑（' +
      escapeHtml(steps) + '）。<strong>离开本页不会停止它们</strong>，任务会在后台继续，' +
      '稍后可在任务页查看进度。</p>' +
      '<div id="leave-guard-error"></div>' +
      '</div>' +
      '<div class="modal-footer modal-footer-equal">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>留在本页</button>' +
      '<button type="button" class="btn btn-danger" id="leave-guard-cancel-leave">取消并离开</button>' +
      '<button type="button" class="btn btn-primary" id="leave-guard-leave">' +
      escapeHtml(leaveLabel) + '</button>' +
      '</div>' +
      '</div>';
    const errBox = backdrop.querySelector("#leave-guard-error");
    const leaveBtn = backdrop.querySelector("#leave-guard-leave");
    const cancelLeaveBtn = backdrop.querySelector("#leave-guard-cancel-leave");
    const stayBtn = backdrop.querySelector("[data-modal-close]");
    // iter072 (#6): focus starts on the least-destructive "留在本页" (iter071
    // F3 intent), and the shared helper adds the Tab trap + focus-restore.
    // iter073 (codex E): onClose resets the single-modal guard on every
    // non-navigating close (stay / backdrop / Esc) so future leave clicks work.
    let cancelling = false;
    const closeModal = mountModal(backdrop, {
      initialFocus: stayBtn,
      canClose: function () { return !cancelling; },
      onClose: function () { leaveGuardModalOpen = false; },
    });
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop || ev.target.hasAttribute("data-modal-close")) closeModal();
    });
    leaveBtn.addEventListener("click", function () {
      leave();  // jobs keep running server-side
    });
    cancelLeaveBtn.addEventListener("click", async function () {
      if (cancelling) return;
      cancelling = true;
      stayBtn.disabled = leaveBtn.disabled = true;
      cancelLeaveBtn.disabled = true;
      errBox.innerHTML = '<div class="alert info">正在请求取消…</div>';
      // best-effort: a job may finish between the check and the cancel (cancel
      // API returns 409); swallow per-job errors and leave regardless — the
      // user's intent is to navigate away.
      const results = await Promise.all(activeJobs.map(function (j) {
        if (j.cancel_requested) return true;
        return postJson(wsUrl("/job/" + encodeURIComponent(j.job_id) + "/cancel")).then(() => true, () => false);
      }));
      leave(results.every(Boolean)
        ? { kind: "info", msg: "已请求取消 " + n + " 个任务" }
        : { kind: "warn", msg: "部分取消请求未能确认，请在原作品核对任务记录" });
    });
  }
