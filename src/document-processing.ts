import mammoth from "mammoth";
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import TurndownService from "turndown";
import HTMLtoDOCX from "html-to-docx";
import { JSDOM } from "jsdom";
import type { DocumentCitation, DocumentParagraph, EvidenceTask } from "./document-agent.js";

export type DocumentFormat = "markdown" | "docx";

const PARAGRAPH_SELECTOR = "p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, pre";

function paragraphTextParts(element: Element): Array<Text | string> {
  const parts: Array<Text | string> = [];
  function visit(parent: Node) {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === 3) parts.push(child as Text);
      else if (child.nodeType === 1) {
        const block = child as Element;
        if (block.matches("br")) parts.push("\n");
        else if (block.matches(PARAGRAPH_SELECTOR)) parts.push("\u2029");
        else visit(block);
      }
    }
  }
  visit(element);
  return parts;
}

const SAFE_HTML_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    ...sanitizeHtml.defaults.allowedTags,
    "img", "h1", "h2", "h3", "h4", "h5", "h6", "figure", "figcaption", "del", "ins", "sup", "sub", "input",
  ],
  allowedAttributes: {
    ...sanitizeHtml.defaults.allowedAttributes,
    a: ["href", "name", "target", "rel", "class", "title"],
    img: ["src", "alt", "title", "width", "height"],
    input: ["type", "checked", "disabled"],
    p: ["data-doc-paragraph", "data-document-heading"],
    li: ["value", "class", "data-doc-paragraph"],
    td: ["data-doc-paragraph"],
    th: ["data-doc-paragraph"],
    blockquote: ["data-doc-paragraph"],
    pre: ["data-doc-paragraph"],
    code: ["class"],
    span: ["class", "title", "aria-label"],
    sup: ["class", "title"],
    ol: ["class"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["https", "data"] },
  disallowedTagsMode: "discard",
};

