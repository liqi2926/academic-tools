# 文献主题调研与时间轴可视化工具 (Pi Agent)

基于项目本地安装的 Pi Agent CLI 构建的学术主题调研与时间轴可视化工具。Pi 版本锁定在项目 `package-lock.json` 中，启动时通过 Node.js 直接运行项目内 CLI，不搜索或复用系统全局 `pi` 命令。运行时配置与 session 数据隔离保存在项目 `.pi/runtime/` 下。

## 功能概览

- **主题调研与时间轴**
  - 输入研究主题与文献数量范围（默认 10 篇，支持 3–30 篇）、起始年份及国内外侧重。
  - 由本地 **Pi Agent CLI** 加载 `skills/literature-research/SKILL.md`，页面只收集参数并通过 Pi JSON event loop 显示执行过程。
  - Pi 根据 Skill 自主决定检索策略，使用项目 Extension 提供的 `academic_search`（OpenAlex、arXiv、Crossref）和 `submit_timeline` 工具。
  - 结构化报告经服务端校验后显示在时间轴，并支持筛选与导出。
  - 支持按地区（国内/国外）、方法类型、关键词实时筛选，支持一键导出**独立单文件 HTML 时间轴**、**Markdown 综述表格**和 **JSON**。

- **Pi Agent 多供应商配置与项目 Skill 管理（页头「Pi Agent 配置」）**
  - 支持保存多个模型供应商配置（本地 / 局域网 Ollama、DeepSeek、硅基流动、阿里百炼、OpenAI 等 OpenAI 兼容端点），支持新增、编辑、删除与一键切换当前启用的供应商，顶部状态栏亦可快速下拉切换。
  - 支持一键拉取服务可用模型列表（`/api/tags` 或 `/v1/models`），支持连通性与响应耗时测试，配置持久化保存至 `data/config.json`（兼容旧版单配置自动迁移）。
  - 新增**项目专用 Skill 管理**板块：可视化浏览、编辑内置核心 Skill，并支持自由新增、修改与删除项目自定义 Skill（保存于 `skills/<name>/SKILL.md`）。

- **论文论据检索**
  - 拖拽或上传 Markdown（`.md`、`.markdown`）与 Word（`.docx`）稿件，在浏览器中预览，文件大小上限为 10 MB。
  - 在纸张式预览中直接点击正文句子进行多选，再提交给 Pi Agent 调用 `academic-evidence-finder` 逐句检索。每句最多采用两条真实搜索结果，没有足够直接证据时不添加引用。
  - 文中使用 `[1]` 编号引用，悬停显示文献名称、年份与作者，文末列出去重后的完整参考文献；支持导出处理后的 `.docx` 或 `.md` 文件。
  - 原始文档仅保存在限时内存会话中，关闭页面会清理；不支持旧版 `.doc` 文件。
- **引言撰写**
  - 继续使用 `skills/imrad-introduction-writer/SKILL.md`，由项目 Pi CLI 执行并依据调研文献生成引言。

## 启动方式（Vue + Vite + Flask）

```bash
# 1. 安装项目内 Pi Agent CLI 依赖（首次）
npm ci

# 2. 构建 Vue + Vite 前端（首次或修改前端后）
cd frontend && npm install && npm run build && cd ..

# 3. 安装 Python Flask 后端依赖（如未安装）
pip install -r backend/requirements.txt

# 4. 启动 Flask 服务
python -m backend.app
```

前端开发热更新模式（需同时运行 Flask 后端）：
```bash
npm run dev:frontend
```

或直接双击项目目录下的 `start.bat`，然后在浏览器打开 `http://localhost:3456`。

需要 Node.js 20.6 或更新版本。Pi CLI 是项目级 npm 依赖；在 Windows/Linux 上分别运行 `npm ci`，不需要全局安装 `pi`。Pi 的本地隔离配置和临时 session 位置为 `.pi/runtime/`。

### 反向代理子路径部署

若通过 `/academic/` 等子路径提供服务，需在服务器设置 `APP_BASE_PATH=academic` 后重启应用。反向代理应将 `/academic/` 和 `/academic/*` 原样转发给应用（保留路径前缀），不要剥离前缀。应用随后会在该挂载点提供页面、静态资源与 API。

## 局域网 Ollama 开启跨机访问提示

在部署 Ollama 的电脑上设置环境变量并重启 Ollama：
- `OLLAMA_HOST=0.0.0.0:11434`
- 防火墙放行 TCP `11434` 端口
