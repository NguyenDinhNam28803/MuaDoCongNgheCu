// Mục lục trang Cài đặt: id neo của từng thẻ trong form và nhãn ở cột trái.
export const SECTION_ID = { shop: "cua-hang", warranty: "bao-hanh", online: "online", bank: "vietqr" } as const;

export const SETTINGS_SECTIONS = [
  { id: SECTION_ID.shop, label: "Thông tin cửa hàng" },
  { id: SECTION_ID.warranty, label: "Bảo hành & đổi trả" },
  { id: SECTION_ID.online, label: "Bán hàng online" },
  { id: SECTION_ID.bank, label: "Chuyển khoản VietQR" },
] as const;
