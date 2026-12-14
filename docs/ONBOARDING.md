# Onboard dự án MuaDoCongNgheCu

Cập nhật: 28/11/2026 · Áp dụng cho nhánh `claude/trusting-heisenberg-qdo4rg` (đã có các bản sửa GĐ1).

Tài liệu này có hai phần:

- **Phần 1 — Dành cho dev:** cài đặt, bản đồ code, quy tắc bắt buộc, cách thêm một tính năng, cách viết test.
- **Phần 2 — Dành cho chủ shop / người vận hành:** dùng trang quản trị hằng ngày và xử lý sự cố thường gặp.

---

## 0. Dự án trong 5 dòng

- Web cho **một cửa hàng 1–2 người** vừa quản lý kho vừa bán đồ công nghệ mới và cũ (điện thoại, laptop, máy tính bảng, đồng hồ, phụ kiện).
- Điểm khác biệt: mỗi máy cũ có **"hộ chiếu thiết bị"** công khai (ảnh thật, checklist kiểm định, % pin, hạng A/B/C, linh kiện đã thay).
- Một ứng dụng **Next.js 16** duy nhất phục vụ cả website khách (`/`) và trang quản trị (`/admin`); dữ liệu ở **PostgreSQL** qua **Prisma 7**; ảnh ở kho **S3** (SeaweedFS khi dev, Cloudflare R2 khi chạy thật).
- Đã xong: đăng nhập, catalog, nhập máy, kiểm định, website, **bán tại quầy + phiếu bảo hành, đặt giữ máy online + VietQR, đơn hàng, trả máy, báo cáo lãi/tồn kho/sổ doanh thu**, chia sẻ Facebook/Zalo, tự xóa dữ liệu người bán hết hạn lưu + dọn ảnh mồ côi, ảnh thu nhỏ cho website, CI và hướng dẫn deploy. **Chưa có:** bản chạy thật + diễn tập khôi phục sao lưu (cần tài khoản hosting của chủ dự án).
- Mọi thao tác chính phải làm được **trên điện thoại trong vài phút** — đây là tiêu chí thiết kế quan trọng nhất.

### Bản đồ tài liệu

| Tài liệu | Đọc khi nào |
| --- | --- |
| [`client/README.md`](../client/README.md) | Danh sách script, quy ước Next 16, quy tắc nghiệp vụ tóm tắt |
| [`docs/superpowers/specs/2026-11-14-tong-hop-du-an-mvp.md`](superpowers/specs/2026-11-14-tong-hop-du-an-mvp.md) | Phạm vi MVP, các quyết định kỹ thuật đã chốt và lý do |
| [`docs/superpowers/plans/2026-11-27-ke-hoach-cai-tien-va-hoan-thien.md`](superpowers/plans/2026-11-27-ke-hoach-cai-tien-va-hoan-thien.md) ([PDF](superpowers/plans/2026-11-27-ke-hoach-cai-tien-va-hoan-thien.pdf)) | Kế hoạch hiện hành: các vấn đề đã biết và việc tiếp theo (GĐ2–GĐ6) |
| `docs/superpowers/plans/2026-11-1*-p*.md` | Kế hoạch chi tiết P1–P5 đã làm (để hiểu vì sao code như hiện tại) |
| [`docs/DEPLOY.md`](DEPLOY.md) | Deploy (Vercel + Postgres có PITR + R2), biến môi trường, cron, health check |

---

# Phần 1 — Dành cho dev

## 1. Ngày đầu: chạy được dự án

**Cần có:** Node 22, pnpm 11 (`corepack enable`), Docker (cho Postgres + kho ảnh). Toàn bộ lệnh chạy trong `client/`.

```bash
cd client
cp .env.example .env        # LÀM TRƯỚC pnpm install: bước postinstall chạy `prisma generate` và cần DATABASE_URL
pnpm install
pnpm db:up                  # Postgres localhost:5434 + SeaweedFS (S3) localhost:8333
pnpm storage:init           # tạo 2 bucket ảnh + CORS — chạy một lần
pnpm db:migrate             # áp migration
pnpm db:seed                # 9 model mẫu + tài khoản chủ shop dev
pnpm db:seed:demo           # (nên chạy) dữ liệu mẫu: máy ở mọi trạng thái, đơn hàng, báo cáo 3 tháng
pnpm dev                    # http://localhost:3000 (website) và /admin
```

**Tài khoản dev** (chỉ dùng ở máy dev, mật khẩu đều là `doimatkhau`): chủ shop `0900000000`; nhân viên `0911111111`
(do `db:seed:demo` tạo). Seed **từ chối chạy** ở production nếu không đặt `SEED_OWNER_PHONE` và `SEED_OWNER_PASSWORD`
(xem mục 10.3).

### Dữ liệu mẫu (`pnpm db:seed:demo`)

Có dữ liệu mẫu thì người mới mở web lên là thấy ngay một cửa hàng "đang chạy": máy trên website có ảnh, hàng chờ
kiểm định của nhân viên, đơn online cần xử lý, trang Báo cáo có số nhiều tháng. Script `client/prisma/seed-demo.ts`
tạo ~15 máy với lịch sử trải khoảng 2,5 tháng:

