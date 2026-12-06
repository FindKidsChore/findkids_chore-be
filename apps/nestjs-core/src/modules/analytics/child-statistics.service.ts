import { Injectable, NotFoundException } from '@nestjs/common';
import { ChoreStatus, Prisma, Role, TransactionType } from '@prisma/client';
import type { ChildStatistics, ChildStatisticsQuery } from '@findkids/ts-types';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { familyTimeZone } from '../pet-streak/pet-streak.rules';

const DAY_MS = 86_400_000;
const occurrenceFilter: Prisma.AssignedChoreWhereInput = {
  OR: [
    { baseChoreId: { not: null } },
    { repeatSchedule: { equals: Prisma.AnyNull } },
    { repeatSchedule: { equals: [] } },
  ],
};

function dayInZone(timeZone: string) {
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (date: Date) => formatter.format(date);
}

function startOfDay(day: string, calendarDay: (date: Date) => string) {
  const utc = Date.parse(day);
  let low = utc - DAY_MS;
  let high = utc + DAY_MS;
  // Find the first instant of the local date, including DST changes at midnight.
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (calendarDay(new Date(mid)) < day) low = mid + 1;
    else high = mid;
  }
  return new Date(low);
}

function tally(
  counts: { total: number; completed: number },
  approved: boolean,
) {
  counts.total++;
  if (approved) counts.completed++;
}

