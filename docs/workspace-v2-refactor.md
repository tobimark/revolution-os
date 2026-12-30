# EVOLUTION OS · 工业空间工作台 V2.0 重构说明

开始实施：2026-10-31。本文记录本轮前端 UI/UX 重构的架构、设计系统、业务面板映射、保留契约与验证结果。三维模型、材质、灯光、相机与仿真内核未改动。

## 1. 目标与边界

- 视觉主体：3D Canvas 始终全屏铺满工作区，UI 以 Overlay 方式叠加，不使用固定三栏后台布局。
- 界面按需出现：左侧导航可展开/收起为图标轨道；右侧统一工作面板可关闭；支持沉浸模式；仿真模式只保留底部精简控制条。
- 视觉语言：Graphite Industrial（石墨黑 × 工业蓝灰），统一令牌、控件、状态语义与浮层层级。
- 不改动：Three.js / R3F 场景业务实现、模型/材质/光照/环境、默认视角与相机控制、库存计算规则、调度算法、仿真状态机与时钟、业务事件协议、后端协议。

## 2. 架构

```
Workspace（.workspace-shell / .digital-twin-workspace）
├── SceneStage（.model-viewer → SceneViewport，始终挂载、全屏、不重建）
├── GlobalHeader           56px 全局顶部导航
├── NavigationRail         200px / 56px 图标轨道 / 沉浸隐藏
├── SceneStatusBar         场景仓库、当前对象、库存摘要、仓库详情、执行状态
├── FloatingToolbar        44px 场景快捷工具（仅图标 + Tooltip）
├── UIOverlayRoot
│   ├── WorkspacePanel     右侧 420px 统一业务面板
│   │   ├── PanelHeader    返回 / 标题 / 说明 / 关闭
│   │   ├── PanelBody      唯一滚动区
│   │   └── PanelFooter    固定操作区
│   ├── WorkspaceDialog    数据管理 / 库存生成 / 参考照片
│   └── Popover            场景与图层（锚定工具条）
├── SimulationTimeline     仿真模式底部 64–80px 控制条
├── NotificationRegion     统一通知浮层（成功 6s 自动收起，警告需手动关闭）
└── ImmersiveExit          沉浸模式唯一退出入口（Esc 亦可）
```

组件目录：

- `src/features/digital-twin/ui/`：tokens.css（设计令牌 + 基础控件样式）、controls.tsx（按钮/表单/开关/分段/Stepper/状态/反馈）、surfaces.tsx（PanelShell、Dialog、Popover、Toast、ConfirmDialog、焦点栈）。
- `src/features/digital-twin/shell/`：GlobalHeader、NavigationRail、FloatingToolbar、SceneStatusBar、WorkspacePanel、SceneSettings、DigitalTwinWorkspace、useClosingPanel、workspace.css。
- `src/features/digital-twin/state/`：workspaceState（activeMode / navigationState / activePanel / panelState / immersiveMode / activePanelView / notificationState / 未保存表单注册 / 统一确认）、workspaceUi（跨面板共享 UI 状态与关闭规则）、featureDrafts（规划与生成草稿保留）。
- 业务面板：`inventory/`、`data/`、`planning/`、`simulation/`、`events/`。所有面板共用同一外壳，不复制基础控件。

## 3. 四种布局状态

| 状态 | 表现 | 关键约束 |
| --- | --- | --- |
| A 默认总览 | 左侧导航为 56px 图标轨道，右侧面板关闭，全屏 3D 场景 + 场景上下文条 | 不显示大型统计面板；默认首页只保留必要入口 |
| B 导航展开 | 导航 56 → 200px，显示图标与名称，可再次收起 | 折叠状态与当前功能解耦；不影响已打开面板 |
| C 业务操作 | 右侧打开统一工作面板（默认 420px），标题/筛选/内容/操作固定分层 | 无全屏遮罩、不模糊场景；Canvas 宽度不变 |
| D 沉浸模式 | 隐藏左右导航、面板、工具与非必要浮层，仅保留退出入口 | 退出后恢复进入前的面板与导航状态 |

## 4. 设计令牌

