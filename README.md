# 旅居气候对比 · 六省气候图册

把「旅居选城」做成一张可交互的气候地图册，并打包成可安装到手机桌面的 PWA。部署在 GitHub Pages：<https://wy2010344.github.io/climate/>

## 能做什么

- **气候图册**：云南、广东、广西、贵州、四川、重庆六省的宜居度连续等值面，叠加等高线、等温线、等降水线、等湿度线与人口等值线；鼠标/手指移到任意位置可即时读出该点的气温、湿度、宜居度与海拔。气温图层含 1 月 / 7 月 / 年均 / 最低温 / 最高温。
- **单城气候带**：12 个月最低→最高温色带 + 月均温折线，x 轴对齐逐月相对湿度。
- **多城对比**：任意勾选多城同屏叠折线，温度 / 湿度指标可切换，折线起始月全局可调。
- **推荐排行**：按避寒、避暑、少雨、湿度、空气、医疗、交通等权重给全部城市打分排序，附逐月舒适度日历。

![旅居气候对比](docs/climate.png)

## 技术栈

React 19 + TypeScript + Vite 7 + Tailwind CSS 4，PWA 用 `vite-plugin-pwa`（Workbox generateSW），CI 用 GitHub Actions 部署到 Pages。地图底图用 Leaflet 叠加免 key 瓦片，主体图表与等值面全部自绘 SVG / Canvas，无后端、无 API key。

## 本地开发

```bash
pnpm install
pnpm dev        # http://localhost:5173/climate/
pnpm build      # 类型检查 + 静态产物到 dist/
pnpm preview    # 预览构建产物
```

> 站点挂在子路径 `/climate/` 下，本地 dev / preview 也要带这个前缀访问。

## 数据与可复现性

- 气温：ERA5 1995–2024 逐月；湿度 / 环境：ERA5 2023–2025；PM2.5：CAMS 2023–2025。
- `src/lib/climate/` 是纯数据层（站点、逐月气温、环境、空气、评分与图册等值线），与 UI 解耦。
- 图册是预生成资源，生成脚本在 `scripts/`：

```bash
# 重新生成六省图册（TS 等值线 + PNG + 探针二进制）
pnpm build:atlas
# 校验宜居度场与评分模型一致性
pnpm verify:atlas
# 新增城市时抓取数据
node scripts/fetch-city-data.mjs <cityId> <lat> <lon>
node scripts/fetch-city-air.mjs <cityId> <lat> <lon>
```

PWA 图标由 `node scripts/generate-icons.mjs` 生成，纯 Node 无图像库依赖。

## 部署

`main` / `master` 分支推送后，`.github/workflows/deploy.yml` 自动构建 `dist/` 并发布到 GitHub Pages。首次使用需在仓库 Settings → Pages 把 Build and deployment 的 Source 设为 **GitHub Actions**。离线缓存由 Service Worker 接管，图册资源与数据一并预缓存，装到桌面后可离线查看。
