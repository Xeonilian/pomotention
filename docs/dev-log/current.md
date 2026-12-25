# 当前这一关

> **搞不清要干嘛、干到哪了 → 只看这个文件。**  
> 开新功能：填下面各节；收工：更新「停在哪」；做完：打勾后清空或归档到 [`history/archive/`](./history/archive/README.md)。

上一关：月看板滚动与仪表盘项目回顾。代码已推 `origin/dev`（`008e20aa` / `74a0f8ff`）。再上一关：项目色与打卡圈——[#157](https://github.com/Xeonilian/pomotention/pull/157)。

---

## 快照

| 项         | 内容 |
| ---------- | ---- |
| **主题**   | 切页记住首页 / Search / Chart 现场 |
| **分支**   | `dev` |
| **更新**   | 2026-12-25 |
| **停在哪** | 手测已过；切页记住首页 / Search / Chart 现场。首页选中行仍由 dataStore 落盘。 |

---

## 这一关要干嘛（一句话）

切 View 后回到首页、Search、Chart 时，列表滚动和当页选中还在；Search 关键词等旧记忆并进同一个 store。

---

## 验收标准（3 条）

1. Search 滚到下面后切走再回来，仍停在原处，关键词和已开标签也在。
2. Chart 切到历史月或打开某项目后切走再回来，仍是那个月、那个项目。
3. 首页换到非今天、月看板只看统计后切走再回来，日期和统计开关还在；刷新后 Search 关键词仍在。

---

## 分步（分块验收，过一块进下一块）

1. 立 `useViewStateStore`，Search 旧 persist 迁入
2. 三页离开写入、回来恢复；首页回来不再强跳今天

---

## 进度

- [x] store 与 Search 旧记忆迁入
- [x] Search / Chart / 首页接入
- [x] 手测

## 挂起（这次先不做）

- 通用划区域 / 自配变量 / 配置画布
- 内外打扰合并为一行
- 回顾 / 图表打扰按时长汇总（缺字段默认 5 min 场景未定）
- A 行面板「归属 vs 改规则」语义对齐 SearchView
- tag 显隐偶发（待现象）
- `ongoing` / `cancelled` 其它状态 UI
- 仪表盘预约趋势
- 首页后批划选；后批任意色 / 颜色选择器
- note 编辑改版
- 图表行上直接取色
- 首页选中行仍由 dataStore 落盘，这关不拆

## 归档

做完后把「快照 + 验收」复制到 CHANGELOG 或 PR，或移到 `history/archive/YYYY-MM-topic.md`。
