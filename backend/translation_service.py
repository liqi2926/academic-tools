"""Document parsing, side-by-side HTML alignment, and export for Academic Translation (ZH -> EN)."""

from __future__ import annotations

import html
import io
import re
from typing import Any

from bs4 import BeautifulSoup, NavigableString, Tag
from docx import Document as DocxDocument
from docx.shared import Pt, RGBColor
from markdownify import markdownify

from .document_service import (
    _html_to_docx_bytes,
    _mark_sentence_fragments,
    _paragraph_text_parts,
    parse_document,
    sanitize_html,
    split_document_sentences,
)


_MD_TABLE_SEP_RE = re.compile(r"^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$")
_MD_PIPE_LINE_RE = re.compile(r"^\s*\|.*\|\s*$")


def _normalize_markdown_tables(text: str) -> str:
    """Ensure blank lines around Markdown pipe tables so python-markdown always parses them into <table>."""
    lines = text.replace("\r\n", "\n").split("\n")
    out: list[str] = []
    i = 0
    n = len(lines)
    while i < n:
        if i + 1 < n and "|" in lines[i] and _MD_TABLE_SEP_RE.match(lines[i + 1]):
            if out and out[-1].strip() != "":
                out.append("")
            out.append(lines[i])
            out.append(lines[i + 1])
            i += 2
            while i < n and lines[i].strip() != "" and "|" in lines[i]:
                out.append(lines[i])
                i += 1
            if i < n and lines[i].strip() != "":
                out.append("")
            continue
        out.append(lines[i])
        i += 1
    return "\n".join(out)


def _is_markdown_table_text(text: str) -> bool:
    """Detect raw Markdown pipe-table lines (e.g. in .txt or malformed tables) to skip translation."""
    lines = [ln.strip() for ln in str(text or "").splitlines() if ln.strip()]
    if not lines:
        return False
    if any(_MD_TABLE_SEP_RE.match(ln) for ln in lines):
        return True
    if all(_MD_PIPE_LINE_RE.match(ln) for ln in lines):
        return True
    return False


def _collect_table_paragraph_ids(doc_html: str) -> set[str]:
    """Return all data-doc-paragraph IDs located inside any HTML <table> (covers .md tables & .docx tables)."""
    soup = BeautifulSoup(f"<body>{doc_html}</body>", "html.parser")
    table_ids: set[str] = set()
    for table in soup.find_all("table"):
        for el in table.find_all(attrs={"data-doc-paragraph": True}):
            pid = el.get("data-doc-paragraph")
            if pid:
                table_ids.add(pid)
    return table_ids


def parse_translation_document(doc_format: str, content_bytes: bytes) -> dict[str, Any]:
    """Parse .docx, .md, or .txt into paragraphs and ordered translatable units (headings + Chinese sentences).

    Tables (both HTML <table> from .docx/.md and raw Markdown pipe-table blocks) are preserved
    verbatim in the preview and exported document, and skipped from translation units.
    """
    if doc_format == "txt":
        text = content_bytes.decode("utf-8", errors="replace").replace("\r\n", "\n")
        blocks = [b.strip() for b in re.split(r"\n{2,}", text) if b.strip()]
        raw_html = "".join(f"<p>{html.escape(b).replace(chr(10), '<br/>')}</p>" for b in blocks)
        cleaned = sanitize_html(raw_html)
        soup = BeautifulSoup(f"<body>{cleaned}</body>", "html.parser")
        body = soup.body
        paragraphs: list[dict[str, str]] = []
        for idx, el in enumerate(body.find_all("p"), start=1):
            pid = f"P{idx}"
            el["data-doc-paragraph"] = pid
            txt = "".join(str(p) for p in _paragraph_text_parts(el))
            if txt.strip():
                paragraphs.append({"id": pid, "text": txt, "kind": "body"})
        parsed = {"html": "".join(str(c) for c in body.contents), "warnings": [], "paragraphs": paragraphs}
    elif doc_format == "markdown":
        raw_md = content_bytes.decode("utf-8", errors="replace")
        normalized_md = _normalize_markdown_tables(raw_md)
        parsed = parse_document("markdown", normalized_md.encode("utf-8"))
    else:
        parsed = parse_document(doc_format, content_bytes)

    table_para_ids = _collect_table_paragraph_ids(parsed["html"])

    units: list[dict[str, Any]] = []
    for para in parsed["paragraphs"]:
        if para["id"] in table_para_ids:
            continue
        kind = para.get("kind")
        raw_text = para.get("text", "")
        if _is_markdown_table_text(raw_text):
            continue
        if kind == "heading":
            trimmed = raw_text.strip()
            if not trimmed:
                continue
            leading_ws = len(raw_text) - len(raw_text.lstrip())
            units.append(
                {
                    "id": f"{para['id']}-H1",
                    "paragraphId": para["id"],
                    "kind": "heading",
                    "text": trimmed,
                    "startOffset": leading_ws,
                }
            )
        elif kind == "body":
            for sent in split_document_sentences(para):
                if _is_markdown_table_text(sent["text"]):
                    continue
                units.append(
                    {
                        "id": sent["id"],
                        "paragraphId": sent["paragraphId"],
                        "kind": "sentence",
                        "text": sent["text"],
                        "startOffset": sent["startOffset"],
                    }
                )

    return {
        "html": parsed["html"],
        "warnings": parsed["warnings"],
        "paragraphs": parsed["paragraphs"],
        "units": units,
    }


