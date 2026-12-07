# Kiến trúc Ledgerly

Tài liệu này giải thích **vì sao** mã được tổ chức như hiện tại, không chỉ **cái gì** có trong đó. Mỗi quyết định kèm phương án thay thế và cái giá phải trả, để bạn có thể tự quyết định đổi hướng khi dự án lớn lên.

## 1. Bức tranh chung

```
Trình duyệt ──HTTPS──▶ Nginx/Caddy ──HTTP──▶ Node (Express)  ──────▶ MySQL/MariaDB
 React SPA              (TLS, nén tĩnh)       │  /api/*  JSON
                                              │  /assets/*, index.html (tệp đã build)
                                              └─ một tiến trình, không trạng thái cục bộ
                                                 ngoại trừ bộ đếm giới hạn tần suất
```

Một tiến trình Node phục vụ cả API lẫn giao diện đã build. Lựa chọn này (monolith) cố ý đơn giản: một thứ để triển khai, một nguồn gốc (origin) duy nhất nên không cần CORS và cookie đăng nhập có thể đặt `SameSite=Lax` + `HttpOnly`.

**Đánh đổi**: khi cần phục vụ tệp tĩnh qua CDN hoặc tách đội frontend/backend, bạn sẽ tách `dist/client` ra. Việc này dễ vì API không phụ thuộc vào giao diện; nhưng lúc đó phải thiết kế lại CORS và cookie (xem bài tập 6 trong HOC-TU-DU-AN.md).

### Một request đi qua những tầng nào

```
request
  → compression
  → securityHeaders        CSP, X-Frame-Options, HSTS (khi cookie Secure)…
  → requestLogger          ghi một dòng JSON khi request kết thúc (không ghi query string)
  → /api:
      express.json(100kb)  body quá lớn bị từ chối
      Cache-Control: no-store
      originGuard          chặn CSRF
      rateLimit(api)       600 request/phút/IP
      loadSession          đọc cookie → tìm phiên trong DB → gắn req.user
      → router theo nhóm (auth, transactions, …)
          requireAuth / requireAdmin
          validate(zod)    mọi dữ liệu vào đều qua schema; sai thì 400 kèm lỗi theo từng trường
          truy vấn SQL tham số hóa, luôn kèm user_id = req.user.id
  → express.static / index.html (SPA fallback)
  → errorHandler           ApiError → JSON; lỗi lạ → 500 chung chung, chi tiết chỉ vào log
```

## 2. Cơ sở dữ liệu

```mermaid
erDiagram
  users ||--o{ sessions : "có"
  users ||--o{ categories : "sở hữu"
  users ||--o{ transactions : "sở hữu"
  users ||--o{ budgets : "sở hữu"
  users ||--o{ goals : "sở hữu"
  categories ||--o{ transactions : "phân loại (RESTRICT)"
  categories ||--o{ budgets : "hạn mức (CASCADE)"
  goals ||--o{ goal_contributions : "nhật ký góp/rút"

  users {
    int id PK
    varchar email UK
    varchar password_hash
    enum role
    tinyint is_active
    decimal savings_target
  }
  sessions {
    char64 id PK "SHA-256 của token"
    int user_id FK
    datetime expires_at
  }
  categories {
    int id PK
    int user_id FK
    enum kind
    varchar name
    varchar icon
    char7 color
  }
  transactions {
    int id PK
    int user_id FK
    int category_id FK "NULL = chưa phân loại"
    enum kind
    decimal amount
    date occurred_on
  }
  budgets {
    int id PK
    int user_id FK
    int category_id FK
    char7 period "YYYY-MM"
    decimal amount
  }
  goals {
    int id PK
    int user_id FK
    decimal target_amount
    decimal saved_amount
    date deadline
  }
  goal_contributions {
    int id PK
    int goal_id FK
    int user_id FK
    decimal amount "dương = góp, âm = rút"
  }
```

Schema đầy đủ có chú thích ở [db/migrations/0001_init.sql](../db/migrations/0001_init.sql). Những điểm đáng học:

