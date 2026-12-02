# Kế hoạch cải tiến & hoàn thiện MuaDoCongNgheCu

> **Tiến độ đến 02/12/2026 — 97,5% MVP (43,4/44,5 ngày-công). Phần code đã xong.**
> Xong: GĐ1, GĐ2, GĐ3 (kể cả ảnh thu nhỏ + `srcset`), lõi đơn hàng, P7, P6, P8, P9 (ảnh ghép `next/og` + Web Share),
> P10b phần code (tự xóa dữ liệu người bán hết hạn lưu, dọn ảnh mồ côi). GĐ4 xong phần code (env, log,
> `/api/health`, CI, `vercel.json`, `docs/DEPLOY.md`).
> Còn lại (cần tài khoản của chủ dự án): deploy thật + tên miền, diễn tập khôi phục sao lưu.
> Test: 193 unit, 219 DB, 43 E2E; đã chạy thử toàn vòng đời trên bản build production.

## Context

Repo vẫn ở commit `68b055a`: P1–P5 xong (đăng nhập, catalog, nhập máy, kiểm định, website); P6–P10 chưa làm.
Lần này rà sâu 3 mảng: giao diện/UX, tầng nghiệp vụ + truy vấn, hạ tầng/cấu hình. Kết quả: **~30 điểm yếu
mới**, trong đó có lỗ hổng bảo mật, lỗi làm sai dữ liệu tiền và lỗi mất dữ liệu người dùng đang nhập — phải sửa
trước khi có tiền thật đi qua hệ thống. Bạn đã chọn: **cải tiến + hoàn thiện MVP**, **có quầy (P7 trước P6)**,
**thêm bảng vòng đời `DeviceCycle`** cho máy mua lại.

Đính chính lần trước: `next`, `react`, `prisma` **đã ghim phiên bản chính xác**, không cần sửa.

---

## Phần A — Phân tích hiện trạng

### Điểm mạnh (giữ nguyên)
- `src/server/**` là hàm thuần nhận `db`/`now` → test dễ, tách NestJS được.
- Máy trạng thái 1 chỗ (`server/devices/state-machine.ts`) + cổng kiểm định cứng; compare-and-set chống bán trùng; giữ máy hết hạn "lười".
- DTO tách theo quyền ở server: STAFF không bao giờ nhận `costPrice`/thông tin người bán (đã kiểm chứng lại).
- 140 unit test xanh; có test DB + E2E; mọi trang admin có `loading.tsx`; zxing lazy-load; a11y cơ bản tốt.

### Vấn đề — xếp theo mức

**Nghiêm trọng (bảo mật / sai tiền / mất dữ liệu)**
| # | Vấn đề | Vị trí |
|---|---|---|
| C1 | Seed mặc định tạo OWNER `0900000000`/`doimatkhau` — **trùng SĐT shop hiển thị công khai** (`DEFAULT_SHOP_INFO`) → ai cũng đăng nhập được nếu seed chạy trên prod không đặt env | `prisma/seed.ts:107`, `server/shop/settings.ts` |
| C2 | Mua lại máy ghi đè `acquisitionId`, `costPrice`; `DeviceCost` cũ vẫn tính vào lần bán sau → mất nguồn gốc người bán đầu, lãi sai | `server/inventory/intake.ts:172-185` |
| C3 | Form admin **xóa sạch dữ liệu đã nhập khi action trả lỗi** (React 19 reset input không kiểm soát): phiếu nhập (tên/SĐT người bán, cam kết), kiểm định (ghi chú 14 mục, pin, linh kiện) | `nhap-may/intake-form.tsx`, `kho/[deviceId]/kiem-dinh/inspection-form.tsx`, `cai-dat/settings-form.tsx`, `catalog/fields.tsx` |
| C4 | JSON-LD không escape `<` → tên model chứa `</script>` thoát khỏi thẻ script (XSS lưu trữ) | `app/(shop)/may/[slug]/page.tsx:94` |
| C5 | Không giới hạn BigInt: `/may?max=99999999999999999999` → 500 trên trang công khai; tương tự giá nhập, giá catalog | `lib/money.ts:30`, `may/page.tsx` |
| C6 | `page=1e400` → `skip: Infinity` → 500 (website + kho) | `may/page.tsx:38`, `kho/page.tsx:30` |
| C7 | Không có security headers (CSP, X-Frame-Options, HSTS…) → admin bị nhúng iframe được | `next.config.ts` |