| Trạng thái | Ví dụ trong dữ liệu mẫu |
| --- | --- |
| Đã bán | iPhone 13 bán tại quầy kèm kính cường lực; iPhone 14, iPhone 15 Pro (lô buôn) |
| Đang bán | Galaxy S24, MacBook Air M2 thu từ khách, iPhone 16 mới từ nhà phân phối |
| Đang giữ | iPhone 13 đã tân trang (thay pin) có đơn online **chờ xác nhận**; iPhone 15 Pro có đơn **đã chuyển khoản** |
| Trả máy | MacBook Air M3 bán rồi khách trả trong 7 ngày → phải kiểm định lại |
| Loại bỏ | iPhone 14 còn khóa iCloud |
| Chờ kiểm định | 2 máy vừa thu 2 ngày trước |

Cách hoạt động và vì sao:

- **Đi qua đúng service nghiệp vụ** (`intakeDevices`, `submitInspection`, `counterSale`, `createOnlineOrder`…), không
  ghi thẳng vào bảng. Chậm hơn ghi SQL trực tiếp (vài giây) nhưng dữ liệu mẫu luôn thỏa mọi ràng buộc thật (máy
  trạng thái, cổng kiểm định, vòng đời, bảo hành, trigger chỉ ghi thêm) — và khi luật nghiệp vụ đổi, seed hỏng ngay
  thay vì âm thầm tạo dữ liệu sai.
- **Thời gian lùi về quá khứ** bằng tham số `now` của service (mọi service nhận `now` và dùng nó cho mọi `createdAt`).
- **Ảnh là hình vẽ** sinh bằng `sharp`, ghi rõ "ANH MAU" / "KHONG PHAI GIAY TO THAT", tải lên kho qua presigned URL như
  trình duyệt (kèm bản thu nhỏ). Vì vậy **cần kho ảnh chạy** (`pnpm db:up && pnpm storage:init`); script kiểm tra kho
  trước khi ghi gì vào DB.
- **Chạy một lần**: đánh dấu bằng `ShopSetting` `demo.seededAt`; chạy lại chỉ in thông báo. Không làm idempotent
  từng bản ghi vì đơn hàng/nhật ký là dữ liệu chỉ ghi thêm — "chạy lại cho khớp" không có nghĩa.
- **Làm lại từ đầu**: `pnpm exec prisma migrate reset` (**xóa sạch DB dev**, rồi tự chạy `db:seed`), sau đó
  `pnpm db:seed:demo`. Không bao giờ chạy trên production — script từ chối khi `NODE_ENV=production`.

### Lệnh hằng ngày

| Việc | Lệnh |
| --- | --- |
| Lấy code mới | `git pull` → `pnpm install` → `pnpm db:migrate` (áp migration mới) → `pnpm db:generate` nếu schema đổi |
| Bật / tắt Postgres + kho ảnh | `pnpm db:up` / `pnpm db:down` (giữ dữ liệu). `docker compose -f ../docker-compose.yml down -v` **xóa luôn dữ liệu** |
| Chỉ áp migration có sẵn (như production) | `pnpm db:deploy` — không tạo migration mới, không hỏi reset |
| Làm DB dev sạch lại | `pnpm exec prisma migrate reset` → `pnpm db:seed:demo` |
| Trước khi push | `pnpm typecheck && pnpm lint && pnpm test && pnpm test:db` |

**Không có Docker?** Dùng PostgreSQL cài sẵn trên máy (đã thử với Postgres 16):

```bash
sudo -u postgres psql -c "CREATE USER muaban WITH PASSWORD 'muaban' SUPERUSER;" \
  -c "CREATE DATABASE muaban OWNER muaban;" -c "CREATE DATABASE muaban_test OWNER muaban;"
for db in muaban muaban_test; do sudo -u postgres psql -d $db -c "CREATE EXTENSION IF NOT EXISTS unaccent;"; done
sed -i 's/localhost:5434/localhost:5432/g' .env   # đổi cổng trong .env
```

Khi đó chưa có kho ảnh: các màn chụp ảnh và 3 test trong `src/server/storage/s3.db.test.ts` sẽ lỗi kết nối cổng 8333 — đó là do môi trường, không phải lỗi code.

### Lỗi hay gặp

| Triệu chứng | Nguyên nhân / cách sửa |
| --- | --- |
| `pnpm install` báo `PrismaConfigEnvError: Cannot resolve environment variable: DATABASE_URL` | Chưa tạo `.env`. Chạy `cp .env.example .env` rồi cài lại |
| Đổi `schema.prisma`, chạy migrate xong mà code không thấy trường mới | Prisma 7 không tự sinh client: chạy `pnpm db:generate` |
| Không kết nối được DB ở cổng 5432 | Dự án dùng **5434** để tránh đụng Postgres cài sẵn; kiểm tra `DATABASE_URL` |
| Upload ảnh lỗi CORS / bucket không tồn tại | Chưa chạy `pnpm storage:init`, hoặc `S3_CORS_ORIGINS` thiếu origin đang dùng |
| Trang admin mới bị lỗi "uncached data accessed outside Suspense" | Thư mục trang mới thiếu `loading.tsx` (mục 4) |

