-- Project sederhana (jasa singkat/ritel): tanpa Gantt dan Kurva S
ALTER TABLE "Project" ADD COLUMN "simpleTracking" BOOLEAN NOT NULL DEFAULT false;
