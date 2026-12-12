"use strict";

// Fictional planning metadata. Manuscript text comes exclusively from the editor.
const chapters = [
  {
    title: "退潮之后",
    goal: "让林泊发现潮汐表和港口日志之间的第一处矛盾。",
    beats: [
      ["接过夜班", "林泊在交班前校准电台时钟，记下第一次退潮的时间。"],
      ["对照两份记录", "潮汐表连续完整，值班日志却跳过了七分钟。"],
      ["留下副本", "林泊抄下缺页前后的呼号，把副本夹进自己的笔记本。"]
    ],
    thread: "记住缺失的时段。下一章的来信将再次提到这七分钟。"
  },
  {
    title: "无人认领的信",
    goal: "让一封无法投递的来信，把缺失的七分钟引向北堤。",
    beats: [
      ["收下退件", "收件人一栏只填了电台呼号，投递员请林泊帮忙辨认。"],
      ["核对邮戳", "邮戳日期与缺页同日，信封背面写着北堤的旧坐标。"],
      ["找到旧名单", "林泊从退役名册上查到，呼号曾分配给北堤灯塔。"]
    ],
    thread: "信封仍未拆开。林泊目前只知道呼号、旧坐标和邮戳日期。"
  },
  {
    title: "消失的呼号",
    goal: "查清一个已经注销的呼号，为什么会在昨夜重新响起。",
    beats: [
      ["重听夜班录音", "从退潮前一分钟听起，让林泊在杂音里辨出北堤灯塔的呼号。"],
      ["核对灯塔名册", "把录音时间与注销日期放在一起。旧灯塔停用已有十年。"],
      ["留下一次应答", "回放将尽时出现第二个声音。让林泊决定次日去北堤找人。"]
    ],
    thread: "上一章的退信还在林泊手里。让信封上的旧坐标成为他辨认呼号的依据。"
  }
];

const byId = id => document.getElementById(id);
const keyFor = index => "yejian.harbor-demo.v1.chapter." + (index + 1);
const drafts = chapters.map((_, index) => {
  try {
    const saved = localStorage.getItem(keyFor(index)) || "";
    return { saved, text: saved, available: true };
  } catch {
    return { saved: "", text: "", available: false };
  }
});
let current = 2;
let editing = false;

function updateDraftState() {
  const item = drafts[current];
  const dirty = item.text !== item.saved;
  byId("wordCount").textContent = Array.from(item.text.replace(/\s/g, "")).length + " 字符";
  byId("save").disabled = !dirty;
  byId("saveStatus").textContent = !item.available ? "浏览器存储不可用，请复制留存。" :
    dirty ? "有未保存的修改" : item.saved ? "已保存到此浏览器 · 待检查" : "草稿仅保存在此浏览器";
}

function showPane(write) {
  editing = write;
  byId("draftPane").hidden = !write;
  byId("outlinePane").hidden = write;
  byId("draftTab").setAttribute("aria-pressed", String(write));
  byId("outlineTab").setAttribute("aria-pressed", String(!write));
  byId("draft").value = drafts[current].text;
  updateDraftState();
}

function showChapter(index) {
  current = index;
  const chapter = chapters[index];
  const number = String(index + 1).padStart(2, "0");
  byId("folio").textContent = number;
  byId("chapterTitle").textContent = chapter.title;
  byId("chapterTitle").setAttribute("aria-label", "第" + (index + 1) + "章 " + chapter.title);
  byId("chapterGoal").textContent = chapter.goal;
  byId("sceneCount").textContent = chapter.beats.length + " 个场景";
  byId("beats").replaceChildren();
  byId("referenceList").replaceChildren();
  for (const [title, note] of chapter.beats) {
    const row = document.createElement("li");
    const body = document.createElement("div");
    const heading = document.createElement("strong");
    const detail = document.createElement("p");
    heading.textContent = title;
    detail.textContent = note;
    body.append(heading, detail);
    row.append(body);
    byId("beats").append(row);
    const reference = document.createElement("li");
    reference.textContent = title + "。" + note;
    byId("referenceList").append(reference);
  }
  byId("thread").textContent = chapter.thread;
  byId("mobileChapter").value = String(index);
  Array.from(byId("chapterList").children).forEach((button, position) => {
    if (position === current) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  });
  showPane(editing);
}

chapters.forEach((chapter, index) => {
  const button = document.createElement("button");
  const numeral = document.createElement("span");
  numeral.className = "num";
  numeral.textContent = String(index + 1).padStart(2, "0");
  button.className = "chapter-link";
  button.append(numeral, chapter.title);
  button.onclick = () => showChapter(index);
  byId("chapterList").append(button);
  byId("mobileChapter").add(new Option(numeral.textContent + "　" + chapter.title, String(index)));
});
byId("mobileChapter").onchange = event => showChapter(Number(event.target.value));
byId("outlineTab").onclick = () => showPane(false);
byId("draftTab").onclick = () => showPane(true);
byId("startWriting").onclick = () => {
  showPane(true);
  byId("draft").focus();
};
byId("draft").oninput = event => {
  drafts[current].text = event.target.value;
  updateDraftState();
};
byId("save").onclick = () => {
  const item = drafts[current];
  try {
    localStorage.setItem(keyFor(current), item.text);
    item.saved = item.text;
    item.available = true;
    updateDraftState();
    byId("saveStatus").textContent = item.saved ? "已保存到此浏览器 · 待检查" : "已保存空白草稿";
  } catch {
    item.available = false;
    updateDraftState();
  }
};
window.addEventListener("beforeunload", event => {
  if (drafts.some(item => item.text !== item.saved)) {
    event.preventDefault();
    event.returnValue = "";
  }
});
byId("deskNav").onclick = () => {
  byId("chapter").focus();
};
byId("archiveNav").onclick = () => byId("archive").showModal();
byId("closeArchive").onclick = () => byId("archive").close();
showChapter(current);
