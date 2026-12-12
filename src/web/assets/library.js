  // ===== page: index ======================================================
  async function initIndex() {
    const shelf = document.getElementById("workspace-shelf");
    const stats = document.getElementById("shelf-stats");
    const search = document.getElementById("library-search");
    const live = document.getElementById("library-status");
    const controls = document.getElementById("library-controls");
    const noResults = document.getElementById("library-no-results");
    const create = document.getElementById("library-create");
    if (!shelf || !stats || !search || !live || !controls || !noResults || !create) return;
    shelf.setAttribute("aria-busy", "true");
    shelf.innerHTML = skeleton(4);
    try {
      const data = await fetchJson("/api/workspaces/overview");
      if (!data || !Array.isArray(data.workspaces)) throw new Error("作品列表格式不完整");
      const items = data.workspaces.filter(function (item) {
        return item && typeof item.name === "string" && item.name &&
          (item.type === "novel" || item.type === "unknown");
      });
      if (!items.length) {
        controls.hidden = true;
        create.hidden = true;
        shelf.innerHTML = renderEmptyShelf();
        live.textContent = "当前没有作品。";
        return;
      }
      // Sort once so filtering never changes the order of books with equal timestamps.
      items.sort(function (a, b) {
        return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
      });
      stats.textContent = items.length + " 部作品";
      shelf.innerHTML = items.map(renderWorkspaceCard).join("");
      controls.hidden = false;
      controls.disabled = false;
      const modeButtons = controls.querySelectorAll("[data-library-mode]");
      const viewButtons = controls.querySelectorAll("[data-library-view]");
      const cards = Array.from(shelf.children);
      let mode = "all";
      function filterBooks() {
        const query = search.value.trim().toLocaleLowerCase("zh-CN");
        let visible = 0;
        items.forEach(function (item, index) {
          const matches = (mode === "all" || (item.type === "novel" && item.creation_mode === mode)) &&
            item.name.toLocaleLowerCase("zh-CN").includes(query);
          cards[index].hidden = !matches;
          if (matches) visible++;
        });
        modeButtons.forEach(function (button) {
          button.setAttribute("aria-pressed", String(button.dataset.libraryMode === mode));
        });
        noResults.hidden = visible !== 0;
        live.textContent = "显示 " + visible + " 部作品，按最近更新排列。";
      }
      function setView(view) {
        shelf.dataset.view = view === "list" ? "list" : "covers";
        viewButtons.forEach(function (button) {
          button.setAttribute("aria-pressed", String(button.dataset.libraryView === shelf.dataset.view));
        });
      }
      // Remember only a display preference. The query, titles and work list stay in memory.
      let savedView;
      try { savedView = localStorage.getItem("novel-library-view"); } catch {}
      setView(savedView);
      filterBooks();
      search.addEventListener("input", filterBooks);
      modeButtons.forEach(function (button) {
        button.addEventListener("click", function () {
          mode = button.dataset.libraryMode;
          filterBooks();
        });
      });
      viewButtons.forEach(function (button) {
        button.addEventListener("click", function () {
          setView(button.dataset.libraryView);
          try { localStorage.setItem("novel-library-view", shelf.dataset.view); } catch {}
        });
      });
      noResults.querySelector("[data-clear-library-search]").addEventListener("click", function () {
        search.value = "";
        mode = "all";
        filterBooks();
        search.focus();
      });
    } catch (err) {
      controls.hidden = true;
      create.hidden = false;
      stats.textContent = "";
      shelf.innerHTML = publicLoadError(
        "作品列表没有读取成功",
        "已有本地作品不会因此改变。可以重新加载，或继续创建新作品。",
        '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>'
      );
      live.textContent = "作品列表没有读取成功。";
    } finally {
      shelf.removeAttribute("aria-busy");
    }
  }
  function renderEmptyShelf() {
    return '<div class="library-empty">' +
      '<svg aria-hidden="true" width="188" height="112" viewBox="0 0 188 112" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">' +
      '<circle cx="125" cy="42" r="25" fill="var(--accent)" stroke="none"/>' +
      '<path d="M7 93h174M19 97h96M125 97h38M34 102h41M34 93V26h12v67m-12-58h12m-12 3h12M34 80h12M46 93V16h15v77M46 23h15m-10 7v35m5-28v30M46 84h15"/>' +
      '<path fill="var(--ink)" d="M61 93V34h11v59z"/><path stroke="var(--paper)" d="M63 42h7m-7 41h7"/>' +
      '<path fill="var(--paper)" d="m72 33 13-3 15 60-13 3zM73 38l13-3m-2 48 13-3M100 93v-9h54v9z"/>' +
      '<path fill="var(--paper)" d="M107 84V73h53v11zm39-8h13m-46 0h19m11 4h15m-48 0h10m-18 8h19m18 0h13"/>' +
      '</svg><h2>书架还是空的</h2>' +
      '<p>从一句话开始原创，或接着已有的小说写下去。</p>' +
      '<div class="cluster"><a class="btn btn-primary" href="/wizard?type=novel">导入小说</a>' +
      '<a class="btn btn-secondary" href="/wizard?type=premise">创建原创故事</a></div></div>';
  }
  function publicLoadError(title, explanation, actions) {
    return '<div class="error-card" role="alert"><div class="error-card-head">' +
      '<span class="error-card-icon" aria-hidden="true">!</span><div class="error-card-copy">' +
      '<p class="error-card-title">' + escapeHtml(title) + '</p>' +
      '<p class="error-card-cause">' + escapeHtml(explanation) + '</p></div></div>' +
      '<div class="cluster error-card-actions">' + (actions || "") + '</div></div>';
  }
  function safePublicCount(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
  }
  function safeOptionalCount(value) {
    const number = finiteStyleNumber(value);
    return number != null && number >= 0 ? Math.floor(number) : null;
  }
  function publicDateLabel(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value)) return "尚无更新记录";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "尚无更新记录";
    return new Intl.DateTimeFormat("zh-CN", {
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
    }).format(date);
  }

  // The artwork is fixed, local and independent of the manuscript. Keep user
  // text out of SVG, URLs and style declarations. The adjacent heading names
  // the book for assistive technology even where the jacket title is clipped.
  const COVER_PRINTS = [
    ["tide", `
      <circle cx="127" cy="110" r="27" fill="#f9dfac"/>
      <path fill="#627c83" d="M0 106l20 10 13 14 8-3 13 9 13-5 6 4 12-3 10 6 14-6 9 1 26-12 6 2 21-11 9-9v62H0z"/>
      <path fill="#354f5c" d="M0 124l26 14 15 2 11 5 20 5 5 3H0zM85 153l13-4 26-7 17-8 9 1 24-16 6 2v34z"/>
      <path fill="#152632" d="M0 130l13 7 12 10 26 7H0zm126 26 13-7 12-2 16-9 13-1v20z"/>
      <path fill="#3c5e6b" d="M0 155h180v85H0z"/>
      <path stroke="#89a7a6" d="M0 161h64m10 0h55m1-3h50M0 165h29m10 0h28m17-8h25m-84 16h20m-45 6h39m68-8h49m4 0h20m-39 6h35M0 198h23m111-3h46m-60-9h30m7 0h23m-99 27h43M0 221h49m8 0h34m43-3h46"/>
      <path fill="#efd09c" d="M85 156h63l-28 2 20 2-38 1 10-2zm22 10 23-2 22 3-30 2zm-11 9 40-3-4 2 20 2-30 2zm14 8 24-2 8 2-32 2zm-18 9 46-3-18 2 36 2-52 2z"/>
      <path fill="#f9eed3" d="M54 144q-4 18-25 40l25-4zm4 9v27l16 3z"/>
      <path stroke="#1b2936" d="M56 141v48M34 188l22-47 18 48"/>
      <path fill="#142533" d="M21 186q37 6 65-1l-9 8-39 1zM0 211l18-8 8 2 5-1 11 5-12 7-30 3zm180-5-26 3-9 7-14-2-17 6-20 8-16 2-30 10h132z"/>
      <path stroke="#d3c095" d="M22 198h41m-28 4h44m-26 4h14m-26-94q6 0 8 4 3-7 9-8m2-8q4 0 6 3 2-6 6-6"/>
    `],
    ["bloom", `
      <path fill="#4d2930" d="M-4 249q39-6 63-37l15-26 12-10 1-6-20 12-19 22-39 16-13 8zM4 221l25-25 8-27-1-22 5-21 6-5-7 28 3 26-1 21-9 13zm62-42 25-22 37-9 26-20-17 17-22 11-25 7-22 24z"/>
      <path fill="#49272c" d="M45 182l21-27 7-27-1-12 7 10-10 31zm46-22 14-32 2 8-10 18zm21-8 27 5 25-8-23 11zM1 196l29-7 3 3-7 4zm34-44-12-4-16-19 22 16zm94-7 11-28 20-13-18 16z"/>
      <path stroke="#f0a070" stroke-width="1.3" d="M0 236q23-4 48-23M6 226l16-5m37-29 12-9m-12-23 6-8m87 67 26-5m-13-12 13-1"/>
      <g fill="#f7d8ad">
        <path d="M81 87q3 8-4 10-4-7 4-10M95 223q0-9 10-8-2 7-10 8m34-33q-8 4-10-5 8-5 10 5m-7-89q9 2 5 12-7-3-5-12M22 89q-5 4-9-1 6-5 9 1"/>
        <circle cx="30" cy="169" r="4"/><circle cx="19" cy="143" r="3"/><circle cx="77" cy="111" r="4"/><circle cx="113" cy="134" r="3"/><circle cx="138" cy="121" r="4"/><circle cx="172" cy="147" r="4"/>
      </g>
      <g fill="#fff1cf">${[[40,153,1],[11,128,.75],[37,123,.64],[74,132,.87],[61,162,.66],[96,150,1],[118,151,.68],[156,106,.9],[160,153,.7],[78,181,.86]].map(([x, y, k]) =>
        '<g transform="translate(' + x + ' ' + y + ') scale(' + k + ')"><path d="M0-5C-7-20 9-20 5-5 19-13 20 3 6 2 18 11 4 17 2 5-3 17-14 7-3 2-20 2-14-13 0-5"/><circle fill="#cb6d49" cy="-1" r="2.8"/></g>'
      ).join("")}</g>
      <path fill="#302835" d="M144 186q-1-11-10-17 12 1 19 16l7 3-7 1q-4 12-15 16l6-12-15 2 10-6-14-5z"/>
    `],
    ["pines", `
      <circle cx="60" cy="124" r="31" fill="#bf442d"/>
      <path fill="#fff4dc" d="M0 113h28l22 1-30 2H0zm10 8 33-2 17 2zm170 3-57-2 24 5h33zm-14 5-54 2 40 2z"/>
      <path fill="#a1af96" d="M0 144l15-11 5 2 18-9 9 4 2-2 25 13 20-2 17-10 12 2 14-4 8 4 35-6v55H0z"/>
      <path fill="#648778" d="M0 142l11-1 23 12 11 2 13-5 13-1 20 7 21-11 19-3 22-18 27-5v87H0z"/>
      <path fill="#3e6259" d="M0 164l25-8 17 5 19 11 23 3 20-10 9 1 15-9 14 1 38-16v98H0z"/>
      <path fill="#e2dfc0" d="M0 170l80 1-21 3 68 2-33 5-35 1 14 2-58 2-15 4zm11 25 78-7-26 5-48 6z"/>
      <path fill="#213f39" d="M0 222l42-11 8-5 20 3 27-8 20-14 10-2 19-11 34 1v65H0zm136-28 3-23-6-25 12-31-7-20 6-6 6 28-10 30 10 39z"/>
      <path fill="#213f39" d="m140 148-38-16-13-13 14 9 37 12 33-29-11 17zm5-32-32 1-20-9 22 5 30-3 24-26z"/>
      <path fill="#183a37" d="M112 121q-8-5-20-2l-14-2 14-5-5-3q21-17 42-8l11 2-2-4 15-1-11 8-37 3 15 4zm10 13-13-4 4-6q-18-13-37-3l4 3-17 4 27 1-5 4zm-5-44 21-11 27 1 9 7-10 1 16 4-51 3 5-4zm63 33-26-8-19 6 3 2-11 5 33-1-7 4 27-3z"/>
      <path stroke="#d2c8a8" d="m44 225 23-10m12-3 31-9-7 4m41-29-6-26 1 11m-21-28 10 3"/>
    `],
    ["flight", `
      <circle cx="112" cy="130" r="46" fill="#e3cb99"/>
      <path fill="#739695" d="M0 153q33-5 62 5t70 0l48-10v92H0z"/>
      <path stroke="#e7e3c8" d="M0 166h84m-64 4h120m-27-6h52m-133 23h67m7-11h74M0 192h28m56 18h96m-49 5h49m-73-19h30M0 221h65"/>
      <path fill="#243f46" d="M11 156l65-16 5 3-63 15zm3 5 58-18 9 1-1 2zm83-34 18-40 22-4-13 6 13 1-22 7 20 1z"/>
      <path fill="#fff9e7" d="M56 149q10-10 26-12l25-31q9-14 26-17l-6 6 5-1q-2 7-17 12l12-1q-6 8-15 11l10-1-13 15-7 8 31-12q10-14 22-6l-4 4-10 1-24 15q-20 16-61 9"/>
      <path fill="#f7f4e2" d="M99 142Q82 96 57 94L19 86l22 14-20-3 16 9-17-1 20 10-17-2 24 11-14 1 31 8-5 4 24 6z"/>
      <path fill="#213342" d="M58 95 13 81l28 18-29-6 24 14-19-1 27 13-19-6 33 16-15-18 17 5-21-15 26 5zM146 119l16 1 16 2-29 2q-6-1-3-5M62 144l20-2-10 4 10 1-23 4 4-3-12 1z"/>
      <path fill="#bf442d" d="M138 122q6-9 17-2z"/>
      <path stroke="#1b4448" stroke-width="2" d="M4 240q2-26 19-50m-3 50q-4-33-15-47m5 47q5-23 42-38m92 38q2-36 23-65m-12 65q2-38-18-64m28 64q-3-36 15-41m-46 41q-2-21-22-39"/>
      <path fill="#1b4448" d="M20 199q-4-6 12-18-1 13-12 18m26 7q1-8 20-11-7 10-20 11m119-22q-2-10 13-25-3 17-13 25m-25 2q-12-5-11-22 11 8 11 22m-23 22q-17 1-25-15 22 5 25 15M0 213l18 10 44-3-26 11 67 9H0zm180 19-46-19 11 13-38-7 24 15-51 6h100z"/>
    `],
    ["stars", `
      <circle cx="90" cy="153" r="65" stroke="#b19577"/>
      <circle cx="90" cy="153" r="60" stroke="#b19577" stroke-width=".7" stroke-dasharray="1 4"/>
      <path fill="#f8e0ad" d="M116 95a22 22 0 1 0 25 29 28 28 0 1 1-25-29M60 108l3 10 9 2-9 2-3 10-2-10-10-2 10-2zM31 141l2 5 5 2-5 1-2 6-1-6-5-1 5-2zM150 150l2 7 7 2-7 2-2 6-2-6-7-2 7-2z"/>
      <g fill="#f8e0ad">
        <circle cx="44" cy="91" r="1.5"/><circle cx="71" cy="89" r="1"/><circle cx="25" cy="118" r="2"/><circle cx="50" cy="136" r="1.3"/>
        <circle cx="68" cy="148" r="2"/><circle cx="60" cy="167" r="1.3"/><circle cx="101" cy="147" r="1.2"/><circle cx="138" cy="98" r="1.8"/>
        <circle cx="159" cy="125" r="2"/><circle cx="154" cy="91" r="1.8"/><circle cx="126" cy="171" r="2"/><circle cx="84" cy="113" r="1.8"/>
      </g>
      <path stroke="#e7c18b" stroke-width=".6" d="m44 91 16 29 24-7m-24 7-10 16 18 12-8 19m78-69 16-7 5 34-9 34-24 12"/>
      <path fill="#9b7284" d="M0 179q35 8 46 21 14-5 33-1l41-24 10 3 23-7 27 1v68H0z"/>
      <path fill="#664c68" d="M0 167q46 2 96 35l84-22v60H0z"/>
      <path fill="#251f35" d="M0 209q55 12 69-3l51-8q17 0 60-14v56H0zM82 206v-33l15-15 14 15v33z"/>
      <path fill="#f5c47f" d="M88 177h5v7h-5zm11 0h5v7h-5z"/>
      <path fill="#d5a871" d="M99 203q-49 9-16 13t-65 24h25q87-19 46-25t10-12"/>
    `],
    ["terrace", `
      <path fill="#a64c39" d="M29 240V132a66 66 0 0 1 132 0v108z"/>
      <path fill="#f1d6ab" d="M47 240V135a57 57 0 0 1 114 0v105z"/>
      <circle cx="95" cy="119" r="21" fill="#d16c45"/>
      <path fill="#6c8583" d="M47 142l17-6 15 5 30-14 11 3 22-10 19 10v60H47z"/>
      <path fill="#3d5a62" d="M47 148l24-4 28 7 62-4v42H47z"/>
      <path stroke="#f9d7a3" stroke-width="1.5" d="M69 154h53m-35 4h17m11 3h34m-94 2h29"/>
      <path fill="#263e47" d="M180 121l-70 38v81h70z"/>
      <path fill="#f3d6ab" d="M0 170h110v14H93v14H76v14H59v14H42v14H0z"/>
      <path fill="#c1654c" d="M0 174h110v10H0zm0 14h93v10H0zm0 14h76v10H0zm0 14h59v10H0zm0 14h42v10H0z"/>
      <path fill="#1e333d" d="M128 240q0-36 18-52-2 18-8 25 10-13 28-14-5 13-21 15 12-5 28 1-9 5-21 7 17 1 28 12v6zM47 170l14-49 2 49zm9 0 13-27 2 27z"/>
      <path stroke="#493b39" stroke-width="1.5" d="M114 104q4-2 9 3 1-5 5-6m-1-9q3-1 6 2 1-4 4-4"/>
    `],
  ];
  function renderBookCover(name) {
    const letters = Array.from(String(name));
    let hash = 2166136261;
    for (const letter of letters) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619);
    const [print, artwork] = COVER_PRINTS[(hash >>> 0) % COVER_PRINTS.length];
    const size = letters.length <= 5 ? "short" : letters.length <= 14 ? "medium" : "long";
    return '<span class="book-cover print-' + print + '" aria-hidden="true">' +
      '<svg viewBox="0 0 180 240" fill="none" focusable="false">' + artwork + '</svg>' +
      '<span class="book-lettering ' + size + '">' + escapeHtml(name) + '</span></span>';
  }
  function guidedStage(w) {
    if (w.error || w.creation_mode !== "continuation") return "";
    const names = {
      fresh: "待整理前情", running: "查看生成进度", ready: "待确认走向", choice: "待决定剧情",
      paused: "连写已暂停", review: "待复核正文", done: "本次连写完成", unknown: "待核对任务",
      changed: "创作内容已变更", recheck: "待重新检查剧情", model_changed: "待核对模型配置",
    };
    return Object.prototype.hasOwnProperty.call(names, w.guided) ? names[w.guided] : "";
  }
  function shelfSummary(w) {
    const mode = w.creation_mode === "greenfield" ? "原创" :
      w.creation_mode === "continuation" ? "导入续写" : "创作方式待确认";
    const stages = {
      start: "选择续写起点", prepare: "准备设定", outline: "生成大纲",
      plan: "生成细纲", write: "撰写正文", done: "已完成",
    };
    const guided = guidedStage(w);
    const stage = guided || (!w.error && Object.prototype.hasOwnProperty.call(stages, w.workbench_stage)
      ? stages[w.workbench_stage] : "待确认");
    const chapters = !w.error && Number.isSafeInteger(w.draft_count) && w.draft_count >= 0
      ? w.draft_count + " 章" : "待确认";
    return { mode, stage, chapters, guided };
  }
  function renderWorkspaceCard(w) {
    const name = escapeHtml(w.name);
    if (w.type !== "novel") {
      return '<article class="public-work-card library-unknown"><h2>' + name + '</h2>' +
        '<p>作品类型待确认，确认前不会打开作品。</p>' +
        '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新读取</button></article>';
    }
    const { mode, stage, chapters, guided } = shelfSummary(w);
    const url = "/w/" + encodeURIComponent(w.name) + "/";
    const stageLink = guided
      ? '<a class="library-guided" href="' + url + 'continuation" title="进入自动续写" aria-label="' + stage + '，进入自动续写《' +
        name + '》">' + stage + ' <span aria-hidden="true">↗</span></a>'
      : stage;
    return '<article class="public-work-card">' +
      '<a class="library-entry" href="' + url + '" title="打开《' + name + '》的作品概览">' +
      '<span class="library-jacket">' + renderBookCover(w.name) + '</span>' +
      '<h2>' + name + '</h2><span class="library-mode">' + mode + '</span></a>' +
      '<dl class="library-meta"><div><dt>创作阶段</dt><dd>' + stageLink + '</dd></div>' +
      '<div><dt>正文草稿</dt><dd>' + chapters + '</dd></div>' +
      '<div class="library-date"><dt>最近更新</dt><dd>' + escapeHtml(publicDateLabel(w.updated_at)) + '</dd></div>' +
      '</dl></article>';
  }
  // ===== page: workspace overview =========================================
  async function initWorkspaceOverview() {
    const summary = document.getElementById("overview-summary");
    const remove = document.getElementById("delete-workspace-btn");
    const desk = document.querySelector(".overview-desk");
    if (!summary || !remove || !desk) return;
    document.getElementById("overview-cover").innerHTML = renderBookCover(ws);
    summary.innerHTML = skeleton(2);
    remove.addEventListener("click", function () {
      if (!remove.disabled) showDeleteModal(ws);
    });

    // A slow read begun while writing must not replace the post-job chapters.
    let edition = 0;
    let wasActive = null;
    async function loadPanel(id, path, render, greenfield) {
      const version = edition;
      const panel = document.getElementById(id);
      panel.innerHTML = skeleton(2);
      try {
        const data = await fetchJson(wsUrl(path));
        if (version === edition) panel.innerHTML = render(data, greenfield);
      } catch (err) {
        if (version === edition) panel.innerHTML = renderErrorCard(err);
      }
    }
    async function refreshOverview() {
      try {
        const data = await fetchJson("/api/workspaces/overview");
        const item = data.workspaces.find((w) => w && w.name === ws);
        if (!item || item.type !== "novel" || item.exists === false || item.error ||
            !["greenfield", "continuation"].includes(item.creation_mode)) throw Error("作品状态待确认");
        const active = renderOverview(item);
        if (wasActive === null || (wasActive && !active)) {
          edition++;
          const greenfield = item.creation_mode === "greenfield";
          loadPanel("overview-recent-chapter", "/drafts", renderOverviewChapters, greenfield);
          loadPanel("overview-detail-status", "/status", renderNovelStatusDetails, greenfield);
          loadPanel("overview-detail-cost", "/cost", renderNovelUsageDetails, greenfield);
        }
        wasActive = active;
        if (active) window.setTimeout(refreshOverview, 3000);
      } catch (err) {
        edition++;
        remove.disabled = true;
        desk.hidden = true;
        summary.hidden = true;
        document.getElementById("overview-blockers").hidden = true;
        document.getElementById("overview-mode-intro").textContent = "状态待确认";
        document.getElementById("overview-status-badge").textContent = "";
        document.getElementById("overview-next-action").innerHTML = publicLoadError(
          "没有读到完整的作品状态", "请重新加载，或从任务记录确认进度。已有内容未修改。",
          '<button type="button" class="btn btn-secondary" data-cta-action="reload">重新加载</button>' +
          '<a class="btn btn-ghost" href="' + wsHref("/jobs") + '">查看任务记录</a>'
        );
      }
    }
    await refreshOverview();
  }

  function renderOverviewChapters(data, greenfield) {
    // The list supplies chapter numbers, not edit times or fresh review evidence.
    if (!data || !Array.isArray(data.drafts)) throw Error("章节列表待确认");
    const drafts = data.drafts.filter((draft) => draft && Number.isSafeInteger(draft.chapter) &&
      draft.chapter > 0 && draft.chapter <= 9999 && draft.variant === "final");
    drafts.sort((a, b) => b.chapter - a.chapter);
    if (!drafts.length) {
      return '<p class="overview-no-chapters">' +
        (greenfield ? "还没有保存正文。" : "还没有保存续写章节。") +
        '写完第一章后，可以从这里打开稿件。</p>';
    }
    return drafts.slice(0, 3).map(function (draft) {
      const count = safeOptionalCount(draft.chars);
      return '<a class="overview-chapter" href="' + wsHref("/chapter/" + draft.chapter) + '">' +
        '<strong>第 ' + draft.chapter + ' 章</strong><span class="overview-leader" aria-hidden="true"></span>' +
        '<span>' + (count == null ? "打开章节" : count.toLocaleString("zh-CN") + " 字") + '</span>' +
        '<span aria-hidden="true">→</span></a>';
    }).join("");
  }

  function overviewNumbers(item) {
    function figure(label, number, unit) {
      const count = safeOptionalCount(number);
      return '<div><dt>' + label + '</dt><dd>' +
        (count == null ? "—" : count.toLocaleString("zh-CN") + ' <small>' + unit + '</small>') +
        '</dd></div>';
    }
    const total = safeOptionalCount(item.review_total);
    return (item.creation_mode === "continuation" ? '<dl class="overview-imported">' : '<dl>') +
      (item.creation_mode === "continuation" ? figure("原文章节", item.chapter_count, "章") : "") +
      figure("章节计划", item.plan && !item.plan.error ? item.plan.chapters : null, "章") +
      figure("正文草稿", item.draft_count, "章") +
      figure("历史评审通过", item.review_accepted, "/ " + (total == null ? "—" : total.toLocaleString("zh-CN"))) +
      '</dl>';
  }

  function renderOverview(item) {
    const readiness = item.readiness || {};
    const greenfield = item.creation_mode === "greenfield";
    const recent = item.recent_job;
    const stage = item.workbench_stage;
    const finalStage = stage === "write" || stage === "done";
    const active = Boolean(recent && ["pending", "running"].includes(recent.status));
    const incomplete = recent && ["failed", "blocked", "aborted", "budget_exceeded"].includes(recent.status);
    const knownJob = recent === null || active || incomplete || (recent && recent.status === "succeeded");
    const uncertain = !knownJob || isSubmissionUnknown(recent) ||
      !["start", "prepare", "outline", "plan", "write", "done"].includes(stage);
    const { mode, guided } = shelfSummary(item);
    const intro = document.getElementById("overview-mode-intro");
    const updated = publicDateLabel(item.updated_at);
    intro.textContent = mode + " · " + (updated === "尚无更新记录" ? updated : "更新于 " + updated);
    const statusEl = document.getElementById("overview-status-badge");
    if (uncertain) statusEl.textContent = "状态待确认";
    else if (active || incomplete) statusEl.innerHTML = statusBadge(recent.status);
    else if (finalStage && !guided) statusEl.innerHTML = statusBadge(readiness.status || "unknown");
    else statusEl.textContent = "";

    document.getElementById("delete-workspace-btn").disabled =
      Boolean(uncertain || active || item.guided === "unknown" || item.guided === "running");
    document.getElementById("overview-summary").innerHTML = overviewNumbers(item);
    const allBlockers = Array.isArray(readiness.blockers) ? readiness.blockers : [];
    const warnings = Array.isArray(readiness.warnings) ? readiness.warnings : [];
    const next = document.getElementById("overview-next-action");
    let hint, path = "/workbench", label = "进入创作工作台";
    if (uncertain) {
      hint = "任务状态待确认，请先查看任务记录。";
      path = "/jobs";
      label = "查看任务记录";
    } else if (!greenfield && (guided || (!item.guided && ["start", "prepare"].includes(stage)))) {
      hint = guided || "选择从哪一章接着写，再确认故事走向。";
      path = "/continuation";
      label = "进入自动续写";
    } else if (active) {
      hint = (recent.status === "pending" ? "等待开始" : "正在进行") + " · " + stepLabel(recent.step);
      path = "/jobs";
      label = "查看任务进度";
    } else if (incomplete) {
      hint = "上次任务未完成，请查看任务记录后继续。";
      path = "/jobs";
      label = "查看任务记录";
    } else if (stage === "start") {
      hint = "选择从哪一章接着写。";
      path = "/continue";
      label = "选择续写起点";
    } else if (!finalStage) {
      const stageHints = {
        prepare: greenfield ? "从故事立意开始，准备原创设定。" : "整理原作中的人物、设定和文风。",
        outline: "设定已准备好，下一步是确定故事大纲。",
        plan: "根据故事大纲，安排每一章的情节。",
      };
      hint = stageHints[stage];
    } else if (readiness.status === "ready") {
      hint = greenfield ? "可以开始写正文了。" : "可以续写下一章了。";
    } else if (readiness.status === "warn") {
      hint = "写作前，请留意下方的提示。";
    } else {
      hint = allBlockers.length ? readinessReasonText(allBlockers[0]) : "请先在工作台核对写作条件。";
    }
    const action = '<p>' + escapeHtml(hint) + '</p>' +
      '<a class="btn btn-primary" href="' + wsHref(path) + '">' + label + '<span aria-hidden="true">→</span></a>';
    // Polling must not remove a focused action if the destination hasn't changed.
    if (next.innerHTML !== action) next.innerHTML = action;

    // Before the writing stage the workbench itself is the route to these missing inputs.
    const blockers = finalStage ? allBlockers : allBlockers.filter(function (item) {
      const raw = String(item || "");
      return !(
        raw === "start_point_missing" || raw === "kb_missing" ||
        raw.startsWith("extraction:start_window_unextracted") ||
        raw.startsWith("outline_missing") || raw.startsWith("chapter_plan:") ||
        raw.includes("plan_item_missing")
      );
    });
    const box = document.getElementById("overview-blockers");
    box.hidden = !blockers.length && !warnings.length;
    box.innerHTML = (blockers.length ? '<div class="alert error"><strong>需要处理</strong>　' +
      groupedReadinessHtml(blockers, readinessReasonText, "") + '</div>' : "") +
      (warnings.length ? '<div class="alert warn"><strong>请留意</strong>　' +
      groupedReadinessHtml(warnings, readinessWarningText, "") + '</div>' : "");
    return active;
  }

  function overviewRows(rows) {
    return '<div class="kv-list compact">' + rows.map(function (row) {
      return '<div class="k">' + row[0] + '</div><div class="v">' + escapeHtml(row[1]) + '</div>';
    }).join("") + '</div>';
  }
  function overviewAmount(value, unit) {
    const count = safeOptionalCount(value);
    return count == null ? "待确认" : count.toLocaleString("zh-CN") + " " + unit;
  }
  function renderNovelStatusDetails(data, greenfield) {
    function done(step) {
      if (!step || typeof step.done !== "boolean") return "待确认";
      return step.done ? "已保存" : "尚未保存";
    }
    const rows = [
      ["原文整理", done(data.normalize)],
      ["章节切分", done(data.split)],
      ["设定整理", done(data.compress)],
      ["故事大纲", done(data.debate)],
      ["稿件（含临时稿）", overviewAmount(data.write && data.write.drafts, "份")],
      ["评审记录", overviewAmount(data.review && data.review.review_reports, "份")],
    ];
    return overviewRows(greenfield ? rows.slice(2) : rows);
  }
  function renderNovelUsageDetails(data, greenfield) {
    const rows = [
      ["原文章节", overviewAmount(data.chapters, "章")],
      ["原文字数", overviewAmount(data.source_chars, "字")],
      ["已记录生成调用", overviewAmount(data.llm_logged_calls, "次")],
      ["设定抽取任务", overviewAmount(data.extract_calls, "次")],
    ];
    return overviewRows(greenfield ? rows.slice(2) : rows);
  }
