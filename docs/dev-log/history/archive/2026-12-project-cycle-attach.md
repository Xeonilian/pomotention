# 归档 · Project 周期 Attach / done·S / 窗口回顾（2026-12）

> 自 [`current.md`](../../current.md) 移出。用户可见发版见 CHANGELOG / `v0.7.4`。PR：[#155](https://github.com/Xeonilian/pomotention/pull/155) squash → `main`。同批另合 Mobile 横屏 [#154](https://github.com/Xeonilian/pomotention/pull/154)（见文末）。Chart 月尺度见 [`2026-12-chart-month-board.md`](./2026-12-chart-month-board.md)。

## 快照（归档时）

| 项 | 内容 |
|---|---|
| **主题** | 基于 Project 的周期：规则 Attach、日实例 ensure、done/S、Chart 窗口回顾 |
| **分支** | `pr/project-cycle` → `main`（#155） |
| **停在哪** | 数据收集侧 + Attach/回顾已合进 `main`；Chart **展示未合**：五行试版聚合大体可用，坏在展示与「Chart+日常+Project」合题，见 `current.md`。 |

## 这一关做了啥

1. **周期规则**：T/S、`repeatRule` 解析/命中/Next；Attach 面板（from/to/next、autosave、trash 空态）；写规则机 ensure 当日实例，经 sync 带走。
2. **状态**：Project `done`；S ensure + convert；smart-tag chip；冷启动先等首包下载再 ensure（已有 session 前台路径）。
3. **回顾**：`reviewStatsService`（总览 + 应到/实到/缺席）+ Chart 窗口回顾区（区间选择与跳转）。
4. **横切进本 PR**：打扰可选 `durationMinutes`；PWA soft refresh；boot 启动阶段条；guide（Attach / cycle / tags）；若干 sync 小修（ongoing 不盖 planner done 等）。

## 验收 / 已知取舍（合入时）

- 登录后 **background sync** 结束不强制再 ensure：依赖「写规则机已补条 + 同步下载」。
- Attach 内 T↔S 切换可再造当日实例：视为改主意/改错，用户自删。
- 双机同日偶发重复实例：同左，用户自删。

## 本关未做（留给后续）

- Chart 展示重构思（`dev` 试版聚合可参考；合题：Chart 目的 × 日常记录 × Project）
- 回顾块展示美化；内外打扰合并；打扰按时长汇总
- Search Attach 手测收尾；A 行「归属 vs 改规则」与 SearchView 对齐
- tag 显隐偶发；`ongoing` / `cancelled` 其它状态 UI

## 同批合入 · Mobile 横屏（#154）

| 项 | 内容 |
|---|---|
| **主题** | FAB 锁横屏、全屏番茄钟、周块横屏文字与拖拽热区 |
| **PR** | [#154](https://github.com/Xeonilian/pomotention/pull/154) squash → `main` |
| **范围** | 仅 mobile；与周期无关，拆刀先合 |
