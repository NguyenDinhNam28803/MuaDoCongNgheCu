# Chuyển động cho website (Animation) — 03/12/2026

## Mục tiêu
Chuyển động phải có **mục đích**, không trang trí:
- **Phản hồi** — người dùng biết thao tác đã được nhận (bấm thẻ, chép link, đang gửi đơn).
- **Định hướng** — biết mình vừa đi đâu (thẻ máy → trang máy, mở/đóng ảnh phóng to, ngăn lọc).
- **Dẫn mắt** — nội dung mới xuất hiện (cuộn trang chủ, khung chờ → nội dung, tiến trình đơn).

Các bước chốt đơn (form đặt giữ) không thêm hiệu ứng ngoài trạng thái đang gửi.

## Nguyên tắc kỹ thuật
| Nguyên tắc | Lý do |
|---|---|
| Chỉ animate `transform` / `opacity` | Chạy trên compositor, không tính lại bố cục → không giật, không CLS |
| 150–250ms cho tương tác, ≤ 450ms cho xuất hiện | Đủ để nhận ra, không bắt người dùng chờ |
| Không animate ảnh/tiêu đề LCP khi tải trang | Không làm chậm chỉ số LCP (ảnh đầu trang máy, hero trang chủ) |
| **CSS thuần**, không thêm thư viện (motion, gsap) | Thư viện ~30–50KB JS và buộc component thành client, phá Server Components. Đánh đổi: không có spring / kéo thả vật lý — shop không cần |
| Progressive enhancement | Trình duyệt chưa hỗ trợ scroll-driven / View Transitions → nội dung hiện đầy đủ, chỉ mất hiệu ứng |
| `prefers-reduced-motion: reduce` → **một quy tắc toàn cục** trong `globals.css` | Không phải nhớ thêm điều kiện ở từng component |

Token (`src/app/globals.css`): `--ease-out`, `--dur-fast` 150ms, `--dur-base` 220ms, `--dur-slow` 450ms.

## Danh sách hiệu ứng
| Hiệu ứng | Cách làm | Nơi dùng |
|---|---|---|
| Xuất hiện khi cuộn | `.reveal` + `animation-timeline: view()` trong `@supports`; `--i` so le phần tử | Trang chủ (danh mục, Mới lên kệ, tầm giá, các section) |
| Khung chờ → nội dung | `<Reveal>` (`components/shop/skeletons.tsx`): Suspense + `<ViewTransition exit/enter>` | `/may`, `/may/[slug]` |
| Vệt sáng khung chờ | `.skeleton` (gradient trượt) | `DeviceListSkeleton`, `DeviceDetailSkeleton` |
| Ảnh thẻ → ảnh trang máy | `<DevicePhotoTransition>` = `<ViewTransition name share="morph" default="none">` ở cả hai đầu | `DeviceCard`, `BentoCard`, `DeviceGallery` |
| Thẻ máy | hover ảnh phóng 3%, `active:scale-[.98]`, vòng focus | `DeviceCard`, `BentoCard` |
| Ảnh phóng to | mờ + phóng từ 0.96 (`data-starting/ending-style` của base-ui) | `ui/dialog.tsx` |
| Chip bộ lọc | `@starting-style` (`.chip-in`) | `/may` |
| Tiến trình đơn | vạch nối lấp đầy (`.progress-fill`), vòng nhịp ở bước hiện tại (`.step-pulse`, chỉ khi đơn còn mở) | `/don/[token]` |
| Phản hồi vi mô | icon Check `animate-in zoom-in` khi chép link; `Loader2` quay khi gửi đơn | `ShareButton`, `CopyLinkButton`, form đặt giữ |

## Giới hạn đã biết
- **Morph ảnh chỉ chạy khi trang đích render cùng lúc với điều hướng** (đã prefetch). Trang máy có phần dữ liệu động (Partial
  Prerender) nên thường đi qua khung chờ → khi đó không có morph, thay bằng hiệu ứng khung chờ → nội dung. Không lỗi.
- Next 16.4 bật View Transitions sẵn (cờ `experimental.viewTransition` đã bỏ từ 16.3). Ở chế độ dev, trang còn biên dịch
  nên không thấy đúng hiệu ứng — kiểm tra bằng `next build && next start`.
- `animation-timeline: view()` chưa có trên Firefox / Safari cũ → phần tử hiện ngay, không hiệu ứng.

## Kiểm thử
- `playwright.config.ts` đặt `reducedMotion: "reduce"` cho toàn bộ suite: test chức năng không phụ thuộc thời gian hiệu ứng.
- `e2e/motion.spec.ts` bật lại chuyển động: điều hướng thẻ → trang máy → quay lại; `.reveal` có animation khi bình thường
  và tắt khi giảm chuyển động; CLS trang chủ và `/may` < 0.05 sau khi cuộn hết trang.
