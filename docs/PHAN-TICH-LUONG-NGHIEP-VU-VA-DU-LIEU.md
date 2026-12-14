# Phân tích Chi tiết Luồng Nghiệp vụ, Luồng Dữ liệu & Bản đồ Mã nguồn — MuabanDoCongNghe

> Tài liệu kỹ thuật đầy đủ mô tả kiến trúc phân tầng, mô hình cơ sở dữ liệu (17 bảng + 6 SQL custom migrations), toàn bộ 10 luồng nghiệp vụ & luồng dữ liệu đầu–cuối kèm **11 sơ đồ Mermaid**, ma trận phân quyền/ẩn dữ liệu, bảng cấu hình/hằng số hệ thống, cơ chế chống đồng thời (Concurrency), bảo mật và bản đồ chi tiết từng file xử lý trong `client/`.

---

## Mục lục

1. [Tổng quan kiến trúc & Ranh giới 4 tầng](#1-tổng-quan-kiến-trúc--ranh-giới-4-tầng)
2. [Mô hình dữ liệu (17 bảng) & Ràng buộc bất biến tầng Database](#2-mô-hình-dữ-liệu-17-bảng--ràng-buộc-bất-biến-tầng-database)
3. [Ma trận Phân quyền (RBAC) & Tầm nhìn dữ liệu (Data Visibility)](#3-ma-trận-phân-quyền-rbac--tầm-nhìn-dữ-liệu-data-visibility)
4. [Phân tích chi tiết 10 Luồng nghiệp vụ & Luồng dữ liệu](#4-phân-tích-chi-tiết-10-luồng-nghiệp-vụ--luồng-dữ-liệu)
   - [4.1. Xác thực, Phiên đăng nhập & Quản lý nhân sự](#41-xác-thực-phiên-đăng-nhập--quản-lý-nhân-sự)
   - [4.2. Quản lý Catalog & Tồn kho phụ kiện](#42-quản-lý-catalog--tồn-kho-phụ-kiện)
   - [4.3. Nhập máy (Thu khách / Buôn / Máy mới) & Vòng đời DeviceCycle](#43-nhập-máy-thu-khách--buôn--máy-mới--vòng-đời-devicecycle)
   - [4.4. Máy trạng thái thiết bị (Device State Machine — Lõi hệ thống)](#44-máy-trạng-thái-thiết-bị-device-state-machine--lõi-hệ-thống)
   - [4.5. Kiểm định ("Hộ chiếu thiết bị"), Tân trang & Đổi giá](#45-kiểm-định-hộ-chiếu-thiết-bị-tân-trang--đổi-giá)
   - [4.6. Website công khai, Tìm kiếm không dấu, SEO/OG & Cache Components](#46-website-công-khai-tìm-kiếm-không-dấu-seoog--cache-components)
   - [4.7. Bán hàng tại quầy (COUNTER) & Bảo hành](#47-bán-hàng-tại-quầy-counter--bảo-hành)
   - [4.8. Đặt giữ máy Online (ONLINE), VietQR, Xử lý đơn & Trả máy](#48-đặt-giữ-máy-online-online-vietqr-xử-lý-đơn--trả-máy)
   - [4.9. Báo cáo tài chính, Tồn kho & Xuất sổ doanh thu CSV](#49-báo-cáo-tài-chính-tồn-kho--xuất-sổ-doanh-thu-csv)
   - [4.10. Luồng Upload ảnh S3/R2 & Cron bảo trì định kỳ](#410-luồng-upload-ảnh-s3r2--cron-bảo-trì-định-kỳ)
5. [Cấu hình cửa hàng, Biến môi trường & Khởi động Fail-Fast](#5-cấu-hình-cửa-hàng-biến-môi-trường--khởi-động-fail-fast)
6. [Bảng tra cứu chi tiết toàn bộ File xử lý dữ liệu](#6-bảng-tra-cứu-chi-tiết-toàn-bộ-file-xử-lý-dữ-liệu)
7. [Tổng hợp cơ chế Chống đồng thời (Concurrency), Lỗi nghiệp vụ & Bảo mật](#7-tổng-hợp-cơ-chế-chống-đồng-thời-concurrency-lỗi-nghiệp-vụ--bảo-mật)

---

## 1. Tổng quan kiến trúc & Ranh giới 4 tầng

**MuabanDoCongNghe** là ứng dụng monolithic full-stack thiết kế tối ưu cho cửa hàng 1–2 người bán đồ công nghệ mới & cũ (thao tác nhanh trên điện thoại, hỗ trợ progressive enhancement khi tắt JS ở nhiều màn hình).

- **Framework & UI:** Next.js `16.4.6` (`cacheComponents: true`, `partialPrefetching: true`, `poweredByHeader: false`), React `19.3.0`, TypeScript 5, Tailwind CSS 4 (`@tailwindcss/turbopack`), shadcn/ui (`@base-ui/react`).
- **Database:** PostgreSQL 17 (extension `unaccent`), Prisma `7.10.1` (`prisma-client` generator + adapter `@prisma/adapter-pg`), kết nối singleton tại `client/src/server/db.ts`.
- **Object Storage:** S3-compatible — SeaweedFS (`3.97`) ở môi trường dev, Cloudflare R2 ở production; chia cứng 2 bucket `publicBucket` (ảnh máy) và `privateBucket` (ảnh giấy tờ người bán).
- **Observability & Boot Guard:** `client/src/instrumentation.ts` + `client/src/instrumentation-node.ts` chạy `checkEnv()` (`src/server/env.ts`) khi boot (thoát tiến trình `process.exit(1)` trên production nếu sai biến môi trường) và ghi log lỗi dạng JSON 1 dòng chứa `digest` (không ghi body/cookie/header để tránh lộ PII hoặc phiên đăng nhập).

### Sơ đồ 1 — Kiến trúc 4 tầng & Luồng dữ liệu tổng quan

```mermaid
flowchart TD
    Browser["Trình duyệt (Khách hàng / Chủ shop / Nhân viên)"]
    S3["Kho ảnh S3 / R2 (Public Bucket & Private Bucket)"]
    Proxy["Tầng 1: src/proxy.ts (Chặn lạc quan /admin/* theo cookie)"]
    App["Tầng 2: src/app/ (Server Components, Client Forms, Server Actions, Route Handlers)"]
    Lib["Tầng 3: src/lib/ (DAL auth, 'use cache', Parse tiền/IMEI, CSV, Security Headers)"]
    Server["Tầng 4: src/server/ (Nghiệp vụ thuần TypeScript — KHÔNG import next/*)"]
    DB["PostgreSQL 17 (17 bảng + Triggers + CHECK + Partial Unique Indexes + unaccent)"]

    Browser -->|"HTTP / Form POST / RSC"| Proxy
    Browser -->|"PUT ảnh nén WebP trực tiếp (Presigned URL)"| S3
    Proxy -->|"Cho qua / Redirect login"| App
    App -->|"requireUser / requirePermission / shop-data cache"| Lib
    Lib -->|"Truyền db, viewer, now"| Server
    App -->|"Server Actions & Route Handlers gọi trực tiếp"| Server
    Server -->|"Prisma $transaction / CAS updateMany / Raw SQL"| DB
    Server -->|"Presigned PUT/GET, HeadObject, List/DeleteObjects"| S3
```

### 5 Nguyên tắc kiến trúc bất di bất dịch

1. **Ranh giới sạch `src/server/**`:** Không import bất kỳ module nào của `next/*`. Mọi phụ thuộc ngoài (`db`, `now`, `objectExists`, `store`) đều truyền qua tham số. Nhờ vậy toàn bộ test nghiệp vụ & test race condition chạy trực tiếp bằng Vitest trên DB thật `muaban_test` mà không cần mock framework, đồng thời có thể tách sang backend riêng sau này.
2. **Tiền tệ là số nguyên `BigInt` VND:** Cả PostgreSQL (`BIGINT`), TypeScript (`bigint`) và đầu vào người dùng (`parseVndInput` hỗ trợ `7tr`, `7,5tr`, `500k`, `7.500.000`, trần `1.000 tỷ VND`) tuyệt đối không dùng số thực.
3. **Quản lý định danh theo vật lý:** Mọi máy có IMEI hoặc serial (kể cả máy mới 100%) là một bản ghi `Device` độc lập. Chỉ phụ kiện (`isSerialized = false`) quản lý theo số lượng `ProductVariant.stockQty`.
4. **Một đường duy nhất cho trạng thái và bán hàng:**
   - Đổi `Device.status` **chỉ** qua `src/server/devices/service.ts` (`transitionInTx`, `transition`, `reserveDeviceInTx`, `reserveDevice`, `releaseExpiredReservations`).
   - Bán máy (dù tại quầy hay hoàn tất đơn online) **chỉ** qua `sellDeviceInTx()` trong `src/server/orders/service.ts`.
5. **Dữ liệu kiểm toán chỉ ghi thêm (Append-Only):** `InspectionReport`, `DeviceEvent`, `OrderEvent` bị khóa `UPDATE`/`DELETE` ngay ở tầng PostgreSQL bằng trigger `forbid_mutation()`.

---

## 2. Mô hình dữ liệu (17 bảng) & Ràng buộc bất biến tầng Database

### Sơ đồ 2 — Quan hệ thực thể (ER Diagram — 17 bảng)

```mermaid
erDiagram
    User ||--o{ Session : "sở hữu phiên"
    User ||--o{ Acquisition : "tạo phiếu nhập"
    User ||--o{ InspectionReport : "thực hiện kiểm định"
    User ||--o{ DeviceEvent : "ghi nhận sự kiện"
    User ||--o{ Order : "tạo đơn quầy"
    User ||--o{ OrderEvent : "thao tác đơn"

    Product ||--o{ ProductVariant : "có các biến thể"
    ProductVariant ||--o{ Device : "máy có IMEI/serial"
    ProductVariant ||--o{ OrderItem : "dòng phụ kiện"

    Acquisition ||--o{ Device : "phiếu nhập hiện tại"
    Acquisition ||--o{ DeviceCycle : "vòng đời nhập kho"

    Device ||--o{ DeviceCycle : "1..N vòng đời"
    Device ||--o{ InspectionReport : "append-only"
    Device ||--o{ DeviceEvent : "append-only"
    Device ||--o{ DeviceCost : "chi phí phát sinh"
    Device ||--o{ OrderItem : "tối đa 1 dòng chưa nhả"
    Device ||--o{ Warranty : "phiếu bảo hành"

    DeviceCycle ||--o{ DeviceCost : "chi phí thuộc vòng"
    DeviceCycle ||--o{ OrderItem : "giá vốn lúc bán"

    Order ||--o{ OrderItem : "các dòng hàng"
    Order ||--o{ OrderEvent : "append-only"
    Order ||--o{ Warranty : "bảo hành theo đơn"
    Order ||--o{ Device : "đang giữ (reservedOrderId)"
    InspectionReport ||--o{ OrderItem : "hồ sơ lúc bán"

    LoginAttempt {
        string id PK
        string phone
        string ip
        boolean success
        datetime createdAt
    }

    RateLimitHit {
        string id PK
        string key
        datetime createdAt
    }

    ShopSetting {
        string key PK
        json value
        datetime updatedAt
    }
```

### 2.1. Chi tiết 17 bảng trong `client/prisma/schema.prisma`

| Nhóm | Bảng | Khóa chính & Unique / Index chính | Ghi chú thiết kế dữ liệu |
| :--- | :--- | :--- | :--- |
| **Xác thực & Rate Limit** | `User` | `id` (cuid), `phone` (unique) | `role` (`OWNER` / `STAFF`), `passwordHash` (`scrypt$salt$hash`), `active` |
| | `Session` | `id` = `SHA-256(token)` hex, index `(userId)` | Không bao giờ lưu token gốc trong DB; `onDelete: Cascade` theo `User` |
| | `LoginAttempt` | index `(phone, createdAt)`, `(phone, ip, createdAt)` | Khóa tạm 15 phút theo cặp `(phone, ip)` hoặc toàn cục `phone`; cron dọn sau 30 ngày |
| | `RateLimitHit` | index `(key, createdAt)` | Giới hạn tần suất chung (vd. `"order:ip:<ip>"`); cron dọn sau 30 ngày |
| **Catalog** | `Product` | `id`, `slug` (unique) | `category` (`PHONE`, `LAPTOP`, `TABLET`, `WATCH`, `ACCESSORY`, `OTHER`), `archived` |
| | `ProductVariant` | `id`, `sku` (unique), index `(productId)` | `isSerialized`, `referencePrice` (giá tham chiếu thu), `newPrice`, `stockQty`, `archived` |
| **Thiết bị & Kho** | `Acquisition` | `id`, partial index `Acquisition_retention_idx` | `type` (`TRADE_IN`, `WHOLESALE`, `NEW_STOCK`), PII người bán (`sellerName`, `sellerPhone`, `sellerIdDocKey`), `originPledged`, `sellerConsent`, `sellerDataPurgedAt`, `totalPrice` |
| | `Device` | `id`, `imei` (unique), `serial` (unique), index `(status, variantId)`, `(status, createdAt)`, `(status, listedAt)`, `(variantId)`, `(acquisitionId)` | `status` (8 trạng thái), `costPrice`, `listPrice`, `version` (CAS), `reservedUntil`, `reservedOrderId`, `listedAt`, `soldAt`, `isRefurbished`, `grade` (`A`/`B`/`C`), `batteryPct`, `regionCode` |
| | `DeviceCycle` | `id`, unique `(deviceId, seq)`, partial unique `DeviceCycle_one_open_per_device` | Lưu `acquisitionId`, `costPrice`, `startedAt`, `endedAt` của từng vòng nhập kho để mua lại máy đã bán không làm sai lệch báo cáo vòng trước |
| | `InspectionReport` | `id`, index `(deviceId, createdAt)`, GIN index `(photoKeys)` | Bất biến; lưu `templateVersion`, `checklist` (JSON), `photoKeys[]`, `hasThumbs`, `replacedParts[]`, `accountLocked`, `dataWiped`, `passed`, `grade`, `batteryPct` |
| | `DeviceEvent` | `id`, index `(deviceId, createdAt)` | Bất biến; nhật ký mọi lần chuyển trạng thái, giữ máy và đổi giá |
| | `DeviceCost` | `id`, index `(deviceId)`, `(cycleId)` | Chi phí theo vòng đời (`REFURBISH`, `WARRANTY_RESERVE`, `PAYMENT_FEE`, `SHIPPING`, `OTHER`) |
| **Đơn hàng & Bảo hành** | `Order` | `id`, `code` (unique), `accessToken` (unique), index `(customerPhone)`, `(status, createdAt)`, `(completedAt)` | Dùng chung `ONLINE` & `COUNTER`; `status` (`PENDING`, `CONFIRMED`, `COMPLETED`, `CANCELLED`), `paymentStatus` (`UNPAID`, `PAID`, `REFUNDED`), `paymentMethod` (`CASH`, `COD`, `BANK_TRANSFER`), `holdUntil`, `totalAmount` |
| | `OrderItem` | `id`, index `(orderId)`, `(deviceId)`, partial unique `OrderItem_device_active` | Chụp lại `unitPrice`, `inspectionReportId`, `cycleId` lúc bán; cờ `releasedAt` (nhả máy) & `returnedAt` (khách trả) |
| | `OrderEvent` | `id`, index `(orderId, createdAt)` | Bất biến; nhật ký trạng thái & thanh toán đơn |
| | `Warranty` | `id`, index `(customerPhone)`, `(deviceId)` | `startsAt`, `endsAt` (cắt ngắn về `now` nếu khách trả máy) |
| **Cấu hình** | `ShopSetting` | `key` (PK) | `shop.info` (thông tin shop, bảo hành, VietQR, giữ máy, lưu trữ PII), `reservation.holdMinutes`, `demo.seededAt` |

### 2.2. Toàn bộ 6 file SQL Custom Migration ngoài Prisma chuẩn

| Migration (`client/prisma/migrations/...`) | Đối tượng SQL cài đặt | Bất biến nghiệp vụ được bảo vệ tuyệt đối ở DB |
| :--- | :--- | :--- |
| `20261201231233_device_cycle/migration.sql` | `CREATE UNIQUE INDEX "DeviceCycle_one_open_per_device" ON "DeviceCycle"("deviceId") WHERE "endedAt" IS NULL`<br>CHECK `"DeviceCycle_seq_positive"` (`seq >= 1`), `"DeviceCycle_cost_nonnegative"` (`costPrice >= 0`)<br>Trigger `"Device_open_first_cycle"` (`AFTER INSERT ON "Device"`) | Mọi `Device` tạo mới tự động có `DeviceCycle` vòng 1; mỗi máy luôn có **tối đa 1 vòng đang mở**. Không thể tạo 2 vòng mở song song khi mua lại máy. |
| `20261201231550_db_invariants/migration.sql` | **14 CHECK constraints:** `Device_has_identifier`, `Device_cost_nonnegative`, `Device_list_price_positive`, `Device_battery_range`, `ProductVariant_stock_nonnegative`, `ProductVariant_serialized_no_stock`, `ProductVariant_prices_nonnegative`, `InspectionReport_battery_range`, `DeviceCost_amount_nonnegative`, `Acquisition_total_nonnegative`, `Order_total_nonnegative`, `OrderItem_quantity_positive`, `OrderItem_price_nonnegative`, `OrderItem_device_xor_variant`<br>**Function `forbid_mutation()`** (ném `P0001`) + Trigger `"InspectionReport_append_only"`, `"DeviceEvent_append_only"` | Chặn mọi sai lệch giá/pin/tồn âm/định danh ngay tầng lưu trữ; khóa cứng tính bất biến của hồ sơ kiểm định và lịch sử trạng thái (vẫn cho `TRUNCATE` khi dọn DB test vì row-level trigger không chạy với `TRUNCATE`). |
| `20261202090000_variant_serialized_guard/migration.sql` | Trigger `"Device_requires_serialized_variant"` (`SELECT "isSerialized" ... FOR SHARE` trên `ProductVariant`, ném `VARIANT_NOT_SERIALIZED:`)<br>Trigger `"ProductVariant_accessory_has_no_devices"` (ném `VARIANT_HAS_DEVICES:`) | Giải quyết race condition dưới mức cô lập `READ COMMITTED` khi 1 luồng đang nhập máy vào biến thể còn luồng khác đổi biến thể đó sang phụ kiện. |
| `20261202100000_unaccent/migration.sql` | `CREATE EXTENSION IF NOT EXISTS unaccent;` | Đảm bảo tìm kiếm tiếng Việt không dấu hoạt động đồng nhất trên cả Docker dev lẫn managed PostgreSQL production. |
| `20261203090000_orders_core/migration.sql` | `CREATE UNIQUE INDEX "OrderItem_device_active" ON "OrderItem"("deviceId") WHERE "deviceId" IS NOT NULL AND "releasedAt" IS NULL`<br>CHECK `"OrderItem_returned_is_released"` (`returnedAt IS NULL OR releasedAt IS NOT NULL`)<br>`CREATE SEQUENCE "order_code_seq"`<br>Trigger `"OrderEvent_append_only"` | **Chốt cuối chống bán trùng:** 1 máy tại 1 thời điểm chỉ nằm trong đúng 1 dòng đơn chưa nhả; trả máy bắt buộc đã nhả; mã đơn tăng liên tục không trùng; lịch sử đơn bất biến. |
| `20261205090000_seller_data_retention/migration.sql` | `CREATE INDEX "Acquisition_retention_idx" ON "Acquisition"("createdAt") WHERE "sellerDataPurgedAt" IS NULL` | Index gọn cho cron xóa thông tin người bán quá hạn lưu trữ mà không quét lại bản ghi đã xóa. |

---

## 3. Ma trận Phân quyền (RBAC) & Tầm nhìn dữ liệu (Data Visibility)

### 3.1. Bảng 9 quyền hệ thống (`src/server/auth/permissions.ts`)

| Mã quyền (`Permission`) | `OWNER` | `STAFF` | Chức năng & Route được kiểm soát |
| :--- | :---: | :---: | :--- |
| `device.intake` | Có | Có | Nhập máy (`/admin/nhap-may`), upload ảnh giấy tờ `id-doc` |
| `device.inspect` | Có | Có | Bắt đầu kiểm định, nộp biên bản kiểm định, hoàn tất tân trang, upload ảnh máy `device` |
| `order.sell` | Có | Có | Bán tại quầy (`/admin/ban-hang`), xem/xác nhận/đánh dấu đã thanh toán/hoàn tất/hủy/trả máy (`/admin/don-hang`) |
| `device.viewCost` | Có | Không | Xem giá vốn (`costPrice`), chi phí tân trang và lãi trên từng máy/đơn hàng |
| `device.editPrice` | Có | Không | Đổi giá bán của máy đang `LISTED`/`RESERVED` |
| `acquisition.viewSeller` | Có | Không | Xem phiếu nhập, thông tin người bán, lịch sử vòng đời (`cycles`) và mở ảnh giấy tờ CCCD |
| `report.viewProfit` | Có | Không | Trang Báo cáo (`/admin/bao-cao`) & tải sổ doanh thu CSV (`/admin/bao-cao/so-doanh-thu`) |
| `catalog.manage` | Có | Không | Quản lý Model, Biến thể, Ẩn/Xóa và Nhập/Xuất tồn phụ kiện (`/admin/catalog`) |
| `user.manage` | Có | Không | Quản lý tài khoản nhân viên (`/admin/nhan-vien`) & Cài đặt cửa hàng (`/admin/cai-dat`) |

### 3.2. Ma trận ẩn dữ liệu ngay tại tầng truy vấn SQL

Hệ thống **không trả rồi ẩn trên UI** mà loại bỏ trực tiếp ở mệnh đề `select` / `include` của Prisma hoặc dựng DTO thủ công:

| Trường dữ liệu | `OWNER` | `STAFF` | Website công khai / Khách (`/`, `/may/[slug]`, `/don/[token]`) |
| :--- | :---: | :---: | :---: |
| Tên máy, cấu hình, giá bán (`listPrice`), hạng, % pin, mã vùng | Có | Có | Có |
| Checklist kiểm định, linh kiện đã thay, ảnh máy (`photos`, `photoThumbs`) | Có | Có | Có (chỉ máy đang bán/giữ/đã bán) |
| IMEI / Serial đầy đủ | Có | Có | **Không bao giờ trả** |
| Ghi chú nội bộ (`notes`), `inspectorId`, `accountLocked`, `dataWiped` | Có | Có | **Không bao giờ trả** |
| Giá vốn (`costPrice`), chi phí (`DeviceCost`), lãi gộp (`profit`) | Có | **Không `select`** | **Không bao giờ trả** |
| Thông tin người bán (`Acquisition`: tên, SĐT, link CCCD 5 phút) | Có | **Không `select`** | **Không bao giờ trả** |
| Lịch sử các vòng đời nhập (`DeviceCycle[]` đầy đủ) | Có | **Không trả** (chỉ tính `ageDays`) | **Không bao giờ trả** |
| SĐT & địa chỉ khách hàng trên trang `/don/[token]` | Có (trong admin) | Có (trong admin) | **Không trả** (chỉ suy ra `PICKUP` / `DELIVERY`) |

---

## 4. Phân tích chi tiết 10 Luồng nghiệp vụ & Luồng dữ liệu

### 4.1. Xác thực, Phiên đăng nhập & Quản lý nhân sự

#### Sơ đồ 3 — Luồng Đăng nhập, Sliding Session & Bảo vệ Admin

```mermaid
sequenceDiagram
    actor User as Chủ shop / Nhân viên
    participant Proxy as src/proxy.ts
    participant Action as admin/login/actions.ts
    participant Login as server/auth/login.ts
    participant DAL as lib/auth/dal.ts
    participant DB as PostgreSQL (User, Session, LoginAttempt)

    User->>Proxy: GET /admin/kho (không có cookie session)
    Proxy-->>User: 307 Redirect /admin/login?next=/admin/kho

    User->>Action: POST /admin/login (phone, password, next)
    Action->>Login: authenticate(db, phone, password, now, clientIp)
    Login->>DB: Đếm sai 15p theo (phone, ip) >= 5 HOẶC theo phone >= 30
    alt Đang bị khóa
        Login-->>Action: { ok: false, reason: "locked" } (KHÔNG ghi thêm LoginAttempt)
    else Không khóa
        Login->>DB: Tìm User theo phone chuẩn hóa
        Login->>Login: verifyPassword bằng scrypt + timingSafeEqual (dùng dummyHash nếu không có user)
        Login->>DB: Ghi LoginAttempt(phone, ip, success)
        alt Thành công và user.active = true
            Action->>DB: createSession -> lưu id = SHA-256(token), TTL 30 ngày
            Action-->>User: Set-Cookie session (HttpOnly, SameSite=Lax, Secure) + Redirect safeNextPath(next)
        end
    end

    User->>DAL: Truy cập trang / Action trong /admin/(protected)/*
    DAL->>DB: validateSession(SHA-256(token)) + check user.active
    opt Còn hạn < 15 ngày
        DAL->>DB: Tự động gia hạn expiresAt = now + 30 ngày
    end
    DAL->>DAL: requirePermission(permission) -> notFound() nếu thiếu quyền
```

**Chi tiết kỹ thuật quan trọng:**
- **Chuẩn hóa SĐT (`src/server/auth/phone.ts`):** Loại mọi ký tự không phải số, đổi đầu `84` (11 số) thành `0` (10 số), khớp `/^0\d{9}$/`.
- **Chống DoS & Brute-force (`src/server/auth/login.ts`):** Giới hạn `MAX_PASSWORD_INPUT = 256` chống quá tải CPU `scrypt`; ngưỡng khóa `LOGIN_MAX_FAILURES = 5` (cùng IP), `LOGIN_MAX_FAILURES_ANY_IP = 30` (mọi IP) trong `LOGIN_WINDOW_MINUTES = 15`. Request bị khóa không ghi thêm dòng vào `LoginAttempt` để kẻ tấn công không kéo dài vô hạn thời gian khóa chủ shop.
- **Quản lý nhân sự (`src/server/users/service.ts`):**
  - `createStaff`: tên `1..100` ký tự, mật khẩu `8..128` ký tự, bắt `P2002` trùng SĐT.
  - `setUserActive`: cấm tự khóa mình và cấm khóa bất kỳ `OWNER` nào; khi khóa, xóa toàn bộ `Session` trong cùng `$transaction`.
  - `changePassword`: cấm đổi mật khẩu của `OWNER` khác; xóa toàn bộ `Session` trong cùng `$transaction`.
  - `resetPasswordByPhone` (dùng qua `pnpm user:reset-password <sđt>` ở `scripts/reset-password.ts`): đọc mật khẩu ẩn từ stdin, cập nhật mật khẩu, xóa hết `Session` và xóa `LoginAttempt` của SĐT đó để gỡ khóa tức thì.

---

### 4.2. Quản lý Catalog & Tồn kho phụ kiện

- **Quyền:** Chỉ `OWNER` (`catalog.manage`) qua `src/app/admin/(protected)/catalog/actions.ts` → `src/server/catalog/products.ts` & `src/server/catalog/stock.ts`.
- **Tạo Model + Biến thể đầu tiên (`createProduct`):**
  - Validate bằng `productInputSchema` (`name` 1–120, `brand` 1–60, `category`) và `variantInputSchema` (`storage`/`ram`/`color` tối đa 60, `isSerialized`, `referencePrice`/`newPrice >= 0n`).
  - Tự sinh `slug` và `sku` duy nhất (thêm hậu tố `-2`, `-3`... nếu trùng), bọc `retryOnUniqueViolation` (3 lần) xử lý 2 request tạo cùng tên song song.
- **Sửa & Xóa an toàn:**
  - `updateProduct` giữ nguyên `slug` (tránh gãy URL SEO); `updateVariant` giữ nguyên `sku`.
  - Chuyển đổi `isSerialized` dùng 1 câu `updateMany` điều kiện (`stockQty: 0` và `devices: { none: {} }`), kết hợp trigger DB `VARIANT_HAS_DEVICES:` để bảo vệ dưới đồng thời.
  - `deleteVariant` chỉ xóa khi `stockQty === 0`, không có `Device` và không có `OrderItem` (chốt cuối bắt `P2003` → gợi ý dùng `setArchived`).
- **Nhập/Xuất phụ kiện (`adjustAccessoryStock`):**
  - Giới hạn `delta !== 0` và `|delta| <= 100_000`.
  - 1 câu cập nhật nguyên tử `productVariant.updateMany({ where: { id, isSerialized: false, ...(delta < 0 && { stockQty: { gte: -delta } }) }, data: { stockQty: { increment: delta } } })`.
- **Cache:** Toàn bộ 8 action catalog gọi `updateTag("devices")` + `revalidatePath("/admin/catalog...")`.

---

### 4.3. Nhập máy (Thu khách / Buôn / Máy mới) & Vòng đời `DeviceCycle`

#### Sơ đồ 4 — Luồng Nhập máy, Kiểm tra IMEI & Thu mua lại máy cũ (`buyback`)

```mermaid
flowchart TD
    Start["Nhân sự mở /admin/nhap-may (tối đa 50 máy/phiếu)"]
    Scan["Quét IMEI camera (Luhn 15 số) hoặc nhập Serial + chọn Variant"]
    Check["checkIdentifier(): tìm Device theo imei hoặc serial"]

    Start --> Scan --> Check
    Check -->|"Không tồn tại"| NewDev["Nhánh NEW: máy mới vào hệ thống"]
    Check -->|"status = REJECTED"| Block1["CHẶN: Máy từng bị loại (khóa tài khoản / không đạt)"]
    Check -->|"status != SOLD"| Block2["CHẶN: Máy đang có trong kho"]
    Check -->|"status = SOLD"| Buyback["Nhánh BUYBACK: Máy shop từng bán nay mua lại"]

    Buyback --> WarnCheck{"Số lần INTAKE trong 90 ngày >= 2?"}
    WarnCheck -->|"Có"| Warn["Ghi cảnh báo nguồn gốc vào warnings (không chặn)"]
    WarnCheck -->|"Không"| PreCheck
    Warn --> PreCheck
    NewDev --> PreCheck

    PreCheck["Kiểm tra trước $transaction: Variant isSerialized & chưa archived; nếu TRADE_IN kiểm tra CCCD trên S3 (objectExists) + cam kết + đồng ý BVDLCN"]
    PreCheck --> Tx["db.$transaction: Tạo Acquisition (totalPrice = tổng costPrice)"]

    Tx -->|"Máy NEW"| InsertDev["Tạo Device(INTAKE) -> Trigger DB tự mở DeviceCycle seq=1 + Tạo DeviceEvent"]
    Tx -->|"Máy BUYBACK"| ReuseDev["transitionInTx(SOLD -> INTAKE, reset grade/pin/giá) + startNewCycle(đóng vòng cũ, mở seq+1) + Set OrderItem.releasedAt = now"]

    InsertDev --> Invalidate["updateTag('devices') + revalidatePath('/admin/kho')"]
    ReuseDev --> Invalidate
```

**Hằng số & Quy tắc chi tiết (`src/server/inventory/intake.ts`):**
- `MAX_DEVICES_PER_INTAKE = 50`, `IMEI_RECENT_WINDOW_DAYS = 90`, `IMEI_RECENT_WARN_COUNT = 2`.
- **Theo nguồn nhập (`AcquisitionType`):**
  - `TRADE_IN` (Thu từ khách lẻ): bắt buộc `seller.name` (1–100), `seller.phone` (chuẩn VN), `seller.idDocKey` (đúng `isKeyOfKind("id-doc")` và đã tồn tại trên `privateBucket`), `originPledged === true`, `consent === true`.
  - `WHOLESALE` (Nhập buôn): bắt buộc `sourceName` (1–100).
  - `NEW_STOCK` (Nhập máy mới NPP): bắt buộc `sourceName` và mọi dòng máy phải có `condition === "NEW"`.
- **Chống trùng trong phiếu & đồng thời:** Chuẩn hóa IMEI/Serial (`src/lib/device-id.ts`), chặn trùng ngay trong cùng phiếu; khi 2 phiếu nhập đồng thời cùng 1 IMEI, bắt `P2002` / `DeviceConflictError` / `VARIANT_NOT_SERIALIZED:` và chuyển thành `IntakeRuleError`.

---

### 4.4. Máy trạng thái thiết bị (`DeviceStatus` State Machine — Lõi hệ thống)

#### Sơ đồ 5 — Máy trạng thái thiết bị (`src/server/devices/state-machine.ts`)

```mermaid
stateDiagram-v2
    [*] --> INTAKE : "Nhập máy mới"
    INTAKE --> INSPECTING : "startInspection"
    INSPECTING --> LISTED : "submitInspection(LIST) - qua Cổng kiểm định"
    INSPECTING --> REFURBISHING : "submitInspection(REFURBISH) - qua Cổng kiểm định"
    INSPECTING --> REJECTED : "submitInspection(REJECT) - bắt buộc lý do"
    REFURBISHING --> LISTED : "finishRefurbish - qua Cổng kiểm định"
    LISTED --> RESERVED : "createOnlineOrder (reserveDeviceInTx)"
    LISTED --> SOLD : "counterSale (sellDeviceInTx)"
    RESERVED --> LISTED : "cancelOrder hoặc hết hạn giữ"
    RESERVED --> SOLD : "completeOrder hoặc bán tại quầy khi quá hạn"
    SOLD --> RETURNED : "returnDevice (khách trả máy)"
    SOLD --> INTAKE : "intakeDevices (mua lại + mở DeviceCycle mới)"
    RETURNED --> INSPECTING : "startInspection (bắt buộc kiểm định lại)"
    REJECTED --> [*] : "Trạng thái cuối vĩnh viễn"
```

**4 cơ chế lõi trong `src/server/devices/service.ts`:**
1. **Cổng kiểm định (`requiresInspectionGate` & `assertInspectionGate`):** Mọi bước chuyển `INSPECTING → LISTED`, `INSPECTING → REFURBISHING`, `REFURBISHING → LISTED` đều đọc `InspectionReport` gần nhất trong cùng giao dịch và buộc phải đạt đồng thời 3 điều kiện: `accountLocked === false` (không khóa iCloud/Google/MDM), `dataWiped === true` (đã xóa sạch dữ liệu), `passed === true`. Vi phạm → `InspectionGateError`.
2. **Compare-and-Set (CAS):** `tx.device.updateMany({ where: { id, ...statusWhere(from, now), ...(expectedVersion !== undefined && { version: expectedVersion }) }, data: { status: to, version: { increment: 1 }, reservedUntil: null, reservedOrderId: null, ... } })`. Cập nhật `0` dòng → `DeviceConflictError`.
3. **Hết hạn giữ xử lý "lười" (`availableForSaleWhere(now)`):** Truy vấn coi `(status = RESERVED AND reservedUntil < now)` tương đương `LISTED`. Khi có khách mới đặt hoặc nhân viên bán tại quầy máy đã quá hạn giữ, `releaseStaleHoldInTx` tự động hủy đơn giữ cũ và set `OrderItem.releasedAt = now` ngay trong transaction.
4. **Quy ước thời gian & tuổi kho:**
   - `listedAt` chỉ cập nhật khi `to === "LISTED" && from !== "RESERVED"` (hủy đơn giữ máy không biến máy tồn lâu thành "mới lên kệ").
   - Tuổi kho (`inventoryAgeDays`) và cảnh báo hàng tồn lâu (`staleWhere`) luôn tính theo `DeviceCycle.startedAt` của vòng đang mở (`endedAt IS NULL`).

---

### 4.5. Kiểm định ("Hộ chiếu thiết bị"), Tân trang & Đổi giá

#### Sơ đồ 6 — Luồng Kiểm định, Tân trang & Lên kệ

```mermaid
flowchart TD
    Dev["Máy ở trạng thái INTAKE hoặc RETURNED"]
    Start["startInspection() -> INSPECTING"]
    Form["Mở /admin/kho/[deviceId]/kiem-dinh"]
    Checklist["Chấm checklist theo ProductCategory (PHONE/TABLET 14 mục, LAPTOP 14 mục, WATCH 10 mục, OTHER 6 mục)"]
    Photos["Chụp/Upload ảnh WebP qua PhotoCapture (USED: 4-6 ảnh + hạng A/B/C; NEW: 1-6 ảnh)"]
    Verify["Server xác minh: objectExists trên S3 + GIN index cấm ảnh máy khác + kiểm tra hasThumbs"]

    Dev --> Start --> Form --> Checklist --> Photos --> Verify
    Verify --> Dec{"Quyết định kiểm định"}

    Dec -->|"REJECT (bắt buộc lý do)"| Rej["Ghi InspectionReport(passed=false) + Chuyển REJECTED vĩnh viễn"]
    Dec -->|"LIST (không khóa TK, đã wipe, listPrice > 0)"| List["Ghi InspectionReport(passed=true) + Chuyển LISTED -> hiện ngay trên Website"]
    Dec -->|"REFURBISH (không khóa TK, đã wipe)"| Refurb["Ghi InspectionReport(passed=true) + Chuyển REFURBISHING"]

    Refurb --> Finish["finishRefurbish(): nhập chi phí sửa, linh kiện thay, % pin mới, listPrice"]
    Finish --> WriteRefurb["Tạo InspectionReport mới (kế thừa & gộp replacedParts) + Ghi DeviceCost(REFURBISH, openCycleId) + Chuyển LISTED(isRefurbished=true)"]
```

**Chi tiết tiêu chí phân hạng (`GRADE_CRITERIA` trong `src/server/inspection/templates.ts`):**
- **Hạng A:** Như mới, không trầy xước nhìn thấy ở 30 cm, mọi chức năng đạt, pin `>= 85%`.
- **Hạng B:** Trầy xước nhẹ vỏ/viền, màn hình không vết, mọi chức năng đạt, pin `>= 80%`.
- **Hạng C:** Trầy xước/cấn móp rõ hoặc pin `< 80%`; chức năng chính đạt, lỗi nhỏ ghi rõ trong biên bản.

**Đổi giá máy đang bán (`updateListPrice` trong `src/server/inspection/service.ts`):**
- Quyền: `device.editPrice` (chỉ `OWNER`). Chỉ cho sửa khi máy `LISTED` hoặc `RESERVED`, `price > 0n`.
- Dùng khóa lạc quan `updateMany({ where: { id, version }, data: { listPrice: price, version: { increment: 1 } } })` để bảo đảm nhật ký `DeviceEvent` ghi đúng giá cũ → giá mới.

---

### 4.6. Website công khai, Tìm kiếm không dấu, SEO/OG & Cache Components

#### Sơ đồ 7 — Kiến trúc Cache Components (`'use cache'`) & Luồng Invalidate

```mermaid
flowchart LR
    subgraph Cached["Hàm đọc có 'use cache' (src/lib/shop-data.ts)"]
        TagDev["cacheTag('devices'): homeData, categoryCounts, deviceList, deviceDetail, similarDevices, accessoryList, sitemapDevices"]
        TagShop["cacheTag('shop'): shopInfo"]
    end

    subgraph Dynamic["Trang luôn đọc trực tiếp (await connection)"]
        DynOrder["/dat-hang/[deviceId] (trạng thái còn/giữ real-time)"]
        DynTrack["/don/[token] (trạng thái đơn + VietQR real-time)"]
    end

    subgraph MutateDev["6 nhóm Server Actions + 1 Cron làm thay đổi kho/đơn"]
        A1["placeOrderAction (đặt online)"]
        A2["intakeAction (nhập/mua lại)"]
        A3["kho/[deviceId]/actions (kiểm định/tân trang/đổi giá)"]
        A4["counterSaleAction (bán tại quầy)"]
        A5["don-hang/actions (xác nhận/hoàn tất/hủy/trả)"]
        A6["catalog/actions (sửa/ẩn model, tồn phụ kiện)"]
        A7["GET /api/cron/cleanup (khi thả máy/hủy đơn quá hạn)"]
    end

    subgraph MutateShop["Thay đổi cấu hình shop"]
        S1["saveShopInfoAction (/admin/cai-dat)"]
    end

    A1 & A2 & A3 & A4 & A5 & A6 -->|"updateTag('devices') - tức thì"| TagDev
    A7 -->|"revalidateTag('devices', expire: 0)"| TagDev
    S1 -->|"updateTag('shop') - tức thì"| TagShop
```

**Các luồng dữ liệu nổi bật trên storefront:**
- **Tìm kiếm tiếng Việt không dấu (`src/server/search.ts`):** Chuẩn hóa từ khóa qua `normalizeQuery` (cắt tối đa 50 ký tự, gom biến thể dấu chống bùng nổ cache key) và chạy Raw SQL với `regexp_replace(lower(unaccent(...)), '[^a-z0-9]+', '', 'g') LIKE %key%` trên `categoryLabel + brand + name + ram/storage/color`.
- **Điều kiện lên kệ công khai (`onSaleWhere(now)`):** `availableForSaleWhere(now)` AND `listPrice IS NOT NULL` AND `variant.archived = false` AND `product.archived = false`.
- **Trang chi tiết `/may/[slug]` (`getPublicDevice`):** Tách `id` sau dấu `-` cuối cùng (`parseDeviceParam`); máy ở trạng thái nội bộ trả `404`; nhúng JSON-LD đã escape bằng `serializeJsonLd()` (`src/lib/json-ld.ts`) chống XSS đóng thẻ `</script>`.
- **Ước tính giá thu cũ (`src/server/pricing/trade-in.ts`):** Thuần `BigInt` — hệ số hạng (`A=1000`, `B=900`, `C=750` phần nghìn) × bậc pin (`>=90%: 1000`, `>=85%: 950`, `>=80%: 900`, còn lại `800`) chia `1_000_000`, trừ `deductions`, kẹp sàn `0`, làm tròn xuống bội `10.000đ`, áp trần `maxPrice`.
- **Ảnh chia sẻ Facebook/Zalo (`opengraph-image.tsx` + `src/server/shop/og-photo.ts`):** Đọc 4 font WOFF cục bộ (được khai báo trong `outputFileTracingIncludes` của `next.config.ts`), fetch ảnh WebP đầu tiên (timeout 4s, trần 5MB) chuyển sang PNG Data URL qua `sharp` rồi render `ImageResponse` `1200×630` PNG.

---

### 4.7. Bán hàng tại quầy (`COUNTER`) & Bảo hành

#### Sơ đồ 8 — Luồng Bán tại quầy nguyên tử (`counterSale`)

```mermaid
sequenceDiagram
    actor Staff as Chủ shop / Nhân viên
    participant Form as ban-hang/sale-form.tsx
    participant Action as ban-hang/actions.ts
    participant Service as server/orders/service.ts
    participant DB as PostgreSQL

    Staff->>Form: Quét IMEI / tìm phụ kiện
    Form->>Action: lookupDeviceAction(imei) / searchAccessoriesAction(q)
    Action->>DB: findSellableDevice (check LISTED hoặc RESERVED quá hạn + có listPrice)
    Staff->>Form: Nhập tên/SĐT khách, CASH hoặc BANK_TRANSFER -> Bán & in phiếu
    Form->>Action: counterSaleAction (FormData)
    Action->>Service: counterSale(db, actor, input)

    Service->>DB: BEGIN $transaction (bọc mapRace)
    Service->>DB: nextval('order_code_seq') -> mã DH<yyMM><0001>
    Service->>DB: Tạo Order(COUNTER, COMPLETED, PAID, accessToken 192-bit)
    loop Từng máy (<= 10 máy, không trùng)
        Service->>DB: sellDeviceInTx: hủy hold cũ quá hạn (nếu có) + CAS Device -> SOLD
        Service->>DB: Tạo OrderItem(unitPrice=listPrice, inspectionReportId, cycleId)
        Service->>DB: Tạo Warranty(warrantyNewMonths cho NEW / warrantyUsedDays cho USED)
    end
    loop Từng dòng phụ kiện (<= 20 dòng, 1..100/dòng)
        Service->>DB: takeAccessoryInTx: updateMany(stockQty >= qty, decrement qty)
        Service->>DB: Tạo OrderItem(variantId, quantity, unitPrice=newPrice)
    end
    Service->>DB: Cập nhật Order.totalAmount + Ghi OrderEvent(null -> COMPLETED)
    Service->>DB: COMMIT

    Action->>Action: updateTag('devices') + revalidatePath('/admin/kho', '/admin/don-hang')
    Action-->>Staff: Redirect /admin/don-hang/[orderId] (có nút in phiếu A5 / 80mm tại /phieu)
```

---

### 4.8. Đặt giữ máy Online (`ONLINE`), VietQR, Xử lý đơn & Trả máy

#### Sơ đồ 9 — Vòng đời Đơn hàng Online, VietQR, Hủy/Hoàn tiền & Trả máy

```mermaid
sequenceDiagram
    actor Khach as Khách hàng
    participant Shop as /dat-hang/[deviceId] & /don/[token]
    participant DB as PostgreSQL (Order, Device, Warranty)
    participant Admin as /admin/don-hang/[id]
    participant Cron as /api/cron/cleanup

    Khach->>Shop: Điền tên, SĐT, PICKUP/DELIVERY, COD/BANK_TRANSFER
    Shop->>DB: Check Honeypot + RateLimit IP (<= 10/giờ) + Đếm PENDING còn hạn/SĐT (< 2)
    Shop->>DB: $transaction: Hủy hold cũ quá hạn (nếu có) + Tạo Order(PENDING, holdUntil) + CAS Device -> RESERVED + Tạo OrderItem & OrderEvent
    Shop->>DB: recordRateLimitHit (chỉ ghi khi tạo đơn thành công)
    Shop-->>Khach: Redirect /don/<accessToken> (noindex, no-referrer, hiện mã VietQR nếu chuyển khoản)

    alt Hết hạn giữ máy chưa xác nhận
        Cron->>DB: expireOrders() -> CANCELLED + Device về LISTED + OrderItem.releasedAt = now
    else Shop gọi điện xác nhận
        Admin->>DB: confirmOrder(): CAS PENDING -> CONFIRMED, gia hạn holdUntil & reservedUntil +72h
        opt Khách chuyển khoản
            Admin->>DB: markPaid(): CAS UNPAID -> PAID, ghi paidAt + OrderEvent
        end
        alt Hủy đơn
            Admin->>DB: cancelOrder(): -> CANCELLED (nếu đang PAID -> REFUNDED) + Device về LISTED (giữ listedAt) + OrderItem.releasedAt = now
        else Khách nhận máy
            Admin->>DB: completeOrder(): -> COMPLETED + sellDeviceInTx(Device -> SOLD) + Cập nhật inspectionReportId/cycleId + Tạo Warranty
            opt Khách trả máy sau khi mua
                Admin->>DB: returnDevice(): Device SOLD -> RETURNED + OrderItem(releasedAt, returnedAt) + Cắt ngắn Warranty.endsAt = now + OrderEvent
            end
        end
    end
```

**Hằng số & chi tiết quan trọng (`src/server/orders/service.ts` & `vietqr.ts`):**
- `MAX_DEVICES_PER_ORDER = 10`, `MAX_ACCESSORY_LINES = 20`, `MAX_ACCESSORY_QTY = 100`, `CONFIRMED_HOLD_HOURS = 72`, `MAX_PENDING_PER_PHONE = 2`.
- **VietQR (`src/server/orders/vietqr.ts`):** Tạo URL tĩnh `https://img.vietqr.io/image/<bankBin>-<bankAccountNo>-compact2.svg?amount=...&addInfo=...&accountName=...` (không gọi API trung gian, không dùng secret). Chỉ hiện khi `bankBin` đúng 6 số, `bankAccountNo` 4–19 số, `0 < amount <= 13 chữ số`. Nội dung chuyển khoản được bỏ dấu tiếng Việt (`plainText`, tối đa 50 ký tự).
- **Trường hợp biên khi hết hạn giữ nhưng khách đã chuyển khoản:** Nếu máy bị thả bởi `releaseStaleHoldInTx` trong khi đơn cũ có `paymentStatus === "PAID"`, hệ thống **giữ nguyên `PAID`** (không tự đánh dấu `REFUNDED`) và ghi rõ `cancelReason` cảnh báo shop phải liên hệ hoàn tiền cho khách.

---

### 4.9. Báo cáo tài chính, Tồn kho & Xuất sổ doanh thu CSV

Toàn bộ truy vấn yêu cầu `report.viewProfit` (chỉ `OWNER`) tại `src/server/reports/queries.ts` & `src/server/reports/profit.ts`:

- **Quy ước kế toán:**
  - Mốc tháng tính theo **múi giờ Việt Nam (`Asia/Ho_Chi_Minh`, UTC+7)** dựa trên `Order.completedAt` của đơn `COMPLETED`.
  - Mọi dòng đã trả (`OrderItem.returnedAt IS NOT NULL`) bị loại khỏi doanh thu và lợi nhuận (kể cả khách trả ở tháng sau → lưu ý xuất CSV lưu trữ sau khi chốt sổ tháng).
  - **Công thức lãi gộp máy:** `grossProfit = OrderItem.unitPrice - (DeviceCycle.costPrice + SUM(DeviceCost.amount))` của **đúng `OrderItem.cycleId` lúc bán**.
  - Phụ kiện hiện chỉ tính doanh thu (`accessoryRevenue`), chưa cộng vào lãi gộp vì chưa quản lý giá vốn theo lô.
- **4 hàm truy vấn chính:**
  1. `monthlySummary(db, viewer, { months = 12 })`: Raw SQL CTE (kẹp `months` trong `1..36`), tách doanh thu máy, giá vốn máy, lãi gộp, số máy bán, doanh thu phụ kiện theo từng tháng; lấp tháng trống bằng `0n`.
  2. `soldDevicesInMonth(db, viewer, month)`: Chi tiết từng máy đã bán trong tháng (trần `SOLD_ROWS_CAP = 2000` có cờ `truncated`), tính số ngày tồn kho (`floor((soldAt - cycle.startedAt) / 1 ngày)`), **sắp xếp tăng dần theo `profit`** để máy lỗ nổi lên đầu.
  3. `stockSummary(db, viewer, staleDays)`: Tổng số máy tồn (`IN_STOCK_STATUSES`), tổng vốn đang nằm kho (`costPrice + extraCosts` vòng mở), tổng giá trị niêm yết (`LISTED`/`RESERVED`), và danh sách máy tồn lâu hơn `staleDays` ngày (xếp giảm dần theo `ageDays`).
  4. `revenueLedger(db, viewer, fromMonth, toMonth)`: Liệt kê từng dòng máy + phụ kiện (khoảng tối đa 24 tháng) cho Route Handler `GET /admin/bao-cao/so-doanh-thu?tu=&den=`. File CSV sinh qua `toCsv()` (`src/lib/csv.ts`) gồm **UTF-8 BOM (`\uFEFF`)**, xuống dòng `CRLF`, và **chống CSV Formula Injection** (chèn `'` trước mọi ô bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r`).

---

### 4.10. Luồng Upload ảnh S3/R2 & Cron bảo trì định kỳ

#### Sơ đồ 10 — Upload ảnh trực tiếp từ trình duyệt lên S3/R2

```mermaid
sequenceDiagram
    participant UI as PhotoCapture (Browser)
    participant Action as admin/(protected)/upload-actions.ts
    participant S3 as SeaweedFS / Cloudflare R2
    participant Service as intake.ts / inspection/service.ts

    UI->>UI: Nén WebP <= 1600px (useWebWorker: false, không gọi CDN)
    opt kind = "device"
        UI->>UI: Nén thêm bản thu nhỏ WebP <= 480px
    end
    UI->>Action: requestUploadAction(kind, "image/webp", size, thumbSize)
    Action->>Action: requirePermission + kiểm tra MIME & size <= 2MB
    Action->>Action: Sinh key ngẫu nhiên <prefix>/<yyyy>/<mm>/<24hex>.webp (+ _480.webp)
    Action-->>UI: { key, url (TTL 300s), thumbUrl? } có ký content-type & content-length
    UI->>S3: PUT trực tiếp ảnh gốc (và thumb song song nếu có)
    S3-->>UI: 200 OK -> gán key vào <input type="hidden">
    UI->>Service: Submit form kèm key ảnh
    Service->>Service: Kiểm tra isKeyOfKind(key, kind)
    Service->>S3: HeadObject (objectExists) xác minh ảnh tồn tại thực sự
    opt Luồng kiểm định
        Service->>Service: Kiểm tra GIN index cấm ảnh thuộc máy khác + check tồn tại đủ _480.webp -> hasThumbs
    end
```

#### Sơ đồ 11 — Luồng Cron bảo trì định kỳ (`GET /api/cron/cleanup` — 03:00 VN hằng ngày)

```mermaid
flowchart TD
    Cron["Vercel Cron / Scheduler gọi GET /api/cron/cleanup"]
    Auth{"isAuthorizedCron: SHA-256 + timingSafeEqual với CRON_SECRET (>=16 ký tự)"}
    Cron --> Auth
    Auth -->|"Sai / Thiếu"| R401["401 Unauthorized"]
    Auth -->|"Hợp lệ"| Step1["Bước 1: expireOrders() — Hủy đơn PENDING quá holdUntil, nhả máy & OrderItem.releasedAt"]

    Step1 --> Step2["Bước 2: releaseExpiredReservations() — Quét nốt máy RESERVED quá reservedUntil (kể cả đơn CONFIRMED quá 72h)"]
    Step2 --> Step3["Bước 3 (Song song): Xóa Session hết hạn + LoginAttempt > 30 ngày + RateLimitHit > 30 ngày"]
    Step3 --> CheckS3{"Có cấu hình S3_ENDPOINT?"}

    CheckS3 -->|"Không"| Reval
    CheckS3 -->|"Có"| Step4["Bước 4: purgeExpiredSellerData() — Quét <=500 Acquisition quá sellerDataMonths; XÓA ẢNH CCCD TRÊN S3 TRƯỚC, thành công mới xóa tên/SĐT/key trong DB"]
    Step4 --> Step5["Bước 5: deleteOrphanPhotos() — Lọc key đúng regex, cũ > 48h, kiểm tra DB theo lô 200 (GIN index), xóa <= 500 ảnh mồ côi/lần"]
    Step5 --> Reval{"releasedDevices > 0 hoặc expiredOrders > 0?"}

    Reval -->|"Có"| ClearCache["revalidateTag('devices', expire: 0)"]
    Reval -->|"Không"| Done["Trả 200 JSON CleanupResult"]
    ClearCache --> Done
```

---

## 5. Cấu hình cửa hàng, Biến môi trường & Khởi động Fail-Fast

### 5.1. Cấu hình động trong `ShopSetting` (`key = "shop.info"`, `src/server/shop/settings.ts`)

| Trường | Mặc định (`DEFAULT_SHOP_INFO`) | Giới hạn validate | Tác động nghiệp vụ |
| :--- | :--- | :--- | :--- |
| `name`, `address`, `hours` | `"TECNOVA"`, địa chỉ mặc định, `"8:00 – 21:00 hằng ngày"` | `name <= 100`, `address <= 300`, `hours <= 100` | Hiển thị storefront, OG image, phiếu bảo hành; ẩn Google Maps nếu vẫn là địa chỉ mặc định |
| `phone`, `zalo` | `"0900000000"` | `normalizePhone` (10 số VN) | Liên hệ & nút gọi/Zalo trên website |
| `warrantyUsedDays` | `30` ngày | Số nguyên `0..3650` (`0` = không tạo phiếu) | Tự tính `Warranty.endsAt` cho máy `USED` |
| `warrantyNewMonths` | `12` tháng | Số nguyên `0..60` (`0` = không tạo phiếu) | Tự tính `Warranty.endsAt` cho máy `NEW` |
| `holdMinutes` | `120` phút | Số nguyên `15..1440` | Thời gian giữ máy đơn online `PENDING` |
| `bankBin`, `bankAccountNo`, `bankAccountName` | `""` (tắt VietQR) | BIN `6` số, STK `4..19` số, tên `<= 50` (ép IN HOA) | Sinh mã VietQR trên `/don/[token]` |
| `staleDays` | `30` ngày | Số nguyên `1..365` | Ngưỡng cảnh báo hàng tồn lâu ở Tổng quan & Báo cáo |
| `sellerDataMonths` | `24` tháng | Số nguyên `6..120` | Thời hạn lưu PII & CCCD người bán trước khi cron xóa |

### 5.2. Biến môi trường & Quy tắc Fail-Fast (`src/server/env.ts`, `client/.env.example`)

| Biến môi trường | Bắt buộc Dev | Bắt buộc Prod | Mục đích & Validate |
| :--- | :---: | :---: | :--- |
| `DATABASE_URL` | Có | Có | Chuỗi kết nối PostgreSQL (`z.url()`). Dev dùng cổng `5434` |
| `TEST_DATABASE_URL` | Khi chạy `test:db` | Không | DB riêng `muaban_test` cho Vitest DB & Playwright E2E |
| `SITE_URL` | Tùy chọn | Có (cảnh báo nếu không `https://`) | URL tuyệt đối cho sitemap, SEO, metadataBase, bật HSTS + `upgrade-insecure-requests` |
| `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BUCKET`, `S3_PRIVATE_BUCKET`, `S3_PUBLIC_BASE_URL` | Khi upload ảnh | Có | Kết nối kho ảnh S3/R2 và tự động đưa origin vào `Content-Security-Policy` lúc build |
| `S3_REGION`, `S3_FORCE_PATH_STYLE`, `S3_CORS_ORIGINS` | Tùy chọn | Tùy chọn | `S3_FORCE_PATH_STYLE` chỉ nhận `"true"` / `"false"` (SeaweedFS: `true`, R2: `false`) |
| `CRON_SECRET` | Không | Cảnh báo nếu thiếu; lỗi nếu `< 16` ký tự | Khóa Bearer xác thực `GET /api/cron/cleanup` |
| `SEED_OWNER_PHONE`, `SEED_OWNER_PASSWORD` | Không | Bắt buộc khi chạy `db:seed` (`>= 10` ký tự) | Ngăn seed tài khoản dev mặc định `0900000000` / `doimatkhau` lên production |

---

## 6. Bảng tra cứu chi tiết toàn bộ File xử lý dữ liệu

### 6.1. Tầng Hạ tầng, Proxy, Cấu hình & API Routes (`client/`)

| File | Vai trò xử lý dữ liệu | Phụ thuộc / Đầu ra |
| :--- | :--- | :--- |
| `next.config.ts` | Bật `cacheComponents`, `partialPrefetching`, gắn `securityHeaders`, trace `./assets/fonts/**/*` cho OG | `src/lib/security-headers.ts` |
| `vercel.json` | `buildCommand: pnpm build:deploy` + lịch cron `"0 20 * * *"` (03:00 VN) | `/api/cron/cleanup` |
| `src/instrumentation.ts`, `src/instrumentation-node.ts` | Boot env check (fail-fast prod) & structured JSON `onRequestError` | `src/server/env.ts` |
| `src/proxy.ts` | Kiểm tra lạc quan cookie `session` trên `/admin/:path*` | Redirect `/admin/login?next=...` |
| `src/app/api/health/route.ts` | `SELECT 1` kiểm tra sống PostgreSQL (`200` / `503`, `no-store`) | `prisma` |
| `src/app/api/cron/cleanup/route.ts` | Xác thực `CRON_SECRET`, chạy `runCleanup`, `revalidateTag("devices", { expire: 0 })` | `isAuthorizedCron`, `runCleanup`, `s3PhotoStore` |
| `src/app/api/test-revalidate/route.ts` | Xóa cache tag cho Playwright khi `E2E_TEST === "1"` (ngược lại `404`) | `revalidateTag` |
| `src/app/admin/(protected)/bao-cao/so-doanh-thu/route.ts` | Kiểm tra quyền `report.viewProfit` → xuất file CSV sổ doanh thu | `getCurrentUser`, `revenueLedger`, `toCsv` |
| `src/app/(shop)/may/[slug]/opengraph-image.tsx` | Tạo ảnh PNG `1200×630` chia sẻ MXH (font cục bộ + WebP→PNG) | `deviceDetail`, `shopInfo`, `photoAsPngDataUrl` |
| `src/app/robots.ts`, `src/app/sitemap.ts` | `robots.txt` (chặn `/admin`) & `sitemap.xml` máy đang bán | `sitemapDevices`, `siteUrl` |

### 6.2. Tầng Nghiệp vụ thuần (`client/src/server/`)

| Module | File | Hàm / Export chính | Tương tác DB & Storage |
| :--- | :--- | :--- | :--- |
| **Core** | `src/server/db.ts` | `Db`, `createPrismaClient`, `prisma` | Pool PostgreSQL `@prisma/adapter-pg` |
| | `src/server/db-errors.ts` | `isUniqueViolation`, `isForeignKeyViolation`, `isNotFound`, `retryOnUniqueViolation`, `isDbRule` | Bắt mã lỗi Prisma `P2002`, `P2003`, `P2025` & trigger `P0001` |
| | `src/server/env.ts` | `checkEnv`, `EnvReport` | Thuần (validate env) |
| | `src/server/rate-limit.ts` | `isRateLimited`, `recordRateLimitHit`, `consumeRateLimit` | Đọc/ghi `RateLimitHit` |
| | `src/server/search.ts` | `searchKey`, `normalizeQuery`, `matchingVariantIds`, `matchingProductIds` | `$queryRaw` dùng `unaccent` trên `Product`, `ProductVariant` |
| **Auth & Users** | `src/server/auth/phone.ts` | `normalizePhone` | Thuần |
| | `src/server/auth/password.ts` | `hashPassword`, `verifyPassword` | Thuần (`scrypt` + `timingSafeEqual`) |
| | `src/server/auth/permissions.ts` | `ALL_PERMISSIONS`, `can`, `assertCan`, `ForbiddenError` | Thuần (RBAC) |
| | `src/server/auth/session.ts` | `createSession`, `validateSession`, `revokeSession`, `revokeAllSessions` | Đọc/ghi `Session`, join `User` |
| | `src/server/auth/login.ts` | `authenticate`, `LOGIN_MAX_FAILURES`, `LOGIN_MAX_FAILURES_ANY_IP` | Đọc `User`, đọc/ghi `LoginAttempt` |
| | `src/server/users/service.ts` | `listUsers`, `createStaff`, `setUserActive`, `changePassword`, `resetPasswordByPhone`, `UserRuleError` | Đọc/ghi `User`, xóa `Session`, `LoginAttempt` |
| **Admin** | `src/server/admin/badges.ts` | `adminBadges` | Đếm máy `processing` & đơn `pendingActive` cho sidebar |
| **Catalog** | `src/server/catalog/schemas.ts`, `errors.ts` | `PRODUCT_CATEGORIES`, `CATEGORY_LABEL`, `productInputSchema`, `variantInputSchema`, `CatalogRuleError` | Thuần (Zod) |
| | `src/server/catalog/products.ts` | `variantLabel`, `createProduct`, `updateProduct`, `addVariant`, `updateVariant`, `deleteVariant`, `setArchived`, `countProductsByCategory`, `listProducts`, `getProduct`, `searchVariants` | Đọc/ghi `Product`, `ProductVariant`; đọc `Device`, `OrderItem` |
| | `src/server/catalog/stock.ts` | `MAX_STOCK_ADJUST`, `adjustAccessoryStock` | Update nguyên tử `ProductVariant.stockQty` |
| **Devices** | `src/server/devices/state-machine.ts`, `errors.ts` | `DEVICE_TRANSITIONS`, `canTransition`, `assertTransition`, `requiresInspectionGate`, `assertInspectionGate`, `InvalidTransitionError`, `InspectionGateError`, `DeviceConflictError` | Thuần (quy tắc chuyển trạng thái) |
| | `src/server/devices/cycles.ts` | `openCycleId`, `startNewCycle` | Đọc/ghi `DeviceCycle` |
| | `src/server/devices/service.ts` | `availableForSaleWhere`, `transitionInTx`, `transition`, `reserveDeviceInTx`, `reserveDevice`, `releaseStaleHoldInTx`, `releaseExpiredReservations` | CAS `Device`, ghi `DeviceEvent`, đọc `InspectionReport`, hủy `Order`/`OrderItem`/`OrderEvent` quá hạn |
| **Inventory** | `src/server/inventory/intake.ts`, `errors.ts` | `checkIdentifier`, `intakeDevices`, `IntakeRuleError` | Đọc `ProductVariant`, `Device`, `DeviceEvent`; ghi `Acquisition`, `Device`, `DeviceCycle`, `DeviceEvent`, `OrderItem`; S3 `objectExists` |
| | `src/server/inventory/queries.ts` | `tabWhere`, `listDevices`, `countTab`, `countDevicesByTab`, `countPipeline`, `staleWhere`, `countStale`, `getDeviceDetail`, `getIdDocViewUrl` | Đọc `Device`, `DeviceCycle`, `DeviceCost`, `Acquisition`, `DeviceEvent`, `InspectionReport`; S3 `createViewUrl` |
| **Inspection** | `src/server/inspection/templates.ts`, `errors.ts` | `TEMPLATE_VERSION`, `checklistFor`, `GRADE_CRITERIA`, `partsFor`, `InspectionRuleError` | Thuần |
| | `src/server/inspection/service.ts` | `startInspection`, `submitInspection`, `finishRefurbish`, `updateListPrice`, `getLatestReport` | Ghi `InspectionReport`, `DeviceCost`, `DeviceEvent`; CAS `Device`; S3 `objectExists` |
| **Pricing** | `src/server/pricing/trade-in.ts` | `DEFAULT_TRADE_IN_CONFIG`, `batteryPermille`, `quoteTradeInPrice` | Thuần (`BigInt`) |
| **Orders** | `src/server/orders/service.ts`, `errors.ts` | `nextOrderCode`, `sellDeviceInTx`, `counterSale`, `createOnlineOrder`, `confirmOrder`, `markPaid`, `completeOrder`, `cancelOrder`, `returnDevice`, `expireOrders`, `OrderRuleError` | Đọc/ghi `Order`, `OrderItem`, `OrderEvent`, `Warranty`, `Device`, `DeviceEvent`, `ProductVariant`, `ShopSetting`; đọc `InspectionReport`, `DeviceCycle`, `order_code_seq` |
| | `src/server/orders/queries.ts` | `countOrdersByStatus`, `listOrders`, `getOrder`, `getPublicOrder`, `findSellableDevice` | Đọc `Order`, `OrderItem`, `OrderEvent`, `Warranty`, `Device`, `DeviceCycle`, `DeviceCost`, `InspectionReport` |
| | `src/server/orders/vietqr.ts` | `VIETQR_ORIGIN`, `bankConfigured`, `plainText`, `vietQrImageUrl` | Thuần |
| **Reports** | `src/server/reports/profit.ts` | `grossProfit`, `inventoryAgeDays` | Thuần (`BigInt`) |
| | `src/server/reports/queries.ts` | `vnMonth`, `vnMonthRange`, `monthlySummary`, `soldDevicesInMonth`, `stockSummary`, `revenueLedger` | Đọc (Prisma + Raw SQL) `Order`, `OrderItem`, `Device`, `DeviceCycle`, `DeviceCost` |
| **Shop** | `src/server/shop/settings.ts` | `DEFAULT_SHOP_INFO`, `getShopInfo`, `saveShopInfo`, `ShopSettingError` | Đọc/ghi `ShopSetting` (`"shop.info"`) |
| | `src/server/shop/queries.ts` | `SHOP_PAGE_SIZE`, `deviceSlug`, `parseDeviceParam`, `countPublicDevices`, `listPublicDevices`, `getPublicDevice`, `listPublicAccessories`, `listSimilarDevices`, `listSitemapDevices` | Đọc công khai `Device`, `ProductVariant`, `Product`, `InspectionReport` |
| | `src/server/shop/og-photo.ts` | `photoAsPngDataUrl` | Fetch WebP → `sharp` → PNG Data URL |
| **Storage** | `src/server/storage/config.ts`, `keys.ts`, `store.ts`, `s3.ts` | `getStorageConfig`, `buildPhotoKey`, `isKeyOfKind`, `thumbKeyOf`, `mainKeyOfThumb`, `createUploadUrl`, `createViewUrl`, `publicUrl`, `objectExists`, `s3PhotoStore`, `StorageError` | S3 API (`PutObject`/`GetObject` presign, `HeadObject`, `ListObjectsV2`, `DeleteObjects`) |
| **Maintenance** | `src/server/maintenance/cleanup.ts` | `LOG_RETENTION_DAYS`, `runCleanup` | Điều phối hết hạn đơn/giữ máy, xóa log 30 ngày, gọi retention & photos |
| | `src/server/maintenance/retention.ts` | `monthsBefore`, `purgeExpiredSellerData` | Xóa ảnh CCCD trên S3 trước → xóa PII trên `Acquisition` |
| | `src/server/maintenance/photos.ts` | `ORPHAN_GRACE_HOURS`, `MAX_DELETE_PER_RUN`, `deleteOrphanPhotos` | Đối chiếu S3 với `Acquisition` & `InspectionReport` → xóa ảnh mồ côi |

### 6.3. Tầng Cầu nối Next.js, Tiện ích & Giao diện (`src/lib/`, `src/app/`, `src/components/`)

| Khu vực | File chính | Vai trò & Kết nối |
| :--- | :--- | :--- |
| **Auth & Cache Lib** | `src/lib/auth/dal.ts`, `session-cookie.ts`, `safe-next.ts`; `src/lib/shop-data.ts` | Xác thực thật + sliding renew + `requirePermission`; lớp đọc `'use cache'` cho storefront |
| **Security & Format Lib** | `src/lib/security-headers.ts`, `json-ld.ts`, `csv.ts`, `cron-auth.ts`, `client-ip.ts`, `money.ts`, `device-id.ts`, `form-values.ts`, `page-param.ts`, `slug.ts`, `photo-sizes.ts`, `site-url.ts` | CSP/HSTS, chống XSS JSON-LD, chống CSV Formula Injection, parse `BigInt` VND, kiểm tra Luhn IMEI, giữ form state (lọc bỏ mật khẩu) |
| **UI Labels & Helpers** | `src/lib/admin-nav.ts`, `device-labels.ts`, `order-labels.ts`, `order-progress.ts`, `hold-text.ts`, `policy.ts`, `maps.ts`, `maps-origin.ts`, `share.ts`, `shop-filters.ts`, `accessory-group.ts` | Menu theo quyền, nhãn trạng thái, thanh tiến trình đơn, bản đồ có điều kiện, chia sẻ |
| **Core Business Components** | `src/components/photo-capture.tsx`, `imei-scanner.tsx`, `money-input.tsx`, `choice.tsx` | Nén WebP + thumb + PUT S3; quét IMEI `@zxing/browser`; nhập giá `15,5tr`/`500k`; lựa chọn chạy được cả khi tắt JS |
| **Shop Pages & Components** | `src/app/(shop)/**` (`/`, `/may`, `/may/[slug]`, `/phu-kien`, `/chinh-sach`, `/dat-hang/[deviceId]`, `/don/[token]`); `src/components/shop/*` | Storefront dùng `shop-data.ts`, gallery vuốt ngang + lightbox, `TradeInEstimator`, đặt giữ máy (`placeOrderAction`) |
| **Admin Pages & Actions** | `src/app/admin/login/*`, `src/app/admin/(protected)/**` (`/` Tổng quan, `/tim` Tìm nhanh, `/nhap-may`, `/kho`, `/kho/[deviceId]`, `/kiem-dinh`, `/ban-hang`, `/don-hang`, `/don-hang/[id]/phieu`, `/bao-cao`, `/catalog`, `/nhan-vien`, `/cai-dat`, `upload-actions.ts`) | Mọi trang đọc DB đều có `loading.tsx` đặt sau Suspense (quy ước Cache Components); mọi Server Action kiểm tra quyền, bắt lỗi miền thành `{ error, values }` để không mất dữ liệu form trên React 19, và gọi `updateTag` / `revalidatePath` |
| **Scripts & Seed** | `prisma/seed.ts`, `prisma/seed-demo.ts`, `scripts/storage-init.ts`, `scripts/reset-password.ts` | Seed khởi đầu idempotent; seed demo đi qua đúng service nghiệp vụ; tạo bucket + CORS; khôi phục mật khẩu chủ shop |

---

## 7. Tổng hợp cơ chế Chống đồng thời (Concurrency), Lỗi nghiệp vụ & Bảo mật

### 7.1. Ma trận ánh xạ lỗi nghiệp vụ & lỗi DB (không để rò lỗi 500)

| Nguồn lỗi | Lớp lỗi / Mã lỗi | Cách xử lý chuẩn trong hệ thống |
| :--- | :--- | :--- |
| Lỗi chuyển trạng thái / Cổng kiểm định / Race trên `Device` | `InvalidTransitionError`, `InspectionGateError`, `DeviceConflictError` | Bắt ở Server Actions & `mapRace()` → thông báo tiếng Việt cụ thể ("Máy vừa được bán hoặc giữ ở nơi khác, vui lòng tải lại") |
| Lỗi miền nghiệp vụ | `IntakeRuleError`, `InspectionRuleError`, `OrderRuleError`, `CatalogRuleError`, `UserRuleError`, `ShopSettingError`, `StorageError` | Trả về `{ error, values }` ngay trên form để người dùng sửa mà không mất nội dung đã nhập |
| Thiếu quyền | `ForbiddenError` | Ở Page/Action gọi `notFound()` hoặc trả lỗi thân thiện; không lộ sự tồn tại route quản trị |
| Lỗi PostgreSQL / Prisma | `P2002` (unique), `P2003` (FK), `P2025` (not found), `P0001` (trigger custom: `VARIANT_NOT_SERIALIZED:`, `VARIANT_HAS_DEVICES:`) | Ánh xạ qua `src/server/db-errors.ts` (`isUniqueViolation`, `retryOnUniqueViolation`, `isDbRule`) thành lỗi nghiệp vụ tương ứng |

### 7.2. Tổng hợp các chốt chặn Concurrency & Security

| Rủi ro | Chốt chặn đã cài đặt trong mã nguồn |
| :--- | :--- |
| **Bán trùng 1 máy (quầy + online song song)** | 3 lớp: (1) CAS `Device.updateMany` kèm `status` + `version`; (2) Đường bán duy nhất `sellDeviceInTx`; (3) Partial unique index `"OrderItem_device_active"` tại PostgreSQL. |
| **Âm tồn kho phụ kiện khi bán/xuất cùng lúc** | Update nguyên tử `updateMany({ where: { stockQty: { gte: qty } }, data: { decrement: qty } })` + CHECK `"ProductVariant_stock_nonnegative"`. |
| **Đổi loại biến thể khi đang nhập máy song song** | Trigger `"Device_requires_serialized_variant"` khóa `SELECT ... FOR SHARE` trên `ProductVariant` + Trigger `"ProductVariant_accessory_has_no_devices"`. |
| **Sửa/xóa lịch sử kiểm định, trạng thái, đơn hàng** | Trigger `forbid_mutation()` khóa `UPDATE`/`DELETE` trên `InspectionReport`, `DeviceEvent`, `OrderEvent`; GIN index trên `photoKeys` cấm lấy lại ảnh máy khác. |
| **Lộ giá vốn, lãi, giấy tờ người bán** | Kiểm tra quyền 2 lớp (`requirePermission` + `assertCan`), không `select` trường nhạy cảm ở SQL nếu thiếu quyền; CCCD nằm ở `privateBucket` chỉ mở qua presigned GET 5 phút; storefront dùng DTO dựng tay. |
| **Brute-force & DoS khóa đăng nhập** | Khóa 15p khi sai 5 lần/(SĐT, IP) hoặc 30 lần/SĐT mọi IP; từ chối khóa không ghi thêm `LoginAttempt`; `scrypt` + `dummyPasswordHash` chống timing enumeration; khóa user / đổi mật khẩu thu hồi ngay toàn bộ `Session`. |
| **Spam giam hàng online & Lộ link đơn** | Honeypot `website` + RateLimit IP (`10/giờ`) + tối đa `2` đơn `PENDING` còn hạn/SĐT + `accessToken` 192-bit, trang `/don/[token]` gắn `noindex, nofollow` và `referrer: no-referrer`. |
| **Upload file độc hại / quá dung lượng lên S3** | Presigned PUT ký bắt buộc `content-type` (JPEG/PNG/WebP) và `content-length` (`<= 2MB`), key sinh ở server theo regex nghiêm ngặt, verify `HeadObject` trước khi lưu DB. |
| **XSS, Clickjacking, CSV Injection, Rò CDN** | CSP động theo origin S3/VietQR/Maps + `X-Frame-Options: DENY` + HSTS (`security-headers.ts`); `serializeJsonLd()`; `toCsv()` chống Formula Injection; `browser-image-compression` chạy `useWebWorker: false` không gọi CDN ngoài. |
| **Tuân thủ BVDLCN (Nghị định 13/2023)** | Bắt buộc tích `sellerConsent`; Cron `purgeExpiredSellerData` xóa ảnh CCCD trên S3 **trước** rồi mới xóa tên/SĐT trong DB (giữ nguyên số liệu kế toán). |

### 7.3. Điểm cần lưu ý khi mở rộng tiếp

1. **Bổ sung `assertCan` ở tầng service còn thiếu:** Hiện `intakeDevices` (`src/server/inventory/intake.ts`), `listUsers` (`src/server/users/service.ts`) và các hàm đọc catalog (`src/server/catalog/products.ts`) đang kiểm tra quyền ở lớp Server Action (`requirePermission`). Nếu sau này gọi trực tiếp từ API/worker khác, nên thêm `assertCan` trực tiếp vào service để đồng nhất phòng vệ 2 lớp.
2. **Mở rộng quy mô kho & báo cáo:** `stockSummary` (`src/server/reports/queries.ts`) hiện tải danh sách máy trong kho và chi phí vào bộ nhớ (rất ổn với quy mô vài trăm máy; khi kho lớn cần chuyển sang `GROUP BY` SQL khớp điều kiện `staleWhere`). Ngoài ra, phụ kiện hiện chưa có giá vốn theo lô nên báo cáo chỉ thể hiện doanh thu phụ kiện.
