"""Persistent storage for Pi Agent configuration and timeline report history."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
CONFIG_PATH = DATA_DIR / "config.json"
HISTORY_PATH = DATA_DIR / "history.json"

DEFAULT_CONFIG: dict[str, Any] = {
    "providerName": "ollama",
    "baseUrl": "http://127.0.0.1:11434/v1",
    "modelId": "qwen3:8b",
    "apiKey": "ollama",
    "apiType": "openai-completions",
    "contextWindow": 32768,
    "maxTokens": 4096,
    "temperature": 0.2,
}

DEMO_REPORT: dict[str, Any] = {
    "id": "demo-text-summarization",
    "createdAt": "2026-10-15T10:00:00.000Z",
    "topic": "大模型文本摘要（示例模板）",
    "targetCount": 10,
    "yearSpan": "2025—2026",
    "title": "大模型文本摘要：国内外研究方法时间轴",
    "subtitle": "每篇聚焦三件事：作者与领域、方法类型、研究方法（一句话直白说明用什么创新方法解决什么问题）。",
    "classificationGuide": {
        "summaryTitle": "分类口径：免微调，等不等于纯算法？",
        "paragraphs": [
            "不等于。调用现成大模型抽取、判断或生成，归为“模型调用／推理流程”；对模型或适配器更新参数，归为“模型微调”；训练专用图网络，归为“机器学习／专用网络”；用奖励训练策略，另标“强化学习”。",
            "检索、聚类、遍历等明确使用的步骤可标“算法组件”，但不代表整篇方法都靠纯算法实现。评测论文按主要贡献标注，对照组的微调不会自动算作作者方法的微调。",
        ],
    },
    "methodTypes": [
        {"name": "机器学习／专用网络", "colorVar": "--viz-series-1"},
        {"name": "模型微调", "colorVar": "--viz-series-5"},
        {"name": "强化学习", "colorVar": "--viz-series-2"},
        {"name": "模型调用／推理流程", "colorVar": "--viz-series-3"},
        {"name": "算法组件", "colorVar": "--viz-series-6"},
        {"name": "评测／基准", "colorVar": "--viz-series-4"},
    ],
    "searchPlan": {
        "topic": "大模型文本摘要",
        "keywordsZh": ["大模型文本摘要", "多模态摘要", "图检索增强摘要", "摘要事实一致性"],
        "keywordsEn": [
            "LLM text summarization",
            "multimodal summarization",
            "GraphRAG summarization",
            "faithfulness evaluation summarization",
        ],
        "scopeSummary": "覆盖 2025—2026 年国内外顶会（ACL、EMNLP、ICLR、CVPR）与预印本中围绕大模型文本及多模态摘要的代表性方法、图增强检索流程与事实核验基准。",
        "subDirections": [
            "图增强多模态摘要",
            "长文档分层与检索修订",
            "事实一致性评测与核验",
            "微调与强化学习对齐",
        ],
        "yearRange": "2025—2026",
    },
    "papers": [
        {
            "id": "01",
            "date": "2025.04",
            "region": "国内",
            "institution": "北京邮电大学、中南大学",
            "authors": "Mai Zhang 等",
            "name": "FactMS",
            "domain": "图文新闻摘要",
            "task": "图文新闻摘要",
            "methodTypes": ["机器学习／专用网络"],
            "method": "把正文和配图分别建成知识图，用专用网络融合两边的事实，减少摘要与配图不符的描述。",
            "reason": "模型用交叉熵训练生成器；这属于专用神经网络学习，不能简单称为通用大模型微调。",
            "venue": "Applied Sciences 2025",
            "venueTier": "核心期刊",
            "url": "https://doi.org/10.3390/app15084096",
        },
        {
            "id": "02",
            "date": "2025.07",
            "region": "国内",
            "institution": "天津工业大学等",
            "authors": "Nayu Liu 等",
            "name": "SARA",
            "domain": "纯文字新闻摘要",
            "task": "纯文字新闻摘要",
            "methodTypes": ["强化学习", "机器学习／专用网络"],
            "method": "先挑出关键句，再用奖励训练一个小网络动态控制解码参考权重，减少摘要偏离重点的问题。",
            "reason": "强化学习更新的是控制解码权重的小型 MLP，基础语言模型参数保持不变。",
            "venue": "ACL 2025",
            "venueTier": "CCF-A 顶会",
            "url": "https://aclanthology.org/2025.acl-long.1236/",
        },
        {
            "id": "03",
            "date": "2025.07",
            "region": "国外",
            "institution": "英国 · 爱丁堡大学",
            "authors": "Litu Ou、Mirella Lapata",
            "name": "上下文辅助的分层合并",
            "domain": "纯文本长文摘要",
            "task": "纯文本长文摘要",
            "methodTypes": ["模型调用／推理流程", "算法组件"],
            "method": "在合并分段摘要时检索原文，让模型对照原句修订，避免局部摘要错误在长文合并中被反复放大。",
            "reason": "核心比较是如何检索、替换和修订中间摘要，而非训练一个新的生成器。",
            "venue": "Findings of ACL 2025",
            "venueTier": "CCF-A 顶会",
            "url": "https://aclanthology.org/2025.findings-acl.289/",
        },
        {
            "id": "04",
            "date": "2025.07",
            "region": "国外",
            "institution": "美国 · 伊利诺伊大学厄巴纳–香槟分校",
            "authors": "Haozhen Zhang 等",
            "name": "Graph of Records",
            "domain": "图检索增强文字摘要",
            "task": "图检索增强文字摘要",
            "methodTypes": ["机器学习／专用网络", "算法组件"],
            "method": "把模拟问答记录连到原文证据段并训练图神经网络筛选节点，在有限上下文窗口内补全关键事实。",
            "reason": "训练的是图检索器，图神经网络通过对比和排序目标学习挑选证据，并非单纯固定规则遍历。",
            "venue": "ACL 2025",
            "venueTier": "CCF-A 顶会",
            "url": "https://aclanthology.org/2025.acl-long.1159/",
        },
        {
            "id": "05",
            "date": "2025.11",
            "region": "国内",
            "institution": "香港大学、北京邮电大学",
            "authors": "Zirui Guo 等",
            "name": "LightRAG",
            "domain": "文本图检索框架",
            "task": "文本图检索框架",
            "methodTypes": ["模型调用／推理流程", "算法组件"],
            "method": "先让模型抽取实体和关系建图，再按局部实体与全局主题双层检索，解决分散跨段落事实漏检的问题。",
            "reason": "大模型负责抽取和回答，双层图检索负责选证据；按正式发表月排列。",
            "venue": "Findings of EMNLP 2025",
            "venueTier": "CCF-B / 高水平",
            "url": "https://aclanthology.org/2025.findings-emnlp.568/",
        },
        {
            "id": "06",
            "date": "2025.11",
            "region": "国外",
            "institution": "韩国 · 首尔大学、Hyundai Card",
            "authors": "Yeonseok Jeong 等",
            "name": "NarrativeFactScore",
            "domain": "文字摘要事实核验",
            "task": "文字摘要事实核验",
            "methodTypes": ["评测／基准", "模型调用／推理流程"],
            "method": "为故事人物建立关系和状态图再让模型逐条核对摘要，精准找出人物错配、状态写错或要点遗漏。",
            "reason": "核心是调用模型建图、取相关子图并充当事实裁判，不是微调摘要生成器。",
            "venue": "EMNLP 2025",
            "venueTier": "CCF-B / 高水平",
            "url": "https://aclanthology.org/2025.emnlp-main.1204/",
        },
        {
            "id": "07",
            "date": "2026.04",
            "region": "国内",
            "institution": "厦门大学、香港理工大学",
            "authors": "Zhishang Xiang 等",
            "name": "GraphRAG-Bench",
            "domain": "图检索适用条件评测",
            "task": "图检索适用条件评测",
            "methodTypes": ["评测／基准"],
            "method": "让图检索和向量检索做同一套题并拆分统计准确性与证据覆盖，解决不清楚何时值得用图检索的难题。",
            "reason": "主要贡献是构造基准与控制对照，并非提出新的训练或图遍历算法。",
            "venue": "ICLR 2026",
            "venueTier": "CCF-A 顶会",
            "url": "https://proceedings.iclr.cc/paper_files/paper/2026/hash/6c9e01d6cefbbf4cdd265032550e767f-Abstract-Conference.html",
        },
        {
            "id": "08",
            "date": "2026.06",
            "region": "国内",
            "institution": "杭州电子科技大学等",
            "authors": "Xiaoxing You 等",
            "name": "Chain-of-Events",
            "domain": "视频与文字多模态摘要",
            "task": "视频与文字多模态摘要",
            "methodTypes": ["模型调用／推理流程", "算法组件"],
            "method": "先把文字拆成子事件再把视频片段对齐到对应事件免训练生成摘要，减少画面与叙述对不上的问题。",
            "reason": "作者明确为免训练流程：用现成多模态模型推理并结合少量示例控制风格，不属于参数微调。",
            "venue": "CVPR 2026",
            "venueTier": "CCF-A 顶会",
            "url": "https://openaccess.thecvf.com/content/CVPR2026/html/You_Cut_to_the_Chase_Training-free_Multimodal_Summarization_via_Chain-of-Events_CVPR_2026_paper.html",
        },
        {
            "id": "09",
            "date": "2026.07",
            "region": "国外",
            "institution": "美国 · 加州大学圣克鲁兹分校",
            "authors": "Sicong Huang 等",
            "name": "片段级反似然训练",
            "domain": "新闻与对话摘要去幻觉",
            "task": "新闻与对话摘要去幻觉",
            "methodTypes": ["模型微调"],
            "method": "让大模型标出摘要里没有原文依据的词段，再用片段级反似然损失 LoRA 微调，降低模型重复编造的概率。",
            "reason": "更新的是 Llama-2 的 LoRA 适配参数；反似然是针对错误词段的训练损失，不是强化学习奖励。",
            "venue": "TrustNLP @ ACL 2026",
            "venueTier": "CCF-A 顶会",
            "url": "https://aclanthology.org/2026.trustnlp-main.28/",
        },
        {
            "id": "10",
            "date": "2026.10",
            "region": "国内",
            "institution": "OPPO AI Center",
            "authors": "Xianpeng Zhang 等",
            "name": "MMLDSum-LLM",
            "domain": "长图文文档摘要",
            "task": "长图文文档摘要",
            "methodTypes": ["模型微调", "强化学习"],
            "method": "先加权微调模型聚焦关键图文，再用 GRPO 强化学习联合约束覆盖率与图文一致，减少长文摘要遗漏。",
            "reason": "两阶段都直接更新模型参数：加权 SFT 属于模型微调，GRPO 属于强化学习对齐。",
            "venue": "Findings of EMNLP 2026",
            "venueTier": "CCF-B / 高水平",
            "url": "https://aclanthology.org/2026.findings-emnlp.1987/",
        },
    ],
    "footerSynthesis": "国内外研究脉络小结：近两年大模型摘要呈现出“免训练图/事件检索流程”与“细粒度事实核验/强化学习对齐”两条主线；国内团队在多模态图检索与长图文对齐方面非常活跃，国外团队在长文分层修订、事实核验基准与幻觉抑制训练上积累深厚。",
    "footnote": "日期优先取正式发表月；预印本取首发月并注明版本。国内外按署名机构所在地划分。",
    "modelUsed": "示例模板（内置参考数据）",
    "isDemo": True,
}


def ensure_data_dir() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def normalize_base_url(raw_url: str) -> str:
    trimmed = str(raw_url or "").strip().rstrip("/")
    if not trimmed:
        return DEFAULT_CONFIG["baseUrl"]
    if trimmed.endswith("/v1"):
        return trimmed
    if re.search(r"/api/?$", trimmed, re.IGNORECASE):
        return re.sub(r"/api/?$", "/v1", trimmed, flags=re.IGNORECASE)
    return f"{trimmed}/v1"


def get_ollama_root_url(base_url: str) -> str:
    trimmed = str(base_url or "").strip().rstrip("/")
    trimmed = re.sub(r"/v1$", "", trimmed, flags=re.IGNORECASE)
    trimmed = re.sub(r"/api$", "", trimmed, flags=re.IGNORECASE)
    return trimmed


def load_config() -> dict[str, Any]:
    ensure_data_dir()
    if not CONFIG_PATH.exists():
        return save_config(DEFAULT_CONFIG)
    try:
        parsed = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        if not isinstance(parsed, dict):
            return dict(DEFAULT_CONFIG)
        merged = {**DEFAULT_CONFIG, **parsed}
        merged["baseUrl"] = normalize_base_url(merged.get("baseUrl") or DEFAULT_CONFIG["baseUrl"])
        return merged
    except Exception:
        return dict(DEFAULT_CONFIG)


def save_config(next_cfg: dict[str, Any]) -> dict[str, Any]:
    ensure_data_dir()
    current: dict[str, Any] = {}
    if CONFIG_PATH.exists():
        try:
            data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                current = data
        except Exception:
            current = {}

    merged = {**DEFAULT_CONFIG, **current, **(next_cfg or {})}
    base_url = normalize_base_url(
        next_cfg.get("baseUrl")
        if isinstance(next_cfg, dict) and next_cfg.get("baseUrl") is not None
        else current.get("baseUrl", DEFAULT_CONFIG["baseUrl"])
    )
    api_key = str(merged.get("apiKey") or "ollama").strip() or "ollama"
    model_id = str(merged.get("modelId") or DEFAULT_CONFIG["modelId"]).strip() or DEFAULT_CONFIG["modelId"]

    try:
        context_window = int(merged.get("contextWindow") or DEFAULT_CONFIG["contextWindow"])
    except (TypeError, ValueError):
        context_window = DEFAULT_CONFIG["contextWindow"]

    try:
        max_tokens = int(merged.get("maxTokens") or DEFAULT_CONFIG["maxTokens"])
    except (TypeError, ValueError):
        max_tokens = DEFAULT_CONFIG["maxTokens"]

    try:
        temperature = float(merged.get("temperature"))
    except (TypeError, ValueError):
        temperature = float(current.get("temperature", DEFAULT_CONFIG["temperature"]))

    result = {
        "providerName": str(merged.get("providerName") or "ollama"),
        "baseUrl": base_url,
        "modelId": model_id,
        "apiKey": api_key,
        "apiType": str(merged.get("apiType") or "openai-completions"),
        "contextWindow": max(1024, min(2000000, context_window)),
        "maxTokens": max(256, min(131072, max_tokens)),
        "temperature": max(0.0, min(2.0, temperature)),
    }
    CONFIG_PATH.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def load_history() -> list[dict[str, Any]]:
    ensure_data_dir()
    if not HISTORY_PATH.exists():
        return [DEMO_REPORT]
    try:
        parsed = json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
        if not isinstance(parsed, list) or len(parsed) == 0:
            return [DEMO_REPORT]
        return parsed
    except Exception:
        return [DEMO_REPORT]


def save_report_to_history(report: dict[str, Any]) -> list[dict[str, Any]]:
    ensure_data_dir()
    existing = [item for item in load_history() if item.get("id") != report.get("id")]
    updated = [report, *existing][:30]
    HISTORY_PATH.write_text(json.dumps(updated, ensure_ascii=False, indent=2), encoding="utf-8")
    return updated


def delete_report_from_history(report_id: str) -> list[dict[str, Any]]:
    ensure_data_dir()
    updated = [item for item in load_history() if item.get("id") != report_id]
    final_list = updated if updated else [DEMO_REPORT]
    HISTORY_PATH.write_text(json.dumps(final_list, ensure_ascii=False, indent=2), encoding="utf-8")
    return final_list


def save_introduction_to_report(report_id: str, introduction: dict[str, Any]) -> list[dict[str, Any]]:
    ensure_data_dir()
    items = load_history()
    for idx, item in enumerate(items):
        if item.get("id") == report_id:
            items[idx] = {**item, "introduction": introduction}
            HISTORY_PATH.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
            break
    return items