## 2. Bản đồ code

```
client/
  prisma/schema.prisma      # mô hình dữ liệu (17 bảng) — đọc file này trước tiên
  prisma/migrations/        # lịch sử migration
  prisma/seed.ts            # dữ liệu khởi đầu
  scripts/                  # reset-password, storage-init
  src/
    app/                    # GIAO DIỆN (phụ thuộc Next)
      (shop)/               #   website khách: /, /may, /may/[slug], /phu-kien, /chinh-sach, /dat-hang/[deviceId], /don/[token]
      admin/login/          #   đăng nhập
      admin/(protected)/    #   trang quản trị (layout đã kiểm tra đăng nhập)
        kho/  nhap-may/  ban-hang/  don-hang/  bao-cao/  catalog/  nhan-vien/  cai-dat/
      api/health  api/cron/cleanup   # kiểm tra sống + dọn dẹp định kỳ (CRON_SECRET)
    components/             # component dùng chung: imei-scanner, photo-capture, money-input, choice, ui/ (shadcn)
    lib/                    # phần dính Next + tiện ích dùng chung client/server
      auth/dal.ts           #   requireUser / requirePermission — kiểm tra quyền THẬT
      shop-data.ts          #   hàm đọc có cache cho website ('use cache' + cacheTag)
      money.ts  slug.ts  device-id.ts  page-param.ts  json-ld.ts  security-headers.ts  csv.ts  order-labels.ts
    server/                 # NGHIỆP VỤ THUẦN — không import Next
      devices/              #   máy trạng thái + transition / giữ máy (lõi)
      inventory/            #   nhập máy, truy vấn kho
      inspection/           #   kiểm định, tân trang, đổi giá
      orders/               #   sellInTx (đường bán DUY NHẤT), đơn quầy/online, hủy, trả máy, VietQR
      reports/              #   lãi theo tháng (giờ VN), tồn kho, sổ doanh thu
      maintenance/          #   runCleanup cho cron
      catalog/  shop/  users/  auth/  storage/  pricing/
      db.ts  db-errors.ts  env.ts  rate-limit.ts  search.ts
    proxy.ts                # chặn sớm /admin/* khi thiếu cookie (không gọi DB)
  test/db.ts                # resetDb, createUser cho test DB
  e2e/                      # Playwright
```

**Ranh giới quan trọng nhất:** `src/server/**` là hàm thuần, nhận `db` (và `now`, các phụ thuộc ngoài như `objectExists`) làm tham số, **không import `next/*`**. Phần dính Next (cookie, redirect, cache, `server-only`) nằm ở `src/lib/**` và `src/app/**`. Nhờ vậy nghiệp vụ test được bằng Vitest mà không cần mock framework, và sau này tách được sang backend riêng (ví dụ NestJS).

## 3. Quy tắc bất di bất dịch

Vi phạm những quy tắc dưới đây là lỗi nghiêm trọng khi review:

1. **Đổi `Device.status` chỉ qua** `transitionInTx` / `transition` / `reserveDevice` trong `src/server/devices/service.ts`. Bảng chuyển hợp lệ ở `src/server/devices/state-machine.ts`. Không bao giờ `prisma.device.update({ data: { status } })` trực tiếp.
2. **Cổng kiểm định:** lên kệ (`LISTED`) hoặc tân trang (`REFURBISHING`) chỉ khi báo cáo kiểm định **mới nhất** đạt, máy không khóa iCloud/Google/MDM và đã xóa dữ liệu. Máy `REJECTED` không bao giờ quay lại kho bán.
3. **Chống bán trùng bằng compare-and-set:** cập nhật kèm điều kiện trạng thái (`updateMany where status`); 0 dòng → `DeviceConflictError`. Không đọc-rồi-ghi trạng thái.
4. **Tiền là `BigInt` VND.** Nhập từ người dùng luôn qua `parseVndInput` (`src/lib/money.ts`, trần 1.000 tỷ), hiển thị qua `formatVnd`.
5. **`InspectionReport` và `DeviceEvent` chỉ ghi thêm.** Kiểm lại thì tạo báo cáo mới; mọi lần chuyển trạng thái ghi một `DeviceEvent` trong cùng giao dịch.
6. **Dữ liệu ẩn theo quyền ngay ở server:** không có quyền thì **không select** trường đó (ví dụ `costPrice`, thông tin người bán) — xem `src/server/inventory/queries.ts`. Website công khai chỉ dùng DTO dựng tay trong `src/server/shop/queries.ts`; không bao giờ trả giá vốn, nguồn nhập, IMEI, người kiểm định.
7. **Ảnh không đi qua server:** trình duyệt nén ảnh rồi PUT thẳng lên presigned URL (`src/server/storage/s3.ts`). Server chỉ cấp URL, kiểm tra key (`isKeyOfKind`) và kiểm tra ảnh đã tải lên (`objectExists`).
8. **Đổi dữ liệu máy/catalog → gọi `updateTag("devices")`** để website cập nhật ngay; đổi thông tin shop → `updateTag("shop")`.
9. **Lỗi DB dự đoán được không được thành lỗi 500:** dùng `isUniqueViolation` / `isForeignKeyViolation` / `isNotFound` trong `src/server/db-errors.ts` để đổi thành lỗi nghiệp vụ.

