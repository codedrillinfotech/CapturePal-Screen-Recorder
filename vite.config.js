// vite.config.js
import { defineConfig } from 'vite';
import { resolve } from 'path';
import { viteStaticCopy } from 'vite-plugin-static-copy';

export default defineConfig({
    base: './',
    publicDir: 'public',
    plugins: [
        viteStaticCopy({
            targets: [
                // FFmpeg core files
                {
                    src: 'node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.js',
                    dest: 'ffmpeg',
                    rename: 'ffmpeg-core.js'
                },
                {
                    src: 'node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.wasm',
                    dest: 'ffmpeg',
                    rename: 'ffmpeg-core.wasm'
                },
                // The worker file is not included in the current version, so we'll skip it
                // and handle its absence in the code
                // HTML files
                {
                    src: 'src/*.html',
                    dest: './',
                    overwrite: true
                },
                // Icons
                {
                    src: 'icons/*',
                    dest: 'icons',
                    overwrite: true
                },
                // Manifest with transformations
                {
                    src: 'manifest.json',
                    dest: '.',
                    transform: (content) => {
                        const manifest = JSON.parse(content);

                        // Set popup path
                        manifest.action.default_popup = 'popup.html';

                        // Configure accessible resources
                        manifest.web_accessible_resources = [
                            {
                                resources: [
                                    'popup.html',
                                    'preview.html',
                                    'popup-script.js',
                                    'preview.js',
                                    'ffmpeg-loader.js',
                                    'ffmpeg-init.js',
                                    'ffmpeg/ffmpeg-core.js',
                                    'ffmpeg/ffmpeg-core.wasm'
                                ],
                                matches: ['<all_urls>'],
                                use_dynamic_url: true
                            }
                        ];

                        // Set content security policy
                        manifest.content_security_policy = {
                            "extension_pages": "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"
                        };

                        return JSON.stringify(manifest, null, 2);
                    }
                }
            ]
        })
    ],
    build: {
        target: 'esnext',
        outDir: 'dist',
        emptyOutDir: true,
        rollupOptions: {
            input: {
                popup: resolve(__dirname, 'src/popup.html'),
                'popup-script': resolve(__dirname, 'src/popup-script.js'),
                preview: resolve(__dirname, 'src/preview.html'),
                background: resolve(__dirname, 'src/background.js'),
                'ffmpeg-loader': resolve(__dirname, 'src/ffmpeg-loader.js'),
                'ffmpeg-init': resolve(__dirname, 'src/ffmpeg-init.js')
            },
            output: {
                manualChunks: undefined,
                entryFileNames: '[name].js',
                chunkFileNames: 'assets/[name].[hash].js',
                assetFileNames: (assetInfo) => {
                    if (!assetInfo.name) return 'assets/[name].[hash][extname]';

                    // Keep FFmpeg files in root
                    if (assetInfo.name.endsWith('.wasm') ||
                        assetInfo.name.includes('ffmpeg')) {
                        return `[name][extname]`;
                    }

                    // Other assets in assets directory
                    return 'assets/[name].[hash][extname]';
                }
            }
        },
        sourcemap: process.env.NODE_ENV !== 'production'
    }
});
