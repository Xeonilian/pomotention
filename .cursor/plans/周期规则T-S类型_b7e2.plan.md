---
name: 周期规则 T/S 类型
overview: 规则可生成 Todo 或 Schedule；Info 行选类型+name+🍅/min；S 多一行时间/地点；补齐与回顾认两种 class。
todos:
  - id: schema
    content: RepeatRule kind/estPomoI/durationMin/time/location + 单测
    status: completed
  - id: ensure
    content: collectDue/ensureRepeat 按 kind 生成 T 或 S
    status: completed
  - id: review
    content: 回顾实到认根+T|S+done
    status: completed
  - id: ui
    content: AttachPanel Info 行 + Schedule 次行
    status: completed

isProject: false
---

# 提案 · 周期规则 Todo / Schedule 类型

## 1. 想解决的问题

周期补齐目前只生成 `class: T`。咨询等需要进日程（开始时间、时长、地点）的场景只能手改。T/S 本质只是有没有与他人约定钟点，规则层应能选类型并带上对应字段。

## 2. 项目大小

Small batch：接在本关 UI 打磨后，一块做完 schema + 表单 + 补齐 + 回顾口径。不新造云表。

## 3. 解决方案

**UI（Attach 规则表单）**

- Info 行：`popselect` Todo | Sche. + `name`（可选，空则实例用 P 标题）+ 右侧小格（Todo=`🍅` 1–5 → estPomoI；Schedule=`min` → durationMin）
- 仅 Schedule：下一行 = 开始时间 + 地点
- From/To/Next/Every 不变

**数据 → 生成**

- `kind?: "T"|"S"`（缺省 T）；T 写 `estPomoI`；S 写 `time`/`durationMin`/`location`
- 补齐：T → dueDate=当日 + estPomoI；S → dueRange=[当日+time, durationMin] + location
- 幂等：根 + class 匹配 kind + 主到期日=当日
- 回顾实到：根 + (T|S) + done（不区分 class）

## 4. 潜在的坑

| 风险 | 决定 |
| --- | --- |
| 旧规则无 kind | 当 T |
| name 空 | 实例 title = P 标题 |
| S 无 time | dueRange[0]=当日零点 |
| 改 kind 后旧实例 | 不改历史；只影响之后补齐 |

## 5. 不要做的功能

- 不在本刀做「归属 vs 改规则」语义拆分
- 不强制 name / estPomo / 时长必填
- 不回溯改已生成的历史实例 class
