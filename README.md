# MuabanDoCongNghe

Nền tảng quản lý kho & bán đồ công nghệ (mới + cũ: điện thoại, laptop, máy tính bảng, đồng hồ, phụ kiện) tối ưu cho cửa hàng 1–2 người vận hành ngay trên điện thoại.

Điểm khác biệt cốt lõi: mỗi thiết bị cũ có **"Hộ chiếu thiết bị"** công khai gồm ảnh thật, checklist kiểm định từng mục, % pin, phân hạng A/B/C và linh kiện đã thay — gắn chặt với máy trạng thái thiết bị và ràng buộc chống bán trùng ở tầng database.

---

## Công nghệ sử dụng

- **Ứng dụng full-stack:** Next.js 16 (App Router, Cache Components `'use cache'`), React 19, TypeScript, Tailwind CSS 4, shadcn/ui (`@base-ui/react`).
- **Cơ sở dữ liệu:** PostgreSQL 17 (extension `unaccent`), Prisma 7 (`@prisma/adapter-pg`) — 17 bảng kèm triggers, `CHECK` constraints và partial unique indexes.
- **Lưu trữ ảnh:** S3-compatible — SeaweedFS (dev) / Cloudflare R2 (production), tách biệt `publicBucket` (ảnh máy) và `privateBucket` (ảnh giấy tờ người bán).
- **Kiểm thử & CI:** Vitest (unit + integration trên DB thật `muaban_test`) và Playwright (E2E trên khung màn hình di động).

---

## Kiến trúc tổng quan 4 tầng

Tầng nghiệp vụ [`client/src/server/`](client/src/server/) được tách thuần (không import `next/*`), nhận `db`, `actor`, `now` và dependency ngoài qua tham số để kiểm thử trực tiếp và dễ mở rộng.

```mermaid
flowchart TD
    Browser["Trình duyệt (Khách hàng / Chủ shop / Nhân viên)"]
    S3["Kho ảnh S3 / R2 (Public & Private Buckets)"]
    Proxy["Tầng 1: src/proxy.ts (Chặn sớm /admin/* theo cookie)"]
    App["Tầng 2: src/app/ (Website khách, Trang quản trị, Server Actions, API Routes)"]
    Lib["Tầng 3: src/lib/ (DAL xác thực, 'use cache', Parse tiền/IMEI, CSV, Security Headers)"]
    Server["Tầng 4: src/server/ (Nghiệp vụ thuần — KHÔNG import next/*)"]
    DB["PostgreSQL 17 (17 bảng + Triggers + CHECK + Partial Unique Indexes + unaccent)"]

    Browser -->|"HTTP / Form / RSC"| Proxy
    Browser -->|"PUT ảnh nén WebP trực tiếp (Presigned URL)"| S3
    Proxy --> App
    App -->|"Kiểm tra quyền & Cache tags"| Lib
    Lib --> Server
    App -->|"Server Actions / Route Handlers"| Server
    Server -->|"Prisma $transaction / CAS / Raw SQL"| DB
    Server -->|"Cấp Presigned URL / HeadObject / Cleanup"| S3
```

---

## Vòng đời thiết bị (State Machine)

Mọi thay đổi trạng thái thiết bị (`Device.status`) bắt buộc đi qua `src/server/devices/service.ts` với Compare-and-Set (`status` + `version`), **Cổng kiểm định** (không khóa iCloud/Google/MDM, đã xóa dữ liệu, đạt kiểm định) và cơ chế **hết hạn giữ "lười"** (`RESERVED` quá `reservedUntil` tự khả dụng ngay).

```mermaid
stateDiagram-v2
    [*] --> INTAKE : "Nhập máy mới"
    INTAKE --> INSPECTING : "Bắt đầu kiểm định"
    INSPECTING --> LISTED : "Đạt - Lên kệ (qua Cổng kiểm định)"
    INSPECTING --> REFURBISHING : "Cần tân trang (qua Cổng kiểm định)"
    INSPECTING --> REJECTED : "Loại bỏ (khóa TK / lỗi nặng)"
    REFURBISHING --> LISTED : "Hoàn tất tân trang + ghi chi phí"
    LISTED --> RESERVED : "Khách đặt giữ online"
    LISTED --> SOLD : "Bán tại quầy"
    RESERVED --> LISTED : "Hủy đơn hoặc hết hạn giữ"
    RESERVED --> SOLD : "Hoàn tất đơn hoặc bán khi quá hạn"
    SOLD --> RETURNED : "Khách trả máy"
    SOLD --> INTAKE : "Mua lại máy cũ (mở DeviceCycle mới)"
    RETURNED --> INSPECTING : "Bắt buộc kiểm định lại"
    REJECTED --> [*] : "Trạng thái cuối vĩnh viễn"
```

---

## Luồng bán hàng, đặt giữ Online & bảo hành

