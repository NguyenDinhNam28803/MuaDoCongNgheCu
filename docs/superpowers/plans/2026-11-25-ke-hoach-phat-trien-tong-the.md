# Kế hoạch phát triển tổng thể — từ P5 đến bàn giao

Ngày: 25/11/2026 · Căn cứ: `docs/superpowers/specs/2026-11-14-tong-hop-du-an-mvp.md` + rà soát code tại commit `68b055a`.

## 1. Hiện trạng

| Hạng mục | Trạng thái |
| --- | --- |
| P1 Đăng nhập, phiên DB, phân quyền Chủ/Nhân viên | Xong |
| P2 Catalog (model, biến thể, tồn phụ kiện) | Xong |
| P3 Nhập máy, quét IMEI, kho ảnh S3 presigned | Xong |
| P4 Hộ chiếu thiết bị / kiểm định | Xong |
| P5 Website bán hàng (lọc, tìm không dấu, trang máy, SEO) | Xong |
| P6–P9, P10a/b | Chưa làm. `Order`/`OrderItem`/`Warranty` có trong schema nhưng chưa có code ghi |

Kiểm tra ngày 19/11: unit 140/140 đạt, typecheck + lint sạch. Test DB/E2E cần Docker, chưa chạy trong môi trường cloud. Chưa có CI.

## 2. Nợ kỹ thuật cần trả trước khi có tiền thật đi qua hệ thống

| # | Vấn đề | Vị trí | Mức |
| --- | --- | --- | --- |
| D1 | Bất biến chỉ nằm ở TypeScript: thiếu CHECK (có IMEI hoặc serial, tiền ≥ 0, tồn ≥ 0, OrderItem máy XOR phụ kiện); `InspectionReport`/`DeviceEvent` sửa/xóa được | `schema.prisma`, migrations | Cao |
| D2 | Nhập trùng IMEI đồng thời (bấm gửi 2 lần) → Prisma `P2002` không được bắt → lỗi 500 | `server/inventory/intake.ts` | Vừa |
| D3 | `reserveDevice` ghi cứng `fromStatus: "LISTED"` kể cả khi máy đang `RESERVED` quá hạn | `server/devices/service.ts` | Thấp |
| D4 | Đăng nhập: dò SĐT qua timing (bỏ qua scrypt khi không có user); khóa theo SĐT cho phép người ngoài khóa chủ shop | `server/auth/login.ts` | Vừa |
| D5 | `pnpm install` lỗi nếu chưa có `.env` (README ghi sai thứ tự); phiên bản `next`/`prisma`/`react` dùng `^` trên stack rất mới | `client/README.md`, `package.json` | Thấp |
| D6 | Không có CI | — | Vừa |
| D7 | Không dọn `Session` hết hạn, `LoginAttempt` cũ, ảnh tải lên bị bỏ dở; không có thời hạn lưu dữ liệu người bán (NĐ 13/2023) | — | Vừa (vận hành) |

## 3. Thứ tự đề xuất và lý do

```
GĐ0 Gia cố nền ─► P10a Deploy nháp ─► Lõi đơn hàng (P6/P7 chung) ─► P7 Bán tại quầy ─► P6 Đặt online
                                                                                    └─► P8 Báo cáo ─► P9 Chia sẻ ─► P10b Bàn giao
```

