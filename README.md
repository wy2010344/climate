# 旅居气候对比 · 六省气候图册

把「旅居选城」做成一张可交互的气候地图册，并打包成可安装到手机桌面的 PWA。部署在 GitHub Pages：<https://wy2010344.github.io/climate/>

## 能做什么

- **气候图册**：云南、广东、广西、贵州、四川、重庆六省的宜居度连续等值面，叠加等高线、等温线、等降水线、等湿度线与人口等值线；悬停或点按任意位置即时读出该点的气温、湿度、宜居度与海拔，点按可固定读数方便对比。滚轮 / 双指可放大（1–5×），放大后拖动平移，文字标注反向缩放保持字号。气温图层含 1 月 / 7 月 / 年均 / 最低温 / 最高温。
- **单城气候带**：12 个月最低→最高温色带 + 月均温折线，x 轴对齐逐月相对湿度。
- **多城对比**：任意勾选多城同屏叠折线，温度 / 湿度指标可切换，折线起始月全局可调。
- **推荐排行**：按避寒、避暑、少雨、湿度、空气、医疗、交通等权重给全部城市打分排序，附逐月舒适度日历。可限定**旅居时段**（全年 / 盛夏 7–8 月 / 避寒 12–2 月 / 自定义起始月与月数），按所选月份平均舒适度重排并高亮日历；支持**硬条件一票否决**筛选（民航机场 / 铁路客运 / 三级医院 / 无台风 / 非高地震区 / 无地灾风险 / 租金上限 / 海拔上限）。
- **移动端细节**：城市列表支持搜索、省份筛选、排序与同一套硬条件筛选；关键状态（视图、选中城市、已选城市、指标、起始月）同步到 URL hash，刷新不丢，顶栏 / 侧栏提供「分享」按钮（系统分享面板或复制链接）；可安装到桌面（Chromium 弹安装提示，iOS 提示「分享 → 添加到主屏幕」）；适配 iPhone 安全区。
- **离线可用**：图册的底图、等值线与探针读数全部预生成，城市数据随站点打包，不依赖在线地图瓦片。
- **数据与方法**：侧栏「数据与方法」随时查看来源、两套统计口径、图册生成流程与复现命令。

![旅居气候对比](docs/climate.png)

## 技术栈

React 19 + TypeScript + Vite 7 + Tailwind CSS 4，PWA 用 `vite-plugin-pwa`（Workbox generateSW，prompt 更新模式），CI 用 GitHub Actions 部署到 Pages。图册底图与等值线全部预生成，图表与图册交互自绘 SVG / Canvas，运行时不请求在线地图瓦片，无后端、无 API key。

## 本地开发

```bash
pnpm install
pnpm dev        # http://localhost:5173/climate/
pnpm build      # 类型检查 + 静态产物到 dist/
pnpm preview    # 预览构建产物
pnpm typecheck  # 仅类型检查
```

> 站点挂在子路径 `/climate/` 下，本地 dev / preview 也要带这个前缀访问。

## 数据与可复现性

- 气温：ERA5 1995–2024 逐月；湿度 / 环境：ERA5 2023–2025；PM2.5：CAMS 2023–2025。两套口径在界面与说明中分开标注，不可混算。
- 图册底图：行政边界来自阿里云 DataV.GeoAtlas，高程来自 AWS Terrain Tiles，均在构建期写入等值线与分层设色底图；城市档案为公开资料人工整理，仅作参考。
- `src/lib/climate/` 是纯数据层（站点、逐月气温、环境、空气、评分、URL 状态与图册等值线），与 UI 解耦。
- 图册是预生成资源，生成脚本在 `scripts/`：

```bash
# 重新生成六省图册（TS 等值线 + PNG + 探针二进制）
pnpm build:atlas
# 校验宜居度场与评分模型一致性（CI 也会跑）
pnpm verify:atlas
# 新增城市时抓取数据
node scripts/fetch-city-data.mjs <cityId> <lat> <lon>
node scripts/fetch-city-air.mjs <cityId> <lat> <lon>
```

PWA 图标由 `node scripts/generate-icons.mjs` 生成（含独立 maskable 图标），纯 Node 无图像库依赖。

## 部署

`main` / `master` 分支推送后，`.github/workflows/deploy.yml` 自动校验数据一致性、构建 `dist/` 并发布到 GitHub Pages。首次使用需在仓库 Settings → Pages 把 Build and deployment 的 Source 设为 **GitHub Actions**。

PWA 采用 `prompt` 更新：新 Service Worker 就绪后顶部出现「有新版本 · 立即更新」，不会在后台静默替换旧页面。应用壳与各省图册数据（等值线 / 元信息）预缓存；图册 PNG / 探针（约 4MB）改为首次查看时缓存（CacheFirst），减轻首次安装负担。
