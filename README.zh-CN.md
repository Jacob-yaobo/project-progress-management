# Research Trail

[English](README.md)

在时间线上管理长期课题：每一部分卡在哪里、试过什么、为什么这样选。每个任务就是 vault 里的一篇 Markdown 笔记，不开插件也能直接阅读和编辑。

![时间线、分支和右侧的项目全貌](docs/images/zh-timeline.png)

## 能做什么

- **时间线**：按日、周、月看所有项目。条形表示哪段时间推进过、停了多久、哪里受阻。
- **分支**：任务可以拆成分支，分支还能再拆。完成多少由分支自动数出来，不用手填百分比。
- **计划**：每个项目和分支要做什么、目标是什么。完成一项点一下，它就成了当天的进展，说明一起带过去。
- **进度记录**：一条一行，写日期和做了什么，可以加详细说明。
- **项目主页**：一页看清一个项目怎么走到今天，今天在最上面。
- **问题和 idea**：记下遇到的问题、为它试过的 idea，以及每个 idea 采用或关闭的原因。
- **周报**：把一天或一周的进展复制成 Markdown，贴进周报或组会笔记。

电脑和手机都能用，跟随你的主题和深色模式，界面有中文和英文。

![计划页：每个分支的目标和待完成的事](docs/images/zh-plan.png)

![项目主页](docs/images/zh-home.png)

## 安装

插件还没有上架社区插件市场，现在通过 [BRAT](https://github.com/TfTHacker/obsidian42-brat) 安装：

1. 在 **设置 → 第三方插件** 里安装并启用 **BRAT**。
2. 打开 BRAT 设置，点 **Add beta plugin**，填入 `Jacob-yaobo/project-progress-management`。不需要 GitHub token。
3. 在 **第三方插件** 里启用这个插件，点左侧栏的图标打开时间线。

想先看效果，可以在 [Releases](https://github.com/Jacob-yaobo/project-progress-management/releases/latest) 下载示例库 `example-vault.zip`。

第一次用请看[上手指南](docs/getting-started.md)。笔记格式见 [docs/data-format.md](docs/data-format.md)。

## 隐私

插件不联网，也不收集任何数据。它只读写任务文件夹（默认 `Projects/tasks`）里的笔记。改任务名时，Obsidian 可能按你的链接设置更新其他笔记里指向它的链接。删除的任务进你在 Obsidian 里设置的回收站。点复制按钮时会写入剪贴板，插件从不读取剪贴板。

## 反馈

请在 [GitHub Issues](https://github.com/Jacob-yaobo/project-progress-management/issues) 里提，中英文都可以。想参与开发请看 [CONTRIBUTING.md](CONTRIBUTING.md)。

作者 [Jacob-yaobo](https://github.com/Jacob-yaobo)，界面设计 [zhangjueyazhang](https://github.com/zhangjueyazhang)。[MIT 许可证](LICENSE)。