def render_translation_pair(
    doc_html: str,
    units: list[dict[str, Any]],
    translations: dict[str, dict[str, Any]],
) -> dict[str, str]:
    """Render synchronized Left (Chinese source) and Right (English translation) interactive HTML documents."""
    cleaned = sanitize_html(doc_html)
    units_by_para: dict[str, list[dict[str, Any]]] = {}
    unit_index_map: dict[str, int] = {}
    for idx, u in enumerate(units, start=1):
        units_by_para.setdefault(u["paragraphId"], []).append(u)
        unit_index_map[u["id"]] = idx

    # 1) Build Left Source HTML (preserves exact original formatting with clickable sentence spans)
    src_soup = BeautifulSoup(f"<body>{cleaned}</body>", "html.parser")
    src_body = src_soup.body
    for para in src_body.find_all(attrs={"data-doc-paragraph": True}):
        pid = para.get("data-doc-paragraph", "")
        para_units = units_by_para.get(pid)
        if not para_units:
            continue
        fragments = _mark_sentence_fragments(src_soup, para, para_units)
        for u in para_units:
            parts = fragments.get(u["id"])
            if not parts:
                continue
            tr = translations.get(u["id"])
            status = (tr or {}).get("status") or ("done" if (tr or {}).get("translation") else "pending")
            for part in parts:
                part["data-unit-id"] = u["id"]
                cls = ["trans-unit", f"is-{status}"]
                part["class"] = cls
            parts[0]["tabindex"] = "0"
            parts[0]["role"] = "button"
            parts[0]["title"] = f"第 {unit_index_map[u['id']]} 句 · 点击与右侧译文联动核对"

    source_html = "".join(str(c) for c in src_body.contents)

    # 2) Build Right Target HTML (mirrors exact DOM structure: headings, paragraphs, lists, tables)
    tgt_soup = BeautifulSoup(f"<body>{cleaned}</body>", "html.parser")
    tgt_body = tgt_soup.body
    for para in tgt_body.find_all(attrs={"data-doc-paragraph": True}):
        pid = para.get("data-doc-paragraph", "")
        para_units = units_by_para.get(pid)
        if not para_units:
            continue

        # Preserve nested block elements (e.g., nested <ul> inside <li>) while replacing direct text content
        preserved_blocks: list[Tag] = []
        for child in list(para.children):
            if isinstance(child, Tag) and child.name in {"ul", "ol", "table", "blockquote", "pre"}:
                preserved_blocks.append(child.extract())
            else:
                child.extract()

        for u_idx, u in enumerate(para_units):
            if u_idx > 0:
                para.append(NavigableString(" "))
            tr = translations.get(u["id"]) or {}
            text_val = str(tr.get("translation") or "").strip()
            status = tr.get("status") or ("done" if text_val else "pending")
            span = tgt_soup.new_tag("span")
            span["data-unit-id"] = u["id"]
            span["tabindex"] = "0"
            span["role"] = "button"
            seq_num = unit_index_map[u["id"]]
            if text_val:
                span["class"] = ["trans-unit", "is-done"]
                span["title"] = f"第 {seq_num} 句译文 · 点击联动核对或微调"
                span.string = text_val
            elif status == "translating":
                span["class"] = ["trans-unit", "is-translating"]
                span.string = f"[正在翻译第 {seq_num} 句…]"
            elif status == "error":
                span["class"] = ["trans-unit", "is-error"]
                span.string = f"[第 {seq_num} 句翻译失败，点击可重试]"
            else:
                span["class"] = ["trans-unit", "is-pending"]
                span.string = f"[待翻译 #{seq_num}]"
            para.append(span)

        for block in preserved_blocks:
            para.append(block)

    target_html = "".join(str(c) for c in tgt_body.contents)
    return {"sourceHtml": source_html, "targetHtml": target_html}


