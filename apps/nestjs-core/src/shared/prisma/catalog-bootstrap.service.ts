import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ensureTemplateCatalogs } from '../../../prisma/ensure-template-catalogs';
import { PrismaService } from './prisma.service';

@Injectable()
export class CatalogBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CatalogBootstrapService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    try {
      const inserted = await ensureTemplateCatalogs(this.prisma);
      if (inserted.choreTemplates || inserted.rewardTemplates) {
        this.logger.log(
          `Added ${inserted.choreTemplates} chore templates and ${inserted.rewardTemplates} reward templates.`,
        );
      }
    } catch {
      // Avoid leaking connection details or serving an incomplete catalog.
      throw new Error(
        'Template catalog initialization failed. Check database connectivity and schema migrations.',
      );
    }
  }
}
