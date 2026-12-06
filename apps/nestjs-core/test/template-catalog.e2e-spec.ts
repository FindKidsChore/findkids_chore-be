import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { choreTemplateCatalog } from '../prisma/chore-template-catalog';
import { rewardTemplateCatalog } from '../prisma/reward-template-catalog';
import { CatalogBootstrapService } from '../src/shared/prisma/catalog-bootstrap.service';
import { PrismaService } from '../src/shared/prisma/prisma.service';

const url = process.env.TEMPLATE_CATALOG_TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;
jest.setTimeout(30_000);

describeWithDatabase('Startup template catalogs — Nest and PostgreSQL', () => {
  let prisma: PrismaClient;
  const apps: INestApplication[] = [];

  const startApp = async () => {
    const fixture = await Test.createTestingModule({
      providers: [
        CatalogBootstrapService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    const app = fixture.createNestApplication({ logger: false });
    apps.push(app);
    await app.init();
    return app;
  };

  const snapshot = async () => ({
    chores: await prisma.taskTemplate.findMany({ orderBy: { id: 'asc' } }),
    rewards: await prisma.rewardTemplate.findMany({ orderBy: { id: 'asc' } }),
  });

  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) ||
      parsed.searchParams.get('schema') !== 'template_catalog_fixture'
    ) {
      throw new Error(
        'Use localhost and schema=template_catalog_fixture for catalog tests.',
      );
    }
    prisma = new PrismaClient({ datasourceUrl: url });
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.$transaction([
      prisma.taskTemplate.deleteMany(),
      prisma.rewardTemplate.deleteMany(),
    ]);
  });

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('seeds an empty database safely when three instances start together', async () => {
    await Promise.all([startApp(), startApp(), startApp()]);

    const { chores, rewards } = await snapshot();
    expect(chores).toHaveLength(choreTemplateCatalog.length);
    expect(rewards).toHaveLength(rewardTemplateCatalog.length);
    for (const item of choreTemplateCatalog) {
      expect(chores.find((row) => row.id === item.id)).toMatchObject({
        ...item,
        aiChoreType: item.aiChoreType ?? null,
      });
    }
    for (const item of rewardTemplateCatalog) {
      expect(rewards.find((row) => row.id === item.id)).toMatchObject(item);
    }
  });

  it('keeps edited values, timestamps and custom rows on subsequent startups', async () => {
    await startApp();
    await prisma.taskTemplate.update({
      where: { id: choreTemplateCatalog[0].id },
      data: { title: 'Edited chore', recommendedStars: 99 },
    });
    await prisma.rewardTemplate.update({
      where: { id: rewardTemplateCatalog[0].id },
      data: { name: 'Edited reward', defaultPoints: 999 },
    });
    await prisma.taskTemplate.create({
      data: {
        id: 'fixture-custom-chore',
        title: 'Custom chore',
        icon: 'fixture',
        recommendedStars: 7,
      },
    });
    await prisma.rewardTemplate.create({
      data: {
        id: 'fixture-custom-reward',
        name: 'Custom reward',
        iconUrl: 'fixture',
        defaultPoints: 9,
      },
    });
    const before = await snapshot();

    await Promise.all([startApp(), startApp()]);

    expect(await snapshot()).toEqual(before);
  });

  it('fills a partial catalog without overwriting existing IDs', async () => {
    await prisma.taskTemplate.create({
      data: { ...choreTemplateCatalog[0], title: 'Keep existing chore' },
    });
    await prisma.rewardTemplate.create({
      data: { ...rewardTemplateCatalog[0], defaultPoints: 123 },
    });

    await startApp();

    const { chores, rewards } = await snapshot();
    expect(chores).toHaveLength(choreTemplateCatalog.length);
    expect(rewards).toHaveLength(rewardTemplateCatalog.length);
    expect(
      chores.find((row) => row.id === choreTemplateCatalog[0].id)?.title,
    ).toBe('Keep existing chore');
    expect(
      rewards.find((row) => row.id === rewardTemplateCatalog[0].id)
        ?.defaultPoints,
    ).toBe(123);
  });

  it('rolls back both catalogs and refuses startup if an insert fails', async () => {
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION template_catalog_fixture.reject_catalog_insert()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'fixture-only seed failure'; END;
      $$
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER reject_catalog_insert BEFORE INSERT
      ON template_catalog_fixture."RewardTemplate" FOR EACH ROW
      EXECUTE FUNCTION template_catalog_fixture.reject_catalog_insert()
    `);
    try {
      await expect(startApp()).rejects.toThrow(
        'Template catalog initialization failed.',
      );
      expect(await prisma.taskTemplate.count()).toBe(0);
      expect(await prisma.rewardTemplate.count()).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe(
        'DROP TRIGGER reject_catalog_insert ON template_catalog_fixture."RewardTemplate"',
      );
      await prisma.$executeRawUnsafe(
        'DROP FUNCTION template_catalog_fixture.reject_catalog_insert()',
      );
    }
  });
});
