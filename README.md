# EVOLUTION OS · 三维仓储工作台

在同一组三维仓库中查询库存、对比收放货方案并跟随叉车执行任务。应用采用英文界面、浅色方角面板和透视相机。规划与仿真都在浏览器本地运行，无需业务后端、模型密钥或 Python。当前每批限单仓、单叉车、最多 10 托，未接入真实设备或 WMS/TMS。

## 客户演示

- **手动讲解**　打开根路径 `/`，在 **Overview** 上用 **Compare total time** 和 **Compare empty travel** 切换指标，再点 **Start demo**。
- **直接播放**　分享站点的 `/?demo=1` 地址。场景就绪后自动播放优化方案，默认 12 倍速，预计约 56 秒。

02 仓的同一台叉车要完成 3 托入库和 3 托出库。优化方案执行到第 41 秒时，叉车载货停机。托盘留在货叉上，相关货位保持预留。第 89 秒设备自动恢复并继续原任务。48 秒的模拟停机在默认倍速下约为 4 秒。

| [固定演示场景](src/features/digital-twin/demo/scenario.ts) | Baseline | Optimized | 降幅 |
| --- | ---: | ---: | ---: |
| Empty travel · 叉车未载货时行驶的距离 | 266.1 m | 149.3 m | 43.9% |
| Total time · 含停机的模拟总时长（分∶秒） | 12:54 | 11:15 | 12.8% |

两套方案使用相同的初始库存、订单和停机时段。以上数字仅代表这组模拟数据，实际仓库的收益需要实测。

点 **Stop** 或 **Restart** 可暂停在停机或恢复时刻，点 **Resume demo** 继续。**Results** 可直达结果，选择 **Play baseline** 回看基准方案，或用 **Export run** 下载本次执行记录。演示使用独立库存，进入时会暂停工作台中正在运行的仿真。点 **Exit demo** 或按 Esc 返回工作台，演示数据不会写入工作库存。

## 本地启动与验证

使用 Node.js 22.12 或更新版本，在仓库根目录运行以下命令。

~~~sh
npm ci
npm run dev
~~~

开发地址以终端输出为准，默认可打开[工作台](http://127.0.0.1:5173/)或[自动演示](http://127.0.0.1:5173/?demo=1)。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 模型、库存、规划、执行及演示可复现性测试 |
| `npm run build` | TypeScript 类型检查和 Vite 构建，输出至 `dist/` |
| `npm run preview` | 在 <http://127.0.0.1:8000/> 预览已有构建，可用 `HOST`、`PORT` 调整地址 |
| `npm start` | 先构建，再启动上述静态服务 |
| `npm run test:browser` | 重新构建并使用本机 Chrome 运行 Playwright，包含[演示流程测试](e2e/customer-demo.spec.ts) |

## Vercel 部署

导入代码仓库时将 **Root Directory** 设为包含 `package.json` 和 [vercel.json](vercel.json) 的仓库根目录。项目配置已指定 Vite、构建命令 `npm run build` 和输出目录 `dist`。选择符合上述版本要求的 Node.js 即可，静态部署无需运行 `npm start`。

部署后分别打开生产域名的 `/` 和 `/?demo=1`，检查手动入口、自动播放、停机恢复及结果对比。分享给客户前，可在新浏览器会话里用同一链接复查。

也可用 `docker compose up --build` 在本地 8000 端口提供静态页面。自建 HTTPS 可配置 `WAREHOUSE_DOMAIN`，启用 [Compose](compose.yaml) 的 `https` profile 和 [Caddyfile](deploy/Caddyfile)。

## 工作台与数据迁移

顶部导航的 **Inventory** 用于查询库存，**Planning** 用于对比方案，**Simulation** 用于控制执行及查看记录，**Scene** 用于调整视角和图层。

工作库存和最近一次执行检查点保存在当前浏览器的 `localStorage`。**不同浏览器、域名、协议或端口之间不会自动同步。** 本地、Vercel 预览域名和生产域名各自保存数据。

- 仅迁移库存时，在原地址打开 **Data manager → Export inventory**，再到新地址使用 **Import inventory**。
- 有在途托盘时，使用 **Data manager → Export full run**，再在目标地址选择 **Restore run**。其他执行记录可从 **Simulation → Run history → Export run** 导出。恢复前先备份目标端库存。

兼容入口 `/logistics-model.html` 与根路径加载相同应用，同源时共用存储。迁移旧 5174 端口的数据可用 `npm run dev:logistics` 启动原地址。保留 `npm run build:logistics`（输出至 `dist-logistics-model/`）和 `npm run test:logistics`。

## 源码与资料

- [工作区与演示](src/features/digital-twin/) · [三维模型与几何](src/logistics-model/) · [库存、规划与执行内核](shared/twin/) · [样例与测试](logistics-model/)
- [镜头约定](AGENTS.md) · [模型说明](logistics-model/README.md) · [暂存与规划](docs/logistics-staging-planning.md) · [任务执行](docs/logistics-task-execution.md) · [业务事件](docs/logistics-business-flow.md)
- [早期布局设计](docs/workspace-v2-refactor.md)和[历史验收记录](docs/digital-twin-workspace.md)保留供参考，旧界面截图与现版有差异。
