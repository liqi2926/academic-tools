"""Standalone single-file HTML timeline exporter (faithful to reference design)."""

from __future__ import annotations

import html
import json
from typing import Any


def _esc(value: Any) -> str:
    return html.escape("" if value is None else str(value), quote=True)


def generate_standalone_timeline_html(report: dict[str, Any]) -> str:
    safe_data_json = json.dumps(report, ensure_ascii=False).replace("</script", "<\\/script")
    papers = report.get("papers") or []
    title_text = _esc(report.get("title") or f"{report.get('topic', '')}：国内外研究方法时间轴")
    kicker = _esc(f"国内外研究现状　/　{report.get('yearSpan') or '近年'}　/　{len(papers)} 篇")
    subtitle = _esc(
        report.get("subtitle")
        or "每篇聚焦三件事：作者与领域、方法类型、研究方法（一句话直白说明用什么创新方法解决什么问题）。"
    )

    guide = report.get("classificationGuide") or {}
    guide_summary = _esc(guide.get("summaryTitle") or "分类口径说明")
    guide_paragraphs = "".join(f"<p>{_esc(p)}</p>" for p in (guide.get("paragraphs") or []))

    category_options = "".join(
        f'<option value="{_esc(mt.get("name") if isinstance(mt, dict) else mt)}">'
        f'{_esc(mt.get("name") if isinstance(mt, dict) else mt)}</option>'
        for mt in (report.get("methodTypes") or [])
    )

    footer_synthesis = _esc(report.get("footerSynthesis") or "")
    footnote = _esc(
        report.get("footnote") or "日期优先取正式发表月；预印本取首发月。国内外按署名机构所在地划分。"
    )

    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title_text}</title>
