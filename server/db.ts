import mysql, { type Pool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";

export type Db = Pool;
export type Conn = PoolConnection;
/** Thứ có thể chạy truy vấn: cả pool lẫn một connection đang nằm trong transaction. */
export type Queryable = Pick<Pool, "query">;

export function createPool(databaseUrl: string, size = 10): Db {
  const pool = mysql.createPool({
    uri: databaseUrl,
    connectionLimit: size,
    charset: "utf8mb4",
    // Trả DECIMAL thành number (tiền < 10^12 nên an toàn), DATE/DATETIME thành chuỗi để KHÔNG bị
    // mysql2 tự đổi sang Date theo múi giờ của máy chủ (nguồn gốc của rất nhiều lỗi lệch ngày).
    decimalNumbers: true,
    dateStrings: true,
    // Không bao giờ gộp nhiều câu lệnh trong một query: chặn hẳn lớp lỗi SQL injection kiểu "; DROP ...".
    multipleStatements: false,
    namedPlaceholders: false,
    enableKeepAlive: true,
    waitForConnections: true,
    queueLimit: 200,
    connectTimeout: 10_000,
  });
  // Mọi kết nối của phiên chạy ở UTC: CURRENT_TIMESTAMP và DATETIME luôn là UTC bất kể múi giờ máy chủ MySQL.
  pool.pool.on("connection", connection => {
    connection.query("SET time_zone = '+00:00'");
  });
  return pool;
}

export async function rows<T = RowDataPacket>(db: Queryable, sql: string, params: unknown[] = []): Promise<T[]> {
  const [result] = await db.query(sql, params);
  return result as T[];
}

export async function one<T = RowDataPacket>(db: Queryable, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await rows<T>(db, sql, params))[0];
}

export async function exec(db: Queryable, sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await db.query(sql, params);
  return result as ResultSetHeader;
}

/** Chạy `fn` trong một transaction; lỗi → ROLLBACK, xong → COMMIT. Luôn trả connection về pool. */
export async function withTransaction<T>(db: Db, fn: (conn: Conn) => Promise<T>): Promise<T> {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      /* kết nối đã hỏng — bỏ qua, lỗi gốc quan trọng hơn */
    }
    throw error;
  } finally {
    conn.release();
  }
}

/** "YYYY-MM-DD HH:MM:SS" (UTC, từ DB) → ISO 8601 có hậu tố Z. */
export const utcToIso = (value: string | null): string | null => (value ? `${value.replace(" ", "T")}Z` : null);
