"""Persistent storage for Pi Agent configuration and timeline report history."""

from __future__ import annotations

import json
import re
import threading
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
CONFIG_PATH = DATA_DIR / "config.json"
HISTORY_PATH = DATA_DIR / "history.json"

_config_lock = threading.RLock()

DEFAULT_PROVIDER_ID = "default-ollama"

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
    """Normalize any OpenAI-compatible or full Chat Completions URL to its API base URL.

    Examples:
    - https://api.deepseek.com -> https://api.deepseek.com/v1
    - https://api.deepseek.com/v1/chat/completions -> https://api.deepseek.com/v1
    - https://example.com/custom/chat/completions -> https://example.com/custom
    - https://open.bigmodel.cn/api/paas/v4 -> https://open.bigmodel.cn/api/paas/v4
    - https://maas-api.ai-yuanjing.com/openapi/compatible-mode -> .../compatible-mode/v1
    """
    trimmed = str(raw_url or "").strip().rstrip("/")
    if not trimmed:
        return ""

    # Full Chat Completions endpoint pasted directly: strip /chat/completions and keep exact prefix
    if re.search(r"/chat/completions$", trimmed, re.IGNORECASE):
        return re.sub(r"/chat/completions$", "", trimmed, flags=re.IGNORECASE).rstrip("/")

    # Full /models endpoint pasted directly: strip /models and keep exact prefix
    if re.search(r"/models$", trimmed, re.IGNORECASE):
        return re.sub(r"/models$", "", trimmed, flags=re.IGNORECASE).rstrip("/")

    # Already ends with versioned or explicit OpenAI path (/v1, /v3, /v4, /v1beta, /openai)
    if re.search(r"/v\d+(?:alpha|beta)?$", trimmed, re.IGNORECASE):
        return trimmed
    if re.search(r"/openai$", trimmed, re.IGNORECASE):
        return trimmed

    # Ollama/legacy /api suffix -> /v1
    if re.search(r"/api$", trimmed, re.IGNORECASE):
        return re.sub(r"/api$", "/v1", trimmed, flags=re.IGNORECASE)

    # Compatible-mode root (e.g. DashScope / Yuanjing MaaS) -> append /v1
    if re.search(r"/compatible-mode$", trimmed, re.IGNORECASE):
        return f"{trimmed}/v1"

    # Bare origin (no path) -> append /v1; custom non-empty prefix -> append /v1 only if bare host
    parsed = urlparse(trimmed)
    if not parsed.path or parsed.path == "/":
        return f"{trimmed}/v1"
    return trimmed


def build_chat_completions_url(raw_url: str) -> str:
    base = normalize_base_url(raw_url)
    return f"{base}/chat/completions" if base else ""


def get_ollama_root_url(base_url: str) -> str:
    trimmed = normalize_base_url(base_url)
    trimmed = re.sub(r"/v1$", "", trimmed, flags=re.IGNORECASE)
    trimmed = re.sub(r"/api$", "", trimmed, flags=re.IGNORECASE)
    return trimmed


def _infer_provider_label(base_url: str, provider_name: str = "") -> str:
    lower_url = str(base_url or "").lower()
    if "127.0.0.1:11434" in lower_url or "localhost:11434" in lower_url:
        return "本机 Ollama"
    if ":11434" in lower_url:
        try:
            host = urlparse(base_url).hostname or ""
            return f"Ollama ({host})" if host else "局域网 Ollama"
        except Exception:
            return "局域网 Ollama"
    if "deepseek.com" in lower_url:
        return "DeepSeek"
    if "siliconflow" in lower_url:
        return "硅基流动 SiliconFlow"
    if "dashscope.aliyuncs.com" in lower_url:
        return "阿里百炼 DashScope"
    if "open.bigmodel.cn" in lower_url:
        return "智谱 GLM"
    if "volces.com" in lower_url:
        return "火山方舟 Ark"
    if "openrouter.ai" in lower_url:
        return "OpenRouter"
    if "api.openai.com" in lower_url:
        return "OpenAI"
    if provider_name and provider_name.strip().lower() not in {"", "ollama", "openai"}:
        return provider_name.strip()[:60]
    try:
        host = urlparse(base_url).hostname or ""
        if host:
            return host[:60]
    except Exception:
        pass
    return "默认供应商"