<style>
:root {{
  color-scheme: light;
  --background: #f5f7f2;
  --surface: #ffffff;
  --foreground: #1c2e29;
  --muted-foreground: #6e8176;
  --secondary: #f4f8f2;
  --border: #dfe9df;
  --primary: #285d43;
  --viz-series-1: #3b82a6;
  --viz-series-2: #d97a43;
  --viz-series-3: #4c8763;
  --viz-series-4: #c45c85;
  --viz-series-5: #7d62c8;
  --viz-series-6: #2f988f;
  --radius-full: 9999px;
}}
* {{ box-sizing: border-box; }}
body {{
  margin: 0;
  padding: 2rem 1.25rem 3.5rem;
  background: var(--background);
  color: var(--foreground);
  font-family: 'DM Sans', 'Noto Sans SC', 'Microsoft YaHei', system-ui, sans-serif;
  font-size: 15px;
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}}
a {{ color: var(--primary); text-decoration: none; }}
a:hover {{ text-decoration: underline; text-decoration-style: dashed; }}
.text-small {{ font-size: 13.5px; line-height: 1.5; }}
#research-methods {{
  --rail: var(--border);
  --mark: var(--primary);
  max-width: 64rem;
  margin: 0 auto;
  background: var(--surface);
  border: 1px solid #e0e8df;
  border-radius: 14px;
  padding: 2rem 2.2rem;
  box-shadow: 0 5px 22px #26453108;
  overflow-wrap: anywhere;
}}
#research-methods header {{
  padding-block: .3rem 1.1rem;
  border-bottom: 1px solid var(--rail);
}}
#research-methods .kicker,
#research-methods .meta,
#research-methods .count {{ color: var(--muted-foreground); }}
#research-methods .kicker {{ font-size: 11px; font-weight: 700; letter-spacing: .12em; color: #6f8f7b; }}
#research-methods h1 {{ margin: .35rem 0 .5rem; font-size: 1.55rem; line-height: 1.35; letter-spacing: -.02em; }}
#research-methods p {{ margin: 0; }}
#research-methods .tools {{
  display: flex; gap: .8rem; align-items: center; flex-wrap: wrap; margin: 1.1rem 0;
}}
#research-methods .tools label {{ display: flex; align-items: center; gap: .45rem; font-size: 13.5px; color: #4d6256; }}
#research-methods select {{
  padding: .38rem .85rem; border: 1px solid var(--border); border-radius: 8px;
  background: #fbfcfa; color: var(--foreground); font: inherit; cursor: pointer;
}}
#research-methods .guide {{ margin: .3rem 0 1.1rem; }}
#research-methods .guide p {{ padding: .35rem 0; color: var(--muted-foreground); }}
#research-methods .guide summary {{ cursor: pointer; font-weight: 600; color: #4d6256; }}
#research-methods .axis {{ list-style: none; margin: 0; padding: 0; }}
#research-methods .month {{ display: grid; grid-template-columns: 5.8rem minmax(0, 1fr); }}
#research-methods time {{ font-variant-numeric: tabular-nums; font-weight: 700; padding-top: .2rem; color: #315d47; }}
#research-methods .entries {{
  position: relative; border-inline-start: 1px solid var(--rail); padding: 0 0 1.5rem 1.25rem;
}}
#research-methods .entries::before {{
  position: absolute; content: ""; inset-inline-start: -.35rem; top: .52rem;
  width: .65rem; height: .65rem; border-radius: 50%; background: #76ab7e; border: 2px solid #dceede;
}}
#research-methods article {{
  background: #fafcf9; border: 1px solid #e6eee4; border-radius: 10px; padding: .95rem 1.1rem;
}}
#research-methods article + article {{ margin-top: .85rem; }}
#research-methods .paper-head {{ display: flex; align-items: baseline; justify-content: space-between; gap: .5rem; flex-wrap: wrap; }}
#research-methods .paper-badges {{ display: inline-flex; align-items: center; gap: .35rem; flex-wrap: wrap; }}
#research-methods .mini-pill {{ font-size: 11.5px; font-weight: 600; padding: .1rem .55rem; border-radius: var(--radius-full); background: #edf4ec; color: #375344; }}
#research-methods .mini-pill.is-tier {{ background: #e8f5e7; color: #285d43; }}
#research-methods .paper-title {{ font-weight: 700; font-size: 1.04rem; margin: 0; }}
#research-methods .meta {{ margin: .25rem 0 .4rem; }}
#research-methods .tags, #research-methods .legend {{ display: flex; align-items: center; flex-wrap: wrap; gap: .35rem .45rem; }}
#research-methods .tags {{ margin: .45rem 0 .6rem; }}
#research-methods .legend {{ margin: 0 0 .95rem; }}
#research-methods .tag {{
  display: inline-flex; gap: .35em; align-items: center;
  background: color-mix(in srgb, var(--type-color) 16%, #ffffff);
  color: var(--foreground); border-radius: 1rem; padding: .15rem .62rem; font-size: 12.5px;
}}
#research-methods .tag::before {{
  content: ""; width: .5em; height: .5em; flex: none; border-radius: 50%; background: var(--type-color);
}}
#research-methods .structured-points {{ display: grid; gap: .35rem; margin-top: .35rem; font-size: 14px; }}
#research-methods .point-label {{ font-weight: 600; color: #285d43; margin-right: .3rem; }}
#research-methods .basis {{ margin-top: .55rem; }}
#research-methods .basis summary {{ color: var(--muted-foreground); cursor: pointer; }}
#research-methods .basis p {{ padding: .35rem 0; }}
#research-methods footer {{
  margin-top: 1.1rem; padding-top: 1rem; border-top: 1px solid var(--rail); display: grid; gap: .4rem;
}}
#research-methods [hidden] {{ display: none !important; }}
@media (max-width: 550px) {{
  #research-methods {{ padding: 1.25rem; }}
  #research-methods .month {{ grid-template-columns: 4.6rem minmax(0, 1fr); }}
  #research-methods .entries {{ padding-inline-start: .8rem; }}
}}
</style>
</head>
<body>
<section id="research-methods" lang="zh-CN">
  <header>
    <p class="kicker text-small">{kicker}</p>
    <h1>{title_text}</h1>
    <p>{subtitle}</p>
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
        {category_options}
      </select>
    </label>
    <span class="count text-small" id="methods-count" aria-live="polite"></span>
  </div>
  <details class="guide">
    <summary>{guide_summary}</summary>
    {guide_paragraphs}
  </details>
  <div class="legend" id="methods-legend">
    <span class="text-small" style="color:var(--muted-foreground)">方法类型图例</span>
  </div>
  <ol class="axis" id="methods-axis"></ol>
  <p id="methods-empty" hidden>没有符合当前条件的论文。可切换地区或方法类型。</p>
  <footer>
    <p><strong>研究趋势小结：</strong>{footer_synthesis}</p>
    <p class="meta text-small">{footnote}</p>
  </footer>
