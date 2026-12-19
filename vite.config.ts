import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

/** GitHub Pages 项目页固定挂在 /climate/ 下,base 同时决定静态资源与 SW 作用域。 */
const base = "/climate/";

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // prompt:新版本等用户点「立即更新」再接管;autoUpdate 会静默换 SW,旧页面可能一直用旧缓存。
      registerType: "prompt",
      // 注册交给 UpdatePrompt 里的 virtual:pwa-register/react,不再额外注入 registerSW.js。
      injectRegister: null,
      includeAssets: ["icons/*.png"],
      manifest: {
        name: "旅居气候对比 · 六省气候图册",
        short_name: "旅居气候",
        description:
          "六省旅居气候地图册与城市气候对比：宜居度等值面、逐月气温带、相对湿度、多城折线。",
        lang: "zh-CN",
        start_url: base,
        scope: base,
        display: "standalone",
        orientation: "any",
        background_color: "#f5f3ee",
        theme_color: "#f5f3ee",
        icons: [
          { src: `${base}icons/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
          { src: `${base}icons/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
          // maskable 单独一张:满底 + 内容收进安全区,避免被 Android 裁成圆后切掉图案。
          { src: `${base}icons/icon-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // 应用壳与各省图册数据(等值线 / 元信息)预缓存,离线也能打开并读数;
        // 图册 PNG/探针体量大(约 4MB,通常只看当下一两张)不放进 install 期 precache,
        // 改由 runtimeCaching 在首次用到时缓存。
        globPatterns: ["**/*.{js,css,html,png,bin,svg,woff2}"],
        globIgnores: ["atlas/**"],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        // 首次安装完成后立即接管当前页面;更新仍需用户点「立即更新」才会 skipWaiting。
        clientsClaim: true,
        runtimeCaching: [
          {
            // 注意:这里会被 workbox-build 用 toString() 序列化进 sw.js,函数体内不能引用
            // 本文件的局部变量(如 base)——sw.js 作用域里没有它,每次导航都会抛
            // ReferenceError 导致路由失效、图册永远进不了运行时缓存。
            // 改用 SW 自身地址(如 /climate/sw.js)推出 atlas/ 前缀,改 base 时无需同步。
            urlPattern: ({ url }) =>
              url.pathname.startsWith(new URL("atlas/", self.location.href).pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "climate-atlas",
              expiration: { maxEntries: 200 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    // 预生成的省域等值线数据较大,抬高告警阈值避免噪音。
    chunkSizeWarningLimit: 4096,
  },
});