def _infer_provider_slug(name: str, base_url: str) -> str:
    lower_all = f"{name} {base_url}".lower()
    for key in ("ollama", "deepseek", "siliconflow", "dashscope", "openai", "openrouter", "bigmodel", "ark", "vllm"):
        if key in lower_all:
            return key
    cleaned = re.sub(r"[^a-z0-9_-]+", "-", name.strip().lower()).strip("-")
    return cleaned[:40] or "openai-compatible"


def _sanitize_provider(
    raw: dict[str, Any],
    fallback: dict[str, Any] | None = None,
    default_id: str | None = None,
) -> dict[str, Any]:
    fb = fallback or DEFAULT_CONFIG
    raw_dict = raw if isinstance(raw, dict) else {}

    raw_base = raw_dict.get("baseUrl") if raw_dict.get("baseUrl") is not None else fb.get("baseUrl", DEFAULT_CONFIG["baseUrl"])
    base_url = normalize_base_url(str(raw_base or "")) or DEFAULT_CONFIG["baseUrl"]

    model_id = str(
        raw_dict.get("modelId") if raw_dict.get("modelId") is not None else fb.get("modelId", DEFAULT_CONFIG["modelId"])
    ).strip() or DEFAULT_CONFIG["modelId"]

    raw_api_key = raw_dict.get("apiKey") if raw_dict.get("apiKey") is not None else fb.get("apiKey", "ollama")
    api_key = str(raw_api_key or "").strip() or "ollama"

    raw_name = raw_dict.get("name")
    if raw_name is None or not str(raw_name).strip():
        fallback_name = fb.get("name") if isinstance(fb, dict) else None
        name = str(fallback_name or "").strip() or _infer_provider_label(base_url, str(raw_dict.get("providerName") or fb.get("providerName") or ""))
    else:
        name = str(raw_name).strip()[:60]

    raw_provider_name = raw_dict.get("providerName")
    if raw_provider_name is None or not str(raw_provider_name).strip():
        provider_name = _infer_provider_slug(name, base_url)
    else:
        provider_name = str(raw_provider_name).strip()[:60]

    raw_id = str(raw_dict.get("id") or default_id or fb.get("id") or "").strip()
    if not raw_id or not re.match(r"^[a-zA-Z0-9_-]{2,64}$", raw_id):
        raw_id = f"prov-{uuid.uuid4().hex[:8]}"

    try:
        context_window = int(raw_dict.get("contextWindow") if raw_dict.get("contextWindow") is not None else fb.get("contextWindow", DEFAULT_CONFIG["contextWindow"]))
    except (TypeError, ValueError):
        context_window = DEFAULT_CONFIG["contextWindow"]

    try:
        max_tokens = int(raw_dict.get("maxTokens") if raw_dict.get("maxTokens") is not None else fb.get("maxTokens", DEFAULT_CONFIG["maxTokens"]))
    except (TypeError, ValueError):
        max_tokens = DEFAULT_CONFIG["maxTokens"]

    try:
        raw_temp = raw_dict.get("temperature") if raw_dict.get("temperature") is not None else fb.get("temperature", DEFAULT_CONFIG["temperature"])
        temperature = float(raw_temp)
    except (TypeError, ValueError):
        temperature = float(DEFAULT_CONFIG["temperature"])

    return {
        "id": raw_id,
        "name": name,
        "providerName": provider_name,
        "baseUrl": base_url,
        "modelId": model_id,
        "apiKey": api_key,
        "apiType": str(raw_dict.get("apiType") or fb.get("apiType") or "openai-completions"),
        "contextWindow": max(1024, min(2000000, context_window)),
        "maxTokens": max(256, min(131072, max_tokens)),
        "temperature": max(0.0, min(2.0, round(temperature, 4))),
    }


