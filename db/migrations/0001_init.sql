-- Ledgerly · schema khởi tạo (MySQL 8 / MariaDB 10.5+)
--
-- Nguyên tắc thiết kế:
--   1. Mọi bảng nghiệp vụ đều có user_id: một người dùng không bao giờ thấy dữ liệu của người khác.
--   2. Tính toàn vẹn nằm ở DATABASE (khóa ngoại, UNIQUE, CHECK), không chỉ ở code ứng dụng.
--      Ví dụ: một giao dịch KHÔNG THỂ trỏ tới danh mục của người dùng khác nhờ khóa ngoại ghép (category_id, user_id).
--   3. Thời gian lưu theo UTC (ứng dụng đặt time_zone của phiên kết nối = +00:00).
--   4. Tiền lưu DECIMAL(15,2): chính xác tuyệt đối, không dính lỗi làm tròn số thực.

CREATE TABLE users (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email          VARCHAR(190) NOT NULL,                        -- luôn lưu chữ thường
  name           VARCHAR(100) NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,                        -- scrypt$N$r$p$salt$hash
  role           ENUM('user','admin') NOT NULL DEFAULT 'user',
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  savings_target DECIMAL(4,3) NOT NULL DEFAULT 0.200,          -- 0.050 – 0.700
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at  DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY users_email_uq (email),
  CONSTRAINT users_savings_chk CHECK (savings_target >= 0.050 AND savings_target <= 0.700)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Phiên đăng nhập. Cookie giữ token ngẫu nhiên; DB chỉ lưu SHA-256 của token,
-- nên lộ bảng này cũng không giúp kẻ tấn công mạo danh phiên.
CREATE TABLE sessions (
  id           CHAR(64) NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at   DATETIME NOT NULL,
  user_agent   VARCHAR(255) NULL,
  PRIMARY KEY (id),
  KEY sessions_user_idx (user_id),
  KEY sessions_expires_idx (expires_at),
  CONSTRAINT sessions_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE categories (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  kind       ENUM('income','expense') NOT NULL,
  name       VARCHAR(60) NOT NULL,
  icon       VARCHAR(30) NOT NULL DEFAULT 'circle',
  color      CHAR(7) NOT NULL DEFAULT '#7b8794',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- Mỗi người không có hai danh mục trùng tên (không phân biệt hoa/thường và dấu nhờ collation *_unicode_ci).
  UNIQUE KEY categories_user_kind_name_uq (user_id, kind, name),
  -- Cần khóa này để các bảng khác tham chiếu ghép (id, user_id) → ép "cùng một chủ".
  UNIQUE KEY categories_id_user_uq (id, user_id),
  CONSTRAINT categories_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE transactions (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  category_id INT UNSIGNED NULL,                               -- NULL = chưa phân loại
  kind        ENUM('income','expense') NOT NULL,
  title       VARCHAR(160) NOT NULL,
  amount      DECIMAL(15,2) NOT NULL,
  occurred_on DATE NOT NULL,
  note        VARCHAR(500) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- Truy vấn chính: "giao dịch của tôi trong khoảng ngày…" (sắp xếp theo ngày mới nhất).
  KEY transactions_user_date_idx (user_id, occurred_on, id),
  -- Báo cáo/ngân sách theo danh mục.
  KEY transactions_user_cat_date_idx (user_id, category_id, occurred_on),
  KEY transactions_category_idx (category_id, user_id),
  CONSTRAINT transactions_amount_chk CHECK (amount > 0),
  CONSTRAINT transactions_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  -- RESTRICT: không xóa được danh mục đang có giao dịch (tránh mất phân loại âm thầm).
  CONSTRAINT transactions_category_fk FOREIGN KEY (category_id, user_id) REFERENCES categories (id, user_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE budgets (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  period      CHAR(7) NOT NULL,                                -- 'YYYY-MM'
  amount      DECIMAL(15,2) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY budgets_user_cat_period_uq (user_id, category_id, period),
  KEY budgets_user_period_idx (user_id, period),
  CONSTRAINT budgets_amount_chk CHECK (amount > 0),
  CONSTRAINT budgets_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT budgets_category_fk FOREIGN KEY (category_id, user_id) REFERENCES categories (id, user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE goals (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  title         VARCHAR(160) NOT NULL,
  icon          VARCHAR(30) NOT NULL DEFAULT 'piggy-bank',
  color         CHAR(7) NOT NULL DEFAULT '#2f9e6f',
  target_amount DECIMAL(15,2) NOT NULL,
  saved_amount  DECIMAL(15,2) NOT NULL DEFAULT 0,
  deadline      DATE NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY goals_id_user_uq (id, user_id),
  KEY goals_user_idx (user_id),
  CONSTRAINT goals_target_chk CHECK (target_amount > 0),
  CONSTRAINT goals_saved_chk CHECK (saved_amount >= 0),
  CONSTRAINT goals_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Nhật ký góp/rút: amount > 0 là góp, amount < 0 là rút.
-- goals.saved_amount luôn bằng tổng nhật ký (cập nhật cùng một transaction, có khóa dòng).
CREATE TABLE goal_contributions (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  goal_id    INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  amount     DECIMAL(15,2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY goal_contributions_goal_idx (goal_id, created_at),
  CONSTRAINT goal_contributions_amount_chk CHECK (amount <> 0),
  CONSTRAINT goal_contributions_goal_fk FOREIGN KEY (goal_id, user_id) REFERENCES goals (id, user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
