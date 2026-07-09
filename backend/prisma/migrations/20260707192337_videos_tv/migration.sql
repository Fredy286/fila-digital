-- CreateTable
CREATE TABLE "VideoTV" (
    "id" TEXT NOT NULL,
    "sede_id" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "archivo" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamano" INTEGER NOT NULL,
    "creado_por" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VideoTV_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VideoTV_archivo_key" ON "VideoTV"("archivo");

-- CreateIndex
CREATE INDEX "VideoTV_sede_id_idx" ON "VideoTV"("sede_id");

-- AddForeignKey
ALTER TABLE "VideoTV" ADD CONSTRAINT "VideoTV_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "Sede"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoTV" ADD CONSTRAINT "VideoTV_creado_por_fkey" FOREIGN KEY ("creado_por") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