## 4. Công thức thêm một tính năng

Đi theo đúng thứ tự, lấy luồng **kiểm định** làm mẫu:

| Bước | Việc | File mẫu |
| --- | --- | --- |
| 1 | Viết test DB trước cho quy tắc nghiệp vụ (kể cả trường hợp đồng thời) | `src/server/inspection/service.db.test.ts` |
| 2 | Viết service thuần: kiểm tra quyền `assertCan`, kiểm tra dữ liệu, ném lỗi nghiệp vụ riêng (`InspectionRuleError`), ghi trong `db.$transaction` | `src/server/inspection/service.ts`, `errors.ts` |
| 3 | Server Action: `requirePermission(...)`, đọc `FormData`, gọi service, đổi lỗi nghiệp vụ thành `{ error }` cho form, rồi `updateTag` / `revalidatePath` | `src/app/admin/(protected)/kho/[deviceId]/actions.ts` |
| 4 | Trang + form (Server Component đọc dữ liệu; form dùng `useActionState`). Thư mục trang mới **phải có** `loading.tsx`: `export { default } from "../loading";` | `src/app/admin/(protected)/kho/[deviceId]/kiem-dinh/` |
| 5 | Thêm mục menu nếu cần (kèm quyền) | `src/lib/admin-nav.ts` |
| 6 | Test E2E cho luồng chính | `e2e/inspection.spec.ts` |

**Lưu ý về form (React 19):** khi action trả lỗi, các input **không kiểm soát** bị reset — người dùng mất dữ liệu đã nhập. Đây là lỗi đã biết (C3, sẽ sửa ở GĐ3). Với form mới: giữ giá trị trong state, hoặc trả lại giá trị đã gửi trong state của action và dùng làm `defaultValue`.

## 5. Kiểm thử

| Lệnh | Phạm vi | Cần gì |
| --- | --- | --- |
| `pnpm test` | Test đơn vị `*.test.ts` | Không cần DB |
| `pnpm test:db` | Test tích hợp `*.db.test.ts` trên DB `muaban_test` (tự áp migration) | Postgres; 3 test S3 cần kho ảnh |
| `pnpm test:e2e` | Playwright, dev server cổng 3100, DB test | Chrome + DB test + kho ảnh |

- Mỗi file test DB gọi `resetDb()` trong `beforeEach` (TRUNCATE mọi bảng) và tạo người dùng bằng `createUser()` (`test/db.ts`).
- **Test đồng thời** cho mọi thao tác đổi trạng thái / tiền / tồn kho: chạy hai lời gọi bằng `Promise.allSettled`, khẳng định đúng một thành công và lần kia là lỗi nghiệp vụ (mẫu: `src/server/inventory/intake.db.test.ts`, mục "concurrent intakes").
- Truyền `now` để test thời gian (giữ máy hết hạn, khóa đăng nhập 15 phút) mà không phụ thuộc giờ thật.
- **Máy không có Chrome** (cấu hình E2E dùng `channel: "chrome"`): tạo file `client/playwright.local.config.ts` (đã có trong `.gitignore`):

  ```ts
  import base from "./playwright.config";
  export default {
    ...base,
    use: { ...base.use, channel: undefined, launchOptions: { executablePath: "/đường/dẫn/tới/chromium" } },
  };
  ```

  rồi chạy `pnpm exec playwright test -c playwright.local.config.ts`.

**Trước khi push:** `pnpm test && pnpm typecheck && pnpm lint`, và `pnpm test:db` nếu đụng `src/server/**` hoặc schema; chạy `pnpm test:e2e` (hoặc spec liên quan) nếu đổi giao diện / chữ trên trang.

**CI** (`.github/workflows/ci.yml`) chạy cả ba tầng trên mỗi push và PR, song song: lint + typecheck + unit; test DB; E2E (Chrome khổ Pixel 7, Postgres 17 + SeaweedFS khởi động bằng `.github/actions/start-storage`). Khi `CI=true`, Playwright chạy lại test lỗi 1 lần và ghi trace ở lần chạy lại; test qua ở lần 2 bị đánh dấu *flaky* — vẫn phải sửa. Job E2E đỏ: mở lần chạy trên tab Actions → tải artifact **playwright-report** (giữ 7 ngày) → giải nén, mở `playwright-report/index.html`, hoặc xem trace: `pnpm exec playwright show-trace test-results/<test>/trace.zip`. Muốn chặn merge khi E2E đỏ: chủ repo bật job "Test E2E (Playwright)" là *required check* trong Settings → Branches.

## 6. Thay đổi schema

