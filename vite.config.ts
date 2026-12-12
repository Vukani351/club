import { federation } from '@module-federation/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const shellOrigin = mode === 'production'
    ? env.VITE_MFE_PRODUCTION_SHELL_ORIGIN?.trim() || 'https://bookeeper-bey0.onrender.com'
    : env.VITE_MFE_SHELL_ORIGIN?.trim() || 'http://localhost:8080';
  const cors = shellOrigin ? { origin: shellOrigin } : true;

  return {
    plugins: [
      react(),
      federation({
        name: 'book_club_mfe',
        filename: 'assets/remoteEntry.js',
        manifest: true,
        dts: false,
        exposes: {
          './BookClubMfe': './src/mfe/BookClubMfe.tsx',
          './ClubDirectoryEntry': './src/mfe/ClubDirectoryEntry.tsx',
          './ClubWorkspaceEntry': './src/mfe/ClubWorkspaceEntry.tsx',
          './ReadingProgressEntry': './src/mfe/ReadingProgressEntry.tsx',
          './mount': './src/mfe/index.ts',
          './mountEntries': './src/mfe/mountEntries.tsx',
          './supabaseClient': './src/lib/supabase.ts',
          './types': './src/types/bookClub.ts',
        },
      }),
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
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      target: 'esnext',
    },
    server: {
      port: 3001,
      host: '0.0.0.0',
      cors,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      port: 3001,
      host: '0.0.0.0',
      cors,
      allowedHosts: ['club-akv2.onrender.com'],
    },
  };
});
