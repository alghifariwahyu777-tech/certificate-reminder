-- Template berkas yang diunggah Admin pusat (template RAB)
CREATE TABLE "FileTemplate" (
    "key" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedBy" TEXT,
    CONSTRAINT "FileTemplate_pkey" PRIMARY KEY ("key")
);
