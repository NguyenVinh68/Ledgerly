import { useEffect, useState } from "react";

/** Giữ giá trị cũ cho tới khi người dùng ngừng gõ `delay` ms: tránh gửi một request cho mỗi phím. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
