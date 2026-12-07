# Học từ dự án này

Đọc xong và chạy được Ledgerly chưa phải là hiểu nó. Tài liệu này giúp bạn biến mã nguồn thành năng lực của chính mình: một lộ trình đọc có câu hỏi tự kiểm tra, phần phân biệt "chạy được" với "đạt chuẩn sản xuất", các bài tập có tiêu chí đánh giá, và vài nhận xét thẳng về giá trị thương mại.

Một lưu ý quan trọng: **phần lớn mã này do AI viết**. Nó đã được kiểm thử, nhưng bạn chỉ thực sự sở hữu nó khi giải thích được từng quyết định và tự sửa được khi hỏng. Mỗi chặng dưới đây có câu hỏi; nếu không trả lời được mà chưa mở mã, hãy đọc lại chặng đó.

## 1. Lộ trình đọc code (khoảng 6 buổi)

Đọc theo thứ tự: mỗi chặng dựa vào chặng trước. Với mỗi chặng, chạy ứng dụng ở chế độ dev và **tự đặt breakpoint hoặc `console.log`** để thấy dữ liệu đi qua, đừng chỉ đọc.

### Chặng 1: dữ liệu (`db/migrations/0001_init.sql`)
Đọc từ trên xuống, chú ý các ràng buộc. Tự vẽ lại sơ đồ bảng trên giấy trước khi xem `docs/ARCHITECTURE.md`.

Tự kiểm tra:
1. Vì sao `transactions` tham chiếu danh mục bằng `(category_id, user_id)` chứ không chỉ `category_id`? Nếu bỏ `user_id` khỏi khóa ngoại, điều gì có thể xảy ra, và code ở đâu còn chặn được?
2. Vì sao xóa danh mục dùng `RESTRICT` còn xóa ngân sách theo danh mục dùng `CASCADE`?
3. Vì sao tiền là `DECIMAL(15,2)` mà không phải `DOUBLE`? Hãy tính `0.1 + 0.2` trong JavaScript và giải thích.

### Chặng 2: khởi động và cấu hình (`server/config.ts`, `index.ts`, `db.ts`, `migrate.ts`)
Tự kiểm tra:
1. Server khởi động theo thứ tự nào? Nếu `DATABASE_URL` sai, nó thất bại ở bước nào và vì sao thiết kế như vậy ("fail fast")?
2. `GET_LOCK` trong `migrate.ts` giải quyết tình huống nào? Hãy mô tả điều xảy ra nếu bỏ nó và hai container cùng khởi động.
3. Khi nhận `SIGTERM`, server làm gì, theo thứ tự nào, và tại sao có hẹn giờ 10 giây?

### Chặng 3: đăng nhập (`server/auth/*`, `server/routes/auth.ts`)
Đây là chặng quan trọng nhất cho sự nghiệp của bạn: ai cũng phải làm đăng nhập, và rất nhiều người làm sai.
Tự kiểm tra:
1. Cookie chứa gì? Trong CSDL lưu gì? Nếu kẻ tấn công đọc được toàn bộ bảng `sessions`, hắn làm được gì?
2. Vì sao đăng nhập sai email và sai mật khẩu phải trả **cùng thông báo và cùng thời gian**? Hàm `verifyAgainstDummy` làm gì?
3. `originGuard` có ba lớp. Hãy viết ra một cuộc tấn công CSRF cụ thể mà mỗi lớp chặn được và một cuộc mà hai lớp còn lại không chặn.
4. Scrypt khác `SHA-256` thế nào khi băm mật khẩu? Vì sao tham số `N` được lưu cùng chuỗi băm?

### Chặng 4: một tính năng đầy đủ (theo dấu "Ngân sách")
Đi từ `client/src/pages/BudgetsPage.tsx` → `lib/queries.ts` → `lib/api.ts` → `server/routes/budgets.ts` → `server/lib/schemas.ts` → SQL. Chạy ứng dụng, thêm một ngân sách, và theo dõi request trong tab Network.
Tự kiểm tra:
1. Mô tả đường đi của dữ liệu khi bấm "Thêm ngân sách", từ nút bấm đến dòng trong bảng `budgets` và ngược lại đến màn hình.
2. Validate ở client (`BudgetForm`) và ở server (zod) trùng nhau. Vì sao vẫn phải có cả hai? Cái nào mới là hàng rào bảo vệ?
3. Sau khi thêm ngân sách, vì sao danh sách tự cập nhật mà không cần tải lại trang? (gợi ý: `useInvalidate`)

