import { PrismaClient } from '@prisma/client';
import { rewardTemplateCatalog } from './reward-template-catalog';

const prisma = new PrismaClient();

async function main() {
  await prisma.$transaction(
    rewardTemplateCatalog.map((template) =>
      prisma.rewardTemplate.upsert({
        where: { id: template.id },
        create: template,
        update: template,
      }),
    ),
  );
  console.log(`Seeded ${rewardTemplateCatalog.length} reward templates.`);
}

main()
  .catch(() => {
    console.error(
      'Failed to seed reward templates. Check the database connection and migration status.',
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
