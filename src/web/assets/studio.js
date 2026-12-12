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
  // Three small, reusable printer's vignettes for the story slips.
  const IDEA_PRINTS = [
    '<circle cx="51" cy="18" r="13" fill="#c95638"/>' +
    '<path d="M0 48 19 22l7 7 9-16 23 34 14-14 16 19H0Z" fill="#8ba49d"/>' +
    '<path d="M0 44 14 31l16 13 14-13 7 7 5-6 19 14 13-5v15H0z" fill="#40605e"/>' +
    '<path d="M0 44q14-2 33 6l19-1-12 4 33 1-18 5H0m54-5l26-17 8-1v23H65Z" fill="#20373a"/>' +
    '<path stroke="#f5ecd4" fill="none" d="M1 59h86M27 47h29m-26 5 12-2m-26 5h28M11 22l10-9 6 1m-16-3 4 2 5-5"/>',
    '<g transform="rotate(-12 42 32)"><path d="M7 14h65v40H7z" fill="#e6c598" stroke="#724530"/>' +
    '<path d="M7 14 39 43 72 14M7 54l26-18m39 18L47 36" fill="#f8e4bf" stroke="#724530" stroke-width="1.4"/>' +
    '<circle cx="40" cy="39" r="7" fill="#b43928"/><circle cx="40" cy="39" r="5" stroke="#e6a373" fill="none"/></g>' +
    '<g transform="rotate(12 65 17)" stroke="#35404b" fill="none"><circle cx="65" cy="17" r="13.5"/><circle cx="65" cy="17" r="10" stroke-dasharray="1 2"/>' +
    '<path d="M38 11q9-3 19 0m-22 4q9-3 22 0m-25 5q9-3 25 0m3-3h10m-8 3h6"/></g>',
    '<circle cx="39" cy="30" r="22" fill="#37546b"/><path fill="#728997" d="M19 23q7-15 23-14L20 32zm2 15 39-17 1 6-36 17zm8 9 30-13q-2 9-11 15Z"/>' +
    '<g fill="none" stroke="#bc5431" stroke-width="2"><path d="M17 35Q-4 52 17 47Q57 37 77 16Q82 8 56 14"/>' +
    '<path d="M25 50Q69 35 80 17" stroke-width="1"/></g><g fill="#254153"><path d="m11 7 2 5 5 2-5 2-2 5-2-5-5-2 5-2Zm59 29 1.5 4 5 2-5 2-1.5 5-2-5-5-2 5-2Z"/><circle cx="78" cy="29" r="2"/><circle cx="16" cy="54" r="2"/></g>',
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

  function recentBook(book) {
    const info = shelfSummary(book);
    const path = "/w/" + encodeURIComponent(book.name) + "/";
    const href = path + (info.guided ? "continuation" : "");
    return '<a class="recent-book" href="' + href + '">' +
      '<span class="recent-jacket">' + renderBookCover(book.name) + '</span>' +
      '<span class="recent-copy"><strong>' + escapeHtml(book.name) + '</strong>' +
      '<small>' + info.mode + ' · ' + info.chapters + '</small>' +
      '<span>' + info.stage + ' <span aria-hidden="true">→</span></span></span></a>';
  }

  async function initWritingDesk() {
    const date = document.getElementById("desk-date");
    const today = new Date();
    date.textContent = today.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" }) +
      "　" + today.toLocaleDateString("zh-CN", { weekday: "long" });
    date.hidden = false;

    const drawer = document.getElementById("idea-drawer");
    let group = 0;
    function showIdeas() {
      drawer.querySelector(".idea-list").innerHTML = IDEA_GROUPS[group].map(function (entry, index) {
        return '<a class="idea-slip" href="/wizard?type=premise&amp;idea=' + entry[0] + '">' +
          '<svg viewBox="0 0 88 60" aria-hidden="true">' + IDEA_PRINTS[index] + '</svg>' +
          '<span class="idea-type">' + entry[1] + '</span><span class="idea-copy">' + entry[2] + '</span>' +
          '<span class="idea-use">用作立意 <span aria-hidden="true">↗</span></span></a>';
      }).join("");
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
      if (pageKind === "wizard" && document.getElementById("panel-progress").hidden) {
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
