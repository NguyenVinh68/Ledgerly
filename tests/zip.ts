import { crc32, inflateRawSync } from "node:zlib";

export interface ZipEntry {
  name: string;
  data: Buffer;
}

/**
 * Bộ đọc ZIP tối giản dành cho test, viết ĐỘC LẬP với bộ ghi trong server/lib/xlsx.ts:
 * đi từ "End of central directory" → thư mục trung tâm → từng tệp, rồi kiểm CRC32 và kích thước.
 * Nếu bộ ghi sai một byte thì chỗ này sẽ ném lỗi, thay vì để Excel báo "file bị hỏng" trên máy người dùng.
 */
export function readZip(buf: Buffer): ZipEntry[] {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65_535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Không tìm thấy End-of-central-directory");
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  let cd = buf.readUInt32LE(eocd + 16);
  if (cd + cdSize !== eocd) throw new Error("Thư mục trung tâm không khớp vị trí EOCD");

  const out: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(cd) !== 0x02014b50) throw new Error(`Sai chữ ký central header #${n}`);
    const method = buf.readUInt16LE(cd + 10);
    const crc = buf.readUInt32LE(cd + 16);
    const compSize = buf.readUInt32LE(cd + 20);
    const size = buf.readUInt32LE(cd + 24);
    const nameLen = buf.readUInt16LE(cd + 28);
    const extraLen = buf.readUInt16LE(cd + 30);
    const commentLen = buf.readUInt16LE(cd + 32);
    const localOffset = buf.readUInt32LE(cd + 42);
    const name = buf.toString("utf8", cd + 46, cd + 46 + nameLen);

    if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`Sai chữ ký local header: ${name}`);
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(start, start + compSize);
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw) : (() => { throw new Error(`Phương thức nén lạ: ${method}`); })();
    if (data.length !== size) throw new Error(`Sai kích thước giải nén: ${name}`);
    if (crc32(data) !== crc) throw new Error(`Sai CRC32: ${name}`);
    out.push({ name, data });
    cd += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export const zipMap = (buf: Buffer): Map<string, string> => new Map(readZip(buf).map(e => [e.name, e.data.toString("utf8")]));
