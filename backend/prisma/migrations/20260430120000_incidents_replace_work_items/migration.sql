-- Replace work_items with incidents (Phase 5 schema)

ALTER TABLE "rcas" DROP CONSTRAINT IF EXISTS "rcas_work_item_id_fkey";

DROP TABLE IF EXISTS "rcas";
DROP TABLE IF EXISTS "work_items";

DROP TYPE IF EXISTS "WorkItemStatus";

CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED');

CREATE TABLE "incidents" (
    "id" TEXT NOT NULL,
    "component_id" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3),
    "mttr" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "incidents_component_id_idx" ON "incidents"("component_id");
CREATE INDEX "incidents_status_severity_idx" ON "incidents"("status", "severity");
CREATE INDEX "incidents_component_id_start_time_idx" ON "incidents"("component_id", "start_time");

CREATE TABLE "rcas" (
    "id" TEXT NOT NULL,
    "incident_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "fix_applied" TEXT NOT NULL,
    "prevention_steps" TEXT NOT NULL,
    "incident_start" TIMESTAMP(3) NOT NULL,
    "incident_end" TIMESTAMP(3) NOT NULL,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rcas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "rcas_incident_id_key" ON "rcas"("incident_id");

ALTER TABLE "rcas" ADD CONSTRAINT "rcas_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
