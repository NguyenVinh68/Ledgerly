# API Ledgerly

Mọi endpoint nằm dưới `/api`, nhận và trả JSON (trừ các endpoint tải tệp). Kiểu dữ liệu đầy đủ của từng phản hồi nằm ở [shared/types.ts](../shared/types.ts); quy tắc kiểm tra dữ liệu vào nằm ở [server/lib/schemas.ts](../server/lib/schemas.ts). Hai tệp đó là nguồn sự thật, tài liệu này là bản đồ.

## Quy ước chung

**Xác thực.** Đăng nhập hoặc đăng ký thành công thì server đặt cookie phiên (`lg_sid`, hoặc `__Host-lg_sid` khi bật `COOKIE_SECURE`), `HttpOnly`, `SameSite=Lax`. Trình duyệt tự gửi lại cookie; client không bao giờ đọc được token.

**Chống CSRF.** Mọi request ghi (POST/PATCH/PUT/DELETE) phải thỏa: không có `Sec-Fetch-Site: cross-site`; nếu có `Origin` thì host phải trùng với host mà server thấy; request có body phải là `Content-Type: application/json`. Khi gọi bằng `curl`/script, hãy thêm `-H 'Content-Type: application/json'` và (nếu muốn) `-H 'Origin: https://ten-mien-cua-ban'`.

**Lỗi** luôn có dạng:

```json
{ "error": "Dữ liệu chưa hợp lệ.", "details": [{ "path": "amount", "message": "Số tiền phải lớn hơn 0." }] }
```

`details` chỉ có khi lỗi gắn với từng trường (400). Giao diện dùng `path` để hiện lỗi đúng ô nhập.

| Mã | Ý nghĩa |
|---|---|
| 400 | Dữ liệu không hợp lệ (xem `details`) |
| 401 | Chưa đăng nhập, hoặc sai email/mật khẩu |
| 403 | Không đủ quyền; tài khoản bị khóa; khác nguồn gốc (CSRF); đăng ký đang đóng |
| 404 | Không tìm thấy, **hoặc thuộc về người dùng khác** (cố ý không phân biệt hai trường hợp) |
| 409 | Trùng dữ liệu (ví dụ tên danh mục), hoặc đang được dùng nên không xóa được |
| 413 | Body quá lớn (giới hạn 100 KB) |
| 415 | Body không phải `application/json` |
| 429 | Vượt giới hạn tần suất; header `Retry-After` cho biết số giây phải chờ |
| 503 | `/api/health` không tới được CSDL |

**Định dạng.** Ngày `YYYY-MM-DD`; kỳ (tháng) `YYYY-MM`; tiền là số (không phải chuỗi), tối đa 999.999.999.999, làm tròn 2 chữ số thập phân. `amount` luôn dương: chiều thu/chi do trường `kind` (`income` | `expense`) quyết định. Riêng góp/rút mục tiêu dùng số có dấu (dương = góp, âm = rút).

**Giới hạn tần suất.** 600 request/phút/IP cho toàn API; đăng nhập 8 lần/15 phút cho mỗi cặp (IP, email) và 40 lần/15 phút cho mỗi IP; đăng ký 10 lần/giờ/IP.

## Sức khỏe hệ thống

| | |
|---|---|
| `GET /api/health` | `{ "ok": true }` nếu truy vấn `SELECT 1` thành công, ngược lại 503. Dùng cho Docker healthcheck và bộ giám sát. Không cần đăng nhập, không ghi log |

## Tài khoản (`/api/auth`)

| Endpoint | Việc | Ghi chú |
|---|---|---|
| `POST /register` | Tạo tài khoản, đăng nhập luôn | Body `{ email, name, password }`. 403 nếu `ALLOW_REGISTRATION=false`. Email trùng `ADMIN_EMAIL` thì thành quản trị viên. Tự tạo bộ danh mục mặc định |
| `POST /login` | Đăng nhập | Body `{ email, password }`. Sai email và sai mật khẩu cho **cùng** thông báo |
| `POST /logout` | Đăng xuất phiên hiện tại | 204 |
| `GET /me` | Người dùng hiện tại | 401 nếu chưa đăng nhập |
| `PATCH /me` | Đổi tên / mục tiêu tiết kiệm | `{ name?, savingsTarget? }`, mục tiêu trong 0,05 – 0,7 |
| `POST /me/password` | Đổi mật khẩu | `{ currentPassword, newPassword }`; đăng xuất mọi phiên khác |
| `GET /me/export` | Tải toàn bộ dữ liệu của bạn (JSON) | `Content-Disposition: attachment` |
| `DELETE /me` | Xóa tài khoản và toàn bộ dữ liệu | `{ password }`. Bị từ chối nếu bạn là quản trị viên cuối cùng |

## Danh mục (`/api/categories`)

| Endpoint | Việc |
|---|---|
| `GET /` | Danh sách danh mục. `?usage=1` kèm số giao dịch và ngân sách đang dùng mỗi danh mục |
| `POST /` | `{ kind, name, icon?, color? }`. 409 nếu trùng tên cùng loại (không phân biệt hoa/thường và dấu) |
| `PATCH /:id` | Đổi `name`, `icon`, `color` (không đổi `kind`) |
| `DELETE /:id` | 409 nếu còn giao dịch dùng danh mục này |

