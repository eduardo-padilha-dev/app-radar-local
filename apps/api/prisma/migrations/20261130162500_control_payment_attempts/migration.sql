ALTER TYPE "PaymentStatus" ADD VALUE 'REJECTED';

-- Old attempts have no client submission ID and keep their recorded status.
ALTER TABLE "payments" ADD COLUMN "submissionId" UUID;

CREATE UNIQUE INDEX "payments_orderId_submissionId_key"
ON "payments"("orderId", "submissionId");