### Chặng 5: logic dùng chung và kiểm thử (`shared/compute.ts`, `tests/`)
Tự kiểm tra:
1. Vì sao `budgetProgress` nằm ở `shared/` chứ không ở `client/`? Điều gì xảy ra nếu hai nơi tính khác nhau?
2. Đọc `tests/data.test.ts`, bài kiểm thử gửi 25 yêu cầu góp tiền cùng lúc. Nó bắt lỗi gì? Hãy tự sửa tạm thời `routes/goals.ts` để bỏ `FOR UPDATE` và chạy lại: test thất bại (tôi đã thử: số dư cuối chỉ còn 6.000 thay vì 25.000 vì nhiều yêu cầu cùng đọc một số dư cũ rồi ghi đè lên nhau). Hãy giải thích từng bước vì sao mất tiền, và vì sao `FOR UPDATE` ngăn được. Thao tác này gọi là kiểm thử đột biến (mutation testing): tự phá mã để chắc chắn test thật sự bảo vệ được nó.
3. Vì sao test chạy trên CSDL thật thay vì giả lập (mock)? Cái giá là gì?

### Chặng 6: giao diện (`client/src/`)
Tự kiểm tra:
1. Vì sao biểu đồ là SVG tự vẽ, và mỗi biểu đồ có thêm bảng số liệu? Ai dùng bảng đó?
2. Tắt CSS và dùng chỉ bàn phím: bạn thêm được một giao dịch không? Dấu hiệu nào cho thấy `<dialog>` đã bẫy tiêu điểm đúng?
3. Giải thích một lỗi bạn thấy trong `fields.tsx` (đoạn chú thích về `onBlur`): nó xảy ra thế nào, và vì sao rất khó phát hiện bằng mắt?

## 2. "Chạy được" khác "đạt chuẩn sản xuất"

| Hạng mục | Hiện trạng | Để đạt chuẩn sản xuất |
|---|---|---|
| Đúng chức năng | 106 test tích hợp + 31 kịch bản trình duyệt đạt | Giữ test trong CI, chặn merge khi đỏ (bài tập 5) |
| Bảo mật cơ bản | Băm mật khẩu, CSRF, CSP, IDOR, giới hạn tần suất đều có và có test | Rà soát độc lập; 2FA; nhật ký kiểm toán |
| Giới hạn tần suất | Đúng với một tiến trình | Kho chung (bài tập 2) |
| Vận hành | Health check, log JSON, tắt êm | Giám sát lỗi, cảnh báo, sao lưu tự động có kiểm tra khôi phục |
| Hiệu năng | Chỉ mục theo truy vấn thật | Đo bằng `EXPLAIN` và kiểm thử tải trên dữ liệu lớn |
| Phục hồi sự cố | Có hướng dẫn sao lưu | Diễn tập định kỳ, có mục tiêu thời gian khôi phục |
| Triển khai | Dockerfile, compose, chưa build thử trên máy thật | CI build ảnh, quét lỗ hổng thư viện (`npm audit`, Trivy) |
| Truy cập | axe không còn lỗi (WCAG 2.1 AA) ở các trang chính | Thử thật với trình đọc màn hình (NVDA/VoiceOver); axe chỉ bắt được một phần vấn đề |
| Trình duyệt | Chỉ Chromium | Thử Firefox và Safari |

Lúc phỏng vấn, biết nói chính xác bảng này (cái gì đã làm, cái gì chưa, vì sao) có giá trị hơn là nói "em làm quản lý tài chính".

## 3. Bài tập mở rộng

Sắp theo độ khó. Với mỗi bài: **tự làm trước, hỏi AI sau**. Khi nhờ AI, hãy nhờ nó review bài làm của bạn thay vì viết thay.

### Bài 1: giao dịch định kỳ (tiền nhà, Netflix, lương hằng tháng) [vừa]
Học: thiết kế schema, tính idempotent, múi giờ.
Yêu cầu: bảng `recurring_rules` (migration `0002`), giao diện tạo/xóa quy tắc, và một cơ chế sinh giao dịch đến hạn.
Tiêu chí đánh giá:
- Chạy cơ chế sinh giao dịch hai lần liên tiếp không tạo trùng giao dịch (có test).
- Quy tắc "ngày 31 hằng tháng" xử lý đúng tháng 2 và tháng 30 ngày (có test).
- Bỏ lỡ nhiều tháng (không ai đăng nhập) thì tự sinh bù đủ, không sinh vô hạn.
- Có một đoạn trong tài liệu giải thích bạn chọn sinh "lúc người dùng đăng nhập" hay "bằng tác vụ nền", và đánh đổi của lựa chọn đó.

