"""Project-specific Skill storage and CRUD operations under <project>/skills/*/SKILL.md."""

from __future__ import annotations

import re
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
SKILLS_DIR = ROOT_DIR / "skills"

CORE_SKILLS = {
    "literature-research",
    "imrad-introduction-writer",
    "academic-evidence-finder",
    "nature-academic-translator",
}

SKILL_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,63}$")
FRONTMATTER_RE = re.compile(r"^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)")


def validate_skill_name(name: str) -> str:
    cleaned = str(name or "").strip()
    if not SKILL_SLUG_RE.match(cleaned):
        raise ValueError("Skill 标识需为 2–64 位小写字母、数字、连字符(-)或下划线(_)，且以字母或数字开头。")
    return cleaned


def _resolve_skill_dir(name: str) -> Path:
    safe_name = validate_skill_name(name)
    skill_dir = (SKILLS_DIR / safe_name).resolve()
    skills_root = SKILLS_DIR.resolve()
    if skills_root not in skill_dir.parents:
        raise ValueError("非法的 Skill 路径。")
    return skill_dir


def parse_frontmatter(content: str) -> tuple[str, str]:
    """Return (name_from_fm, description_from_fm)."""
    match = FRONTMATTER_RE.match(content or "")
    if not match:
        return "", ""
    fm_block = match.group(1)
    name_m = re.search(r"^name:\s*(.+)$", fm_block, re.MULTILINE)
    desc_m = re.search(r"^description:\s*(.+)$", fm_block, re.MULTILINE)
    fm_name = name_m.group(1).strip().strip("\"'") if name_m else ""
    fm_desc = desc_m.group(1).strip().strip("\"'") if desc_m else ""
    return fm_name, fm_desc


def sync_frontmatter(name: str, content: str, description: str | None = None) -> str:
    """Ensure SKILL.md contains valid YAML frontmatter with name and description."""
    text = str(content or "").replace("\r\n", "\n").strip()
    match = FRONTMATTER_RE.match(text)
    if match:
        fm_lines = match.group(1).split("\n")
        body = text[match.end():].lstrip("\n")
        has_name = False
        has_desc = False
        updated_lines: list[str] = []
        for line in fm_lines:
            if re.match(r"^name:\s*", line):
                updated_lines.append(f"name: {name}")
                has_name = True
            elif re.match(r"^description:\s*", line):
                if description is not None and description.strip():
                    updated_lines.append(f"description: {description.strip()}")
                else:
                    updated_lines.append(line)
                has_desc = True
            else:
                updated_lines.append(line)
        if not has_name:
            updated_lines.insert(0, f"name: {name}")
        if not has_desc and description is not None and description.strip():
            updated_lines.append(f"description: {description.strip()}")
        header = "---\n" + "\n".join(updated_lines) + "\n---"
        return f"{header}\n\n{body}\n" if body else f"{header}\n"

    desc_line = (description or f"项目专用 Skill：{name}").strip()
    header = f"---\nname: {name}\ndescription: {desc_line}\n---"
    return f"{header}\n\n{text}\n" if text else f"{header}\n\n# {name}\n"


def _skill_record(skill_dir: Path) -> dict[str, Any]:
    skill_md = skill_dir / "SKILL.md"
    content = skill_md.read_text(encoding="utf-8") if skill_md.exists() else ""
    _, description = parse_frontmatter(content)
    stat = skill_md.stat() if skill_md.exists() else None
    updated_at = (
        datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
        if stat
        else None
    )
    name = skill_dir.name
    return {
        "name": name,
        "path": str(skill_md),
        "relativePath": f"skills/{name}/SKILL.md",
        "description": description,
        "content": content,
        "isCore": name in CORE_SKILLS,
        "updatedAt": updated_at,
        "size": stat.st_size if stat else 0,
    }


def list_skills() -> list[dict[str, Any]]:
    SKILLS_DIR.mkdir(parents=True, exist_ok=True)
    records: list[dict[str, Any]] = []
    for entry in sorted(SKILLS_DIR.iterdir(), key=lambda p: (p.name not in CORE_SKILLS, p.name)):
        if entry.is_dir() and (entry / "SKILL.md").exists():
            records.append(_skill_record(entry))
    return records


def get_skill(name: str) -> dict[str, Any] | None:
    skill_dir = _resolve_skill_dir(name)
    if not (skill_dir / "SKILL.md").exists():
        return None
    return _skill_record(skill_dir)


def create_skill(name: str, content: str, description: str | None = None) -> dict[str, Any]:
    safe_name = validate_skill_name(name)
    skill_dir = _resolve_skill_dir(safe_name)
    skill_md = skill_dir / "SKILL.md"
    if skill_md.exists():
        raise FileExistsError(f"Skill「{safe_name}」已存在，请直接编辑或换一个标识。")
    final_content = sync_frontmatter(safe_name, content, description)
    skill_dir.mkdir(parents=True, exist_ok=True)
    skill_md.write_text(final_content, encoding="utf-8")
    return _skill_record(skill_dir)


def update_skill(name: str, content: str, description: str | None = None) -> dict[str, Any]:
    safe_name = validate_skill_name(name)
    skill_dir = _resolve_skill_dir(safe_name)
    skill_md = skill_dir / "SKILL.md"
    if not skill_md.exists():
        raise FileNotFoundError(f"未找到 Skill「{safe_name}」。")
    if not str(content or "").strip():
        raise ValueError("Skill 内容不能为空。")
    final_content = sync_frontmatter(safe_name, content, description)
    skill_md.write_text(final_content, encoding="utf-8")
    return _skill_record(skill_dir)


def delete_skill(name: str) -> None:
    safe_name = validate_skill_name(name)
    if safe_name in CORE_SKILLS:
        raise PermissionError(f"「{safe_name}」为项目核心内置 Skill，支持修改内容但不可删除。")
    skill_dir = _resolve_skill_dir(safe_name)
    if not skill_dir.exists():
        raise FileNotFoundError(f"未找到 Skill「{safe_name}」。")
    shutil.rmtree(skill_dir)


def resolve_skill_paths(skill_names: list[str]) -> list[str]:
    paths: list[str] = []
    seen: set[str] = set()
    for name in skill_names:
        if not name or name in seen:
            continue
        try:
            skill_dir = _resolve_skill_dir(name)
        except ValueError:
            continue
        skill_md = skill_dir / "SKILL.md"
        if skill_md.exists():
            paths.append(str(skill_md))
            seen.add(name)
    return paths
