import type { SearchPaperHit } from "./types.js";
import { computePaperQualityScore, evaluateVenueQuality, type QualityMode } from "./venues.js";

const DOMESTIC_COUNTRY_CODES = new Set(["CN", "HK", "MO", "TW"]);

export interface WebSearchParams {
  query: string;
  region?: "all" | "domestic" | "international";
  yearFrom?: number;
  yearTo?: number;
  maxResults?: number;
  qualityMode?: QualityMode;
}

function reconstructAbstract(invertedIndex: Record<string, number[]> | null | undefined): string {
  if (!invertedIndex || typeof invertedIndex !== "object") return "";
  const pairs: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      pairs.push([pos, word]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs
    .map(([, word]) => word)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatDateYM(rawDate: string | undefined, fallbackYear?: number): string {
  if (rawDate) {
    const match = rawDate.match(/^(\d{4})[-./](\d{1,2})/);
    if (match) {
      return `${match[1]}.${match[2].padStart(2, "0")}`;
    }
    const yearOnly = rawDate.match(/^(\d{4})/);
    if (yearOnly) {
      return `${yearOnly[1]}.01`;
    }
  }
  if (fallbackYear && Number.isFinite(fallbackYear)) {
    return `${fallbackYear}.01`;
  }
  return "2025.01";
}

function inferRegion(countryCodes: string[], institutions: string[], title: string): "国内" | "国外" | "未知" {
  const upperCodes = countryCodes.map((c) => c.toUpperCase()).filter(Boolean);
  if (upperCodes.length > 0) {
    const domesticCount = upperCodes.filter((c) => DOMESTIC_COUNTRY_CODES.has(c)).length;
    if (DOMESTIC_COUNTRY_CODES.has(upperCodes[0]) || domesticCount >= Math.ceil(upperCodes.length / 2)) {
      return "国内";
    }
    return "国外";
  }

  const instText = institutions.join(" ");
  if (
    /[\u4e00-\u9fff]/.test(instText) ||
    /\b(China|Chinese|Tsinghua|Peking|Fudan|Zhejiang|Shanghai Jiao Tong|USTC|Nanjing|Wuhan|Harbin|Beihang|BUPT|CAS|Chinese Academy|Hong Kong|HKU|CUHK|HKUST|PolyU|Macau|Taiwan|NTU|Tencent|Alibaba|Baidu|ByteDance|Huawei|OPPO)\b/i.test(
      instText
    )
  ) {
    return "国内";
  }

  if (/[\u4e00-\u9fff]/.test(title)) {
    return "国内";
  }

  if (institutions.length > 0) {
    return "国外";
  }
  return "未知";
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function searchOpenAlex(
  params: WebSearchParams,
  options: { coreOnly?: boolean; perPage?: number },
  signal?: AbortSignal
): Promise<SearchPaperHit[]> {
  const perPage = Math.min(Math.max(options.perPage ?? (params.maxResults ?? 8) * 2, 10), 25);
  const filters: string[] = ["has_abstract:true"];

  if (params.yearFrom) {
    filters.push(`from_publication_date:${params.yearFrom}-01-01`);
  }
  if (params.yearTo) {
    filters.push(`to_publication_date:${params.yearTo}-12-31`);
  }
  if (params.region === "domestic") {
    filters.push("authorships.institutions.country_code:CN|HK|MO|TW");
  } else if (params.region === "international") {
    filters.push("authorships.institutions.country_code:!CN");
  }
  if (options.coreOnly) {
    filters.push("primary_location.source.is_core:true");
  } else if (params.qualityMode === "strict") {
    filters.push("type:article|conference-paper|review");
  }

  const url = new URL("https://api.openalex.org/works");
  url.searchParams.set("search", params.query);
  url.searchParams.set("per-page", String(perPage));
  url.searchParams.set("sort", "relevance_score:desc");
  url.searchParams.set("filter", filters.join(","));
  url.searchParams.set("mailto", "literature-timeline-tool@example.com");

  const resp = await fetch(url.toString(), {
    headers: { "User-Agent": "LiteratureTimelineTool/1.1 (Academic Research)" },
    signal: signal ?? AbortSignal.timeout(12000),
  });
  if (!resp.ok) {
    throw new Error(`OpenAlex HTTP ${resp.status}`);
  }

  const data = (await resp.json()) as { results?: Array<Record<string, any>> };
  const results = Array.isArray(data.results) ? data.results : [];

  const hits: SearchPaperHit[] = [];
  results.forEach((w, rankIndex) => {
    const title = String(w.title || w.display_name || "").trim();
    if (!title) return;

    const authorships: Array<Record<string, any>> = Array.isArray(w.authorships) ? w.authorships : [];
    const authors = authorships
      .map((a) => String(a?.author?.display_name || "").trim())
      .filter(Boolean)
      .slice(0, 6);

    const institutionsSet = new Set<string>();
    const countryCodes: string[] = [];
    for (const a of authorships.slice(0, 5)) {
      const insts: Array<Record<string, any>> = Array.isArray(a?.institutions) ? a.institutions : [];
      for (const inst of insts) {
        if (inst?.display_name) institutionsSet.add(String(inst.display_name));
        if (inst?.country_code) countryCodes.push(String(inst.country_code));
      }
      if (Array.isArray(a?.countries)) {
        for (const c of a.countries) {
          if (c) countryCodes.push(String(c));
        }
      }
    }

    const institutions = [...institutionsSet].slice(0, 4);
    const abstract = truncateText(reconstructAbstract(w.abstract_inverted_index), 520);
    const year = Number(w.publication_year) || 2025;
    const date = formatDateYM(w.publication_date, year);
    const sourceObj = w.primary_location?.source;
    const venue = String(sourceObj?.display_name || w.type || "Academic Publication").trim();
    const rawPaperUrl =
      String(w.primary_location?.landing_page_url || w.doi || w.id || "").trim() ||
      `https://openalex.org/${String(w.id || "").split("/").pop() || ""}`;
    const paperUrl = rawPaperUrl.replace(/^http:\/\/(arxiv\.org|doi\.org)/i, "https://$1");

    const venueTier = evaluateVenueQuality({
      venue,
      url: paperUrl,
      source: "OpenAlex",
      sourceType: sourceObj?.type ? String(sourceObj.type) : undefined,
      workType: w.type ? String(w.type) : undefined,
      isCore: Boolean(sourceObj?.is_core),
    });

    // Drop low-signal repositories (e.g. Zenodo dumps, errata) in high/strict modes
    if (venueTier.isLowSignalRepo && params.qualityMode !== "broad") {
      return;
    }
    if (params.qualityMode === "strict" && !venueTier.isPeerReviewed) {
      return;
    }

    const citedByCount = typeof w.cited_by_count === "number" ? w.cited_by_count : undefined;
    const fwci = typeof w.fwci === "number" ? w.fwci : undefined;

    const qualityScore = computePaperQualityScore({
      venueTier,
      citedByCount,
      fwci,
      hasAbstract: abstract.length > 40,
      hasInstitutions: institutions.length > 0,
      rankIndex,
      year,
    });

    const inferredRegion =
      params.region === "domestic"
        ? "国内"
        : params.region === "international" && countryCodes.length === 0
          ? "国外"
          : inferRegion(countryCodes, institutions, title);

    hits.push({
      hitId: "",
      source: "OpenAlex",
      title,
      authors,
      institutions,
      countryCodes: [...new Set(countryCodes)],
      inferredRegion,
      date,
      year,
      venue,
      venueTier: venueTier.tierLabel,
      isPeerReviewed: venueTier.isPeerReviewed,
      abstract,
      url: paperUrl,
      citedByCount,
      fwci,
      qualityScore,
    });
  });

  return hits;
}

async function searchArxiv(params: WebSearchParams, signal?: AbortSignal): Promise<SearchPaperHit[]> {
  if (/[\u4e00-\u9fff]/.test(params.query)) {
    return [];
  }
  const maxResults = Math.min(Math.max(Math.ceil((params.maxResults ?? 6) / 2), 2), 6);
  const terms = params.query
    .replace(/["()]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1)
    .slice(0, 6);
  if (terms.length === 0) return [];

  const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(
    terms.map((t) => `all:${t}`).join(" AND ")
  )}&start=0&max_results=${maxResults}&sortBy=relevance&sortOrder=descending`;

  const resp = await fetch(url, {
    headers: { "User-Agent": "LiteratureTimelineTool/1.1 (Academic Research)" },
    signal: signal ?? AbortSignal.timeout(12000),
  });
  if (!resp.ok) {
    throw new Error(`arXiv HTTP ${resp.status}`);
  }
  const xml = await resp.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const hits: SearchPaperHit[] = [];

  entries.forEach((entry, rankIndex) => {
    const rawTitle = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "";
    const rawSummary = entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || "";
    const rawPublished = entry.match(/<published>([\s\S]*?)<\/published>/)?.[1] || "";
    const rawId = entry.match(/<id>([\s\S]*?)<\/id>/)?.[1] || "";

    const title = decodeXmlEntities(rawTitle);
    if (!title) return;

    const authorMatches = [...entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)];
    const authors = authorMatches.map((m) => decodeXmlEntities(m[1])).slice(0, 6);

    const date = formatDateYM(rawPublished);
    const year = Number(date.slice(0, 4)) || 2025;
    if (params.yearFrom && year < params.yearFrom) return;
    if (params.yearTo && year > params.yearTo) return;

    const cleanUrl = decodeXmlEntities(rawId).replace(/^http:\/\//, "https://");
    const abstract = truncateText(decodeXmlEntities(rawSummary), 520);
    const venueTier = evaluateVenueQuality({ venue: "arXiv Preprint", url: cleanUrl, source: "arXiv" });
    const qualityScore = computePaperQualityScore({
      venueTier,
      hasAbstract: abstract.length > 40,
      hasInstitutions: false,
      rankIndex: rankIndex + 3,
      year,
    });

    hits.push({
      hitId: "",
      source: "arXiv",
      title,
      authors,
      institutions: ["arXiv 预印本"],
      countryCodes: [],
      inferredRegion: "未知",
      date,
      year,
      venue: "arXiv Preprint",
      venueTier: venueTier.tierLabel,
      isPeerReviewed: false,
      abstract,
      url: cleanUrl,
      qualityScore,
    });
  });
  return hits;
}

async function searchCrossref(params: WebSearchParams, signal?: AbortSignal): Promise<SearchPaperHit[]> {
  const rows = Math.min(Math.max(params.maxResults ?? 6, 3), 10);
  const url = new URL("https://api.crossref.org/works");
  url.searchParams.set("query", params.query);
  url.searchParams.set("rows", String(rows));
  if (params.yearFrom) {
    url.searchParams.set("filter", `from-pub-date:${params.yearFrom}-01-01`);
  }

  const resp = await fetch(url.toString(), {
    headers: { "User-Agent": "LiteratureTimelineTool/1.1 (mailto:literature-timeline-tool@example.com)" },
    signal: signal ?? AbortSignal.timeout(10000),
  });
  if (!resp.ok) return [];

  const data = (await resp.json()) as { message?: { items?: Array<Record<string, any>> } };
  const items = data.message?.items || [];
  const hits: SearchPaperHit[] = [];

  items.forEach((item, rankIndex) => {
    const title = Array.isArray(item.title) ? String(item.title[0] || "").trim() : "";
    if (!title) return;
    const authors = (Array.isArray(item.author) ? item.author : [])
      .map((a: any) => [a.given, a.family].filter(Boolean).join(" ").trim())
      .filter(Boolean)
      .slice(0, 6);
    const institutions = (Array.isArray(item.author) ? item.author : [])
      .flatMap((a: any) => (Array.isArray(a.affiliation) ? a.affiliation.map((af: any) => String(af.name || "")) : []))
      .filter(Boolean)
      .slice(0, 3);

    const dateParts = item.published?.["date-parts"]?.[0] || item.issued?.["date-parts"]?.[0] || [];
    const year = Number(dateParts[0]) || 2025;
    const month = Number(dateParts[1]) || 1;
    const date = `${year}.${String(month).padStart(2, "0")}`;
    const rawAbstract = String(item.abstract || "").replace(/<[^>]+>/g, " ");
    const venue = Array.isArray(item["container-title"]) ? String(item["container-title"][0] || "") : "";
    const urlStr = item.DOI ? `https://doi.org/${item.DOI}` : String(item.URL || "");
    const citedByCount = typeof item["is-referenced-by-count"] === "number" ? item["is-referenced-by-count"] : undefined;

    const venueTier = evaluateVenueQuality({
      venue,
      url: urlStr,
      source: "Crossref",
      workType: item.type === "proceedings-article" ? "conference-paper" : "article",
    });

    if (venueTier.isLowSignalRepo && params.qualityMode !== "broad") return;
    if (params.qualityMode === "strict" && !venueTier.isPeerReviewed) return;

    const abstract = truncateText(rawAbstract, 480);
    const qualityScore = computePaperQualityScore({
      venueTier,
      citedByCount,
      hasAbstract: abstract.length > 40,
      hasInstitutions: institutions.length > 0,
      rankIndex: rankIndex + 2,
      year,
    });

    hits.push({
      hitId: "",
      source: "Crossref",
      title,
      authors,
      institutions,
      countryCodes: [],
      inferredRegion: inferRegion([], institutions, title),
      date,
      year,
      venue: venue || "Journal / Conference",
      venueTier: venueTier.tierLabel,
      isPeerReviewed: venueTier.isPeerReviewed,
      abstract,
      url: urlStr,
      citedByCount,
      qualityScore,
    });
  });
  return hits;
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "")
    .slice(0, 80);
}

export async function runAcademicWebSearch(
  params: WebSearchParams,
  existingKeys: Set<string>,
  counterRef: { next: number },
  signal?: AbortSignal
): Promise<{ hits: SearchPaperHit[]; sourcesUsed: string[]; warnings: string[]; peerReviewedCount: number }> {
  const maxResults = Math.min(Math.max(params.maxResults ?? 8, 3), 15);
  const qualityMode: QualityMode = params.qualityMode || "high";
  const sourcesUsed: string[] = [];
  const warnings: string[] = [];

  const tasks: Array<Promise<{ source: string; hits: SearchPaperHit[] }>> = [];

  // Pass 1: OpenAlex broad relevance + venue/citation rerank (captures CCF conferences + journals)
  tasks.push(
    searchOpenAlex({ ...params, qualityMode }, { coreOnly: false, perPage: Math.min(maxResults * 2 + 4, 24) }, signal).then(
      (hits) => ({ source: "OpenAlex", hits })
    )
  );

  // Pass 2: In high/strict modes, also run a dedicated OpenAlex Core Journal pass so top peer-reviewed journals surface reliably
  if (qualityMode === "high" || qualityMode === "strict") {
    tasks.push(
      searchOpenAlex({ ...params, qualityMode }, { coreOnly: true, perPage: Math.min(maxResults + 4, 15) }, signal).then(
        (hits) => ({ source: "OpenAlex核心源", hits })
      )
    );
  }

  // Pass 3: arXiv preprints (disabled in strict mode; capped in high mode to keep top peer-reviewed papers dominant)
  if (qualityMode !== "strict" && params.region !== "domestic" && !/[\u4e00-\u9fff]/.test(params.query)) {
    tasks.push(
      searchArxiv({ ...params, qualityMode }, signal).then((hits) => ({ source: "arXiv", hits }))
    );
  }

  const settled = await Promise.allSettled(tasks);
  const combined: SearchPaperHit[] = [];

  for (const res of settled) {
    if (res.status === "fulfilled") {
      if (res.value.hits.length > 0) {
        if (!sourcesUsed.includes(res.value.source)) sourcesUsed.push(res.value.source);
        combined.push(...res.value.hits);
      }
    } else {
      warnings.push(String(res.reason?.message || res.reason || "search source error"));
    }
  }

  // Fallback to Crossref if too few high-quality results
  if (combined.length < 4) {
    try {
      const crossrefHits = await searchCrossref({ ...params, qualityMode }, signal);
      if (crossrefHits.length > 0) {
        sourcesUsed.push("Crossref");
        combined.push(...crossrefHits);
      }
    } catch (err) {
      warnings.push(`Crossref: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Sort by composite qualityScore (venue tier + citations/FWCI + relevance + completeness)
  combined.sort((a, b) => b.qualityScore - a.qualityScore);

  const unique: SearchPaperHit[] = [];
  const maxPreprints = qualityMode === "high" ? Math.max(1, Math.floor(maxResults * 0.25)) : maxResults;
  let preprintCount = 0;

  for (const hit of combined) {
    const key = normalizeTitleKey(hit.title);
    if (!key || existingKeys.has(key)) continue;

    if (!hit.isPeerReviewed) {
      if (qualityMode === "strict") continue;
      if (preprintCount >= maxPreprints) continue;
      preprintCount += 1;
    }

    existingKeys.add(key);
    hit.hitId = `S${counterRef.next++}`;
    unique.push(hit);
    if (unique.length >= maxResults) break;
  }

  const peerReviewedCount = unique.filter((h) => h.isPeerReviewed).length;
  return { hits: unique, sourcesUsed, warnings, peerReviewedCount };
}
