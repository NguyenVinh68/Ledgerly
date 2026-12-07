/**
 * Công cụ dòng lệnh:
 *   npm run migrate                       áp dụng migration còn thiếu
 *   npm run create-admin -- email "Tên"   tạo (hoặc nâng quyền) quản trị viên; mật khẩu nhập ẩn hoặc lấy từ ADMIN_PASSWORD
 *   npm run reset-password -- email       đặt lại mật khẩu cho một người dùng (quên mật khẩu) và đăng xuất mọi phiên của họ
 */
import path from "node:path";
import readline from "node:readline";
import { Writable } from "node:stream";
import { hashPassword, passwordProblem } from "./auth/password";
import { deleteUserSessions } from "./auth/sessions";
import { loadConfig } from "./config";
import { createPool, exec, one } from "./db";
import { emailSchema } from "./lib/schemas";
import { createUser } from "./lib/users";
import { migrate } from "./migrate";

/** Nhập mật khẩu không hiện ký tự trên màn hình. */
function askHidden(question: string): Promise<string> {
  return new Promise(resolve => {
    let muted = false;
    const output = new Writable({
      write(chunk, _enc, cb) {
        if (!muted) process.stdout.write(chunk);
        cb();
      },
    });
    const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
    process.stdout.write(question);
    muted = true;
    rl.question("", answer => {
      muted = false;
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

/** Hỏi mật khẩu mới (nhập ẩn, nhập hai lần) hoặc lấy từ ADMIN_PASSWORD khi chạy không tương tác (script, CI). */
async function readNewPassword(email: string): Promise<string> {
  const password = process.env.ADMIN_PASSWORD ?? (await askHidden("Mật khẩu mới (ít nhất 8 ký tự): "));
  const problem = passwordProblem(password, email);
  if (problem) throw new Error(problem);
  if (!process.env.ADMIN_PASSWORD && (await askHidden("Nhập lại mật khẩu: ")) !== password) throw new Error("Hai mật khẩu không khớp.");
  return password;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const config = loadConfig();

  if (command === "migrate") {
    const result = await migrate(config.databaseUrl, path.resolve("db/migrations"), msg => console.log(`  ${msg}`));
    console.log(result.applied.length ? `Đã áp dụng: ${result.applied.join(", ")}` : "CSDL đã ở phiên bản mới nhất.");
    return;
  }

  if (command === "create-admin") {
    const email = emailSchema.safeParse(args[0]);
    if (!email.success) throw new Error('Cách dùng: npm run create-admin -- email@example.com "Tên hiển thị"');
    const name = (args[1] ?? "Quản trị viên").trim() || "Quản trị viên";
    const db = createPool(config.databaseUrl, 2);
    try {
      const existing = await one<{ id: number }>(db, "SELECT id FROM users WHERE email = ?", [email.data]);
      if (existing) {
        await exec(db, "UPDATE users SET role = 'admin', is_active = 1 WHERE id = ?", [existing.id]);
        console.log(`Đã cấp quyền quản trị cho ${email.data}.`);
        return;
      }
      const password = await readNewPassword(email.data);
      await createUser(db, { email: email.data, name, passwordHash: await hashPassword(password), role: "admin" });
      console.log(`Đã tạo quản trị viên ${email.data}.`);
    } finally {
      await db.end();
    }
    return;
  }

  if (command === "reset-password") {
    const email = emailSchema.safeParse(args[0]);
    if (!email.success) throw new Error("Cách dùng: npm run reset-password -- email@example.com");
    const db = createPool(config.databaseUrl, 2);
    try {
      const user = await one<{ id: number }>(db, "SELECT id FROM users WHERE email = ?", [email.data]);
      if (!user) throw new Error(`Không có tài khoản nào với email ${email.data}.`);
      const password = await readNewPassword(email.data);
      await exec(db, "UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(password), user.id]);
      await deleteUserSessions(db, user.id); // mật khẩu cũ có thể đã bị lộ: mọi thiết bị đang đăng nhập phải đăng nhập lại
      console.log(`Đã đặt lại mật khẩu cho ${email.data} và đăng xuất mọi thiết bị của người này.`);
    } finally {
      await db.end();
    }
    return;
  }

  console.log("Lệnh: migrate | create-admin <email> [tên] | reset-password <email>");
  process.exitCode = command ? 1 : 0;
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
