# 数字孪生工作区

本轮最新交付见 [工业空间工作台 V2.0 重构](workspace-v2-refactor.md)、[审计、入口映射与架构说明](workspace-refactor-audit.md) 和 [浏览器验证与截图](workspace-verification/README.md)。

一级业务模式为园区总览、库存查询、调度规划、仿真执行、场景配置。场景与图层是右上角场景工具中的锚定 Popover，同一设置内容也作为右侧工作面板打开。主面板由 workspaceState 统一管理；对象/事件/记录使用右侧 Drawer 风格面板，数据与生成配置使用模态对话框，规划使用三步工作台。恢复样例、提交规划和回滚经过统一确认。

切换模式保留仓库、对象选择和镜头；只有显式场景工具、对象定位和执行跟随改变取景。普通模式与面板不改变 Canvas 大小或实例。相机保持 PerspectiveCamera、FOV 50。规划路线来自原求解器的真实空驶/载货路径，不写库存。

库存/规划/执行和业务事件沿用 shared/twin 原内核。执行中限制库存写入，继续允许查询和导出。回滚保留历史事件并恢复执行前库存。只保留最近一批执行；独立历史状态重建和只读回放尚未实现，恢复执行文件会替换当前库存。

验证入口：npm test、npm run build、npx playwright test（先构建）或 npm run test:browser。
