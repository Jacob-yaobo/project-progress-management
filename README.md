# Project Progress

Plan projects on a timeline in Obsidian. Each task is a plain Markdown note in your vault, with its dates, status and progress log stored in the note itself, so your data stays readable without the plugin. The interface follows Obsidian's language by default (Chinese when Obsidian is set to Chinese, English otherwise); you can also pick Chinese or English in the plugin settings. The values stored in notes (statuses, priorities, the `## 进度记录` heading) are the same in both, so a shared vault works for everyone.

- Day, week and month timeline with branches (subtasks), filtered by project
- A home page per project: its main lines and every log entry on one map, today at the top
- Problems and the ideas tried for them, each with how it ended and why
- Create, edit and delete tasks, and record progress, from the timeline
- Works on desktop and mobile, follows your theme and dark mode
- No network access, no telemetry: the plugin only works with notes in the task folder you choose

---

在 Obsidian 里用时间线管理项目进度的插件。每个任务就是 vault 里的一篇 Markdown 笔记，不开插件也能直接阅读和编辑。

> 当前状态：0.21.0。每个项目有自己的主页：主线从下往上长到今天，每条进度记录是一片叶子。进度记录可以是「问题」，在问题页面里写为它试过的 idea、每次尝试，以及采用或关闭的原因。界面整体现代化：无衬线字体、Obsidian 原生图标、单行任务和状态圆圈；顶栏集中了项目选择、刻度、筛选（隐藏已完成/已取消、只看受阻逾期或高优先级）；右侧面板可以拖动调宽；「动态」可以收起；优先级默认只给高优先级标红 ↑，可在设置里打开信号格标识。右侧面板改成「项目全貌」：点任何任务都显示它所在的整个项目，包括分支汇总进度和时间对比、受阻/临近截止/久未更新等需关注项、可展开的分支树，以及全项目没勾的待办；记录进度等操作收到面板底部，用弹窗完成。「最近更新」可以按日、按周查看进展，按一级任务分组，可以一键复制成 Markdown 周报。进度记录下面可以缩进写详细说明，在详情里点 ▸ 展开。不同项目下可以有同名的分支任务（分支笔记命名为“父任务名-分支名”）。每个一级任务一种颜色，分支自动取同色系；单击任务在右侧打开详情，时间线不离开屏幕（窄窗格和手机上从底部弹出）；进度记录可以加复选框当待办用。界面支持中文和英文，默认跟随 Obsidian 的语言，也可以在插件设置里手动选择。可以按日、周、月查看任务时间线，按一级任务或项目标签筛选；在插件里新建任务、添加分支、编辑和删除任务，设优先级、拖动排序，记录、修改和删除进度记录（可以记一段时间）。所有改动都直接写进任务笔记。手机和窄窗格会切换到紧凑布局。

## 安装（测试版，通过 BRAT）

1. 在 Obsidian 的“第三方插件”里关闭安全模式，安装并启用 **BRAT**。
2. 打开 BRAT 设置，点“Add Beta plugin”，填入本仓库地址 `Jacob-yaobo/project-progress-management`，版本选最新。不需要 GitHub token。
3. 在“第三方插件”里启用 **Project Progress**。
4. 点左侧栏的甘特图图标，或用命令面板运行“Project Progress: 打开项目时间线”。

BRAT 会自动检查更新，有新版本时会提示。

## 隐私

插件不联网，也不收集任何使用数据。它只读写你在设置里指定的任务文件夹（默认 `Projects/tasks/`）里的笔记；改任务名时，Obsidian 会按你的“自动更新内部链接”设置更新其他笔记里指向它的链接；删除任务时按 Obsidian 的回收站设置处理。

第一次用请看 [上手指南](docs/getting-started.md)。想先看效果，可以在 [Releases](https://github.com/Jacob-yaobo/project-progress-management/releases/latest) 下载示例库 `example-vault.zip`。

任务笔记默认放在 `Projects/tasks/`，可以在插件设置里修改。笔记格式见 [docs/data-format.md](docs/data-format.md)。

## 开发

需要 Node.js 22 或更高版本（测试工具 vitest 和 jsdom 不再支持 Node 20）。

```bash
npm install
npm run link:test-vault   # 把构建产物链接进 test-vault（只需一次）
npm run dev               # 监听源码，改动后自动重新构建
```

用 Obsidian 打开仓库里的 `test-vault/` 文件夹作为 vault，再安装 Hot-Reload 插件，改完代码视图会自动刷新。

其他命令：

| 命令 | 作用 |
| --- | --- |
| `npm run build` | 类型检查（TypeScript + Svelte）并生成生产版 `main.js` |
| `npm run lint` | ESLint（含 Obsidian 官方规则） |
| `npm test` | 单元测试（vitest），覆盖进度记录解析等不依赖 Obsidian 的逻辑 |
| `npm version patch` | 版本号加一，同步 `manifest.json` 和 `versions.json` |

目录结构：

```
src/
  main.ts            插件入口：注册视图、命令和设置页
  settings.ts        设置项与设置页
  data/              读写 vault 里的任务笔记（taskStore）、进度记录解析（progressLog）
  views/             Obsidian 视图（ItemView），挂载 Svelte 组件
  ui/                Svelte 界面组件，对应设计稿的各个页面
  ui/timeline/       时间线的日期、刻度和行排序（纯函数，有单元测试）
tests/               单元测试
docs/data-format.md  数据格式说明，设计和代码共同的依据
test-vault/          开发用的测试库
example-vault/       给新用户的示例库，发版时打包成 example-vault.zip
```

## 发布

推送一个和 `manifest.json` 版本号相同的 tag（不带 `v`，例如 `0.1.0`），GitHub Actions 会自动构建并创建 Release，附上 `main.js`、`manifest.json`、`styles.css`。BRAT 用户会自动收到更新。

```bash
npm version patch          # 例如 0.0.1 -> 0.0.2，会自动打 tag
git push --follow-tags
```

也可以不打 tag：在 GitHub 的 Actions 页面选 “Release Obsidian plugin”，点 “Run workflow”。它会按 `manifest.json` 里的版本号创建 tag 和 Release。

协作流程见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 贡献者

- [Jacob-yaobo](https://github.com/Jacob-yaobo)：作者
- [zhangjueyazhang](https://github.com/zhangjueyazhang)：界面设计

## 许可证

[MIT](LICENSE)
