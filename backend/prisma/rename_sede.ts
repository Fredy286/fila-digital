import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  await prisma.sede.updateMany({
    where: { OR: [{ nombre: { contains: "Famisanar" } }, { nombre: "Sede Principal" }] },
    data: { nombre: "Clínica Piedecuesta" },
  });
  console.log("Sede renombrada a: Clínica Piedecuesta");
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