**Cách ly dữ liệu giữa người dùng nằm ở CSDL, không chỉ ở code.** Giao dịch tham chiếu danh mục bằng **khóa ngoại ghép** `(category_id, user_id) → categories(id, user_id)`. Nghĩa là dù một lỗi ở tầng ứng dụng quên kiểm tra quyền sở hữu, CSDL vẫn từ chối việc gán giao dịch của A vào danh mục của B. Cái giá: bảng cha phải có thêm một khóa `UNIQUE (id, user_id)`, và câu lệnh `INSERT` lỗi sẽ báo lỗi khóa ngoại thay vì thông báo thân thiện (code đã dịch lỗi này sang thông báo tiếng Việt).

**Ràng buộc `CHECK`** (`amount > 0`, `savings_target` trong khoảng cho phép, `saved_amount >= 0`) làm lớp phòng thủ thứ hai sau zod. MySQL chỉ thực thi `CHECK` từ **8.0.16**; MariaDB từ 10.2.1. Bản cũ hơn bỏ qua im lặng, đó là lý do `README` yêu cầu phiên bản tối thiểu.

**Tiền dùng `DECIMAL(15,2)`**, không dùng `FLOAT`/`DOUBLE`. Driver được cấu hình `decimalNumbers: true` nên giá trị về JavaScript là `number`. Điều này an toàn vì `MAX_AMOUNT` = 999.999.999.999 (dưới 10¹²) nhân hai chữ số thập phân vẫn nhỏ hơn 2⁵³, và mọi phép cộng/làm tròn tiền đi qua `roundMoney`. Nếu bạn cần số rất lớn hoặc nhiều tiền tệ, hãy lưu **số nguyên theo đơn vị nhỏ nhất** (ví dụ cent) hoặc dùng thư viện decimal. VND không có đơn vị nhỏ hơn đồng nên hai chữ số thập phân thực ra thừa; giữ lại để mở đường cho đa tiền tệ.

**Thời gian lưu UTC.** Mỗi kết nối chạy `SET time_zone='+00:00'`, ngày của giao dịch (`occurred_on`) là kiểu `DATE` thuần (không có múi giờ) và do trình duyệt gửi lên theo ngày địa phương của người dùng. `dateStrings: true` ngăn driver tự đổi `DATE` sang `Date` của JavaScript (nguồn gốc của lỗi "lệch một ngày" kinh điển).

**Số dư mục tiêu là dữ liệu dẫn xuất nhưng được lưu** (`goals.saved_amount`) bên cạnh nhật ký `goal_contributions`. Hai nơi cùng ghi dễ lệch nhau, nên mọi lần góp/rút chạy trong **một transaction có khóa dòng** (`SELECT … FOR UPDATE`), và có bài kiểm thử xác nhận tổng nhật ký luôn bằng `saved_amount`, kể cả khi hai yêu cầu đến cùng lúc.

**Chỉ mục** được chọn theo truy vấn thực tế: `(user_id, occurred_on, id)` cho danh sách giao dịch theo ngày, `(user_id, category_id, occurred_on)` cho báo cáo theo danh mục. Với một người dùng vài chục nghìn giao dịch, các truy vấn đều đi qua chỉ mục. Tìm kiếm theo chữ (`q`) dùng `LIKE '%…%'` nên **quét toàn bộ giao dịch của người dùng đó**: chấp nhận được ở quy mô cá nhân; ở quy mô lớn dùng `FULLTEXT` hoặc công cụ tìm kiếm.

**Migration** là các file SQL đánh số, chạy đúng một lần ([server/migrate.ts](../server/migrate.ts)): có `GET_LOCK` để hai container khởi động cùng lúc không migrate đè nhau, có checksum để phát hiện ai đó sửa file đã áp dụng. Giới hạn cần biết: DDL của MySQL **không nằm trong transaction**, nên một migration chạy dở rồi lỗi sẽ để lại trạng thái nửa vời. Cách xử lý: viết mỗi migration nhỏ, sao lưu trước khi nâng cấp, và nếu lỗi thì khôi phục từ bản sao lưu.

## 3. Mô hình bảo mật

