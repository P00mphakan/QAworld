import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApp } from './app.js';
import { detectLanInfo } from './lan.js';
import { getReadyStore } from './store/index.js';
import { MemoryFileStore } from './store/memoryFileStore.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST?.trim() || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

async function main(): Promise<void> {
  const store = await getReadyStore();
  const app = createApp();

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');

    if (fs.existsSync(distDir)) {
      app.use(
        '/assets',
        express.static(path.join(distDir, 'assets'), {
          maxAge: '365d',
          immutable: true,
        }),
      );
      app.use(express.static(distDir, { index: false }));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        if (fs.existsSync(indexPath)) {
          res.setHeader('Cache-Control', 'no-cache');
          res.sendFile(indexPath);
          return;
        }
        next();
      });
    } else {
      console.warn('[server] dist/ directory not found; run `npm run build` for production UI.');
    }
  }

  const server = app.listen(PORT, HOST, () => {
    const lan = detectLanInfo(PORT);
    const pinEnabled = Boolean(process.env.ADMIN_PIN?.trim());
    console.log('');
    console.log('DENT QA LIVE ready');
    console.log(`  Local:    http://localhost:${PORT}`);
    if (lan.preferredBaseUrl) {
      console.log(`  Network:  ${lan.preferredBaseUrl}   <- phones use this (QR)`);
    }
    console.log(
      `  Store:    ${store.mode} (${store.persistent ? 'persistent' : 'memory-only'})`,
    );
    console.log(
      `  Admin:    ${pinEnabled ? 'PIN cookie required' : 'open (set ADMIN_PIN to lock)'}`,
    );
    console.log('');
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const shutdown = async (signal: string) => {
    console.log(`[server] ${signal} received, flushing and closing...`);
    server.close(async () => {
      if (store instanceof MemoryFileStore) {
        await store.flush();
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