1. Sửa `prisma/schema.prisma`.
2. `pnpm db:migrate --name <ten-ngan>` (tạo + áp migration), rồi `pnpm db:generate`.
3. Ràng buộc Prisma không biểu diễn được (CHECK, trigger, partial index) → viết SQL tay trong file migration và ghi chú lý do ở đầu `schema.prisma`.
4. Không sửa migration đã push; tạo migration mới.

## 7. Quy trình git

- Làm trên nhánh riêng, **mỗi task một commit**, message tiếng Việt dạng `loại(phạm vi): việc làm` (ví dụ `fix(kho): ...`, `feat(security): ...`), thân commit giải thích **vì sao**.
- Mở Pull Request cho mỗi giai đoạn của kế hoạch; PR ghi rõ đã chạy những test nào và test nào chưa chạy được.
- Không commit `.env`, thư mục build (`.next*`), file cấu hình cục bộ (`*.local.*`).

## 8. Bảo mật cần nhớ

- **Header bảo mật + CSP:** `src/lib/security-headers.ts`, nạp trong `next.config.ts`. CSP chỉ bật ở production và cần biến `S3_*` lúc build để cho phép đúng host kho ảnh. Thêm dịch vụ bên ngoài (font, script, API) → phải thêm host vào CSP, nếu không trình duyệt sẽ chặn.
- **Đăng nhập:** khóa 15 phút khi sai 5 lần từ cùng IP, hoặc 30 lần trên mọi IP (`src/server/auth/login.ts`).
- **Phân quyền:** kiểm tra hai lớp — `requirePermission` ở action và `assertCan` trong service. Bảng quyền: `src/server/auth/permissions.ts`.
- **Escape:** dữ liệu nhúng vào `<script>` (JSON-LD) phải qua `serializeJsonLd` (`src/lib/json-ld.ts`).
- **Không dùng CDN lúc chạy:** thư viện nén ảnh đã tắt web worker vì worker của nó tải code từ jsdelivr.

## 9. Việc tiếp theo và task đầu tiên gợi ý

Việc còn lại theo [kế hoạch 27/11](superpowers/plans/2026-11-27-ke-hoach-cai-tien-va-hoan-thien.md): deploy thật theo `docs/DEPLOY.md` (cần tài khoản của chủ dự án), gắn tên miền, diễn tập khôi phục sao lưu. Phần code của MVP đã xong.

Ghi chú kỹ thuật cho phần làm sau cùng:

- **Ảnh thu nhỏ**: key bản 480px suy ra từ key gốc (`thumbKeyOf` trong `src/server/storage/keys.ts`), không lưu riêng; `InspectionReport.hasThumbs` cho biết báo cáo có bản nhỏ hay không (báo cáo cũ = false → website dùng ảnh gốc).
- **Job dọn dẹp** (`src/server/maintenance/`): `retention.ts` xóa ảnh giấy tờ trên kho **trước**, rồi mới xóa tên/SĐT trong DB; `photos.ts` chỉ xóa ảnh đúng định dạng, cũ hơn 48 giờ, không bản ghi nào tham chiếu, tối đa 500 ảnh/lần. Hai bước này chỉ chạy khi có kho ảnh (`S3_ENDPOINT`).

- **Phụ kiện theo lô** (`src/server/catalog/lots.ts`, giai đoạn D1): mỗi lần nhập là một `AccessoryLot` có `unitCost`; bán / xuất bớt lấy từ lô cũ nhất trước (FIFO) và ghi `AccessoryLotUse` (chỉ ghi thêm). Bất biến `ProductVariant.stockQty = SUM(remainingQty)` giữ trong cùng giao dịch: luôn trừ `stockQty` bằng UPDATE có điều kiện **trước** (khóa dòng biến thể) rồi mới gọi `takeFromLotsInTx`. Giá vốn **không chụp** vào lượt dùng mà JOIN `lot.unitCost` lúc báo cáo — an toàn vì giá lô chỉ đặt được một lần (trigger chặn sửa). Lô tồn đầu kỳ (từ migration, `isOpening`, chưa giá) được nhập giá sau; dòng phụ kiện chỉ tính lãi khi **mọi** cái đều lấy từ lô đã có giá. Fixture test tạo phụ kiện có tồn thì phải tạo lô kèm theo, nếu không `takeFromLotsInTx` báo lỗi khi bán.

Quy ước sau khi dọn nợ kỹ thuật (giai đoạn A, 12/2026):

- **Màu admin chỉ qua token**: màu phụ (`subtle`, `warn-wash`, `warn-line`, `info-*`, `steel-*`, `faint`, `on-ink-*`…) khai báo trong `src/app/globals.css` (`:root` + `.dark` + `@theme`). Test `src/app/admin/no-hex-colors.test.ts` chặn `bg-[#...]` viết thẳng trong admin — cần màu mới thì thêm token.
- **`stockSummary`** tính tổng vốn / giá trị đang bán bằng một câu SQL (vốn = giá nhập vòng hiện tại + chi phí của vòng đó); chỉ danh sách máy tồn lâu mới tải từng máy, dùng chung `staleWhere` với `countStale`.
- **Tab "Đang xử lý" có `?step=intake|inspecting|refurbishing`** (`PROCESSING_STEPS` trong `src/server/inventory/queries.ts`); "Mới nhập" gồm cả máy khách trả.