Cả bán tại quầy (`COUNTER`) và hoàn tất đơn đặt giữ (`ONLINE`) đều dùng chung một hàm giao dịch duy nhất `sellDeviceInTx()` kết hợp partial unique index `"OrderItem_device_active"` ở PostgreSQL để chống bán trùng tuyệt đối.

```mermaid
sequenceDiagram
    actor Khach as Khách hàng
    participant Shop as Website /dat-hang & /don
    participant DB as PostgreSQL (Order, Device, Warranty)
    participant Admin as Quản trị /admin/don-hang
    participant Cron as Cron /api/cron/cleanup

    Khach->>Shop: Đặt giữ máy (Honeypot + RateLimit IP + <=2 đơn/SĐT)
    Shop->>DB: $transaction: Tạo Order(PENDING) + CAS Device -> RESERVED
    Shop-->>Khach: Link theo dõi /don/<token> (kèm mã VietQR nếu chuyển khoản)

    alt Hết hạn giữ máy chưa xác nhận
        Cron->>DB: Tự hủy đơn -> CANCELLED + thả Device về LISTED
    else Shop xử lý đơn
        Admin->>DB: Xác nhận đơn (PENDING -> CONFIRMED, giữ thêm 72h)
        Admin->>DB: Đánh dấu đã nhận tiền (UNPAID -> PAID)
        alt Hủy đơn
            Admin->>DB: CANCELLED (nếu PAID -> REFUNDED) + trả Device về LISTED
        else Giao máy thành công
            Admin->>DB: Hoàn tất -> sellDeviceInTx(Device -> SOLD) + Tạo Warranty
            opt Khách trả máy
                Admin->>DB: Device -> RETURNED + bỏ khỏi doanh thu + cắt ngắn Warranty
            end
        end
    end
```

---

## Luồng xử lý ảnh (không qua băng thông Server)

```mermaid
flowchart LR
    Cam["Trình duyệt: PhotoCapture nén WebP <=1600px (+ thumb 480px)"]
    Sign["Server Action: kiểm tra quyền, MIME, size <=2MB -> cấp Presigned PUT 5 phút"]
    Bucket["S3 / Cloudflare R2 (ký bắt buộc content-type & content-length)"]
    Verify["Service lưu DB: check regex key + HeadObject + chống ảnh trùng máy khác"]

    Cam -->|"1. Xin URL ký tạm"| Sign
    Sign -->|"2. Trả key + URL"| Cam
    Cam -->|"3. PUT trực tiếp"| Bucket
    Cam -->|"4. Gửi key kèm form"| Verify
    Verify -->|"5. Xác minh tồn tại"| Bucket
```

---

## Chạy nhanh môi trường phát triển

Yêu cầu: **Node 22**, **pnpm 11**, **Docker**. Toàn bộ lệnh chạy trong thư mục `client/`:

```bash
cd client
cp .env.example .env        # Làm trước pnpm install (postinstall chạy prisma generate)
pnpm install
pnpm db:up                  # Khởi chạy PostgreSQL (localhost:5434) + SeaweedFS S3 (localhost:8333)
pnpm storage:init           # Tạo 2 bucket public/private + cấu hình CORS (chạy một lần)
pnpm db:migrate             # Áp toàn bộ migration & SQL invariants
pnpm db:seed                # Tạo model mẫu + tài khoản chủ shop dev (0900000000 / doimatkhau)
pnpm db:seed:demo           # (Khuyến nghị) Tạo ~15 máy mẫu, đơn hàng & báo cáo 3 tháng
pnpm dev                    # Mở http://localhost:3000 (website) và http://localhost:3000/admin
```

Kiểm thử trước khi push:

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm test:db
```

---

## Cấu trúc dự án & Bản đồ tài liệu

| Đường dẫn | Mô tả |
| :--- | :--- |
| [`client/`](client/) | Ứng dụng Next.js full-stack (xem thêm [`client/README.md`](client/README.md)) |
| [`docs/ONBOARDING.md`](docs/ONBOARDING.md) | **Bắt đầu từ đây:** hướng dẫn onboard cho dev và hướng dẫn vận hành cho chủ shop |
| [`docs/PHAN-TICH-LUONG-NGHIEP-VU-VA-DU-LIEU.md`](docs/PHAN-TICH-LUONG-NGHIEP-VU-VA-DU-LIEU.md) | **Phân tích kiến trúc & kỹ thuật chuyên sâu:** 17 bảng DB, 6 SQL custom migrations, 10 luồng nghiệp vụ/dữ liệu kèm 11 sơ đồ Mermaid và bản đồ chi tiết từng file |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Hướng dẫn triển khai production (Vercel + PostgreSQL PITR + Cloudflare R2 + Cron) |
| [`docker-compose.yml`](docker-compose.yml) | Dịch vụ dev: PostgreSQL 17 (`localhost:5434`) + SeaweedFS S3 (`localhost:8333`) |
| [`docker/postgres-init/`](docker/postgres-init/) | Script khởi tạo DB lần đầu (extension `unaccent` & DB test `muaban_test`) |
