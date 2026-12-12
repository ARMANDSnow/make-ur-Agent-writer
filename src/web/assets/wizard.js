(function () {
  const panelType = document.getElementById("panel-type");
  const panelUpload = document.getElementById("panel-upload");
  const panelPremise = document.getElementById("panel-premise");
  const panelProgress = document.getElementById("panel-progress");
  const novelForm = document.getElementById("wizard-form");
  const premiseForm = document.getElementById("premise-form");
  const errBox = document.getElementById("upload-error");
  const premiseErrBox = document.getElementById("premise-error");
  const progressBody = document.getElementById("progress-body");
  const modeCard = document.getElementById("wizard-mode-card");
  const file = document.getElementById("upload-file");
  const premise = document.getElementById("premise-text");
  let expansionReady = false;
  let confirmingCreation = false;
  let submitted = false;
  const CTA_ACTIONS = {
    running: {
      title: "任务处理中",
      hint: "可以离开此页继续浏览。若请求取消，当前步骤完成后才会停止。",
    },
    succeeded: {
      title: "导入完成",
      hint: "选择从哪一章之后接着写，先看故事走向。",
    },
    failed: {
      title: "任务未完成",
      hint: "请先查看任务详情，核对本地已导入的内容。",
    },
    aborted: {
      title: "任务已取消",
      hint: "取消请求已生效。可以重新开始或返回书架。",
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
    form.querySelectorAll("input,textarea,[data-back-to-type]").forEach(control => { control.disabled = busy; });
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

  // Keep drafts in the original controls. Moving both fields to the desk and
  // back preserves the FileList, selection and validation without any storage.
  const slot = document.getElementById("desk-slot");
  const premiseField = document.getElementById("premise-field");
  const uploadField = document.getElementById("upload-field");
  const deskError = document.getElementById("desk-error");
  const deskNext = document.getElementById("desk-next");
  const confirmHint = deskNext?.title;
  const premiseHint = premise.placeholder;
  let deskMode = "premise";
  let modeRequested = false;

  function setDeskMode(type, focus) {
    deskMode = type;
    const importing = type === "novel";
    premiseField.hidden = importing;
    uploadField.hidden = !importing;
    deskError.textContent = "";
    panelType.querySelectorAll("[data-create]").forEach(link => {
      if (link.dataset.create === type) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    deskNext.title = importing && !file.files.length ? "选择小说文件" : confirmHint;
    deskNext.setAttribute("aria-label", deskNext.title);
    updateDeskCount();
    if (focus) (importing ? file : premise).focus();
  }

  function updateDeskCount() {
    const count = document.getElementById("desk-count");
    count.hidden = deskMode !== "premise" || !premise.value;
    count.textContent = premise.value.length + " / " + premise.maxLength;
  }

  function show(panel, focus = true) {
    [panelType, panelUpload, panelPremise, panelProgress].forEach(p => {
      p.hidden = p !== panel;
    });
    if (slot) {
      const home = panel === panelType;
      document.getElementById("creation-header").hidden = home;
      // An empty desk can still start an import. Only the confirmation
      // form should report a missing premise as the author types.
      premise.required = !home;
      const note = premiseField.querySelector(".required-note");
      if (note) note.hidden = home;
      if (home) {
        slot.append(premiseField, uploadField);
        if (premise.getAttribute("aria-invalid") && premise.validity.valid) {
          premise.dispatchEvent(new Event("input", { bubbles: true }));
        }
        premise.placeholder = "写下你的故事构想，或导入一部小说开始续写…";
        setDeskMode(deskMode, focus);
        return;
      }
      if (slot.contains(premiseField)) {
        premiseForm.querySelector(".wizard-expand").before(premiseField);
        novelForm.querySelector(".wizard-advanced").before(uploadField);
        premiseField.hidden = uploadField.hidden = false;
        premise.placeholder = premiseHint;
      }
    }
    if (!modeRequested) {
      modeRequested = true;
      loadServerMode();
    }
    if (focus) (panel.querySelector("input[name=workspace]") || panel.querySelector("h2")).focus();
  }

  function showFromLocation(focus) {
    const wizard = location.pathname === "/wizard" || location.pathname === "/wizard/";
    const type = wizard && new URLSearchParams(location.search).get("type");
    show(type === "premise" ? panelPremise : type === "novel" ? panelUpload : panelType, focus);
  }

  function openConfirmation(type) {
    if (submitted || changingPathBlocked()) return;
    // Quick jump can switch between the two confirmations. Keep one Back
    // step to the original chooser, including when entered by a deep link.
    const url = "/wizard?type=" + type;
    if (panelType.hidden) history.replaceState(history.state, "", url);
    else history.pushState({ wizardChoice: true }, "", url);
    if (slot) deskMode = type;
    showFromLocation(true);
    if (slot) window.scrollTo(0, 0);
  }

  function bindDesk() {
    const composer = document.getElementById("type-form");
    document.getElementById("desk-import").addEventListener("click", () => file.click());
    file.addEventListener("change", () => {
      if (!panelType.hidden) setDeskMode(file.files.length ? "novel" : deskMode, true);
    });
    premise.addEventListener("input", () => {
      deskError.textContent = "";
      updateDeskCount();
    });
    deskNext.addEventListener("click", () => {
      if (panelType.hidden || changingPathBlocked()) return;
      if (deskMode === "novel") {
        if (!file.files.length) { file.click(); return; }
        if (!file.reportValidity()) return;
      } else if (!premise.value.trim()) {
        deskError.textContent = "请先写下故事构想，或从下方选择一条灵感。";
        premise.focus();
        return;
      }
      openConfirmation(deskMode);
    });
    premise.addEventListener("keydown", ev => {
      if (ev.key !== "Enter" || !(ev.metaKey || ev.ctrlKey) || ev.isComposing ||
          ev.keyCode === 229 || ev.repeat || panelType.hidden) return;
      ev.preventDefault();
      deskNext.click();
    });
    composer.addEventListener("dragover", ev => {
      if (!Array.from(ev.dataTransfer.types).includes("Files")) return;
      ev.preventDefault();
      composer.classList.add("drag-over");
    });
    composer.addEventListener("dragleave", ev => {
      if (!composer.contains(ev.relatedTarget)) composer.classList.remove("drag-over");
    });
    composer.addEventListener("drop", ev => {
      composer.classList.remove("drag-over");
      if (!Array.from(ev.dataTransfer.types).includes("Files")) return;
      ev.preventDefault();
      const files = ev.dataTransfer.files;
      if (files.length !== 1) {
        deskError.textContent = "请一次导入一个 TXT 或 EPUB 文件。";
        return;
      }
      file.files = files;
      file.dispatchEvent(new Event("input", { bubbles: true }));
      file.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  if (slot) bindDesk();
  showFromLocation(false);
  function hasDraft(form) {
    const changed = field => !!field.value.trim() && field.value !== field.defaultValue;
    return changed(form.elements.workspace) || (form === novelForm ? !!file.files.length : changed(premise));
  }
  window.addEventListener("beforeunload", event => {
    if (submitted || (!hasDraft(novelForm) && !hasDraft(premiseForm))) return;
    event.preventDefault();
    event.returnValue = "";
  });
  function changingPathBlocked() {
    return confirmingCreation || !!document.querySelector('.wizard-sheet form[aria-busy="true"]');
  }
  // Keep unfinished fields in the same document when switching paths.
  panelType.addEventListener("click", event => {
    const link = event.target.closest("a[data-create]");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (submitted || !panelProgress.hidden || changingPathBlocked()) return;
    const type = link.dataset.create;
    if (type !== "novel" && type !== "premise") return;
    if (slot && !panelType.hidden) setDeskMode(type, true);
    else openConfirmation(type);
  });
  window.addEventListener("popstate", () => {
    // Once the server has accepted a submission, Back should open a clean
    // wizard instead of making the old, already-submitted form actionable.
    if (submitted || !panelProgress.hidden) {
      location.reload();
      return;
    }
    if (confirmingCreation) {
      // Back cancels the pending confirmation, just like Escape.
      document.querySelector('[aria-labelledby="paid-action-title"] [data-modal-close]')?.click();
    } else if (changingPathBlocked()) {
      // While awaiting a POST keep the address paired with the locked form.
      const type = panelUpload.hidden ? "premise" : "novel";
      history.pushState({ wizardChoice: true }, "", "/wizard?type=" + type);
      return;
    }
    showFromLocation(true);
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted && submitted && panelProgress.hidden) location.reload();
  });
  document.addEventListener("click", event => {
    if (!event.target.closest("[data-back-to-type]") || changingPathBlocked()) return;
    if (history.state && history.state.wizardChoice) history.back();
    else {
      history.replaceState(null, "", slot ? "/" : "/wizard");
      show(panelType);
    }
  });

  function syncPremiseSubmitKind() {
    const paid = premiseForm.elements.expand.checked;
    const submit = premiseForm.querySelector("button[type=submit]");
    submit.classList.toggle("btn-paid", paid);
    submit.classList.toggle("btn-primary", !paid);
    if (paid) submit.setAttribute("data-ui-action", "paid");
    else submit.removeAttribute("data-ui-action");
    submit.disabled = premise.readOnly || (paid && !expansionReady) || premiseForm.getAttribute("aria-busy") === "true";
  }

  async function loadServerMode() {
    if (!modeCard) return;
    try {
      const res = await fetch("/api/preflight");
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data.is_mock !== "boolean") throw new Error("mode_unavailable");
      expansionReady = data.is_mock || data.pricing_known === true;
      modeCard.dataset.state = data.is_mock ? "offline" : expansionReady ? "paid" : "unknown";
      modeCard.innerHTML = data.is_mock
        ? "<strong>离线模式</strong>模拟生成，不产生费用"
        : expansionReady
          ? "<strong>真实生成</strong>使用模型会发送必要资料并可能产生费用"
          : '<strong>无法确认单价</strong>请先在<a href="/settings">设置</a>中更换模型或取消自动扩写。';
    } catch (err) {
      modeCard.dataset.state = "unknown";
      modeCard.innerHTML = "<strong>运行方式待确认</strong>请重新加载页面，或取消自动扩写后只保存立意。";
    }
    syncPremiseSubmitKind();
  }

  function updateFileLabel() {
    const choice = file.files[0];
    if (slot) document.querySelector("#desk-import span").textContent = choice ? "更换文件" : "导入文件";
    const label = document.getElementById("upload-file-label");
    const help = document.getElementById("upload-file-help");
    if (!choice) {
      label.textContent = "选择小说文件，或拖放到这里";
      help.textContent = "UTF-8 编码的 TXT 或 EPUB，小于 50 MB";
      file.setCustomValidity("");
      return;
    }
    label.textContent = choice.name;
    const error = !/\.(txt|epub)$/i.test(choice.name) ? "请重新选择 TXT 或 EPUB 文件" :
      !choice.size ? "文件为空，请重新选择" :
      choice.size >= 50 * 1024 * 1024 ? "请选择小于 50 MB 的文件" : "";
    file.setCustomValidity(error);
    help.textContent = error || (choice.size >= 1024 * 1024
      ? (choice.size / (1024 * 1024)).toFixed(2) + " MB"
      : Math.ceil(choice.size / 1024) + " KB") + " · 点击可重新选择";
  }
  file.addEventListener("input", updateFileLabel);
  file.addEventListener("change", updateFileLabel);
  premise.addEventListener("input", () => {
    document.getElementById("premise-length").textContent = premise.value.length + " / " + premise.maxLength;
  });

  if (progressBody) {
    progressBody.addEventListener("click", async function (ev) {
      const btn = ev.target.closest("[data-cancel-job]");
      if (!btn || btn.disabled) return;
      ev.preventDefault();
      const name = btn.getAttribute("data-workspace") || "";
      const jobId = btn.getAttribute("data-cancel-job") || "";
      if (!name || !jobId) return;
      btn.disabled = true;
      try {
        const res = await fetch("/api/workspace/" + encodeURIComponent(name) + "/job/" + encodeURIComponent(jobId) + "/cancel", {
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
        if (!btn.isConnected) return;
        const notice = document.getElementById("cancel-notice");
        if (notice) notice.innerHTML = '<div class="alert info">取消请求已发送，等待当前步骤结束。</div>';
      } catch (err) {
        if (!btn.isConnected) return;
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
      if (panelUpload.hidden || submitted || changingPathBlocked()) return;
      if (hasDraft(premiseForm)) {
        confirmingCreation = true;
        try {
          if (!await window.uiConfirmWizardSwitch("导入成功后，原创开书里尚未提交的作品名和立意会丢失。可以取消本次导入，先返回复制立意。")) return;
        } finally {
          confirmingCreation = false;
        }
      }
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
          if (res.status === 409) errBox.textContent = "作品名已被使用，请换一个名字。";
          else errBox.innerHTML = renderErrorCard(data);
          wizardSetFormBusy(novelForm, false);
          return;
        }
        submitted = true;
        show(panelProgress);
        if (!data || data.name !== fd.get("workspace") || typeof data.job_id !== "string" || !data.job_id) {
          renderWizardReconcile(fd.get("workspace"));
          return;
        }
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
    // The server can create the book (and start expansion) before the
    // response is lost. Keep the author's text selectable and block replays.
    function reconcilePremise(name) {
      wizardSetFormBusy(premiseForm, false);
      premiseForm.elements.workspace.readOnly = premise.readOnly = true;
      premiseExpand.disabled = premiseSubmit.disabled = true;
      renderWizardReconcile(name, premiseErrBox);
    }
    if (premiseExpand) premiseExpand.addEventListener("change", syncPremiseSubmitKind);
    syncPremiseSubmitKind();
    premiseForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (panelPremise.hidden || submitted || changingPathBlocked() || premiseSubmit.disabled) return;
      if (premiseErrBox) premiseErrBox.innerHTML = "";
      const fd = new FormData(premiseForm);
      const payload = {
        workspace: (fd.get("workspace") || "").trim(),
        premise: (fd.get("premise") || "").trim(),
        // iter 051a: unchecked checkbox is absent from FormData → false
        expand: fd.get("expand") != null,
      };
      if (!payload.premise) {
        premiseErrBox.textContent = "请先写下故事立意。";
        premise.focus();
        return;
      }
      const other = hasDraft(novelForm) ? "导入续写里尚未提交的作品名和文件选择将丢失，本地文件不受影响。" : "";
      confirmingCreation = true;
      try {
        if (payload.expand) {
          if (!expansionReady || !await window.uiConfirmPaidAction({
            title: "确认从立意创建作品",
            action: "将根据当前立意生成作品设定。真实生成会把立意发送给模型服务。",
            scope: "生成一份立意扩写稿，最多 2 次模型请求，额度上限 1 元，最长等待 15 分钟。",
            preservation: "立意会保留。开始后可在工作台查看和编辑结果。" + other,
          })) return;
        } else if (other && !await window.uiConfirmWizardSwitch(other)) {
          return;
        }
      } finally {
        confirmingCreation = false;
      }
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
          if (payload.expand && res.status >= 500) {
            reconcilePremise(payload.workspace);
            return;
          }
          if (res.status === 409) premiseErrBox.innerHTML = '已有同名作品，请先到<a href="/library" target="_blank" rel="noopener">书架</a>核对创建和扩写结果，避免重复提交。';
          else premiseErrBox.innerHTML = renderErrorCard(data);
          wizardSetFormBusy(premiseForm, false);
          syncPremiseSubmitKind();
          return;
        }
        if (!data || data.name !== payload.workspace) {
          reconcilePremise(payload.workspace);
          return;
        }
        submitted = true;
        window.setPendingToastAndNavigate(
          { kind: "info", msg: "已创建：" + data.name + "，进入工作台" },
          "/w/" + encodeURIComponent(data.name) + "/workbench"
        );
      } catch (err) {
        if (payload.expand) {
          reconcilePremise(payload.workspace);
          return;
        }
        err.code = err.code || "network";
        if (premiseErrBox) premiseErrBox.innerHTML = renderErrorCard(err);
        wizardSetFormBusy(premiseForm, false);
        syncPremiseSubmitKind();
      }
    });
  }


  async function poll(name, jobId) {
    while (true) {
      try {
        const res = await fetch("/api/workspace/" + encodeURIComponent(name) + "/job/" + encodeURIComponent(jobId));
        const job = await res.json().catch(() => null);
        if (!res.ok || !job || typeof job !== "object") {
          renderWizardReconcile(name);
          wizardSetFormBusy(novelForm, false);
          return;
        }
        const disposition = wizardJobPollDisposition(job.status);
        if (disposition === "invalid" || job.status === "lost" || job.job_id !== jobId) {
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
  function renderWizardReconcile(name, target) {
    const jobsHref = "/w/" + encodeURIComponent(name) + "/jobs";
    const newTab = target ? ' target="_blank" rel="noopener"' : '';
    const notice = target ? "创建结果待确认。" : "任务状态无法确认，已停止自动刷新。";
    (target || progressBody).innerHTML = '<div class="alert warn">' + notice + '请先查看任务记录，核对创建结果，避免重复提交。</div>' +
      '<div class="cluster"><a class="btn btn-secondary" href="' + jobsHref + '"' + newTab + '>查看任务页</a>' +
      '<a class="btn btn-ghost" href="/library"' + newTab + '>返回书架</a></div>';
  }
  function renderProgress(job, name, jobId) {
    const pct = Math.min(100, Math.max(0, Math.round(job.progress * 100) || 0));
    // Updating the progress meter must not replace a focused cancel button.
    const stage = wizardJobPollDisposition(job.status);
    if (progressBody.dataset.stage !== stage) {
      progressBody.dataset.stage = stage;
      progressBody.innerHTML =
        '<div class="wizard-progress-title"><strong>《' + escapeHtml(name) + '》</strong>' +
        '<span role="status"></span></div>' +
        '<progress aria-label="导入进度" max="100"></progress>' + renderWizardActions(job, name, jobId);
    }
    const status = progressBody.querySelector('[role="status"]');
    const label = wizardStatusLabel(job.status) + " · " + pct + "%";
    if (status.textContent !== label) status.textContent = label;
    progressBody.querySelector("progress").value = pct;
    if (stage === "active" && job.cancel_requested) {
      const cancel = progressBody.querySelector("[data-cancel-job]");
      if (cancel && !cancel.disabled) {
        cancel.disabled = true;
        document.getElementById("cancel-notice").textContent = "取消请求已发送，等待当前步骤结束。";
      }
    }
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
    let buttons = "";
    if (group === "running") {
      buttons =
        '<a class="btn btn-ghost" href="/library">继续浏览书架</a>' +
        '<a class="btn btn-secondary" href="' + jobsHref + '">查看任务</a>' +
        '<button type="button" class="btn btn-danger" data-workspace="' + escapeHtml(name) +
        '" data-cancel-job="' + escapeHtml(jobId) + '">取消任务</button>';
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
      '<div id="cancel-notice" role="status"></div>' +
      '<div class="cluster">' + buttons + "</div>" +
      "</div>";
  }
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
})();