@Injectable()
export class ChildStatisticsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Aggregate recorded occurrences by due date and star movements by transaction date. */
  async getSummary(
    familyId: string | undefined,
    kidId: string,
    { from, to }: ChildStatisticsQuery,
  ): Promise<ChildStatistics> {
    if (!familyId) throw new NotFoundException('Child not found');
    const scope = { familyId, kidId };
    const kid = await this.prisma.user.findFirst({
      where: { id: kidId, familyId, role: Role.KID },
      select: { family: { select: { settings: true } } },
    });
    if (!kid) throw new NotFoundException('Child not found');

    const now = new Date();
    const timeZone = familyTimeZone(kid.family?.settings);
    const calendarDay = dayInZone(timeZone);
    const today = calendarDay(now);
    const end = to < today ? to : today;
    const nextDay = new Date(Date.parse(end) + DAY_MS)
      .toISOString()
      .slice(0, 10);
    const dateRange = {
      gte: startOfDay(from, calendarDay),
      lt: startOfDay(nextDay, calendarDay),
    };
    const summary: ChildStatistics['summary'] = {
      total: 0,
      completed: 0,
      missed: 0,
      waitingApproval: 0,
      today: from <= today && today <= to ? { total: 0, completed: 0 } : null,
    };
    const weekdays = Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      total: 0,
      completed: 0,
    }));
    const tasks = new Map<string, ChildStatistics['tasks'][number]>();
    const stars: ChildStatistics['stars'] = {
      earned: 0,
      spent: 0,
      other: [],
      rewards: [],
    };

    const [
      occurrences,
      archived,
      movements,
      firstLive,
      firstArchived,
      firstMovement,
    ] = await this.prisma.$transaction(
      [
        this.prisma.assignedChore.findMany({
          where: { ...scope, ...occurrenceFilter, dueDate: dateRange },
          select: {
            id: true,
            baseChoreId: true,
            title: true,
            imageUrl: true,
            dueDate: true,
            status: true,
          },
          orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
        }),
        this.prisma.archivedChoreOccurrence.findMany({
          where: { ...scope, dueDate: dateRange },
          orderBy: [{ archivedAt: 'desc' }, { id: 'asc' }],
        }),
        this.prisma.transaction.findMany({
          where: {
            familyId,
            userId: kidId,
            createdAt: { ...dateRange, lte: now },
          },
          select: { type: true, amount: true, referenceId: true },
        }),
        this.prisma.assignedChore.findFirst({
          where: {
            ...scope,
            ...occurrenceFilter,
            dueDate: { lt: dateRange.lt },
          },
          orderBy: { dueDate: 'asc' },
          select: { dueDate: true },
        }),
        this.prisma.archivedChoreOccurrence.findFirst({
          where: { ...scope, dueDate: { lt: dateRange.lt } },
          orderBy: { dueDate: 'asc' },
          select: { dueDate: true },
        }),
        this.prisma.transaction.findFirst({
          where: {
            familyId,
            userId: kidId,
            createdAt: { lt: dateRange.lt, lte: now },
          },
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    const seriesIds = [
      ...new Set(
        occurrences.flatMap((item) =>
          item.baseChoreId ? [item.baseChoreId] : [],
        ),
      ),
    ];
    const rewardIds = [
      ...new Set(
        movements.flatMap((item) =>
          item.type === TransactionType.SPEND && item.referenceId
            ? [item.referenceId]
            : [],
        ),
      ),
    ];
    const [templates, rewards] = await Promise.all([
      seriesIds.length
        ? this.prisma.assignedChore.findMany({
            where: { ...scope, id: { in: seriesIds } },
            select: { id: true, imageUrl: true },
          })
        : [],
      rewardIds.length
        ? this.prisma.shopItem.findMany({
            where: {
              id: { in: rewardIds },
              OR: [{ familyId }, { familyId: null }],
            },
            select: { id: true, name: true },
          })
        : [],
    ]);
    const icons = new Map<string, string | null>(
      templates.map(({ id, imageUrl }) => [id, imageUrl] as const),
    );
    const rewardNames = new Map<string, string>(
      rewards.map(({ id, name }) => [id, name] as const),
    );
    const liveDates = new Set<string>();
    const rows = [
      ...occurrences.map((item) => ({
        ...item,
        seriesId: item.baseChoreId ?? item.id,
        archived: false,
      })),
      ...archived.map((item) => ({
        ...item,
        status: ChoreStatus.PENDING,
        archived: true,
      })),
    ];
    for (const row of rows) {
      const day = calendarDay(row.dueDate);
      const key = `${row.seriesId}:${day}`;
      // A replacement occurrence on the same day takes precedence over its old snapshot.
      if (row.archived && liveDates.has(key)) continue;
      liveDates.add(key);

      const approved = row.status === ChoreStatus.APPROVED;
      tally(summary, approved);
      tally(weekdays[new Date(day).getUTCDay()], approved);
      if (row.status === ChoreStatus.WAITING_APPROVAL)
        summary.waitingApproval++;
      if (
        (row.status === ChoreStatus.PENDING ||
          row.status === ChoreStatus.REJECTED) &&
        row.dueDate < now
      ) {
        summary.missed++;
      }
      if (day === today && summary.today) tally(summary.today, approved);
      const task = tasks.get(row.seriesId) ?? {
        id: row.seriesId,
        title: row.title,
        imageUrl: row.imageUrl ?? icons.get(row.seriesId) ?? null,
        total: 0,
        completed: 0,
      };
      tally(task, approved);
      tasks.set(task.id, task);
    }

    const spending = new Map<
      string | null,
      ChildStatistics['stars']['rewards'][number]
    >();
    const other = new Map<'PENALTY' | 'TRANSFER', number>();
    for (const entry of movements) {
      if (entry.type === TransactionType.EARN) {
        stars.earned += entry.amount;
      } else if (entry.type === TransactionType.SPEND) {
        const amount = Math.abs(entry.amount);
        stars.spent += amount;
        const item = spending.get(entry.referenceId) ?? {
          id: entry.referenceId,
          name: entry.referenceId
            ? (rewardNames.get(entry.referenceId) ?? null)
            : null,
          amount: 0,
        };
        item.amount += amount;
        spending.set(entry.referenceId, item);
      } else {
        other.set(entry.type, (other.get(entry.type) ?? 0) + entry.amount);
      }
    }
    stars.other = [...other].map(([type, amount]) => ({ type, amount }));
    stars.rewards = [...spending.values()].sort((a, b) => b.amount - a.amount);
    const [firstRecordedDay] = [
      firstLive?.dueDate,
      firstArchived?.dueDate,
      firstMovement?.createdAt,
    ]
      .flatMap((date) => (date ? [calendarDay(date)] : []))
      .sort();

    return {
      from,
      to: from <= end ? end : null,
      today,
      timeZone,
      firstRecordedDay: firstRecordedDay ?? null,
      summary,
      weekdays,
      tasks: [...tasks.values()],
      stars,
    };
  }
}
