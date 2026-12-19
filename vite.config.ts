import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function resolvePublicConvexUrl(mode: string): string {
  const loaded = loadEnv(mode, process.cwd(), '');
  const candidates = [
    process.env.VITE_CONVEX_URL,
    process.env.CONVEX_URL,
    loaded.VITE_CONVEX_URL,
    loaded.CONVEX_URL,
  ];
  for (const raw of candidates) {
    if (typeof raw === 'string' && raw.trim().startsWith('https://')) {
      return raw.trim().replace(/\/$/, '');
    }
  }
  return '';
}

export default defineConfig(({ mode }) => {
  const publicConvexUrl = resolvePublicConvexUrl(mode);

  return {
    define: {
      __PUBLIC_CONVEX_URL__: JSON.stringify(publicConvexUrl),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'SRG Música',
          short_name: 'SRG Música',
          description:
            'Plataforma de control diario, mensual y reportes de producciones musicales con sincronización en tiempo real.',
          theme_color: '#1E4178',
          background_color: '#F4F7FC',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'any',
          start_url: '/',
          scope: '/',
          lang: 'es',
          prefer_related_applications: false,
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
        },
        devOptions: {
          enabled: true,
          type: 'module',
          suppressWarnings: true,
        },
      }),
      // When HMR is disabled (or before Vite 8 WS connects), vite-plugin-pwa's injected
      // dev-sw HMR script throws SendBeforeConnectError via import.meta.hot.send().
      // Service worker registration is already handled directly in src/main.tsx via virtual:pwa-register.
      {
        name: 'fix-vite8-pwa-dev-hmr',
        apply: 'serve',
        enforce: 'post',
        transformIndexHtml: {
          order: 'post',
          handler(html: string): string {
            return html.replace(
              /<script\s+id="vite-plugin-pwa:register-dev-sw"[\s\S]*?<\/script>\s*/gi,
              ''
            );
          },
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules\/(react|react-dom|scheduler)\//,
              },
              {
                name: 'vendor-convex',
                test: /node_modules\/convex\//,
              },
              {
                name: 'vendor-dexie',
                test: /node_modules\/(dexie|dexie-react-hooks)\//,
              },
              {
                name: 'vendor-charts',
                test: /node_modules\/(recharts|d3-|victory-vendor)\//,
              },
              {
                name: 'vendor-pdf',
                test: /node_modules\/(jspdf|jspdf-autotable)\//,
              },
              {
                name: 'vendor-docx',
                test: /node_modules\/docx\//,
              },
              {
                name: 'vendor-zip',
                test: /node_modules\/(jszip|pako)\//,
              },
              {
                name: 'vendor-icons',
                test: /node_modules\/lucide-react\//,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
