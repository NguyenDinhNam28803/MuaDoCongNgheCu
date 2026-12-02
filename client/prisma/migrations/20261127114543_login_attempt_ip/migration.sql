-- AlterTable
ALTER TABLE "LoginAttempt" ADD COLUMN     "ip" TEXT;

-- CreateIndex
CREATE INDEX "LoginAttempt_phone_ip_createdAt_idx" ON "LoginAttempt"("phone", "ip", "createdAt");
