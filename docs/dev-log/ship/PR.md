# 变更与提交流程 SOP

## 0. 核心原则

- **一个功能 = 一个分支 = 一个 PR**
- `main` 分支始终保持可部署状态。

### 以最少信息覆盖最大决策空间。先判断 \(S\)，再判断 \(C\)，最后判断 \(UV\)

- 指标集合：范围 \(S\) + 可控性 \(C\) + 用户可感知性 \(UV\)。
  - \(S\)（Scope，影响范围）
    - \(S1\)：样式或单组件/单函数的局部变更。
    - \(S2\)：跨组件或存在较多条件分支。
    - \(S3\)：影响数据流、状态机、后端接口或系统契约。
  - \(C\)（Confidence，可控性）
    - \(C1\)：变更边界清晰、完全理解代码路径。
    - \(C2\)：依赖不熟或路径复杂，难以穷尽验证。
  - \(UV\)（User-Visible，用户可感知）
    - \(UV0\)：用户不易感知。
    - \(UV1\)：用户明显能感知（分辨率错位、卡顿、核心流程变化）。
- 标注方式：在 PR/变更说明首行写 `[S? C? UV?]`。

### 行动矩阵与最小交付物

- 按指标选择最小必要行动；若条件同时满足多个规则，执行并集（叠加）。

- \(S1 \land C1\)（小改动、把握高）
  - 必做：
    - 直接修改与小步提交（原子化 commit）。
  - 选做：
    - 大改时在 `docs/dev-log/history/ui-checks/ui-checks.md` 留一行预期或截图对照。
  - Commit 前缀：`fix(ui): <一句话说明>`

- \(S2 \lor C2\)（跨组件/条件复杂 或 把握低）
  - 二选一（至少其一）：
    - 在 `__tests__/ui-smoke.spec.ts` 添加最小烟雾测试。
    - 或 PR Manual verification +（可选）`ui-checks/` 截图。
  - Commit 前缀：
    - `test(ui): smoke for <topic>` 或
    - `chore(docs): ui checks`

- \(S3\)（数据/状态/接口变更）
  - 必做：
    - 添加单元测试或集成测试：
      - 单元测试：验证输入输出的函数级行为（`__tests__/<feature>.spec.ts`）。
      - 集成测试：验证跨模块/流程的协同。
  - Commit 前缀：`feat(<feature>): <简述>`（附带 tests）

- \(UV1\)（用户明显可感知，覆盖层，需叠加上述规则）
  - 必做：
    - PR Manual verification 写清手测步骤；或单测/烟雾测试能覆盖则勾 Tests。
  - 选做：
    - 大改视觉对照：`docs/dev-log/history/ui-checks/`（skill-ui-checks）
  - Commit 前缀：按变更类型 `feat` / `fix(ui)` 等

---

## 1. 开始任务

**先写 [`current.md`](../current.md)**：一句话目标、3 条验收、`[S C UV]`、进度第 0 步打勾。搞不清方向时只改这个文件，不要开分支。

### 正常流程

```bash
# 格式: pnpm new:branch <type> <topic>
# 示例:
pnpm new:branch feat supabase-sync
```

### 🚨 救援：如果忘记切分支，在 main 上改了代码

```bash
pnpm rescue
# 输入新分支名称，脚本会自动:
# 1. stash 你的改动
# 2. 创建并切换到新分支
# 3. 恢复改动
```

**预防措施**：Git Hook 会阻止你在 main 上提交，提醒你使用 `pnpm rescue`。

---

## 2. 开发与提交

- 遵循原子化提交，一个提交只做一件事。
- Commit Message 格式: `type(scope): message`

```bash
# 示例:
git add .
git commit -m "feat(api): create supabaseClient instance"
```

---

## 3. 风险评估与证据固定

| 评估结果                        | 最小行动       | 执行命令        |
| :------------------------------ | :------------- | :-------------- |
| **`S1` (简单 UI 修改)**         | 结构化 commit  | 无              |
| **`S2` 或 `C2` (复杂或不确定)** | 烟雾测试或手测 | `pnpm sshot`（可选） |
| **`S3` (核心逻辑/数据)**        | 单元/集成测试  |                 |
| **`UV1` (用户能感知)**          | PR 手测清单    | 大改可选 ui-checks |

- 视觉归档（可选）：`docs/dev-log/history/ui-checks/`
- 烟雾测试：`__tests__/ui-smoke.spec.ts`
- 单元/集成测试：`__tests__/<feature>.spec.ts`
- 回归测试：`__tests__/ui-regression.spec.ts`

