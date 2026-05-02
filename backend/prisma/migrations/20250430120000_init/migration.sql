-- CreateEnum
CREATE TYPE "WorkItemStatus" AS ENUM ('OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED');

-- CreateTable
CREATE TABLE "work_items" (
    "id" TEXT NOT NULL,
    "component_id" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" "WorkItemStatus" NOT NULL DEFAULT 'OPEN',
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3),
    "mttr_seconds" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rcas" (
    "id" TEXT NOT NULL,
    "work_item_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "fix_applied" TEXT NOT NULL,
    "prevention_steps" TEXT NOT NULL,
    "incident_start" TIMESTAMP(3) NOT NULL,
    "incident_end" TIMESTAMP(3) NOT NULL,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rcas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_items_component_id_idx" ON "work_items"("component_id");

-- CreateIndex
CREATE INDEX "work_items_status_severity_idx" ON "work_items"("status", "severity");

-- CreateIndex
CREATE UNIQUE INDEX "rcas_work_item_id_key" ON "rcas"("work_item_id");

-- AddForeignKey
ALTER TABLE "rcas" ADD CONSTRAINT "rcas_work_item_id_fkey" FOREIGN KEY ("work_item_id") REFERENCES "work_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
