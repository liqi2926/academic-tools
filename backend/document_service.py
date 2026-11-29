"""Document parsing (.docx / .md), sentence splitting, interactive HTML rendering, and export."""

from __future__ import annotations

import html
import io
import re
from typing import Any

import bleach
import mammoth
import markdown as md_lib
from bs4 import BeautifulSoup, NavigableString, Tag
from docx import Document as DocxDocument
from docx.shared import Pt
from markdownify import markdownify

PARAGRAPH_TAGS = {"p", "li", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre"}

ALLOWED_TAGS = [
    "a", "abbr", "acronym", "b", "blockquote", "br", "code", "dd", "del", "div", "dl", "dt",
    "em", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img",
    "input", "ins", "li", "ol", "p", "pre", "span", "strong", "sub", "sup", "table",
    "tbody", "td", "tfoot", "th", "thead", "tr", "u", "ul",
]

ALLOWED_ATTRIBUTES: dict[str, list[str]] = {
    "a": ["href", "name", "target", "rel", "class", "title"],
    "img": ["src", "alt", "title", "width", "height"],
    "input": ["type", "checked", "disabled"],
    "p": ["data-doc-paragraph", "data-document-heading", "class"],
    "li": ["value", "class", "data-doc-paragraph"],
    "td": ["data-doc-paragraph", "colspan", "rowspan"],
    "th": ["data-doc-paragraph", "colspan", "rowspan"],
    "blockquote": ["data-doc-paragraph"],
    "pre": ["data-doc-paragraph"],
    "h1": ["data-doc-paragraph"],
    "h2": ["data-doc-paragraph"],
    "h3": ["data-doc-paragraph"],
    "h4": ["data-doc-paragraph"],
    "h5": ["data-doc-paragraph"],
    "h6": ["data-doc-paragraph"],
    "code": ["class"],
    "span": ["class", "title", "aria-label", "data-sentence-id", "tabindex", "role", "aria-pressed"],
    "sup": ["class", "title"],
    "ol": ["class"],
}

ALLOWED_PROTOCOLS = ["http", "https", "mailto", "data"]

# Sentence splitter strictly by Chinese period (。), semicolon (；), and colon (：)
SENTENCE_BOUNDARY_RE = re.compile(
    r".+?(?:[。；：]+(?:[”’\"'）)\]]+)?|$)",
    re.DOTALL,
)


def sanitize_html(raw_html: str) -> str:
    return bleach.clean(
        raw_html,
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRIBUTES,
        protocols=ALLOWED_PROTOCOLS,
        strip=True,
    )


def _paragraph_text_parts(element: Tag) -> list[NavigableString | str]:
    parts: list[NavigableString | str] = []

    def visit(parent: Tag) -> None:
        for child in list(parent.children):
            if isinstance(child, NavigableString):
                parts.append(child)
            elif isinstance(child, Tag):
                if child.name == "br":
                    parts.append("\n")
                elif child.name in PARAGRAPH_TAGS:
                    parts.append("\u2029")
                else:
                    visit(child)

    visit(element)
    return parts


def parse_document(doc_format: str, content_bytes: bytes) -> dict[str, Any]:
    warnings: list[str] = []
    if doc_format == "markdown":
        text = content_bytes.decode("utf-8", errors="replace")
        raw_html = md_lib.markdown(
            text,
            extensions=["extra", "tables", "fenced_code", "sane_lists"],
        )
    else:
        def _convert_image(image: Any) -> dict[str, str]:
            import base64
            with image.open() as img_stream:
                b64 = base64.b64encode(img_stream.read()).decode("ascii")
            return {"src": f"data:{image.content_type};base64,{b64}"}

        result = mammoth.convert_to_html(
            io.BytesIO(content_bytes),
            convert_image=mammoth.images.img_element(_convert_image),
        )
        raw_html = result.value
        warnings = [str(m.message) for m in result.messages][:12]

    cleaned = sanitize_html(raw_html)
    soup = BeautifulSoup(f"<body>{cleaned}</body>", "html.parser")
    body = soup.body

    for el in body.find_all(attrs={"data-doc-paragraph": True}):
        del el["data-doc-paragraph"]

    paragraphs: list[dict[str, str]] = []
    idx = 0
    for element in body.find_all(PARAGRAPH_TAGS):
        parts = _paragraph_text_parts(element)
        text = "".join(str(p) for p in parts)
        if not text.strip():
            continue
        idx += 1
        pid = f"P{idx}"
        element["data-doc-paragraph"] = pid
        if element.name in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            kind = "heading"
        elif element.name == "pre":
            kind = "code"
        else:
            kind = "body"
        paragraphs.append({"id": pid, "text": text, "kind": kind})

    inner_html = "".join(str(c) for c in body.contents)
    return {"html": inner_html, "warnings": warnings, "paragraphs": paragraphs}


def split_document_sentences(paragraph: dict[str, str]) -> list[dict[str, Any]]:
    if paragraph.get("kind") != "body":
        return []
    raw_text = paragraph.get("text", "")
    if not raw_text.strip():
        return []
    seg_text = re.sub(r"[\r\n\u2028]", " ", raw_text)
    tasks: list[dict[str, Any]] = []
    s_idx = 0
    for match in SENTENCE_BOUNDARY_RE.finditer(seg_text):
        seg = match.group(0)
        if not seg:
            continue
        seg_start = match.start()
        original_seg = raw_text[seg_start : seg_start + len(seg)]
        trimmed = original_seg.strip()
        if not trimmed:
            continue
        leading_ws = len(original_seg) - len(original_seg.lstrip())
        s_idx += 1
        tasks.append(
            {
                "id": f"{paragraph['id']}-S{s_idx}",
                "paragraphId": paragraph["id"],
                "text": trimmed,
                "startOffset": seg_start + leading_ws,
                "reason": "识别到可能需要学术文献支持的论据。",
            }
        )
    return tasks


def _citation_key(citation: dict[str, Any]) -> str:
    url = str(citation.get("url") or "").strip()
    if url:
        return url
    return f"{str(citation.get('title') or '').lower()}-{citation.get('year') or ''}"


def _append_reference_html(references: list[dict[str, Any]]) -> str:
    if not references:
        return ""
    items: list[str] = []
    for index, ref in enumerate(references):
        title = html.escape(str(ref.get("title") or ""))
        authors = html.escape(str(ref.get("authors") or "作者未提供"))
        year = html.escape(str(ref.get("year") or "年份未提供"))
        url = str(ref.get("url") or "").strip()
        link = f' <a href="{html.escape(url, quote=True)}" target="_blank" rel="noopener noreferrer">{html.escape(url)}</a>' if url else ""
        items.append(
            f'<p class="document-reference-entry"><span class="document-reference-number">[{index + 1}]</span> '
            f"{authors} ({year}). {title}.{link}</p>"
        )
    return "<h2>参考文献</h2>" + "".join(items)


def _mark_sentence_fragments(
    soup: BeautifulSoup,
    element: Tag,
    sentences: list[dict[str, Any]],
) -> dict[str, list[Tag]]:
    fragments: dict[str, list[Tag]] = {}
    offset = 0
    next_sentence = 0

    for part in _paragraph_text_parts(element):
        if not isinstance(part, NavigableString):
            offset += len(part)
            continue
        part_str = str(part)
        end = offset + len(part_str)
        cursor = 0
        nodes: list[Any] = []

        while next_sentence < len(sentences):
            sentence = sentences[next_sentence]
            s_start = sentence["startOffset"]
            if s_start >= end:
                break
            s_end = s_start + len(sentence["text"])
            if s_end > offset:
                start_in_part = max(0, s_start - offset)
                end_in_part = min(len(part_str), s_end - offset)
                if start_in_part > cursor:
                    nodes.append(NavigableString(part_str[cursor:start_in_part]))
                span = soup.new_tag("span")
                span.string = part_str[start_in_part:end_in_part]
                nodes.append(span)
                fragments.setdefault(sentence["id"], []).append(span)
                cursor = end_in_part
            if s_end > end:
                break
            next_sentence += 1

        if cursor > 0:
            if cursor < len(part_str):
                nodes.append(NavigableString(part_str[cursor:]))
            parent = part.parent
            if parent is not None:
                part.replace_with(*nodes)
        offset = end

    return fragments


def render_document(
    doc_html: str,
    tasks: list[dict[str, Any]],
    task_results: list[dict[str, Any]],
    interactive: bool = False,
) -> dict[str, Any]:
    cleaned = sanitize_html(doc_html)
    soup = BeautifulSoup(f"<body>{cleaned}</body>", "html.parser")
    body = soup.body

    result_by_task = {r["taskId"]: r for r in task_results}
    task_by_paragraph: dict[str, list[dict[str, Any]]] = {}
    for task in tasks:
        if interactive or (result_by_task.get(task["id"], {}).get("citations")):
            task_by_paragraph.setdefault(task["paragraphId"], []).append(task)

    references: list[dict[str, Any]] = []
    citation_numbers: dict[str, int] = {}
    annotated_tasks: list[str] = []

    for paragraph in body.find_all(attrs={"data-doc-paragraph": True}):
        pid = paragraph.get("data-doc-paragraph", "")
        sentences = task_by_paragraph.get(pid)
        if not sentences:
            continue
        fragments = _mark_sentence_fragments(soup, paragraph, sentences)
        for task in sentences:
            parts = fragments.get(task["id"])
            if not parts:
                continue
            citations = result_by_task.get(task["id"], {}).get("citations") or []
            if interactive:
                for part in parts:
                    part["data-sentence-id"] = task["id"]
                    cls = list(part.get("class") or [])
                    if "document-sentence-atom" not in cls:
                        cls.append("document-sentence-atom")
                    part["class"] = cls
                first = parts[0]
                first["tabindex"] = "0"
                first["role"] = "button"
                first["aria-label"] = task["text"]
                first["aria-pressed"] = "false"

            if not citations:
                continue

            nums: list[int] = []
            for citation in citations:
                key = _citation_key(citation)
                if key not in citation_numbers:
                    references.append(citation)
                    citation_numbers[key] = len(references)
                num = citation_numbers[key]
                if num not in nums:
                    nums.append(num)

            tooltip = "；".join(
                f"{c.get('title', '')} ({c.get('year', '')}) — {c.get('authors', '')}"
                for c in citations
            )
            for part in parts:
                cls = list(part.get("class") or [])
                if "evidence-highlight" not in cls:
                    cls.append("evidence-highlight")
                part["class"] = cls
                part["title"] = tooltip

            marker = soup.new_tag("sup")
            marker["class"] = ["citation-marker"]
            marker["title"] = tooltip
            marker.string = "".join(f"[{n}]" for n in nums)
            parts[-1].insert_after(marker)
            annotated_tasks.append(task["id"])

    if references:
        ref_soup = BeautifulSoup(_append_reference_html(references), "html.parser")
        for node in list(ref_soup.contents):
            body.append(node)

    inner_html = "".join(str(c) for c in body.contents)
    return {
        "html": inner_html,
        "references": references,
        "annotatedTasks": annotated_tasks,
    }


def _add_inline_runs(paragraph: Any, node: Tag) -> None:
    for child in node.children:
        if isinstance(child, NavigableString):
            text = str(child)
            if text:
                paragraph.add_run(text)
        elif isinstance(child, Tag):
            if child.name == "br":
                paragraph.add_run("\n")
            elif child.name == "sup":
                run = paragraph.add_run(child.get_text())
                run.font.superscript = True
            elif child.name == "sub":
                run = paragraph.add_run(child.get_text())
                run.font.subscript = True
            elif child.name in {"strong", "b"}:
                run = paragraph.add_run(child.get_text())
                run.bold = True
            elif child.name in {"em", "i"}:
                run = paragraph.add_run(child.get_text())
                run.italic = True
            else:
                _add_inline_runs(paragraph, child)


def _html_to_docx_bytes(sanitized_html: str) -> bytes:
    doc = DocxDocument()
    style = doc.styles["Normal"]
    style.font.name = "SimSun"
    style.font.size = Pt(11)

    soup = BeautifulSoup(f"<body>{sanitized_html}</body>", "html.parser")
    body = soup.body

    for child in body.children:
        if isinstance(child, NavigableString):
            text = str(child).strip()
            if text:
                doc.add_paragraph(text)
            continue
        if not isinstance(child, Tag):
            continue
        tag = child.name
        if tag in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            level = min(int(tag[1]), 4)
            p = doc.add_heading(level=level)
            _add_inline_runs(p, child)
        elif tag in {"p", "blockquote"}:
            p = doc.add_paragraph()
            _add_inline_runs(p, child)
        elif tag in {"ul", "ol"}:
            list_style = "List Bullet" if tag == "ul" else "List Number"
            for li in child.find_all("li", recursive=False):
                p = doc.add_paragraph(style=list_style)
                _add_inline_runs(p, li)
        elif tag == "pre":
            doc.add_paragraph(child.get_text())
        elif tag == "table":
            rows = child.find_all("tr")
            if rows:
                col_count = max(len(r.find_all(["td", "th"])) for r in rows)
                if col_count > 0:
                    table = doc.add_table(rows=len(rows), cols=col_count)
                    for r_idx, row in enumerate(rows):
                        cells = row.find_all(["td", "th"])
                        for c_idx, cell in enumerate(cells):
                            table.cell(r_idx, c_idx).text = cell.get_text(strip=True)
        else:
            text = child.get_text(strip=True)
            if text:
                p = doc.add_paragraph()
                _add_inline_runs(p, child)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def export_document(
    doc_format: str,
    doc_html: str,
    tasks: list[dict[str, Any]],
    results: list[dict[str, Any]],
) -> dict[str, Any]:
    annotated = render_document(doc_html, tasks, results, interactive=False)
    sanitized = sanitize_html(annotated["html"])

    md_text = markdownify(sanitized, heading_style="ATX")
    md_text = re.sub(r"\\\[(\d+)\\\]", r"[\1]", md_text)
    md_text = re.sub(r"([.!?。！？；：])\[(\d)", r"\1 [\2", md_text)
    md_text = re.sub(r"\n{3,}", "\n\n", md_text).strip() + "\n"

    docx_bytes = _html_to_docx_bytes(sanitized)
    return {"markdown": md_text, "docx": docx_bytes}