def _build_full_config(
    providers: list[dict[str, Any]],
    active_provider_id: str | None,
    *,
    allow_empty: bool = False,
) -> dict[str, Any]:
    deduped: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for item in providers:
        clean = _sanitize_provider(item)
        pid = clean["id"]
        while pid in seen_ids:
            pid = f"prov-{uuid.uuid4().hex[:8]}"
            clean["id"] = pid
        seen_ids.add(pid)
        deduped.append(clean)

    if not deduped:
        if allow_empty:
            return {
                "providerName": "",
                "baseUrl": "",
                "modelId": "",
                "apiKey": "",
                "apiType": "openai-completions",
                "contextWindow": DEFAULT_CONFIG["contextWindow"],
                "maxTokens": DEFAULT_CONFIG["maxTokens"],
                "temperature": DEFAULT_CONFIG["temperature"],
                "activeProviderId": "",
                "activeProviderName": "",
                "providers": [],
            }
        deduped = [_sanitize_provider({**DEFAULT_CONFIG, "id": DEFAULT_PROVIDER_ID, "name": "本机 Ollama"}, default_id=DEFAULT_PROVIDER_ID)]

    active = next((p for p in deduped if p["id"] == active_provider_id), deduped[0])
    return {
        "providerName": active["providerName"],
        "baseUrl": active["baseUrl"],
        "modelId": active["modelId"],
        "apiKey": active["apiKey"],
        "apiType": active["apiType"],
        "contextWindow": active["contextWindow"],
        "maxTokens": active["maxTokens"],
        "temperature": active["temperature"],
        "activeProviderId": active["id"],
        "activeProviderName": active["name"],
        "providers": deduped,
    }


def is_provider_configured(cfg: dict[str, Any] | None) -> bool:
    if not isinstance(cfg, dict):
        return False
    return bool(str(cfg.get("baseUrl") or "").strip() and str(cfg.get("modelId") or "").strip())


