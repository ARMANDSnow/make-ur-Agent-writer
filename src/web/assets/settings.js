(async function () {
  const form = document.getElementById("settings-form");
  const errBox = document.getElementById("settings-error");
  const banner = document.getElementById("restart-banner");
  const modeBox = document.getElementById("settings-mode");
  const submit = document.querySelector('button[form="settings-form"]');
  const dirtyNote = document.getElementById("preferences-dirty");
  if (!form) return;
  let initial = {};
  let configured = {};
  const uiInitial = {};
  const editable = [
    { key: "OPENAI_STREAM", label: "逐步显示生成内容", help: "开启后，生成中的文字会逐步显示。", kind: "checkbox", group: "basic" },
    { key: "DISABLE_PROMPT_CACHE", label: "每次重新准备上下文", help: "开启后不复用已准备的上下文，通常会增加等待时间。", kind: "checkbox", group: "basic" },
    { key: "WRITE_MAX_TOKENS", label: "单章文字量上限", help: "单位为模型词元。填写正整数，留空使用默认值。", kind: "number", group: "basic" },
    { key: "WRITE_PROMPT_PROFILE", label: "正文写作方案", help: "留空时使用项目默认方案。", kind: "text", group: "advanced" },
    { key: "OPENAI_MODEL", label: "默认文字生成服务", help: "填写服务要求的完整标识。", kind: "text", group: "advanced" },
    { key: "OPENAI_BASE_URL", label: "默认文字生成地址", help: "仅在所用服务要求自定义地址时填写。", kind: "text", group: "advanced" },
    { key: "OPENAI_API_KEY", label: "默认文字生成凭据", help: "页面不会回显已保存内容；留空保持不变。", kind: "secret", group: "advanced" },
    { key: "MODEL_PROFILE", label: "生成配置方案", help: "留空时沿用项目默认方案。", kind: "text", group: "advanced" },
    { key: "PLANNER_MODEL", label: "故事规划生成服务", help: "留空时沿用默认文字生成服务。", kind: "text", group: "advanced" },
    { key: "PLANNER_BASE_URL", label: "故事规划生成地址", help: "仅在规划服务使用独立地址时填写。", kind: "text", group: "advanced" },
    { key: "PLANNER_API_KEY", label: "故事规划生成凭据", help: "页面不会回显已保存内容；留空保持不变。", kind: "secret", group: "advanced" },
  ];
  try {
    const responses = await Promise.all([fetch("/api/settings"), fetch("/api/preflight")]);
    const settingsData = await responses[0].json().catch(() => ({}));
    const modeData = await responses[1].json().catch(() => ({}));
    if (!responses[0].ok || !responses[1].ok || typeof modeData.is_mock !== "boolean" ||
        !settingsData.settings || typeof settingsData.settings !== "object" || Array.isArray(settingsData.settings)) throw new Error("load_failed");
    initial = settingsData.settings;
    configured = settingsData.configured && typeof settingsData.configured === "object" ? settingsData.configured : {};
    if (modeBox) {
      modeBox.innerHTML = modeData.is_mock
        ? '<strong>离线模式</strong><span>当前不会发起真实生成请求，也不会使用真实额度。</span>'
        : modeData.pricing_known === false
          ? '<strong>真实生成暂不可用</strong><span>当前模型缺少可信单价，付费请求会被安全阻断。请更换为已有明确本地价格的模型并重启服务。</span>'
          : '<strong>真实生成方式已选择</strong><span>开始前仍需确认范围和计费方式。自动续写按实际用量计费。</span>';
    }
  } catch (err) {
    if (modeBox) modeBox.innerHTML = '<strong>运行方式未能读取</strong><span>没有修改任何设置。请重新加载页面后再试。</span>';
    errBox.innerHTML = '<div class="alert error">设置没有读取成功；已有设置没有改变。</div>' +
      '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>';
    if (submit) submit.disabled = true;
    return;
  }
  const advanced = document.createElement("details");
  advanced.className = "details-fold settings-advanced";
  advanced.innerHTML = '<summary>连接设置（高级）</summary><p class="muted">仅在需要连接你自己的生成服务时修改；保存不代表已经授权使用。</p><div class="stack" data-settings-advanced></div>';
  const advancedBody = advanced.querySelector("[data-settings-advanced]");
  editable.forEach(function (spec) {
    const v = typeof initial[spec.key] === "string" ? initial[spec.key] : "";
    const row = document.createElement("div");
    row.className = "field preference-" + spec.kind;
    const helpId = "setting-help-" + spec.key.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const inputId = "setting-" + spec.key.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (spec.kind === "checkbox") {
      const checked = /^(?:1|true|yes|on)$/i.test(v);
      uiInitial[spec.key] = checked ? "1" : "0";
      row.innerHTML = '<label class="field-check" for="' + inputId + '">' +
        '<input id="' + inputId + '" name="' + spec.key + '" type="checkbox" role="switch" value="1"' + (checked ? " checked" : "") +
        ' aria-describedby="' + helpId + '"> <span>' + escapeHtml(spec.label) + '</span></label>' +
        '<small id="' + helpId + '">' + escapeHtml(spec.help) + '</small>';
    } else if (spec.kind === "number") {
      const safeValue = /^\d*$/.test(v) ? v : "";
      uiInitial[spec.key] = safeValue;
      row.innerHTML = '<label for="' + inputId + '">' + escapeHtml(spec.label) + '</label>' +
        '<input id="' + inputId + '" name="' + spec.key + '" type="number" min="1" step="1" value="' +
        escapeHtml(safeValue) + '" inputmode="numeric" aria-describedby="' + helpId + '">' +
        '<small id="' + helpId + '">' + escapeHtml(spec.help) + '</small>';
    } else {
      const secret = spec.kind === "secret";
      const safeValue = secret ? "" : v;
      uiInitial[spec.key] = safeValue;
      const configuredText = secret && configured[spec.key] ? "已配置；留空保持不变。" : spec.help;
      row.innerHTML = '<label for="' + inputId + '">' + escapeHtml(spec.label) + '</label>' +
        '<input id="' + inputId + '" name="' + spec.key + '" type="' + (secret ? "password" : "text") +
        '" value="' + escapeHtml(safeValue) + '" autocomplete="off" aria-describedby="' + helpId + '">' +
        '<small id="' + helpId + '">' + escapeHtml(configuredText) + '</small>';
    }
    (spec.group === "advanced" ? advancedBody : form).appendChild(row);
  });
  form.appendChild(advanced);
  function changes() {
    const payload = {};
    for (const input of form.querySelectorAll("input")) {
      const value = input.type === "checkbox" ? (input.checked ? "1" : "0") : input.value.trim();
      if (value === uiInitial[input.name]) continue;
      payload[input.name] = value;
    }
    return payload;
  }
  function updateNote() {
    if (dirtyNote) dirtyNote.hidden = !Object.keys(changes()).length;
  }
  form.addEventListener("input", updateNote);
  window.addEventListener("beforeunload", function (event) {
    if (!Object.keys(changes()).length) return;
    event.preventDefault();
    event.returnValue = "";
  });
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (form.getAttribute("aria-busy") === "true") return;
    errBox.innerHTML = "";
    const payload = changes();
    if (Object.keys(payload).length === 0) {
      errBox.innerHTML = '<div class="alert info">没有需要保存的修改。</div>';
      return;
    }
    if (banner) banner.hidden = true;
    form.setAttribute("aria-busy", "true");
    if (submit) { submit.disabled = true; submit.setAttribute("aria-busy", "true"); submit.textContent = "正在保存"; }
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "X-Settings-Mutation-Intent": "update-v1",
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        errBox.innerHTML = '<div class="alert error">设置没有保存；当前输入已保留。请检查填写内容后重试。</div>';
        return;
      }
      const result = await res.json();
      if (!result || result.saved !== true || !Array.isArray(result.updated_keys)) {
        throw new Error("unconfirmed");
      }
      const keys = Object.keys(payload);
      const accepted = keys.filter(key => result.updated_keys.includes(key));
      accepted.forEach(function (key) {
        const spec = editable.find(function (item) { return item.key === key; });
        const input = form.querySelector('[name="' + key + '"]');
        if (spec && spec.kind === "secret") {
          // A second edit may have been entered while the request was pending.
          if (input && input.value.trim() === payload[key]) input.value = "";
          if (input) input.nextElementSibling.textContent = "已配置；留空保持不变。";
          uiInitial[key] = "";
        } else {
          uiInitial[key] = payload[key];
        }
      });
      updateNote();
      if (accepted.length !== keys.length) {
        errBox.innerHTML = '<div class="alert error">部分设置未被接受，输入已保留。请检查是否填写了掩码或占位符。</div>';
      }
      if (banner && accepted.length) {
        banner.hidden = false;
        banner.innerHTML = '<div class="alert info">' +
          (accepted.length === keys.length ? "设置已保存。" : "已保存其余设置。") +
          '请重启本地服务，让新设置生效。</div>';
      }
    } catch (err) {
      errBox.innerHTML = '<div class="alert error">无法确认保存结果，当前输入已保留。请检查本地服务。</div>';
    } finally {
      form.setAttribute("aria-busy", "false");
      if (submit) { submit.disabled = false; submit.removeAttribute("aria-busy"); submit.textContent = "保存设置"; }
    }
  });
  if (submit) submit.disabled = false;
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
})();
