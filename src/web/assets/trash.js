  // ===== page: trash =====================================================
  async function initTrash() {
    const box = document.getElementById("trash-list");
    if (!box) return;
    box.innerHTML = skeleton(4);
    await reloadTrashList();
  }
  async function reloadTrashList() {
    const box = document.getElementById("trash-list");
    if (!box) return;
    try {
      const data = await fetchJson("/api/trash");
      const entries = Array.isArray(data.entries) ? data.entries.filter(function (entry) {
        return entry && typeof entry === "object" && typeof entry.entry === "string" &&
          typeof entry.original_name === "string";
      }) : [];
      if (!entries.length) {
        box.innerHTML = emptyState("回收站是空的", "从书架移除的小说会暂存在这里。", "");
        return;
      }
      const rows = entries.map(function (e) {
        return (
          '<article class="trash-card">' +
          renderBookCover(e.original_name) +
          '<div><p class="eyebrow ornament">仍可恢复</p><h2>' + escapeHtml(e.original_name) + '</h2></div>' +
          '<dl class="trash-meta">' +
          '<div><dt>移入回收站</dt><dd>' + escapeHtml(publicDateLabel(e.deleted_at)) + '</dd></div>' +
          '</dl>' +
          '<div class="cluster trash-actions">' +
          '<button class="btn btn-secondary" data-trash-restore="' + escapeHtml(e.entry) +
          '" data-trash-name="' + escapeHtml(e.original_name) + '">恢复作品</button>' +
          '<button class="btn btn-danger btn-sm" data-trash-purge="' + escapeHtml(e.entry) +
          '" data-trash-name="' + escapeHtml(e.original_name) + '">永久删除</button>' +
          '</div></article>'
        );
      }).join("");
      box.innerHTML = rows;
    } catch (err) {
      box.innerHTML = publicLoadError(
        "回收站没有读取成功",
        "回收站中的内容仍然保留，没有执行恢复或删除。请重新加载后再试。",
        '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>'
      );
    }
  }
  document.addEventListener("click", async function (ev) {
    const r = ev.target.closest("[data-trash-restore]");
    if (r) {
      ev.preventDefault();
      const entry = r.getAttribute("data-trash-restore");
      showRestoreModal(entry, r.getAttribute("data-trash-name") || "作品");
      return;
    }
    const p = ev.target.closest("[data-trash-purge]");
    if (p) {
      ev.preventDefault();
      showPurgeModal(p.getAttribute("data-trash-purge"), p.getAttribute("data-trash-name") || "作品");
    }
  });
  function showRestoreModal(entry, originalName) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="restore-title">' +
      '<div class="modal-header" id="restore-title">恢复作品</div>' +
      '<div class="modal-body"><p>将把《' + escapeHtml(originalName) + '》恢复到作品列表。</p>' +
      '<p class="muted">作品内容会保持原样，其他作品不会受到影响。</p><div id="modal-restore-error"></div></div>' +
      '<div class="modal-footer"><button type="button" class="btn btn-ghost" data-modal-close>取消</button>' +
      '<button type="button" class="btn btn-secondary" id="modal-restore-btn">确认恢复</button></div></div>';
    const btn = backdrop.querySelector("#modal-restore-btn");
    const err = backdrop.querySelector("#modal-restore-error");
    const cancel = backdrop.querySelector("[data-modal-close]");
    const close = mountModal(backdrop, { initialFocus: btn, canClose: function () { return !btn.disabled; } });
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop || ev.target.hasAttribute("data-modal-close")) close();
    });
    btn.addEventListener("click", async function () {
      setControlBusy(btn, true, "正在恢复");
      cancel.disabled = true;
      try {
        const data = await postJson("/api/trash/" + encodeURIComponent(entry) + "/restore", {});
        setControlBusy(btn, false);
        close();
        showToast("已恢复作品：《" + data.restored_to + "》", "info");
        await reloadTrashList();
      } catch (error) {
        err.innerHTML = publicLoadError(
          "恢复没有完成", "作品仍在回收站中。请检查是否已有同名作品，再重新尝试。", ""
        );
        setControlBusy(btn, false);
        cancel.disabled = false;
      }
    });
  }
  function showPurgeModal(entry, originalName) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="purge-title">' +
      '<div class="modal-header" id="purge-title">永久删除作品</div>' +
      '<div class="modal-body">' +
      '<p>将永久删除《' + escapeHtml(originalName) + '》及其中保存的本地内容，<strong>完成后无法恢复</strong>。</p>' +
      '<p class="muted">只会删除这一部作品，其他作品不会受到影响。</p>' +
      '<p>请输入作品名称 <strong>' + escapeHtml(originalName) + '</strong> 以继续。</p>' +
      '<div class="field"><label for="modal-purge-input">确认名称</label>' +
      '<input type="text" id="modal-purge-input" autocomplete="off" aria-describedby="modal-purge-error">' +
      '</div>' +
      '<div id="modal-purge-error" role="status" aria-live="polite"></div>' +
      '</div>' +
      '<div class="modal-footer">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>取消</button>' +
      '<button type="button" class="btn btn-danger" id="modal-purge-btn" disabled>确认永久删除</button>' +
      '</div></div>';
    const input = backdrop.querySelector("#modal-purge-input");
    const btn = backdrop.querySelector("#modal-purge-btn");
    const cancel = backdrop.querySelector("[data-modal-close]");
    const err = backdrop.querySelector("#modal-purge-error");
    let committed = false;
    const close = mountModal(backdrop, { initialFocus: input, canClose: function () { return !committed; } });
    input.addEventListener("input", function () {
      btn.disabled = input.value !== originalName;
    });
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop || ev.target.hasAttribute("data-modal-close")) close();
    });
    btn.addEventListener("click", async function () {
      if (committed || input.value !== originalName) return;
      committed = true;
      input.disabled = true;
      cancel.disabled = true;
      setControlBusy(btn, true, "正在删除");
      err.innerHTML = '<div class="alert info">正在永久删除；完成前请不要关闭页面。</div>';
      try {
        await postJson("/api/trash/" + encodeURIComponent(entry) + "/purge", { confirm: entry });
        committed = false;
        close();
        showToast("已永久删除作品：《" + originalName + "》", "info");
        await reloadTrashList();
      } catch (e) {
        committed = false;
        input.disabled = false;
        cancel.disabled = false;
        err.innerHTML = publicLoadError(
          "永久删除没有完成", "作品内容仍保留在回收站中。请保持页面打开并重新尝试。", ""
        );
        setControlBusy(btn, false);
      }
    });
  }
