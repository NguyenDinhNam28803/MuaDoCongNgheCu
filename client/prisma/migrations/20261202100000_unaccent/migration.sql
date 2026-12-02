-- Tìm kiếm không dấu chạy trong DB (src/server/search.ts). Trước đây extension chỉ được tạo trong script init
-- của Docker, nên DB production/managed không có; migration đảm bảo mọi môi trường đều có.
CREATE EXTENSION IF NOT EXISTS unaccent;
