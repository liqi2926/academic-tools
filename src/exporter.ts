import type { TimelineReport } from "./types.js";

function escapeHtml(input: string): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates a standalone single-file HTML timeline faithfully matching
 * the visual design and interactive filters of 国内外摘要研究时间轴.html.
 */
export function generateStandaloneTimelineHtml(report: TimelineReport): string {
  const safeDataJson = JSON.stringify(report).replace(/<\/script/gi, "<\\/script");
  const titleText = escapeHtml(report.title || `${report.topic}：国内外研究方法时间轴`);
  const kicker = escapeHtml(`国内外研究现状　/　${report.yearSpan || "近年"}　/　${report.papers.length} 篇`);
  const subtitle = escapeHtml(
    report.subtitle ||
      "每篇聚焦三件事：作者与领域、方法类型、研究方法（一句话直白说明用什么创新方法解决什么问题）。"
  );

  const guideSummary = escapeHtml(report.classificationGuide?.summaryTitle || "分类口径说明");
  const guideParagraphs = (report.classificationGuide?.paragraphs || [])
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join("");

  const categoryOptions = (report.methodTypes || [])
    .map((mt) => `<option value="${escapeHtml(mt.name)}">${escapeHtml(mt.name)}</option>`)
    .join("");

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titleText}</title>
<style>
:root {
  color-scheme: light dark;
  --background: light-dark(rgb(255 255 255), rgb(24 24 24));
  --foreground: light-dark(rgb(26 28 31), rgb(245 245 245));
  --muted-foreground: light-dark(rgb(26 28 31 / 56%), rgb(255 255 255 / 56%));
  --secondary: light-dark(rgb(255 255 255 / 96%), rgb(46 46 46 / 96%));
  --border: light-dark(rgb(26 28 31 / 11%), rgb(255 255 255 / 12%));
  --primary: light-dark(rgb(51 156 255), rgb(131 195 255));
  --viz-series-1: light-dark(rgb(51 156 255), rgb(131 195 255));
  --viz-series-2: light-dark(rgb(243 136 59), rgb(245 154 86));
  --viz-series-3: light-dark(rgb(93 201 119), rgb(116 213 139));
  --viz-series-4: light-dark(rgb(235 119 177), rgb(240 143 192));
  --viz-series-5: light-dark(rgb(155 121 236), rgb(170 145 239));
  --viz-series-6: light-dark(rgb(58 185 177), rgb(90 203 194));
  --radius-full: 9999px;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 1.5rem 1.25rem 3rem;
  background: var(--background);
  color: var(--foreground);
  font-family: system-ui, "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif;
  font-size: 16px;
  line-height: 1.625;
  -webkit-font-smoothing: antialiased;
}
a {
  color: color-mix(in srgb, var(--primary) 82%, var(--foreground) 18%);
  text-decoration: none;
}
a:hover { text-decoration: underline; text-decoration-style: dashed; }
.text-small { font-size: 14px; line-height: 1.45; }
#research-methods {
  --rail: var(--border);
  --mark: var(--viz-series-1, var(--primary));
  max-width: 62rem;
  margin: 0 auto;
  overflow-wrap: anywhere;
}
#research-methods header {
  padding-block: .7rem 1rem;
  border-bottom: 1px solid var(--rail);
}
#research-methods .kicker,
#research-methods .meta,
#research-methods .count { color: var(--muted-foreground); }
#research-methods h1 { margin: .25rem 0 .5rem; font-size: 1.5rem; line-height: 1.35; }
#research-methods p { margin: 0; }
#research-methods .tools {
  display: flex;
  gap: .8rem;
  align-items: center;
  flex-wrap: wrap;
  margin: 1rem 0;
}
#research-methods .tools label {
  display: flex;
  align-items: center;
  gap: .45rem;
  font-size: 14px;
}
#research-methods select {
  padding: .38rem .85rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  background: var(--secondary);
  color: var(--foreground);
  font: inherit;
  cursor: pointer;
}
#research-methods .guide { margin: .3rem 0 1.1rem; }
#research-methods .guide p { padding: .35rem 0; color: var(--muted-foreground); }
#research-methods .guide summary { cursor: pointer; font-weight: 500; }
#research-methods .axis { list-style: none; margin: 0; padding: 0; }
#research-methods .month { display: grid; grid-template-columns: 5.8rem minmax(0, 1fr); }
#research-methods time { font-variant-numeric: tabular-nums; font-weight: 600; padding-top: .15rem; }
#research-methods .entries {
  position: relative;
  border-inline-start: 1px solid var(--rail);
  padding: 0 0 1.5rem 1.25rem;
}
#research-methods .entries::before {
  position: absolute;
  content: "";
  inset-inline-start: -.31rem;
  top: .52rem;
  width: .56rem;
  height: .56rem;
  border-radius: 50%;
  background: var(--mark);
}
#research-methods article {
  background: color-mix(in srgb, var(--foreground) 5%, var(--background));
  border: 1px solid color-mix(in srgb, var(--foreground) 18%, var(--background));
  border-radius: .8rem;
  padding: .9rem 1.05rem;
}
#research-methods article + article { margin-top: .85rem; }
#research-methods .paper-head { display: flex; align-items: baseline; justify-content: space-between; gap: .5rem; flex-wrap: wrap; }
#research-methods .paper-badges { display: inline-flex; align-items: center; gap: .35rem; flex-wrap: wrap; }
#research-methods .mini-pill { font-size: 11.5px; font-weight: 600; padding: .08rem .5rem; border-radius: var(--radius-full); background: color-mix(in srgb, var(--foreground) 8%, var(--background)); color: var(--foreground); }
#research-methods .mini-pill.is-tier { background: color-mix(in srgb, var(--viz-series-5) 22%, var(--background)); }
#research-methods .paper-title { font-weight: 600; font-size: 1.06rem; margin: 0; }
#research-methods .meta { margin: .25rem 0 .4rem; }
#research-methods .tags,
#research-methods .legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: .35rem .45rem;
}
#research-methods .tags { margin: .45rem 0 .6rem; }
#research-methods .legend { margin: 0 0 .9rem; }
#research-methods .tag {
  display: inline-flex;
  gap: .35em;
  align-items: center;
  background: color-mix(in srgb, var(--type-color) 26%, var(--background));
  color: var(--foreground);
  border-radius: 1rem;
  padding: .14rem .6rem;
}
#research-methods .tag::before {
  content: "";
  width: .55em;
  height: .55em;
  flex: none;
  border-radius: 50%;
  background: var(--type-color);
}
#research-methods .structured-points {
  display: grid;
  gap: .35rem;
  margin-top: .35rem;
  font-size: 14.5px;
}
#research-methods .point-label {
  font-weight: 600;
  color: var(--foreground);
  margin-right: .3rem;
}
#research-methods .basis { margin-top: .55rem; }
#research-methods .basis summary { color: var(--muted-foreground); cursor: pointer; }
#research-methods .basis p { padding: .35rem 0; }
#research-methods footer {
  margin-top: 1rem;
  padding-block: .95rem;
  border-top: 1px solid var(--rail);
  display: grid;
  gap: .4rem;
}
#research-methods [hidden] { display: none !important; }
@media (max-width: 550px) {
  #research-methods .month { grid-template-columns: 4.6rem minmax(0, 1fr); }
  #research-methods .entries { padding-inline-start: .8rem; }
}
@media print {
  #research-methods .tools, #research-methods .guide, #research-methods .basis { display: none; }
  #research-methods article { break-inside: avoid; }
}
</style>
</head>
<body>
<section id="research-methods" lang="zh-CN">
  <header>
    <p class="kicker text-small">${kicker}</p>
    <h1>${titleText}</h1>
    <p>${subtitle}</p>
  </header>
  <div class="tools">
    <label>研究地区
      <select id="methods-region">
        <option value="">全部地区</option>
        <option value="国内">国内</option>
        <option value="国外">国外</option>
      </select>
    </label>
    <label>方法类型
      <select id="methods-category">
        <option value="">全部类型</option>
        ${categoryOptions}
      </select>
    </label>
    <span class="count text-small" id="methods-count" aria-live="polite"></span>
  </div>
  <details class="guide">
    <summary>${guideSummary}</summary>
    ${guideParagraphs}
  </details>
  <div class="legend" id="methods-legend">
    <span class="text-small" style="color:var(--muted-foreground)">方法类型图例</span>
  </div>
  <ol class="axis" id="methods-axis"></ol>
  <p id="methods-empty" hidden>没有符合当前条件的论文。可切换地区或方法类型。</p>
  <footer>
    <p><strong>研究趋势小结：</strong>${escapeHtml(report.footerSynthesis || "")}</p>
    <p class="meta text-small">${escapeHtml(report.footnote || "日期优先取正式发表月；预印本取首发月。国内外按署名机构所在地划分。")}</p>
  </footer>