export async function parseDocument(
  format: DocumentFormat,
  source: string | Buffer,
): Promise<{ html: string; warnings: string[]; paragraphs: DocumentParagraph[] }> {
  let html: string;
  let warnings: string[] = [];
  if (format === "markdown") {
    html = await marked.parse(String(source), { async: true, gfm: true, breaks: false });
  } else {
    const converted = await mammoth.convertToHtml({ buffer: source as Buffer }, {
      convertImage: mammoth.images.imgElement((image) => image.read("base64").then((imageBuffer) => ({
        src: `data:${image.contentType};base64,${imageBuffer}`,
      }))),
    });
    html = converted.value;
    warnings = converted.messages.map((message) => message.message).slice(0, 12);
  }
  const document = new JSDOM(sanitizeHtml(html, SAFE_HTML_OPTIONS)).window.document;
  for (const element of document.querySelectorAll("[data-doc-paragraph]")) element.removeAttribute("data-doc-paragraph");
  const paragraphs: DocumentParagraph[] = Array.from(document.querySelectorAll(PARAGRAPH_SELECTOR))
    .map((element) => ({ element, text: paragraphTextParts(element).map((part) => typeof part === "string" ? part : part.data).join("") }))
    .filter(({ text }) => text.trim().length > 0)
    .map(({ element, text }, index) => {
      const id = `P${index + 1}`;
      element.setAttribute("data-doc-paragraph", id);
      const kind = /^H[1-6]$/.test(element.tagName) ? "heading" : element.tagName === "PRE" ? "code" : "body";
      return { id, text, kind };
    });
  return { html: document.body.innerHTML, warnings, paragraphs };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function citationKey(citation: DocumentCitation): string {
  return citation.url || `${citation.title.toLowerCase()}-${citation.year}`;
}

function appendReferenceHtml(references: DocumentCitation[]): string {
  if (!references.length) return "";
  const items = references.map((reference, index) => {
    const title = escapeHtml(reference.title);
    const authorYear = `${escapeHtml(reference.authors || "作者未提供")} (${escapeHtml(reference.year || "年份未提供")})`;
    const link = reference.url
      ? ` <a href="${escapeHtml(reference.url)}">${escapeHtml(reference.url)}</a>`
      : "";
    return `<li><span class="document-reference-number">[${index + 1}]</span> ${authorYear}. ${title}.${link}</li>`;
  });
  return `<h2>参考文献</h2>${items.map((item) => `<p class="document-reference-entry">${item.replace(/^<li>|<\/li>$/g, "")}</p>`).join("")}`;
}

export function renderDocument(
  html: string,
  tasks: EvidenceTask[],
  taskResults: Array<{ taskId: string; citations: DocumentCitation[] }>,
  interactive = false,
): { html: string; references: DocumentCitation[]; annotatedTasks: string[] } {
  const document = new JSDOM(`<body>${sanitizeHtml(html, SAFE_HTML_OPTIONS)}</body>`).window.document;
  const resultByTask = new Map(taskResults.map((result) => [result.taskId, result]));
  const taskByParagraph = new Map<string, EvidenceTask[]>();
  for (const task of tasks) {
    const group = taskByParagraph.get(task.paragraphId) || [];
    if (interactive || resultByTask.get(task.id)?.citations.length) group.push(task);
    taskByParagraph.set(task.paragraphId, group);
  }

  const references: DocumentCitation[] = [];
  const citationNumbers = new Map<string, number>();
  const annotatedTasks: string[] = [];
  for (const paragraph of Array.from(document.querySelectorAll("[data-doc-paragraph]"))) {
    const paragraphId = paragraph.getAttribute("data-doc-paragraph") || "";
    const sentences = taskByParagraph.get(paragraphId);
    if (!sentences?.length) continue;
    const fragments = markSentenceFragments(paragraph, sentences);
    for (const task of sentences) {
      const parts = fragments.get(task.id);
      if (!parts?.length) continue;
      const citations = resultByTask.get(task.id)?.citations ?? [];
      if (interactive) {
        for (const part of parts) {
          part.dataset.sentenceId = task.id;
          part.classList.add("document-sentence-atom");
        }
        const first = parts[0];
        first.tabIndex = 0;
        first.setAttribute("role", "button");
        first.setAttribute("aria-label", task.text);
        first.setAttribute("aria-pressed", "false");
      }
      if (!citations.length) continue;
      const numbers = new Set(citations.map((citation) => {
        const key = citationKey(citation);
        if (!citationNumbers.has(key)) {
          references.push(citation);
          citationNumbers.set(key, references.length);
        }
        return citationNumbers.get(key)!;
      }));
      const tooltip = citations.map((citation) => `${citation.title} (${citation.year}) — ${citation.authors}`).join("；");
      for (const part of parts) {
        part.classList.add("evidence-highlight");
        part.title = tooltip;
      }
      const marker = document.createElement("sup");
      marker.className = "citation-marker";
      marker.title = tooltip;
      marker.textContent = [...numbers].map((number) => `[${number}]`).join("");
      const last = parts.at(-1)!;
      last.after(marker);
      annotatedTasks.push(task.id);
    }
  }
  if (references.length) {
    const referenceMarkup = new JSDOM(appendReferenceHtml(references)).window.document;
    while (referenceMarkup.body.firstChild) document.body.appendChild(referenceMarkup.body.firstChild);
  }
  return { html: document.body.innerHTML, references, annotatedTasks };
}

function markSentenceFragments(element: Element, sentences: EvidenceTask[]) {
  const document = element.ownerDocument;
  const fragments = new Map<string, HTMLElement[]>();
  let offset = 0;
  let nextSentence = 0;
  for (const part of paragraphTextParts(element)) {
    if (typeof part === "string") {
      offset += part.length;
      continue;
    }
    const end = offset + part.length;
    let cursor = 0;
    const replacement = document.createDocumentFragment();
    while (nextSentence < sentences.length) {
      const sentence = sentences[nextSentence];
      if (sentence.startOffset >= end) break;
      const sentenceEnd = sentence.startOffset + sentence.text.length;
      if (sentenceEnd > offset) {
        const startInPart = Math.max(0, sentence.startOffset - offset);
        const endInPart = Math.min(part.length, sentenceEnd - offset);
        const span = document.createElement("span");
        span.textContent = part.data.slice(startInPart, endInPart);
        replacement.append(part.data.slice(cursor, startInPart), span);
        const group = fragments.get(sentence.id) ?? [];
        group.push(span);
        fragments.set(sentence.id, group);
        cursor = endInPart;
      }
      if (sentenceEnd > end) break;
      nextSentence++;
    }
    if (cursor) {
      replacement.append(part.data.slice(cursor));
      part.replaceWith(replacement);
    }
    offset = end;
  }
  return fragments;
}

export async function exportDocument(
  format: DocumentFormat,
  html: string,
  tasks: EvidenceTask[],
  results: Array<{ taskId: string; citations: DocumentCitation[] }>,
): Promise<{ markdown: string; docx: Buffer }> {
  const annotated = renderDocument(html, tasks, results);
  const sanitized = sanitizeHtml(annotated.html, SAFE_HTML_OPTIONS);
  const turndown = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced" });
  turndown.addRule("citationMarker", {
    filter: (node) => node.nodeName === "SUP" && (node.getAttribute("class") || "").includes("citation-marker"),
    replacement: (_content, node) => ` ${node.textContent || ""}`,
  });
  turndown.addRule("citationTooltip", {
    filter: (node) => node.nodeName === "SPAN" && (node.getAttribute("class") || "").includes("evidence-highlight"),
    replacement: (content) => content,
  });
  const markdown = turndown.turndown(sanitized)
    .replace(/\\\[(\d+)\\\]/g, "[$1]")
    .replace(/(^|\n)(\d+)\.\s+\[\s*\\?\[(\d+)\\?\]\s+/g, (_match, prefix, _listNumber, referenceNumber) => `${prefix}[${referenceNumber}] `)
    .replace(/([.!?。！？])\[([\d])/g, "$1 [$2");
  const documentBuffer = await HTMLtoDOCX(sanitized, null, {
    title: "添加论据后的文档",
    creator: "Literature Timeline Tool",
    font: "Arial",
    fontSize: 24,
    lang: "zh-CN",
    decodeUnicode: true,
  });
  return { markdown, docx: Buffer.isBuffer(documentBuffer) ? documentBuffer : Buffer.from(await (documentBuffer as Blob).arrayBuffer()) };
}
