# 💸 Ledgerly – Sổ thu chi cá nhân

<p align="center">
  <strong>Ghi nhanh giao dịch · Giữ đúng ngân sách · Theo dõi mục tiêu</strong><br>
  Ứng dụng quản lý tài chính cá nhân bằng React, Express và MySQL.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white" alt="TypeScript 7">
  <img src="https://img.shields.io/badge/Express-5-24292F?logo=express&logoColor=white" alt="Express 5">
  <img src="https://img.shields.io/badge/Database-MySQL-4479A1?logo=mysql&logoColor=white" alt="Database MySQL">
</p>

<p align="center"><a href="https://ledgerly-beige-kappa.vercel.app"><strong>Xem bản demo ↗</strong></a></p>

## 📖 Giới thiệu

Ledgerly giúp bạn trả lời hai câu hỏi hằng tháng. Mình đã chi bao nhiêu cho từng danh mục và còn bao nhiêu để dành cho mục tiêu sắp tới? Bạn có thể ghi một khoản thu hoặc chi, kiểm tra ngân sách, xem biểu đồ theo ngày và xuất báo cáo.

Giao diện tiếng Việt hỗ trợ chế độ sáng và tối. Phông chữ và biểu đồ được phục vụ cùng ứng dụng. Dữ liệu của mỗi tài khoản nằm trong cơ sở dữ liệu do máy chủ kết nối.

> Hãy dùng số liệu giả khi thử bản demo. Khi chạy kiểm thử tích hợp, luôn dùng cơ sở dữ liệu riêng vì bộ kiểm thử xóa các bảng trước khi tạo lại.

## 🧭 Mục lục