### Bài 2: bộ giới hạn tần suất dùng chung cho nhiều bản [vừa]
Học: trạng thái phân tán, tính nguyên tử.
Yêu cầu: thay `lib/rateLimit.ts` bằng bản lưu trong CSDL (hoặc Redis) mà **giữ nguyên giao diện** (`hit`, `reset`).
Tiêu chí:
- Hai tiến trình server chạy song song cùng chia sẻ một bộ đếm (test bằng cách khởi hai server).
- Dọn bản ghi hết hạn; không phình bảng vô hạn.
- Có lập luận: truy vấn thêm cho mỗi request làm API chậm đi bao nhiêu, và bạn giảm thiểu thế nào (gợi ý: chỉ áp dụng chặt cho đăng nhập/đăng ký).

### Bài 3: xóa danh mục kèm chuyển giao dịch sang danh mục khác [dễ-vừa]
Học: transaction, trải nghiệm khi xóa dữ liệu có phụ thuộc.
Yêu cầu: khi xóa danh mục đang có giao dịch, hỏi chuyển sang danh mục nào (hoặc "chưa phân loại"), rồi thực hiện trong **một transaction**.
Tiêu chí:
- Xóa lỗi giữa chừng không để lại giao dịch mồ côi (có test mô phỏng lỗi).
- Chỉ chuyển sang danh mục cùng loại (thu/chi) và thuộc về chính người dùng (có test thử danh mục của người khác).
- Ngân sách của danh mục bị xóa được xử lý có chủ đích (xóa hay gộp), và giao diện nói rõ điều đó trước khi xác nhận.

### Bài 4: nhập giao dịch từ sao kê ngân hàng (CSV) [vừa-khó, giá trị sản phẩm cao nhất]
Học: xử lý dữ liệu bẩn, trải nghiệm xem trước, chống nhập trùng.
Yêu cầu: tải lên CSV sao kê, ánh xạ cột, xem trước, rồi nhập.
Tiêu chí:
- Xem trước hiển thị dòng lỗi và lý do, không nhập gì cho đến khi người dùng xác nhận.
- Nhập lại cùng một tệp không tạo giao dịch trùng (bạn tự định nghĩa "trùng" và biện minh).
- Tệp lớn (50.000 dòng) không làm server hết bộ nhớ; có giới hạn kích thước và thông báo rõ ràng.
- Có kiểm thử với tệp có dấu phẩy trong chuỗi, ký tự BOM, và dòng bắt đầu bằng `=`.

### Bài 5: CI trên GitHub Actions [dễ]
Học: tự động hóa chất lượng. Đây là bài **nên làm đầu tiên** vì ai cũng đòi hỏi.
Yêu cầu: workflow chạy mỗi lần đẩy mã: `npm ci`, `npm run check`, `npm test` (dịch vụ MariaDB làm container phụ), `npm run build`.
Tiêu chí:
- Đẩy một commit làm hỏng test thì workflow đỏ; sửa lại thì xanh.
- Thời gian chạy dưới 3 phút (dùng cache `npm`).
- README có huy hiệu trạng thái (badge).
- Thêm bước `npm audit --omit=dev` và giải thích bạn xử lý cảnh báo thế nào.

### Bài 6: xác thực hai bước TOTP (RFC 6238) [khó]
Học: mật mã ứng dụng, thiết kế luồng đăng nhập nhiều bước.
Yêu cầu: bật/tắt 2FA trong Cài đặt (mã QR + nhập mã xác nhận), yêu cầu mã khi đăng nhập, mã khôi phục dùng một lần. Tự cài đặt TOTP bằng `crypto` của Node (không thư viện), vì tự làm mới hiểu.
Tiêu chí:
- Qua được kiểm tra chéo với một ứng dụng thật (Google Authenticator, Authy…).
- Chấp nhận lệch đồng hồ ±1 bước nhưng **không** chấp nhận dùng lại cùng một mã trong cùng khoảng thời gian.
- Bí mật TOTP lưu trong CSDL được mã hóa (bạn quyết định khóa nằm ở đâu và nêu rõ rủi ro còn lại).
- Giới hạn tần suất áp dụng cho bước nhập mã.
- Đăng nhập sai mã không tiết lộ mật khẩu đúng hay sai trước bước hai.

