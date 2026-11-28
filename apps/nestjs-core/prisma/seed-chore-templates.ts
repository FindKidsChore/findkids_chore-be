import { PrismaClient } from '@prisma/client';
import { choreTemplateCatalog } from './chore-template-catalog';

const prisma = new PrismaClient();

async function main() {
  await prisma.$transaction(
    choreTemplateCatalog.map(({ aiChoreType, ...item }) =>
      prisma.taskTemplate.upsert({
        where: { id: item.id },
        create: { ...item, aiChoreType: aiChoreType ?? null },
        update: { ...item, aiChoreType: aiChoreType ?? null },
      }),
    ),
  );
  console.log(`Seeded ${choreTemplateCatalog.length} chore templates.`);
}

main()
  .catch(() => {
    console.error(
      'Failed to seed chore templates. Check the database connection and migration status.',
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
