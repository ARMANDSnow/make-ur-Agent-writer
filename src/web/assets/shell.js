  const ws = window.WORKSPACE_NAME || "";
  const pageKind = window.PAGE_KIND || "";
  // iter063 Part C: CTA_ACTIONS is DERIVED from the injected readiness catalog
  // (window.READINESS_CATALOG, sourced from src/readiness_catalog.py) so the
  // three former copies — here / errors._READINESS / book_runner._primary_blocker
  // — can no longer drift. label/action/cta_label/hint map from
  // label/cta_action/cta_label/cause. plan_fingerprint_stale is a frontend-only
  // synthetic kind (produced by jobActionKind, not a real readiness blocker), so
  // it stays defined locally.
  const CTA_ACTIONS = (function () {
    const out = {};
    const cat = window.READINESS_CATALOG || {};
    const hints = {
      start_point_missing: "先选择从原作哪一章之后开始续写。",
      kb_missing: "先在工作台生成作品知识与角色设定。",
      extraction_coverage_missing: "起点附近的设定提取待补充，请重建续写底座。",
      outline_missing: "先生成或检查全书走向，再进入章节续写。",
      outline_stale: "大纲与当前起点不一致，请重新生成；已写正文不受影响。",
      outline_drift_severe: "近期剧情与大纲差异明显，建议重新生成大纲后再续写。",
      chapter_plan_missing: "续写前需要先生成本章计划。",
      chapter_plan_invalid: "章节计划无法读取，重新生成即可；已写正文不受影响。",
      retry_exhausted: "已有草稿未达通过门槛，可查看后重新开始。",
      preflight_failed: "当前运行条件尚未通过检查，请先查看待办。",
      foreshadowing_overdue: "有必须回收的伏笔尚未处理。",
      unknown: "续写条件尚未满足，请查看检查详情。",
    };
    for (const kind in cat) {
      if (!Object.prototype.hasOwnProperty.call(cat, kind)) continue;
      const spec = cat[kind] || {};
      out[kind] = {
        label: spec.label,
        action: spec.cta_action,
        cta_label: spec.cta_label,
        hint: hints[kind] || "请检查当前作品状态后再继续。",
      };
    }
    // iter 050 (B3-hint): the whole fingerprint failure family
    // (plan_fingerprint_mismatch / chapter_NN_plan_item_fingerprint_* /
    // start_point_fingerprint_*) maps here via jobActionKind.
    out.plan_fingerprint_stale = {
      label: "细纲已变更/过期",
      action: "run_plan_chapters",
      cta_label: "重新生成细纲",
      hint: "细纲在写作后被修改或重新生成。可重写受影响章节，或重新生成细纲后再续写。",
    };
    return out;
  })();
  const WRITE_PRESETS = {
    trial: { tier: "low", chapters: 1, max_retries: 1, budget_cny: 2, auto_advance: false },
    production: { tier: "mid", chapters: 1, max_retries: 2, budget_cny: 6, auto_advance: true },
    strict: { tier: "high", chapters: 1, max_retries: 3, budget_cny: 6, auto_advance: true },
  };
  const NOVEL_STAGE_LIMITS = Object.freeze({
    "expand-premise": { budget_cny: 1, timeout_minutes: 15, max_model_requests: 2 },
    "prepare-greenfield": { budget_cny: 3, timeout_minutes: 15, max_model_requests: 10 },
    "rebuild-for-start": { budget_cny: 3, timeout_minutes: 15, max_model_requests: 32 },
    debate: { budget_cny: 8, timeout_minutes: 60, max_model_requests: 45 },
    "plan-chapters": { budget_cny: 2, timeout_minutes: 15, max_model_requests: 3 },
    "write-book": { budget_cny: 6, timeout_minutes: 45, max_model_requests: 20 },
  });

  // ---- shared helpers ----------------------------------------------------
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function setControlBusy(control, busy, label) {
    if (!control) return;
    if (busy) {
      if (control.getAttribute("aria-busy") !== "true") {
        control.dataset.uiIdleLabel = control.textContent.trim();
        control.dataset.uiWasDisabled = control.disabled ? "1" : "0";
      }
      control.disabled = true;
      control.setAttribute("aria-busy", "true");
      if (label) control.textContent = label;
    } else {
      control.disabled = control.dataset.uiWasDisabled === "1" || control.dataset.workbenchLocked === "1";
      control.removeAttribute("aria-busy");
      if (control.dataset.uiIdleLabel) control.textContent = control.dataset.uiIdleLabel;
      delete control.dataset.uiIdleLabel;
      delete control.dataset.uiWasDisabled;
    }
  }
  function setFormSubmitBusy(form, busy, label) {
    if (!form) return;
    if (busy) form.setAttribute("aria-busy", "true");
    else form.removeAttribute("aria-busy");
    const controls = Array.prototype.slice.call(form.querySelectorAll('button[type="submit"], input[type="submit"]'));
    if (form.id) {
      document.querySelectorAll('[form="' + CSS.escape(form.id) + '"]').forEach(function (control) {
        if (controls.indexOf(control) < 0) controls.push(control);
      });
    }
    controls.forEach(function (control) { setControlBusy(control, busy, label); });
  }
  // iter 050 (D1): keep status + payload on the thrown error and translate
  // the bare "workspace busy" 409 into an actionable message. Every caller
  // that renders err.message gets the friendly text for free.
  function _httpError(res, data) {
    let msg = data.error || ("HTTP " + res.status);
    if (res.status === 409 && data.running_job_id) {
      msg = "当前作品已有任务正在处理。请等待完成，或前往任务记录查看并请求取消。";
    }
    const err = new Error(msg);
    err.status = res.status;
    err.payload = data;
    return err;
  }
  // iter062: one fetch wrapper that classifies failures into friendly codes
  // (network / timeout / bad_json) so every caller's catch can renderErrorCard.
  // Polling endpoints opt out of the 30s timeout (long jobs are expected).
  const POLL_URL_RE = /(\/job\/|\/jobs\/recent|\/readiness|\/logs\/tail|\/status|\/cost)/;
  async function _fetchWrapped(url, opts) {
    opts = opts || {};
    let controller = null, timer = null;
    const isPoll = opts.poll || POLL_URL_RE.test(url);
    if (!isPoll && typeof AbortController !== "undefined") {
      controller = new AbortController();
      opts = Object.assign({}, opts, { signal: controller.signal });
      timer = setTimeout(function () { controller.abort(); }, 30000);
    }
    let res;
    try {
      res = await fetch(url, opts);
    } catch (e) {
      const aborted = e && e.name === "AbortError";
      const err = new Error((aborted ? FRONT_ERROR_CATALOG.timeout : FRONT_ERROR_CATALOG.network).title);
      err.code = aborted ? "timeout" : "network";
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
    let data;
    try {
      data = await res.json();
    } catch (parseErr) {
      if (!res.ok) { const he = new Error("HTTP " + res.status); he.status = res.status; throw he; }
      const be = new Error(FRONT_ERROR_CATALOG.bad_json.title); be.code = "bad_json"; throw be;
    }
    if (!res.ok) throw _httpError(res, data);
    return data;
  }
  async function fetchJson(url, opts) {
    return _fetchWrapped(url, opts);
  }
  async function postJson(url, payload, opts) {
    return _fetchWrapped(url, Object.assign({
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Workspace-Mutation-Intent": "mutate-v1",
      },
      body: JSON.stringify(payload || {}),
    }, opts || {}));
  }
  async function putJson(url, payload, opts) {
    return _fetchWrapped(url, Object.assign({
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Workspace-Mutation-Intent": "mutate-v1",
      },
      body: JSON.stringify(payload || {}),
    }, opts || {}));
  }
  async function postModelRun(url, payload) {
    try {
      const data = await _fetchWrapped(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Model-Action-Intent": "run-v1",
        },
        body: JSON.stringify(payload || {}),
      });
      if (!data || typeof data.job_id !== "string" || !/^[a-f0-9]{32}$/.test(data.job_id)) {
        throw new Error("unconfirmed_job");
      }
      return data;
    } catch (err) {
      throw modelSubmissionError(err);
    }
  }
  function modelSubmissionError(err) {
    if (err.status >= 400 && err.status < 500 && err.status !== 408) return err;
    const uncertain = new Error("submission_unknown");
    uncertain.code = "submission_unknown";
    return uncertain;
  }
  function wsUrl(suffix) {
    return "/api/workspace/" + encodeURIComponent(ws) + suffix;
  }
  function wsHref(suffix) {
    return "/w/" + encodeURIComponent(ws) + suffix;
  }
  let shellControlsBound = false;
  function initShellControls() {
    if (shellControlsBound) return;
    shellControlsBound = true;
    const sidebar = document.querySelector(".sidebar");
    const overlay = document.querySelector(".sidebar-overlay");
    const navToggles = Array.from(document.querySelectorAll("[data-sidebar-toggle]"));
    const topbarToggle = document.querySelector("[data-topbar-menu-toggle]");
    const topbarActions = document.querySelector(".topbar-actions");
    const main = document.querySelector(".main");
    const page = document.querySelector(".page");
    const topbar = topbarActions && topbarActions.closest(".topbar");
    const topbarWrap = topbarActions && topbarActions.closest(".topbar-actions-wrap");
    const shellApp = document.querySelector(".app");
    const sidebarInerted = new Set();
    const topbarInerted = new Set();
    let sidebarTrigger = null;
    let topbarTrigger = null;
    if (topbarToggle && topbarActions && !topbarActions.textContent.trim()) {
      topbarToggle.hidden = true;
    }
    function setExpanded(buttons, open) {
      buttons.forEach(function (button) { button.setAttribute("aria-expanded", open ? "true" : "false"); });
    }
    function firstFocusable(root) {
      return root && root.querySelector('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])');
    }
    function clearManagedInert(nodes) {
      nodes.forEach(function (node) { node.inert = false; });
      nodes.clear();
    }
    function inertAppSiblings(excluded, managed) {
      if (!shellApp) return;
      Array.from(shellApp.children).forEach(function (child) {
        if (excluded.indexOf(child) >= 0) return;
        if (!child.inert) {
          child.inert = true;
          managed.add(child);
        }
      });
    }
    function inertMainSiblings(excluded, managed) {
      if (!main) return;
      Array.from(main.children).forEach(function (child) {
        if (excluded.indexOf(child) >= 0) return;
        if (!child.inert) {
          child.inert = true;
          managed.add(child);
        }
      });
    }
    function closeSidebar(restore) {
      if (sidebar) sidebar.classList.remove("open");
      if (overlay) overlay.classList.remove("open");
      setExpanded(navToggles, false);
      clearManagedInert(sidebarInerted);
      if (restore && sidebarTrigger && sidebarTrigger.focus) sidebarTrigger.focus();
      sidebarTrigger = null;
    }
    function closeTopbarMenu(restore) {
      if (topbarActions) topbarActions.classList.remove("open");
      if (topbarToggle) topbarToggle.setAttribute("aria-expanded", "false");
      if (page) page.inert = false;
      if (sidebar) sidebar.inert = false;
      if (topbar) Array.from(topbar.children).forEach(function (child) { if (child !== topbarWrap) child.inert = false; });
      clearManagedInert(topbarInerted);
      if (restore && topbarTrigger && topbarTrigger.focus) topbarTrigger.focus();
      topbarTrigger = null;
    }
    if (navToggles.length && sidebar && overlay) {
      navToggles.forEach(function (navToggle) {
        navToggle.addEventListener("click", function () {
          const open = !sidebar.classList.contains("open");
          sidebar.classList.toggle("open", open);
          overlay.classList.toggle("open", open);
          setExpanded(navToggles, open);
          if (open) {
            sidebarTrigger = navToggle;
            closeTopbarMenu(false);
            inertAppSiblings([sidebar, overlay], sidebarInerted);
            const target = firstFocusable(sidebar);
            if (target) setTimeout(function () { target.focus(); }, 0);
          } else closeSidebar(true);
        });
      });
      overlay.addEventListener("click", function () { closeSidebar(true); });
      sidebar.addEventListener("click", function (ev) {
        if (ev.target.closest("[data-sidebar-close], a")) closeSidebar(true);
      });
    }
    if (topbarToggle && topbarActions) {
      topbarToggle.addEventListener("click", function (ev) {
        ev.stopPropagation();
        const open = !topbarActions.classList.contains("open");
        topbarActions.classList.toggle("open", open);
        topbarToggle.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          topbarTrigger = topbarToggle;
          closeSidebar(false);
          if (page) page.inert = true;
          if (sidebar) sidebar.inert = true;
          if (topbar) Array.from(topbar.children).forEach(function (child) { if (child !== topbarWrap) child.inert = true; });
          inertMainSiblings([topbar], topbarInerted);
          inertAppSiblings([main], topbarInerted);
          const target = firstFocusable(topbarActions);
          if (target) setTimeout(function () { target.focus(); }, 0);
        } else closeTopbarMenu(true);
      });
      document.addEventListener("click", function (ev) {
        if (!topbarActions.classList.contains("open")) return;
        if (!ev.target.closest(".topbar-actions-wrap") || ev.target.closest(".topbar-actions a")) closeTopbarMenu(true);
      });
    }
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !ev.isComposing && !_activeModalTeardown) {
        closeSidebar(true);
        closeTopbarMenu(true);
      }
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 960) closeSidebar(false);
      if (window.innerWidth > 768 && topbarActions && topbarActions.classList.contains("open")) closeTopbarMenu(false);
    });
    ensureLeaveGuardDelegate();
  }
  function statusBadge(status) {
    const raw = String(status || "blocked");
    const token = raw.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "blocked";
    const cls = token === "submission_unknown" || !Object.prototype.hasOwnProperty.call(STATUS_LABELS, raw.toLowerCase()) ? "unknown" : token;
    return '<span class="badge ' + escapeHtml(cls) + '">' + escapeHtml(statusLabel(raw)) + "</span>";
  }
  const STATUS_LABELS = {
    succeeded: "已完成", completed: "已完成", ok: "已完成", ready: "可以开始",
    pending: "等待中", queued: "等待中", running: "处理中", generating: "处理中",
    failed: "未完成", error: "未完成", retry_error: "未完成", blocked: "需要补充", warn: "需要留意",
    aborted: "已取消", cancelled: "已取消", canceled: "已取消",
    budget_exceeded: "额度不足", stale: "需要更新", lost: "状态丢失",
    request_not_sent: "请求确定未发送", provider_rejected: "Provider 已拒绝",
    submission_unknown: "提交状态未知",
  };
  function statusLabel(status) {
    const raw = String(status || "").toLowerCase();
    return Object.prototype.hasOwnProperty.call(STATUS_LABELS, raw) ? STATUS_LABELS[raw] : "状态待确认";
  }
  function verdictBadge(verdict) {
    if (!verdict) return '<span class="badge no-dot">—</span>';
    const v = String(verdict).toLowerCase();
    const cls = v === "approve" ? "approve" : v === "reject" ? "reject" : "abstain";
    return '<span class="badge ' + cls + '">' + escapeHtml(verdictLabel(v)) + "</span>";
  }
  function verdictLabel(verdict) {
    const labels = { approve: "通过", reject: "驳回", abstain: "待定", failure: "未完成" };
    return labels[String(verdict || "").toLowerCase()] || "状态待确认";
  }
  function finiteStyleNumber(value) {
    if (value == null || typeof value === "boolean") return null;
    if (typeof value === "string" && !value.trim()) return null;
    // Arrays and objects are never numeric fields, even if Number([]) happens
    // to coerce to zero. Keep badges and detail tables on the same strict path.
    if (typeof value === "object") return null;
    let number;
    try { number = Number(value); } catch (e) { return null; }
    return Number.isFinite(number) ? number : null;
  }
  function styleDriftBadge(drift) {
    if (!drift || !drift.status) {
      return '<span class="badge no-dot badge-muted">文风未检测</span>';
    }
    const severity = drift.severity ? String(drift.severity).toLowerCase() : "skipped";
    const score = finiteStyleNumber(drift.style_drift_score);
    const cls = severity === "ok" ? "approve" : severity === "warn" ? "warn" : severity === "red" ? "reject" : "no-dot badge-muted";
    const severityLabels = { ok: "文风稳定", warn: "文风需留意", red: "文风偏离明显", skipped: "文风未检查" };
    const label = (severityLabels[severity] || "文风状态待确认") +
      (severity !== "skipped" && Number.isFinite(score) ? " " + score.toFixed(2) : "");
    return '<span class="badge ' + cls + '">' + escapeHtml(label) + "</span>";
  }
  function styleRewriteBadge(meta) {
    if (!meta || meta.style_drift_unresolved !== true) return "";
    return '<span class="badge warn">文风改写未解决</span>';
  }
  function mutedStatusBadge(status) {
    return '<span class="badge no-dot badge-muted">' + escapeHtml(statusLabel(status)) + "</span>";
  }
  function tableScroll(html) {
    return '<div class="table-scroll">' + html + "</div>";
  }
  function historicalJobStatus(status) {
    return ["lost", "failed", "blocked", "aborted", "budget_exceeded"].indexOf(status || "") >= 0;
  }
  function isSubmissionUnknown(job) {
    return !!job && (job.status === "submission_unknown" ||
      job.reconciliation_reason === "submission_unknown" ||
      job.result_summary?.failure_reason === "submission_unknown");
  }
  function ctaConfig(kind, fallback) {
    const base = CTA_ACTIONS[kind] || {};
    return {
      label: fallback && fallback.label || base.label || "需要处理",
      action: fallback && fallback.cta_action || base.action || "show_diagnostics",
      cta_label: fallback && fallback.cta_label || base.cta_label || "查看诊断",
      hint: base.hint || "请检查当前作品状态后再继续。",
    };
  }
  function renderCtaButton(kind, fallback, cls) {
    const cfg = ctaConfig(kind, fallback || {});
    return '<button type="button" class="btn ' + escapeHtml(cls || "btn-primary") +
      '" data-cta-action="' + escapeHtml(cfg.action) + '">' + escapeHtml(cfg.cta_label) + "</button>";
  }
  let ctaActionsBound = false;
  function bindCtaActions() {
    if (ctaActionsBound) return;
    ctaActionsBound = true;
    document.addEventListener("click", function (ev) {
      const btn = ev.target && ev.target.closest ? ev.target.closest("[data-cta-action]") : null;
      if (!btn) return;
      const action = btn.getAttribute("data-cta-action") || "";
      if (action === "go_continuation") {
        requestNavigation(wsHref("/continuation"));
        return;
      }
      if (action === "go_plan") {
        requestNavigation(wsHref("/plan"));
        return;
      }
      if (action === "scroll_to_start_point") {
        if (document.getElementById("start-point-form")) scrollAndFocus("start-point-form", "start_point");
        else requestNavigation(ws ? wsHref("/continue") + "#start-point-form" : "/library");
        return;
      }
      if (action === "run_plan_chapters") {
        if (document.getElementById("plan-form")) scrollAndFocus("plan-form", "target_chapters");
        else gotoStage("stage-plan-card", "plan-chapters-form");
        return;
      }
      if (action === "retry_write_book") {
        const explicitChapter = Number(btn.getAttribute("data-write-recovery-chapter") || 0);
        openWriteRecovery(explicitChapter || resolveWriteRecoveryChapter(), btn);
        return;
      }
      if (action === "reload") {
        window.location.reload();
        return;
      }
      if (action === "go_jobs") {
        requestNavigation(ws ? wsHref("/jobs") : "/library");
        return;
      }
      if (action === "go_workbench") {
        requestNavigation(ws ? wsHref("/workbench") : "/library");
        return;
      }
      // iter068 (Cluster E): the generate-* CTAs. The forms that actually run
      // these jobs live on the workbench stage cards — on the workbench page we
      // smooth-scroll to the card; elsewhere (continue page, which has no
      // stage-prepare-card / stage-outline-card) we navigate to the workbench
      // with the anchor. kb_missing / extraction_coverage_missing both route to
      // stage ① (生成设定 / 重建续写底座); outline_missing/stale to stage ②.
      if (action === "run_prepare" || action === "run_rebuild_for_start") {
        gotoStage("stage-prepare-card", "prepare-form");
        return;
      }
      if (action === "run_debate") {
        gotoStage("stage-outline-card", "outline-form");
        return;
      }
      // show_diagnostics (and any unknown action) falls through to open the
      // readiness diagnostics panel below.
      const details = document.querySelector("#readiness-panel details");
      if (details) {
        details.open = true;
        details.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }
  function scrollAndFocus(formId, fieldName) {
    const form = document.getElementById(formId);
    if (!form) return;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    const field = form.elements && form.elements[fieldName];
    if (field && field.focus) setTimeout(function () { field.focus(); }, 250);
  }
  function resolveWriteRecoveryChapter() {
    if (lastWorkbenchStatus && Number.isInteger(Number(lastWorkbenchStatus.retry_chapter))) {
      return Number(lastWorkbenchStatus.retry_chapter);
    }
    const form = document.getElementById("write-book-form");
    const value = form && form.elements && form.elements.resume_from ? Number(form.elements.resume_from.value) : 0;
    return Number.isInteger(value) && value >= 1 && value <= 9999 ? value : 0;
  }
  function writeRecoveryParams(chapter) {
    const form = document.getElementById("write-book-form");
    const limits = NOVEL_STAGE_LIMITS["write-book"];
    function positiveBounded(name, fallback, maximum) {
      const control = form && form.elements ? form.elements[name] : null;
      const value = control ? Number(control.value) : fallback;
      return Number.isFinite(value) && value > 0 ? Math.min(value, maximum) : fallback;
    }
    return {
      chapter: chapter,
      tier: form && form.elements && form.elements.tier ? form.elements.tier.value || "mid" : "mid",
      budget_cny: positiveBounded("budget_cny", limits.budget_cny, limits.budget_cny),
      timeout_minutes: positiveBounded("timeout_minutes", limits.timeout_minutes, limits.timeout_minutes),
      max_model_requests: Math.floor(positiveBounded("max_model_requests", limits.max_model_requests, 160)),
    };
  }
  function writeRecoveryStateCopy(state) {
    const copy = {
      not_needed: "这一章当前不需要强制恢复，请刷新页面查看最新评审状态。",
      needs_review: "草稿仍需处理，但尚无可安全重生成的完整证据；请先查看评审意见。",
      busy: "当前作品还有任务正在处理。请等待任务结束或先请求取消，系统不会自动重复提交。",
      reconciliation_required: "上一项写作任务状态无法确认，需要先到任务记录对账；系统不会自动重复提交。",
      blocked: "当前章节不符合安全恢复条件，没有启动新任务。",
    };
    return copy[state] || "恢复资格无法确认，没有启动新任务。";
  }
  async function openWriteRecovery(chapter, trigger) {
    chapter = Number(chapter);
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > 9999) {
      showToast("无法确认需要恢复的章节，请刷新作品状态", "error");
      return;
    }
    setControlBusy(trigger, true, "正在检查");
    let recovery;
    try {
      recovery = await fetchJson(wsUrl("/write-recovery?chapter=" + encodeURIComponent(chapter)));
    } catch (err) {
      showToast("恢复检查失败：" + errTitle(err), "error");
      setControlBusy(trigger, false);
      return;
    }
    setControlBusy(trigger, false);
    const eligible = recovery && recovery.state === "eligible" && typeof recovery.state_fingerprint === "string";
    const params = writeRecoveryParams(chapter);
    let committed = false;
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="write-recovery-title">' +
      '<div class="modal-header" id="write-recovery-title">恢复第 ' + escapeHtml(chapter) + ' 章</div>' +
      '<div class="modal-body">' +
      (eligible
        ? '<p>这一章已有未通过评审的失败稿。你可以先查看内容，再决定是否重新生成。</p>' +
          '<div class="alert warn"><strong>恢复范围只有第 ' + escapeHtml(chapter) + ' 章。</strong>确认后会先归档当前正文、评审和元数据，再创建一个新的写作任务；启用真实生成服务时可能产生费用。</div>' +
          '<p>本次上限：' + escapeHtml(params.max_model_requests) + ' 次模型请求 / ' + escapeHtml(params.budget_cny) + ' 元 / ' + escapeHtml(params.timeout_minutes) + ' 分钟。不会沿用旧任务的确认。</p>'
        : '<div class="alert warn">' + escapeHtml(writeRecoveryStateCopy(recovery && recovery.state)) + '</div>') +
      '<div id="write-recovery-error" role="status" aria-live="polite"></div>' +
      '</div><div class="modal-footer">' +
      (recovery && recovery.draft_available
        ? '<a class="btn btn-secondary" href="' + wsHref("/chapter/" + chapter) + '" target="_blank" rel="noopener">查看失败稿</a>'
        : '') +
      '<button type="button" class="btn btn-ghost" data-modal-close>关闭</button>' +
      (eligible ? '<button type="button" class="btn btn-paid" data-write-recovery-confirm>归档并重新生成本章</button>' : '') +
      '</div></div>';
    const confirm = backdrop.querySelector("[data-write-recovery-confirm]");
    const closeButton = backdrop.querySelector("[data-modal-close]");
    const errorBox = backdrop.querySelector("#write-recovery-error");
    const close = mountModal(backdrop, {
      initialFocus: eligible ? closeButton : closeButton,
      canClose: function () { return !committed; },
    });
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop || ev.target.hasAttribute("data-modal-close")) close();
    });
    if (!confirm) return;
    confirm.addEventListener("click", async function () {
      if (committed) return;
      committed = true;
      setControlBusy(confirm, true, "正在创建任务");
      closeButton.disabled = true;
      try {
        const payload = Object.assign({}, params, {
          state_fingerprint: recovery.state_fingerprint,
          confirm_archive_and_regenerate: true,
        });
        const data = await postJson(wsUrl("/write-recovery"), payload, {
          headers: {
            "Content-Type": "application/json",
            "X-Write-Recovery-Intent": "archive-and-regenerate-v1",
          },
        });
        committed = false;
        close();
        showToast("已创建第 " + chapter + " 章恢复任务", "info");
        const box = document.getElementById("write-book-status");
        const submit = document.getElementById("write-book-submit");
        if (pageKind === "workbench") {
          setWorkbenchMutationLock(true);
          renderWorkbenchHydration("running", { job_id: data.job_id, step: "write-book", status: "pending" });
        }
        if (box && data.job_id) {
          await pollJob(data.job_id, box, submit, async function () {
            if (pageKind === "workbench") await refreshWorkbench();
            if (pageKind === "continue") {
              await refreshReadiness();
              await refreshRecentJobsSidebar();
            }
          });
        }
      } catch (err) {
        committed = false;
        closeButton.disabled = false;
        setControlBusy(confirm, false);
        const recoveryCode = err && err.payload && err.payload.code;
        if (recoveryCode && FRONT_ERROR_CATALOG[recoveryCode]) {
          // A 409 means the confirmation snapshot is no longer actionable.
          // Keep this modal's submit disabled: the user must close it and
          // re-check current state instead of repeatedly hitting the same
          // stale/busy admission decision.
          err.code = recoveryCode;
          confirm.disabled = true;
        }
        errorBox.innerHTML = renderErrorCard(err);
      }
    });
  }
  // iter068 (Cluster E): scroll to a workbench stage card if it's on the current
  // page (workbench), else navigate to the workbench with the anchor (continue
  // page has no stage cards). Centralizes the cross-page "go fix it" routing.
  function gotoStage(cardId, formId) {
    const el = document.getElementById(cardId) || document.getElementById(formId);
    if (el) {
      if (el.tagName === "DETAILS") el.open = true;
      const target = el.querySelector("summary, input:not(:disabled), button:not(:disabled)");
      if (target) target.focus({ preventScroll: true });
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    requestNavigation(ws ? (wsHref("/workbench") + "#" + cardId) : "/library");
  }
  // iter068 (Cluster E): map a catalog cta_action to the page/anchor that can
  // fix it, shared by the job-drawer CTA link. Mirrors bindCtaActions' routing.
  function ctaActionHref(action) {
    switch (action) {
      case "go_plan": return wsHref("/plan");
      case "go_continuation": return wsHref("/continuation");
      case "run_debate": return wsHref("/workbench") + "#stage-outline-card";
      case "run_prepare":
      case "run_rebuild_for_start": return wsHref("/workbench") + "#stage-prepare-card";
      case "run_plan_chapters": return wsHref("/workbench") + "#stage-plan-card";
      default: return wsHref("/continue");
    }
  }
  function skeleton(rows) {
    let out = '<div class="skeleton-block">';
    for (let i = 0; i < (rows || 3); i++) {
      const cls = i % 2 ? "skeleton row long" : "skeleton row short";
      out += '<div class="' + cls + '"></div>';
    }
    return out + "</div>";
  }
  function emptyState(title, body, ctaHtml) {
    return (
      '<div class="empty-state">' +
      '<h3>' + escapeHtml(title) + '</h3>' +
      '<p class="muted">' + escapeHtml(body || "") + '</p>' +
      (ctaHtml ? '<div class="cta">' + ctaHtml + '</div>' : '') +
      '</div>'
    );
  }
  // iter062: friendly error cards. The backend hands every error response a
  // ``card`` ({code,title,cause,actions,trace_id,technical}); frontend-only
  // failures (network/timeout/bad JSON) carry an ``err.code`` we look up here.
  var FRONT_ERROR_CATALOG = {
    network: { code: "network", title: "连不上本地服务", cause: "本地服务可能没在运行，或端口被占用。请确认服务已启动后重试。", actions: [{ label: "刷新重试", action: "reload" }] },
    timeout: { code: "timeout", title: "请求超时", cause: "服务端响应太慢，任务可能仍在后台长跑。可去任务页查看进度。", actions: [{ label: "去任务页", action: "go_jobs" }] },
    bad_json: { code: "bad_json", title: "返回数据异常", cause: "服务端返回的内容不是预期格式，刷新后通常即可恢复。", actions: [{ label: "刷新重试", action: "reload" }] },
    submission_unknown: { code: "submission_unknown", title: "模型请求未完成，结果待确认", cause: "服务可能已接收请求，系统没有自动重试。请先核对任务记录和实际用量，避免重复计费。", actions: [{ label: "核对任务记录", action: "go_jobs" }] },
    provider_unavailable: { code: "provider_unavailable", title: "模型服务暂时不可用", cause: "本次生成没有完成。请稍后再试，或在设置中更换模型连接。", actions: [{ label: "回到工作台", action: "go_workbench" }] },
    request_limit_exhausted: { code: "request_limit_exhausted", title: "模型请求次数已达上限", cause: "任务已停止，不会继续请求。请缩小生成范围或调整上限后再开始。", actions: [{ label: "调整生成设置", action: "go_workbench" }] },
    context_too_large: { code: "context_too_large", title: "本次输入内容过长", cause: "模型无法接收当前上下文。请缩小生成范围或精简素材后再开始。", actions: [{ label: "调整生成设置", action: "go_workbench" }] },
    job_timeout: { code: "job_timeout", title: "任务达到最长等待时间", cause: "任务已停止，不会继续提交模型请求。请调整最长等待时间后再开始。", actions: [{ label: "调整生成设置", action: "go_workbench" }] },
    generation_failed: { code: "generation_failed", title: "生成过程未完成", cause: "当前内容已保留。请回到工作台检查设置，再由你决定是否重新开始。", actions: [{ label: "回到工作台", action: "go_workbench" }] },
    response_validation_failed: { code: "response_validation_failed", title: "模型返回格式无法验证", cause: "系统已停止后续模型请求，并保留现有内容。请检查模型兼容性后再决定是否重新开始。", actions: [{ label: "回到工作台", action: "go_workbench" }] },
    accounting_unavailable: { code: "accounting_unavailable", title: "本次费用记录不可用", cause: "系统已停止后续模型请求，避免在无法核算额度时继续生成。已有内容会保留。", actions: [{ label: "回到工作台", action: "go_workbench" }] },
    task_failed: { code: "task_failed", title: "任务未完成", cause: "当前内容已保留。请回到对应工作台检查状态后再决定。", actions: [{ label: "回到工作台", action: "go_workbench" }] },
    write_recovery_busy: { code: "write_recovery_busy", title: "当前作品仍有任务在处理", cause: "没有创建新的恢复任务。请先等待现有任务结束，或到任务页请求取消并确认终态。", actions: [{ label: "去任务页", action: "go_jobs" }] },
    write_recovery_reconciliation_required: { code: "write_recovery_reconciliation_required", title: "上一项写作任务需要先对账", cause: "系统无法确认上一项付费写作是否已提交，因此没有重复生成。请先到任务页核对状态。", actions: [{ label: "去任务页", action: "go_jobs" }] },
    write_recovery_state_changed: { code: "write_recovery_state_changed", title: "章节状态已经变化", cause: "没有归档或生成任何内容。请关闭窗口并刷新页面，再按最新状态重新检查。", actions: [{ label: "刷新状态", action: "reload" }] },
  };
  function _normalizeErrorCard(p) {
    if (p && p.payload && p.payload.card) return p.payload.card;
    if (p && p.card) return p.card;
    if (p && p.code && FRONT_ERROR_CATALOG[p.code]) return FRONT_ERROR_CATALOG[p.code];
    return {
      code: "client_error",
      title: "操作没有完成",
      cause: "当前内容已保留。请检查页面提示后重试；如果问题持续出现，可刷新页面再查看任务记录。",
      actions: [], trace_id: "", technical: "",
    };
  }
  function renderErrorCard(payload) {
    var card = _normalizeErrorCard(payload);
    var actions = (card.actions || []).map(function (a) {
      if (a.href) return '<a class="btn btn-secondary btn-sm" href="' + escapeHtml(a.href) + '">' + escapeHtml(a.label) + "</a>";
      return '<button type="button" class="btn btn-secondary btn-sm" data-cta-action="' + escapeHtml(a.action || "") + '">' + escapeHtml(a.label) + "</button>";
    }).join("");
    return '<div class="error-card" role="alert">' +
      '<div class="error-card-head"><span class="error-card-icon" aria-hidden="true">⚠</span>' +
      '<div class="error-card-copy"><p class="error-card-title">' + escapeHtml(card.title || "出错了") + "</p>" +
      '<p class="error-card-cause">' + escapeHtml(card.cause || "") + "</p></div></div>" +
      (actions ? '<div class="error-card-actions cluster">' + actions + "</div>" : "") +
      (card.trace_id ? '<p class="error-card-trace">编号 <code>' + escapeHtml(card.trace_id) + "</code> " + copyButton(card.trace_id) + "</p>" : "") +
      "</div>";
  }
  // iter063 A2: prefer the backend card's friendly title for one-line error
  // toasts. The `error` field may still carry the raw exception text for
  // back-compat (iter062 4xx/FNF convention), so reach into the card first.
  function errTitle(err) {
    if (err && err.payload && err.payload.card && err.payload.card.title) return err.payload.card.title;
    if (err && err.card && err.card.title) return err.card.title;
    if (err && err.code && FRONT_ERROR_CATALOG[err.code]) return FRONT_ERROR_CATALOG[err.code].title;
    const raw = err && err.payload && err.payload.error;
    return "操作没有完成";
  }
  // Translate readiness codes into bounded user copy. Unknown codes fail
  // closed instead of exposing enum names, exception types, or path fragments.
  function readinessReasonText(code) {
    const raw = String(code || "");
    var k = raw.split(":")[0];
    if (raw.startsWith("chapter_plan:") || raw.includes("plan_item_missing")) k = "chapter_plan_missing";
    else if (raw.startsWith("preflight:")) k = "preflight_failed";
    else if (raw.startsWith("extraction:start_window_unextracted") || raw.includes("extraction coverage gap before start point")) k = "extraction_coverage_missing";
    else if (raw.includes("stale debate outline")) k = "outline_stale";
    else if (raw.startsWith("outline_severe_drift")) k = "outline_drift_severe";
    else if (raw.includes("retry_exhausted") || raw.includes("existing_output_not_strict_approved")) k = "retry_exhausted";
    else if (raw.startsWith("story_memory_")) k = "story_memory_stale";
    else if (raw.startsWith("foreshadowing_must_resolve_overdue") || raw.startsWith("foreshadowing_gate_error")) k = "foreshadowing_overdue";
    var cfg = CTA_ACTIONS[k];
    if (cfg && cfg.label) return cfg.label;
    var named = {
      overview_error: "概览数据读取失败",
      readiness_error: "续写入口检查失败",
      chapter_plan_invalid: "章节计划文件损坏",
      preflight_failed: "工程预检未通过",
    };
    return named[k] || "有一项续写条件需要补充";
  }
  function readinessWarningText(code) {
    const raw = String(code || "");
    if (raw.startsWith("preflight:")) return "运行检查有一项建议需要确认";
    if (raw.startsWith("outline_")) return "大纲与近期剧情存在差异，建议先复核";
    if (raw.startsWith("extraction:")) return "起点附近的设定提取待补充";
    if (raw.startsWith("rolling_summary_gap:")) return "部分前文摘要待补充";
    if (raw.startsWith("entity_proposal_gap:")) return "部分实体变更待确认";
    if (raw.startsWith("chapter_")) return "有一章需要额外确认";
    if (raw.startsWith("foreshadowing_boundary_overdue:")) return "有伏笔接近或超过建议回收时间";
    if (raw.includes("knowledge_index")) return "作品知识库索引待补充，可能影响起点过滤";
    return "有一项建议需要确认";
  }
  function groupedReadinessHtml(items, textFn, excludeKind) {
    const groups = new Map();
    const excludeMessage = excludeKind ? ctaConfig(excludeKind, {}).label : "";
    (Array.isArray(items) ? items : []).forEach(function (item) {
      const rawKind = String(item || "").split(":")[0];
      const message = textFn(item);
      if (excludeKind && (rawKind === excludeKind || message === excludeMessage)) return;
      const current = groups.get(message) || { message: message, count: 0 };
      current.count += 1;
      groups.set(message, current);
    });
    return Array.from(groups.values()).map(function (group) {
      return escapeHtml(group.message) + (group.count > 1 ? "（共 " + group.count + " 项）" : "");
    }).join("<br>");
  }
  function copyButton(text) {
    return (
      '<button class="copy-btn" type="button" data-copy="' + escapeHtml(text) + '">复制</button>'
    );
  }
  // iter072 (#7): copy with a non-secure-context fallback. navigator.clipboard
  // is undefined on plain HTTP (LAN beta over http://192.168.x.x), so the
  // modern path silently no-ops there. Fall back to a hidden <textarea> +
  // execCommand('copy'); if even that fails, the button says "手动复制" so the
  // user knows to select it themselves rather than being left guessing.
  function legacyCopy(value) {
    try {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }
  function copyText(value, btn) {
    function done(ok) {
      if (!btn) return;
      // Remember the real label once and clear any in-flight restore, so a rapid
      // double-click can't capture a transient "✓"/"手动复制" as the label and
      // leave the button stuck on it.
      if (!("_copyLabel" in btn)) btn._copyLabel = btn.textContent;
      if (btn._copyTimer) clearTimeout(btn._copyTimer);
      btn.textContent = ok ? "✓" : "手动复制";
      btn._copyTimer = setTimeout(function () { btn.textContent = btn._copyLabel; }, ok ? 900 : 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(
        function () { done(true); },
        function () { done(legacyCopy(value)); }
      );
      return;
    }
    done(legacyCopy(value));
  }
  function bindCopy(root) {
    (root || document).addEventListener("click", function (ev) {
      const btn = ev.target.closest("[data-copy]");
      if (!btn) return;
      copyText(btn.getAttribute("data-copy") || "", btn);
    });
  }
  bindCopy(document);

  // iter062: last-resort global boundary. Uncaught JS errors / rejected
  // promises surface as a lightweight toast instead of a silently frozen page.
  window.addEventListener("error", function () {
    try { showToast("页面出了点问题，可刷新重试", "error"); } catch (e) {}
  });
  window.addEventListener("unhandledrejection", function (ev) {
    try {
      const c = _normalizeErrorCard(ev && ev.reason);
      showToast(c.title || "出错了", "error");
    } catch (e) {}
  });

  const toastRegistry = new Map();
  function showToast(msg, kind, options) {
    const stack = document.getElementById("toast-stack");
    if (!stack) return;
    const opts = options || {};
    const key = String(kind || "info") + "\u0000" + String(msg || "");
    const existing = toastRegistry.get(key);
    if (existing && existing.el && existing.el.parentNode) {
      existing.count += 1;
      existing.text.textContent = msg + " ×" + existing.count;
      clearTimeout(existing.timer);
      existing.timer = setTimeout(function () { removeToast(existing.el); }, 5000);
      stack.appendChild(existing.el);
      return;
    }
    const el = document.createElement("div");
    el.className = "toast" + (kind === "error" ? " error" : kind === "warn" ? " warn" : "");
    const text = document.createElement("span");
    text.textContent = msg;
    el.appendChild(text);
    if (opts.dismiss !== false) {
      const close = document.createElement("button");
      close.type = "button";
      close.className = "toast-dismiss";
      close.setAttribute("aria-label", "关闭通知");
      close.textContent = "×";
      close.addEventListener("click", function () { removeToast(el); });
      el.appendChild(close);
    }
    stack.appendChild(el);
    const record = { el: el, text: text, count: 1, key: key, timer: null };
    toastRegistry.set(key, record);
    while (stack.children.length > 3) removeToast(stack.firstElementChild, true);
    record.timer = setTimeout(function () { removeToast(el); }, 5000);
  }
  function removeToast(el, immediate) {
    if (!el || !el.parentNode) return;
    const record = Array.from(toastRegistry.values()).find(function (item) { return item.el === el; });
    if (record) {
      clearTimeout(record.timer);
      toastRegistry.delete(record.key);
    }
    if (immediate) { el.remove(); return; }
    el.style.transition = "opacity .4s ease";
    el.style.opacity = "0";
    setTimeout(function () { if (el.parentNode) el.remove(); }, 400);
  }
  window.setPendingToastAndNavigate = function (toast, url) {
    try {
      sessionStorage.setItem("__pending_toast", JSON.stringify(toast));
    } catch {
      // The destination is still reachable when this optional notice cannot persist.
    }
    window.location.href = url;
  };

  // ---- shared: chapter detail tab routing (hash deep-link) --------------
  // Keep in sync with chapter-detail and plan-view tab keys.
  const _ALLOWED_TAB_KEYS = [
    // iter063 A7: "edit" was dropped when iter062 trimmed unimplemented tabs,
    // which broke the /chapter/N#edit deep-link (it IS implemented). Restore it.
    "body", "edit", "review", "lint", "style", "advisor", "history",
    "chapters", "outline", "decisions",
  ];
  function bindHashTabs() {
    function prepare(list, listIndex) {
      const tabsRoot = list.parentElement;
      list.setAttribute("role", "tablist");
      list.querySelectorAll(".tab").forEach((tab, tabIndex) => {
        const key = tab.dataset.tab || String(tabIndex);
        const target = tabsRoot.querySelector("#tab-" + key);
        if (!tab.id) tab.id = "tab-control-" + listIndex + "-" + key;
        tab.setAttribute("role", "tab");
        if (target) {
          tab.setAttribute("aria-controls", target.id);
          target.setAttribute("role", "tabpanel");
          target.setAttribute("aria-labelledby", tab.id);
        }
        const selected = tab.classList.contains("active");
        tab.setAttribute("aria-selected", selected ? "true" : "false");
        tab.tabIndex = selected ? 0 : -1;
        if (target) target.hidden = !selected;
      });
    }
    function activate(tab) {
      if (!tab) return;
      const list = tab.closest(".tab-list");
      if (!list) return;
      const tabsRoot = list.parentElement;
      list.querySelectorAll(".tab").forEach((t) => {
        const selected = t === tab;
        t.classList.toggle("active", selected);
        t.setAttribute("aria-selected", selected ? "true" : "false");
        t.tabIndex = selected ? 0 : -1;
        const panel = tabsRoot.querySelector("#tab-" + t.dataset.tab);
        if (panel) {
          panel.classList.toggle("active", selected);
          panel.hidden = !selected;
        }
      });
    }
    document.querySelectorAll(".tab-list").forEach(prepare);
    function replaceActiveTabLocation(tabName) {
      if (!tabName) return;
      const url = new URL(location.href);
      if (url.searchParams.has("step")) url.searchParams.set("step", tabName);
      url.hash = tabName;
      history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    document.addEventListener("click", function (ev) {
      const tab = ev.target.closest(".tab");
      if (!tab) return;
      // Locked tabs are inert — no activation/route.
      if (tab.disabled || tab.getAttribute("aria-disabled") === "true") return;
      activate(tab);
      if (tab.dataset.tab) {
        replaceActiveTabLocation(tab.dataset.tab);
      }
      loadTabPanel(tab.dataset.tab);
    });
    document.addEventListener("keydown", function (ev) {
      const tab = ev.target.closest && ev.target.closest('.tab[role="tab"]');
      if (!tab) return;
      const list = tab.closest(".tab-list");
      if (!list) return;
      const enabled = Array.from(list.querySelectorAll('.tab[role="tab"]')).filter((item) => (
        !item.disabled && item.getAttribute("aria-disabled") !== "true"
      ));
      if (!enabled.length) return;
      const current = enabled.indexOf(tab);
      let next = null;
      if (ev.key === "Home") next = enabled[0];
      else if (ev.key === "End") next = enabled[enabled.length - 1];
      else if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        next = enabled[(Math.max(0, current) + 1) % enabled.length];
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        next = enabled[(Math.max(0, current) - 1 + enabled.length) % enabled.length];
      }
      if (!next) return;
      ev.preventDefault();
      activate(next);
      next.focus();
      if (next.dataset.tab) replaceActiveTabLocation(next.dataset.tab);
      loadTabPanel(next.dataset.tab);
    });
    const params = new URLSearchParams(location.search || "");
    const initialFromQuery = params.get("step") || "";
    const initialFromHash = (location.hash || "").replace(/^#/, "");
    const initial = (_ALLOWED_TAB_KEYS.indexOf(initialFromHash) >= 0 ? initialFromHash : initialFromQuery);
    if (initial && _ALLOWED_TAB_KEYS.indexOf(initial) >= 0) {
      const t = document.querySelector('.tab[data-tab="' + initial + '"]');
      if (t) activate(t);
      replaceActiveTabLocation(initial);
    }
  }

  // ``loadTabPanel`` identifier preserved (iter 026 test asserts it).
  async function loadTabPanel(tabName) {
    const container = document.getElementById("tab-" + tabName);
    if (!container) return;
    const lazy = container.querySelector("[data-lazy]");
    if (!lazy) return;
    if (lazy.dataset.loaded === "1") return;
    const url = lazy.dataset.lazy;
    try {
      const data = await fetchJson(url);
      lazy.dataset.loaded = "1";
      const renderer = window["__renderPanel_" + tabName];
      if (renderer) renderer(lazy, data);
      else lazy.innerHTML = '<pre>' + escapeHtml(JSON.stringify(data, null, 2)) + '</pre>';
    } catch (err) {
      lazy.innerHTML = renderErrorCard(err);
    }
  }
