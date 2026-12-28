# 超星自动答题（chaoxing-auto-answer）

超星学习通「考试 / 作业」页面的自动答题扩展（Chrome / Edge，Manifest V3，v1.0.0）。

- 读题：复用 `content/extract.js`（与超星题目导出器同一套行规则，支持公式 `$...$`、题干 / 选项带图）
- 两种通道：**河工大AI**（学号 + 统一身份密码，走 CAS 协议登录换票，免 API Key）或 **OpenAI 兼容接口**（baseUrl + model + apiKey）
- 三种模式：**题库+AI复核** / **纯AI+AI复核** / **仅题库**
- 图片题：题干 / 选项里的 `img`（排除公式图、图标）按 `图1、图2…` 编号收集，随题面 `[图N]` 标记**一起发给 AI**（河工大AI 走文件上传 `upload_file_id`；OpenAI 兼容走 `image_url` data URL）
- 逐题填回页面（单选 / 多选 / 判断 / 填空 / 简答），面板里逐题显示答案、来源与是否已填
- 可选「答完所有题后自动点提交」（只点一次提交按钮，确认弹窗仍需你自己点）

## 安装

1. 解压 zip 到任意目录（或直接选解压好的 `chaoxing-auto-answer/`）
2. 打开 `chrome://extensions`（Edge 用 `edge://extensions`）→ 打开「开发者模式」→「加载已解压的扩展程序」→ 选这个目录
3. 点工具栏里的「超星自动答题」图标：
   - AI 通道：选「河工大AI」填学号 + 统一身份密码（应用码留空即可），或选「OpenAI 兼容接口」填 baseUrl / model / apiKey → **保存** → **测试连接**
   - 题库：可导入「超星题目导出器」导出的题库 JSON（可多个）
4. 打开超星考试 / 作业页，右下角出现悬浮球（✍）：点开，选模式 →「扫描题目」→「开始自动答题」→ 需要时点「提交试卷」
   - 面板开关：`Alt + A`，或弹窗里的「在超星页面打开 / 收起答题面板」

## 文件

| 文件 | 作用 |
| --- | --- |
| `manifest.json` | MV3 清单（1.0.0） |
| `background.js` | Service Worker：`CXZ_ANS_AI` 消息，抓图 → 分通道调 AI |
| `lib/answers.js` | 纯逻辑：题库匹配 / 答案形态 / AI 提示词与回包解析（`tests/answers.test.js` 34 条） |
| `lib/haut-ai.js` | 河工大AI CAS 登录 + SSE 对话 + 图片上传（`uploadImage`） |
| `content/extract.js` | 超星考试 / 作业页取题（公式转 `$...$`） |
| `content/solver.js` | 读题 → 题库匹配 → AI 作答 / 复核 → 填回页面 → 可选自动提交 |
| `content/ui.js` | Shadow DOM 悬浮球 + 答题面板（宿主 id `__cxz_ans_host`） |
| `content/main.js` | 入口：自动显示悬浮球 / `Alt+A` / 弹窗「打开面板」消息 |
| `popup.html` `popup.js` | 工具栏弹窗：AI 通道、题库导入、页面开关 |

## 测试

```
node tests/answers.test.js
```

纯逻辑 34 条（题型归一、题干归一、题库解析 / 匹配 / 答案形态、提示词、AI 回包解析）。图片收集 `collectImages()` 的 DOM 行为在 jsdom 里另测（题干图 / 选项图 / 公式图与图标过滤 / `[图N]` 标记）。

## 注意

- 「河工大AI」图片上传走 `https://chat.haut.edu.cn/api/files/upload`（Dify 文件接口），**协议按公开的 Dify 文件上传写法实现，尚未用真实图片实测**；如果上传失败，请换「OpenAI 兼容接口 + 视觉模型」。
- 自动提交只点页面上的「提交 / 交卷」按钮，不替你点确认弹窗；答题结果可在面板逐题核对。
- 凭据只存本机 `chrome.storage.local`（`cxzAI` / `cxzBanks` / `cxzHautState`），不上传任何服务器。
- 本项目仅供学习自动化脚本与协议研究使用，请遵守学校考试纪律。
