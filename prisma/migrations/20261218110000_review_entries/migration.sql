-- CreateTable
CREATE TABLE "review_entries" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "policy_id" TEXT,
    "recipient_id" TEXT,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "attachment" BYTEA,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "review_entries_recipient_id_kind_idx" ON "review_entries"("recipient_id", "kind");

-- CreateIndex
CREATE INDEX "review_entries_kind_id_idx" ON "review_entries"("kind", "id");

-- CreateIndex
CREATE INDEX "review_entries_policy_id_idx" ON "review_entries"("policy_id");

-- CreateIndex
CREATE UNIQUE INDEX "review_entries_user_id_kind_key_key" ON "review_entries"("user_id", "kind", "key");

-- AddForeignKey
ALTER TABLE "review_entries" ADD CONSTRAINT "review_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_entries" ADD CONSTRAINT "review_entries_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("policy_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_entries" ADD CONSTRAINT "review_entries_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "review_entries" ENABLE ROW LEVEL SECURITY;