基础色板严格采用方案给定值：`--ui-bg-primary #161E27`、`--ui-bg-panel #222D39`、`--ui-bg-elevated #2A3744`、`--ui-bg-control #344353`、`--ui-text-primary #E9EFF3`、`--ui-text-secondary #A7B5C1`、`--ui-text-muted #8092A2`、`--ui-accent-primary #438FB4`、`--ui-success #36A487`、`--ui-warning #E2A44C`、`--ui-danger #D9635C`、`--ui-border #405160`。

补充状态令牌：hover / pressed / disabled / focus / selected、`--ui-accent-fill #2F7594`（实心按钮底色，白字对比度 ≥ 5:1）、语义 soft 背景、`--ui-border-subtle`、`--ui-scrim`、面板/浮层阴影、焦点环与 4/8px 间距、控件 36/40px、圆角 8/12px、动效 160–240ms、浮层 z-index 阶梯（场景工具 20 < 导航 30 < 头部 36 < 控制条 38 < 面板 42 < 弹出层 52 < 对话框 70 < 通知 80）。

字体：DM Sans 界面正文 14px、辅助 12px、标题 20/16px；Barlow Condensed 只用于数字读数（tabular-nums）。图标统一 lucide-react 线性风格，尺寸 14–18、描边 1.8。

## 5. 导航与面板映射

左侧导航五项：园区总览、库存查询、调度规划、仿真执行、场景配置。点击当前功能项会恢复已关闭的面板；切换功能不改变导航折叠状态；面板关闭保留业务状态与草稿。

| 入口 | 容器 | 说明 |
| --- | --- | --- |
| 园区总览 | 关闭主面板 | 保留仓库、对象选择与镜头；显式重置另用工具 |
| 库存查询 | 右侧面板 | 摘要 → 仓库/库区/货架筛选 → 货位查询；选中后进入「选中对象」面板 |
| 选中对象 | 右侧面板（可返回） | 货位/托盘/货架详情与编辑；执行期间只读 |
| 仓库详情 | 右侧面板 | 容量、占用、空闲、在途与来源 |
| 调度规划 | 右侧面板 + Stepper | 需求与约束 → 比较与预览 → 审核提交；底部操作固定 |
| 仿真执行 | 控制条 + 执行详情面板 | 底部仅播放/进度/倍速/回放；详情面板展示批次/任务/事件/异常 |
| 业务事件 | 右侧面板 | 动态业务时间轴、释放队列、事件日志 |
| 执行记录 | 右侧面板 | 最近一批批次状态、任务与历史事件、导出 |
| 场景配置 | 右侧面板 | 视图预设、场景仓库、显示图层、环境图层、尺寸说明 |
| 场景与图层 | 工具条锚定 Popover | 同一设置内容的紧凑版本；Esc 关闭并回焦 |
| 数据管理 / 库存生成 | 模态对话框 | 文件操作、撤销、恢复样例、可复现生成配方 |
| 查看参考照片 | 模态对话框 | 与主面板同一浮层系统，替换旧独立实现 |

关闭规则：关闭面板 ≠ 清空业务数据；存在未提交表单时关闭走统一「放弃未保存的修改？」确认；危险操作（恢复样例、回滚）仍使用统一确认对话框。

## 6. 交互与可访问性

- 所有浮层共用焦点栈：Esc 只关闭最上层浮层，关闭后焦点回到触发按钮；模态对话框限制 Tab 循环并支持点击遮罩关闭。
- 导航、工具条、面板操作均可键盘访问；图标轨道使用 Tooltip 补偿文本信息，且 Tooltip 标记 `aria-hidden` 不污染可访问名称。
- 统一 Loading / Empty / Error / Success / Warning / Danger 状态组件；表单错误在原位 `role="alert"` 呈现。
- 通知区域固定于底部居中（仿真模式自动上移避开控制条），不遮挡业务操作。
- 面板展开/收起 180–200ms 动效，关闭时保留一帧退出动画；`prefers-reduced-motion` 下全部关闭动效。

## 7. 技术约束落实