def _build_english_clean_html(
    doc_html: str,
    units: list[dict[str, Any]],
    translations: dict[str, dict[str, Any]],
) -> str:
    cleaned = sanitize_html(doc_html)
    units_by_para: dict[str, list[dict[str, Any]]] = {}
    for u in units:
        units_by_para.setdefault(u["paragraphId"], []).append(u)

    soup = BeautifulSoup(f"<body>{cleaned}</body>", "html.parser")
    body = soup.body
    for para in body.find_all(attrs={"data-doc-paragraph": True}):
        pid = para.get("data-doc-paragraph", "")
        para_units = units_by_para.get(pid)
        if not para_units:
            continue
        preserved_blocks: list[Tag] = []
        for child in list(para.children):
            if isinstance(child, Tag) and child.name in {"ul", "ol", "table", "blockquote", "pre"}:
                preserved_blocks.append(child.extract())
            else:
                child.extract()

        parts_text: list[str] = []
        for u in para_units:
            tr = translations.get(u["id"]) or {}
            en = str(tr.get("translation") or "").strip()
            parts_text.append(en if en else u["text"])
        para.append(NavigableString(" ".join(parts_text)))
        for block in preserved_blocks:
            para.append(block)

    return "".join(str(c) for c in body.contents)


def _bilingual_docx_bytes(
    units: list[dict[str, Any]],
    translations: dict[str, dict[str, Any]],
    file_name: str,
) -> bytes:
    doc = DocxDocument()
    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(10.5)

    doc.add_heading(f"Bilingual Academic Translation — {file_name}", level=1)
    table = doc.add_table(rows=1, cols=3)
    table.style = "Table Grid"
    hdr = table.rows[0].cells
    hdr[0].text = "#"
    hdr[1].text = "中文原文 (Source)"
    hdr[2].text = "Nature 风格英文译文 (Translation)"

    for idx, u in enumerate(units, start=1):
        row = table.add_row().cells
        row[0].text = str(idx)
        row[1].text = u["text"]
        tr = translations.get(u["id"]) or {}
        en = str(tr.get("translation") or "").strip() or "(Untranslated)"
        p = row[2].paragraphs[0]
        p.add_run(en)
        note = str(tr.get("note") or "").strip()
        if note:
            n_run = row[2].add_paragraph().add_run(f"Note: {note}")
            n_run.font.size = Pt(8.5)
            n_run.font.color.rgb = RGBColor(0x60, 0x77, 0x6A)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def export_translation_document(
    *,
    doc_html: str,
    file_name: str,
    units: list[dict[str, Any]],
    translations: dict[str, dict[str, Any]],
    mode: str = "english",
    output: str = "word",
) -> tuple[bytes | str, str, str]:
    """Return (content, mimetype, suffix_label)."""
    if mode == "bilingual":
        if output == "markdown":
            lines = [
                f"# 中英逐句对照译稿：{file_name}",
                "",
                "| # | 类型 | 中文原文 | Nature 风格英文译文 | 翻译说明 |",
                "|---|---|---|---|---|",
            ]
            clean = lambda s: str(s or "").replace("|", "／").replace("\r", "").replace("\n", " ")
            for idx, u in enumerate(units, start=1):
                tr = translations.get(u["id"]) or {}
                kind_label = "标题" if u["kind"] == "heading" else "正文"
                lines.append(
                    f"| {idx} | {kind_label} | {clean(u['text'])} | {clean(tr.get('translation') or '')} | {clean(tr.get('note') or '')} |"
                )
            return "\n".join(lines) + "\n", "text/markdown; charset=utf-8", "中英对照版.md"
        return (
            _bilingual_docx_bytes(units, translations, file_name),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "中英对照版.docx",
        )

    # Pure English manuscript preserving original document structure
    en_html = _build_english_clean_html(doc_html, units, translations)
    if output == "markdown":
        md_text = markdownify(en_html, heading_style="ATX")
        md_text = re.sub(r"\n{3,}", "\n\n", md_text).strip() + "\n"
        return md_text, "text/markdown; charset=utf-8", "英文译稿.md"

    docx_bytes = _html_to_docx_bytes(en_html)
    return (
        docx_bytes,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "英文译稿.docx",
    )
