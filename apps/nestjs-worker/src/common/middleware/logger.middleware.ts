import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  private logger = new Logger('HTTP');

  use(request: Request, response: Response, next: NextFunction): void {
    const { method, originalUrl } = request;
    const startTime = Date.now();

    response.on('finish', () => {
      const { statusCode } = response;
      const duration = Date.now() - startTime;

      // Định dạng màu sắc (ANSI escape codes)
      const methodColor = '\x1b[36m'; // Cyan
      const resetColor = '\x1b[0m';

      let statusColor = '\x1b[32m'; // Green cho 2xx, 3xx
      if (statusCode >= 500)
        statusColor = '\x1b[31m'; // Red cho 5xx
      else if (statusCode >= 400) statusColor = '\x1b[33m'; // Yellow cho 4xx

      let durationColor = '\x1b[32m'; // Green nếu phản hồi nhanh
      if (duration > 500)
        durationColor = '\x1b[31m'; // Red nếu quá chậm (>500ms)
      else if (duration > 100) durationColor = '\x1b[33m'; // Yellow nếu hơi chậm (>100ms)

      this.logger.log(
        `${methodColor}[${method}]${resetColor} ${originalUrl} ${statusColor}${statusCode}${resetColor} - ${durationColor}+${duration}ms${resetColor}`,
      );
    });

    next();
  }
}
