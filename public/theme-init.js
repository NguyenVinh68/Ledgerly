// Chạy trước khi trình duyệt vẽ trang để tránh "nháy" giao diện sáng rồi mới sang tối.
// Giá trị lưu: "light" | "dark" | (không có = theo hệ thống).
try {
  var t = localStorage.getItem("lg-theme");
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
} catch (e) {
  /* trình duyệt chặn localStorage: dùng theo hệ thống */
}