**Cao (đúng đắn / ổn định)**
- H1 Lỗi Prisma lọt thành 500: `P2002` (nhập trùng IMEI, slug/SKU, SĐT nhân viên), `P2003` (xóa biến thể có máy), `P2025` (id sai), `DeviceConflictError` khi mua lại đồng thời (`nhap-may/actions.ts:82`), enum `grade` bị sửa tay (`kho/[deviceId]/actions.ts:95`), `stockQty` tràn Int.
- H2 Không có `error.tsx`/`global-error.tsx` → lỗi bất ngờ thay cả trang bằng màn hình mặc định.
- H3 Model/biến thể đã ẩn vẫn hiện máy trên website (`server/shop/queries.ts` `publicWhere`).
- H4 Nhập máy không gọi `updateTag("devices")` → máy mua lại vẫn hiện "đã bán" trên web (`nhap-may/actions.ts:79`).
- H5 Presigned PUT không ràng `ContentLength` → upload file bất kỳ kích thước (`server/storage/s3.ts:59`); ảnh của máy khác có thể gán vào báo cáo (`inspection/service.ts:105`).
- H6 Có thể gửi form khi ảnh còn đang tải (`photo-capture.tsx:246`); nút xóa biến thể không pending/không xác nhận (`variant-item.tsx`).
- H7 (đã biết) DB thiếu CHECK + trigger bất biến; `reserveDevice` sai `fromStatus`; login dò SĐT qua timing, khóa theo SĐT.
- H8 Users service: OWNER có thể khóa/đổi mật khẩu OWNER khác, tự khóa mình; service users/catalog/settings không `assertCan`.

**Trung bình (hiệu năng / vận hành)**
- M1 Thiếu index: `Device(status, createdAt)`, `Device(status, listedAt)`, `Device(variantId)`, `Device(acquisitionId)`; phân trang không có tiebreaker `id` (`inventory/queries.ts:144`, `shop/queries.ts:133`).
- M2 Tìm kiếm quét toàn bộ biến thể trong bộ nhớ + cache key `"use cache"` theo `q` không giới hạn (`lib/shop-data.ts:60`).
- M3 Check-then-act ngoài giao dịch trong catalog (`products.ts:53,82,93`), đổi giá đọc ngoài tx (`inspection/service.ts:211`), `saveShopInfo` read-modify-write.
- M4 Không kiểm tra env khi khởi động; `SITE_URL` âm thầm về localhost; thiếu `metadataBase` → canonical sai trên prod.
- M5 Không CI, không Dockerfile/hướng dẫn deploy, không logging/health check, không dọn `Session`/`LoginAttempt`/ảnh mồ côi, không thời hạn lưu dữ liệu người bán.
- M6 Độ dài text/mảng không giới hạn (ghi chú, linh kiện, mật khẩu login → scrypt chạy trên chuỗi bất kỳ).

**Thấp**: ngày bảo hành trống lưu 0; `"1.000k"` parse sai; SĐT bàn (02x) bị từ chối; `reset-password` nhận mật khẩu qua argv và không gỡ khóa đăng nhập; `browser-image-compression` import eager; không dùng `next/image`/`srcset` (ảnh 1600px tải cho lưới điện thoại); tap target nhỏ ở kho; `window.open` thiếu `noopener` (`id-doc-button.tsx:128`); 404 công khai dùng câu chữ admin; file SVG mẫu thừa trong `public/`; checklist trong docs P1–P5 chưa tick.

---

## Phần B — Kế hoạch

Thứ tự: **sửa nguy hiểm → toàn vẹn dữ liệu → UX → hạ tầng + deploy nháp → tính năng MVP**. Mỗi giai đoạn một
nhánh/PR, commit theo task, mọi thay đổi `src/server/**` có test (unit hoặc DB) viết trước.