| Mối đe dọa | Cách chặn | Ở đâu |
|---|---|---|
| Lộ bảng người dùng → lộ mật khẩu | Băm **scrypt** (N=2¹⁵, r=8, p=1, muối riêng 16 byte); định dạng lưu kèm tham số nên có thể tăng độ khó sau này và tự băm lại khi đăng nhập (`needsRehash`) | `server/auth/password.ts` |
| Mật khẩu yếu | ≥ 8 ký tự, ≤ 128, không nằm trong danh sách phổ biến, không lặp một ký tự, không chứa phần trước `@` của email | `passwordProblem` |
| Lộ bảng phiên → chiếm phiên | Cookie giữ token ngẫu nhiên 256 bit; DB chỉ giữ SHA-256 của token | `server/auth/sessions.ts` |
| Đánh cắp cookie bằng XSS | `HttpOnly`; CSP `script-src 'self'` không cho script nội tuyến; React thoát ký tự mặc định; không dùng `dangerouslySetInnerHTML` | `server/app.ts` |
| CSRF | Ba lớp: `SameSite=Lax`; từ chối `Sec-Fetch-Site: cross-site`; so `Origin` với host; chỉ nhận `application/json` ở request có body | `originGuard` |
| Session fixation | Luôn cấp token **mới** khi đăng nhập/đăng ký | `routes/auth.ts` |
| Dò mật khẩu | Giới hạn 8 lần/15 phút theo (IP, email) và 40 lần/15 phút theo IP; đăng ký 10 lần/giờ/IP | `lib/rateLimit.ts` |
| Dò xem email có tài khoản không | Email không tồn tại và mật khẩu sai trả **cùng thông báo, cùng thời gian** (vẫn chạy một lần scrypt giả) | `verifyAgainstDummy` |
| Đọc/sửa dữ liệu người khác (IDOR) | Mọi truy vấn có `user_id = ?`; khóa ngoại ghép ở CSDL; có kiểm thử riêng cho từng loại tài nguyên | `tests/data.test.ts` |
| Tăng quyền | `role` chỉ đổi qua API quản trị; quản trị viên không thể tự khóa hoặc tự đổi quyền của chính mình (nên luôn còn ít nhất một quản trị viên); xóa tài khoản có chốt chặn nếu đó là quản trị viên cuối cùng | `routes/admin.ts`, `routes/auth.ts` |
| Tài khoản bị khóa vẫn dùng được phiên cũ | Khóa → xóa mọi phiên; `findSession` còn kiểm `is_active = 1` | `sessions.ts` |
| Đổi mật khẩu mà kẻ khác vẫn đang đăng nhập | Đổi mật khẩu → đăng xuất mọi phiên **khác** | `routes/auth.ts` |
| SQL injection | Chỉ dùng câu lệnh tham số hóa (`?`); phần sắp xếp chọn từ danh sách cố định, không ghép chuỗi người dùng | toàn bộ `server/` |
| Chèn công thức vào Excel/CSV (CSV injection) | CSV: ô văn bản bắt đầu bằng `= + - @`, tab hoặc xuống dòng được thêm dấu `'` phía trước. XLSX: chữ luôn ghi dạng chuỗi (`inlineStr`), không bao giờ là công thức | `lib/csv.ts`, `lib/xlsx.ts` |
| Clickjacking, đoán kiểu nội dung | `frame-ancestors 'none'` + `X-Frame-Options: DENY`; `nosniff` | `securityHeaders` |
| Lộ thông tin qua lỗi | Lỗi không lường trước trả 500 chung chung; chi tiết chỉ nằm trong log | `errorHandler` |
| Bộ nhớ/CPU bị lạm dụng | Body JSON ≤ 100 KB; `limit` ≤ 500; khoảng báo cáo ≤ 5 năm; giới hạn tần suất cho cả API | `schemas.ts`, `app.ts` |

**Những gì chưa có** (cần cân nhắc nếu mở công khai): xác thực hai bước, thông báo khi đăng nhập từ thiết bị lạ, danh sách phiên để người dùng tự thu hồi, nhật ký kiểm toán cho thao tác quản trị, CAPTCHA, kiểm tra mật khẩu với cơ sở dữ liệu mật khẩu bị lộ. Xem phần "Trước khi mở công khai" trong DEPLOY.md.

## 4. Giao diện

