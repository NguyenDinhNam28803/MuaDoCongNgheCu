import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/admin/ui";
import { prisma } from "@/server/db";
import { listUsers } from "@/server/users/service";
import { requirePermission } from "@/lib/auth/dal";
import { AddStaffForm } from "./add-staff-form";
import { UserRow } from "./user-row";

export const metadata: Metadata = { title: "Nhân viên" };

const ROLE_LABEL = { OWNER: "Chủ cửa hàng", STAFF: "Nhân viên" } as const;

const STAFF_CAN = ["Xem kho", "Nhập máy", "Kiểm định", "Bán hàng", "Đơn hàng"];
const OWNER_ONLY = ["Giá vốn & lãi", "Thông tin người bán", "Sửa giá", "Báo cáo", "Catalog", "Nhân viên", "Cài đặt"];

export default async function StaffPage() {
  const me = await requirePermission("user.manage");
  const users = await listUsers(prisma);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Quản lý / Nhân viên"
        title="Nhân viên"
        description="Mỗi người đăng nhập bằng số điện thoại riêng. Tài khoản bị khóa không đăng nhập được."
      />

      <div className="flex flex-wrap items-start gap-5">
        <Panel
          title={
            <>
              Tài khoản <span className="font-mono text-[13px] font-medium text-muted-foreground">· {users.length}</span>
            </>
          }
          className="min-w-0 flex-[3_1_560px]"
          bodyClassName="border-t"
        >
          <ul>
            {users.map((u) => (
              <UserRow
                key={u.id}
                id={u.id}
                name={u.name}
                phone={u.phone}
                roleLabel={ROLE_LABEL[u.role]}
                isOwner={u.role === "OWNER"}
                active={u.active}
                isSelf={u.id === me.id}
              />
            ))}
          </ul>
        </Panel>

        <div className="flex min-w-0 flex-[2_1_320px] flex-col gap-4">
          <Panel title="Thêm nhân viên" bodyClassName="px-4 pb-4 md:px-5 md:pb-5">
            <AddStaffForm />
          </Panel>
          <Panel title="Quyền theo vai trò" bodyClassName="flex flex-col gap-3.5 px-4 pb-4 md:px-5 md:pb-5">
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-bold">Nhân viên làm được</span>
              <span className="flex flex-wrap gap-1.5">
                {STAFF_CAN.map((p) => (
                  <span key={p} className="inline-flex min-h-7 items-center rounded-full bg-brand-soft px-2.5 text-xs font-semibold text-brand-ink">
                    {p}
                  </span>
                ))}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-bold">Chỉ chủ cửa hàng</span>
              <span className="flex flex-wrap gap-1.5">
                {OWNER_ONLY.map((p) => (
                  <span key={p} className="inline-flex min-h-7 items-center rounded-full bg-muted px-2.5 text-xs font-semibold">
                    {p}
                  </span>
                ))}
              </span>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
