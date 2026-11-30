# 当前这一关

> **搞不清要干嘛、干到哪了 → 只看这个文件。**  
> 开新功能：填下面各节；收工：更新「停在哪」；做完：打勾后清空或归档到 [`history/archive/`](./history/archive/README.md)。

上一关已归档：PWA 首次进入（`v0.7.3` 已 squash 进 `main`，#153）。提案母本：[`.cursor/plans/周期回顾母本_435557de.plan.md`](../../.cursor/plans/周期回顾母本_435557de.plan.md)（Shape Up 五要素，含数据关系与坑表）。

---

## 快照

| 项         | 内容 |
| ---------- | ---- |
| **主题**   | 周期 Project：Attach 归属/规则 + 当日补齐 + 仪表盘时段回顾 |
| **分支**   | `dev` |
| **更新**   | 2026-11-30 |
| **停在哪** | 块 0/1/2 码完；块 1/块 2 待用户实测验收 |

---

## 这一关要干嘛（一句话）

Project 可挂 repeat 规则（description JSON），ActivityRow tag 钮变 Attach 管归属；命中日打开 App 自动补当日活动进今日到期；仪表盘按时间段回顾执行。

---

## 验收标准（3 条）

1. **Attach**：ActivityRow tag 钮与数据页 P 行可完成 归属（projectSelector：5 条/滚动/搜索/`daily:`等+`open:`）/ 新建 / 解绑 / 编辑六字段规则；灰=无归属，状态正确。
2. **补齐**：挂上合法规则的 P，命中日打开 App 出现且仅一条主到期=今天的根 Activity，进今日到期；漏日不补；不写 urgent tag。
3. **回顾**：仪表盘选时间段（默认 7 天）出完成/步数（数叶子）/投入；带规则的 P 显示「实到 m / 应到 n」与缺勤日；无时间段不扫全库。

---

## 分步（分块验收，过一块进下一块）

| 步 | 内容 | 验收 |
|---|---|---|
| **0** | `repeatRule` 解析 + Attach 弹层（projectSelector + 规则表单 + 归属/解绑），两处入口 | 验收 1 |
| **1** | `ensureRepeatActivities`：打开 App/看今日补齐 + 幂等 + 主到期=今天 | 验收 2 |
| **2** | 仪表盘回顾区：DateRange + 指标 + 应到/实到 + 缺勤日 + 跳日 | 验收 3 |

第二刀（另开票）：打扰 `durationMinutes`、黑洞 Top3。

---

## 进度

- [x] **0.** Attach 弹层（主流程用户已验收；UI 遗留见下）
- [x] **1.** 当日补齐（码完待实测：`isRepeatDueOn`/`collectDueRepeatInstances` 纯函数 + `ensureRepeatActivities`，挂 App.vue loadAllData 后与 systemDateSync 跨天；27 条单测；规则第 7 键 `auto` 暂停开关；monthly/yearly 边角日凑最近日）
- [x] **2.** 仪表盘回顾（码完待实测：`reviewStatsService` 纯函数 + 7 条单测；ChartView 回顾区=daterange 默认近 7 天/清空不算 + 总览行 + 规则 P 卡「实到 m/应到 n」+ 缺勤日 chip 跳日；实到只认 根+T类+done，应到/缺勤不数未来日）

## UI 遗留（功能关后统一改，用户实测反馈）

- 规则表单：回显 / 清除规则 有问题
- 面板底部「本行标签」显隐切换 有问题
- 表单细节交互（until 清空 / interval / weekdays 联动）有问题
- 正常：居中 Modal、归属/新建/解绑/关键词搜索

---

## 归档

做完后把「快照 + 验收」复制到 CHANGELOG 或 PR，或移到 `history/archive/YYYY-MM-topic.md`。
