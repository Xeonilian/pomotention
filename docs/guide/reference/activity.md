# 活动清单说明

::: tip
与其他模块的协作关系见 [模块联动](./workflow.md)。可把活动挂到 [Project 文件夹](./search.md#project-文件夹)，并配置周期规则。周期长、未排期的事项也可用 [长期事项与待办库存](../practices/long-horizon-inventory.md) 中的「无日期活动 + Task 清单」做法。
:::

## 快速导航

- 我想了解活动类型：见 [活动类型](#活动类型)
- 我想新建、删除、复制活动：见 [通用操作](#通用操作)
- 我想归属 Project / 配周期规则：见 [归属 Project 与周期规则](#归属-project-与周期规则)
- 我想调整层级或切换待办子类型：见 [待办 Todo 专属操作](#待办-todo-专属操作)
- 我想筛选、排序、管理看板列：见 [视图与筛选](#视图与筛选)
- 我想查看颜色含义：见 [视觉规则](#视觉规则)
- 我想查图标含义：见 [附录：按钮一览](../appendix/buttons.md#活动清单按钮)

## 活动类型

活动 `activity` 指所有显示在清单内的条目，包括以下类型：

| 图标                                                                                                                                                                       | 名称     | 英语                    | 定义                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="/icons/ApprovalsApp24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">      | 待办     | `Todo`                  | 以原子时间块拆分但不一定有固定截止日期的任务。分三种子类型：<li>🍅 分配为工作的 `25min`</li><li>🍒 分配为工作的 `4×15min`</li><li>🍇 分配到生活的 `25min`</li> |
| <img src="/icons/CalendarCheckmark20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;"> | 预约     | `Schedule`              | 与他人约定具体地点、日期和持续时间的事件。                                                                                                                     |
| <img src="/icons/Cloud24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">             | 无所事事 | `Untaetigkeit`          | 与自己约定留白或发呆的时间段。                                                                                                                                 |
| <img src="/icons/Chat24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">              | 内部打扰 | `Internal Interruption` | 来自个人情绪、想法和感受等。                                                                                                                                   |
| <img src="/icons/VideoPersonCall24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">   | 外部打扰 | `External Interruption` | 来自他人信息、电话等。                                                                                                                                         |

## 通用操作

以下操作适用于 `Todo`、`Schedule`、`Untaetigkeit`（未特别说明时）：

- **新建**
  - `Todo`：点击 <img src="/icons/AddCircle24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0; background:rgb(193, 226, 255);border-radius: 6px;">
  - `Schedule`：点击 <img src="/icons/CalendarAdd24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(193, 226, 255);border-radius: 6px;">
  - `Untaetigkeit`：点击 <img src="/icons/CloudAdd20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(193, 226, 255);border-radius: 6px;">，新增后自动添加到当前时间
- **删除**：选中活动，点击 <img src="/icons/Delete24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">。电脑上可用快捷键 `ae` 进入行选择，`↑` / `↓` 按当前可见顺序移动；按住 `Shift` 再按上下可连续多选，然后删除即批量删除。删完后焦点落到下一条，没有下一条则落到上一条。
- **恢复**：选中已删除活动，点击 <img src="/icons/Delete24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:#f8b3a7;border-radius: 6px;">
- **复制**：选中活动，点击 <img src="/icons/ArrowRepeatAll24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">。同项目且标题带序号时，新条序号加一。同一天复制且源待办有开始时间时，新条开始时间写成当前钟点，避免和源同一时刻开始。
- **选择执行日期**
  - `Todo`：点击 <img src="/icons/ChevronCircleLeft48Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">，活动会加入到 `计划表` 显示的日期中
  - `Schedule`：修改活动时间，自动添加到设置日期的 `计划表`
  - `Untaetigkeit`：修改活动时间，自动添加到设置日期的 `计划表`
- **跳转到执行日期**：选中活动，点击 <img src="/icons/ChevronCircleLeft48Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">，`计划表` 跳转到执行日期
- **输入区编辑**：支持编辑活动描述、地点、持续时间、预约时间、预估番茄数、标签
- **归属 / 周期**：标题输入区右侧 <img src="/icons/Attach20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;border-radius: 6px;">（见下节）

## 归属 Project 与周期规则

活动清单行与数据页 Project 行共用同一套 Attach 面板；此处从 **活动行** 进入。

- **入口**：标题右侧 <img src="/icons/Attach20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">（悬停提示：归属项目 / 周期规则）。
- **图标色态**（活动行看「有没有归属」；数据页文件夹行另看智能标签，见 [数据查看 · 周期规则](./search.md#周期规则与完成)）
  - 浅灰：尚未归属 Project
  - 黑色：已归属，但该 Project **没有**周期规则
  - 橙色：已归属且有规则，但 **自动补条关闭**
  - 蓝色：已归属且有规则，自动补条开启
- **未归属**：打开选择器，搜索已有文件夹或回车新建；选中即写入归属。新建 / 选中后 **不会** 立刻建规则，需再点「+ 添加周期规则」。
- **已归属**：面板顶部显示所属 Project；可配置周期规则、解绑归属；右侧 <img src="/icons/Tag16Regular.svg" width="18" style="display:inline-block;vertical-align:middle;margin:0;"> 可显示 / 隐藏本行标签条；标题旁可绑智能标签（仅 Activity 入口）。
- **周期规则（摘要）**：规则挂在 Project 上；打开 App 且命中日时，幂等补一条根 Activity（主到期=今天）。无规则时先看到「+ 添加周期规则」。字段含类型（Todo / Sche.）、名称、书写模板、Every / 星期、From / To、自动补条开关与 Next 预览。标题带序号时，同项目会按最近序号加一。完整说明见 [数据查看 · 周期规则](./search.md#周期规则与完成)。

## 待办 todo 专属操作

- **生成子活动**：选中活动，点击二级菜单中的 <img src="/icons/TextGrammarArrowRight24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">，仅支持一级子活动
- **升级为兄弟**：选中子活动，点击二级菜单中的 <img src="/icons/TextGrammarArrowLeft24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:#d9fccc;border-radius: 6px;">
- **修改子类型**：双击输入预估番茄数输入框， 按顺序切换（🍅/🍒/🍇）；切换后预估番茄数清零，🍒 默认 4 个

## 视图与筛选

- **点击筛选**：点击 <img src="/icons/DocumentTableSearch24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;">，在下拉菜单选择预设选项后完成筛选
- **录入筛选**：输入关键词进行筛选。预设选项的中英文关键词：
  - 全部活动 `all`
  - 今日到期 `today`
  - 内外打扰 `interrupt`
  - 待办活动 `todo`
  - 预约活动 `schedule`
  - 已删活动 `deleted`
- **调整顺序**：鼠标悬浮在活动图标上，当指针变为手型，可上下拖动顺序
- **看板增加**：点击 <img src="/icons/ColumnArrowRight20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;"> 增加一列活动清单，最多支持 6 列，排序在各列联动，筛选保持独立
- **看板删除**：点击 <img src="/icons/TableDeleteColumn20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;"> 删除当前列活动清单，第一列无法删除
- **四象限切换**：点击<img src="/icons/Grid20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(224, 224, 224);border-radius: 6px;"> 切换显示布局为紧急重要四象限，象限内可拖动，并会随着活动日期到达进入，移动到紧急或紧急重要象限

## 视觉规则

### 任务状态配色

| 任务状态 | 颜色                                                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 新添加   | <span style="display:inline-block; background:#888; color:#fff; padding:0 8px; border-radius:4px; font-size:90%;">灰色</span>    |
| 进行中   | <span style="display:inline-block; background:#e55151; color:#fff; padding:0 8px; border-radius:4px; font-size:90%;">红色</span> |
| 退回     | <span style="display:inline-block; background:#f59b23; color:#fff; padding:0 8px; border-radius:4px; font-size:90%;">橙色</span> |
| 延期     | <span style="display:inline-block; background:#4287f5; color:#fff; padding:0 8px; border-radius:4px; font-size:90%;">蓝色</span> |
| 取消     | <span style="display:inline-block; background:#222; color:#fff; padding:0 8px; border-radius:4px; font-size:90%;">黑色</span>    |

### 截止日期配色

| 截止日期 | 颜色                                                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 今天到期 | <span style="display:inline-block; background:#e55151; color:#fff; padding:0 8px; border-radius:4px; font-size:90%;">红色</span> |
| 明天到期 | <span style="display:inline-block; background:#f59b23; color:#fff; padding:0 8px; border-radius:4px; font-size:90%;">橙色</span> |
| 后天到期 | <span style="display:inline-block; background:#ffe066; color:#222; padding:0 8px; border-radius:4px; font-size:90%;">黄色</span> |
| 已过期   | <span style="display:inline-block; background:#4287f5; color:#fff; padding:0 8px; border-radius:4px; font-size:90%;">蓝色</span> |

### 选中与高亮

| 选中位置   | 视图显示                                                                                                                                  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `活动清单` | <span style="display:inline-block; background:#e55151; color:#fff; padding:0 8px; border-radius:4px; font-size:90%;">红色</span> 背景高亮 |
| `计划表`   | <span style="display:inline-block; background:#ffe066; color:#222; padding:0 8px; border-radius:4px; font-size:90%;">黄色</span> 背景高亮 |

## 说明

- 标签使用说明见 [标签系统](tag.md)
- Project 文件夹、周期规则与「完成」勾选见 [数据查看](./search.md#project-文件夹)
