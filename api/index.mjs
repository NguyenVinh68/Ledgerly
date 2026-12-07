import { createVercelApp } from "../dist/server/vercel.mjs";

let app;
export default function handler(req, res) {
  if (!process.env.DATABASE_URL) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({ message: "Chưa cấu hình cơ sở dữ liệu cho Ledgerly." });
  }
  app ??= createVercelApp();
  return app(req, res);
}
