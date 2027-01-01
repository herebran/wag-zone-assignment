import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * The Vite config. `pnpm dev` serves the app with hot reload, and `pnpm build` writes dist/ for any static host. The
 * code is in app/, which `@/` points to.
 *
 * The build also writes a service worker (dist/sw.js, by Workbox). It keeps a copy of every file in the browser, so the
 * app works without a connection after the first visit. Browsers only run a service worker on https or on localhost.
 */
export default defineConfig({
    define: {
        __GIT_COMMIT__: JSON.stringify(readGitCommit()),
    },
    plugins: [
        react(),
        VitePWA({
            registerType: 'prompt',
            manifest: {
                name: 'Zone Assignment',
                short_name: 'Zone Assignment',
                description: 'The Walgreens Priority Zone Assignment board for pharmacy operations managers.',
                theme_color: '#1e5ba5',
                background_color: '#f4f2ef',
                display: 'standalone',
                icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
            },
            workbox: {
                // Everything the build writes: the page, its scripts, the icons and the fonts.
                globPatterns: ['**/*.{html,js,css,svg,png,woff2}'],
            },
        }),
    ],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./app', import.meta.url)),
        },
    },
    build: {
        // The app is one script, and the service worker keeps it in the browser, so splitting it gains nothing. This
        // raises the size warning to fit it (about a megabyte). Only what writes a PDF and what reads one are scripts
        // of their own, each loaded when it is first asked for. What reads one runs in a worker, a third script.
        chunkSizeWarningLimit: 1500,
    },
});

/**
 * The commit the site is built from, in the short form GitHub shows ('51925e8'), for the footer. Cloudflare's builds
 * give it in WORKERS_CI_COMMIT_SHA; anywhere else git is asked. '' when neither knows, and the footer shows the
 * version alone.
 */
function readGitCommit(): string {
    try {
        const commit =
            process.env.WORKERS_CI_COMMIT_SHA ||
            execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        return commit.trim().slice(0, 7);
    } catch {
        // No git, or files copied out of the repository.
        return '';
    }
}
