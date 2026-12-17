import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';

@Injectable()
export class ChatThreadGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const threadId = req.params.threadId as string | undefined;
    if (!threadId) return true;
    const user = await this.prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, familyId: true, role: true },
    });
    if (!user?.familyId) throw new ForbiddenException();
    let allowed = threadId === `FAMILY_${user.familyId}`;
    if (!threadId.startsWith('FAMILY_')) {
      const ids = threadId.split('_');
      if (ids.length === 2 && ids[0] !== ids[1] && ids.includes(user.id)) {
        const peerId = ids.find((id) => id !== user.id)!;
        const peer = await this.prisma.user.findFirst({
          where: { id: peerId, familyId: user.familyId },
          select: { id: true },
        });
        allowed = !!peer;
        const historyRead =
          req.method === 'GET' ||
          (req.method === 'PUT' && req.url.split('?')[0].endsWith('/read'));
        if (!peer && historyRead)
          allowed = !!(await this.prisma.profileDeletion.findFirst({
            where: { userId: peerId, familyId: user.familyId },
            select: { id: true },
          }));
      }
    }
    if (
      !allowed ||
      (req.params.messageId &&
        req.url.includes('/promises/') &&
        user.role !== 'PARENT')
    )
      throw new ForbiddenException();
    return true;
  }
}