- [Tính năng](#-tính-năng)
- [Luồng theo dõi chi tiêu](#-luồng-theo-dõi-chi-tiêu)
- [Công nghệ](#-công-nghệ)
- [Cấu trúc thư mục](#-cấu-trúc-thư-mục)
- [Cài đặt và chạy](#-cài-đặt-và-chạy)
- [Khu quản trị](#-khu-quản-trị)
- [Cấu hình và an toàn](#-cấu-hình-và-an-toàn)
- [Kiểm thử và đóng gói](#-kiểm-thử-và-đóng-gói)
- [Triển khai và tài liệu](#-triển-khai-và-tài-liệu)
- [Giới hạn hiện tại](#-giới-hạn-hiện-tại)
- [Tác giả](#-tác-giả)

## ✨ Tính năng

| Khu vực | Chức năng |
| --- | --- |
| Giao dịch | Thêm, sửa và xóa khoản thu chi. Nhập nhanh `50k` hoặc `1,5tr`, tìm không dấu, lọc và xuất CSV |
| Tổng quan | Xem số dư, tỷ lệ tiết kiệm, dự báo chi tiêu, biểu đồ 12 tháng và so sánh với tháng trước |
| Ngân sách | Đặt hạn mức theo tháng và danh mục, sao chép từ tháng trước và xem mức chi còn lại mỗi ngày |
| Mục tiêu | Đặt số tiền và hạn chót, ghi nhận các lần góp hoặc rút và xem lịch sử |
| Báo cáo | Chọn khoảng thời gian, xem khoản chi lớn, tải Excel hoặc CSV và in thành PDF |
| Danh mục | Đổi tên, màu và biểu tượng. Ứng dụng chặn xóa danh mục đang có giao dịch |
| Tài khoản | Đăng ký, đổi mật khẩu, xuất dữ liệu JSON và xóa tài khoản |
| Quản trị | Xem thống kê, tìm người dùng, thay đổi vai trò và khóa hoặc mở tài khoản |
| Nhắc nhở | Cảnh báo khi ngân sách gần hết, đã vượt hạn mức hoặc mục tiêu sắp đến hạn |

### 🔄 Luồng theo dõi chi tiêu

1. Đặt ngân sách tháng cho danh mục **Ăn uống**, chẳng hạn 2.000.000 đồng.
2. Nhấn `N` để tạo giao dịch. Nhập `50k` cho bữa trưa và chọn đúng danh mục.
3. Mở **Ngân sách**. Nếu đây là khoản chi duy nhất của danh mục trong tháng, bạn còn 1.950.000 đồng.
4. Xem lại giao dịch trong **Báo cáo**, chọn khoảng ngày và tải bản Excel hoặc CSV.
5. Khi để dành được tiền, ghi khoản đóng góp trong **Mục tiêu** để cập nhật tiến độ tiết kiệm.

## 🧰 Công nghệ

- **React 19, TypeScript và Vite 8** dựng giao diện, kết hợp Wouter để điều hướng và TanStack Query để truy vấn dữ liệu.
- **Node.js, Express 5 và Zod** xử lý API và kiểm tra đầu vào.
- **MySQL 8 hoặc MariaDB** lưu dữ liệu trong bảy bảng. Máy chủ dùng `mysql2` và các tệp SQL để cập nhật cấu trúc bảng.
- **SVG** vẽ biểu đồ ngày, tháng, danh mục và tiến độ.
- **Vitest** chạy kiểm thử đơn vị và tích hợp.

## 🗂 Cấu trúc thư mục

~~~text
Ledgerly/
├── client/src/
│   ├── pages/                # Tổng quan, giao dịch, ngân sách, báo cáo và quản trị
│   ├── components/           # Nhập giao dịch, chọn kỳ và danh mục
│   └── charts/               # Biểu đồ SVG
├── server/
│   ├── index.ts              # Cập nhật bảng và mở máy chủ
│   ├── app.ts                # Middleware và các nhóm API
│   ├── auth/                 # Mật khẩu, phiên đăng nhập và phân quyền
│   ├── routes/               # Nghiệp vụ theo từng nhóm chức năng
│   ├── lib/                  # Truy vấn, kiểm tra dữ liệu, CSV và Excel
│   └── cli.ts                # Quản trị từ dòng lệnh
├── shared/                   # Kiểu dữ liệu và phép tính dùng chung
├── db/migrations/            # Lược đồ MySQL
├── api/index.mjs             # Điểm vào trên Vercel
├── tests/                    # Kiểm thử
└── docs/                     # API, kiến trúc, triển khai và bài tập
~~~

## 🚀 Cài đặt và chạy

### Yêu cầu

Node.js 22.12 trở lên hoặc Node.js 24, npm và MySQL 8 hoặc MariaDB 10.5 trở lên.

### 1. Tải mã nguồn

~~~bash
git clone https://github.com/NguyenVinh68/Ledgerly.git
cd Ledgerly
npm ci
~~~

### 2. Tạo cơ sở dữ liệu

Trong MySQL, tạo một cơ sở dữ liệu riêng và cấp cho tài khoản ứng dụng quyền tạo bảng, cập nhật cấu trúc và đọc ghi dữ liệu trong phạm vi đó.

~~~sql
CREATE DATABASE ledgerly CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
~~~

### 3. Cấu hình kết nối

Sao chép [.env.example](.env.example) thành `.env` tại thư mục gốc. Thay tên người dùng và mật khẩu mẫu bằng thông tin kết nối cục bộ của bạn.

~~~dotenv
NODE_ENV=development
DATABASE_URL=mysql://USER:PASSWORD@localhost:3306/ledgerly
~~~

Nếu mật khẩu chứa ký tự đặc biệt như `@` hoặc `#`, hãy mã hóa chúng theo định dạng URL.

### 4. Chạy ứng dụng

~~~bash
npm run dev
~~~

Express chạy trên cổng `3000` và tự áp dụng migration trừ khi đặt `AUTO_MIGRATE=false`. Vite chuyển tiếp các yêu cầu `/api` tới Express. Mở [giao diện](http://localhost:5173), chọn **Đăng ký** rồi thử ghi một giao dịch. Có thể kiểm tra kết nối tại [API cục bộ](http://localhost:3000/api/health).

## 🔐 Khu quản trị

Với bản chạy riêng trên máy, có thể đặt `ADMIN_EMAIL` trong `.env` **trước khi đăng ký** tài khoản đó. Khi mở đăng ký công khai, hãy để trống biến này và cấp quyền từ máy chủ.

Sau khi chạy `npm run build`, người quản trị máy chủ có thể dùng hai lệnh sau. Chỉ chạy lệnh phù hợp với tác vụ cần thực hiện.

~~~bash
npm run create-admin -- admin@example.com "Quản trị viên"
npm run reset-password -- user@example.com
~~~

Lệnh đầu tạo hoặc nâng quyền quản trị viên. Lệnh thứ hai đặt lại mật khẩu và thu hồi các phiên của tài khoản được chọn. Nhập mật khẩu ở lời nhắc ẩn.

## ⚙ Cấu hình và an toàn

- Máy chủ băm mật khẩu bằng scrypt, lưu phiên trong cơ sở dữ liệu và kiểm tra CSRF với yêu cầu thay đổi dữ liệu.
- Giữ `DATABASE_URL` và mật khẩu ngoài Git. Dùng HTTPS khi triển khai để trình duyệt gửi cookie có cờ `Secure`.
- Đặt `TRUST_PROXY` theo số lớp proxy thực tế. Điều chỉnh `DB_POOL_SIZE` theo giới hạn kết nối của cơ sở dữ liệu.
- Tệp JSON, CSV và Excel có thể chứa lịch sử thu chi cá nhân. Chỉ lưu ở nơi người sở hữu có quyền truy cập.

## 🧪 Kiểm thử và đóng gói

| Lệnh | Mục đích |
| --- | --- |
| `npm run check` | Kiểm tra kiểu TypeScript |
| `npm test` | Chạy Vitest. Các bài tích hợp cần `TEST_DATABASE_URL` |
| `npm run build` | Tạo `dist/client` và `dist/server` |
| `npm start` | Mở bản đã biên dịch |
| `npm run migrate:dev` | Áp dụng migration trực tiếp từ mã TypeScript |
| `npm run migrate` | Áp dụng migration từ bản đã biên dịch |

> **Cảnh báo mất dữ liệu** · [Mã chuẩn bị kiểm thử](tests/helpers.ts) xóa các bảng trong cơ sở dữ liệu được chỉ định. Chỉ đặt `TEST_DATABASE_URL` sau khi đã tạo một cơ sở dữ liệu thử nghiệm riêng, chẳng hạn `ledgerly_test`. Không dùng cùng đích với `DATABASE_URL`.

[Xem kết quả trên GitHub Actions](https://github.com/NguyenVinh68/Ledgerly/actions/workflows/checks.yml)

## ☁ Triển khai và tài liệu

### Vercel

1. Tạo database riêng cho Ledgerly trên MySQL/MariaDB mà Vercel truy cập được. Dùng kết nối TLS theo hướng dẫn của nhà cung cấp.
2. Tại thư mục gốc, chạy `npm ci`, cấu hình `DATABASE_URL` cho database mới, rồi chạy `npm run migrate:dev` để tạo bảng.
3. Import repository vào Vercel từ thư mục gốc. Thêm biến server `DATABASE_URL`, đặt `TRUST_PROXY=1` và chọn Node.js 22.x hoặc 24.x. Giữ `ADMIN_EMAIL` trống khi mở đăng ký công khai.
4. Deploy rồi mở `/api/health`. Khi API trả HTTP 200 với `{ "ok": true }`, thử đăng ký, đăng nhập và lưu một giao dịch.

Vercel phục vụ giao diện từ `dist/client` và chuyển tuyến `/api/*` tới Express. Mỗi phiên bản hàm có pool MySQL và bộ đếm giới hạn tần suất riêng. Đặt `DB_POOL_SIZE` theo số kết nối mà máy chủ cho phép. Chạy migration khi cập nhật schema.

### Docker và máy chủ riêng

Với Docker Compose, điền cấu hình trong `.env` rồi chạy `docker compose up -d --build`. Nếu chạy trực tiếp trên máy chủ, cài thư viện, biên dịch và dùng `npm start`. Xem [hướng dẫn triển khai](docs/DEPLOY.md) để cấu hình HTTPS và sao lưu.

- [Kiểm tra API của bản demo](https://ledgerly-beige-kappa.vercel.app/api/health)
- [Kiến trúc, cơ sở dữ liệu và phiên đăng nhập](docs/ARCHITECTURE.md)
- [Danh sách API, tham số và mã lỗi](docs/API.md)
- [Lộ trình đọc mã và bài tập mở rộng](docs/HOC-TU-DU-AN.md)

## 🧩 Giới hạn hiện tại

- Ứng dụng hiển thị tiền theo VND. Chưa hỗ trợ nhiều ví, nhiều loại tiền, giao dịch định kỳ hoặc đính kèm hóa đơn.
- Người dùng cần liên hệ quản trị viên máy chủ khi quên mật khẩu. Chưa có luồng đặt lại qua email.
- Mỗi tiến trình giữ bộ đếm giới hạn tần suất riêng. Khi chạy nhiều bản sao, các bộ đếm chưa đồng bộ.
- Phạm vi thử trình duyệt được ghi nhận là Chromium. Cần kiểm tra thêm trên Safari và Firefox.
- Chưa có giám sát vận hành hoặc kết quả kiểm thử tải cho môi trường thực tế.

## 👤 Tác giả

**Nguyễn Quang Vinh** · [GitHub](https://github.com/NguyenVinh68)

---

<p align="center"><sub>Ledgerly · Sổ thu chi cá nhân bằng tiếng Việt</sub></p>