---

## 4. 创建 PR

### 方式一：智能创建（推荐）

```bash
pnpm new:pr
```

**工作流程：**

1. 脚本自动分析 commits 并生成 PR 描述
2. 在终端预览生成的内容
3. 选择操作：
   - **选项 1**：直接创建 PR（推荐，适合生成内容准确时）
   - **选项 2**：保存到 `.pr-body.md` 后手动编辑和创建（适合需要调整描述时）
   - **选项 3**：取消

**自动完成：**

- ✅ 从 commits 自动分析 S/C/UV 指标
- ✅ 生成标准化的 PR 标题和描述
- ✅ 填充模板所有必填项
- ✅ 提供预览和编辑机会

**手动补充：**

- 在 PR 页面补充 "Manual verification" 的具体验证步骤（如需要）

### 方式二：手动创建

1.  **推送分支:**

    ```bash
    git push origin <branch-name>
    ```

2.  **创建 PR:**

    ```bash
    gh pr create
    ```

3.  **编辑 PR 描述 (使用模板):**
    - **标题**: `[S?C?UV?]: title`
    - **正文**: 填写模板要求的变更内容、风险和缓解措施。

### 开完 PR 后：看 Bugbot（不必开 GitHub 网页）

每次创建 PR 或再 `push` 到已有 PR，Cursor Bugbot 会自动跑，把 findings 写成 **行内评论**（作者 `cursor[bot]`）。

不必打开 GitHub：

1. **对话里**：对 Agent 说「把 Bugbot 结果贴过来」（它会读 checks + 行内评论，翻成表）。
2. **终端**：见 [`gh-cli-usage.md`](./gh-cli-usage.md)「Bugbot」。原始 `gh api …/comments` JSON 很长，有用的只有 `path`、`line`、`body` 里 `###` 标题和 Severity。
3. **Cursor 聊天** `/review-bugbot`：对当前分支再审一遍，**不是** GitHub 上那次自动跑的结果。

---

## 5. 合并 PR

1.  **审查与自检:** Bugbot 用对话或终端即可（见上节）；合并前仍可在 GitHub 看一眼。
2.  **文档（整关完成、merge 前必须）:** 把 `current.md` 快照 + 验收写入 `history/archive/`，再清空 / 重填 `current.md`。提交并推到当前 PR 分支，确认已进这次 PR。见 [`.cursor/rules/pr-merge.mdc`](https://github.com/Xeonilian/pomotention/blob/main/.cursor/rules/pr-merge.mdc)。
3.  **合并命令（必须 squash）:**
    ```bash
    gh pr merge <PR_number> --squash --delete-branch
    ```
    **禁止** 默认 `--merge`（多 commit 进 main），除非当次明确约定保留历史。
4.  **收工结尾（必须）:**
    - **整支 `dev` 已合进 `main`、远端 `dev` 已删：** 重建本地 + 远端 `dev`（与 `main` 同提交）。见 [`.cursor/rules/pr-merge.mdc`](https://github.com/Xeonilian/pomotention/blob/main/.cursor/rules/pr-merge.mdc) 与 skill `dev-branch`。
    - **`dev` 上还有先不合的提交（收费等）：** **不要** `git branch -f dev main`。从新建 `feat` 到合完把 A 接回、冲突时 `--theirs` / `git add` 含义：[`rebase_sop.md` 场景二](./rebase_sop.md)。

---

## 6. 清理本地

```bash
git checkout main
git pull
git branch -d <branch-name>
```

---

## 附录：速查表

| 任务             | 命令                                         |
| :--------------- | :------------------------------------------- |
| 当前这一关       | 编辑 `docs/dev-log/current.md`               |
| 创建分支         | `pnpm new:branch <type> <topic>`             |
| 救援 main 上改动 | `pnpm rescue`                                |
| 截图（可选）     | `pnpm sshot "<desc>"`                        |
| 看 Bugbot        | 对话里问 Agent，或 [`gh-cli-usage.md`](./gh-cli-usage.md) |
| 合完把 A 接回 `dev` | [`rebase_sop.md`](./rebase_sop.md) 场景二 |
| 创建 PR          | `pnpm new:pr` (推荐) 或 `gh pr create`       |
| 合并 PR          | `gh pr merge <num> --squash --delete-branch` |
| 紧急修复分支     | `pnpm new:branch hotfix <issue-id>`          |
| 回滚 Commit      | `git revert <commit-hash>`                   |