</section>
<script>
(() => {
  const report = ${safeDataJson};
  const series = ["--viz-series-1","--viz-series-2","--viz-series-3","--viz-series-4","--viz-series-5","--viz-series-6"];
  const typeColors = new Map();
  (report.methodTypes || []).forEach((m, idx) => {
    typeColors.set(m.name, m.colorVar || series[idx % series.length]);
  });
  const root = document.getElementById("research-methods");
  const axis = root.querySelector("#methods-axis");
  const region = root.querySelector("#methods-region");
  const category = root.querySelector("#methods-category");
  const count = root.querySelector("#methods-count");
  const empty = root.querySelector("#methods-empty");
  const legend = root.querySelector("#methods-legend");

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function typeTag(type) {
    const colorVar = typeColors.get(type) || series[typeColors.size % series.length];
    if (!typeColors.has(type)) typeColors.set(type, colorVar);
    const tag = el("span", "tag text-small", type);
    tag.style.setProperty("--type-color", "var(" + colorVar + ")");
    return tag;
  }
  for (const type of typeColors.keys()) legend.append(typeTag(type));

  function render() {
    axis.replaceChildren();
    const papers = (report.papers || []).filter(p =>
      (!region.value || p.region === region.value) &&
      (!category.value || (p.methodTypes || []).includes(category.value))
    );
    let latest = "", entries;
    for (const p of papers) {
      if (p.date !== latest) {
        latest = p.date;
        const group = el("li", "month");
        const time = el("time", "", p.date);
        time.dateTime = p.date.replace(".", "-");
        entries = el("div", "entries");
        group.append(time, entries);
        axis.append(group);
      }
      const item = el("article");
      const head = el("div", "paper-head");
      head.append(el("h3", "paper-title", p.name));
      const badges = el("div", "paper-badges");
      if (p.venueTier) badges.append(el("span", "mini-pill is-tier", p.venueTier));
      if (typeof p.citedByCount === "number" && p.citedByCount > 0) badges.append(el("span", "mini-pill", "被引 " + p.citedByCount));
      head.append(badges);
      item.append(head);
      const bylineText = [p.authors, p.domain || p.task].filter(Boolean).join("　·　");
      item.append(el("p", "meta text-small", bylineText));
      const tags = el("div", "tags");
      (p.methodTypes || []).forEach(t => tags.append(typeTag(t)));
      item.append(tags);

      const methodText = p.method || p.description || "";
      if (methodText) {
        const pts = el("div", "structured-points");
        const pm = el("p");
        pm.append(el("span", "point-label", "研究方法："), document.createTextNode(methodText));
        pts.append(pm);
        item.append(pts);
      }

      const basis = el("details", "basis text-small");
      const summaryLabel = "分类依据与论文来源 · P" + p.id + (p.venue ? " · " + p.venue : "");
      basis.append(el("summary", "", summaryLabel));
      if (p.reason) basis.append(el("p", "", p.reason));
      if (p.url) {
        const link = el("a", "", "查看原文 ↗");
        link.href = p.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        basis.append(link);
      }
      item.append(basis);
      entries.append(item);
    }
    count.textContent = "显示 " + papers.length + " / " + (report.papers || []).length + " 篇";
    empty.hidden = papers.length !== 0;
  }
  region.addEventListener("change", render);
  category.addEventListener("change", render);
  render();
})();
</script>
</body>
</html>`;
}
