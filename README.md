# Project Progress

在 Obsidian 里用时间线管理项目进度的插件。每个任务就是 vault 里的一篇 Markdown 笔记，不开插件也能直接阅读和编辑。

> 当前状态：0.5.0。可以按日、周、月查看任务时间线，按一级任务或项目标签筛选；在插件里新建任务、添加分支、编辑和删除任务，设优先级、拖动排序，记录、修改和删除进度记录（可以记一段时间）。所有改动都直接写进任务笔记。手机和窄窗格会切换到紧凑布局。

## 安装（测试版，通过 BRAT）

1. 在 Obsidian 的“第三方插件”里关闭安全模式，安装并启用 **BRAT**。
2. 打开 BRAT 设置，点“Add Beta plugin”，填入本仓库地址 `Jacob-yaobo/project-progress-management`。
   仓库是私有的：需要在 BRAT 设置里填一个 GitHub token。用 fine-grained token，仓库选本仓库，权限里把 **Contents** 设为 Read-only；没开这一项，BRAT 会报 404。
3. 在“第三方插件”里启用 **Project Progress**。
4. 点左侧栏的甘特图图标，或用命令面板运行“Project Progress: 打开项目时间线”。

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
test-vault/          带示例任务的测试库
```

## 发布

推送一个和 `manifest.json` 版本号相同的 tag（不带 `v`，例如 `0.1.0`），GitHub Actions 会自动构建并创建 Release，附上 `main.js`、`manifest.json`、`styles.css`。BRAT 用户会自动收到更新。

```bash
npm version patch          # 例如 0.0.1 -> 0.0.2，会自动打 tag
git push --follow-tags
```

也可以不打 tag：在 GitHub 的 Actions 页面选 “Release Obsidian plugin”，点 “Run workflow”。它会按 `manifest.json` 里的版本号创建 tag 和 Release。

协作流程见 [CONTRIBUTING.md](CONTRIBUTING.md)。
