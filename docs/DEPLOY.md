# Triển khai Ledgerly

Tài liệu này đi từ máy trống đến một trang web chạy HTTPS, kèm sao lưu, nâng cấp và xử lý sự cố. Đọc mục 1 và mục 8 trước dù bạn chọn cách nào: hai mục đó nói về những gì **chưa được kiểm chứng** và những gì **bắt buộc** làm trước khi cho người khác dùng.

## 1. Trước khi bắt đầu: điều nên biết

- **Ảnh Docker chưa được build thử trên máy thật.** Môi trường làm việc không có Docker daemon. Tôi đã mô phỏng từng bước của `Dockerfile` trong thư mục sạch (cài chỉ thư viện chạy, type-check, build, khởi động, health check, tắt êm) và kiểm tra cú pháp `docker-compose.yml` bằng `docker compose config`, nhưng lần `docker compose up --build` đầu tiên là của bạn. Nếu có lỗi, nhiều khả năng nằm ở mạng kéo ảnh hoặc quyền, không phải ở mã.
- **Đã kiểm thử trên MariaDB 10.11, chưa trên MySQL 8.** Vì vậy `docker-compose.yml` mặc định dùng MariaDB. Nếu bạn dùng MySQL (dịch vụ có sẵn của nhà cung cấp), hãy chạy bộ test trên chính CSDL đó trước (mục 8, bước 1).
- **Chạy một bản duy nhất.** Bộ giới hạn đăng nhập/đăng ký đếm trong bộ nhớ từng tiến trình. Đừng chạy nhiều bản phía sau bộ cân bằng tải khi chưa thay nó.
- Mật khẩu CSDL nên chỉ gồm chữ và số (`openssl rand -hex 24`), vì nó nằm trong `DATABASE_URL`; ký tự như `@ : / # ?` phải mã hóa URL nếu không sẽ gây lỗi khó hiểu.

## 2. Chọn cách triển khai

| Cách | Hợp khi | Việc bạn phải lo |
|---|---|---|
| **A. Docker Compose trên VPS** | Muốn một lệnh dựng cả ứng dụng và CSDL; có VPS 1 vCPU / 1 GB RAM trở lên | Cập nhật hệ điều hành, proxy HTTPS, sao lưu |
| **B. Node trực tiếp trên VPS** | Đã có MySQL/MariaDB trên máy; không muốn dùng Docker | Cài Node 22, trình quản lý tiến trình (systemd), proxy, sao lưu |
| **C. Nền tảng PaaS + CSDL do nhà cung cấp quản lý** | Không muốn quản trị máy chủ | Trả phí; CSDL có thể bắt buộc TLS (mục 5) |

Cách A được mô tả kỹ nhất vì đó là đường ngắn nhất.

## 3. Cách A: Docker Compose trên VPS

### 3.1 Chuẩn bị máy

1. Một VPS Ubuntu 22.04/24.04 (hoặc Debian 12), một tên miền trỏ bản ghi `A` về IP của VPS.
2. Cài Docker Engine và plugin Compose theo hướng dẫn chính thức của Docker.
3. Tường lửa chỉ mở `22` (SSH), `80`, `443`. **Không mở `3000` và `3306` ra ngoài**; compose đã giới hạn cổng 3000 ở `127.0.0.1` và không mở 3306.

### 3.2 Đưa mã lên và cấu hình

```bash
# trên VPS, trong thư mục bạn muốn đặt dự án (ví dụ /opt/ledgerly)
# tải mã lên bằng git clone hoặc scp rồi giải nén, sau đó:
cd /opt/ledgerly
cp .env.example .env
```

Sửa `.env`. Với compose bạn cần ít nhất:

```ini
DB_PASSWORD=<chạy: openssl rand -hex 24>
DB_ROOT_PASSWORD=<chạy: openssl rand -hex 24>
TRUST_PROXY=1
ADMIN_EMAIL=email-cua-ban@example.com
# Chỉ khi thử bằng http thuần: COOKIE_SECURE=false (xem mục 6). Trên web thật để mặc định.
```

Dòng `DATABASE_URL` trong `.env.example` chỉ dùng khi chạy **không** qua compose; compose tự ghép `DATABASE_URL` từ `DB_PASSWORD`.

### 3.3 Chạy

