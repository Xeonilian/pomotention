# 标签系统使用方法

## 快速导航

- 我想在标题里快速打标签：见 [从标题输入标签](#从标题输入标签)
- 我想从标签管理面板操作：见 [从标签管理面板操作](#从标签管理面板操作)
- 我想显隐标签条 / 绑智能标签：见 [Project 关联面板里的标签](#project-关联面板里的标签)
- 我想改颜色或改名称：见 [标签管理](#标签管理)
- 我想在数据页筛选：见 [标签搜索与筛选](#标签搜索与筛选)

## 从标题输入标签

- 在活动标题末尾输入 `#`，触发标签联想列表。
- 输入文本可筛选已有标签，方向键选择后回车关联。
- 未命中时可选择最后一行 `+ 标签`，回车新建并关联。  
  <img src="/tag-input.png" alt="Tag Input" width="300">
- 标签条显示时，点标签旁 <img src="/icons/CancelOutlined.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;"> 可去掉该关联。
  <img src="/tag-toggle.png" alt="Tag Toggle" width="400">

## 从标签管理面板操作

入口：

- **任务追踪**：工具条上的 <img src="/icons/Tag16Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">。
- **数据页**：打开条目详情后，信息区星标旁的 <img src="/icons/Tag16Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;">。

点击打开 `标签管理面板`，可搜索并切换选中 / 取消。单活动支持多个标签，建议不超过 10 个。未命中可点 <img src="/icons/Add16Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;background:rgb(193, 226, 255);border-radius: 6px;"> 新建。  
 <img src="/tag-manager.png" alt="Tag Manager" width="300">

## Project 关联面板里的标签

- **显示 / 隐藏本行标签条**：点击活动清单行 <img src="/icons/Attach20Regular.svg" width="20" style="display:inline-block;vertical-align:middle;margin:0;"> 打开归属 / 周期面板，点击 <img src="/icons/Tag16Regular.svg" width="18" style="display:inline-block;vertical-align:middle;margin:0;">。
- **智能标签**：面板标题旁可点选 / 新建一个标签，绑到当前 Project。
  - 绑上后，当前这条 Activity 也会带上该标签。
  - 同一标签全局最多绑一个 Project（另绑会挤掉先前绑定）。
  - 该标签即数据页文件夹上的「智能标签」：无归属条目若打上同一标签，可被自动收纳进该文件夹（见 [数据查看 · 智能标签](./search.md#智能标签与收纳)）。
  - 周期规则补出的当日实例，也会带上 Project 已绑的智能标签。

## 标签管理

### 颜色编辑

- 点击 <img src="/icons/Heart16Filled.svg" width="20" style="display: inline-block; vertical-align: middle; margin:0;"> 修改文字颜色。
- 点击 <img src="/icons/HeartCircle16Regular.svg" width="20" style="display: inline-block; vertical-align: middle; margin:0;"> 修改背景颜色。

### 全局编辑

- 双击标签名可重命名。
- 通过 `#` 新建时不支持直接带 `-` 的名称，可在管理面板修改。
- 点击 <img src="/icons/TagDismiss16Regular.svg" width="20" style="display: inline-block; vertical-align: middle; margin:0;"> 删除标签及其全部关联（不可恢复）。

## 标签搜索与筛选

- 在 `数据页` 点击可视标签可筛选左侧 `Activity` 列表。
- 多标签筛选采用 **AND 逻辑**。
- 再次点击已选标签可取消该筛选。
- 搜索区域输入 `#` 可快速选择标签进行筛选。
- 可使用一键清除筛选恢复全部数据。
- 详见 [数据查看](/guide/reference/search)。

## 限制与说明

- 标签操作会计入全局标签统计。
- 系统标签不出现在选择器和管理面板：紧急、重要、记账，以及生活记录的喝水 / 吃饭 / 活动 / 睡觉。它们也不能当普通筛选标签用。详见 [生活记录](life.md)。
- 还没有自定义标签时，选择器会留出一行，提示「输入自定义tag，回车」。
