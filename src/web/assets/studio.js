  // Story ideas are authored locally. Only a fixed id travels in the URL.
  const IDEA_GROUPS = [
    [
      ["ferry", "奇幻", "每到月圆，渡口就多出一条通往昨日的船。"],
      ["post", "悬疑", "失踪十年的邮差，今天送来了明天的报纸。"],
      ["orbit", "科幻", "在一颗没有黑夜的星球上，有人开始贩卖星空。"],
    ],
    [
      ["mountain", "武侠", "天下第一剑客隐居山中，靠替人磨菜刀为生。"],
      ["address", "都市", "拆迁前的最后一天，老街坊凑钱买下了一封信。"],
      ["moon", "童话", "月亮搬家了，只有一个小孩知道它的新住址。"],
    ],
    [
      ["tide", "悬疑", "退潮后，海面上露出一座开着灯的图书馆。"],
      ["map", "历史", "舆图师奉命从地图上抹去自己的故乡。"],
      ["memory", "科幻", "返航的飞船空无一人，却载着全城人的童年。"],
    ],
  ];
  function applyStorySeed() {
    const query = new URLSearchParams(location.search);
    if (query.get("type") !== "premise") return;
    const idea = IDEA_GROUPS.flat().find(function (entry) { return entry[0] === query.get("idea"); });
    const field = document.getElementById("premise-text");
    if (!idea || !field || field.value) return;
    field.defaultValue = field.value = idea[2];
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function recentDate(value) {
    const fallback = publicDateLabel(value);
    if (fallback === "尚无更新记录") return fallback;
    const updated = new Date(value);
    const today = new Date();
    if (updated.toDateString() === today.toDateString()) return "今天";
    today.setDate(today.getDate() - 1);
    if (updated.toDateString() === today.toDateString()) return "昨天";
    return updated.toLocaleDateString("zh-CN", {
      year: updated.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
      month: "short", day: "numeric",
    });
  }

  function recentBook(book) {
    const info = shelfSummary(book);
    const path = "/w/" + encodeURIComponent(book.name) + "/";
    const href = path + (info.guided ? "continuation" : "");
    return '<a class="recent-book" href="' + href + '" title="' + escapeHtml(book.name) + '">' +
      '<span class="recent-jacket">' + renderBookCover(book.name) + '</span>' +
      '<strong>' + escapeHtml(book.name) + '</strong>' +
      '<span class="recent-mode">' + info.mode + '</span>' +
      '<span class="recent-count">' + info.chapters + '</span>' +
      '<span class="recent-stage">' + info.stage + '</span>' +
      '<span class="recent-date" title="' + escapeHtml(publicDateLabel(book.updated_at)) + '">' +
      escapeHtml(recentDate(book.updated_at)) + '</span></a>';
  }

  function addIdea(text) {
    const field = document.getElementById("premise-text");
    if (field.disabled || field.readOnly) return;
    const value = field.value.trim() ? field.value + "\n" + text : text;
    document.querySelector('#type-form [data-create="premise"]').click();
    if (value.length > field.maxLength) {
      document.getElementById("desk-error").textContent = "添加后会超过立意字数上限，请先精简内容。";
      return;
    }
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.focus();
    field.setSelectionRange(value.length, value.length);
    field.scrollTop = field.scrollHeight;
  }

  async function initWritingDesk() {
    const drawer = document.getElementById("idea-drawer");
    let group = 0;
    function showIdeas() {
      const list = drawer.querySelector(".idea-list");
      list.replaceChildren();
      IDEA_GROUPS[group].forEach(function ([, genre, text]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "idea-slip";
        button.innerHTML = '<span class="idea-type">' + escapeHtml(genre) + '</span>' +
          '<span class="idea-copy">' + escapeHtml(text) + '</span>';
        button.title = "将灵感添加到故事构想";
        button.addEventListener("click", () => addIdea(text));
        list.appendChild(button);
      });
    }
    showIdeas();
    drawer.hidden = false;
    document.getElementById("shuffle-ideas").addEventListener("click", function () {
      group = (group + 1) % IDEA_GROUPS.length;
      showIdeas();
    });

    const recent = document.getElementById("recent-works");
    const results = recent.querySelector(".recent-works-list");
    try {
      const data = await fetchJson("/api/workspaces/overview");
      if (!data || !Array.isArray(data.workspaces)) throw Error("unavailable");
      const books = data.workspaces.filter(function (w) {
        return w && w.type === "novel" && typeof w.name === "string" && w.name;
      });
      if (!books.length) return;
      books.sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
      results.innerHTML = books.slice(0, 3).map(recentBook).join("");
    } catch {
      results.textContent = "暂时无法读取最近作品，可以从书架重试。";
    }
    recent.hidden = false;
  }

  // This palette only navigates. Its destinations are known pages, existing
  // section links and supported novel names from the server. No user-provided
  // URL, search input or generated content is interpreted as HTML or a command.
  function jumpPages() {
    const items = [];
    function add(label, href, group) {
      const target = new URL(href, location.href);
      if (target.origin !== location.origin || target.pathname + target.search === location.pathname + location.search) return;
      if (pageKind === "wizard" && target.pathname === "/wizard" &&
          target.searchParams.get("type") === new URLSearchParams(location.search).get("type")) return;
      items.push({ label, href, group });
    }
    for (const a of document.querySelectorAll(".sidebar-section a.sidebar-item")) {
      add(a.textContent.trim(), a.getAttribute("href"), "当前作品");
    }
    add("书架", "/library", "常用");
    add("导入续写", "/wizard?type=novel", "新建作品");
    add("原创开书", "/wizard?type=premise", "新建作品");
    add("首页", "/", "常用");
    add("使用设置", "/settings", "常用");
    add("回收站", "/trash", "常用");
    return items;
  }

  function initQuickJump() {
    const trigger = document.querySelector("[data-jump-toggle]");
    if (!trigger) return;
    trigger.hidden = false;
    if (/Mac|iPad|iPhone/.test(navigator.platform)) trigger.querySelector("kbd").textContent = "⌘ K";
    trigger.addEventListener("click", showQuickJump);
    document.addEventListener("keydown", function (event) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || String(event.key).toLowerCase() !== "k" ||
          event.isComposing || event.keyCode === 229 || event.defaultPrevented || event.repeat || _activeModalTeardown ||
          document.querySelector(".sidebar.open, .topbar-actions.open")) return;
      event.preventDefault();
      showQuickJump();
    });
  }

  function showQuickJump() {
    if (_activeModalTeardown || leaveGuardModalOpen) return;
    const pages = jumpPages();
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop jump-backdrop";
    backdrop.innerHTML =
      '<div class="modal jump-dialog" role="dialog" aria-modal="true" aria-label="快速跳转">' +
      '<div class="jump-query"><input type="text" role="combobox" aria-label="查找页面或作品" autocomplete="off" ' +
      'aria-expanded="true" aria-autocomplete="list" aria-controls="jump-results" placeholder="输入页面或作品名…">' +
      '<button type="button" class="btn btn-ghost" data-jump-close>关闭</button></div>' +
      '<div id="jump-results" role="listbox" aria-label="跳转目标"></div>' +
      '<div class="jump-hints"><span role="status"></span><span>↑ ↓ 选择　回车打开</span></div></div>';
    const field = backdrop.querySelector("input");
    const list = backdrop.querySelector("#jump-results");
    const hint = backdrop.querySelector("[role=status]");
    let shown = [], current = 0, loading = true, failed = false;
    const close = mountModal(backdrop, { initialFocus: field });

    function highlight(index) {
      if (!shown.length) return;
      list.children[current].setAttribute("aria-selected", "false");
      current = (index + shown.length) % shown.length;
      const row = list.children[current];
      row.setAttribute("aria-selected", "true");
      field.setAttribute("aria-activedescendant", row.id);
      row.scrollIntoView({ block: "nearest" });
    }
    function search() {
      const term = field.value.trim().toLocaleLowerCase("zh-CN");
      shown = pages.filter(function (item) {
        return (item.label + " " + item.group).toLocaleLowerCase("zh-CN").includes(term);
      });
      list.replaceChildren();
      current = 0;
      field.removeAttribute("aria-activedescendant");
      shown.forEach(function (item, index) {
        const row = document.createElement("div");
        row.id = "jump-" + index;
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", "false");
        row.textContent = item.label;
        const group = document.createElement("small");
        group.textContent = item.group;
        row.appendChild(group);
        row.addEventListener("click", function () { choose(item); });
        list.appendChild(row);
      });
      hint.textContent = failed ? "作品列表暂不可用" : loading ? "正在读取书架…" :
        shown.length ? shown.length + " 个结果" : "没有找到匹配项";
      highlight(0);
    }
    function choose(item) {
      if (!item) return;
      close();
      if ((pageKind === "wizard" || pageKind === "landing") && document.getElementById("panel-progress").hidden) {
        const choice = Array.from(document.querySelectorAll("#type-form a[data-create]"))
          .find(link => link.getAttribute("href") === item.href);
        if (choice) { choice.click(); return; }
      }
      if (ws) requestNavigation(item.href);
      else navigateNow(item.href);
    }
    field.addEventListener("input", search);
    field.addEventListener("keydown", function (event) {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        highlight(current + (event.key === "ArrowDown" ? 1 : -1));
      } else if (event.key === "Enter") {
        event.preventDefault();
        choose(shown[current]);
      }
    });
    backdrop.querySelector("[data-jump-close]").addEventListener("click", close);
    backdrop.addEventListener("click", function (event) { if (event.target === backdrop) close(); });
    search();
    fetchJson("/api/workspaces").then(function (data) {
      if (!Array.isArray(data.workspaces)) throw Error("unavailable");
      for (const name of data.workspaces) {
        if (typeof name !== "string" || !name || name === ws) continue;
        pages.push({ label: name, href: "/w/" + encodeURIComponent(name) + "/", group: "书架" });
      }
    }).catch(function () { failed = true; }).finally(function () {
      if (!backdrop.isConnected) return;
      loading = false;
      const selected = current;
      search();
      if (selected) highlight(selected);
    });
  }
