import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import process from "node:process";
// solid-devtools is not yet compatible with Solid 2.0
// import devtools from "solid-devtools/vite";
import { VitePWA, type VitePWAOptions } from "vite-plugin-pwa";
import mkcert from "vite-plugin-mkcert";
import path from "path";

// Workbox silently SKIPS any file bigger than this (default 2 MiB) — it only
// prints a build warning. Skipped chunks aren't cached → lazy pages that need
// them (mermaid, docx, tiptap...) fail offline. Tune it after checking your
// real chunk sizes in the build output.
const MAX_PRECACHE_BYTES = 2.5 * 1024 * 1024;

const pwaOptions: Partial<VitePWAOptions> = {
  // (removed `mode: "development"` — it made production builds use the
  //  unminified dev Workbox runtime)
  base: "/",
  // "prompt": a new version waits until the user accepts it via ReloadPrompt.
  // (was previously switched to "autoUpdate" by the CLAIMS env var)
  registerType: "prompt", // autoUpdate the other way
  // Emergency kill-switch: build with SW_DESTROY=true to ship a service worker
  // that unregisters itself and clears caches for everyone.
  selfDestroying: process.env.SW_DESTROY === "true",
  includeAssets: ["favicon.svg"],
  workbox: {
    // PRECACHE = only what the app shell needs. Secondary lazy routes and
    // heavy chunks are cached on first visit via runtimeCaching below so SW
    // installation does not compete with weak connections.
    globPatterns: [
      "**/*.{js,css,html,woff2,svg,ico}",
      "icons/*.png",
    ],
    globIgnores: [
      // Heavy, rarely used chunks → cached on first use (runtimeCaching below).
      "**/diagram-renderer-*.js",
      "**/extensionsArr-*.js",
      "**/EditorPage-*.js",
      "**/QuizEditor-*.js",
      "**/PrintPage-*.js",
      "**/PrintCenter-*.js",
      "**/paged-print-*",
      // Secondary/admin lazy routes → cached on first use (runtimeCaching below).
      "**/Dashboard-*.js",
      "**/ManageSubjects-*.js",
      "**/ManageSections-*.js",
      "**/ManageAdmins-*.js",
      "**/SubjectHub-*.js",
      "**/LectureEditor-*.js",
      "**/ClassifierPage-*.js",
      "**/Stats-*.js",
      "**/Status-*.js",
      "**/Settings-*.js",
      "**/Profile-*.js",
      "**/Search-*.js",
      "**/Landing-*.js",
      "**/Login-*.js",
      "**/Privacy-*.js",
      // Print-only fonts are fetched & cached on demand via runtimeCaching below.
      "print/fonts/**",
      // Math fonts are cached on first use when a lecture contains formulas.
      "**/KaTeX_*.woff2",
      "**/src-*.js",
      "**/dist-*.js",
      // Unused font subsets (keep arabic + latin only).
      "**/*-vietnamese-*",
      "**/*-latin-ext-*",
    ],
    maximumFileSizeToCacheInBytes: MAX_PRECACHE_BYTES,
    runtimeCaching: [
      {
        // Hashed build chunks are immutable → safe to serve cache-first.
        urlPattern: ({ url }) =>
          url.pathname.startsWith("/assets/") &&
          /\.(js|css)$/.test(url.pathname),
        handler: "CacheFirst",
        options: {
          cacheName: "lazy-chunks-v2",
          expiration: { maxEntries: 80, maxAgeSeconds: 60 * 24 * 60 * 60 },
          cacheableResponse: { statuses: [0, 200] },
          plugins: [
            {
              cacheWillUpdate: async ({ request, response }) => {
                if (!response || response.status !== 200) return null;
                const type = (response.headers.get("content-type") || "").toLowerCase();
                const pathname = new URL(request.url).pathname;
                if (pathname.endsWith(".css")) {
                  return type.includes("css") ? response : null;
                }
                return type.includes("javascript") || type.includes("ecmascript")
                  ? response
                  : null;
              },
            },
          ],
        },
      },
      {
        // KaTeX math fonts: cached on first use instead of bloating first-visit precache.
        urlPattern: ({ url }) =>
          url.pathname.startsWith("/assets/KaTeX_") &&
          /\.woff2$/.test(url.pathname),
        handler: "CacheFirst",
        options: {
          cacheName: "katex-fonts",
          expiration: { maxEntries: 30, maxAgeSeconds: 90 * 24 * 60 * 60 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        // Print-only fonts: cached on first use instead of bloating first-visit precache.
        urlPattern: ({ url }) => url.pathname.startsWith("/print/fonts/"),
        handler: "CacheFirst",
        options: {
          cacheName: "print-fonts",
          expiration: { maxEntries: 20, maxAgeSeconds: 90 * 24 * 60 * 60 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        // Subject icons change periodically — serve instantly from cache and
        // refresh in the background so updates appear without renaming files.
        urlPattern: ({ url }) => url.pathname.startsWith("/subjectsIcons/"),
        handler: "StaleWhileRevalidate",
        options: {
          cacheName: "subjects-icons-v1",
          expiration: { maxEntries: 100, maxAgeSeconds: 7 * 24 * 60 * 60 },
          cacheableResponse: { statuses: [200] },
          plugins: [
            {
              cacheWillUpdate: async ({ response }) => {
                if (!response || response.status !== 200) return null;
                const type = response.headers.get("content-type") || "";
                return type.startsWith("image/") ? response : null;
              },
            },
          ],
        },
      },
      {
        urlPattern: ({ request }) => request.destination === "image",
        handler: "CacheFirst",
        options: {
          cacheName: "images-v2",
          expiration: { maxEntries: 600, maxAgeSeconds: 60 * 24 * 60 * 60 },
          cacheableResponse: { statuses: [0, 200] },
          plugins: [
            {
              cacheWillUpdate: async ({ response }) => {
                if (!response) return null;
                if (response.type === "opaque") return response;
                if (response.status !== 200) return null;
                const type = response.headers.get("content-type") || "";
                return type.startsWith("image/") ? response : null;
              },
            },
          ],
        },
      },
      {
        urlPattern: ({ request }) => request.destination === "audio",
        handler: "CacheFirst",
        options: {
          cacheName: "audio",
          rangeRequests: true, // <audio> sends Range requests
          expiration: { maxEntries: 30 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
    ],
    cleanupOutdatedCaches: true,
    // Any navigation (refresh/deep link) offline → serve the cached app shell,
    // except static build assets, SW scripts, and manifest.
    navigateFallback: "index.html",
    navigateFallbackDenylist: [
      /^\/assets\//,
      /^\/sw\.js$/,
      /^\/workbox-/,
      /^\/manifest\.webmanifest$/,
    ],
  },
  manifest: {
    name: "Nova App",
    short_name: "Nova App",
    id: "NovaApp",
    description: "تطبيق فريق نوڤا لطلاب الطب البشري في جامعة طرطوس ✨❤️",
    display_override: ["standalone", "window-controls-overlay"],
    theme_color: "#ffffff",
    background_color: "#ffffff",
    icons: [
      {
        src: "/icons/icon-72x72.png",
        sizes: "72x72",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-96x96.png",
        sizes: "96x96",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-128x128.png",
        sizes: "128x128",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-144x144.png",
        sizes: "144x144",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-152x152.png",
        sizes: "152x152",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-384x384.png",
        sizes: "384x384",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-icon-384x384.png",
        sizes: "384x384",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  },
  devOptions: {
    enabled: process.env.SW_DEV === "true",
    /* when using generateSW the PWA plugin will switch to classic */
    type: "module",
    navigateFallback: "index.html",
  },
};

export default defineConfig({
  define: {
    __RELOAD_SW__: JSON.stringify(
      process.env.RELOAD_SW === "true" ? "true" : "false",
    ),
    __DATE__: JSON.stringify(new Date().toISOString()),
  },
  build: {
    sourcemap: process.env.SOURCE_MAP === "true",
    // Lowest floor Tailwind v4 can run on (it needs cascade layers:
    // Chrome 99 / Safari 15.4 / Firefox 97). "esnext" shipped untouched
    // modern syntax and native CSS nesting, which broke older devices
    // (e.g. all heading colors lived inside nested CSS rules).
    target: ["chrome99", "safari15.4", "firefox97"],
    cssTarget: ["chrome99", "safari15.4", "firefox97"],
    // polyfillDynamicImport: false,
  },
  plugins: [
    mkcert(),
    tailwindcss(),
    solid(),
    // devtools({ autoname: true }), // re-enable once solid-devtools supports Solid 2.0
    VitePWA(pwaOptions),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
