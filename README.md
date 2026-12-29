# 学习通学习助手（chaoxing-auto-answer）

超星学习通「考试 / 作业 / 章节自测」页面的学习助手扩展（Chrome / Edge，Manifest V3，v2.2.1）。

- 每题右侧一块学习面板，五颗按钮：**AI答题**（给答案并自动点选页面选项，可一键「填入页面」）、**检查**（只查当前这道已做的题，标 ✓ / ✗ 并给原因）、**提供思路**（分步解题思路，逐步展开）、**生成例题**（同类型例题 + 答案，先算后答）、**笔记**（手写或 AI 整理，存本机）
- **自动解析**：勾选后，AI答题拿到答案的同时生成该题解析（Markdown + LaTeX 公式），显示在 AI 答案下方、右侧面板内（`cxzStudyExplain`，默认开）
- **自动选择正确选项**：AI答题后自动把答案点选到页面上（`cxzAutoSelect`，默认开）
- **自动清除已选的选项**：再作答前先取消页面上该题已选中的选项（多选逐个点掉；单选直接换选新项，`cxzAutoClear`，默认开）
- **进度显示**：答题时面板顶部与悬浮球徽标显示「已答 / 总数（百分比）」，结束自动复位
- **自动确认弹窗**：答完勾选自动提交后，点「提交 / 交卷」并自动点掉页面的确认弹窗（最多 3 轮，每轮 12 次 × 350ms 轮询）；确认弹窗在父页 / 子帧里也能找到
- **整套自动答题**在悬浮球面板（`Alt + A`）：纯 AI 作答 → AI 复核（复核与原答案不一致就用复核答案），带图题目把图片随题发给 AI，逐题填回；不再带题库 / 模式切换（2.2.0 移除）
- **章节自测**（课堂自测 / 章节测验，三层同源 iframe 内嵌）：`all_frames: true`，读题在题目所在 iframe 里跑，悬浮球与答题面板挂到顶层文档，避免被关在比视口高的 iframe 底部；顶层没有题时不再重复挂面板；提交 / 确认按钮会遍历所有同源 iframe 查找；提示 toast 也挂到顶层
- 读题复用 `content/extract.js`（支持公式 `$...$`、题干 / 选项带图）
- 页面动态加载的新题也会自动出现学习面板（MutationObserver 350ms 防抖）
- **JSON 回包宽松解析（2.2.1）**：模型把 LaTeX 的 `\(` `\)` `\[` `\]` 直接写进 JSON 字符串（非法转义）或一次吐多个 JSON 对象时，`extractJson` 会先按括号配平取每个顶层对象、再修非法转义 / 尾逗号 / 中文引号后重试 —— 「提供思路」等不会再把整段 JSON 原文显示出来。

## 安装

1. 解压 zip 到任意目录（或直接选解压好的 `chaoxing-auto-answer/`）
2. 打开 `chrome://extensions`（Edge 用 `edge://extensions`）→ 打开「开发者模式」→「加载已解压的扩展程序」→ 选这个目录
3. 点工具栏里的「学习通学习助手」图标：
   - AI 通道：选「河工大AI」填学号 + 统一身份密码（应用码留空即可），或选「OpenAI 兼容接口」填 baseUrl / model / apiKey → **保存** → **测试连接**
   - 页面开关：「自动显示悬浮球」「自动解析」「自动选择正确选项」「自动清除已选的选项」
4. 打开学习通考试 / 作业 / 章节自测页：每题右侧出现学习面板，点「AI答题」「检查」「提供思路」「生成例题」「笔记」即可
5. 悬浮球（✍）面板：「扫描题目」→「开始自动答题」→ 需要时点「提交试卷」（自动提交会连带确认弹窗）

## 文件

| 文件 | 作用 |
| --- | --- |
| `manifest.json` | MV3 清单（2.2.1，`all_frames: true`） |
| `background.js` | Service Worker：`CXZ_ANS_AI` 消息，抓图 → 分通道调 AI |
| `lib/answers.js` | 纯逻辑：答案形态 / AI 提示词（作答、复核）与回包解析（`tests/answers.test.js` 33 条） |
| `lib/study.js` | 纯逻辑：每题学习面板的提示词、AI 回包解析（答案 / 思路 / 例题 / 判对错 / 笔记）、作答读取与判对错（`tests/study.test.js` 97 条） |
| `lib/md.js` | 纯逻辑：Markdown 渲染 + 自写 TeX → MathML（不联网、不靠外部库；`tests/md.test.js` 55 条） |
| `lib/haut-ai.js` | 河工大AI CAS 登录 + SSE 对话 + 图片上传（`uploadImage`） |
| `content/extract.js` | 超星考试 / 作业页取题（公式转 `$...$`；跳过带 `data-cxz-ui` 的注入节点） |
| `content/solver.js` | 读题 → AI 作答 / 复核 → 填回页面（可先清除已选）→ 同轮生成解析 → 可选自动提交并确认弹窗（跨同源 iframe 找提交 / 确认按钮） |
| `content/study.js` | 每题学习面板：AI答题 / 检查 / 提供思路 / 生成例题 / 笔记（节点带 `data-cxz-ui`，不影响取题）；`setResult` 把解析渲染在 AI 答案下方 |
| `content/ui.js` | Shadow DOM 悬浮球 + 面板（宿主 id `__cxz_ans_host`，挂到顶层文档）；`setProgress` 进度条与徽标 |
| `content/main.js` | 入口：自动显示悬浮球 / `Alt+A` / 弹窗消息 / 面板挂载与动态刷新（无题子帧不挂） |
| `popup.html` `popup.js` | 工具栏弹窗：AI 通道、页面开关 |

## 测试

```
node tests/answers.test.js
node tests/study.test.js
node tests/md.test.js
```

纯逻辑 185 条（33 + 97 + 55）。全部不依赖 DOM / chrome / 网络（`mineFromDom` 用极简假元素对象验证）。

## 注意

- 「河工大AI」图片上传走 `https://chat.haut.edu.cn/api/files/upload`（Dify 文件接口），**协议按公开的 Dify 文件上传写法实现，尚未用真实图片实测**；如果上传失败，请换「OpenAI 兼容接口 + 视觉模型」。
- 自动提交会点页面上的「提交 / 交卷」按钮并自动点掉确认弹窗（最多 3 轮，每轮 12 次 × 350ms 轮询）；找不到确认弹窗时会在面板提示「请手动看一眼」。答题结果可在面板逐题核对。
- 笔记存在本机 `chrome.storage.local` 的 `cxzStudyNotes`（按题干归一后的 key 存，最多 4000 字/条）。
- 凭据只存本机 `chrome.storage.local`（`cxzAI` / `cxzHautState`），不上传任何服务器。
- 本项目仅供学习自动化脚本与协议研究使用，请遵守学校考试纪律。
