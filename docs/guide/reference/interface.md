# 软件界面说明

::: tip

- [模块联动](./workflow.md)
- [附录：按钮速查表](../appendix/buttons.md)
- [附录：术语对照表](../appendix/glossary.md)
  :::

![页面布局](/public/pomotention-layout.png)
![页面布局实际](/public/pomotention-app.png)

## 快速导航

- 我想了解每个区域做什么：见 [页面分区与职责](#页面分区与职责)
- 我想找顶栏功能：见 [顶栏 Menu](#顶栏-menu)
- 我想看各模块如何协同：见 [模块联动](./workflow.md)
- 我想查图标：见 [附录：按钮速查表](../appendix/buttons.md)

## 页面分区与职责

- 左侧：`时间表 / 区块编辑器`，负责当天可用时间与任务占位，详见 [时间表构建](timetable.md)。
- 中上：`计划表`，负责日/周/月/年排程与执行状态，详见 [计划表](planner.md)。
- 中下：`任务追踪`，负责执行过程记录（能量/奖赏/打扰/文本），详见 [任务追踪](task.md)。日视图打开生活记录时，这一区会换成四类录入面板；选中普通待办或预约时仍显示任务追踪。详见 [生活记录](life.md)。
- 右侧：`活动清单`，负责活动收集、筛选与看板整理，详见 [活动清单](activity.md)。
- 浮动区：`番茄意图计时器`，负责专注和休息节奏，详见 [番茄意图计时器](timer.md)。

## 顶栏 Menu

### 路由入口

- `首页`：进入主工作区。
- `数据页`：查看和检索历史数据，详见 [数据查看](search.md)。
- `复盘`：按月回看热力、项目打卡、收支与趋势，并写月度复盘，详见 [复盘](./chart.md)。
- 本次打开期间，在首页 / 数据页 / 复盘之间切换会回到离开时的滚动和选中；数据页筛选刷新后仍保留。复盘月份刷新后回到本月。
- `帮助页`：查看软件帮助信息。
- `设置页`：查看状态与调试工具。
- <img src="/icons/List24Filled.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(244, 244, 244);border-radius: 6px;">：手机端收缩菜单按钮。

### 布局切换

|                                                                                按钮图标                                                                                 | 功能说明                               |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------- |
|    <img src="/icons/Timeline20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(255, 255, 255);border-radius: 6px;">    | 切换时间表视图 `Timetable`             |
|    <img src="/icons/TasksApp20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(255, 255, 255);border-radius: 6px;">    | 切换计划表视图 `Planner`               |
| <img src="/icons/CalligraphyPen20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(255, 255, 255);border-radius: 6px;"> | 切换任务追踪视图 `Task Tracker`        |
|   <img src="/icons/BookLetter20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(255, 255, 255);border-radius: 6px;">   | 切换活动清单视图 `Activity Sheet`      |
|     <img src="/icons/Timer24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(255, 255, 255);border-radius: 6px;">      | 切换番茄意图计时器 `Pomotention Timer` |
|      <img src="/icons/Pin24Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(255, 255, 255);border-radius: 6px;">       | 切换计时器置顶模式（仅桌面应用）       |

### 账号与数据状态

已登录时，顶栏「退出」旁的 **`CloudSync`** / **`Person`** 图标表示同步与账号状态；对照表与语义说明见 [账号与数据](../intro/account-and-data.md#按钮与状态)。

## 补充说明

- 这里关注“界面分区和入口”；跨模块的数据流和生命周期说明见 [模块联动](./workflow.md)。
