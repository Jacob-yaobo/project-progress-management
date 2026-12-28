# Research Trail

[中文说明](README.zh-CN.md)

Keep track of long-running research on a timeline: what each part of a project is waiting for, what you tried, and why you chose what you chose. Every task is a plain Markdown note in your vault, so your record stays readable without the plugin.

![Timeline with a project, its branches and the project panel](docs/images/en-timeline.png)

## What it does

- **Timeline.** All your projects by day, week or month. Bars show when work moved, how long it has been quiet and what is blocked.
- **Branches.** Split a task into parts, and those into smaller ones. Progress is counted from finished branches, so there are no percentages to fill in.
- **Plan.** What each project and branch still has to do, and what it is aiming for. Finish an item with one click and it becomes that day's progress, notes included.
- **Progress log.** One line per entry: a date and what happened, with details if you need them.
- **Project home.** One page that shows how a project got to where it is, today at the top.
- **Problems and ideas.** Write down a problem, the ideas you tried for it, and how each ended and why.
- **Weekly summary.** Copy what happened in a day or week as Markdown, for a report or a meeting.

Works on desktop and mobile, follows your theme, in English and Chinese.

![Plan page with goals, open items and progress](docs/images/en-plan.png)

| Project home | A problem and the ideas tried for it |
| --- | --- |
| ![Project home page](docs/images/en-home.png) | ![Problem page with one closed idea and one being tried](docs/images/en-problem.png) |

## Install

The plugin is not in the community directory yet. Until then, install it with [BRAT](https://github.com/TfTHacker/obsidian42-brat):

1. Install and enable **BRAT** from **Settings → Community plugins**.
2. In the BRAT settings, choose **Add beta plugin** and enter `Jacob-yaobo/project-progress-management`.
3. Enable the plugin under **Community plugins**, then click its icon in the left ribbon.

To look around first, download `example-vault-en.zip` from the [latest release](https://github.com/Jacob-yaobo/project-progress-management/releases/latest) once it is there, or copy the [example-vault-en](example-vault-en) folder, and open it as a vault.

Next: the [getting started guide](docs/getting-started.en.md).

## Your notes

A task is a note in the tasks folder (`Projects/tasks` by default) that looks like this:

```markdown
---
type: task
title: Data collection
project: Sleep paper
parent: "[[Sleep and memory paper]]"
status: in progress
start: 2027-01-04
due: 2027-02-12
---
40 participants, two visits each.

## Progress log

- [ ] 2027-01-29 · Send the diary reminder to group B
- 2027-01-18 · Tried the sleep diary with 10 people
```

You can create and edit these by hand. New notes are written in your interface language, and notes in either language can sit side by side. The full format is in [docs/data-format.md](docs/data-format.md) (in Chinese).

## Privacy

The plugin makes no network requests and collects nothing. It reads and writes the notes in your tasks folder. When you rename a task, Obsidian may update links to it in other notes, following your own link setting. Deleted tasks go to the trash you chose in Obsidian. The copy buttons write to the clipboard when you click them; the plugin never reads it.

## Feedback

Please open an [issue](https://github.com/Jacob-yaobo/project-progress-management/issues), in English or Chinese. To work on the plugin, see [CONTRIBUTING.md](CONTRIBUTING.md) (in Chinese).

Made by [Jacob-yaobo](https://github.com/Jacob-yaobo), interface design by [zhangjueyazhang](https://github.com/zhangjueyazhang). [MIT license](LICENSE).
