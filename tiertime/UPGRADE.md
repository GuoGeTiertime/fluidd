# Tiertime 合并 Fluidd 官方正式版

用户提出升级时，由维护助手核对版本、合并、解决冲突、测试并报告结果。用户只要求评估时，只做只读比较。未指定版本时，以 [Fluidd 官方 Releases](https://github.com/fluidd-core/fluidd/releases) 标为 Latest 的正式版为准，排除草稿、预发布和 RC。指定正式版时以指定标签为准。

## 分支和首次配置

| 名称 | 用途 |
| --- | --- |
| `origin` | [GuoGeTiertime/fluidd](https://github.com/GuoGeTiertime/fluidd) 维护仓库，保留为默认推送目标 |
| `upstream` | [fluidd-core/fluidd](https://github.com/fluidd-core/fluidd) 官方仓库，只用于获取和比对 |
| `tiertime` | 长期维护分支，跟踪 `origin/tiertime` |
| `upgrade-vX.Y.Z` | 从本次升级前的 `tiertime` 创建的本地测试分支，用实际版本号替换 `vX.Y.Z` |

首次升级前查看远端。若缺少 `upstream`，在 SourceTree 的「设置 → 远程仓库 → 添加」中填入 `upstream` 和 `https://github.com/fluidd-core/fluidd.git`，不勾选「默认远端」。若已有同名远端，先核对地址，避免覆盖其他配置。无需切换或更新本地 `master`、`develop`。

初始基线为 [v1.39.0](https://github.com/fluidd-core/fluidd/releases/tag/v1.39.0)（提交 `933b980e`）。首次记录流程时，`tiertime` 已在此基础上增加 131 个提交，最新为 `661951a2`。这是历史起点。每次升级都从当时的分支和官方标签重新核对。

## 在 SourceTree 中升级

1. **获取并核对版本。** 点「获取」，选择 `upstream` 并勾选「获取所有标签」，再获取 `origin`。也可选择「从全部远端获取更新」。在「标签」找到目标版本。用官方 Release 页面和远端核对该标签指向的提交。附注标签应比较解引用后的提交。若同名标签指向不同提交，先查清原因，不强制覆盖。
2. **保护已有工作。** 检查工作区、暂存区、未跟踪文件和本地与远端的差异。保留用户的未提交修改，必要时使用独立工作树。仅落后时先快进同步，分叉时先比较双方提交。记录升级前的提交号和上次已合入的正式版。目标提交已是 `tiertime` 的祖先时，报告已包含该版本，跳过重复合并。
3. **隔离升级。** 检出已核对的 `tiertime`，点「分支」，创建并检出 `upgrade-vX.Y.Z`。同名分支存在时先检查进度，保留已有工作。阅读两版之间的发布说明，重点检查依赖、Moonraker 接口、浏览器兼容性和迁移要求。
4. **合并指定标签。** 保持升级分支为当前分支。单击标签定位历史提交，选中该提交后点「合并」，确认目标是升级分支。保留官方提交历史，不直接拉取开发分支，不压缩合并或变基已发布的 `tiertime`。命令行操作可用 `git merge --no-ff --no-commit refs/tags/vX.Y.Z`，冲突处理和差异检查完成后用 `git commit -s` 提交。遵循 [项目提交约定](../AGENTS.md#git--contribution-policy)。
5. **逐项处理冲突。** 在「文件状态 → 解决冲突」中对照共同基线、当前分支和官方版本，保留官方修复及 Tiertime 行为。逐个检查后「标记为已解决」。避免整批选择“我的版本”或“他人版本”。将额外的兼容性修复按功能单独提交。

助手在合并前可用以下命令复核。将 `vX.Y.Z` 替换为目标标签，比较远端的 `^{}` 行与本地提交号。轻量标签直接比较标签行。最后一条返回 0 表示已包含目标提交，返回 1 表示尚未包含，其他错误需先排查。

```sh
git ls-remote --tags upstream 'refs/tags/vX.Y.Z' 'refs/tags/vX.Y.Z^{}'
git rev-parse 'refs/tags/vX.Y.Z^{commit}'
git merge-base --is-ancestor 'refs/tags/vX.Y.Z^{commit}' tiertime
```

## 合并后验证

即使 Git 自动合并成功，也要按[面板接入点清单](../src/views/tiertime/README.md#合并上游时)复查共享文件，另查 `src/init.ts` 的启动逻辑和本指南在 `AGENTS.md` 中的入口。尽量将定制留在 Tiertime 目录，减少对官方代码的改动。

按目标版 `package.json` 中的 `devEngines` 核对 Node 和 pnpm 版本，依赖变化或使用新工作树时按锁文件安装。优先在干净的工作树中检查，避免本地未跟踪的旧构建产物混入 lint。若只在排除这些目录后通过，记录排除范围和原因，保留原文件。以下命令适用于初始基线，后续以目标版脚本为准。

```sh
pnpm install --frozen-lockfile
pnpm run lint:check
pnpm run type-check
pnpm exec vitest run
pnpm run build
```

- 用模拟数据检查原版仪表盘、电脑和手机的 `/#/screen`、独立竖屏 `/tiertime-portrait.html`。检查导航、文件预览、维护、设置、网络权限、断连和重连。保留原版急停入口及 Tiertime 的终端显示规则。
- 覆盖不同机型、单喷头和双喷头，检查温度报警、供料、打印、暂停及恢复。单喷头模式忽略未使用的 T1，双喷头保留原保护。打印中可查看维护页，运动、校准及供料仍遵守联锁。
- 按[性能规范](../src/views/tiertime/PERFORMANCE.md)检查快速切页、温度与光电数据刷新、隐藏页订阅释放和 CPU。分别报告模拟结果、真机结果和未测项。真机部署、重启 Klipper 或操作打印机须有对应的任务授权。

## 合回、推送与回退

1. 测试失败时保留升级分支和诊断结果，暂不合回。尚未提交的合并可在确认没有需要保留的冲突处理后中止。需要继续开发时切回原分支。已发布的问题用可审查的修复或回退提交处理，保留共享历史。
2. 测试通过后，再次获取 `origin`，核对 `tiertime` 和 `origin/tiertime`。如果基线已前进，先把新提交整合到升级分支并重测。检出 `tiertime`，右键升级分支，选择「合并 … 至当前分支」。优先用 `git merge --ff-only upgrade-vX.Y.Z`，确保合回的正是验证过的提交。
3. 在本次任务授权推送时，仅推送 `tiertime` 到 `origin/tiertime`。不勾选「推送标签」和「强制推送」。从 GitHub 读回远端提交号，与本地核对，确认跟踪分支领先和落后均为 0。可分别用 `git ls-remote --refs origin refs/heads/tiertime`、`git rev-parse tiertime` 和 `git rev-list --left-right --count tiertime...origin/tiertime` 核对。未推送时明确标注仅本地完成。确认升级分支已合入且没有独立工作后再清理。
4. 每次报告旧版与新版、升级前后提交号、冲突处理、检查结果、未测风险及推送状态。另有安装包、设备部署或 Tiertime 发布标签要求时，按该次任务范围处理。