`icon` phải thuộc danh sách trong `shared/ledger.ts` (`ICON_KEYS`); `color` dạng `#RRGGBB`.

## Giao dịch (`/api/transactions`)

| Endpoint | Việc |
|---|---|
| `GET /` | Danh sách có lọc và phân trang. Query: `from`, `to`, `kind`, `categoryId` (số hoặc `none` = chưa phân loại), `q` (tìm trong tên, ghi chú, tên danh mục; không phân biệt dấu), `sort` (`date_desc` mặc định, `date_asc`, `amount_desc`, `amount_asc`), `limit` (1–500, mặc định 20), `offset`. Trả `{ items, total, totals: { income, expense, count } }` — `totals` tính trên **toàn bộ kết quả lọc**, không chỉ trang hiện tại |
| `GET /export.csv` | Cùng bộ lọc, tối đa 100.000 dòng; CSV UTF-8 có BOM để Excel đọc đúng tiếng Việt |
| `POST /` | `{ kind, title, amount, date, categoryId?, note? }`. Danh mục phải cùng loại với giao dịch và thuộc về bạn |
| `PATCH /:id` | Gửi các trường muốn đổi |
| `DELETE /:id` | 204 |

## Ngân sách (`/api/budgets`)

| Endpoint | Việc |
|---|---|
| `GET /?period=YYYY-MM` | Ngân sách của tháng, mỗi mục có `spent` (đã chi thật trong tháng) |
| `POST /` | `{ categoryId, period, amount }`; 409 nếu danh mục đã có ngân sách tháng đó; chỉ danh mục chi tiêu |
| `POST /copy` | `{ from, to }` sao chép các ngân sách chưa có sang tháng đích; trả `{ copied }` |
| `PATCH /:id` | `{ amount }` |
| `DELETE /:id` | 204 |

## Mục tiêu (`/api/goals`)

| Endpoint | Việc |
|---|---|
| `GET /` | Danh sách mục tiêu kèm số đã góp |
| `POST /` | `{ title, targetAmount, savedAmount?, deadline?, icon?, color? }` |
| `PATCH /:id`, `DELETE /:id` | Sửa / xóa (xóa kéo theo lịch sử góp) |
| `POST /:id/contributions` | `{ amount }` dương = góp, âm = rút. Rút quá số dư bị từ chối. Cập nhật số dư và nhật ký trong một transaction có khóa dòng |
| `GET /:id/contributions` | Lịch sử góp/rút, mới nhất trước |

## Tổng quan và báo cáo

| Endpoint | Việc |
|---|---|
| `GET /api/overview?period=YYYY-MM` | Toàn bộ số liệu trang Tổng quan trong **một** request: `current` và `previous` (tổng thu/chi/số giao dịch), `months` (12 tháng kết thúc ở kỳ đang xem), `daily`, `expenseByCategory`, `budgets`, `recent`, `goals`. Dự báo chi cả tháng không do server trả về: client tính bằng `forecastMonthExpense` trong `shared/compute.ts` |
| `GET /api/reports?from&to&categoryId?` | Báo cáo theo khoảng ngày (tối đa 5 năm), lọc tùy chọn theo danh mục (hoặc `none`): `totals`, `months`, `expenseByCategory`, `incomeByCategory`, `topExpenses` |
| `GET /api/reports/export.xlsx?from&to&categoryId?` | Cùng số liệu dưới dạng Excel gồm 5 trang tính (Tổng quan, Theo tháng, Theo danh mục, Giao dịch, Ngân sách); tệp .xlsx do server tự ghi, không dùng thư viện |

## Quản trị (`/api/admin`, chỉ vai trò `admin`)

Mọi route kiểm quyền ở server; người thường nhận 403 dù biết đường dẫn.

| Endpoint | Việc |
|---|---|
| `GET /overview` | Số người dùng, người dùng hoạt động, quản trị viên, người mới 7 ngày, tổng giao dịch/ngân sách/mục tiêu (chỉ số tổng, không lộ nội dung riêng tư) |
| `GET /users?q&limit&offset` | Danh sách người dùng (tìm theo email/tên), kèm số giao dịch và lần đăng nhập gần nhất |
| `PATCH /users/:id` | `{ role?, isActive? }`. Khóa (`isActive:false`) thu hồi mọi phiên của người đó ngay. Không thể tự đổi quyền hoặc tự khóa chính mình |

## Ví dụ với curl

```bash
BASE=http://localhost:3000
J='Content-Type: application/json'

# Đăng nhập và giữ cookie
curl -s -c cookies.txt -H "$J" -d '{"email":"ban@example.com","password":"mat-khau-cua-ban"}' $BASE/api/auth/login

# Thêm giao dịch
curl -s -b cookies.txt -H "$J" -d '{"kind":"expense","title":"Phở bò","amount":55000,"date":"2026-12-07"}' $BASE/api/transactions

# Danh sách tháng này
curl -s -b cookies.txt "$BASE/api/transactions?from=2026-12-01&to=2026-12-31&limit=5"

# Tải Excel báo cáo
curl -s -b cookies.txt -o bao-cao.xlsx "$BASE/api/reports/export.xlsx?from=2026-01-01&to=2026-12-31"
```
