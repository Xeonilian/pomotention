---
name: Dev branch risk review
overview: 对照 main 评估当前 `dev` 的危险程度：整体为 S3 / C2 / UV1。最高风险是同步覆盖未同步本地数据、仓库里已没有可跑的回归单测，以及双机在同步窗口内各自补出同一条周期实例。
todos:
  - id: confirm-risk
    content: 用户确认风险结论与是否在开 PR 前做手测/本地测试
    status: pending
  - id: optional-sync-check
    content: 若确认：本机跑测试并核对同步覆盖路径
    status: pending
  - id: optional-manual
    content: 若确认：手测回顾隐藏、周期模板、标题序号、双端同步与双机补条
    status: pending
isProject: false
---

# Dev 改动危险程度评估

对照：`main` `44956765`（v0.7.5）→ `dev` `3d8f5a2f`（含 v0.7.6 CHANGELOG / 帮助 / 版本号）。按 [`docs/dev-log/ship/PR.md`](docs/dev-log/ship/PR.md) 应标 **`[S3 C2 UV1]`**。

**总评：中高。** 功能面大多是仪表盘与周期补条；真正能改用户数据的是同步合并、隐藏月回顾身份，以及双机各自补当日周期条。仓库已把 `src/__tests__/` 整目录 gitignore 并删掉，合进 `main` 后无法用仓库内测试锁住这些路径。

```mermaid
flowchart TD
  localEdit[本地未同步修改]
  incrDl[增量下载]
  cloudNewer{云端last_modified是否新于本机cloudModified}
  overwrite[整行套用云端]
  keepLocal[保留本地仅补空字段]
  localEdit --> incrDl --> cloudNewer
  cloudNewer -->|是或缺少cloudModified| overwrite
  cloudNewer -->|否| keepLocal
```

## 高风险

### 1. 同步：云端更新即可盖掉本地未同步行

涉及 [`src/services/sync/baseSyncService.ts`](src/services/sync/baseSyncService.ts)、[`todoSync.ts`](src/services/sync/todoSync.ts)、[`scheduleSync.ts`](src/services/sync/scheduleSync.ts)。

- 旧行为：增量且 `synced === false` 时跳过整行，保护本地修改。
- 新行为：只要 `!cloudModified` 或云端时间戳更大，就整行套云端。
- `!cloudModified` 把「从未记下云端版本」当成云端必胜。本地 `todoSync.test.ts` 里「未同步行只补空勾选/时间，不改标题」「保留本地未同步的修改」按新代码会失败。
- Activity / Project / Template 走 `BaseSyncService`，Todo / Schedule 同样放开。双端同时改同一条时，后同步的一端可能丢掉未上传内容。
- [`taskSync.ts`](src/services/sync/taskSync.ts) 仍是「未同步一律跳过」。Activity 已被云端盖掉、Task 正文仍留本地时，可能出现标题/正文分裂。月回顾正文在 Task 上，身份标题在 Activity 上。
- 云端删除仍保护未同步本地，这一条还在。

CHANGELOG 已写明这条修复，属于有意改合并契约，危险在于丢数据而不仅是显示错误。

### 2. 单测移出仓库，且部分本地用例已过期

提交 `ae74a85b` 把全部 `src/__tests__/` 从 git 删除并写入 [`.gitignore`](.gitignore)。PR 规范要求 S3 必须有单元/集成测试；现在只能靠本机。

本地仍有 `titleSerial.test.ts`、`todoSync.test.ts` 等，但至少标题序号用例还按旧签名写（`nextCountedTitle` 曾接收标题字符串数组，现在接收 `{id,value}[]`），不能当作与当前代码对齐的证据。本仓库也几乎没有 GitHub 测试 workflow。

未跑这些本地测试（本次只读评估）。合 PR 前若要降 C2，需要先在本机跑通并核对与现实现一致。

### 3. 双机同步窗口内各自补出同一条周期实例

周期补条只看本机 [`activityList`](src/services/project/ensureRepeatActivities.ts)。幂等键是 `projectId + 主到期日`，见 [`hasRepeatInstanceOn`](src/services/project/repeatRule.ts)。两台机器各自生成的实例 id 不同，同步后两条都会留下。

典型时序：

1. A 机打开或跨天，本地没有当日条，补出 `x1` 并上传。
2. B 机开始同步，但本机列表里还没有 A 的 `x1`。
3. B 在下载完成前（或两次同步之间）走本地补条，又生成一条自己的 `x1`。
4. 两边上传后，同一项目同一天出现两条 `x1`。

会踩中的入口：