```bash
docker compose up -d --build
docker compose ps                  # cả app và db phải "healthy"/"running"
docker compose logs -f app         # thấy dòng "Ledgerly đang chạy ở http://localhost:3000"
curl http://127.0.0.1:3000/api/health   # {"ok":true}
```

Lần chạy đầu tiên ứng dụng tự tạo bảng (migration) rồi mới mở cổng. Từ đây ứng dụng đã chạy nhưng **chưa có HTTPS**: đừng đăng nhập bằng nó qua Internet. Làm bước 3.4.

### 3.4 HTTPS bằng proxy ngược

**Caddy** (đơn giản nhất, tự lấy và gia hạn chứng chỉ Let's Encrypt). Cài Caddy trên VPS, đặt `/etc/caddy/Caddyfile`:

```
ledgerly.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

`sudo systemctl reload caddy`. Caddy giữ nguyên header `Host` và thêm `X-Forwarded-*` mặc định, nên `TRUST_PROXY=1` là đúng.

**Nginx** (nếu bạn quen hơn). Cấu hình `server` cho cổng 443 (chứng chỉ lấy bằng certbot), với phần quan trọng:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;                       # BẮT BUỘC, xem ghi chú bên dưới
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

> **Lỗi triển khai phổ biến nhất.** Server so sánh header `Origin` của trình duyệt với `Host` để chặn CSRF. Nếu proxy không chuyển tiếp đúng `Host` (Nginx mặc định đổi nó thành `127.0.0.1:3000`), **mọi thao tác ghi sẽ trả 403 "khác nguồn gốc"** trong khi các trang xem vẫn bình thường. Dòng `proxy_set_header Host $host;` là thứ sửa lỗi này.

`TRUST_PROXY` là **số lớp proxy** đứng trước ứng dụng: Caddy/Nginx một mình = `1`; Cloudflare rồi Nginx = `2`; không có proxy = `0`. Đặt thấp hơn thực tế thì mọi người dùng cùng bị tính là một IP (một người nhập sai mật khẩu có thể khóa tất cả). Đặt cao hơn thực tế thì kẻ tấn công giả header `X-Forwarded-For` để né giới hạn.

### 3.5 Tạo tài khoản quản trị

Có hai cách, chọn một:

- **Qua đăng ký**: vì `.env` đã có `ADMIN_EMAIL`, mở trang web và đăng ký đúng email đó; tài khoản tự thành quản trị viên.
- **Qua dòng lệnh** (hữu ích khi đóng đăng ký):

```bash
docker compose exec app node dist/server/cli.mjs create-admin email-cua-ban@example.com "Tên của bạn"
```

Nếu dùng ứng dụng cho riêng mình hoặc gia đình, sau khi tạo xong hãy đóng đăng ký: đặt `ALLOW_REGISTRATION=false` trong `.env` rồi `docker compose up -d` (biến môi trường chỉ có hiệu lực khi container được tạo lại).

### 3.6 Quên mật khẩu

Chưa có gửi email, nên người quản trị máy chủ đặt lại giúp:

```bash
docker compose exec app node dist/server/cli.mjs reset-password nguoi-dung@example.com
```

Lệnh hỏi mật khẩu mới (nhập ẩn), kiểm tra theo cùng quy tắc như lúc đăng ký, và đăng xuất mọi thiết bị của người đó.

## 4. Cách B: Node trực tiếp (không Docker)

Cần Node.js ≥ 22 và MySQL 8 / MariaDB 10.5+ có sẵn.

**Tạo CSDL và người dùng riêng cho ứng dụng** (đừng dùng `root`):

```sql
CREATE DATABASE ledgerly CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ledgerly'@'localhost' IDENTIFIED BY '<mật khẩu chỉ gồm chữ và số>';
GRANT ALL PRIVILEGES ON ledgerly.* TO 'ledgerly'@'localhost';
```

`ALL` trên đúng một CSDL là cần thiết vì ứng dụng tự chạy migration (tạo bảng). Nếu muốn chặt hơn, đặt `AUTO_MIGRATE=false`, chạy `npm run migrate` bằng một tài khoản quyền cao rồi cấp cho tài khoản chạy ứng dụng chỉ `SELECT, INSERT, UPDATE, DELETE`. Cấu hình này đã được thử trên MariaDB: đăng ký, thêm giao dịch, xuất Excel và xóa tài khoản đều chạy bình thường với quyền hạn chế đó.

**Build và chạy:**

```bash
cd /opt/ledgerly
npm ci
npm run build
npm prune --omit=dev          # bỏ thư viện chỉ dùng để build
cp .env.example .env          # sửa DATABASE_URL, TRUST_PROXY, ADMIN_EMAIL
```

**systemd** (`/etc/systemd/system/ledgerly.service`):

```ini
[Unit]
Description=Ledgerly
After=network.target mysql.service mariadb.service

[Service]
Type=simple
User=ledgerly
Group=ledgerly
WorkingDirectory=/opt/ledgerly
EnvironmentFile=/opt/ledgerly/.env
ExecStart=/usr/bin/node dist/server/index.mjs
Restart=always
RestartSec=3
# Cô lập: ứng dụng không cần ghi đĩa, không cần đặc quyền
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo useradd --system --home /opt/ledgerly ledgerly
sudo chown -R root:ledgerly /opt/ledgerly && sudo chmod 640 /opt/ledgerly/.env
sudo systemctl daemon-reload && sudo systemctl enable --now ledgerly
journalctl -u ledgerly -f
```

> `WorkingDirectory` phải là thư mục gốc dự án: server tìm `dist/client` và `db/migrations` **theo thư mục hiện tại**.

Phần HTTPS, tạo quản trị viên và đặt lại mật khẩu giống mục 3.4 – 3.6, thay `docker compose exec app node dist/server/cli.mjs …` bằng `npm run create-admin -- …` hoặc `npm run reset-password -- …` chạy trong `/opt/ledgerly`.

## 5. Cách C: PaaS và CSDL do nhà cung cấp quản lý

Các nền tảng (Render, Railway, Fly.io, v.v.) đều cần ba thông tin:

| Mục | Giá trị |
|---|---|
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Biến môi trường | `DATABASE_URL`, `NODE_ENV=production`, `TRUST_PROXY=1`, `ADMIN_EMAIL`, và `PORT` nếu nền tảng không tự đặt |

Lưu ý:
- Nền tảng tự cung cấp HTTPS; đặt `TRUST_PROXY=1` (hoặc số lớp proxy mà nhà cung cấp ghi trong tài liệu).
- Ứng dụng không ghi gì xuống đĩa nên chạy tốt trên hệ thống tệp tạm.
- Nhiều dịch vụ CSDL bắt buộc kết nối TLS. `mysql2` nhận tùy chọn `ssl` trong chuỗi kết nối (xem tài liệu `mysql2`). **Tôi chưa thử cấu hình TLS**, hãy kiểm tra bằng `npm run migrate` trước.
- Đừng bật nhiều bản (scale ngang) vì bộ giới hạn tần suất trong bộ nhớ (mục 1).

## 6. Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `DATABASE_URL` | bắt buộc | `mysql://user:pass@host:3306/tên_csdl` |
| `NODE_ENV` | `development` | Đặt `production` trên web thật. Bật cookie `Secure`, HSTS, tắt thông tin gỡ lỗi |
| `PORT` | `3000` | Cổng lắng nghe |
| `COOKIE_SECURE` | bật khi production | Cookie chỉ gửi qua HTTPS. Chỉ đặt `false` để thử bằng http thuần; nếu để `true` mà truy cập bằng http (không phải `localhost`) thì trình duyệt **không lưu cookie** và bạn sẽ bị đẩy về trang đăng nhập liên tục |
| `TRUST_PROXY` | `0` | Số lớp proxy phía trước (mục 3.4) |
| `ALLOW_REGISTRATION` | `true` | `false` để đóng đăng ký (đã có tài khoản vẫn đăng nhập bình thường) |
| `ADMIN_EMAIL` | trống | Ai đăng ký bằng email này thành quản trị viên |
| `APP_TIMEZONE` | `Asia/Ho_Chi_Minh` | Múi giờ tính "hôm nay" khi client không gửi ngày |
| `SESSION_DAYS` | `30` | Số ngày không dùng thì phiên hết hạn (dùng thường xuyên thì tự gia hạn) |
| `DB_POOL_SIZE` | `10` | Số kết nối CSDL tối đa của mỗi tiến trình |
| `AUTO_MIGRATE` | `true` | `false` để không tự migrate khi khởi động |
| `ADMIN_PASSWORD` | — | Chỉ cho `create-admin`/`reset-password` chạy không tương tác (script). Đừng lưu vào `.env` lâu dài |

**HSTS.** Khi cookie Secure đang bật, server gửi `Strict-Transport-Security: max-age=15552000; includeSubDomains` (180 ngày). `includeSubDomains` nghĩa là trình duyệt sẽ ép HTTPS cho **mọi tên miền con** của tên miền bạn dùng. Nếu bạn có tên miền con khác đang chạy bằng http, hãy dùng tên miền riêng cho Ledgerly hoặc sửa `securityHeaders` trong `server/app.ts` cho hợp.

## 7. Vận hành

### Sao lưu

CSDL là thứ duy nhất cần sao lưu (ứng dụng không giữ tệp). Với compose:

```bash
# sao lưu (chạy hằng ngày bằng cron)
docker compose exec -T db sh -c 'mariadb-dump -u root -p"$MARIADB_ROOT_PASSWORD" --single-transaction --routines --default-character-set=utf8mb4 ledgerly' | gzip > /var/backups/ledgerly-$(date +%F).sql.gz

# khôi phục vào CSDL trống
gunzip -c ledgerly-2026-12-07.sql.gz | docker compose exec -T db sh -c 'mariadb -u root -p"$MARIADB_ROOT_PASSWORD" --default-character-set=utf8mb4 ledgerly'
```

Không dùng Docker: thay bằng `mysqldump`/`mariadb-dump -u ledgerly -p ledgerly`. Cặp lệnh dump + restore (không qua Docker) đã được diễn tập trên dữ liệu thử: số dòng mọi bảng khớp sau khi khôi phục. Phiên bản qua `docker compose exec` chưa chạy thử, **hãy diễn tập khôi phục một lần** trước khi cần đến nó.

Một bản sao lưu chỉ nằm trên chính máy chủ thì mất cùng máy chủ. Hãy chép định kỳ sang nơi khác (máy khác, kho đối tượng), giữ vài bản theo ngày/tuần, và **thử khôi phục định kỳ**.

Ngoài ra mỗi người dùng tự tải được bản dữ liệu JSON của mình ở trang Cài đặt; đó là tiện ích cho người dùng, không thay cho sao lưu CSDL.

### Nâng cấp

```bash
# 1. sao lưu (lệnh ở trên)
# 2. đưa mã mới lên (git pull hoặc ghi đè thư mục, giữ nguyên .env)
docker compose up -d --build     # cách B: npm ci && npm run build && sudo systemctl restart ledgerly
```

Migration mới chạy tự động lúc khởi động (có khóa nên hai bản không migrate đè nhau). Nếu một migration lỗi giữa chừng, CSDL có thể ở trạng thái nửa vời vì DDL của MySQL không nằm trong transaction: khôi phục từ bản sao lưu ở bước 1. Đừng bao giờ sửa file migration đã áp dụng (server sẽ từ chối khởi động); hãy tạo file mới `0002_…sql`.

### Theo dõi

- `GET /api/health` trả 200 khi CSDL truy vấn được: trỏ dịch vụ theo dõi uptime (UptimeRobot, Better Stack…) vào đó.
- Log là mỗi dòng một JSON (`method`, `path`, `status`, `ms`, `uid`), không ghi query string, mật khẩu hay nội dung body. Xem bằng `docker compose logs app` hoặc `journalctl -u ledgerly`. Docker mặc định không xoay log: thêm `logging: { driver: json-file, options: { max-size: "10m", max-file: "3" } }` cho service `app` để khỏi đầy đĩa.

## 8. Trước khi mở cho người dùng thật

Danh sách theo thứ tự nên làm:

1. **Chạy bộ test trên đúng loại CSDL bạn dùng** (đặc biệt nếu là MySQL 8). Tạo CSDL riêng `ledgerly_test`, rồi: `TEST_DATABASE_URL=mysql://… npm test`. Phải đạt 106/106. Bộ test **xóa sạch mọi bảng** trong CSDL được chỉ định, nên tuyệt đối không trỏ vào CSDL thật.
2. **Kiểm tra cookie** trong DevTools → Application → Cookies sau khi đăng nhập trên HTTPS: phải có `HttpOnly`, `Secure`, `SameSite=Lax`, tên bắt đầu bằng `__Host-`.
3. **Kiểm tra giới hạn tần suất thấy đúng IP**: nhập sai mật khẩu 9 lần liên tiếp từ máy bạn phải bị chặn (429), và máy khác vẫn đăng nhập được. Nếu máy khác cũng bị chặn, `TRUST_PROXY` đang thấp hơn thực tế.
4. **Kiểm tra thao tác ghi qua proxy**: thêm một giao dịch trên trang thật. Lỗi 403 "khác nguồn gốc" nghĩa là proxy chưa chuyển tiếp `Host` (mục 3.4).
5. **Diễn tập sao lưu và khôi phục** (mục 7).
6. **Đóng đăng ký** nếu chỉ dùng cá nhân (mục 3.5).

### Nếu định mở cho người lạ, còn thiếu gì

Phần này nói thẳng khoảng cách giữa "chạy được, đã kiểm thử" và "đạt chuẩn vận hành thật":

- **Chưa có** xác thực hai bước, đặt lại mật khẩu qua email, thông báo đăng nhập lạ, danh sách phiên để người dùng tự thu hồi, nhật ký kiểm toán thao tác quản trị.
- **Chưa có** giám sát lỗi (Sentry hay tương đương), cảnh báo, kiểm thử tải, và chưa có ai ngoài tôi rà soát bảo mật. Nếu lưu dữ liệu tài chính của người khác, hãy cân nhắc nhờ một đợt rà soát/kiểm thử xâm nhập độc lập.
- **Bộ giới hạn tần suất** chỉ chạy đúng với một bản (mục 1).
- **Pháp lý**: dữ liệu tài chính của người dùng là dữ liệu cá nhân. Nếu có người dùng tại Việt Nam, hãy tìm hiểu các yêu cầu của Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân, chuẩn bị điều khoản sử dụng và chính sách quyền riêng tư. Tôi không phải luật sư; hãy hỏi người có chuyên môn.

## 9. Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Khởi động báo `Cấu hình không hợp lệ: …` | Thiếu hoặc sai biến môi trường | Thông báo nêu đúng biến nào; sửa `.env` |
| Khởi động báo `ECONNREFUSED` / `Access denied` | CSDL chưa sẵn sàng, sai `DATABASE_URL`, sai mật khẩu, hoặc mật khẩu có ký tự đặc biệt chưa mã hóa URL | Kiểm tra bằng `mysql -h … -u … -p`; dùng mật khẩu chỉ gồm chữ và số |
| Xem được nhưng mọi thao tác ghi báo 403 "khác nguồn gốc" | Proxy không chuyển tiếp `Host` | Mục 3.4 |
| Đăng nhập xong lại về trang đăng nhập | Cookie `Secure` nhưng bạn truy cập bằng `http://` (không phải `localhost`) | Dùng HTTPS; chỉ để thử mới đặt `COOKIE_SECURE=false` |
| Mọi người bị 429 cùng lúc | `TRUST_PROXY=0` trong khi có proxy: tất cả bị tính là một IP | Đặt đúng số lớp proxy |
| `Migration … đã được áp dụng nhưng nội dung đã bị sửa` | Có ai sửa file migration cũ | Hoàn tác file đó; thay đổi mới viết ở file migration mới |
| `Không lấy được khóa migration` | Một tiến trình khác đang migrate, hoặc tiến trình trước chết giữa chừng | Đợi 60 giây rồi thử lại; nếu lặp lại, kiểm tra `SELECT IS_USED_LOCK('ledgerly_migrate')` |
| Chữ tiếng Việt thành `???` trong CSDL | CSDL tạo bằng bộ ký tự khác `utf8mb4` | Tạo lại CSDL với `CHARACTER SET utf8mb4`; compose đã đặt sẵn |
| `docker compose up` báo `required variable … is missing` | `.env` thiếu `DB_PASSWORD` hoặc `DB_ROOT_PASSWORD` | Điền cả hai |
| Quên mật khẩu quản trị | — | `reset-password` (mục 3.6) |
| Chưa có tài khoản quản trị mà đã đóng đăng ký | Đặt `ALLOW_REGISTRATION=false` trước khi tạo | `create-admin` (mục 3.5) không phụ thuộc cờ này |
