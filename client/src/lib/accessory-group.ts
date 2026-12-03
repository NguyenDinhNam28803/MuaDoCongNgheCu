// Nhóm phụ kiện suy ra từ tên (catalog chưa có trường nhóm). Xét theo thứ tự: bảo vệ → sạc → âm thanh → khác.

export const ACCESSORY_GROUPS = ["protect", "charge", "audio", "other"] as const;
export type AccessoryGroup = (typeof ACCESSORY_GROUPS)[number];

export const ACCESSORY_GROUP_LABEL: Record<AccessoryGroup, string> = {
  charge: "Sạc & cáp",
  protect: "Ốp & cường lực",
  audio: "Tai nghe & loa",
  other: "Khác",
};

const KEYWORDS: [Exclude<AccessoryGroup, "other">, string[]][] = [
  ["protect", ["op", "cuong luc", "dan", "bao da", "kinh"]],
  ["charge", ["sac", "cap", "cu sac", "adapter", "pin du phong", "usb"]],
  ["audio", ["tai nghe", "loa", "airpods", "buds"]],
];

/** Chữ thường, bỏ dấu, chỉ giữ chữ số cách nhau một khoảng trắng, có khoảng trắng hai đầu để khớp trọn từ. */
function words(s: string): string {
  const plain = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return ` ${plain} `;
}

export function accessoryGroup(name: string): AccessoryGroup {
  const w = words(name);
  for (const [group, keys] of KEYWORDS) if (keys.some((k) => w.includes(` ${k} `))) return group;
  return "other";
}

export function parseGroup(v: unknown): AccessoryGroup | undefined {
  return typeof v === "string" && (ACCESSORY_GROUPS as readonly string[]).includes(v) ? (v as AccessoryGroup) : undefined;
}
