import { createVercelApp } from "../dist/server/vercel.mjs";

let app;
export default function handler(req, res) {
  if (!process.env.DATABASE_URL) {
    res.setHeader("Cache-Control", "no-store");
    // An anonymous visitor can open the public sign-in form during a database outage.
    if (req.method === "GET" && req.url?.split("?")[0] === "/api/auth/me" && !req.headers.cookie) {
      return res.status(401).json({ error: "Bạn chưa đăng nhập." });
    }
    return res.status(503).json({ error: "Chưa cấu hình cơ sở dữ liệu cho Ledgerly." });
  }
  app ??= createVercelApp();
  return app(req, res);
}
