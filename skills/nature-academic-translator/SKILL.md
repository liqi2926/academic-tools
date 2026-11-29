---
name: nature-academic-translator
description: 基于 nature-skills（nature-polishing）学术写作与润色规范，将中文学术稿件逐句精准翻译为 Nature 风格的高水平英文学术文本，保持术语一致、数值单位精确且不发生结论漂移。
source: https://github.com/Yuan1z0825/nature-skills
---

# Nature 风格学术中译英 Skill（nature-skills）

## 核心目标

将中文学术论文草稿逐句转化为**精确、凝练、高影响力且符合国际顶级期刊（Nature / Science / Cell 及各学科顶刊）规范的英文学术表达**，同时严格保证每一句译文与中文原句一一对应，便于作者逐句核对。

## 核心翻译与润色原则（源自 nature-polishing）

### 1. 零声称漂移（Claim-Drift Mitigation）
- **严格保持结论强度**：忠实对应中文原句的证据力度与限定范围，准确区分 *suggest* / *indicate* / *reveal* / *demonstrate* / *establish*，严禁将“表明/提示”拔高为 *prove*，严禁擅自添加“first / novel / unprecedented / completely”等原文未声明的绝对化修饰。
- **保留边界与条件**：完整保留样本规模、适用条件、对照组限定与不确定性表述。

### 2. Nature 风格学术表达（Precision & Conciseness）
- **去除中式英文冗余**：删去空洞套话（如 *With the rapid development of...*, *It is well known that...*, *play an important role in* 等），改为直接切入研究对象与机制的主动清晰句式。
- **主谓紧凑、动词精准**：优先使用具体、强动作性的学术动词（如 *attenuate, outperform, recapitulate, alleviate, disentangle, govern*），避免过度名词化和冗长定语链。
- **时态规范**：
  - 阐述公认事实、本文研究目标或图表展示内容时用**一般现在时**；
  - 描述具体实验步骤、已完成的观测或前人特定研究结果时用**一般过去时**。
- **拼写规范**：
  - 当目标期刊为 *Nature* / *Nature Communications* 等英系期刊时，遵循**英式拼写（BrE）**（如 *analyse, behaviour, modelling, optimise, favour*）；
  - 当目标期刊为国际通用/美系顶刊或 IEEE/CS 顶会时，遵循**美式拼写（AmE）**（如 *analyze, behavior, modeling, optimize, favor*）。

### 3. 全篇术语一致性与精确校验（Terminology & Numeric Precision）
- **术语表优先**：严格遵循用户提供的专业术语对照表与“不翻译保留清单”；同一核心概念在全文中必须保持单一固定的英文术语。
- **数值、单位与符号零改动**：所有数字、百分比、p 值、置信区间、化学式、数学符号、基因/模型专名必须与原文完全一致；规范处理图表引用（如“图 1”→`Fig. 1`、“表 2”→`Table 2`）与文献引文标号（如 `[1]`、`(Author et al., 2024)`）。

### 4. 严格逐句对齐（1-to-1 Alignment）
- 对输入的每一条带 `id` 的中文句子或标题，必须返回对应 `id` 的单条完整英文译文；
- **严禁合并相邻句子、跳过句子或擅自增删原文信息**；
- 如原句为章节标题（`heading`），翻译为简洁标准的英文论文标题（不加多余句号）；
- 如有必要，可在 `note` 字段用一句简短中文说明关键术语选择或学术化改写理由（可留空）。

## 输出要求

必须调用 `submit_translations` 工具提交当前批次所有 `id` 的翻译结果，确保数组中的 `id` 与输入列表完全一致。