1. **GĐ0 trước mọi thứ**: ràng buộc DB rẻ nhất khi bảng còn trống; thêm sau khi đã có dữ liệu bẩn thì phải dọn dữ liệu trước.
2. **P10a ngay sau GĐ0** (spec: chủ shop dùng thật từ tuần 3–4). P1–P5 đã đủ để chủ shop nhập máy + kiểm định hằng ngày — đúng luồng dễ khiến chủ shop bỏ cuộc nhất, cần phản hồi sớm.
3. **Lõi đơn hàng thiết kế một lần cho cả P6 và P7** vì dùng chung `Order`; tránh hai đường bán khác nhau phá cơ chế chống bán trùng.
4. **P7 trước P6** (khác thứ tự spec gốc), nếu shop có quầy (câu hỏi mở #1):
   - Đơn tại quầy là đơn thật đầu tiên nhanh nhất (thước đo MVP), ít ẩn số: không chống spam, không VietQR, không giữ máy.
   - Dựng và kiểm chứng lõi đơn (sinh mã, chụp báo cáo, bảo hành, trừ tồn phụ kiện) trên luồng đơn giản, rồi P6 chỉ thêm giữ máy + phía khách.
   - Trade-off: website chưa đặt được hàng thêm ~1 tuần — chấp nhận được vì trang máy đã có nút Gọi/Zalo.
   - Nếu shop **không** có quầy: bỏ P7, giữ thứ tự spec (P6 tự tạo phiếu bảo hành khi giao xong).

## 4. Chi tiết từng giai đoạn

### GĐ0 — Gia cố nền (≈ 1,5 ngày)

- **T0.1 Migration `db_invariants`** (SQL viết tay trong migration, ghi chú ở đầu `schema.prisma` để không mất khi viết lại):
  - `Device`: `CHECK (imei IS NOT NULL OR serial IS NOT NULL)`, `CHECK ("costPrice" >= 0)`, `CHECK ("listPrice" IS NULL OR "listPrice" > 0)`, `CHECK ("batteryPct" BETWEEN 0 AND 100)`.
  - `ProductVariant`: `CHECK ("stockQty" >= 0)`, `CHECK ("isSerialized" = false OR "stockQty" = 0)` (máy có serial không dùng tồn số lượng); giá ≥ 0.
  - `DeviceCost.amount >= 0`, `Acquisition.totalPrice >= 0`, `Order.totalAmount >= 0`, `OrderItem.quantity > 0`, `OrderItem.unitPrice >= 0`.
  - `OrderItem`: `CHECK (("deviceId" IS NULL) <> ("variantId" IS NULL))`.
  - Trigger `forbid_mutation()` `BEFORE UPDATE OR DELETE` trên `InspectionReport`, `DeviceEvent` → `RAISE EXCEPTION`. `TRUNCATE` trong `test/db.ts` không kích hoạt trigger mức dòng nên test reset vẫn chạy.
  - Test DB: mỗi ràng buộc có một test ghi vi phạm → bị từ chối.
- **T0.2** Bắt `P2002` trong `intakeDevices` → `IntakeRuleError("IMEI đang có trong kho")`. Test: hai `intakeDevices` song song cùng IMEI → đúng một thành công, lần kia lỗi nghiệp vụ.
- **T0.3** `reserveDevice` đọc trạng thái thật trong giao dịch; khi giữ lại máy quá hạn thì ghi `RESERVED → RESERVED` kèm lý do "Giữ lại sau khi hết hạn".
- **T0.4** Đăng nhập: luôn chạy `verifyPassword` với hash giả khi không có user; khóa theo cặp (SĐT, IP) 5 lần/15 phút + ngưỡng chung theo SĐT 30 lần/15 phút (thêm cột `ip` vào `LoginAttempt`).
- **T0.5** README: `cp .env.example .env` trước `pnpm install`. Ghim phiên bản chính xác `next`, `react`, `react-dom`, `prisma`, `@prisma/*`.
- **T0.6 CI GitHub Actions**: job 1 lint + typecheck + unit; job 2 service `postgres:17` (+ `unaccent`) chạy `test:db`. E2E để sau (cần S3).

### P10a — Deploy bản nháp (≈ 1–2 ngày) · chờ trả lời câu hỏi #3

Khuyến nghị: **Vercel + Postgres managed có PITR (Neon/Supabase) + Cloudflare R2**.

| Phương án | Ưu | Nhược |
| --- | --- | --- |
| Managed (khuyến nghị) | Backup/SSL/cập nhật tự động, hợp "không ai bảo trì" | Chi phí theo dịch vụ; cron giới hạn tần suất trên gói free |
| VPS + Docker Compose | Rẻ, toàn quyền | Phải tự lo backup, cập nhật bảo mật, SSL — đúng rủi ro spec đã nêu |

- `prisma migrate deploy` trong bước build; bật `unaccent` trên DB managed.
- Biến `S3_*` cho R2, `pnpm storage:init` áp CORS domain thật.
- Kiểm tra: backup hằng ngày bật; thử khôi phục một lần vào DB tạm; đổi mật khẩu tài khoản seed.

### Lõi đơn hàng (≈ 2 ngày)

**Schema (migration `orders_core`)**

- `Order`: thêm `accessToken String @unique` (link xem đơn cho khách, ngẫu nhiên — **không** dùng mã đơn tuần tự làm khóa truy cập vì lộ tên/địa chỉ), `paymentStatus` (`UNPAID | PAID | REFUNDED`), `paidAt`, `holdUntil`, `cancelReason`.
- Mã đơn: `CREATE SEQUENCE order_code_seq` → `DH` + `yyMM` + số thứ tự 4 chữ số, lấy bằng `nextval` trong giao dịch (không dùng `count()+1` — race).
- `OrderEvent` (chỉ ghi thêm, cùng trigger T0.1): `orderId, fromStatus, toStatus, actorId?, reason, createdAt`.
- `OrderItem.releasedAt DateTime?` + **partial unique index** `UNIQUE ("deviceId") WHERE "deviceId" IS NOT NULL AND "releasedAt" IS NULL` → một máy chỉ nằm trong **một** đơn đang hiệu lực ở tầng DB (không dựa vào code). Hủy đơn / trả máy → set `releasedAt`.
- `Device.reservedOrderId String?` (FK `Order`) để hủy đơn biết thả máy nào; `transitionInTx` xóa cùng lúc với `reservedUntil`.

**Service `src/server/orders/`** (hàm thuần, nhận `db`/`tx`, `now`):

- `sellInTx(tx, { order, items })` — **đường bán duy nhất**: với máy gọi `transitionInTx(LISTED|RESERVED → SOLD)`, chụp `unitPrice = listPrice`, `inspectionReportId = báo cáo mới nhất`; với phụ kiện trừ tồn bằng UPDATE có điều kiện (tách `adjustAccessoryStock` thành bản nhận `tx`); tạo `Warranty` (`warrantyUsedDays` cho máy cũ, cấu hình theo hãng cho máy mới).
- `cancelOrder`, `confirmOrder`, `completeOrder`, `markPaid`, `returnDevice` (`SOLD → RETURNED`, set `releasedAt`, ghi `OrderEvent`; máy phải kiểm định lại mới lên kệ — đã có sẵn trong máy trạng thái).
- Test DB bắt buộc: bán đồng thời web + quầy cùng một máy → đúng một thành công; hủy đơn thả đúng máy; trừ tồn phụ kiện đồng thời không âm; báo cáo kiểm định được chụp đúng bản tại thời điểm bán; nhân viên không đọc được giá vốn trong DTO đơn.

### P7 — Bán nhanh tại quầy & bảo hành (≈ 2,5 ngày) · chờ câu hỏi #1, #4

- `/admin/ban-nhanh`: quét IMEI (dùng lại `imei-scanner.tsx`) → hiện máy + giá → thêm phụ kiện → tên + SĐT khách → phương thức thanh toán → `counterSale` = tạo `Order(COUNTER, COMPLETED, PAID)` + `sellInTx` trong **một** giao dịch.
- Phiếu bảo hành in được / chia sẻ ảnh: `/admin/don-hang/[id]/phieu` (CSS in khổ A5/K80).
- `/admin/don-hang`: danh sách + chi tiết + nút trả máy.
- E2E: quét → bán → máy biến mất khỏi website (kiểm tra `updateTag("devices")`).

### P6 — Đặt hàng online & giữ máy (≈ 4 ngày) · chờ thông tin tài khoản ngân hàng

- `ShopSetting`: `reservation.holdMinutes` (mặc định 120), `payment.bank` (`bin`, `accountNo`, `accountName`). Thêm vào trang Cài đặt.
- Trang `/dat-hang/[deviceId]`: tên, SĐT, địa chỉ (COD), phương thức → `createOnlineOrder` = tạo `Order(ONLINE, PENDING)` + `reserveDevice` trong một giao dịch → chuyển tới `/don/[accessToken]`.
- `/don/[accessToken]`: trạng thái đơn, thời gian giữ còn lại, mã VietQR (số tiền + nội dung = mã đơn). **Xác minh định dạng URL ảnh VietQR khi làm** (spec đã ghi chú).
- Chống spam form công khai (không có tài khoản): honeypot + giới hạn theo IP và SĐT (bảng `RateLimitHit` dùng chung, kiểu `LoginAttempt`), tối đa 2 đơn `PENDING` mỗi SĐT.
- Admin: duyệt / hủy / đánh dấu đã nhận tiền; hủy → thả máy.
- **Cron** `/api/cron/cleanup` (bảo vệ bằng `CRON_SECRET`, so sánh `timingSafeEqual`): `releaseExpiredReservations`, hủy đơn `PENDING` quá `holdUntil`, xóa `Session` hết hạn, `LoginAttempt`/`RateLimitHit` > 30 ngày. Idempotent, chạy lại không sao.
- E2E: đặt máy → máy hiện "Đang có khách giữ" → hết hạn (giả thời gian) → mua được lại.

### P8 — Bảng điều khiển & sổ doanh thu (≈ 3,5 ngày) · chờ câu hỏi #6

- Nhập chi phí theo máy (`DeviceCost`) trong trang máy (chỉ Chủ).
- Trang `/admin` (Chủ): doanh thu + lãi gộp tháng (dùng `grossProfit` sẵn có), top máy lãi/lỗ, máy tồn quá N ngày (`inventoryAgeDays`, N trong `ShopSetting`), tiền đang nằm trong kho (tổng giá vốn máy chưa bán).
- Nhân viên: chỉ thấy số đơn/doanh số của mình, không thấy giá vốn/lãi — DTO tách theo quyền như `inventory/queries.ts`.
- Xuất CSV sổ doanh thu (UTF-8 có BOM để Excel đọc đúng tiếng Việt). Mẫu cột cần kế toán xác nhận — nếu là hộ kinh doanh, đối chiếu mẫu sổ doanh thu theo quy định hiện hành trước khi chốt.
- Truy vấn tổng hợp bằng SQL (`$queryRaw` + `GROUP BY date_trunc('month', ...)`), không cộng trong JS; thêm chỉ mục `Order(status, createdAt)`, `Device(soldAt)`.

### P9 — Chia sẻ mạng xã hội (≈ 1,5 ngày)

- Route `next/og` sinh ảnh ghép (ảnh máy + tên + giá + hạng + pin + logo) theo `deviceId` — sinh ở server cho đồng nhất, không phụ thuộc canvas trên điện thoại.
- Nút "Chia sẻ" trong admin: Web Share API (`navigator.share` với file ảnh + text + link); fallback: tải ảnh + copy nội dung.
- Thẻ Open Graph trang máy dùng chính ảnh này.

### P10b — Bàn giao vận hành (≈ 1,5 ngày)

- Production + tên miền + `SITE_URL`.
- Job lưu giữ dữ liệu: xóa ảnh giấy tờ người bán + ẩn SĐT người bán sau N tháng kể từ khi máy bán (N theo chính sách shop, ghi ở trang chính sách quyền riêng tư).
- R2 lifecycle: xóa object không được tham chiếu (đối chiếu key trong DB hằng tuần, hoặc tải lên prefix `tmp/` rồi chuyển khi lưu).
- Tài liệu vận hành 1–2 trang: đặt lại mật khẩu, khôi phục backup, xử lý "máy kẹt trạng thái", liên hệ hosting.
- Diễn tập khôi phục backup thật một lần.

## 5. Tổng thời gian

| Giai đoạn | Ước lượng (1 dev) |
| --- | --- |
| GĐ0 Gia cố | 1,5 ngày |
| P10a Deploy nháp | 1–2 ngày |
| Lõi đơn hàng | 2 ngày |
| P7 Quầy | 2,5 ngày |
| P6 Online | 4 ngày |
| P8 Báo cáo | 3,5 ngày |
| P9 Chia sẻ | 1,5 ngày |
| P10b Bàn giao | 1,5 ngày |
| **Tổng** | **≈ 18–19 ngày làm việc (~4 tuần)** |

Khớp ước lượng gốc của spec cho P6–P10 (~3,25 tuần) cộng phần GĐ0 mới.

## 6. Câu hỏi đang chặn

| Câu hỏi | Chặn | Nếu chưa có trả lời |
| --- | --- | --- |
| Có cửa hàng vật lý? | Thứ tự P7/P6 | Giả định có (như spec) |
| Ai giữ hosting/tên miền? | P10a | Làm theo phương án managed |
| Tài khoản ngân hàng nhận VietQR | P6 | Làm COD trước, VietQR bật khi có cấu hình |
| Chính sách bảo hành máy mới theo hãng | P7 | Mặc định 12 tháng, cấu hình được |
| Mẫu sổ doanh thu kế toán cần | P8 | CSV cột chung: ngày, mã đơn, hàng, SL, đơn giá, thành tiền, phương thức |

## 7. Quy tắc giữ nguyên trong mọi giai đoạn

- Đổi `Device.status` chỉ qua `transitionInTx` / `reserveDevice`; bán chỉ qua `sellInTx`.
- Mọi thao tác tiền / trạng thái có test DB, kể cả test đồng thời.
- DTO tách theo quyền ở server; trang công khai không bao giờ có giá vốn, người bán, IMEI.
- Mỗi giai đoạn một nhánh + PR riêng, commit theo task.
