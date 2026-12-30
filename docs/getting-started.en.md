# Getting started with Research Trail

[中文](getting-started.md)

Research Trail is an Obsidian plugin that tracks projects on a timeline. Every task is a Markdown note in your vault: dates and status are properties, and what you did goes in the note's progress log. You can read and edit these notes without the plugin.

## 1. Install

The plugin is not in the community directory yet. For now you install it with BRAT, a plugin for installing beta plugins.

1. In Obsidian, open **Settings → Community plugins** and turn off restricted mode.
2. Choose **Browse**, search for **BRAT**, then install and enable it.
3. Open **Settings → BRAT**, choose **Add beta plugin**, enter `Jacob-yaobo/project-progress-management` and pick the latest version.
4. Back in **Settings → Community plugins**, check that **Research Trail** is enabled.

BRAT updates the plugin when there is a new version. The steps on a phone are the same.

**Already using Project Progress?** The plugin is now called Research Trail, and Obsidian sees it as a new plugin. Switch in this order:

1. Check for updates in BRAT, so that it installs Research Trail.
2. Enable Research Trail in **Settings → Community plugins**. The first time it starts, it reads the settings of the old plugin.
3. Then disable and delete Project Progress, and open the timeline tab again.

Your task notes stay as they are. Hotkeys you set for the old plugin need to be set again.

## 2. Open it for the first time

Click the timeline icon in the left ribbon, or run **Research Trail: Open project timeline** from the command palette (`Cmd/Ctrl + P`).

The plugin reads the notes in `Projects/tasks` and its subfolders. To use another folder, change **Tasks folder** in **Settings → Research Trail**.

To see it with content first, open the [example vault](../example-vault-en) as a vault and install the plugin there.

## 3. The timeline

- **Top bar.** Pick all projects, one top-level task or a project tag. Switch between **Day**, **Week** and **Month**. **Today** scrolls back to today. **Filter** hides done or cancelled tasks, or shows only blocked, overdue or high-priority ones.
- **Rows.** The circle before a name is the task's own status: half-filled for in progress, ✓ for done, a red ! for blocked, a pause sign for paused, a dashed ring for not started, a crossed ring for cancelled. The ⓘ next to **Tasks** opens the legend.
- **Bars.** A bar runs from start to due date and only shows time. The dark part runs from the first to the last log entry. The dotted line runs from the last entry to today: how long the task has been quiet. Red stripes mean blocked, gray stripes paused. Dots are progress, and hollow dots are plan items: dashed when still to do, amber when overdue, red when blocked.
- **Branches.** Hover over a row and click **＋** at its end to add a branch. The arrow opens or closes branches; with Alt held, every level below too. The squares after a bar count finished branches at every level below.
- **Longer task names.** Drag the line to the right of the task names to widen that column; double-click it to reset. This works on a phone too.
- **Project panel.** Click a top-level task to see the whole project: how many branches are done, what needs attention, the branch tree, and the plan and progress of every branch. Click a branch to see only its own. Drag the divider to resize the panel.
- **Activity.** Below the timeline: recent entries, or those of one day or week, for all projects, grouped by project and branch. Only work that is done and says what it was: plan items, problems, records that only change the status and the notes the plugin leaves for a changed aim or a dropped problem are left out; the timeline shows those. The entry that finished a branch also says **Branch done**. The first day of the week is in the settings. You can copy a day or week as Markdown for a report.
- **Project home.** Click **Project home** in the panel, or the sprout icon at the end of a top-level row. Today is at the top and earlier days are below; each line is a branch and each leaf a log entry. Choose how much to show: **Titles**, **Main points** or **Everything**.
- **Problems and ideas.** When logging progress, set the type to **Problem**. It appears as a dark blue **?**; click it to open its page. There you can **Add idea**, **Log attempt** each time you try one, and **Settle** it as adopted or closed with the reason. The problem itself can be settled too.

## 4. The plan

Switch to **Plan** in the top bar, or click **Plan n** on a timeline row. The timeline holds what happened; the plan holds what is still to do.

- **By project or by date.** One card per project with all of its branches, or everything sorted into overdue, next 7 days, later and no date.
- **Goals.** Each project and branch can have a goal in one line and a day to reach it. Click **Set a goal**, or a goal to change it.
- **Add an item.** Click **＋** beside a branch and write one line; the date is optional. For notes, a status or the reason it is blocked, use **Add entry** at the top right.
- **Finish an item.** Click its circle. It becomes today's progress with its notes, and keeps the date it was planned for. You can undo this or edit the notes from the message at the bottom.
- **Somebody waits for it.** When you add or change an item, name who gets the result. Say whether they are stuck, and since when, or can still go on. These items are listed at the top of the plan for all projects, the longest standstill first, and the timeline tells you when someone is stuck. Once you hand it over it becomes today's progress and keeps how many days they waited.
- **Put it back.** Click the pencil on a progress entry and choose **Back to plan**.
- **Unfinished entries from before.** What you logged as in progress, blocked, not started or paused before this version is on the plan by itself, without a date. Your notes stay as they are until you act on an item; click its circle when it is done.
- **Status.** Not started, in progress or blocked. Blocked asks for the reason. The task's status follows; when everything planned is done, you decide whether to mark the task done.

## 5. Common tasks

| To… | Do this |
| --- | --- |
| Create a task | **New task** in the top bar |
| Split a task | **＋** at the end of its row, **Add branch** on the plan, or in the panel's **⋯** menu |
| Plan something, log progress or a problem | **Add entry** at the bottom of the panel or at the top right of the plan: pick the type and the task, and write one line |
| Edit or delete a task | The **⋯** menu of the panel, for the task you selected. Deleted notes go to your Obsidian trash |
| Copy a project as Markdown, or change its color | The **⋯** menu |

The task's status follows its plan and its progress, so you don't have to update it separately. Renaming a task renames its note and the notes of its branches.

## 6. What a task note looks like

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
Free text about the task. The plugin leaves it alone.

## Progress log

- [ ] 2027-01-29 · not started · Send the diary reminder to group B
- 2027-01-21 · blocked · Waiting for new wristbands
	- Ordered on Monday
- 2027-01-18 · Tried the sleep diary with 10 people
```

- `type: task` is required; other notes in the folder are ignored.
- `status` is `not started`, `in progress`, `paused`, `blocked`, `done` or `cancelled`. The timeline warns you about a word it does not know.
- Dates are written as `YYYY-MM-DD`. Leave out `due` for a task without an end.
- `parent` is optional: a link in quotes to the task this is a branch of.
- Log entries go under `## Progress log`, newest first: a date and what happened, separated by ` · `. Indented lines below an entry are its details. `- [ ]` makes it a plan item, which can do without a date.
- `priority` is optional: `high`, `medium` or `low`.

Notes can also be in Chinese (`status: 进行中`, `## 进度记录`), and both can sit in one vault. New top-level tasks are written in your interface language and branches in their parent's; existing notes keep their language.

## 7. Questions

**The timeline is empty.** Check that your notes are in the tasks folder and have `type: task`.

**A task says “Parent not found”.** Its `parent` link points to a note that was deleted or renamed. Edit the task and pick the parent again.

**Can several people share a vault?** Yes, with Obsidian Sync, iCloud, Git or similar. Everyone should use the same version of the plugin: versions before 0.22.0 cannot read notes written in English.

**Does the plugin send my data anywhere?** No. It makes no network requests.

**Something is wrong.** Please open an [issue](https://github.com/Jacob-yaobo/project-progress-management/issues).
