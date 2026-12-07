# 当前这一关

> **搞不清要干嘛、干到哪了 → 只看这个文件。**  
> 开新功能：填下面各节；收工：更新「停在哪」；做完：打勾后清空或归档到 [`history/archive/`](./history/archive/README.md)。

上一关：Project `status=done`（已实现，Search Attach 勾 done 实测可另验）。提案母本：[`.cursor/plans/周期回顾母本_435557de.plan.md`](../../.cursor/plans/周期回顾母本_435557de.plan.md)（打扰时长第二刀）。

---

## 快照

| 项         | 内容 |
| ---------- | ---- |
| **主题**   | 打扰录入：可选 `durationMinutes`（开始同行填时长） |
| **分支**   | `dev` |
| **更新**   | 2026-12-02 |
| **停在哪** | 已实现类型/写入/对话框联动，待手测录入 |

---

## 这一关要干嘛（一句话）

`InterruptionRecord` 增可选 `durationMinutes`；对话框开始时间旁直接填时长；旧数据不补写。

---

## 验收标准（3 条）

1. **写入**：有填时长才写 `durationMinutes`；不改 `id` / `recordedAt` 语义；旧条无该字段。
2. **布局**：开始时间与时长同一行，合宽与下方描述输入一致。
3. **可选**：时长可空，确认后行为与原先一致（只记次数侧不变）。

---

## 分步（分块验收，过一块进下一块）

| 步 | 内容 | 验收 |
|---|---|---|
| **1** | 类型 + `addInterruptionRecord` / store | 验收 1 |
| **2** | 对话框：开始+时长同行 | 验收 2–3 |

---

## 进度

- [x] **1.** 类型 + 写入链路
- [x] **2.** InterruptionInputDialog 开始+时长同行

## 挂起（不在本刀）

- 回顾/图表按时长汇总
- 缺 `durationMinutes` 时默认 5 min（触发场景未定，类型注释已备注）
- Project done Search Attach 手测（上一关尾）
- A 行面板「归属 vs 改规则」语义对齐 SearchView
- tag 显隐偶发（待现象）
- `ongoing` / `cancelled` 其它状态 UI

## 归档

做完后把「快照 + 验收」复制到 CHANGELOG 或 PR，或移到 `history/archive/YYYY-MM-topic.md`。
