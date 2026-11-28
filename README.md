# MuabanDoCongNghe

Nền tảng quản lý & bán đồ công nghệ (mới + cũ) cho cửa hàng 1–2 người.

- [`client/`](client/) — ứng dụng Next.js full-stack (xem `client/README.md`)
- [`docs/ONBOARDING.md`](docs/ONBOARDING.md) — **bắt đầu từ đây**: tài liệu onboard cho dev và chủ shop
- [`docker-compose.yml`](docker-compose.yml) — PostgreSQL (`localhost:5434`) + kho ảnh SeaweedFS (`localhost:8333`) cho dev
- [`docker/postgres-init/`](docker/postgres-init/) — script chạy khi tạo DB lần đầu (extension `unaccent`, DB test)