- 跨天：[`unifiedDateService.ts`](src/services/data/unifiedDateService.ts) 先 `ensureRepeatActivities()`，再 `persistAndSyncAfterCrossDay()`。B 若一直开着过零点，会先按空表补条，再去拉 A 已上传的当日条。
- Attach 写回规则：[`ProjectAttachPanel.vue`](src/components/Project/ProjectAttachPanel.vue) 立刻本地补条，不等本轮下载。
- 冷启动主路径会先等首轮 sync 再补条；跳过 Syncing 等待时，补条仍挂在后台 sync 结束后。跨天与 Attach 路径没有这层保护。

标题带序号时更明显：两边都把当日条当成项目里第一条，[`countedTitleForProject`](src/services/project/titleSerial.ts) 都会保留种子标题，于是出现两条同名 `x1`，同步不会合并。v0.7.4 归档已写过「双机同日偶发重复实例，用户自删」；这一关加上序号后，重复条标题更容易撞成同一个号。

```mermaid
flowchart TD
  aOpen[A机补出x1并上传]
  bSync[B机开始同步]
  bEnsure[B机本地仍无当日条]
  bCreate[B机再补一条x1]
  cloudDup[云端留下两条同日实例]
  aOpen --> bSync --> bEnsure --> bCreate --> cloudDup
```

## 中风险

### 4. 隐藏月回顾身份靠标题约定

[`src/core/monthReview.ts`](src/core/monthReview.ts) 用 `month-review:YYYY-MM` 当隐藏 Activity。已过滤：Search 列表、ActivitySheet、智能归堆、任务追踪切页。回顾无 `dueDate`，一般进不了按到期入窗的图表统计。

残留：

- 过滤是白名单式散落，漏一处就会在首页/数据页露出机器标题。
- 旧版客户端不认识此前缀，双端升级不同步时旧端会当普通已完成 Task 显示。
- 两台设备各自为同一月建回顾，可能留下两条同标题隐藏 Activity；查找只取第一条。
- 用户若把普通任务标题改成该前缀，会被一并隐藏。

### 5. 同项目标题序号会改生成/复制标题

[`src/services/project/titleSerial.ts`](src/services/project/titleSerial.ts) 在周期补条、复制、周拖时运行。

- 正则较宽：`(1)`、`#5`、`-12`、`第3次` 都会命中。
- 只看最近 5 条带序号根活动的最大号 +1；更早的大号不参与，序号可能回退或撞号。
- 会改用户可见标题，属数据写入，但范围限于「有项目且源标题已带序号」。`current.md` 仍写周期模板正文、复制加号待手测。

### 6. 周期规则绑模板写入 Task 正文

[`ensureRepeatActivities.ts`](src/services/project/ensureRepeatActivities.ts) 把模板 `content` 原样写入 `task.description`，Activity 标题仍用规则名。模板若自带 `# 标题`，正文标题可能和活动名不一致。模板删除后回退 `# 规则名`，这条是安全的。`templateId` 存在已同步的 Project.description JSON 里，模板本身也走云同步，跨设备可用。

### 7. Chart 大改与 Project.description 扩展

[`ChartView.vue`](src/views/ChartView.vue) 拆出多列组件，行数变化大，属 UV1。`description` 新增 `progress`、`templateId`；旧客户端若整段重写 JSON，可能丢掉新键（与此前 `color` 同类）。解析仍要求 `start+freq`，单独 progress 不会被当成周期规则。

## 低风险

- Search UI 从 `searchUi` 迁到 `viewState`，有一次性拷贝；滚动/选中按设计不跨刷新。
- 月视图滚动、年圆点、表单 `id/name`、同日复制改开始钟点。
- 未提交文件只是版本号、CHANGELOG、帮助、`current.md`，不改运行逻辑。
- 完成状态覆盖 `delayed`：缩小误合并，风险低于第 1 条同步覆盖。

## CHANGELOG 与范围

[`CHANGELOG.md`](docs/dev-log/history/CHANGELOG.md) `v0.7.6` 覆盖了本关主功能，也写了「上一关」的切页记忆、长线点阵、月列表滚动（这些提交都还在 `main..dev`）。同步两条修复已写入。未写单测移出仓库，符合「内部事项可不进 CHANGELOG」。双机重复补条未写入 CHANGELOG。

`current.md` 进度已勾周期模板与标题序号，快照仍写「仍待手测」。

## 建议的发布前动作（需你确认后再做）

1. 本机跑 `pnpm test`，先修过期用例，至少覆盖：未同步 + 云端更新、未同步 + 缺少 `cloudModified`、标题序号新签名、月回顾过滤。
2. 手测双端同步：一端改标题未上传，另一端先上传更新，看本地是否被盖掉。
3. 手测双机周期：A 先补出当日 `x1`；B 在尚未拉到该条时跨天或写规则，看会不会再出一条同名 `x1`。
4. 手测：写当月回顾后首页/Search 不出现；绑模板生成正文；复制/周拖序号。
5. 开 PR 时标题带 `[S3 C2 UV1]`，Manual verification 写上同步、隐藏身份与双机补条。

本次只评估，不改代码、不提交。
