(function () {
  const panelType = document.getElementById("panel-type");
  const panelUpload = document.getElementById("panel-upload");
  const panelPremise = document.getElementById("panel-premise");
  const panelProgress = document.getElementById("panel-progress");
  const typeForm = document.getElementById("type-form");
  const novelForm = document.getElementById("wizard-form");
  const premiseForm = document.getElementById("premise-form");
  const errBox = document.getElementById("upload-error");
  const premiseErrBox = document.getElementById("premise-error");
  const progressBody = document.getElementById("progress-body");
  const modeCard = document.getElementById("wizard-mode-card");
  const cancelRequestedJobs = new Set();
  const CTA_ACTIONS = {
    running: {
      title: "任务处理中",
      hint: "可以离开此页继续浏览；取消会在当前步骤完成后生效。",
    },
    succeeded: {
      title: "导入完成",
      hint: "选择从哪一章之后接着写，先看故事走向。",
    },
    failed: {
      title: "任务未完成",
      hint: "当前输入已保留。查看任务说明后，可以回到创建向导重新开始。",
    },
    aborted: {
      title: "任务已取消",
      hint: "取消请求已生效；可以重新开始或返回书架。",
    },
  };
  const WIZARD_STATUS_LABELS = {
    pending: "等待中", running: "处理中", succeeded: "已完成",
    blocked: "需要补充", failed: "未完成", aborted: "已取消",
    cancelled: "已取消", canceled: "已取消", budget_exceeded: "额度不足",
    stale: "内容已更新", lost: "状态待确认",
  };
  function wizardStatusLabel(status) {
    return WIZARD_STATUS_LABELS[String(status || "").toLowerCase()] || "状态待确认";
  }
  function wizardSetBusy(control, busy, label) {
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
      control.disabled = control.dataset.uiWasDisabled === "1";
      control.removeAttribute("aria-busy");
      if (control.dataset.uiIdleLabel) control.textContent = control.dataset.uiIdleLabel;
      delete control.dataset.uiIdleLabel;
      delete control.dataset.uiWasDisabled;
    }
  }
  function wizardSetFormBusy(form, busy, label) {
    if (!form) return;
    form.setAttribute("aria-busy", busy ? "true" : "false");
    form.querySelectorAll('button[type="submit"], input[type="submit"]').forEach(function (control) {
      wizardSetBusy(control, busy, label);
    });
  }

  // iter062: self-contained friendly error card for the wizard bundle (the
  // dashboard bundle has its own richer renderErrorCard; this one renders the
  // same .error-card CSS but without the CTA/copy wiring the wizard lacks).
  var FRONT_ERROR_CATALOG = {
    network: { title: "连不上本地服务", cause: "本地服务可能没在运行，或端口被占用。请确认服务已启动后重试。" },
    timeout: { title: "请求超时", cause: "服务端响应太慢，任务可能仍在后台长跑。" },
    bad_json: { title: "返回数据异常", cause: "服务端返回的内容不是预期格式，刷新后通常即可恢复。" },
  };
  function renderErrorCard(p) {
    var card = (p && p.payload && p.payload.card) || (p && p.card) ||
      (p && p.code && FRONT_ERROR_CATALOG[p.code]) || null;
    if (!card) {
      card = { title: "操作没有完成", cause: "当前输入已保留。请检查页面提示后重试。" };
    }
    return '<div class="error-card" role="alert">' +
      '<div class="error-card-head"><span class="error-card-icon" aria-hidden="true">⚠</span>' +
      '<div class="error-card-copy"><p class="error-card-title">' + escapeHtml(card.title || "出错了") + '</p>' +
      '<p class="error-card-cause">' + escapeHtml(card.cause || "") + '</p></div></div>' +
      (card.trace_id ? '<p class="error-card-trace">编号 <code>' + escapeHtml(card.trace_id) + '</code></p>' : '') +
      "</div>";
  }

  loadServerMode();

  // Deep-link to the supported novel creation panels.
  (function applyTypeFromQuery() {
    var t = new URLSearchParams(location.search || "").get("type");
    if (!t) return;
    if (t === "premise") {
      if (typeForm) { try { typeForm.elements.ws_type.value = "premise"; } catch (e) {} }
      show(panelPremise);
    } else if (t === "novel") {
      show(panelUpload);
    }
  })();

  function show(panel) {
    [panelType, panelUpload, panelPremise, panelProgress].forEach((p) => {
      if (p) p.hidden = (p !== panel);
    });
  }

  async function loadServerMode() {
    if (!modeCard) return;
    try {
      const res = await fetch("/api/preflight");
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data.is_mock !== "boolean") throw new Error("mode_unavailable");
      const isMock = !!data.is_mock;
      const pricingKnown = data.pricing_known !== false;
      modeCard.innerHTML = '<strong>当前运行方式：' + (isMock ? "离线模式" : pricingKnown ? "真实生成" : "真实生成暂不可用") + '</strong>' +
        '<br><span class="muted">' +
        (isMock
          ? "本次不会发送真实请求，也不会使用真实额度。"
          : pricingKnown
            ? "开始前请确认本次范围与人民币额度。"
            : "当前模型缺少可信单价，系统会在首次真实请求前安全阻断；请先到设置中更换模型。") + "</span>";
    } catch (err) {
      modeCard.innerHTML = '<strong>当前运行方式：暂时无法确认</strong>' +
        '<br><span class="muted">没有开始创建，也不会自动发起请求。请重新加载页面后再试。</span>';
    }
  }

  if (typeForm) {
    typeForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      const t = typeForm.elements.ws_type.value;
      if (t === "premise") show(panelPremise);
      else show(panelUpload);
    });
  }

  document.addEventListener("click", function (ev) {
    if (ev.target.closest("[data-back-to-type]")) {
      ev.preventDefault();
      show(panelType);
    }
  });

  if (progressBody) {
    progressBody.addEventListener("click", async function (ev) {
      const btn = ev.target.closest("[data-cancel-job]");
      if (!btn) return;
      ev.preventDefault();
      const name = btn.getAttribute("data-workspace") || "";
      const jobId = btn.getAttribute("data-cancel-job") || "";
      if (!name || !jobId) return;
      btn.disabled = true;
      try {
        const res = await fetch("/api/workspace/" + encodeURIComponent(name) + "/job/" + jobId + "/cancel", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Workspace-Mutation-Intent": "mutate-v1",
          },
          body: JSON.stringify({}),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          // JS_WIZARD has no _httpError (that lives in the dashboard bundle);
          // build a carrying error so renderErrorCard reads payload.card.
          const e = new Error(data.error || ("HTTP " + res.status));
          e.status = res.status;
          e.payload = data;
          throw e;
        }
        cancelRequestedJobs.add(jobId);
        const notice = document.getElementById("cancel-notice");
        if (notice) notice.innerHTML = '<div class="alert info">取消请求已发送，等待 worker 响应。</div>';
      } catch (err) {
        if (!err.status && !err.code) err.code = "network";
        const notice = document.getElementById("cancel-notice");
        if (notice) notice.innerHTML = renderErrorCard(err);
        btn.disabled = false;
      }
    });
  }

  if (novelForm) {
    novelForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      errBox.innerHTML = "";
      const fd = new FormData(novelForm);
      wizardSetFormBusy(novelForm, true, "正在导入并整理");
      try {
        const res = await fetch("/api/wizard/start", {
          method: "POST",
          headers: { "X-Onboarding-Intent": "import-v1" },
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          errBox.innerHTML = renderErrorCard(data);
          wizardSetFormBusy(novelForm, false);
          return;
        }
        show(panelProgress);
        poll(data.name, data.job_id);
      } catch (err) {
        err.code = err.code || "network";
        errBox.innerHTML = renderErrorCard(err);
        wizardSetFormBusy(novelForm, false);
      }
    });
  }

  if (premiseForm) {
    const premiseExpand = premiseForm.elements.expand;
    const premiseSubmit = premiseForm.querySelector("button[type=submit]");
    function syncPremiseSubmitKind() {
      const paid = !premiseExpand || premiseExpand.checked;
      premiseSubmit.classList.toggle("btn-paid", paid);
      premiseSubmit.classList.toggle("btn-primary", !paid);
      if (paid) premiseSubmit.setAttribute("data-ui-action", "paid");
      else premiseSubmit.removeAttribute("data-ui-action");
    }
    if (premiseExpand) premiseExpand.addEventListener("change", syncPremiseSubmitKind);
    syncPremiseSubmitKind();
    premiseForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (premiseErrBox) premiseErrBox.innerHTML = "";
      const fd = new FormData(premiseForm);
      const payload = {
        workspace: (fd.get("workspace") || "").trim(),
        premise: (fd.get("premise") || "").trim(),
        // iter 051a: unchecked checkbox is absent from FormData → false
        expand: fd.get("expand") != null,
      };
      const submitBtn = premiseForm.querySelector("button[type=submit]");
      if (payload.expand && !await window.uiConfirmPaidAction({
        title: "确认从立意创建作品",
        action: "将根据当前立意生成作品设定。",
        scope: payload.expand ? "生成结构化立意扩写稿；最多 2 次模型请求；额度上限 1 元；最长等待 15 分钟" : "仅创建作品并保存立意",
        preservation: "当前输入会保留；开始后可在工作台查看和编辑结果。",
      })) return;
      wizardSetFormBusy(premiseForm, true, "正在创建原创故事");
      try {
        const res = await fetch("/api/wizard/premise-start", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Onboarding-Intent": "premise-v1",
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (premiseErrBox) premiseErrBox.innerHTML = renderErrorCard(data);
          wizardSetFormBusy(premiseForm, false);
          return;
        }
        window.setPendingToastAndNavigate(
          { kind: "info", msg: "已创建：" + data.name + "，进入工作台" },
          "/w/" + encodeURIComponent(data.name) + "/workbench"
        );
      } catch (err) {
        err.code = err.code || "network";
        if (premiseErrBox) premiseErrBox.innerHTML = renderErrorCard(err);
        wizardSetFormBusy(premiseForm, false);
      }
    });
  }


  async function poll(name, jobId) {
    while (true) {
      try {
        const res = await fetch("/api/workspace/" + encodeURIComponent(name) + "/job/" + jobId);
        const job = await res.json().catch(() => null);
        if (!res.ok || !job || typeof job !== "object") {
          renderWizardReconcile(name);
          wizardSetFormBusy(novelForm, false);
          return;
        }
        const disposition = wizardJobPollDisposition(job.status);
        if (disposition === "invalid") {
          renderWizardReconcile(name);
          wizardSetFormBusy(novelForm, false);
          return;
        }
        renderProgress(job, name, jobId);
        if (disposition === "terminal") {
          wizardSetFormBusy(novelForm, false);
          return;
        }
      } catch (err) {
        renderWizardReconcile(name);
        wizardSetFormBusy(novelForm, false);
        return;
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  function wizardJobPollDisposition(status) {
    if (status === "pending" || status === "running") return "active";
    if (["succeeded", "blocked", "failed", "aborted", "lost", "budget_exceeded"].indexOf(status) >= 0) return "terminal";
    return "invalid";
  }
  function renderWizardReconcile(name) {
    const jobsHref = "/w/" + encodeURIComponent(name) + "/jobs";
    progressBody.innerHTML = '<div class="alert warn">任务状态无法确认，已停止自动刷新。请刷新或前往任务页核对。</div>' +
      '<div class="cluster"><a class="btn btn-secondary" href="' + jobsHref + '">查看任务页</a>' +
      '<a class="btn btn-ghost" href="">刷新页面</a></div>';
  }
  function renderProgress(job, name, jobId) {
    const pct = Math.round((job.progress || 0) * 100);
    progressBody.innerHTML =
      '<div class="kv-list compact">' +
      '<div class="k">状态</div><div class="v">' + escapeHtml(wizardStatusLabel(job.status)) + "</div>" +
      '<div class="k">当前步骤</div><div class="v">任务处理中</div>' +
      '<div class="k">进度</div><div class="v">' + pct + "%</div>" +
      '<div class="k">任务编号</div><div class="v"><code>' + escapeHtml(job.job_id) + "</code></div>" +
      "</div>" +
      '<div class="progress" style="margin-top:12px"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
      renderWizardActions(job, name, jobId);
  }
  function renderWizardActions(job, name, jobId) {
    const status = job.status || "pending";
    const group = (status === "succeeded")
      ? "succeeded"
      : (status === "aborted" ? "aborted" : (status === "running" || status === "pending" ? "running" : "failed"));
    const cfg = CTA_ACTIONS[group] || CTA_ACTIONS.failed;
    const workspaceHref = "/w/" + encodeURIComponent(name) + "/";
    const jobsHref = workspaceHref + "jobs";
    const continueHref = workspaceHref + "continue";
    const chaptersHref = workspaceHref + "chapters";
    const err = job.error ? '<div class="alert error">任务没有完成；当前输入和已生成内容会保留。请查看任务记录后重试。</div>' : "";
    let buttons = "";
    if (group === "running") {
      buttons =
        '<a class="btn btn-ghost" href="/library">继续浏览书架</a>' +
        '<a class="btn btn-secondary" href="' + jobsHref + '">查看任务</a>' +
        '<button type="button" class="btn btn-danger" data-workspace="' + escapeHtml(name) +
        '" data-cancel-job="' + escapeHtml(jobId) + '"' +
        (cancelRequestedJobs.has(jobId) ? " disabled" : "") + ">取消任务</button>";
    } else if (group === "succeeded") {
      buttons =
        '<a class="btn btn-primary" href="' + workspaceHref + 'continuation">选择起点并拟走向</a>' +
        '<a class="btn btn-secondary" href="' + chaptersHref + '">查看章节</a>' +
        '<a class="btn btn-secondary" href="' + continueHref + '">分步续写</a>';
    } else if (group === "aborted") {
      buttons =
        '<a class="btn btn-primary" href="/wizard">重新开始</a>' +
        '<a class="btn btn-ghost" href="/library">返回书架</a>';
    } else {
      buttons =
        '<a class="btn btn-secondary" href="' + jobsHref + '">查看失败详情</a>' +
        '<a class="btn btn-primary" href="/wizard">回到创建向导重试</a>';
    }
    return '<div class="wizard-progress-actions">' +
      '<div class="alert ' + (group === "failed" ? "error" : group === "aborted" ? "warn" : "info") + '">' +
      '<strong>' + escapeHtml(cfg.title) + '</strong><br>' + escapeHtml(cfg.hint) + "</div>" +
      '<div id="cancel-notice">' +
      (cancelRequestedJobs.has(jobId) && group === "running" ? '<div class="alert info">取消请求已发送，等待当前步骤结束。</div>' : "") +
      "</div>" +
      err +
      '<div class="cluster">' + buttons + "</div>" +
      "</div>";
  }
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
})();