- **Dữ liệu từ server** do TanStack Query quản lý (cache, tải lại nền, hủy khi đổi tham số). Sau mỗi thao tác ghi, `useInvalidate` chỉ làm mới đúng nhóm truy vấn bị ảnh hưởng (thêm giao dịch → tổng quan, danh sách, ngân sách, báo cáo), không tải lại mọi thứ.
- **Không có kho trạng thái toàn cục.** Trạng thái giao diện (hộp thoại mở, bộ lọc) nằm ở component sở hữu nó; chỉ có ba context nhỏ: đăng nhập, toast, hộp thoại thêm giao dịch.
- **Biểu đồ vẽ tay bằng SVG** (`client/src/charts/`) thay vì thư viện: bundle nhỏ hơn, kiểm soát hoàn toàn truy cập (mỗi biểu đồ có bảng số liệu thay thế, tooltip dùng được bằng bàn phím) và CSP không cần nới lỏng. Cái giá: bạn tự bảo trì phần tính tỷ lệ trục và va chạm nhãn; nếu cần nhiều loại biểu đồ hơn (tròn, vùng, nhiều trục), hãy cân nhắc một thư viện.
- **Giao diện sáng/tối** bằng biến CSS (`styles/tokens.css`). Một tệp nhỏ `public/theme-init.js` chạy trước khi React tải để đặt đúng theme, tránh nháy trắng; nó là tệp riêng vì CSP cấm script nội tuyến.
- **Truy cập (a11y)**: liên kết "Bỏ qua tới nội dung", tiêu điểm chuyển vào nội dung khi đổi trang, hộp thoại dùng thẻ `<dialog>` gốc (tự bẫy tiêu điểm, đóng bằng Esc), lỗi form gắn `aria-invalid`/`aria-describedby` và đưa tiêu điểm tới ô lỗi đầu tiên, trạng thái không chỉ dựa vào màu (luôn kèm biểu tượng và chữ), tôn trọng `prefers-reduced-motion`.

## 5. Quyết định thiết kế và phương án thay thế

| Quyết định | Vì sao | Phương án khác và khi nào nên đổi |
|---|---|---|
| Tự làm đăng nhập email + mật khẩu | Không phụ thuộc dịch vụ ngoài, học được cách làm đúng | Dùng OAuth/OIDC (Google, GitHub) hoặc nhà cung cấp danh tính khi cần đăng nhập xã hội, 2FA, quên mật khẩu mà không muốn tự vận hành |
| Phiên lưu trong CSDL | Thu hồi tức thì (khóa người dùng, đổi mật khẩu); không phải xoay khóa ký | JWT không trạng thái khi cần nhiều dịch vụ xác thực chung; đổi lại khó thu hồi, cần danh sách thu hồi |
| SQL thuần + migration tay | Thấy rõ truy vấn, kiểm soát chỉ mục/ràng buộc | ORM (Prisma, Drizzle, Kysely) khi nhiều lập trình viên cùng làm và muốn kiểu dữ liệu sinh tự động |
| zod ở mọi biên vào | Một nguồn sự thật cho kiểu và kiểm tra; lỗi theo từng trường dùng thẳng cho form | Sinh schema từ OpenAPI khi API cần công khai cho bên thứ ba |
| Mã tính toán dùng chung (`shared/`) | Cùng một hàm tính tiến độ ngân sách/dự báo cho server và client, không thể lệch nhau | Giữ ở server và gọi qua API nếu logic nhạy cảm hoặc quá phức tạp |
| Giới hạn tần suất trong bộ nhớ | Không cần Redis cho một tiến trình | Redis hoặc bảng CSDL khi chạy nhiều bản (bài tập 2) |
| Một CSDL, một nhóm bảng, cột `user_id` (multi-tenant theo hàng) | Đơn giản, đủ cho hàng nghìn người dùng | Schema/CSDL riêng cho từng khách khi cần cách ly pháp lý hoặc khách doanh nghiệp lớn |

## 6. Mở rộng quy mô: nút thắt đầu tiên sẽ ở đâu

1. **Bộ giới hạn tần suất** (trạng thái trong bộ nhớ) bị nhân lên khi chạy nhiều bản.
2. **Kết nối CSDL**: mỗi tiến trình giữ tối đa `DB_POOL_SIZE` (mặc định 10); nhiều bản × pool có thể vượt `max_connections` của MySQL.
3. **Các truy vấn báo cáo** gộp theo ngày/tháng trên bảng `transactions`: tốt với chỉ mục hiện có đến hàng triệu dòng cho mỗi người dùng; trước đó hãy đo bằng `EXPLAIN`.
4. **`LIKE '%q%'`** khi tìm kiếm (mục 2).
5. **Tạo file Excel trong bộ nhớ**: báo cáo giới hạn 5 năm nên bị chặn trên, nhưng đây là chỗ cần chuyển sang streaming nếu nới giới hạn.

Chưa có kiểm thử tải: các nhận định trên dựa vào phân tích truy vấn, chưa được đo.