### GĐ1 — Bảo mật & lỗi 500 (≈ 2 ngày)
1. **C1** `prisma/seed.ts`: bắt buộc `SEED_OWNER_PHONE`/`SEED_OWNER_PASSWORD` khi `NODE_ENV=production` (thiếu → thoát lỗi); chuẩn hóa SĐT bằng `normalizePhone` (`server/auth/phone.ts`); seed không ghi đè sản phẩm/giá đã sửa (`upsert` với `update: {}`).
2. **C4** helper `jsonLdScript(obj)` thay `<` → `<` trong `lib/` và dùng ở `may/[slug]/page.tsx`.
3. **C5** `lib/money.ts`: trần `MAX_VND = 10^12` (1.000 tỷ) trong `parseVndInput`; bộ lọc giá website bỏ qua giá trị vượt trần. Thêm test vào `lib/money.test.ts`.
4. **C6** helper `parsePage(raw)` (số nguyên 1..10_000, sai → 1) dùng cho `may/page.tsx`, `kho/page.tsx`; trang vượt số trang cuối → `notFound()` ở website.
5. **C7** `next.config.ts`: `headers()` với `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, HSTS (prod), CSP cơ bản (`img-src` gồm domain `S3_PUBLIC_BASE_URL`, `connect-src` gồm endpoint S3 cho PUT presigned); `poweredByHeader: false`.
6. **H1** module `server/db-errors.ts`: `isUniqueViolation(e, field?)`, `isFkViolation`, `isNotFound`; ánh xạ ở từng service thành lỗi nghiệp vụ sẵn có (`IntakeRuleError`, `CatalogRuleError`, lỗi users). Bắt `DeviceConflictError` trong `nhap-may/actions.ts`; validate enum `grade` bằng zod; chặn `stockQty` delta ngoài ±100.000.
7. **H5** `createUploadUrl`: ký kèm `ContentLength` = size đã khai (S3 từ chối nếu lệch); `submitInspection`: từ chối key ảnh đã xuất hiện trong báo cáo của máy khác.
8. **H8** `users/service.ts`: không tự khóa/hạ quyền chính mình, không khóa OWNER cuối cùng; thêm `assertCan` vào users/catalog/settings service.
9. **M6** giới hạn độ dài trong zod/validator (tên 100, ghi chú 1.000, linh kiện ≤ 20 mục, mật khẩu ≤ 128).
10. Login (H7): `verifyPassword` với hash giả khi không có user; `LoginAttempt` thêm cột `ip`, khóa theo (SĐT, IP) 5 lần + ngưỡng chung theo SĐT 30 lần/15 phút. `scripts/reset-password.ts`: đọc mật khẩu từ stdin, xóa `LoginAttempt` của SĐT đó.

### GĐ2 — Toàn vẹn dữ liệu (≈ 3 ngày)
1. **C2 — bảng `DeviceCycle`** (mỗi lần máy vào kho là một vòng):
   - `DeviceCycle { id, deviceId, seq, acquisitionId, costPrice, startedAt, endedAt? }`, unique `(deviceId, seq)`.
   - `Device.currentCycleId`; giữ `Device.costPrice`/`acquisitionId` như **bản sao của vòng hiện tại** để các truy vấn hiện có (`inventory/queries.ts`, trang kho) không phải đổi.
   - `DeviceCost.cycleId` (bắt buộc sau backfill); sau này `OrderItem.cycleId`.
   - Migration backfill: mỗi `Device` cũ → vòng `seq=1`, gán mọi `DeviceCost` hiện có.
   - `intakeDevices`: máy mới → tạo vòng 1; mua lại → đóng vòng cũ (`endedAt`), tạo vòng `seq+1`, cập nhật bản sao trên `Device`. Bỏ ghi đè `acquisitionId` của vòng cũ.
   - `finishRefurbish` ghi `DeviceCost` vào vòng hiện tại. `server/reports/profit.ts` giữ nguyên hàm `grossProfit`, chỉ đổi nguồn dữ liệu sang theo vòng.
   - Trang chi tiết máy (Chủ): liệt kê các vòng (ngày nhập, nguồn, giá vốn).
   - Test DB: mua lại không làm mất phiếu nhập cũ; chi phí vòng 1 không tính vào vòng 2.
2. **Migration `db_invariants`** (SQL viết tay, ghi chú ở đầu `schema.prisma`): CHECK có IMEI hoặc serial; tiền ≥ 0, `listPrice > 0`; `batteryPct` 0–100; `stockQty ≥ 0`; `OrderItem` máy XOR phụ kiện; trigger chặn UPDATE/DELETE trên `InspectionReport`, `DeviceEvent` (`TRUNCATE` trong `test/db.ts` không bị ảnh hưởng). Test DB cho từng ràng buộc.
3. **M1 index**: `Device(status, createdAt)`, `Device(status, listedAt)`, `Device(variantId)`, `Device(acquisitionId)`; thêm `id` làm tiebreaker ở mọi `orderBy` phân trang.
4. **H3** `publicWhere`/`listSimilarDevices`/`listSitemapDevices`: lọc `variant.archived=false` và `product.archived=false`.
5. **M3** đưa check-then-act của `catalog/products.ts` vào `$transaction` + dựa vào lỗi unique thay vì kiểm tra trước; `updateListPrice` đọc trong tx + so `version`; `reserveDevice` đọc trạng thái thật.
6. **M2 tìm kiếm**: chuẩn hóa `q` (bỏ dấu, cắt 50 ký tự) trước khi làm cache key; chuyển lọc biến thể sang SQL (`unaccent` + `ILIKE`, thêm `CREATE EXTENSION IF NOT EXISTS unaccent` vào migration vì hiện chỉ có trong script init Docker).

### GĐ3 — UX & độ bền giao diện (≈ 2 ngày)
1. **C3** pattern chung: action trả về `values` đã gửi trong state khi lỗi; form dùng `defaultValue={state.values?.x}` và `key` theo lần gửi. Áp cho intake, inspection, settings, catalog, device-actions. E2E: gửi phiếu nhập thiếu ảnh giấy tờ → dữ liệu còn nguyên.
2. **H2** `app/admin/(protected)/error.tsx`, `app/(shop)/error.tsx`, `app/global-error.tsx`; `not-found.tsx` riêng cho website (có header/footer, câu chữ cho khách).
3. **H4** `nhap-may/actions.ts` gọi `updateTag("devices")`.
4. **H6** khóa nút gửi khi `PhotoCapture` còn upload (expose trạng thái qua callback); xóa biến thể có `confirm` + pending.
5. Hiệu năng ảnh: dynamic import `browser-image-compression` trong `upload()`; sinh thêm bản thu nhỏ 480px khi upload (2 key) và dùng `srcset` ở lưới sản phẩm.
6. `metadataBase` từ `siteUrl()` ở `app/layout.tsx`; `/may` có filter → `robots: noindex`.
7. Nhỏ: tap target ≥ 44px ở `kho/page.tsx`; `noopener` ở `id-doc-button.tsx`; `role="alert"` ở `imei-scanner.tsx`; xử lý phản hồi cũ trong `device-row.tsx`; ngày bảo hành trống → lỗi; xóa SVG mẫu trong `public/`.

### GĐ4 — Hạ tầng & deploy nháp P10a (≈ 2,5 ngày)
1. `src/server/env.ts`: schema zod cho toàn bộ biến môi trường, gọi trong `instrumentation.ts` để fail-fast khi khởi động; production bắt buộc `SITE_URL`, `S3_*`, `CRON_SECRET`.
2. CI GitHub Actions: job 1 `lint` + `typecheck` + `test`; job 2 service `postgres:17` + `unaccent` chạy `test:db`.
3. Logging tối thiểu: `instrumentation.ts` `onRequestError` ghi log có cấu trúc; route `/api/health` (ping DB).
4. Deploy nháp: Vercel + Postgres managed có PITR + Cloudflare R2; `prisma migrate deploy` trong bước build; `storage:init` với CORS domain thật; thử khôi phục backup một lần. README: sửa thứ tự `cp .env.example .env` trước `pnpm install`, thêm mục deploy.
5. **Cổng 1:** chủ shop dùng thật nhập máy + kiểm định hằng ngày; ghi lại góp ý trước khi làm GĐ5.

### GĐ5 — Bán hàng: lõi đơn + P7 + P6 (≈ 8,5 ngày)
Như kế hoạch 25/11, bổ sung theo `DeviceCycle`:
- **Lõi đơn (2 ngày):** mã đơn bằng `SEQUENCE`; `Order.accessToken`, `paymentStatus`, `holdUntil`; `OrderEvent` (cùng trigger bất biến); `OrderItem.cycleId` + `releasedAt` + partial unique index `UNIQUE(deviceId) WHERE releasedAt IS NULL`; `Device.reservedOrderId`; **một hàm `sellInTx`** cho mọi kênh: `transitionInTx` → SOLD, chụp `unitPrice` + `inspectionReportId`, trừ tồn phụ kiện (bản `adjustAccessoryStock` nhận `tx`), tạo `Warranty`, đóng vòng.
- **P7 quầy (2,5 ngày):** `/admin/ban-nhanh` (dùng lại `components/imei-scanner.tsx`), phiếu bảo hành in A5/K80, `/admin/don-hang`, trả máy (SOLD → RETURNED).
- **P6 online (4 ngày):** `/dat-hang/[deviceId]`, `/don/[accessToken]` + VietQR (xác minh định dạng URL khi làm), chống spam (honeypot + giới hạn IP/SĐT, ≤ 2 đơn PENDING/SĐT), duyệt/hủy/đã nhận tiền, cron `/api/cron/cleanup` (`CRON_SECRET`): thả máy hết hạn giữ, hủy đơn quá hạn, dọn Session/LoginAttempt cũ.
- Test DB bắt buộc: bán đồng thời web + quầy cùng máy → đúng 1 thành công; hủy đơn thả đúng máy; trừ tồn đồng thời không âm.
- **Cổng 2 (MVP đạt):** có đơn thật, kho web khớp kho thật.

### GĐ6 — Báo cáo, chia sẻ, bàn giao (≈ 6,5 ngày)
- **P8 (3,5 ngày):** nhập chi phí theo vòng; lãi theo máy/tháng bằng SQL `GROUP BY date_trunc`; máy tồn quá N ngày; xuất CSV (UTF-8 BOM), mẫu cột chờ kế toán xác nhận.
- **P9 (1,5 ngày):** ảnh ghép `next/og` + Web Share API.
- **P10b (1,5 ngày):** production + tên miền; job lưu giữ dữ liệu (xóa ảnh giấy tờ + ẩn SĐT người bán sau N tháng); dọn ảnh mồ côi; tài liệu vận hành 1–2 trang; diễn tập khôi phục.

### Tổng thời gian
| GĐ | Ngày |
|---|---|
| 1 Bảo mật & lỗi 500 | 2 |
| 2 Toàn vẹn dữ liệu | 3 |
| 3 UX | 2 |
| 4 Hạ tầng + deploy nháp | 2,5 |
| 5 Bán hàng | 8,5 |
| 6 Báo cáo, chia sẻ, bàn giao | 6,5 |
| **Tổng** | **≈ 24–25 ngày (~5 tuần)** |

### Tái sử dụng (không viết lại)
`transitionInTx`/`availableForSaleWhere` (`server/devices/service.ts`), `normalizePhone` (`server/auth/phone.ts`), `parseVndInput`/`formatVnd` (`lib/money.ts`), `isKeyOfKind` (`server/storage/keys.ts`), `grossProfit`/`inventoryAgeDays` (`server/reports/profit.ts`), `adjustAccessoryStock` (`server/catalog/stock.ts`), `ImeiScanner`, `PhotoCapture`, `MoneyInput`, `Choice` (`src/components/`), `resetDb`/`createUser` (`test/db.ts`).

---

## Việc làm ngay khi duyệt
1. Commit + push file đang untracked `docs/superpowers/plans/2026-11-25-ke-hoach-phat-trien-tong-the.md`, kèm bản kế hoạch này lưu thành `docs/superpowers/plans/2026-11-27-ke-hoach-cai-tien-va-hoan-thien.md`, lên `claude/trusting-heisenberg-qdo4rg`.
2. Bắt đầu GĐ1 trên cùng nhánh (hoặc nhánh con nếu bạn muốn PR riêng từng GĐ).

## Kiểm chứng
- Mỗi task: `pnpm test`, `pnpm typecheck`, `pnpm lint` xanh trong container.
- Thay đổi DB/nghiệp vụ: `pnpm test:db` — cần Postgres; container cloud không có Docker → chạy qua CI (GĐ4) hoặc trên máy bạn; trước khi có CI, mình báo rõ test DB chưa được chạy.
- Kiểm tra thủ công bằng Playwright sau `pnpm build && pnpm start` (khi có DB): `/may?max=99999999999999999999` và `?page=1e400` không còn 500; header bảo mật có trong response (`curl -I`); form nhập máy giữ dữ liệu khi lỗi; JSON-LD với tên chứa `</script>` vẫn nằm trong thẻ.
- Migration `DeviceCycle`: chạy trên bản sao DB seed, kiểm tra mỗi máy có đúng 1 vòng và tổng `DeviceCost` không đổi.
