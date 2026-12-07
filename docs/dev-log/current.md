# 当前这一关

> **搞不清要干嘛、干到哪了 → 只看这个文件。**  
> 开新功能：填下面各节；收工：更新「停在哪」；做完：打勾后清空或归档到 [`history/archive/`](./history/archive/README.md)。

上一关：Project 周期 Attach / done·S / 窗口回顾——**已合** [#155](https://github.com/Xeonilian/pomotention/pull/155)；Mobile 横屏 [#154](https://github.com/Xeonilian/pomotention/pull/154)。归档：[`history/archive/2026-12-project-cycle-attach.md`](./history/archive/2026-12-project-cycle-attach.md)。提案母本：[`.cursor/plans/周期回顾母本_435557de.plan.md`](../../.cursor/plans/周期回顾母本_435557de.plan.md)。

---

## 快照

| 项         | 内容 |
| ---------- | ---- |
| **主题**   | Chart：展示与产品目的重构思（数据聚拢可沿用） |
| **分支**   | `dev` |
| **更新**   | 2026-12-07 |
| **停在哪** | Chart：五行试版聚合可留，展示与「Chart+日常+Project」合题待 shaping。**旁路已推**：PWA（1）`pwaActiveAssetFingerprint` 本机指纹，更新按钮按「正在用」比对线上；（2）`index.html` 启动未就绪时忽略 SW `controllerchange` 自动刷新，减轻下拉中途掉进浏览器「无法联网」。 |

---

## 这一关要干嘛（一句话）

重想 Chart **为什么存在、一屏讲什么故事**：把日常记录与 Project（含周期回顾）收进同一套展示；底层月/窗聚合可沿用，不推倒重写数据层。

---

## 验收标准（3 条）

1. （待定 — shaping 后写：产品叙事 / 信息层级）
2. （待定 — 展示形态）
3. （待定 — 与日常记录、Project 的入口或同屏关系）

---

## 分步（分块验收，过一块进下一块）

1. [ ] Shaping：Chart 目的 × 日常记录 × Project —— 合成什么、不做什么
2. [ ] 写入本文件一句话 + 3 条验收（明确：数据层沿用 vs 展示重做边界）
3. [ ] 按拍板改展示 / 布局并手测

参考（数据与旧布局试版，**展示方案不照搬**）：[`.cursor/plans/chart页重塑_a1b2.plan.md`](../../.cursor/plans/chart页重塑_a1b2.plan.md)；`dev` 上 `ChartMetricRow` / 月导航等

---

## 进度

- [x] **0.** 定性：聚合可留；坏在展示与「Chart+日常+Project」合题
- [ ] **1.** 重新 shaping
- [ ] **2.** 改展示实现
- [ ] **3.** 手测合入

## 挂起（这次先不做）

- 推倒重写月/窗聚合与 `reviewStatsService`（除非 shaping 证明不够用）
- 通用划区域 / 自配变量 / 配置画布
- 内外打扰合并为一行（展示方案未定前不动）
- 回顾/图表打扰按时长汇总（缺字段默认 5 min 场景未定）
- A 行面板「归属 vs 改规则」语义对齐 SearchView
- tag 显隐偶发（待现象）
- `ongoing` / `cancelled` 其它状态 UI

## 归档

做完后把「快照 + 验收」复制到 CHANGELOG 或 PR，或移到 `history/archive/YYYY-MM-topic.md`。
