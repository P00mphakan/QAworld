import { MemoryFileStore } from './memoryFileStore.js';
import type { DataStore } from './types.js';
import { UpstashRedisStore } from './upstashRedisStore.js';

let storeInstance: DataStore | null = null;

function createStore(): DataStore {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (upstashUrl && upstashToken) {
    return new UpstashRedisStore(upstashUrl, upstashToken);
  }

  const kvUrl = process.env.KV_REST_API_URL?.trim();
  const kvToken = process.env.KV_REST_API_TOKEN?.trim();
  if (kvUrl && kvToken) {
    return new UpstashRedisStore(kvUrl, kvToken);
  }

  return new MemoryFileStore();
}

export function getStore(): DataStore {
  if (!storeInstance) {
    storeInstance = createStore();
  }
  return storeInstance;
}

export async function getReadyStore(): Promise<DataStore> {
  const store = getStore();
  await store.seedIfEmpty();
  return store;
}
