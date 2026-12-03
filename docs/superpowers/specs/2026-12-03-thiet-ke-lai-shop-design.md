# Thiết kế lại giao diện shop (phía khách) — đánh giá & kế hoạch

Ngày: 03/12/2026 · Trạng thái: **đề xuất, chờ duyệt**

## 1. Mục đích

Sau khi làm lại admin (nhánh `feat/admin-redesign`), đưa phần website cho khách về cùng một chuẩn:

- các trang **trông và cư xử nhất quán**;
- khách đi từ **tìm máy → tin máy → đặt giữ** nhanh hơn, nhất là trên điện thoại.

Không đổi nhận diện TECNOVA: xanh `#0b7a4b`, đen `#0f1419`, Be Vietnam Pro + JetBrains Mono, bo góc lớn, nút viên thuốc.

## 2. Đánh giá hiện trạng

| Trang | Mức hoàn thiện | Điểm mạnh | Vấn đề chính |
|---|---|---|---|
| Header + footer | Tốt | Dải cam kết, tìm kiếm, nút "Bán máy cũ", menu trượt trên điện thoại | Footer mỏng: không có danh mục, không có đường dẫn tìm đường tới quầy |
| Trang chủ `/` | Tốt | Hero 3D + tìm kiếm, danh mục, lưới "Mới lên kệ", tầm giá, câu chuyện kiểm định, ước giá thu cũ, FAQ | Dài; chỉ cần chỉnh nhỏ |
| Danh sách máy `/may` | Trung bình | Lọc theo loại, tình trạng, hạng, giá; sắp xếp; phân trang | Trên điện thoại khối lọc (5 ô + nút) chiếm gần một màn trước khi thấy máy. Không thấy ngay đang bật bộ lọc nào. Màn hình rộng không có cột lọc bên trái |
| Chi tiết máy `/may/[slug]` | Khá tốt | Ảnh thật, hộ chiếu thiết bị, dấu "ĐÃ KIỂM ĐỊNH", lỗi ghi rõ, thanh Gọi/Zalo dính đáy | Ảnh không có ảnh nhỏ để chọn hay phóng to. Ba nút hành động (Đặt giữ / Gọi / Zalo) nặng ngang nhau. Chỉ gợi ý máy tương tự khi máy đã bán |
| Đặt giữ máy `/dat-hang/[id]` | Trung bình | Form ngắn, nhận tại quầy hoặc giao tận nơi, COD hoặc QR | Một cột hẹp, không nói rõ "đặt xong thì chuyện gì xảy ra", không nhắc lại cam kết đổi trả |
| Theo dõi đơn `/don/[token]` | Trung bình | Trạng thái, QR chuyển khoản, liên hệ | Trạng thái chỉ là một khối chữ, không có thanh tiến trình. Không có ảnh máy |
| Phụ kiện `/phu-kien` | **Yếu** | Có giá và tồn kho | Kiểu chữ và thẻ cũ (tiêu đề nhỏ, thẻ trơn), không lọc, không nút hỏi mua. Khác hẳn phần còn lại |
| Chính sách `/chinh-sach` | **Yếu** | Đủ nội dung | Một khối chữ dài, tiêu đề nhỏ, không mục lục, hạng A/B/C không trực quan |

**Kết luận:** nền tảng đã tốt (trang chủ, chi tiết máy, header). Không cần vẽ lại từ đầu. Chỗ yếu tập trung ở **các trang phụ** và **luồng chốt đơn**.

## 3. Các hướng đã cân nhắc

1. **Vẽ lại toàn bộ shop từ đầu.** Loại: phá phần đang tốt, động tới SEO (canonical, JSON-LD) và các test e2e của shop mà không có lý do.
2. **Chỉ sửa luồng chốt đơn** (chi tiết → đặt giữ → đơn). Có giá trị nhưng bỏ sót phụ kiện và chính sách, là hai trang trông lệch nhất.
3. **Đề xuất: nâng cấp theo trang, ưu tiên chỗ yếu và luồng chốt đơn.** Giữ trang chủ và header, chỉ chỉnh nhỏ. Làm 3 giai đoạn, mỗi giai đoạn tách được một PR.

## 4. Đề xuất chi tiết

### GĐ1 — Đồng bộ các trang yếu (nhanh, thấy ngay)

**Danh sách máy `/may`**
- Màn hình rộng: cột lọc bên trái (loại, tình trạng, hạng, khoảng giá), kết quả bên phải. Hàng trên kết quả có số máy và ô sắp xếp.
- Điện thoại: nút **"Lọc (2)"** mở ngăn trượt từ dưới, thay cho khối lọc chiếm chỗ.
- Hàng chip "bộ lọc đang bật", mỗi chip có nút ✕ để bỏ.
- Vẫn là form GET để chạy không cần JavaScript, URL giữ như cũ.