- 3D 舞台为固定定位全屏容器，左右导航与面板为绝对定位 Overlay；打开/关闭面板不改变 Canvas 尺寸，不触发场景重挂载（回归用例比较 Canvas 包围盒与 DOM 实例）。
- 相机仍为 `PerspectiveCamera`、FOV 50；本轮未修改相机与场景实现。窄屏竖屏（390×844）下全屏 Canvas 的取景距离达到既有 OrbitControls 上限，`data-camera-moving` 不会回落；该现象来自既有相机取景逻辑与竖屏长宽比，不是 UI 层改动，窄屏验收改为 Canvas 可见、透视相机与无横向溢出。
- UI 层只做状态映射与命令派发，业务调用仍为原 `shared/twin/*` 内核与 `logistics-model/*` 数据层。

## 8. 验证结果

完成日期：2026-10-31（Asia/Shanghai）。全部结果来自真实 Chrome / Playwright，截图由浏览器打开实际页面保存。

| 检查 | 结果 |
| --- | --- |
| `npm test` | 65/65 业务与模型测试通过，未修改库存、规划、执行内核 |
| `node_modules/.bin/tsc --noEmit -p tsconfig.json` | 通过 |
| `npm run build` | 生产构建通过（dist/） |
| `npx playwright test` | 10/10 通过（约 3 分钟），覆盖首页、工作区、面板契约、业务时间轴、园区图层与视角 |
| Canvas 稳定性 | 打开/切换面板前后 Canvas 包围盒一致（1440×1000 全屏），DOM 实例持续连接，未触发场景重建 |
| 布局溢出 | 1440/1280/1024/390 宽度均无横向溢出；面板内部只有 body 一个纵向滚动区 |
| 页面运行错误 | 验收脚本收集页面错误与 console error 均为 0 |

关键验收数据：默认 3D 全屏 Canvas 1440×1000；导航 56px ↔ 200px；主面板统一 420px；仿真控制条 64px，只在仿真模式出现；五个业务面板（库存查询、选中对象、仓库详情、调度规划、执行详情/记录/事件）共用同一 Panel Shell 与同一关闭/未保存确认规则。

窄屏说明：390×844 竖屏下全屏 Canvas 的长宽比使得既有相机取景距离超过 OrbitControls 上限（maxDistance 800），`data-camera-moving` 不会回落；这是既有相机取景逻辑与竖屏长宽比共同作用的结果，本轮未修改相机。相应 e2e 在窄屏改为断言 Canvas 可见、透视相机与无横向溢出。

## 9. 截图索引

完整截图与机器可读结果见 [workspace-verification/v2](workspace-verification/README.md)：

- 默认总览、导航展开、场景上下文与工具条：`01-default-desktop-1440.png`、`02-navigation-expanded.png`
- 库存查询、对象详情：`03-inventory-query.png`、`04-object-detail.png`
- 调度三步：`05-planning-demand.png`、`06-planning-compare.png`、`07-planning-review.png`
- 仿真：`08-simulation-idle.png`、`09-simulation-running.png`、`10-simulation-detail.png`、`11-events-panel.png`、`12-execution-history.png`
- 数据与生成：`13-data-management.png`、`14-generator-settings.png`
- 场景配置与图层：`15-scene-panel.png`、`16-layers-popover.png`
- 沉浸模式：`17-immersive.png`
- 桌面常见视口：`18-desktop-1280.png`、`18b-desktop-1024.png`
- 移动端：`19-mobile-default.png`、`20-mobile-inventory.png`、`21-mobile-planning.png`
- 回滚确认：`22-rollback-confirm.png`
- 机器可读检查项：`verification.json`

## 10. 已知边界与取舍

- 移动端（≤640px）右侧面板覆盖场景工具条，工具条在面板打开时不可点击；桌面端始终保留 44px 工具条列。
- 弹出层在窄屏会让开左侧导航轨道，宽度自适应收窄。
- 本轮未实现多批历史目录、只读回放或新的仿真能力；详情面板只呈现内核已有事实。
- 场景配置面板与“场景与图层”弹出层共用同一内容组件，仅容器不同，避免两套设置界面。

