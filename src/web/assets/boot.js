  let accessibleControlSeq = 0;
  function associateFormLabels(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const scoped = scope.matches && scope.matches(".ui-public, .ui-novel")
      ? scope
      : (scope.closest && scope.closest(".ui-public, .ui-novel"));
    if (!scoped && scope !== document) return;
    scope.querySelectorAll(".field > label").forEach(function (label) {
      const field = label.parentElement;
      const targetId = label.getAttribute("for");
      const control = targetId ? document.getElementById(targetId) : (field && field.querySelector("input, textarea, select"));
      if (!control) return;
      if (!control.id) control.id = "form-control-" + (++accessibleControlSeq);
      if (!targetId) label.setAttribute("for", control.id);
      if (control.required && !label.querySelector(".required-note")) {
        const note = document.createElement("span");
        note.className = "required-note";
        note.textContent = "（必填）";
        label.appendChild(note);
      }
    });
  }

  function observeAccessibleLabels() {
    const app = document.querySelector(".ui-public, .ui-novel");
    if (!app) return;
    associateFormLabels(app);
    const observer = new MutationObserver(function (records) {
      records.forEach(function (record) {
        record.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) associateFormLabels(node);
        });
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("invalid", function (ev) {
        const control = ev.target;
        if (!control || !control.closest || !control.closest(".field")) return;
        control.setAttribute("aria-invalid", "true");
        const field = control.closest(".field");
        let error = field.querySelector(".field-error");
        if (!error) {
          error = document.createElement("small");
          error.className = "field-error";
          error.id = control.id + "-error";
          error.setAttribute("role", "alert");
          field.appendChild(error);
        }
        error.textContent = "请检查这一项后再继续。";
        const described = new Set((control.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
        described.add(error.id);
        control.setAttribute("aria-describedby", Array.from(described).join(" "));
    }, true);
    document.addEventListener("input", function (ev) {
        const control = ev.target;
        if (!control || !control.matches || !control.matches(".field input, .field textarea, .field select")) return;
        if (control.checkValidity()) {
          control.removeAttribute("aria-invalid");
          const field = control.closest(".field");
          const error = field && field.querySelector(".field-error");
          if (error) error.textContent = "";
        }
    });
  }

  // ---- dispatch ---------------------------------------------------------
  function boot() {
    initShellControls();
    initQuickJump();
    observeAccessibleLabels();
    // iter062: error cards render on every page now, so their CTA buttons
    // (data-cta-action) must be live everywhere — bind once globally, not only
    // on /continue. Idempotent (ctaActionsBound guard), document-delegated.
    bindCtaActions();
    try {
      const pending = sessionStorage.getItem("__pending_toast");
      if (pending) {
        sessionStorage.removeItem("__pending_toast");
        const t = JSON.parse(pending);
        showToast(t.msg, t.kind || "info");
      }
    } catch {
      // A blocked storage area or expired notice must not prevent page setup.
    }
    if (pageKind === "landing") return initWritingDesk();
    if (pageKind === "wizard") return applyStorySeed();
    if (pageKind === "index") return initIndex();
    if (pageKind === "trash") return initTrash();
    if (pageKind === "workspace_overview") return initWorkspaceOverview();
    if (pageKind === "continuation") return initGuidedContinuation();
    if (pageKind === "continue") return initContinue();
    if (pageKind === "workbench") return initWorkbench();
    if (pageKind === "chapters") return initChapters();
    if (pageKind === "search") return initSearch();
    if (pageKind === "chapter_detail") return initChapterDetail();
    if (pageKind === "reviews") return initReviews();
    if (pageKind === "plan") return initPlan();
    if (pageKind === "insights") return initInsights();
    if (pageKind === "jobs") return initJobs();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
