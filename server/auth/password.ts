import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

/**
 * Băm mật khẩu bằng scrypt (có sẵn trong Node, không cần thư viện native).
 * Định dạng lưu: scrypt$N$r$p$<salt base64>$<hash base64> → có thể tăng độ khó sau này
 * mà vẫn xác minh được hash cũ (xem needsRehash).
 */
const PARAMS = { N: 2 ** 15, r: 8, p: 1, keylen: 64, saltBytes: 16 } as const;

function derive(password: string, salt: Buffer, N: number, r: number, p: number, keylen: number): Promise<Buffer> {
  const options: ScryptOptions = { N, r, p, maxmem: 256 * N * r }; // 128*N*r là mức tối thiểu; nhân đôi cho an toàn
  return new Promise((resolve, reject) => scryptCb(password.normalize("NFKC"), salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key))));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(PARAMS.saltBytes);
  const key = await derive(password, salt, PARAMS.N, PARAMS.r, PARAMS.p, PARAMS.keylen);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [N, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (![N, r, p].every(Number.isInteger) || N < 2 ** 12 || N > 2 ** 20) return false;
  const salt = Buffer.from(parts[4]!, "base64");
  const expected = Buffer.from(parts[5]!, "base64");
  const actual = await derive(password, salt, N, r, p, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const needsRehash = (stored: string): boolean => !stored.startsWith(`scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$`);

let dummy: Promise<string> | undefined;
/**
 * Khi email không tồn tại vẫn phải tốn cùng thời gian băm như khi tồn tại; nếu không, kẻ tấn công đo thời gian
 * phản hồi để dò xem email nào đã đăng ký (user enumeration).
 */
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummy ??= hashPassword("dummy-password-for-timing");
  await verifyPassword(password, await dummy);
}

const COMMON = new Set([
  "password", "12345678", "123456789", "1234567890", "qwertyui", "qwerty123", "iloveyou", "11111111", "00000000",
  "password1", "abc12345", "matkhau123", "matkhau1", "12341234", "123123123", "admin123", "letmein1", "welcome1",
]);

/** Quy tắc mật khẩu theo khuyến nghị NIST: ưu tiên độ DÀI, không bắt buộc ký tự đặc biệt, chặn mật khẩu quá phổ biến. */
export function passwordProblem(password: string, email?: string): string | null {
  if (password.length < 8) return "Mật khẩu cần ít nhất 8 ký tự.";
  if (password.length > 128) return "Mật khẩu tối đa 128 ký tự.";
  if (COMMON.has(password.toLowerCase())) return "Mật khẩu này quá phổ biến, hãy chọn mật khẩu khác.";
  if (/^(.)\1+$/.test(password)) return "Mật khẩu không được lặp một ký tự.";
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) return "Mật khẩu không nên chứa tên đăng nhập (phần trước @ của email).";
  return null;
}
