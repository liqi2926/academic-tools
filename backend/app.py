"""Flask backend application for Literature Timeline Tool (Pi Agent)."""

from __future__ import annotations

import json
import os
import queue
import re
import threading
import time
import unicodedata
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Generator
from urllib.parse import quote

import requests
from flask import Blueprint, Flask, Response, jsonify, request, send_from_directory, stream_with_context
from flask_cors import CORS

from .config_store import (
    activate_provider,
    build_chat_completions_url,
    create_provider,
    delete_provider,
    delete_report_from_history,
    get_ollama_root_url,
    is_provider_configured,
    list_providers,
    load_config,
    load_history,
    normalize_base_url,
    save_config,
    save_introduction_to_report,
    save_report_to_history,
    update_provider,
)
from .document_service import (
    export_document,
    parse_document,
    render_document,
    split_document_sentences,
)
from .exporter import generate_standalone_timeline_html
from .pi_runner import (
    is_pi_installed,
    project_paths,
    run_evidence_finder,
    run_introduction_generator,
    run_skill_research,
    search_single_document_sentence,
    translate_units_batch,
)
from .skills_store import (
    create_skill,
    delete_skill,
    get_skill,
    list_skills,
    update_skill,
)
from .translation_service import (
    export_translation_document,
    parse_translation_document,
    render_translation_pair,
)

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"
APP_BASE_PATH = str(os.environ.get("APP_BASE_PATH") or "").strip().strip("/")
URL_PREFIX = f"/{APP_BASE_PATH}" if APP_BASE_PATH else ""

MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
DOCUMENT_SESSION_TTL = 2 * 60 * 60  # 2 hours
UUID_RE = re.compile(r"^[a-f0-9-]{36}$", re.IGNORECASE)

_doc_sessions_lock = threading.Lock()
_doc_sessions: dict[str, dict[str, Any]] = {}

_trans_sessions_lock = threading.Lock()
_trans_sessions: dict[str, dict[str, Any]] = {}


def _prune_trans_sessions_locked() -> None:
    now = time.time()
    expired = [sid for sid, sess in _trans_sessions.items() if now - sess["createdAt"] > DOCUMENT_SESSION_TTL]
    for sid in expired:
        sess = _trans_sessions.pop(sid, None)
        if sess and sess.get("cancelEvent"):
            sess["cancelEvent"].set()
    while len(_trans_sessions) >= 20:
        oldest_id = next(iter(_trans_sessions))
        sess = _trans_sessions.pop(oldest_id, None)
        if sess and sess.get("cancelEvent"):
            sess["cancelEvent"].set()


def _get_trans_session(session_id: Any) -> dict[str, Any] | None:
    if not isinstance(session_id, str) or not UUID_RE.match(session_id):
        return None
    with _trans_sessions_lock:
        sess = _trans_sessions.get(session_id)
        if not sess or time.time() - sess["createdAt"] > DOCUMENT_SESSION_TTL:
            if sess:
                _trans_sessions.pop(session_id, None)
            return None
        return sess


def _store_trans_session(payload: dict[str, Any]) -> str:
    with _trans_sessions_lock:
        _prune_trans_sessions_locked()
        sid = str(uuid.uuid4())
        _trans_sessions[sid] = {**payload, "createdAt": time.time(), "cancelEvent": None}
        return sid


def _prune_sessions_locked() -> None:
    now = time.time()
    expired = [sid for sid, sess in _doc_sessions.items() if now - sess["createdAt"] > DOCUMENT_SESSION_TTL]
    for sid in expired:
        sess = _doc_sessions.pop(sid, None)
        if sess and sess.get("cancelEvent"):
            sess["cancelEvent"].set()
    while len(_doc_sessions) >= 20:
        oldest_id = next(iter(_doc_sessions))
        sess = _doc_sessions.pop(oldest_id, None)
        if sess and sess.get("cancelEvent"):
            sess["cancelEvent"].set()


def _get_doc_session(session_id: Any) -> dict[str, Any] | None:
    if not isinstance(session_id, str) or not UUID_RE.match(session_id):
        return None
    with _doc_sessions_lock:
        sess = _doc_sessions.get(session_id)
        if not sess or time.time() - sess["createdAt"] > DOCUMENT_SESSION_TTL:
            if sess:
                _doc_sessions.pop(session_id, None)
            return None
        return sess


def _store_doc_session(payload: dict[str, Any]) -> str:
    with _doc_sessions_lock:
        _prune_sessions_locked()
        sid = str(uuid.uuid4())
        _doc_sessions[sid] = {**payload, "createdAt": time.time(), "cancelEvent": None}
        return sid


