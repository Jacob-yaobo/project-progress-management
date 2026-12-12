# 协作流程

设计稿每定稿一版就记一个版本名，代码通过 Issue 和 PR 跟进这个版本，两边始终能对上。

1. 在 Claude Design 里一起改设计稿，定稿后记版本名，例如 `v0.2-timeline`。
2. 开一个 Issue（选“设计改动”模板），贴设计稿链接和版本名，写清楚改了什么。
3. 按 Issue 开功能分支实现，PR 里附改完后的截图，和设计稿并排对照。
4. 审核通过后合并到 `main`。
5. 攒够一批改动后发版本（见 README 的“发布”）。

## 规则

- 大的界面改动先在设计稿里做；间距、文字这类小调整直接改代码。
- 颜色只用 Obsidian 的主题变量（如 `--text-normal`、`--background-secondary`、`--interactive-accent`），保证跟随用户主题和深色模式。设计稿里的品牌色只作为强调色。
- 不使用只有桌面端才有的 API（Node、Electron），保证手机上能运行。
- 改界面不改数据格式。要改数据格式，单独开 Issue，附迁移方案，并更新 `docs/data-format.md` 的版本号。
- 提交前跑一遍 `npm run build`、`npm run lint` 和 `npm test`。
