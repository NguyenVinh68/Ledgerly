# Ledgerly

**Sổ thu chi cá nhân bằng tiếng Việt**

![React 19](https://img.shields.io/badge/React-19-149ECA) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6) ![Express 5](https://img.shields.io/badge/Express-5-333333) ![MySQL](https://img.shields.io/badge/MySQL-4479A1)

Ứng dụng quản lý tài chính cá nhân: ghi thu/chi, đặt ngân sách theo danh mục, theo dõi mục tiêu tiết kiệm, xem báo cáo và xuất Excel/CSV/PDF. Giao diện tiếng Việt, có chế độ sáng/tối, dùng tốt trên điện thoại.

Mã nguồn này **tự chứa**: không gọi dịch vụ bên ngoài nào (không CDN, không Google Fonts, không đăng nhập qua bên thứ ba, không gửi email). Bạn chỉ cần Node.js và một CSDL MySQL/MariaDB.

## Bản chạy trực tuyến

- [Mở Ledgerly](https://ledgerly-beige-kappa.vercel.app)
- [Kiểm tra kết nối cơ sở dữ liệu](https://ledgerly-beige-kappa.vercel.app/api/health)
- [Kết quả kiểm thử và build](https://github.com/NguyenVinh68/Ledgerly/actions/workflows/checks.yml)

## Mục lục

[Tính năng](#tính-năng) · [Công nghệ](#công-nghệ) · [Cài đặt](#chạy-thử-trên-máy-bạn) · [Kiểm thử](#chạy-kiểm-thử) · [Vercel](#vercel) · [Cấu trúc](#cấu-trúc-thư-mục) · [API](docs/API.md)

## Tính năng

| Nhóm | Có gì |
|---|---|
| Giao dịch | Thêm/sửa/xóa thu chi; nhập nhanh số tiền kiểu `50k`, `1,5tr`; tìm không dấu (`pho bo` ra "Phở bò"); lọc theo ngày, loại, danh mục; sắp xếp; phân trang; xuất CSV |
| Tổng quan | Số dư còn lại trong tháng, tỷ lệ tiết kiệm so với mục tiêu, so sánh với tháng trước, dự báo chi cả tháng, biểu đồ 12 tháng và theo ngày, chi tiêu theo danh mục |
| Ngân sách | Hạn mức theo danh mục và tháng, thanh tiến độ, cảnh báo sắp hết/vượt, "mỗi ngày nên chi tối đa", sao chép từ tháng trước |
| Mục tiêu | Mục tiêu tiết kiệm có hạn chót, góp/rút tiền, lịch sử đóng góp (số dư luôn khớp lịch sử) |
| Báo cáo | Chọn khoảng thời gian và danh mục; biểu đồ, top khoản chi lớn; tải **Excel (.xlsx)**, **CSV**, hoặc in thành **PDF** |
| Danh mục | Tự tạo, đổi biểu tượng và màu; danh mục đang có giao dịch không bị xóa nhầm |
| Tài khoản | Đăng ký/đăng nhập bằng email + mật khẩu; đổi mật khẩu; xuất toàn bộ dữ liệu JSON; xóa tài khoản |
| Quản trị | Thống kê hệ thống, tìm người dùng, đổi vai trò, khóa/mở khóa (khóa là thu hồi phiên ngay) |
| Thông báo | Chuông cảnh báo ngân sách sắp hết/vượt và mục tiêu sắp đến hạn |
| Trải nghiệm | Sáng/tối/theo thiết bị không nháy màn hình khi tải; phím tắt `N` để thêm giao dịch; bàn phím và trình đọc màn hình dùng được |

## Công nghệ

- **Server**: Node.js 22, Express 5, TypeScript, `mysql2`, `zod` (kiểm tra dữ liệu vào)
- **CSDL**: MySQL 8 / MariaDB 10.5+, migration bằng SQL thuần
- **Giao diện**: React 19, Vite, TanStack Query, wouter; biểu đồ vẽ tay bằng SVG (không thư viện biểu đồ); phông chữ tự host
- **Bảo mật**: mật khẩu băm scrypt, phiên đăng nhập lưu trong CSDL, CSRF, CSP chặt, giới hạn tần suất (chi tiết ở [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md))

## Chạy thử trên máy bạn

Cần: **Node.js ≥ 22** và một CSDL MySQL 8 hoặc MariaDB đang chạy.

```bash
# 1. Cài thư viện
npm ci

# 2. Tạo CSDL rỗng (đăng nhập MySQL bằng tài khoản có quyền, ví dụ: mysql -u root -p)
#    CREATE DATABASE ledgerly CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
#    CREATE USER 'ledgerly'@'localhost' IDENTIFIED BY 'mat-khau-cua-ban';
#    GRANT ALL ON ledgerly.* TO 'ledgerly'@'localhost';

# 3. Cấu hình
cp .env.example .env        # rồi sửa DATABASE_URL cho đúng; để thử trên máy hãy đặt NODE_ENV=development

# 4. Chạy (server ở :3000, giao diện ở :5173 và tự proxy /api sang server)
npm run dev
```

Mở http://localhost:5173, bấm **Đăng ký**. Server tự áp dụng migration khi khởi động nên bạn không cần chạy lệnh tạo bảng. Muốn tài khoản của mình là quản trị viên, đặt `ADMIN_EMAIL=email-cua-ban` trong `.env` **trước khi** đăng ký.

> Khi chạy `NODE_ENV=production` qua `http://` thuần (không phải `localhost`), trình duyệt sẽ không lưu cookie đăng nhập vì cookie có cờ `Secure`. Đây là cố ý; xem [docs/DEPLOY.md](docs/DEPLOY.md).

## Các lệnh

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy server (tự khởi động lại khi sửa) và Vite cùng lúc |
| `npm run check` | Kiểm tra kiểu TypeScript toàn dự án |
| `npm test` | Chạy 106 bài kiểm thử tích hợp (cần `TEST_DATABASE_URL`, xem bên dưới) |
| `npm run build` | Build giao diện vào `dist/client` và gói server vào `dist/server` |
| `npm start` | Chạy bản đã build (production) |
| `npm run migrate` | Áp dụng migration thủ công (bản đã build) |
| `npm run create-admin -- email "Tên"` | Tạo hoặc nâng quyền một quản trị viên (mật khẩu nhập ẩn) |
| `npm run reset-password -- email` | Đặt lại mật khẩu cho người quên và đăng xuất mọi thiết bị của họ |

### Chạy kiểm thử

Bộ test chạy trên **CSDL thật**, không giả lập. Mỗi file test **xóa sạch mọi bảng** trong CSDL được chỉ định rồi dựng lại từ migration. Vì vậy hãy dùng một CSDL riêng, **tuyệt đối không trỏ vào CSDL đang chứa dữ liệu của bạn**:

```bash
# CREATE DATABASE ledgerly_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
TEST_DATABASE_URL=mysql://ledgerly:mat-khau@localhost:3306/ledgerly_test npm test
```

## Triển khai lên web

### Vercel

1. Tạo database riêng cho Ledgerly trên MySQL/MariaDB mà Vercel truy cập được. Dùng kết nối TLS theo hướng dẫn của nhà cung cấp.
2. Tại thư mục gốc, chạy `npm ci`, cấu hình `DATABASE_URL` cho database mới, rồi chạy `npm run migrate:dev` để tạo bảng.
3. Import repository vào Vercel từ thư mục gốc. Thêm biến server `DATABASE_URL`, đặt `TRUST_PROXY=1` và chọn Node.js 22.x hoặc 24.x. Giữ `ADMIN_EMAIL` trống khi mở đăng ký công khai.
4. Deploy rồi mở `/api/health`. Khi API trả HTTP 200 với `{ "ok": true }`, thử đăng ký, đăng nhập và lưu một giao dịch.

Vercel phục vụ giao diện từ `dist/client` và chuyển tuyến `/api/*` tới Express. Mỗi phiên bản hàm có pool MySQL và bộ đếm giới hạn tần suất riêng. Đặt `DB_POOL_SIZE` theo số kết nối mà máy chủ cho phép. Chạy migration khi cập nhật schema.

### Docker hoặc VPS

Có hai đường, chi tiết từng bước nằm ở **[docs/DEPLOY.md](docs/DEPLOY.md)**:

1. **Docker Compose trên một VPS** (ứng dụng + CSDL cùng máy): `cp .env.example .env`, điền mật khẩu, `docker compose up -d --build`, đặt Nginx/Caddy phía trước để có HTTPS.
2. **Không dùng Docker**: `npm ci && npm run build`, trỏ `DATABASE_URL` vào MySQL/MariaDB có sẵn (hosting, dịch vụ CSDL của nhà cung cấp), chạy `npm start` bằng systemd/PM2.

## Cấu trúc thư mục

```
ledgerly/
├─ server/                 Express API
│  ├─ index.ts             Khởi động: nạp cấu hình, migrate, mở cổng, tắt êm khi nhận SIGTERM
│  ├─ app.ts               Lắp middleware (header bảo mật, CSRF, giới hạn tần suất) và gắn router
│  ├─ config.ts            Đọc và kiểm tra biến môi trường bằng zod
│  ├─ db.ts, migrate.ts    Pool kết nối; chạy migration có khóa và kiểm tra checksum
│  ├─ cli.ts               Lệnh migrate, create-admin
│  ├─ auth/                Băm mật khẩu (scrypt), phiên đăng nhập, middleware requireAuth/requireAdmin
│  ├─ routes/              Một file cho mỗi nhóm API: auth, transactions, budgets, goals, categories, reports, admin
│  └─ lib/                 Validate (zod), truy vấn dùng chung, CSV, XLSX tự viết, giới hạn tần suất
├─ shared/                 Mã dùng chung server + client: kiểu dữ liệu, tính toán ngân sách/dự báo, hằng số
├─ db/migrations/          Schema SQL (0001_init.sql)
├─ client/                 Giao diện React
│  └─ src/
│     ├─ app/              Vỏ ứng dụng, đăng nhập, theme, toast
│     ├─ pages/            Mỗi trang một file
│     ├─ components/       Hộp thoại giao dịch, thanh chọn kỳ, hàng giao dịch…
│     ├─ charts/           Biểu đồ SVG tự vẽ (cột theo tháng, theo ngày, thanh danh mục, thanh tiến độ)
│     ├─ ui/               Hộp thoại, xác nhận, ô nhập tiền, trạng thái rỗng/lỗi
│     ├─ lib/              Gọi API, định dạng tiền/ngày, hook truy vấn
│     └─ styles/           Biến màu (sáng/tối), thành phần nền, bố cục từng trang
├─ tests/                  Kiểm thử tích hợp (chạy trên CSDL thật) và kiểm thử đơn vị
├─ Dockerfile, docker-compose.yml, .env.example
└─ docs/                   ARCHITECTURE.md, DEPLOY.md, API.md, HOC-TU-DU-AN.md
```

## Tài liệu

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): sơ đồ CSDL, luồng xử lý một request, mô hình bảo mật, các quyết định thiết kế và lý do
- [docs/API.md](docs/API.md): danh sách endpoint, tham số, mã lỗi
- [docs/DEPLOY.md](docs/DEPLOY.md): triển khai, HTTPS, sao lưu, nâng cấp, xử lý sự cố
- [docs/HOC-TU-DU-AN.md](docs/HOC-TU-DU-AN.md): lộ trình đọc code và bài tập mở rộng có tiêu chí đánh giá

## Giới hạn đã biết

Phần này nói thẳng những gì chưa làm hoặc chưa kiểm chứng, để bạn biết cần làm gì trước khi mở cho người khác dùng.

**Kết quả ghi nhận trong bản mã nguồn gốc**
- 106 bài kiểm thử tích hợp đạt trên MariaDB 10.11; type-check sạch; build production chạy được.
- Kiểm thử bằng trình duyệt thật (Chromium): 31 kịch bản đạt gồm đăng ký, đăng nhập, thêm/sửa/xóa, ngân sách, mục tiêu, báo cáo, tải Excel/CSV, quản trị, khóa người dùng, sáng/tối, điện thoại; quét truy cập axe (WCAG 2.1 AA) không còn lỗi ở các trang chính và các hộp thoại.
- Mô phỏng từng bước của Dockerfile trong thư mục sạch (cài chỉ thư viện chạy, type-check, build, chạy, health check, tắt êm).

**Chưa kiểm chứng**
- **Chưa build ảnh Docker thật** (môi trường làm việc không có Docker daemon) và **chưa chạy trên MySQL 8 thật**. Schema dùng cú pháp chung của cả hai, nhưng hãy chạy `npm test` trên chính CSDL bạn sẽ dùng trước khi triển khai (xem DEPLOY.md, mục "Kiểm tra trước khi mở cho người dùng").
- Chỉ thử trên Chromium. Firefox và Safari chưa được thử (đặc biệt ô chọn ngày và `<dialog>` trên Safari cũ).

**Giới hạn thiết kế**
- Bộ giới hạn tần suất lưu **trong bộ nhớ một tiến trình**: chạy một bản duy nhất thì đủ; chạy nhiều bản phía sau bộ cân bằng tải thì mỗi bản đếm riêng (cần chuyển sang Redis hoặc bảng CSDL).
- **Không có quên mật khẩu qua email** (không có dịch vụ gửi thư). Người quản trị **máy chủ** đặt lại giúp bằng `npm run reset-password`; giao diện quản trị chưa có nút này.
- Một giao dịch chỉ có một loại tiền (hiển thị VND); chưa có đa tiền tệ, giao dịch định kỳ, đính kèm hóa đơn, nhiều ví/tài khoản.
- Danh mục đang có giao dịch không xóa được và chưa có thao tác "chuyển giao dịch sang danh mục khác" trong giao diện.
- Người xem `401` ở tab Console của trình duyệt khi mở trang lúc chưa đăng nhập là bình thường: đó là lần gọi `/api/auth/me` để hỏi "tôi đã đăng nhập chưa".
- Chữ số lớn ở trang Tổng quan tự thu nhỏ khi màn hình rất hẹp (dưới khoảng 340px).
- Đây là mã **chạy được và đã kiểm thử**, chưa phải hệ thống đã được vận hành thực tế: chưa có giám sát, cảnh báo lỗi, kiểm thử tải, kiểm thử xâm nhập bởi bên thứ ba. Xem danh sách việc cần làm trước khi mở công khai ở DEPLOY.md.

## Tác giả

[Nguyễn Quang Vinh](https://github.com/NguyenVinh68)
