import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const sedeId = "cmqctdhyu0000jii33tptjf18";
  await prisma.configuracionSede.updateMany({
    where: { sede_id: sedeId, clave: "dias_atencion" },
    data: { valor: JSON.stringify(["lunes","martes","miercoles","jueves","viernes","sabado","domingo"]) },
  });
  await prisma.configuracionSede.updateMany({
    where: { sede_id: sedeId, clave: "horario_apertura" },
    data: { valor: "00:00" },
  });
  await prisma.configuracionSede.updateMany({
    where: { sede_id: sedeId, clave: "horario_cierre" },
    data: { valor: "23:59" },
  });
  console.log("Horario actualizado: 00:00 - 23:59, todos los días");
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
