# 协作流程

设计稿每定稿一版就记一个版本名，代码通过 Issue 和 PR 跟进这个版本，两边始终能对上。

1. 在 Claude Design 里一起改设计稿，定稿后记版本名，例如 `v0.2-timeline`。
2. 开一个 Issue（选“设计改动”模板），贴设计稿链接和版本名，写清楚改了什么。
3. 按 Issue 开功能分支实现，PR 里附改完后的截图，和设计稿并排对照。
4. 审核通过后合并到 `main`。
5. 合并后发内测版，试用没问题再发正式版（见下面的“测试和发布”）。

## 规则

- 大的界面改动先在设计稿里做；间距、文字这类小调整直接改代码。
- 颜色只用 Obsidian 的主题变量（如 `--text-normal`、`--background-secondary`、`--interactive-accent`），保证跟随用户主题和深色模式。设计稿里的品牌色只作为强调色。
- 不使用只有桌面端才有的 API（Node、Electron），保证手机上能运行。
- 改界面不改数据格式。要改数据格式，单独开 Issue，附迁移方案，并更新 `docs/data-format.md` 的版本号。
- 提交前跑一遍 `npm run build`、`npm run lint` 和 `npm test`。

- 界面文字中英文都要写（`src/i18n.ts`）。写进笔记的词也有中英两套，只在 `src/data/words.ts`、`progressLog.ts` 和 `problems.ts` 里转换，其他代码一律用中文值。

## 测试和发布

一个改动从开发到正式发布分三步：

1. **开发时**：跑自动测试，用虚构示例看界面。改动大的，用 `npm run build:trial -- 1` 做一个试用版，装进自己的 vault 试。
2. **内测版**：合并到 `main` 后，在 GitHub 的 Actions 页面选“发内测版 (beta)”，点 “Run workflow”。它自动排出版本号（例如 `0.22.0-beta.1`，再点一次就是 `beta.2`），标成 Pre-release，只有用 BRAT 且选“最新版”的人会收到。
3. **正式版**：内测几天没问题，选“发正式版 (release)”，点 “Run workflow”。它把内测的版本转正（`0.22.0-beta.2` → `0.22.0`），建好 Release，再更新 `main` 上的版本号。

- **PR 里不改版本号。** `manifest.json`、`versions.json` 和 `package.json` 里始终是最新的正式版，只由“发正式版”更新。上架后 Obsidian 按 `main` 上的 `manifest.json` 去找同名的 Release，提前改了版本号，用户就会更新失败。
- 内测版的版本号只写在 Release 的附件里，不提交到 `main`。
- 装了内测版的人要继续用 BRAT 更新：Obsidian 自己不会把 `0.22.0-beta.2` 升到 `0.22.0`。

## 版本号

插件版本号用“主.中.小”三段（语义化版本）。发版时的 `bump` 选项决定升哪一段：

| 改动 | 升哪一段 | `bump` | 例子 |
| --- | --- | --- | --- |
| 新增功能 | 中版本号，小版本号归零 | `auto`（内测）或 `minor` | 0.21.0 → 0.22.0 |
| 样式和设计调整、bug 修复、文案和翻译，不加新功能 | 小版本号 | `patch` | 0.21.0 → 0.21.1 |
| 正式版：手机和主题都实测稳定、准备上架社区目录时升一次 | 主版本号 | `major` | 0.x → 1.0.0 |
| 1.0.0 之后：数据格式改了、旧笔记需要迁移 | 主版本号 | `major` | 1.x → 2.0.0 |

- 上次正式版之后既有新功能又有设计调整，按新功能算，升中版本号。
- 只改文档、测试或 CI，不影响插件本身的，不用发版。
- 数据格式版本（见 `docs/data-format.md` 的标题）单独管理，只在笔记格式变化时升，和插件版本号无关。

## 本地开发

需要 Node.js 22.12 或更高版本。

```bash
npm install
npm run link:test-vault   # 把构建产物链接进 test-vault（只需一次）
npm run dev               # 监听源码，改动后自动重新构建
```

用 Obsidian 打开仓库里的 `test-vault/` 文件夹作为 vault，再安装 Hot-Reload 插件，改完代码视图会自动刷新。

| 命令 | 作用 |
| --- | --- |
| `npm run build` | 类型检查（TypeScript + Svelte）并生成生产版 `main.js` |
| `npm run build:trial -- 1` | 打包成独立 id 的试用版，放在 `trial/` |
| `npm run lint` | ESLint（含 Obsidian 官方规则） |
| `npm test` | 单元测试（vitest） |

```
src/
  main.ts            插件入口：注册视图、命令和设置页
  settings.ts        设置项与设置页
  i18n.ts            界面文字（中文和英文）
  data/              读写任务笔记（taskStore）、进度记录（progressLog）、笔记里的中英文用词（words）
  views/             Obsidian 视图（ItemView），挂载 Svelte 组件
  ui/                Svelte 界面组件
  ui/timeline/       时间线的日期、刻度和行排序（纯函数，有单元测试）
tests/               单元测试
docs/                上手指南、数据格式说明和截图
test-vault/          开发用的测试库
example-vault/       中文示例库；example-vault-en/ 是英文的。发正式版时打包成附件
```
