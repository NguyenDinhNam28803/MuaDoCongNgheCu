"use client";

/**
 * Lỗi ở chính layout gốc (hiếm). Thay cả trang nên tự có <html>/<body> và không dùng CSS của ứng dụng
 * (có thể chính phần đó đang lỗi).
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="vi">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#fff", color: "#111" }}>
        <main role="alert" style={{ maxWidth: 480, margin: "15vh auto", padding: "0 20px", textAlign: "center" }}>
          <h1 style={{ fontSize: 22 }}>Trang đang gặp sự cố</h1>
          <p style={{ color: "#555", lineHeight: 1.5 }}>Xin lỗi, có lỗi khi tải trang. Bạn thử lại sau ít phút.</p>
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 12, minHeight: 44, padding: "0 20px", borderRadius: 10, border: "1px solid #111", background: "#111", color: "#fff", fontSize: 15 }}
          >
            Thử lại
          </button>
          {error.digest && <p style={{ marginTop: 16, fontSize: 12, color: "#777" }}>Mã lỗi: {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
