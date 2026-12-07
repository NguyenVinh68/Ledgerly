import path from "node:path";
import { createApp, createLimiters } from "./app";
import { purgeExpiredSessions } from "./auth/sessions";
import { loadConfig } from "./config";
import { createPool } from "./db";
import { migrate } from "./migrate";

async function main() {
  const config = loadConfig();
  const log = (msg: string) => console.log(JSON.stringify({ t: new Date().toISOString(), level: "info", msg }));

  if (process.env.AUTO_MIGRATE !== "false") {
    const result = await migrate(config.databaseUrl, path.resolve("db/migrations"), log);
    if (result.applied.length) log(`đã áp dụng ${result.applied.length} migration: ${result.applied.join(", ")}`);
  }

  const db = createPool(config.databaseUrl, config.dbPoolSize);
  await db.query("SELECT 1"); // fail fast: sai DATABASE_URL thì báo lỗi ngay lúc khởi động, không đợi request đầu tiên

  const limiters = createLimiters();
  const app = createApp({ config, db, limiters }, { staticDir: path.resolve("dist/client"), logRequests: true });
  const server = app.listen(config.port, () => log(`Ledgerly đang chạy ở http://localhost:${config.port} (${config.env})`));

  const purge = setInterval(() => purgeExpiredSessions(db).catch(error => console.error("purge sessions:", error)), 60 * 60_000);
  purge.unref();

  // Tắt êm: ngừng nhận kết nối mới, đợi request đang chạy xong, đóng pool. Quá 10 giây thì thoát cứng.
  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    log(`nhận ${signal}, đang tắt…`);
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close(() => {
      clearInterval(purge);
      Object.values(limiters).forEach(l => l.stop());
      db.end().finally(() => process.exit(0));
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

// Lỗi không bắt được = trạng thái tiến trình không còn đáng tin: ghi log rồi thoát để Docker/systemd khởi động lại sạch.
process.on("unhandledRejection", reason => {
  console.error("unhandledRejection:", reason);
  process.exit(1);
});
process.on("uncaughtException", error => {
  console.error("uncaughtException:", error);
  process.exit(1);
});

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