### Bài 7: nhiều ví / tài khoản và chuyển tiền giữa ví [khó]
Học: thay đổi mô hình dữ liệu khi sản phẩm đã có dữ liệu thật.
Yêu cầu: thêm khái niệm ví (tiền mặt, ngân hàng, thẻ), mỗi giao dịch thuộc một ví, chuyển tiền giữa hai ví không tính là thu/chi.
Tiêu chí:
- Migration `0002` giữ nguyên dữ liệu cũ (tạo ví mặc định và gán mọi giao dịch hiện có), và bạn **thử nó trên bản sao dữ liệu thật**, không chỉ CSDL trống.
- Tổng số dư các ví luôn khớp tổng thu trừ tổng chi (có test thuộc tính).
- Báo cáo và ngân sách không đếm chuyển ví như chi tiêu.

## 4. Nhìn dự án này như một sản phẩm

Bạn muốn phát triển thành người dẫn dắt công nghệ và sáng lập, nên đây là nhận xét thẳng, không để làm bạn nản mà để bạn không mất công vô ích.

**Giá trị hiện tại là học tập và hồ sơ năng lực, chưa phải sản phẩm có lợi thế cạnh tranh.** Ứng dụng quản lý chi tiêu cá nhân là thị trường rất đông (ví dụ Money Lover, MISA Money Keeper và nhiều ứng dụng khác). Ghi tay từng khoản chi là lý do lớn nhất khiến người dùng bỏ các ứng dụng loại này sau vài tuần; một bản sao có đủ tính năng thì không đủ lý do để người ta đổi.

Nếu muốn đi xa hơn, hãy tìm **một nhóm người dùng hẹp có nỗi đau rõ** và để họ quyết định tính năng, thay vì cạnh tranh trực diện:
- **Người bán hàng nhỏ/freelancer** cần tách tiền cá nhân và tiền kinh doanh, theo dõi khoản phải thu, xuất báo cáo cho kế toán.
- **Cặp đôi/gia đình** chia sẻ một ví chung, ai chi gì, ai nợ ai.
- **Người nhập sao kê**: nếu bài 4 chạy tốt với sao kê các ngân hàng Việt Nam phổ biến, đó là tính năng khiến người dùng ở lại.

Cách kiểm chứng trước khi viết thêm mã: nói chuyện với 10 người trong nhóm bạn chọn, hỏi họ **hiện đang xử lý việc này thế nào và đã trả tiền cho gì**, rồi mới xây. Một sản phẩm không có người trả tiền thì vẫn là bài tập, và đó không phải điều xấu nếu bạn gọi đúng tên nó.

## 5. Trình bày thành hồ sơ năng lực

- **README là trang bán hàng của bạn**: ảnh chụp màn hình (đã có sẵn), một câu mô tả vấn đề, cách chạy trong 5 lệnh, và phần "Giới hạn đã biết". Người tuyển dụng đọc phần cuối cùng đó để đánh giá bạn có trung thực và hiểu giới hạn của mình hay không.
- **Một đoạn "tôi sẽ làm khác đi nếu..."** trong README hay buổi phỏng vấn (xem mục 2 của tài liệu này) cho thấy tư duy của người đã vận hành, không chỉ người đã viết.
- **Triển khai thật một bản demo** (dữ liệu mẫu, đóng đăng ký hoặc tài khoản thử riêng) và đặt đường dẫn trong README. Một bản chạy được có giá trị hơn mười ảnh chụp.
- **Chọn hai hoặc ba quyết định kỹ thuật bạn tự bảo vệ được** (ví dụ phiên lưu CSDL thay vì JWT, khóa ngoại ghép để cách ly người dùng, biểu đồ SVG tự vẽ) và luyện nói trong hai phút mỗi cái, gồm cả phương án bạn đã bỏ.
- **Đừng khoe những gì bạn không giải thích được.** Nếu một phần mã bạn chưa hiểu, hãy hoàn thành chặng đọc tương ứng ở mục 1 trước khi đưa nó vào CV.
