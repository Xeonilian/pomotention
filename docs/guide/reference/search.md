# 数据查看说明

::: tip
数据页用来 **找、归堆、打开详情、导出筛选结果**。列表里是待办、预约等条目。文件夹用来归堆，可和标签筛选一起用。文件夹上可配 **周期规则**，也可标为完成。
:::

## 快速导航

- 我想搜关键字 / 看高亮：见 [基础搜索与高亮](#基础搜索与高亮)
- 我想按标签过滤：见 [标签筛选](#标签筛选)
- 我想只看加星：见 [星标筛选](#星标筛选)
- 我想用文件夹归堆：见 [文件夹](#project-文件夹)
- 我想配周期规则 / 标记完成：见 [周期规则与完成](#周期规则与完成)
- 我想导出当前命中：见 [导出筛选结果](#导出筛选结果)
- 我想在手机上切布局：见 [手机布局三态](#手机布局三态)
- 我想在结果里继续编辑：见 [结果查看与编辑](#结果查看与编辑)
- 我想在详情里批注：见 [详情批注](#详情批注)
- 我想确认边界：见 [限制与说明](#限制与说明)

## 常用按钮

工具条和文件夹行上的图标。后文按场景说明用法。

|                                                         按钮图标                                                          | 功能说明                                       |
| :-----------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------- |
|      <img src="/icons/Search20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">       | 搜索框：输入关键字，或 `#` 选标签              |
|   <img src="/icons/DismissCircle16Filled.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">    | 清空搜索框                                     |
|       <img src="/icons/Star20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">        | 只显示有加星任务的条目                         |
|      <img src="/icons/Folder20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">       | 新建顶层文件夹（未选中文件夹时）               |
| <img src="/icons/FolderArrowRight20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">  | 在当前选中的文件夹下新建子文件夹               |
|   <img src="/icons/ArrowDownload20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">   | 导出当前筛到的条目（Markdown / JSON / CSV）    |
|   <img src="/icons/ChevronUpDown20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">   | 手机：在「列表整理 / 分屏 / 上满」间切换       |
|      <img src="/icons/Dismiss12Filled.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">       | 清除全部标签筛选；或关闭已打开的标签页         |
|    <img src="/icons/ChevronDown20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">    | 文件夹行：展开 / 收起                          |
|   <img src="/icons/FolderArrowUp20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">   | 文件夹升一层                                   |
| <img src="/icons/ArrowCollapseAll20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">  | 收起该文件夹下面整棵子树                       |
|    <img src="/icons/CalendarLtr20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">    | 按月分组（仅没有子文件夹时）                   |
|      <img src="/icons/Attach20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">       | 文件夹行：周期规则、完成、智能标签（颜色见下） |
|      <img src="/icons/Delete20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">       | 删除文件夹（里面的条目只移出，不删）           |
|       <img src="/icons/Note20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">        | 详情：编辑笔记                                 |
|     <img src="/icons/Highlight20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">     | 详情：高亮笔（含擦除）                         |

## 基础搜索与高亮

- 菜单点 `数据` 进入。
- 搜索框输入后马上过滤。会搜条目标题，以及关联任务里的文字。
- 有搜索词时，结果列表、已打开的标签页标题、详情正文里，命中处会高亮。
- 输入 `#` 可弹出标签选择，用来加筛选（见下节）。  
  <img src="/search.png" alt="搜索" width="600">

## 标签筛选

- 点数据页上已显示的标签，立即按该标签筛列表。
- 选了多个标签时，条目须同时带上这些标签。
- 再点已选中的标签可取消；筛选条上的清除按钮可一次清空。
- 搜索框输入 `#` 也可选标签。  
  <img src="/search-tag.png" alt="标签筛选" width="600">

更多打标方式见 [标签系统](./tag.md)。

## 星标筛选

- 点工具条 <img src="/icons/Star20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;border-radius:6px;">，只保留至少有一条加星任务的条目。
- 可与标签、关键字、选中的文件夹一起用。

## 文件夹 {#project-文件夹}

数据页用浅紫的 **文件夹行** 整理待办、预约等条目。一条只进一个文件夹；跨主题继续靠标签。  
 <img src="/search-project.png" alt="文件夹" width="600">

### 建、改名、层级

- **新建顶层文件夹**：工具条文件夹图标（未选中任何文件夹时）。
- **新建子文件夹**：先选中某个文件夹，再点工具条（图标变成箭头进文件夹）；也可在该行新建子项。
- **改名**：电脑双击标题；手机连点两下。
- **改层级**：把文件夹拖进 / 拖出另一个文件夹；或点 <img src="/icons/FolderArrowUp20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;"> 升一层。
- **开合**：点行左侧箭头；也可用 <img src="/icons/ArrowCollapseAll20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;"> 收起整棵子树。
- 行上数字是当前筛选下，该文件夹（含里面的子文件夹）能看到的条数。

### 把条目放进 / 移出

- 把列表里的待办 / 预约拖到目标文件夹上，即归入。
- 拖到列表空白处，即移出文件夹。
- 手动拖进 / 拖出之后，智能归堆不会再改这条的位置。

### 智能标签与收纳

- 在文件夹行 <img src="/icons/Attach20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;"> 面板 **右侧** 绑定或取消智能标签。同一个标签只能绑一个文件夹。
- 只有还没有文件夹的条目，才会被智能收进去。绑上标签时，会先收一次当前还没归堆的条目；之后再打上或改这个标签，也会尝试归入。
- 若有多个文件夹都能收，进更深的那一层。
- 已经在某个文件夹里的条目，删掉标签也不会被自动挪走。取消智能标签只去掉绑定，不拆已经归好的堆。

### 按月分组

- 该文件夹没有子文件夹时，可用 <img src="/icons/CalendarLtr20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;"> 打开按月。
- 按月只是把列表按月份分开看，不会新建子文件夹。

### 删除

- 删文件夹会连同下面的子文件夹一起去掉。里面的条目还在，只是移出文件夹；若符合智能标签，可能会再进别的文件夹。

### 周期规则与完成

规则写在文件夹上，不是写在单条上。活动清单和数据页打开的是同一套面板；在活动清单里还可以改归属，见 [活动清单 · 归属与周期](./activity.md#归属-project-与周期规则)。

#### 入口（数据页）

- 文件夹行点 <img src="/icons/Attach20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">。
- **图标颜色**（和活动行不同：这里的灰色表示没有智能标签）
  - 浅灰：未绑智能标签
  - 黑色：已绑智能标签，但没有周期规则
  - 橙色：有规则，但自动补条关着
  - 蓝色：有规则，且自动补条开着
- 还没有规则时，先点 **「+ 添加周期规则」**，会加上一条默认规则（从今天起、每天），之后改了即保存。
- 已有规则时直接改表单。
- 面板左侧可勾 **完成**；右侧管智能标签。

#### 规则里有什么

表单上的英文是界面原文。

| 项 | 说明 |
| -- | ---- |
| Todo / Sche. | 补待办，或补预约 |
| 名称 | 生成条目的标题；空则用文件夹名 |
| Task | 书写模板。选了之后，新条目的任务正文用该模板；空则仍是默认标题 |
| 番茄 / min | 待办填预估番茄（1–5）；预约填时长（分钟） |
| 开始时间 / 地点 | 仅预约 |
| Every | 间隔 + 每天 / 每周 / 每月 / 每年；每天或每周还可点选星期 |
| From / To | 起止日；To 空着表示不限期 |
| Next 旁开关 | 开：到了命中日、打开软件时补一条当天的条目。关：暂停补条，规则还在 |
| Next | 下一命中日。自动补条关着，或每周规则还没选星期时，这里是空的 |

- 只补当天，不补过去漏掉的日子。同一天同一文件夹不会补两条。
- 标题带序号时（如 `第3次`、`#3`、`-3`），同一文件夹里按最近带序号的条目加一，只换数字。还没有带序号的条目时，第一条保持原标题。
- 已标完成的文件夹不能再添加或改规则。

#### 完成勾选

- 面板标题行最左勾选，即把该文件夹标为完成。
- 完成后：活动清单里选文件夹时不再列出它；不能再改周期规则；自动补条停止。
- 取消勾选只去掉完成状态，不会改截止日期或其它已填内容。

## 导出筛选结果

这里只导出 **当前筛到的** 待办、预约等条目。整库备份在设置里，见 [账号与数据](../intro/account-and-data.md)。

1. 先用关键字、标签、星标、选中文件夹，把列表收到你要的范围。
2. 点 <img src="/icons/ArrowDownload20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">（没有命中时按钮不可用）。
3. 选择格式：
   - **Markdown**：复盘向报告，可先预览再导出
   - **JSON**：便于再加工
   - **CSV**：待办、预约分开；两类都有时可能是两个文件
4. 电脑上保存文件；网页里走下载或系统分享。

文件里会写上这次用了哪些文件夹、标签、关键字，方便事后知道筛了什么。

## 手机布局三态

搜索行旁的 <img src="/icons/ChevronUpDown20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;"> 在三种布局间切换（电脑上不用）：

| 状态 | 作用 |
| ---- | ---- |
| **列表整理** | 列表占满。点行不打开详情，方便滚动和长按拖拽归堆；文件夹行上的按钮仍可点 |
| **分屏** | 上列表、下详情（默认） |
| **上满** | 详情占满；搜索行还在，可再切回去 |

整理态下长按拖拽移动条目或文件夹。要打开详情，先切到分屏。

## 结果查看与编辑

- 点列表里的条目，打开详情（标题、正文、日期、标签等）。
- 详情可用阅读主题和目录；设置里可调阅读相关项。手机上目录可收起。
- 右上角可关掉已打开的标签页。
- 详情里可切换星标、增删标签，见 [标签系统](./tag.md)。

## 详情批注

要在正文上划选高亮，到数据页做。首页可以看、可以改笔记，不能划选。语法见 [批注与高亮](./task.md#批注与高亮)。

- <img src="/icons/Note20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;"> 编辑正文下方的笔记。
- <img src="/icons/Highlight20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;"> 打开高亮笔：选颜色后在正文上拖出选区，松手即记下。擦除笔可去掉已有高亮。
- 没开笔时仍可滚动、划选、复制。开笔后先退出笔模式，才能滚动。
- 数据页没有改正文的编辑框。要改正文，回首页任务区。

## 限制与说明

- 数据页用来查找、归堆、导出。排到哪一天仍在计划表里做。周期规则只在命中日补当天的条目。
- 这里的导出不是账号全量备份。
- 生活记录、账本不会出现在本页列表，也不会进这次导出。
- 登录且同步可用时，文件夹和周期规则会一起同步。
- 周期很长、目标常变时，可另见 [长期事项与待办库存](../practices/long-horizon-inventory.md)。
