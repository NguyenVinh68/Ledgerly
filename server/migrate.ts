import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import mysql from "mysql2/promise";

/**
 * Migration thuần SQL: mỗi file db/migrations/NNNN_ten.sql chạy đúng một lần, theo thứ tự tên file.
 * - Bảng schema_migrations nhớ file nào đã chạy (kèm checksum để phát hiện file bị sửa sau khi đã áp dụng).
 * - GET_LOCK chặn hai tiến trình (hai container) cùng migrate một lúc.
 * - Mỗi file được chạy trong MỘT lần gọi (multipleStatements chỉ bật ở kết nối migration này, file do bạn viết).
 */
export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export async function migrate(databaseUrl: string, dir = path.resolve("db/migrations"), log: (msg: string) => void = () => {}): Promise<MigrationResult> {
  const conn = await mysql.createConnection({ uri: databaseUrl, multipleStatements: true, charset: "utf8mb4" });
  const result: MigrationResult = { applied: [], skipped: [] };
  try {
    const [[lock]] = (await conn.query("SELECT GET_LOCK('ledgerly_migrate', 60) AS got")) as [{ got: number }[], unknown];
    if (!lock || lock.got !== 1) throw new Error("Không lấy được khóa migration (có tiến trình khác đang migrate?).");

    await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(120) NOT NULL PRIMARY KEY,
      checksum CHAR(64) NOT NULL,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    const [doneRows] = (await conn.query("SELECT version, checksum FROM schema_migrations")) as [{ version: string; checksum: string }[], unknown];
    const done = new Map(doneRows.map(r => [r.version, r.checksum]));

    const files = (await readdir(dir)).filter(f => /^\d{4}_.+\.sql$/.test(f)).sort();
    for (const file of files) {
      const sql = await readFile(path.join(dir, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = done.get(file);
      if (previous) {
        if (previous !== checksum) throw new Error(`Migration ${file} đã được áp dụng nhưng nội dung đã bị sửa. Hãy tạo file migration MỚI thay vì sửa file cũ.`);
        result.skipped.push(file);
        continue;
      }
      log(`áp dụng ${file}`);
      await conn.query(sql);
      await conn.query("INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)", [file, checksum]);
      result.applied.push(file);
    }
    return result;
  } finally {
    try {
      await conn.query("SELECT RELEASE_LOCK('ledgerly_migrate')");
    } finally {
      await conn.end();
    }
  }
}
