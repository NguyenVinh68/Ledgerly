import { createApp, createLimiters } from "./app";
import { loadConfig } from "./config";
import { createPool } from "./db";

export function createVercelApp() {
  const config = loadConfig();
  return createApp({
    config,
    db: createPool(config.databaseUrl, config.dbPoolSize),
    limiters: createLimiters(),
  }, { logRequests: true });
}