Quy ước đã thống nhất: **tuổi kho** của máy = số ngày từ lúc vào kho của vòng hiện tại (`DeviceCycle.startedAt`), dùng chung cho Tổng quan, Kho và Báo cáo; `listedAt` chỉ là lần lên kệ, không đổi khi hủy đơn giữ máy. **Đơn chờ xác nhận** chỉ tính đơn PENDING còn hạn giữ (`countOrdersByStatus(...).pendingActive`); đơn quá hạn được cron hủy.

---

# Phần 2 — Dành cho chủ shop / người vận hành

## 10. Đăng nhập và vai trò

Vào **`/admin/login`**, đăng nhập bằng **số điện thoại + mật khẩu**. Phiên giữ 30 ngày và tự gia hạn khi đang dùng.

| Việc | Chủ cửa hàng | Nhân viên |
| --- | --- | --- |
| Nhập máy, kiểm định, tân trang | Có | Có |
| Xem giá vốn, thông tin và giấy tờ người bán | Có | Không |
| Đổi giá máy đang bán | Có | Không |
| Quản lý catalog (model, biến thể, phụ kiện) | Có | Không |
| Quản lý nhân viên, cài đặt cửa hàng | Có | Không |
| Bán tại quầy, xử lý đơn online, nhận trả máy | Có | Có |
| Xem lãi trong đơn, báo cáo, tải sổ doanh thu | Có | Không |

Nhân viên không thấy các mục mình không có quyền trên menu.

## 11. Công việc hằng ngày

### 11.1 Nhập máy — menu **Nhập máy**

1. Chọn **Nguồn máy**: *Thu từ khách*, *Nhập buôn*, hoặc *Nhập máy mới (NPP)*.
2. **Thu từ khách** bắt buộc: họ tên, số điện thoại người bán, **Ảnh CCCD/giấy tờ**, người bán **cam kết nguồn gốc** và **đồng ý cho lưu thông tin**. Nhập buôn / máy mới: ghi **Tên nguồn hàng**.
3. Với từng máy: quét IMEI bằng camera (hoặc gõ IMEI/serial), **Tìm model**, chọn tình trạng, nhập **Giá nhập** (gõ được kiểu `7tr`, `7,5tr`, `500k`, `7.500.000`).
4. Lưu phiếu. Tối đa **50 máy** một phiếu.

Hệ thống sẽ **từ chối**: IMEI đang có trong kho; máy từng bị loại (khóa tài khoản / không đạt). Máy shop **đã bán nay mua lại** được nhận vào lại; nếu cùng IMEI bị nhập từ 2 lần trong 90 ngày sẽ có **cảnh báo** để xem xét nguồn gốc.

### 11.2 Kiểm định — menu **Kho** → chọn máy → **Bắt đầu kiểm định**

1. Chấm từng mục checklist: Đạt / Lỗi / Không áp dụng (có thể ghi chú từng mục).
2. Nhập % pin, linh kiện đã thay, mã vùng; chụp **4–6 ảnh thật** (máy mới: 1–6 ảnh); chọn **Hạng máy** A/B/C cho máy cũ.
3. Mục **"Bắt buộc trước khi lên kệ"**: *Máy còn khóa tài khoản (iCloud/Google/MDM)?* và *Đã xóa dữ liệu và đăng xuất mọi tài khoản?*
4. Chọn kết quả:
   - **Lên kệ bán** — nhập **Giá bán**; máy hiện ngay trên website.
   - **Cần tân trang** — sửa xong, vào lại máy, nhập **Chi phí tân trang**, việc đã làm, **Giá bán** để lên kệ.
   - **Loại bỏ** — bắt buộc ghi lý do; máy không bao giờ bán được nữa.

Máy còn khóa tài khoản **chỉ có thể Loại bỏ**. Ảnh phải chụp cho chính máy đó (không dùng lại ảnh của máy khác).

### 11.3 Bán tại quầy — menu **Bán hàng**

1. Quét hoặc gõ IMEI/serial → **Thêm máy** (chỉ máy *Đang bán* mới thêm được; máy đang được giữ cho khách online thì mở đơn đó để hoàn tất).
2. **Thêm phụ kiện** nếu có (gõ tên, chọn số lượng). Tổng tiền do hệ thống tính theo giá niêm yết.
3. Nhập **Tên khách** và **Số điện thoại** (dùng để tra bảo hành: gõ SĐT vào **Tìm nhanh** sẽ thấy máy nào còn bảo hành, đến ngày nào), chọn **Tiền mặt** / **Chuyển khoản** → **Bán & in phiếu**.
4. Trang đơn mở ra: **In phiếu bảo hành** (khổ A5, hoặc máy in nhiệt 80mm). Máy biến khỏi website ngay.

Bảo hành: máy cũ theo **Số ngày bảo hành máy cũ**, máy mới theo **Số tháng bảo hành máy mới** trong Cài đặt.