</section>
<script>
(() => {{
  const report = {safe_data_json};
  const series = ["--viz-series-1","--viz-series-2","--viz-series-3","--viz-series-4","--viz-series-5","--viz-series-6"];
  const typeColors = new Map();
  (report.methodTypes || []).forEach((m, idx) => {{
    const name = typeof m === "string" ? m : m.name;
    const colorVar = (typeof m === "object" && m.colorVar) || series[idx % series.length];
    if (name) typeColors.set(name, colorVar);
  }});
  const root = document.getElementById("research-methods");
  const axis = root.querySelector("#methods-axis");
  const region = root.querySelector("#methods-region");
  const category = root.querySelector("#methods-category");
  const count = root.querySelector("#methods-count");
  const empty = root.querySelector("#methods-empty");
  const legend = root.querySelector("#methods-legend");

  function el(tag, cls, text) {{
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }}
  function typeTag(type) {{
    const colorVar = typeColors.get(type) || series[typeColors.size % series.length];
    if (!typeColors.has(type)) typeColors.set(type, colorVar);
    const tag = el("span", "tag text-small", type);
    tag.style.setProperty("--type-color", "var(" + colorVar + ")");
    return tag;
  }}
  for (const type of typeColors.keys()) legend.append(typeTag(type));

  function render() {{
    axis.replaceChildren();
    const papers = (report.papers || []).filter(p =>
      (!region.value || p.region === region.value) &&
      (!category.value || (p.methodTypes || []).includes(category.value))
    );
    let latest = "", entries;
    for (const p of papers) {{
      if (p.date !== latest) {{
        latest = p.date;
        const group = el("li", "month");
        const time = el("time", "", p.date);
        time.dateTime = String(p.date || "").replace(".", "-");
        entries = el("div", "entries");
        group.append(time, entries);
        axis.append(group);
      }}
      const item = el("article");
      const head = el("div", "paper-head");
      head.append(el("h3", "paper-title", p.name));
      const badges = el("div", "paper-badges");
      if (p.venueTier) badges.append(el("span", "mini-pill is-tier", p.venueTier));
      if (typeof p.citedByCount === "number" && p.citedByCount > 0) badges.append(el("span", "mini-pill", "被引 " + p.citedByCount));
      badges.append(el("span", "mini-pill", p.region || ""));
      head.append(badges);
      item.append(head);
      const bylineText = [p.authors, p.domain || p.task].filter(Boolean).join("　·　");
      item.append(el("p", "meta text-small", bylineText));
      const tags = el("div", "tags");
      (p.methodTypes || []).forEach(t => tags.append(typeTag(t)));
      item.append(tags);

      const methodText = p.method || p.description || "";
      if (methodText) {{
        const pts = el("div", "structured-points");
        const pm = el("p");
        pm.append(el("span", "point-label", "研究方法："), document.createTextNode(methodText));
        pts.append(pm);
        item.append(pts);
      }}

      const basis = el("details", "basis text-small");
      const summaryLabel = "分类依据与论文来源 · P" + p.id + (p.venue ? " · " + p.venue : "");
      basis.append(el("summary", "", summaryLabel));
      if (p.reason) basis.append(el("p", "", p.reason));
      if (p.url) {{
        const link = el("a", "", "查看原文 ↗");
        link.href = p.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        basis.append(link);
      }}
      item.append(basis);
      entries.append(item);
    }}
    count.textContent = "显示 " + papers.length + " / " + (report.papers || []).length + " 篇";
    empty.hidden = papers.length !== 0;
  }}
  region.addEventListener("change", render);
  category.addEventListener("change", render);
  render();
}})();
</script>
</body>
</html>"""
