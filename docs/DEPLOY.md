# Triển khai bản nháp (staging) và production

Tài liệu này mô tả cách đưa MuaDoCongNgheCu lên mạng với **Vercel + PostgreSQL managed + Cloudflare R2**.
Mọi khóa bí mật (mật khẩu DB, khóa R2, `CRON_SECRET`, mật khẩu chủ shop) **chỉ nhập trong trang cấu hình
biến môi trường của nền tảng** — không commit vào repo, không gửi qua chat.

## 1. Chuẩn bị

| Dịch vụ | Dùng để | Yêu cầu |
|---|---|---|
| PostgreSQL 16/17 managed (Neon, Supabase, Railway…) | Dữ liệu | Có **PITR / backup tự động**; bật extension `unaccent` (migration tự `CREATE EXTENSION IF NOT EXISTS`, cần quyền) |
| Cloudflare R2 | Ảnh máy (bucket công khai) + giấy tờ người bán (bucket riêng tư) | 2 bucket; API token quyền Object Read & Write; domain công khai cho bucket ảnh |
| Vercel | Chạy Next.js | Root Directory = `client` |

## 2. Biến môi trường (Vercel → Project → Settings → Environment Variables)

| Biến | Ví dụ / ghi chú |
|---|---|
| `DATABASE_URL` | Chuỗi kết nối Postgres (dạng pooled nếu nhà cung cấp có) |
| `SITE_URL` | `https://<tên miền>` — bắt buộc https (sitemap, canonical, HSTS) |
| `S3_ENDPOINT` | `https://<account_id>.r2.cloudflarestorage.com` |
| `S3_REGION` | `auto` |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Khóa API R2 |
| `S3_PUBLIC_BUCKET`, `S3_PRIVATE_BUCKET` | Tên 2 bucket |
| `S3_PUBLIC_BASE_URL` | Domain công khai của bucket ảnh, vd `https://img.<tên miền>` |
| `S3_FORCE_PATH_STYLE` | `false` với R2 |
| `S3_CORS_ORIGINS` | `https://<tên miền>` (dùng cho bước `storage:init`) |
| `CRON_SECRET` | Chuỗi ngẫu nhiên ≥ 16 ký tự: `openssl rand -hex 32` |

Khi khởi động, `src/instrumentation.ts` kiểm tra các biến trên (`src/server/env.ts`): thiếu biến bắt buộc ở production
thì server **dừng ngay** và log ghi rõ tên biến thiếu (không bao giờ in giá trị).

**Lưu ý:** CSP được tính lúc build từ `S3_*` (`next.config.ts`) — đổi domain ảnh phải **deploy lại**.

## 3. Lần deploy đầu

1. Tạo DB, bucket, nhập biến môi trường như bảng trên.
2. Deploy trên Vercel. `vercel.json` đặt lệnh build là `pnpm build:deploy` = `prisma migrate deploy` rồi `next build`,
   nên migration chạy trước mỗi bản build. (Trade-off: build cần truy cập DB; đổi lại không bao giờ quên migrate.)
3. Cấu hình CORS cho bucket (từ máy dev, trỏ biến môi trường tới R2):
   `pnpm storage:init`
4. Tạo tài khoản chủ shop (bắt buộc đặt env, seed từ chối mật khẩu mặc định ở production):
   `NODE_ENV=production SEED_OWNER_PHONE=09xxxxxxxx SEED_OWNER_PASSWORD='<mật khẩu mạnh>' pnpm db:seed`
5. Đăng nhập `/admin`, vào **Cài đặt**: tên shop, SĐT/Zalo, địa chỉ, chính sách bảo hành, thời gian giữ máy,
   **tài khoản nhận chuyển khoản (mã BIN + số TK + tên)** để bật mã VietQR.
6. Kiểm tra: `https://<tên miền>/api/health` trả `{"ok":true}`; `curl -I https://<tên miền>` có
   `Content-Security-Policy`, `Strict-Transport-Security`.

## 4. Cron dọn dẹp

`/api/cron/cleanup` (bảo vệ bằng `Authorization: Bearer <CRON_SECRET>`; Vercel Cron tự gửi header này khi có biến
`CRON_SECRET`): hủy đơn online quá hạn giữ, thả máy, xóa phiên hết hạn, xóa nhật ký đăng nhập/giới hạn > 30 ngày; khi có kho ảnh: xóa thông tin người bán quá thời hạn lưu (Cài đặt) và ảnh mồ côi (tải lên nhưng không phiếu nào dùng, cũ hơn 48 giờ). Kết quả trả về JSON có số lượng từng việc để kiểm tra trong log cron.

- `vercel.json` đặt **mỗi ngày 1 lần** (03:00 giờ VN) vì gói Hobby của Vercel chỉ cho cron hằng ngày.
- Gói Pro: đổi `schedule` thành `*/15 * * * *`. Hoặc dùng dịch vụ cron ngoài (cron-job.org…) gọi GET mỗi 15 phút
  với header trên.
- Không có cron hệ thống vẫn đúng: giữ máy hết hạn được xử lý "lười" — máy quá hạn được bán/đặt lại bình thường,
  đơn cũ tự hủy trong cùng giao dịch. Cron chỉ giúp website và danh sách đơn gọn gàng sớm hơn.

## 5. Backup và diễn tập khôi phục

- Bật PITR/backup hằng ngày ở nhà cung cấp Postgres (giữ ≥ 7 ngày).
- **Diễn tập ít nhất một lần trước khi bán thật:** khôi phục bản backup sang một DB mới → trỏ một bản deploy
  preview vào DB đó → đăng nhập, mở một đơn, một máy có ảnh. Ghi lại thời gian khôi phục.
- Ảnh trên R2 không nằm trong backup DB: bật versioning/lifecycle cho bucket nếu nhà cung cấp hỗ trợ.

## 6. Theo dõi

- Log: mỗi lỗi chưa bắt ở server là **một dòng JSON** (`onRequestError` trong `src/instrumentation.ts`) có `digest`
  — khớp với "Mã lỗi" hiện trên trang lỗi người dùng thấy. Tìm theo digest trong Vercel → Logs.
- Uptime: trỏ dịch vụ giám sát vào `/api/health` (503 khi DB không trả lời).

## 7. CI

`.github/workflows/ci.yml`: lint + typecheck + unit test, và test tích hợp DB trên `postgres:17` kèm kho ảnh SeaweedFS
(chạy bằng `docker run`, cùng image với `docker-compose.yml`, qua `.github/actions/start-storage`), và E2E Playwright
trên cùng hạ tầng. Cách đọc báo cáo khi E2E đỏ: `docs/ONBOARDING.md` §5.