### 11.4 Đơn đặt online — menu **Đơn hàng**

Khách bấm **Đặt giữ máy** trên trang máy → điền tên, SĐT, cách nhận, cách trả tiền → máy được **giữ** (mặc định 120 phút, đổi trong Cài đặt) và khách nhận một link theo dõi đơn; nếu chọn chuyển khoản, link có **mã VietQR** đúng số tiền và nội dung là mã đơn (cần nhập tài khoản ngân hàng trong **Cài đặt**).

1. Gọi khách → **Xác nhận đơn** (máy được giữ tiếp 72 giờ).
2. Khi thấy tiền về: **Đã nhận tiền**.
3. Khách nhận máy: **Hoàn tất — khách đã nhận máy** → in phiếu bảo hành.
4. Không liên lạc được: **Hủy đơn** + lý do → máy về Đang bán. Đơn **đã nhận tiền** thì nút là **Hủy đơn & hoàn tiền** — chỉ bấm sau khi đã trả lại tiền cho khách.

Khách mất link theo dõi đơn: trong trang đơn bấm **Chép link đơn để gửi khách** (dán vào Zalo) hoặc **Nhắn SMS link đơn** (mở tin nhắn soạn sẵn tới đúng SĐT trong đơn). Link là bí mật của đơn — chỉ gửi cho chủ SĐT đó.

Đơn chưa xác nhận quá thời gian giữ sẽ tự hủy. Nếu thấy đơn *Đã hủy* với lý do "khách ĐÃ chuyển khoản, cần hoàn tiền" thì phải liên hệ trả tiền cho khách. Mỗi SĐT tối đa 2 đơn đang chờ.

### 11.5 Khách trả máy

Mở đơn → **Trả máy** ở dòng máy đó → ghi lý do → **Nhận lại máy**. Máy về trạng thái *Trả về* và **phải kiểm định lại** trước khi bán tiếp; bảo hành của đơn cũ chấm dứt. Báo cáo **không sửa tháng đã bán**: lần bán giữ nguyên ở tháng bán, lần trả ghi một **bút toán âm ở tháng trả** (trừ đúng giá bán và giá vốn của lần bán đó; trả cùng tháng thì cộng lại bằng 0). Chi phí tân trang lại sau khi trả tính cho lần bán sau, không làm đổi lãi của lần bán cũ.

### 11.6 Báo cáo — menu **Báo cáo** (chỉ Chủ)

- Tháng này so với tháng trước: doanh thu máy, **lãi gộp** (giá bán − giá nhập − chi phí tân trang của đúng lần nhập đó), số máy bán, doanh thu + **lãi phụ kiện** (giá bán − giá của đúng lô đã lấy hàng). Lãi gộp gồm cả lãi phụ kiện.
- Kho hiện tại: số máy, **tiền vốn đang nằm trong kho**, vốn phụ kiện trong kho, giá trị niêm yết, **máy tồn quá N ngày** (N đặt trong Cài đặt).
- Doanh thu và giá vốn máy là **số thuần** (đã trừ máy khách trả trong tháng); thẻ "Doanh thu máy" ghi rõ "Đã trừ N máy khách trả". Tháng có nhiều máy trả có thể lãi thấp, thậm chí âm.
- Bảng 12 tháng (có cột **Máy trả**); bấm vào tháng để xem **lãi từng máy** (máy lỗ hiện trên cùng; máy khách trả sau đó có nhãn ngày trả) và danh sách **Khách trả trong tháng**.
- **Tải sổ doanh thu (CSV)** — mở được bằng Excel, đúng dấu tiếng Việt. Tháng tính theo giờ Việt Nam, theo ngày hoàn tất đơn. Cột của sổ giữ như cũ (chờ kế toán xác nhận mẫu). Máy khách trả là một **dòng âm** ở ngày trả: cùng mã đơn gốc, cột Kênh ghi **Trả hàng**, SL −1, thành tiền âm (cột ngày khi đó là ngày trả) — cộng cột thành tiền ra đúng doanh thu thuần trên trang.
- Phụ kiện bán từ **lô tồn đầu kỳ chưa có giá** hiện riêng là "chưa có giá vốn" và không tính vào lãi; trang Báo cáo có cảnh báo kèm link sang Catalog để nhập giá. Nhập giá xong thì lãi các tháng đã bán từ lô đó **được tính lại**.

### 11.7 Việc khác

