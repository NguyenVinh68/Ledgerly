import { Compass } from "lucide-react";
import { Link } from "wouter";
import { Empty, useDocumentTitle } from "@/ui/misc";

export function NotFoundPage() {
  useDocumentTitle("Không tìm thấy trang");
  return (
    <div className="panel">
      <Empty
        icon={<Compass size={26} />}
        title="Không tìm thấy trang này"
        action={
          <Link href="/" className="btn btn-primary">
            Về tổng quan
          </Link>
        }
      >
        Đường dẫn có thể đã gõ sai hoặc trang đã được chuyển đi.
      </Empty>
    </div>
  );
}