def _write_config_locked(full_cfg: dict[str, Any]) -> dict[str, Any]:
    ensure_data_dir()
    CONFIG_PATH.write_text(json.dumps(full_cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    return full_cfg


def _read_normalized_locked() -> tuple[dict[str, Any], bool]:
    """Read config.json and normalize/migrate legacy single-provider format.

    Returns (normalized_config, needs_persist).
    """
    ensure_data_dir()
    if not CONFIG_PATH.exists():
        cfg = _build_full_config([], DEFAULT_PROVIDER_ID)
        return cfg, True
    try:
        parsed = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        if not isinstance(parsed, dict):
            return _build_full_config([], DEFAULT_PROVIDER_ID), True
    except Exception:
        return _build_full_config([], DEFAULT_PROVIDER_ID), True

    if "providers" in parsed and isinstance(parsed.get("providers"), list):
        raw_providers = parsed["providers"]
        if len(raw_providers) == 0:
            cfg = _build_full_config([], "", allow_empty=True)
            needs_persist = (
                parsed.get("activeProviderId") != ""
                or parsed.get("baseUrl") != ""
                or parsed.get("modelId") != ""
            )
            return cfg, needs_persist
        providers = [_sanitize_provider(p) for p in raw_providers if isinstance(p, dict)]
        if providers:
            active_id = str(parsed.get("activeProviderId") or "").strip() or providers[0]["id"]
            cfg = _build_full_config(providers, active_id)
            needs_persist = (
                parsed.get("activeProviderId") != cfg["activeProviderId"]
                or parsed.get("activeProviderName") != cfg["activeProviderName"]
                or parsed.get("baseUrl") != cfg["baseUrl"]
                or parsed.get("modelId") != cfg["modelId"]
            )
            return cfg, needs_persist
        return _build_full_config([], "", allow_empty=True), True

    # Legacy single-provider config.json -> migrate automatically into providers[0]
    migrated = _sanitize_provider(parsed, fallback=DEFAULT_CONFIG, default_id=DEFAULT_PROVIDER_ID)
    cfg = _build_full_config([migrated], migrated["id"])
    return cfg, True


def load_config() -> dict[str, Any]:
    with _config_lock:
        cfg, needs_persist = _read_normalized_locked()
        if needs_persist:
            _write_config_locked(cfg)
        return cfg


def list_providers() -> dict[str, Any]:
    cfg = load_config()
    return {
        "activeProviderId": cfg["activeProviderId"],
        "activeProviderName": cfg["activeProviderName"],
        "providers": cfg["providers"],
    }


def save_config(next_cfg: dict[str, Any]) -> dict[str, Any]:
    """Save config. Preserves multi-provider list when updating active provider fields."""
    with _config_lock:
        current, _ = _read_normalized_locked()
        payload = next_cfg if isinstance(next_cfg, dict) else {}

        if isinstance(payload.get("providers"), list) and len(payload["providers"]) > 0:
            providers = [_sanitize_provider(p) for p in payload["providers"] if isinstance(p, dict)]
            active_id = str(payload.get("activeProviderId") or current.get("activeProviderId") or "").strip()
            return _write_config_locked(_build_full_config(providers, active_id))

        target_id = str(payload.get("id") or payload.get("activeProviderId") or current["activeProviderId"]).strip()
        providers = [dict(p) for p in current["providers"]]
        matched_idx = next((idx for idx, p in enumerate(providers) if p["id"] == target_id), None)

        if matched_idx is not None:
            providers[matched_idx] = _sanitize_provider(payload, fallback=providers[matched_idx], default_id=providers[matched_idx]["id"])
            active_id = providers[matched_idx]["id"]
        else:
            created = _sanitize_provider(payload, fallback=DEFAULT_CONFIG)
            providers.append(created)
            active_id = created["id"]

        return _write_config_locked(_build_full_config(providers, active_id))


def create_provider(payload: dict[str, Any], activate: bool = True) -> tuple[dict[str, Any], dict[str, Any]]:
    if not isinstance(payload, dict):
        raise ValueError("供应商配置参数无效。")
    name = str(payload.get("name") or "").strip()
    base_url = str(payload.get("baseUrl") or "").strip()
    model_id = str(payload.get("modelId") or "").strip()
    if not name:
        raise ValueError("请填写供应商名称，例如“DeepSeek 官方”或“本地 Ollama”。")
    if not base_url:
        raise ValueError("请填写 OpenAI 兼容接口地址。")
    if not model_id:
        raise ValueError("请填写模型名称（Model ID）。")

    with _config_lock:
        current, _ = _read_normalized_locked()
        providers = [dict(p) for p in current["providers"]]
        new_id = f"prov-{uuid.uuid4().hex[:8]}"
        while any(p["id"] == new_id for p in providers):
            new_id = f"prov-{uuid.uuid4().hex[:8]}"

        created = _sanitize_provider({**payload, "id": new_id, "name": name}, fallback=DEFAULT_CONFIG, default_id=new_id)
        providers.append(created)
        next_active = created["id"] if (activate or not current["activeProviderId"]) else current["activeProviderId"]
        full_cfg = _write_config_locked(_build_full_config(providers, next_active))
        saved_item = next(p for p in full_cfg["providers"] if p["id"] == created["id"])
        return saved_item, full_cfg


def update_provider(
    provider_id: str,
    payload: dict[str, Any],
    activate: bool | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    if not isinstance(payload, dict):
        raise ValueError("供应商配置参数无效。")
    if "name" in payload and not str(payload.get("name") or "").strip():
        raise ValueError("供应商名称不能为空。")
    if "baseUrl" in payload and not str(payload.get("baseUrl") or "").strip():
        raise ValueError("服务地址不能为空。")
    if "modelId" in payload and not str(payload.get("modelId") or "").strip():
        raise ValueError("模型名称（Model ID）不能为空。")

    with _config_lock:
        current, _ = _read_normalized_locked()
        providers = [dict(p) for p in current["providers"]]
        idx = next((i for i, p in enumerate(providers) if p["id"] == provider_id), None)
        if idx is None:
            raise KeyError(f"未找到供应商配置（ID: {provider_id}）。")

        updated = _sanitize_provider(
            {**payload, "id": provider_id},
            fallback=providers[idx],
            default_id=provider_id,
        )
        providers[idx] = updated
        next_active = provider_id if activate is True else current["activeProviderId"]
        full_cfg = _write_config_locked(_build_full_config(providers, next_active))
        saved_item = next(p for p in full_cfg["providers"] if p["id"] == provider_id)
        return saved_item, full_cfg


def activate_provider(provider_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
    with _config_lock:
        current, _ = _read_normalized_locked()
        providers = [dict(p) for p in current["providers"]]
        target = next((p for p in providers if p["id"] == provider_id), None)
        if target is None:
            raise KeyError(f"未找到供应商配置（ID: {provider_id}）。")
        full_cfg = _write_config_locked(_build_full_config(providers, provider_id))
        active_item = next(p for p in full_cfg["providers"] if p["id"] == provider_id)
        return active_item, full_cfg


def delete_provider(provider_id: str) -> dict[str, Any]:
    with _config_lock:
        current, _ = _read_normalized_locked()
        providers = [dict(p) for p in current["providers"]]
        if not any(p["id"] == provider_id for p in providers):
            raise KeyError(f"未找到供应商配置（ID: {provider_id}）。")
        remaining = [p for p in providers if p["id"] != provider_id]
        if not remaining:
            return _write_config_locked(_build_full_config([], "", allow_empty=True))
        next_active = current["activeProviderId"]
        if next_active == provider_id:
            next_active = remaining[0]["id"]
        return _write_config_locked(_build_full_config(remaining, next_active))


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