| Việc | Ở đâu |
| --- | --- |
| Đổi giá máy đang bán (chỉ Chủ) | Kho → chọn máy → **Giá bán mới** |
| Xem giấy tờ người bán (chỉ Chủ) | Kho → chọn máy → **Xem giấy tờ** (link tự hết hạn sau 5 phút) |
| Thêm model / biến thể, giá tham chiếu thu, giá máy mới | **Catalog** → **Thêm model** / **Thêm biến thể** |
| Ngừng bán một model | Catalog → **Ẩn** (không xóa được khi đã có máy hoặc đơn) |
| Nhập phụ kiện | Catalog → model phụ kiện → **Nhập lô**: số lượng (tối đa 100.000) + **giá nhập mỗi cái** (bắt buộc) + ghi chú. Giá lô **không sửa được** sau khi lưu — nhập sai thì xuất bớt lô đó (lý do "nhập sai") rồi nhập lại |
| Xuất bớt phụ kiện (hỏng, mất, kiểm kê lệch) | Catalog → **Xuất bớt**: số lượng + lý do (bắt buộc); trừ vào lô cũ nhất trước. Bán thì dùng màn Bán hàng |
| Nhập giá cho tồn phụ kiện đầu kỳ | Catalog → dòng **Tồn đầu kỳ · Chưa có giá vốn** → **Giá vốn mỗi cái** → Lưu (chỉ một lần) |
| Thông tin shop trên website, chính sách bảo hành / đổi trả | **Cài đặt** |
| Thời hạn lưu thông tin người bán (mặc định 24 tháng) | **Cài đặt** → hết hạn thì hệ thống tự xóa ảnh giấy tờ, tên, SĐT người bán (giữ ngày nhập, giá cho sổ sách); trang máy ghi "Đã xóa theo thời hạn lưu" |
| Chia sẻ máy lên Facebook / Zalo | Website → trang máy → **Chia sẻ** (điện thoại mở bảng chia sẻ của máy; máy tính có nút Facebook và **Chép link** để dán vào Zalo). Link hiện ảnh ghép có tên máy, hạng, giá |
| Thêm, khóa nhân viên, đổi mật khẩu nhân viên | **Nhân viên** (không khóa / đổi mật khẩu được tài khoản chủ khác) |

## 12. Sự cố thường gặp

| Tình huống | Cách xử lý |
| --- | --- |
| **Quên mật khẩu chủ shop** | Người có quyền truy cập máy chủ chạy `pnpm user:reset-password <số-điện-thoại>` trong thư mục `client/`; mật khẩu mới được hỏi khi chạy (không hiện ký tự). Lệnh này cũng **gỡ khóa đăng nhập sai** |
| **Bị báo "Đăng nhập sai quá nhiều lần"** | Sai 5 lần trong 15 phút từ cùng mạng (hoặc 30 lần từ mọi nơi) thì bị khóa 15 phút. Đợi 15 phút, đăng nhập từ mạng khác, hoặc dùng lệnh đặt lại mật khẩu ở trên |
| **Nhân viên nghỉ việc** | Nhân viên → **Khóa**: mọi phiên đăng nhập của người đó bị thu hồi ngay |
| **Báo "Máy vừa được người khác cập nhật"** | Hai người cùng thao tác một máy; tải lại trang và làm lại |
| **Website chưa hiện máy vừa lên kệ** | Tải lại trang; nếu vẫn chưa có, kiểm tra máy đã có giá bán và đang ở trạng thái Đang bán |
| **Khách nói đã chuyển khoản nhưng đơn vẫn "Chưa thanh toán"** | Kiểm tra app ngân hàng theo **mã đơn** (nội dung chuyển khoản), rồi bấm **Đã nhận tiền** |
| **Quét IMEI báo "Máy đang được giữ cho khách đặt online"** | Mở **Đơn hàng**, tìm đơn của máy đó: hoàn tất đơn, hoặc hủy đơn rồi bán tại quầy |
| **Khách báo "Bạn đặt quá nhiều lần"** | Mỗi mạng tối đa 10 đơn/giờ, mỗi SĐT tối đa 2 đơn chờ — nhận đơn qua điện thoại và bán tại quầy |
| **Cài đặt lần đầu trên máy chủ thật** | Bắt buộc đặt `SEED_OWNER_PHONE` và `SEED_OWNER_PASSWORD` (≥ 10 ký tự) trước `pnpm db:seed`; seed sẽ dừng nếu thiếu. **Không dùng** tài khoản dev `0900000000` |

## 13. Những gì chưa có

Để tránh hiểu nhầm khi dùng thử:

- **Chưa deploy** bản chạy thật: các bước ở [`docs/DEPLOY.md`](DEPLOY.md); thông tin tài khoản hosting/R2/ngân hàng do chủ shop tự nhập vào biến môi trường của nền tảng và trang Cài đặt. **Sao lưu tự động** dựa vào PITR của dịch vụ Postgres — chưa diễn tập khôi phục.
- Trên gói Vercel miễn phí, việc dọn dẹp tự động chạy **mỗi ngày một lần** (03:00): đơn quá hạn giữ có thể vẫn hiện "Chờ xác nhận" tới lúc đó, nhưng máy đã bán/đặt được cho người khác ngay khi hết hạn.
- Ảnh chụp **trước** khi có tính năng ảnh thu nhỏ vẫn hiện bình thường nhưng tải bản lớn; kiểm định lại máy sẽ có bản nhỏ.
- **Chưa có:** hoàn tiền một phần; khách trả lại phụ kiện (chưa có luồng trả phụ kiện — dùng Nhập lô nếu nhận lại hàng còn bán được).
- Trả máy luôn đảo **đủ** giá bán (chưa có hoàn tiền một phần).
