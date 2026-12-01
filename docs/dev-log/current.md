# 当前这一关

> **搞不清要干嘛、干到哪了 → 只看这个文件。**  
> 开新功能：填下面各节；收工：更新「停在哪」；做完：打勾后清空或归档到 [`history/archive/`](./history/archive/README.md)。

上一关已归档：周期规则 T/S（块 3–5）。提案母本：[`.cursor/plans/周期回顾母本_435557de.plan.md`](../../.cursor/plans/周期回顾母本_435557de.plan.md)。

---

## 快照

| 项         | 内容 |
| ---------- | ---- |
| **主题**   | Project `status=done`：完成勾选后从 Selector 隐藏且不可再配周期规则 |
| **分支**   | `dev` |
| **更新**   | 2026-12-01 |
| **停在哪** | 已实现，待你在 Search Attach 勾 done 实测 |

---

## 这一关要干嘛（一句话）

复用已有 `Project.status`：Search AttachPanel 标题行最左勾选 → `done`；done 后 Selector 不出现、不能添加/改周期规则；已有规则只读且停补条。

---

## 验收标准（3 条）

1. **勾选**：Search AttachPanel 标题行最左可勾；勾上 `status:"done"`，有规则顺写 `until=今天`+`auto:false`，无规则写 `dueDate=当天`；取消只清 `status`（其它字段不回滚）。
2. **选择器**：`ProjectSelector` 默认不列出 `done`；done 后不出现「+ 添加周期规则」，已有表单只读不写回。
3. **补条/回顾**：`collectDue` 与回顾应到跳过 `status===done`。

---

## 分步（分块验收，过一块进下一块）

| 步 | 内容 | 验收 |
|---|---|---|
| **1** | AttachPanel done 勾选 + 锁规则 | 验收 1–2 UI |
| **2** | Selector 过滤 + collectDue/回顾跳过 + 单测 | 验收 2–3 |

---

## 进度

- [x] **1.** AttachPanel checkbox / 锁表单
- [x] **2.** Selector + collectDue + review + 测

## 挂起（不在本刀）

- A 行面板「归属 vs 改规则」语义对齐 SearchView（两视图拆分已否）
- tag 显隐偶发（待现象）
- `ongoing` / `cancelled` 其它状态 UI（本刀只用 done）
- （已顺手）S 补条缺省：time 12:00 / duration 30 / name 回落 P 标题 / location 空
- （已修）S 补条同步建 Schedule+Task；Convert 对 S 建 Schedule 不误建 Todo
- （已补）启动：等首轮 sync 下完再 ensure；规则写回/跨天 ensure 纯本地不拉推云

## 归档

做完后把「快照 + 验收」复制到 CHANGELOG 或 PR，或移到 `history/archive/YYYY-MM-topic.md`。
