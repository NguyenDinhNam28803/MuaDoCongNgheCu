// Vòng đời trong kho (DeviceCycle). Vòng 1 do trigger DB tạo khi thêm Device; mỗi máy luôn có đúng một vòng
// đang mở (partial unique index). Module này mở vòng mới khi mua lại và tìm vòng hiện tại để gắn chi phí.
import type { Db } from "../db";
import type { Tx } from "./service";

/** Id vòng đang mở của máy. Không có nghĩa là dữ liệu hỏng (vi phạm bất biến) → ném lỗi thường. */
export async function openCycleId(tx: Tx | Db, deviceId: string): Promise<string> {
  const cycle = await tx.deviceCycle.findFirst({
    where: { deviceId, endedAt: null },
    select: { id: true },
  });
  if (!cycle) throw new Error(`Máy ${deviceId} không có vòng đời đang mở`);
  return cycle.id;
}

/**
 * Máy đã bán được nhập lại: đóng vòng hiện tại, mở vòng mới với phiếu nhập + giá vốn mới.
 * Phải chạy trong cùng giao dịch với việc chuyển SOLD → INTAKE.
 */
export async function startNewCycle(
  tx: Tx,
  input: { deviceId: string; acquisitionId: string; costPrice: bigint; now: Date },
): Promise<{ cycleId: string; seq: number }> {
  const current = await tx.deviceCycle.findFirst({
    where: { deviceId: input.deviceId, endedAt: null },
    select: { id: true, seq: true },
  });
  if (!current) throw new Error(`Máy ${input.deviceId} không có vòng đời đang mở`);

  await tx.deviceCycle.update({ where: { id: current.id }, data: { endedAt: input.now } });
  const created = await tx.deviceCycle.create({
    data: {
      deviceId: input.deviceId,
      seq: current.seq + 1,
      acquisitionId: input.acquisitionId,
      costPrice: input.costPrice,
      startedAt: input.now,
    },
    select: { id: true, seq: true },
  });
  return { cycleId: created.id, seq: created.seq };
}
