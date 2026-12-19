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
      registerType: "autoUpdate",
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
          { src: `${base}icons/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any maskable" },
        ],
      },
      workbox: {
        // 应用壳与各省数据预缓存;图册 PNG/探针体量大(4MB+,通常只看当下一两张),
        // 不放进 install 期的 precache,改由 runtimeCaching 在首次用到时缓存。
        globPatterns: ["**/*.{js,css,html,png,bin,svg,woff2}"],
        globIgnores: ["atlas/**"],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith(`${base}atlas/`),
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
