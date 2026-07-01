import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  await prisma.sede.updateMany({
    where: { nombre: { contains: "Famisanar" } },
    data: { nombre: "Sede Principal" },
  });
  console.log("Sede renombrada a: Sede Principal");
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