**Phụ kiện `/phu-kien`**
- Đầu trang theo chuẩn mới (dòng nhỏ màu xanh, tiêu đề lớn, mô tả).
- Thẻ phụ kiện có ô hình (icon theo loại khi chưa có ảnh), giá dạng số mono, nhãn "Còn N".
- Chip lọc theo nhóm (sạc/cáp, ốp/cường lực, tai nghe…), suy ra từ tên sản phẩm.
- Nút "Hỏi qua Zalo" kèm tên phụ kiện.

**Chính sách `/chinh-sach`**
- Mục lục bên trái (màn hình rộng), mỗi phần một thẻ.
- Hạng A/B/C thành 3 thẻ so sánh cạnh nhau.
- Bảo hành và đổi trả có ô tóm tắt (số ngày, điều kiện) trên đoạn chữ.
- Giữ nguyên neo `#hang-may` và `#quyen-rieng-tu`.

**Footer**
- Thêm cột danh mục, giờ mở cửa, nút "Chỉ đường" (link bản đồ theo địa chỉ trong Cài đặt).

### GĐ2 — Luồng chốt đơn

**Chi tiết máy**
- Ảnh: một ảnh lớn kèm dải ảnh nhỏ; bấm để phóng to toàn màn hình (vuốt qua lại trên điện thoại).
- Màn hình rộng: khối "giá + nút" dính khi cuộn.
- Phân cấp nút:
  - **Đặt giữ máy** là nút chính;
  - Gọi và Zalo là nút phụ;
  - thanh dính đáy trên điện thoại giữ nguyên.
- Tóm tắt hộ chiếu (hạng, pin, số mục đạt, lỗi) đưa lên ngay dưới giá; chi tiết vẫn ở dưới.
- **"Máy tương tự"** hiện cả khi máy còn bán.

**Đặt giữ máy**
- Màn hình rộng 2 cột: form bên trái, thẻ tóm tắt máy bên phải.
- Thẻ tóm tắt gồm ảnh, giá, hạng, pin, cam kết đổi trả.
- Khối **"Sau khi đặt"** 3 bước: cửa hàng gọi xác nhận → giữ máy trong N giờ → xem máy rồi mới trả tiền.

**Theo dõi đơn**
- Thanh tiến trình: Đã đặt → Đã xác nhận → Hoàn tất (hoặc Đã huỷ).
- Đầu trang có ảnh và tên máy.
- QR chuyển khoản nổi bật hơn; nút "Lưu trang này" và "Gọi cửa hàng".

### GĐ3 — Tinh chỉnh

- Trang chủ: cân lại khoảng cách. "Mới lên kệ" và "Mua theo tầm giá" dùng chung kiểu thẻ với `/may`.
- Trang 404 và trang lỗi theo chuẩn mới, có gợi ý máy đang bán.
- Rà khả năng truy cập: tương phản, kích thước chạm ≥ 44px, nhãn cho nút chỉ có icon.

## 5. Cách làm

1. **Vẽ canvas trước** (giống admin), dùng khung TECNOVA. Mỗi màn có bản điện thoại (390px) và bản máy tính (1440px), vì phần lớn khách vào bằng điện thoại.
2. Duyệt canvas → viết kế hoạch triển khai từng giai đoạn → code, mỗi giai đoạn một PR.
3. Tách khối dùng chung ra `components/ui-kit` để admin và shop dùng chung: đầu trang, chip lọc, nhãn trạng thái, ngăn trượt.

## 6. Ràng buộc

- **Không làm vỡ:**
  - test e2e của shop (`shop.spec.ts`, `online-order.spec.ts`, `sales.spec.ts`): giữ các nhãn, vai trò và tên link mà test dựa vào, hoặc cập nhật test cùng PR;
  - SEO: canonical `/may`, JSON-LD sản phẩm, og:image, sitemap.
- **Cache:** shop dùng `"use cache"` và Cache Components. Phần đọc theo từng request phải nằm trong Suspense như hiện tại.
- **Không JavaScript vẫn dùng được:** tìm kiếm, lọc, đặt hàng vẫn là form thường. Ngăn trượt lọc trên điện thoại cần một phương án dự phòng khi không có JS.
- **Dữ liệu:**
  - phụ kiện chưa có ảnh hay nhóm, nên GĐ1 dùng icon và nhóm suy từ tên;
  - nếu muốn ảnh phụ kiện thật thì cần thêm trường ảnh cho biến thể. Đây là việc riêng, không nằm trong kế hoạch này.

## 7. Ngoài phạm vi

- Giỏ hàng nhiều máy, tài khoản khách, thanh toán online ngoài VietQR.
- Đổi logo, màu, font.
- Hình 3D ở hero (giữ nguyên).

## 8. Cần bạn quyết

1. Thứ tự giai đoạn: đề xuất **GĐ1 → GĐ2 → GĐ3**. Nếu ưu tiên tăng đơn thì làm GĐ2 trước.
2. Phụ kiện có cần ảnh thật không? Nếu có, thêm việc nhập ảnh phụ kiện trong admin.
3. Nút "Chỉ đường": dùng link Google Maps theo địa chỉ là đủ, hay cần nhúng bản đồ?
