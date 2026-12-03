# 当前这一关

> **搞不清要干嘛、干到哪了 → 只看这个文件。**  
> 开新功能：填下面各节；收工：更新「停在哪」；做完：打勾后清空或归档到 [`history/archive/`](./history/archive/README.md)。

上一关：基于 Project 的周期改造——**数据收集侧已完成**（规则 / 补齐 / 回顾聚合 `computeReview`；顺带打扰 `durationMinutes` 录入）。提案母本：[`.cursor/plans/周期回顾母本_435557de.plan.md`](../../.cursor/plans/周期回顾母本_435557de.plan.md)。

---

## 快照

| 项         | 内容 |
| ---------- | ---- |
| **主题**   | Chart 页：统一月尺度指标行 |
| **分支**   | `dev` |
| **更新**   | 2026-12-03 |
| **停在哪** | 试版：左指标（番茄+生活+账本）右热力+月切换+项目回顾；请看空间与数据对否 |

---

## 这一关要干嘛（一句话）

Chart 页：热力可滚；共用月切换；番茄行（月总/总 + 趋势叠内外打扰）与精力/奖赏月均；左右半屏留回顾。无日均。

---

## 验收标准（3 条）

1. 一处按月切换；番茄/精力/奖赏同步变月；折线可看具体日。
2. 番茄左为 `月总/总`；打扰只上趋势图、不显示合计；精力/奖赏仅月均；无日均。
3. 左半指标、右半回顾；热力不吸顶。

---

## 分步（分块验收，过一块进下一块）

1. [x] 热力进统一滚动；去掉旧三卡 + 三独立 ChartWidget 日期条
2. [x] 父级单一月导航 + `dateRange` 下发五行
3. [x] `ChartMetricRow` + 按月 sum/avg/日均（日历天数）
4. [ ] 手测验收三条

提案：[`.cursor/plans/chart页重塑_a1b2.plan.md`](../../.cursor/plans/chart页重塑_a1b2.plan.md)；执行细化：[`.cursor/plans/chart_metric_rows_86dbb622.plan.md`](../../.cursor/plans/chart_metric_rows_86dbb622.plan.md)（若在本机 Cursor plans）

---

## 进度

- [x] **0.** 收窄范围：不做通用仪表盘引擎
- [x] **1.** 定缺图清单 + 布局意向（五指标行语义）
- [x] **2.** 布局改版（统一滚动 + 月导航 + 五行）
- [ ] **3.** 手测；回顾重做 / 打扰合并仍挂起

## 挂起（这次先不做）

- 通用划区域 / 自配变量 / 配置画布
- 回顾块重做与美化
- 内外打扰合并为一行
- 回顾/图表打扰按时长汇总（缺字段默认 5 min 场景未定）
- Project done Search Attach 手测
- A 行面板「归属 vs 改规则」语义对齐 SearchView
- tag 显隐偶发（待现象）
- `ongoing` / `cancelled` 其它状态 UI

## 归档

做完后把「快照 + 验收」复制到 CHANGELOG 或 PR，或移到 `history/archive/YYYY-MM-topic.md`。
