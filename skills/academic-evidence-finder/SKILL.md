---
name: academic-evidence-finder
description: 为学术论点检索、核验和综合同行评审证据，识别直接支持、间接支持、反例及证据边界。用于为研究动机、问题陈述或论文论断寻找可信文献依据。
---

# Academic Evidence Finder

## Objective

Find verifiable academic evidence for the user's supplied claims. Preserve the exact scope of every claim. Do not strengthen, generalize, or silently rewrite a claim to fit available evidence.

## Workflow

1. Decompose the supplied paragraph or claims into atomic, independently verifiable propositions. Note population, task, setting, geography, and time scope when present.
2. Build complementary English and Chinese search terms, including synonyms and terms likely used in primary studies or systematic reviews.
3. Search the academic literature with `academic_search`. Run additional searches when the first result set does not cover important terms, populations, methods, or counter-evidence.
4. Prefer primary peer-reviewed studies, systematic reviews, meta-analyses, standards, and authoritative datasets appropriate to the claim. Clearly label preprints and other non-peer-reviewed records.
5. For every candidate, inspect the returned title, abstract, authors, date, venue, and URL. Never invent bibliographic metadata, findings, or links. State when full-text verification was not performed.
6. Classify each source as direct support, partial/indirect support, contradiction, or background only. Explain the population and outcome actually studied and any limits on generalization.
7. Synthesize whether each atomic claim is well-supported, partially supported, contested, or unsupported. Identify important counter-evidence and evidence gaps.
8. Return the user's paragraph with citations inserted only where the retrieved evidence warrants them, followed by a claim-evidence matrix and verified references. Use the requested citation style where specified; otherwise use author-year in prose and a complete reference list.

## Output

- **Evidence assessment:** one concise finding per atomic claim, with confidence and key limitation.
- **Revised paragraph:** preserve meaning; use citations traceable to listed sources. If no direct source was found, mark the claim rather than attaching a weak citation.
- **Claim-evidence matrix:** claim, supporting or opposing sources, evidence type, population/setting, and limitation.
- **References:** authors, title, venue, year, persistent URL/DOI when returned by search, and source type.

## Integrity rules

- Search-result counts, citation counts, and venue labels do not by themselves prove a claim.
- Do not treat correlation as causation, a proxy outcome as the target outcome, or a narrow sample as universal evidence.
- Report contradictory evidence and uncertainty instead of cherry-picking.
- Do not fabricate quotations, effect sizes, methods, publication status, or bibliographic details.
