# EasyExam

EasyExam 是一个纯前端选择题练习应用。无需构建或后端服务，可通过本地静态服务器或 GitHub Pages 使用。应用代码和部署入口位于 `docs/`。

## 功能

- 从 TXT、JSON 文件或粘贴文本导入题目
- 使用标准、序号、括号、英文和简洁中文预设解析文本，也可保存自定义解析格式
- 随机题目与选项、题目导航、计时、成绩统计和错题回顾
- 在浏览器本地创建题库、合并题目并追踪答题结果
- 配置 OpenAI 兼容 API，用于生成题目、流式解析和题目对话
- 自定义键盘快捷键，支持 KaTeX 数学公式
- 适配桌面和移动设备

## 快速开始

建议通过 HTTP 静态服务器运行，以确保浏览器 ES Modules 正常加载。

```bash
# Python
python -m http.server 8080 --directory docs
```

然后打开 <http://localhost:8080>。

也可以直接打开 `docs/index.html`；部分浏览器对 `file://` 下的模块加载有限制，因此遇到空白页面时请改用本地服务器。

## GitHub Pages 部署

1. 将仓库推送到 GitHub。
2. 打开仓库的 **Settings → Pages**。
3. 将发布来源设为 `main` 分支的 `/docs` 目录。
4. 等待部署完成后，从 Pages 页面提供的地址访问。

## 导入格式

### 标准格式

每题需要题干、至少两个选项和答案；解析可选。不同题目可以用 `---` 分隔。

```text
Q: HTTP 默认使用哪个端口？
A: 21
B: 80
C: 443
D: 8080
答案: B
解析: HTTP 默认端口为 80。
---
Q: 下列哪项是 JavaScript 框架？
A: Django
B: Laravel
C: Vue
D: Rails
答案: C
```

题干、选项和解析可跨多行书写；答案行使用 `答案:`、`Answer:` 等标记。

### 其他预设

- **序号格式**：题目以 `1.` 或 `1、` 开头，选项以 `A.`、`A、` 等开头。
- **括号格式**：题干以 `【题目】` 开头，选项如 `（A）`。
- **English Format**：使用 `Question:`、`Answer:`、`Explanation:`。
- **简洁中文**：题干不带标记，选项使用 `A、` 等格式。

选择文件导入时会依次尝试预设格式；粘贴导入时可手动选择解析格式。JSON 文件支持题目数组，或包含 `questions` 数组的对象。每道题至少要有 `question`、两个 `options` 和有效的 `answer`。

```json
[
  {
    "question": "HTTP 默认使用哪个端口？",
    "options": [
      { "letter": "A", "text": "21" },
      { "letter": "B", "text": "80" },
      { "letter": "C", "text": "443" },
      { "letter": "D", "text": "8080" }
    ],
    "answer": "B",
    "explanation": "HTTP 默认端口为 80。"
  }
]
```

## AI 配置

在设置中启用 AI 并填写 OpenAI 兼容接口的完整请求 URL、API Token 和模型名称。接口需允许浏览器跨域请求（CORS），并支持聊天补全格式；流式请求使用 SSE，兼容实现也可返回 NDJSON。

API Token 与题库等设置保存在当前浏览器的 `localStorage`。Token 仅经过可逆混淆，不是加密；请勿在共享设备或不可信环境中保存敏感凭据。清理浏览器站点数据会删除本地题库和设置，建议定期导出备份。

## 快捷键

答题页面启用快捷键后，默认按 `1` 至 `4` 选择 A 至 D，按 `←` / `→` 切换题目。快捷键可在设置中修改。

## 开发与测试

项目没有构建步骤，前端使用原生 JavaScript ES Modules。运行无第三方依赖的回归检查需要 Node.js 18 或更新版本：

```bash
npm test
```

核心实现位于 `docs/src/`：`core/` 包含解析、存储和数据处理；`features/` 包含答题、题库和 AI 流程；`utils/` 包含通用工具。静态页面与样式分别位于 `docs/index.html` 和 `docs/styles/`。

## 许可证

[MIT License](LICENSE) © guiheng123