def _sse_response(worker_fn: Callable[[Callable[[dict[str, Any]], None], threading.Event], None]) -> Response:
    ev_queue: queue.Queue[dict[str, Any] | None] = queue.Queue()
    cancel_event = threading.Event()

    def emit(event: dict[str, Any]) -> None:
        if not cancel_event.is_set():
            ev_queue.put(event)

    def runner() -> None:
        try:
            worker_fn(emit, cancel_event)
        except Exception as exc:
            msg = str(exc)
            if msg != "任务已取消" and not cancel_event.is_set():
                emit({"type": "error", "message": msg})
        finally:
            ev_queue.put(None)

    thread = threading.Thread(target=runner, daemon=True)
    thread.start()

    def generate() -> Generator[str, None, None]:
        try:
            while True:
                try:
                    item = ev_queue.get(timeout=15)
                except queue.Empty:
                    yield ": keep-alive\n\n"
                    continue
                if item is None:
                    break
                yield f"data: {json.dumps(item, ensure_ascii=False)}\n\n"
        except GeneratorExit:
            cancel_event.set()
            raise
        finally:
            cancel_event.set()

    return Response(
        stream_with_context(generate()),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


def create_app() -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = MAX_DOCUMENT_BYTES + 1024 * 1024
    CORS(app)

    bp = Blueprint("main", __name__, url_prefix=URL_PREFIX or None)

    @bp.get("/api/health")
    def api_health():
        skills = list_skills()
        return jsonify(
            {
                "ok": True,
                "time": datetime.now(timezone.utc).isoformat(),
                "basePath": URL_PREFIX,
                "piInstalled": is_pi_installed(),
                "piVersion": "0.73.1",
                "piHome": project_paths()["piHome"],
                "skillsCount": len(skills),
                "backend": "flask",
            }
        )

    # ==================== Configuration & Multi-Provider APIs ====================
    @bp.get("/api/config")
    def api_get_config():
        return jsonify({"ok": True, "config": load_config()})

    @bp.route("/api/config", methods=["POST", "PUT"])
    def api_save_config():
        try:
            saved = save_config(request.get_json(silent=True) or {})
            return jsonify({"ok": True, "config": saved})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @bp.get("/api/config/providers")
    def api_list_providers():
        return jsonify({"ok": True, **list_providers()})

    @bp.post("/api/config/providers")
    def api_create_provider():
        body = request.get_json(silent=True) or {}
        activate = bool(body.get("activate", True))
        try:
            provider, full_cfg = create_provider(body, activate=activate)
            return jsonify({"ok": True, "provider": provider, "config": full_cfg}), 201
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @bp.put("/api/config/providers/<provider_id>")
    def api_update_provider(provider_id: str):
        body = request.get_json(silent=True) or {}
        activate = body.get("activate")
        try:
            provider, full_cfg = update_provider(
                provider_id,
                body,
                activate=bool(activate) if activate is not None else None,
            )
            return jsonify({"ok": True, "provider": provider, "config": full_cfg})
        except KeyError as exc:
            return jsonify({"ok": False, "error": str(exc).strip("'")}), 404
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @bp.post("/api/config/providers/<provider_id>/activate")
    def api_activate_provider(provider_id: str):
        try:
            provider, full_cfg = activate_provider(provider_id)
            return jsonify({"ok": True, "provider": provider, "config": full_cfg})
        except KeyError as exc:
            return jsonify({"ok": False, "error": str(exc).strip("'")}), 404
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @bp.delete("/api/config/providers/<provider_id>")
    def api_delete_provider(provider_id: str):
        try:
            full_cfg = delete_provider(provider_id)
            return jsonify({"ok": True, "config": full_cfg})
        except KeyError as exc:
            return jsonify({"ok": False, "error": str(exc).strip("'")}), 404
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @bp.post("/api/config/models")
    def api_fetch_models():
        body = request.get_json(silent=True) or {}
        cfg = load_config()
        raw_base = str(body.get("baseUrl") or cfg.get("baseUrl") or "").strip()
        api_key = str(body.get("apiKey") or cfg.get("apiKey") or "ollama").strip()
        root_url = get_ollama_root_url(raw_base)
        v1_url = normalize_base_url(raw_base)

        models: list[dict[str, Any]] = []
        errors: list[str] = []

        def try_ollama_tags() -> None:
            try:
                resp = requests.get(f"{root_url}/api/tags", timeout=5)
                if resp.ok:
                    data = resp.json()
                    for m in data.get("models") or []:
                        mid = m.get("name") or m.get("model")
                        if mid:
                            size_val = m.get("size")
                            size_str = f"{size_val / 1e9:.1f} GB" if isinstance(size_val, (int, float)) else None
                            models.append({"id": mid, "size": size_str, "source": "ollama"})
                else:
                    errors.append(f"/api/tags HTTP {resp.status_code}")
            except Exception as exc:
                errors.append(f"/api/tags: {exc}")

        def try_openai_models() -> None:
            try:
                headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
                resp = requests.get(f"{v1_url}/models", headers=headers, timeout=8)
                if resp.ok:
                    data = resp.json()
                    for m in data.get("data") or []:
                        if m.get("id"):
                            models.append({"id": m["id"], "source": "openai-v1"})
                else:
                    errors.append(f"/models HTTP {resp.status_code}")
            except Exception as exc:
                errors.append(f"/models: {exc}")

        looks_like_ollama = any(token in raw_base.lower() for token in (":11434", "127.0.0.1", "localhost"))
        if looks_like_ollama:
            try_ollama_tags()
            if not models:
                try_openai_models()
        else:
            try_openai_models()
            if not models:
                try_ollama_tags()

        if models:
            return jsonify({"ok": True, "models": models, "normalizedBaseUrl": v1_url})
        return (
            jsonify(
                {
                    "ok": False,
                    "error": f"无法从 {v1_url} 获取模型列表，请检查服务地址、网络连通性与 API Key（部分云端接口不开放 /models 时可直接手动输入模型名称）。详情：{' | '.join(errors)}",
                    "normalizedBaseUrl": v1_url,
                }
            ),
            502,
        )

    def _extract_chat_reply(resp: requests.Response) -> str:
        content_type = (resp.headers.get("Content-Type") or "").lower()
        raw_text = (resp.text or "").strip()

        # Handle gateways that return SSE even when stream=False
        if "text/event-stream" in content_type or raw_text.startswith("data:"):
            chunks: list[str] = []
            reasoning_chunks: list[str] = []
            for line in raw_text.splitlines():
                line = line.strip()
                if not line.startswith("data:"):
                    continue
                payload_str = line[5:].strip()
                if not payload_str or payload_str == "[DONE]":
                    continue
                try:
                    ev = json.loads(payload_str)
                except Exception:
                    continue
                choice = (ev.get("choices") or [{}])[0] or {}
                delta = choice.get("delta") or choice.get("message") or {}
                if isinstance(delta.get("content"), str) and delta["content"]:
                    chunks.append(delta["content"])
                elif isinstance(delta.get("reasoning_content"), str) and delta["reasoning_content"]:
                    reasoning_chunks.append(delta["reasoning_content"])
            combined = "".join(chunks).strip() or "".join(reasoning_chunks).strip()
            return combined or "(流式响应成功)"

        data = resp.json()
        choice = (data.get("choices") or [{}])[0] or {}
        message = choice.get("message") or {}
        content = message.get("content")
        if isinstance(content, list):
            text_parts = [
                str(part.get("text") or "")
                for part in content
                if isinstance(part, dict) and part.get("text")
            ]
            content = "".join(text_parts)
        reply = str(content or "").strip()
        if not reply:
            reasoning = message.get("reasoning_content") or message.get("reasoning") or choice.get("text") or ""
            reply = str(reasoning).strip()[:120]
        return reply or "(空响应)"

    @bp.post("/api/config/test")
    def api_test_config():
        body = request.get_json(silent=True) or {}
        cfg = {**load_config(), **body}
        raw_base = str(cfg.get("baseUrl") or "").strip()
        model_id = str(cfg.get("modelId") or "").strip()
        if not raw_base or not model_id:
            return jsonify({"ok": False, "error": "请先填写完整的接口地址与模型名称。"}), 400
        v1_url = normalize_base_url(raw_base)
        chat_url = build_chat_completions_url(raw_base)
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {cfg.get('apiKey') or 'ollama'}",
        }
        payload: dict[str, Any] = {
            "model": model_id,
            "messages": [{"role": "user", "content": "Reply with OK only."}],
            "max_tokens": 64,
            "stream": False,
        }
        started_at = time.time()
        try:
            resp = requests.post(chat_url, headers=headers, json=payload, timeout=(10, 25))
            # Auto-retry with max_completion_tokens for newer OpenAI reasoning endpoints
            if resp.status_code == 400 and "max_completion_tokens" in (resp.text or ""):
                retry_payload = {k: v for k, v in payload.items() if k != "max_tokens"}
                retry_payload["max_completion_tokens"] = 64
                resp = requests.post(chat_url, headers=headers, json=retry_payload, timeout=(10, 25))

            latency_ms = int((time.time() - started_at) * 1000)
            if not resp.ok:
                return (
                    jsonify(
                        {
                            "ok": False,
                            "latencyMs": latency_ms,
                            "normalizedBaseUrl": v1_url,
                            "chatCompletionsUrl": chat_url,
                            "error": f"服务返回 HTTP {resp.status_code}：{resp.text[:260] or resp.reason}",
                        }
                    ),
                    502,
                )
            reply = _extract_chat_reply(resp)
            return jsonify(
                {
                    "ok": True,
                    "latencyMs": latency_ms,
                    "reply": reply,
                    "normalizedBaseUrl": v1_url,
                    "chatCompletionsUrl": chat_url,
                    "modelId": model_id,
                }
            )
        except Exception as exc:
            return (
                jsonify(
                    {
                        "ok": False,
                        "latencyMs": int((time.time() - started_at) * 1000),
                        "normalizedBaseUrl": v1_url,
                        "chatCompletionsUrl": chat_url,
                        "error": f"连接失败：{exc}",
                    }
                ),
                502,
            )

    # ==================== Project Skills CRUD APIs ====================
    @bp.get("/api/skills")
    def api_list_skills():
        return jsonify({"ok": True, "skills": list_skills(), "piInstalled": is_pi_installed()})

    @bp.get("/api/skills/introduction")
    def api_skill_intro_compat():
        skill = get_skill("imrad-introduction-writer")
        if not skill:
            return jsonify({"ok": False, "error": "未找到引言撰写 Skill。"}), 404
        return jsonify({"ok": True, "skill": skill})

    @bp.get("/api/skills/evidence-finder")
    def api_skill_evidence_compat():
        skill = get_skill("academic-evidence-finder")
        if not skill:
            return jsonify({"ok": False, "error": "未找到论据检索 Skill。"}), 404
        return jsonify({"ok": True, "skill": skill})

    @bp.get("/api/skills/<name>")
    def api_get_skill(name: str):
        try:
            skill = get_skill(name)
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400
        if not skill:
            return jsonify({"ok": False, "error": f"未找到 Skill「{name}」。"}), 404
        return jsonify({"ok": True, "skill": skill})

    @bp.post("/api/skills")
    def api_create_skill():
        body = request.get_json(silent=True) or {}
        try:
            created = create_skill(
                name=body.get("name", ""),
                content=body.get("content", ""),
                description=body.get("description"),
            )
            return jsonify({"ok": True, "skill": created}), 201
        except FileExistsError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 409
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @bp.put("/api/skills/<name>")
    def api_update_skill(name: str):
        body = request.get_json(silent=True) or {}
        try:
            updated = update_skill(
                name=name,
                content=body.get("content", ""),
                description=body.get("description"),
            )
            return jsonify({"ok": True, "skill": updated})
        except FileNotFoundError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 404
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @bp.delete("/api/skills/<name>")
    def api_delete_skill(name: str):
        try:
            delete_skill(name)
            return jsonify({"ok": True, "skills": list_skills()})
        except PermissionError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400
        except FileNotFoundError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 404
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    # ==================== History APIs ====================
    @bp.get("/api/history")
    def api_get_history():
        return jsonify({"ok": True, "history": load_history()})

    @bp.delete("/api/history/<report_id>")
    def api_delete_history(report_id: str):
        updated = delete_report_from_history(report_id)
        return jsonify({"ok": True, "history": updated})

    # ==================== Export Standalone HTML ====================
    @bp.post("/api/export/html")
    def api_export_html():
        body = request.get_json(silent=True) or {}
        report = body.get("report")
        if not isinstance(report, dict) or not isinstance(report.get("papers"), list):
            return jsonify({"ok": False, "error": "缺少有效的时间轴报告数据"}), 400
        html_text = generate_standalone_timeline_html(report)
        safe_name = re.sub(r'[\\/:*?"<>|]', "_", str(report.get("topic") or "文献研究时间轴"))[:40]
        encoded = quote(f"{safe_name}-时间轴.html")
        return Response(
            html_text,
            mimetype="text/html; charset=utf-8",
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded}"},
        )

    # ==================== Research SSE (Page 1) ====================
    @bp.post("/api/research")
    def api_research():
        body = request.get_json(silent=True) or {}
        topic = str(body.get("topic") or "").strip()
        if not topic:
            return jsonify({"ok": False, "error": "请输入研究主题"}), 400

        req_data = {
            "topic": topic,
            "targetCount": body.get("targetCount") or 10,
            "yearFrom": body.get("yearFrom"),
            "regionFocus": body.get("regionFocus") or "both",
            "qualityMode": body.get("qualityMode") or "high",
            "extraSkills": body.get("extraSkills") or [],
        }
        config = load_config()
        if not is_provider_configured(config):
            return jsonify({"ok": False, "error": "尚未配置模型供应商，请先前往「Pi Agent 配置」新增并启用一个供应商。"}), 400

        def worker(emit: Callable[[dict[str, Any]], None], cancel_event: threading.Event) -> None:
            try:
                report = run_skill_research(req_data, config, emit, cancel_event)
                save_report_to_history(report)
                emit({"type": "result", "report": report})
            except Exception as exc:
                msg = str(exc)
                if msg != "任务已取消":
                    emit({"type": "stage", "stage": "error", "message": msg})
                    emit({"type": "error", "message": msg})

        return _sse_response(worker)

    # ==================== IMRaD Introduction SSE ====================
    @bp.post("/api/introduction/generate")
    def api_generate_intro():
        body = request.get_json(silent=True) or {}
        report = body.get("report")
        if not isinstance(report, dict) or not report.get("papers"):
            return jsonify({"ok": False, "error": "当前时间轴缺少文献数据，无法生成引言"}), 400

        language = "en" if body.get("language") == "en" else "zh"
        venue_style = str(body.get("venueStyle") or "journal")
        citation_style = str(body.get("citationStyle") or "numeric")
        my_study_idea = str(body.get("myStudyIdea") or "").strip()
        config = load_config()
        if not is_provider_configured(config):
            return jsonify({"ok": False, "error": "尚未配置模型供应商，请先前往「Pi Agent 配置」新增并启用一个供应商。"}), 400

        def worker(emit: Callable[[dict[str, Any]], None], cancel_event: threading.Event) -> None:
            intro = run_introduction_generator(
                report=report,
                language=language,
                venue_style=venue_style,
                citation_style=citation_style,
                my_study_idea=my_study_idea,
                config=config,
                emit=emit,
                cancel_event=cancel_event,
            )
            emit({"type": "done", "introduction": intro})
            if report.get("id"):
                save_introduction_to_report(str(report["id"]), intro)

        return _sse_response(worker)

    # ==================== Standalone Evidence Finder SSE ====================
    @bp.post("/api/evidence/find")
    def api_evidence_find():
        body = request.get_json(silent=True) or {}
        claims = str(body.get("claims") or "").strip()
        if not claims:
            return jsonify({"ok": False, "error": "请输入需要查找证据的论点或段落"}), 400
        citation_style = str(body.get("citationStyle") or "author-year")
        config = load_config()
        if not is_provider_configured(config):
            return jsonify({"ok": False, "error": "尚未配置模型供应商，请先前往「Pi Agent 配置」新增并启用一个供应商。"}), 400

        def worker(emit: Callable[[dict[str, Any]], None], cancel_event: threading.Event) -> None:
            text = run_evidence_finder(
                claims=claims,
                citation_style=citation_style,
                config=config,
                emit=emit,
                cancel_event=cancel_event,
            )
            emit({"type": "done", "text": text})

        return _sse_response(worker)

    # ==================== Document Evidence Workspace (Page 2) ====================
    @bp.post("/api/documents/parse")
    def api_documents_parse():
        file = request.files.get("document")
        if not file or not file.filename:
            return jsonify({"ok": False, "error": "请上传 Markdown 或 Word（.docx）文件。"}), 400

        raw_name = file.filename.replace("\\", "/").split("/")[-1]
        file_name = unicodedata.normalize("NFC", raw_name)
        ext = Path(file_name).suffix.lower()
        if ext not in {".md", ".markdown", ".docx"}:
            return jsonify({"ok": False, "error": "仅支持 .md、.markdown 和 .docx 文件，不支持旧版 .doc。"}), 415

        data = file.read()
        if len(data) > MAX_DOCUMENT_BYTES:
            return jsonify({"ok": False, "error": "文件超过 10 MB 大小限制。"}), 413
        if not data:
            return jsonify({"ok": False, "error": "上传的文档为空。"}), 400

        try:
            doc_format = "docx" if ext == ".docx" else "markdown"
            parsed = parse_document(doc_format, data)
            if not parsed["paragraphs"]:
                raise ValueError("文档中没有可处理的段落内容。")
            sentences: list[dict[str, Any]] = []
            for para in parsed["paragraphs"]:
                sentences.extend(split_document_sentences(para))
            rendered = render_document(parsed["html"], sentences, [], interactive=True)
            session_id = _store_doc_session(
                {
                    "html": parsed["html"],
                    "format": doc_format,
                    "fileName": file_name,
                    "paragraphs": parsed["paragraphs"],
                    "sentences": sentences,
                    "results": [],
                }
            )
            return jsonify(
                {
                    "ok": True,
                    "sessionId": session_id,
                    "format": doc_format,
                    "fileName": file_name,
                    "html": rendered["html"],
                    "sentences": [s["id"] for s in sentences],
                    "warnings": parsed["warnings"],
                }
            )
        except Exception as exc:
            return jsonify({"ok": False, "error": f"无法解析文档：{exc}"}), 400

    @bp.post("/api/documents/search")
    def api_documents_search():
        body = request.get_json(silent=True) or {}
        session = _get_doc_session(body.get("sessionId"))
        if not session:
            return jsonify({"ok": False, "error": "文档会话已过期，请重新上传文档。"}), 404

        task_ids = body.get("taskIds")
        if not isinstance(task_ids, list) or not task_ids or len(task_ids) > 500 or any(not isinstance(i, str) for i in task_ids):
            return jsonify({"ok": False, "error": "请提交有效的论据任务（最多 500 条）。"}), 400

        requested_set = set(task_ids)
        validated_tasks = [s for s in session["sentences"] if s["id"] in requested_set]
        if len(validated_tasks) != len(requested_set):
            return jsonify({"ok": False, "error": "任务与文档原文不匹配，请重新选择句子。"}), 400

        if session.get("cancelEvent") is not None and not session["cancelEvent"].is_set():
            return jsonify({"ok": False, "error": "本篇文档正在检索，请等待当前任务结束。"}), 409

        guidance = str(body.get("guidance") or "")[:1000]
        config = load_config()
        if not is_provider_configured(config):
            return jsonify({"ok": False, "error": "尚未配置模型供应商，请先前往「Pi Agent 配置」新增并启用一个供应商。"}), 400

        def worker(emit: Callable[[dict[str, Any]], None], cancel_event: threading.Event) -> None:
            session["cancelEvent"] = cancel_event
            try:
                results_map = {r["taskId"]: r for r in session["results"]}
                total = len(validated_tasks)
                for idx, task in enumerate(validated_tasks, start=1):
                    if cancel_event.is_set():
                        raise RuntimeError("任务已取消")
                    emit({"type": "task_start", "taskId": task["id"], "index": idx, "total": total})
                    is_error = False
                    try:
                        found = search_single_document_sentence(
                            paragraphs=session["paragraphs"],
                            task=task,
                            guidance=guidance,
                            config=config,
                            emit=emit,
                            cancel_event=cancel_event,
                        )
                        raw_cites = (found.get("citations") or [])[:2]
                        clean_cites = []
                        for c in raw_cites:
                            if c.get("title") and c.get("year") and c.get("authors"):
                                url = str(c.get("url") or "")
                                clean_cites.append(
                                    {
                                        "title": str(c.get("title") or "")[:500],
                                        "year": re.sub(r"[^\d-]", "", str(c.get("year") or ""))[:9],
                                        "authors": str(c.get("authors") or "")[:600],
                                        "url": url[:2000] if re.match(r"^https?://", url, re.IGNORECASE) else "",
                                        "hitId": str(c.get("hitId") or "")[:30],
                                    }
                                )
                        result_obj = {
                            "taskId": task["id"],
                            "citations": clean_cites,
                            "note": str(found.get("note") or "")[:500],
                        }
                    except Exception as exc:
                        if cancel_event.is_set() or str(exc) == "任务已取消":
                            raise RuntimeError("任务已取消") from exc
                        is_error = True
                        result_obj = {
                            "taskId": task["id"],
                            "citations": [],
                            "note": f"检索失败：{exc}"[:500],
                        }

                    if cancel_event.is_set():
                        raise RuntimeError("任务已取消")

                    results_map[task["id"]] = result_obj
                    session["results"] = list(results_map.values())
                    rendered = render_document(session["html"], session["sentences"], session["results"], interactive=True)
                    emit(
                        {
                            "type": "task_done",
                            "taskId": task["id"],
                            "index": idx,
                            "total": total,
                            "result": result_obj,
                            "html": rendered["html"],
                            "references": rendered["references"],
                            "isError": is_error,
                        }
                    )
                emit({"type": "done", "results": session["results"]})
            finally:
                if session.get("cancelEvent") is cancel_event:
                    session["cancelEvent"] = None

        return _sse_response(worker)

    @bp.route("/api/documents/<session_id>", methods=["DELETE"])
    @bp.route("/api/documents/<session_id>/close", methods=["POST"])
    def api_documents_close(session_id: str):
        with _doc_sessions_lock:
            sess = _doc_sessions.pop(session_id, None)
        if not sess:
            return jsonify({"ok": False, "error": "文档会话已过期。"}), 404
        if sess.get("cancelEvent"):
            sess["cancelEvent"].set()
        return jsonify({"ok": True})

    @bp.post("/api/documents/export")
    def api_documents_export():
        body = request.get_json(silent=True) or {}
        session = _get_doc_session(body.get("sessionId"))
        if not session:
            return jsonify({"ok": False, "error": "文档会话已过期，请重新上传文档。"}), 400
        output = "markdown" if body.get("output") == "markdown" else "word"
        try:
            exported = export_document(
                session["format"],
                session["html"],
                session["sentences"],
                session["results"],
            )
            stem = Path(str(session.get("fileName") or "evidence-document")).stem
            base_name = re.sub(r'[\\/:*?"<>|]', "_", stem)[:80] or "evidence-document"
            if output == "markdown":
                encoded = quote(f"{base_name}-论据版.md")
                return Response(
                    exported["markdown"],
                    mimetype="text/markdown; charset=utf-8",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded}"},
                )
            encoded = quote(f"{base_name}-论据版.docx")
            return Response(
                exported["docx"],
                mimetype="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded}"},
            )
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    # ==================== Academic Translation (ZH -> EN, nature-skills) ====================
    @bp.post("/api/translate/parse")
    def api_translate_parse():
        file = request.files.get("document")
        if not file or not file.filename:
            return jsonify({"ok": False, "error": "请上传 Word（.docx）、Markdown（.md）或纯文本（.txt）稿件。"}), 400

        raw_name = file.filename.replace("\\", "/").split("/")[-1]
        file_name = unicodedata.normalize("NFC", raw_name)
        ext = Path(file_name).suffix.lower()
        if ext not in {".md", ".markdown", ".docx", ".txt"}:
            return jsonify({"ok": False, "error": "仅支持 .docx、.md、.markdown 和 .txt 文件，不支持旧版 .doc。"}), 415

        data = file.read()
        if len(data) > MAX_DOCUMENT_BYTES:
            return jsonify({"ok": False, "error": "文件超过 10 MB 大小限制。"}), 413
        if not data:
            return jsonify({"ok": False, "error": "上传的文档为空。"}), 400

        try:
            doc_format = "docx" if ext == ".docx" else ("txt" if ext == ".txt" else "markdown")
            parsed = parse_translation_document(doc_format, data)
            if not parsed["units"]:
                raise ValueError("文档中没有可翻译的正文或标题内容。")

            translations: dict[str, dict[str, Any]] = {}
            rendered = render_translation_pair(parsed["html"], parsed["units"], translations)
            session_id = _store_trans_session(
                {
                    "html": parsed["html"],
                    "format": doc_format,
                    "fileName": file_name,
                    "paragraphs": parsed["paragraphs"],
                    "units": parsed["units"],
                    "translations": translations,
                }
            )
            return jsonify(
                {
                    "ok": True,
                    "sessionId": session_id,
                    "format": doc_format,
                    "fileName": file_name,
                    "sourceHtml": rendered["sourceHtml"],
                    "targetHtml": rendered["targetHtml"],
                    "units": [
                        {
                            "id": u["id"],
                            "paragraphId": u["paragraphId"],
                            "kind": u["kind"],
                            "source": u["text"],
                            "translation": "",
                            "note": "",
                            "status": "pending",
                        }
                        for u in parsed["units"]
                    ],
                    "warnings": parsed["warnings"],
                }
            )
        except Exception as exc:
            return jsonify({"ok": False, "error": f"无法解析文档：{exc}"}), 400

    @bp.post("/api/translate/run")
    def api_translate_run():
        body = request.get_json(silent=True) or {}
        session = _get_trans_session(body.get("sessionId"))
        if not session:
            return jsonify({"ok": False, "error": "翻译会话已过期，请重新上传文档。"}), 404

        if session.get("cancelEvent") is not None and not session["cancelEvent"].is_set():
            return jsonify({"ok": False, "error": "当前稿件正在翻译中，请等待完成或先停止当前任务。"}), 409

        requested_ids = body.get("unitIds")
        all_units = session["units"]
        if isinstance(requested_ids, list) and requested_ids:
            req_set = set(str(i) for i in requested_ids)
            target_units = [u for u in all_units if u["id"] in req_set]
        else:
            only_pending = bool(body.get("onlyPending", False))
            if only_pending:
                target_units = [
                    u for u in all_units
                    if not (session["translations"].get(u["id"]) or {}).get("translation")
                ]
            else:
                target_units = list(all_units)

        if not target_units:
            return jsonify({"ok": False, "error": "没有需要翻译的句子。"}), 400

        journal_style = str(body.get("journalStyle") or "nature-bre")
        glossary = str(body.get("glossary") or "")[:2000]
        instructions = str(body.get("instructions") or "")[:1000]
        batch_size = max(1, min(8, int(body.get("batchSize") or 5)))
        config = load_config()
        if not is_provider_configured(config):
            return jsonify({"ok": False, "error": "尚未配置模型供应商，请先前往「Pi Agent 配置」新增并启用一个供应商。"}), 400
        para_map = {p["id"]: p["text"] for p in session["paragraphs"]}

        def worker(emit: Callable[[dict[str, Any]], None], cancel_event: threading.Event) -> None:
            session["cancelEvent"] = cancel_event
            try:
                total = len(target_units)
                done_count = 0
                emit({
                    "type": "stage",
                    "message": f"Pi Agent ({config['modelId']}) 已加载 nature-academic-translator Skill，准备翻译 {total} 句…",
                })

                for start in range(0, total, batch_size):
                    if cancel_event.is_set():
                        raise RuntimeError("任务已取消")
                    batch = target_units[start : start + batch_size]
                    batch_ids = [u["id"] for u in batch]

                    for uid in batch_ids:
                        existing = session["translations"].get(uid) or {}
                        session["translations"][uid] = {**existing, "status": "translating"}
                    pre_render = render_translation_pair(session["html"], all_units, session["translations"])
                    emit({
                        "type": "batch_start",
                        "unitIds": batch_ids,
                        "startIndex": start + 1,
                        "endIndex": min(start + len(batch), total),
                        "total": total,
                        "sourceHtml": pre_render["sourceHtml"],
                        "targetHtml": pre_render["targetHtml"],
                    })

                    try:
                        batch_map = translate_units_batch(
                            units_batch=batch,
                            paragraph_map=para_map,
                            journal_style=journal_style,
                            glossary=glossary,
                            instructions=instructions,
                            config=config,
                            emit=emit,
                            cancel_event=cancel_event,
                        )
                        batch_updates: list[dict[str, Any]] = []
                        for u in batch:
                            uid = u["id"]
                            if uid in batch_map:
                                session["translations"][uid] = {
                                    "translation": batch_map[uid]["translation"],
                                    "note": batch_map[uid]["note"],
                                    "status": "done",
                                }
                            else:
                                session["translations"][uid] = {
                                    "translation": "",
                                    "note": "本批次未返回该句译文，可点击单句重试。",
                                    "status": "error",
                                }
                            done_count += 1
                            batch_updates.append({"id": uid, **session["translations"][uid]})
                    except Exception as exc:
                        if cancel_event.is_set() or str(exc) == "任务已取消":
                            for uid in batch_ids:
                                prev = session["translations"].get(uid) or {}
                                session["translations"][uid] = {
                                    **prev,
                                    "status": "done" if prev.get("translation") else "pending",
                                }
                            raise RuntimeError("任务已取消") from exc
                        batch_updates = []
                        err_note = f"翻译失败：{exc}"[:300]
                        for u in batch:
                            uid = u["id"]
                            prev = session["translations"].get(uid) or {}
                            session["translations"][uid] = {
                                "translation": prev.get("translation") or "",
                                "note": err_note,
                                "status": "error",
                            }
                            done_count += 1
                            batch_updates.append({"id": uid, **session["translations"][uid]})

                    post_render = render_translation_pair(session["html"], all_units, session["translations"])
                    emit({
                        "type": "batch_done",
                        "updates": batch_updates,
                        "completed": done_count,
                        "total": total,
                        "sourceHtml": post_render["sourceHtml"],
                        "targetHtml": post_render["targetHtml"],
                    })

                emit({"type": "done", "completed": done_count, "total": total})
            finally:
                if session.get("cancelEvent") is cancel_event:
                    session["cancelEvent"] = None

        return _sse_response(worker)

    @bp.put("/api/translate/unit")
    def api_translate_update_unit():
        body = request.get_json(silent=True) or {}
        session = _get_trans_session(body.get("sessionId"))
        if not session:
            return jsonify({"ok": False, "error": "翻译会话已过期，请重新上传文档。"}), 404
        uid = str(body.get("unitId") or "").strip()
        if not any(u["id"] == uid for u in session["units"]):
            return jsonify({"ok": False, "error": "未找到对应的句子编号。"}), 404
        translation = str(body.get("translation") or "").strip()
        note = str(body.get("note") or (session["translations"].get(uid) or {}).get("note") or "").strip()[:300]
        session["translations"][uid] = {
            "translation": translation,
            "note": note,
            "status": "done" if translation else "pending",
        }
        rendered = render_translation_pair(session["html"], session["units"], session["translations"])
        return jsonify(
            {
                "ok": True,
                "unit": {"id": uid, **session["translations"][uid]},
                "sourceHtml": rendered["sourceHtml"],
                "targetHtml": rendered["targetHtml"],
            }
        )

    @bp.post("/api/translate/export")
    def api_translate_export():
        body = request.get_json(silent=True) or {}
        session = _get_trans_session(body.get("sessionId"))
        if not session:
            return jsonify({"ok": False, "error": "翻译会话已过期，请重新上传文档。"}), 400
        mode = "bilingual" if body.get("mode") == "bilingual" else "english"
        output = "markdown" if body.get("output") == "markdown" else "word"
        try:
            content, mimetype, suffix = export_translation_document(
                doc_html=session["html"],
                file_name=session["fileName"],
                units=session["units"],
                translations=session["translations"],
                mode=mode,
                output=output,
            )
            stem = Path(str(session.get("fileName") or "translated-manuscript")).stem
            base_name = re.sub(r'[\\/:*?"<>|]', "_", stem)[:80] or "translated-manuscript"
            encoded = quote(f"{base_name}-{suffix}")
            return Response(
                content,
                mimetype=mimetype,
                headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded}"},
            )
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @bp.route("/api/translate/<session_id>", methods=["DELETE"])
    @bp.route("/api/translate/<session_id>/close", methods=["POST"])
    def api_translate_close(session_id: str):
        with _trans_sessions_lock:
            sess = _trans_sessions.pop(session_id, None)
        if not sess:
            return jsonify({"ok": False, "error": "翻译会话已过期。"}), 404
        if sess.get("cancelEvent"):
            sess["cancelEvent"].set()
        return jsonify({"ok": True})

    # ==================== Frontend Static Serving (Vue dist) ====================
    @bp.route("/", defaults={"path": ""})
    @bp.route("/<path:path>")
    def serve_spa(path: str):
        if path.startswith("api/"):
            return jsonify({"ok": False, "error": "API route not found"}), 404
        if FRONTEND_DIST.exists():
            candidate = (FRONTEND_DIST / path).resolve()
            if path and FRONTEND_DIST.resolve() in candidate.parents and candidate.is_file():
                return send_from_directory(FRONTEND_DIST, path)
            index_file = FRONTEND_DIST / "index.html"
            if index_file.exists():
                return send_from_directory(FRONTEND_DIST, "index.html")
        return (
            "<h3>Frontend not built yet</h3><p>Run <code>npm run build</code> inside <code>frontend/</code>.</p>",
            503,
        )

    @app.errorhandler(413)
    def handle_too_large(_err):
        return jsonify({"ok": False, "error": "上传文件超过 10 MB 大小限制。"}), 413

    @app.errorhandler(404)
    def handle_not_found(_err):
        if "/api/" in request.path:
            return jsonify({"ok": False, "error": "请求的 API 接口不存在，请确认已重启最新后端服务。"}), 404
        return serve_spa("")

    @app.errorhandler(405)
    def handle_method_not_allowed(_err):
        if "/api/" in request.path:
            return jsonify({"ok": False, "error": "接口方法不允许（可能仍在运行旧版后端），请重启 start.bat 后重试。"}), 405
        return "Method Not Allowed", 405

    app.register_blueprint(bp)
    return app


app = create_app()


def main() -> None:
    port = int(os.environ.get("PORT") or 3456)
    public_url = f"http://localhost:{port}{URL_PREFIX or '/'}"
    print("\n================================================")
    print("  文献主题调研与时间轴可视化工具 (Flask + Vue)")
    print(f"  访问地址: {public_url}")
    if APP_BASE_PATH:
        print(f"  部署前缀: {URL_PREFIX}")
    print("================================================\n")
    app.run(host="0.0.0.0", port=port, threaded=True, debug=False)


if __name__ == "__main__":
    main()
