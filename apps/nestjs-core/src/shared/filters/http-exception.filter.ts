import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { ERROR_MESSAGES } from '../constants/error-messages.constant';

@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly configService: ConfigService) {}

  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status = exception.getStatus();

    const exceptionResponse = exception.getResponse() as any;

    // Lấy thông báo mặc định từ exception nếu chưa được dịch
    const originalMessage =
      typeof exceptionResponse === 'string'
        ? exceptionResponse
        : exceptionResponse.message || exception.message;

    const env = this.configService.get<string>('NODE_ENV', 'development');
    const isDev = env === 'development' || env === 'dev';

    // Lấy thông báo đã được dịch nếu chuỗi gốc khớp với một mã lỗi (error code)
    let translatedMessage = originalMessage;

    // Kiểm tra nếu thông báo là một mảng (ví dụ: lỗi từ class-validator)
    if (Array.isArray(originalMessage)) {
      // Đối với lỗi validation, tạm thời giữ nguyên, có thể hỗ trợ dịch sau
      translatedMessage = originalMessage;
    } else if (typeof originalMessage === 'string') {
      const messageDict = isDev ? ERROR_MESSAGES.DEV : ERROR_MESSAGES.PROD;
      if (messageDict[originalMessage]) {
        translatedMessage = messageDict[originalMessage];
      }
    }

    if (isDev) {
      this.logger.error(
        `[${request.method}] ${request.url} - ${status} - ${JSON.stringify(originalMessage)}`,
        exception.stack,
      );
    }

    const retryAfterSeconds = exceptionResponse.retryAfterSeconds;
    const retryable =
      (status === 429 || status === 503) &&
      Number.isSafeInteger(retryAfterSeconds) &&
      retryAfterSeconds > 0;
    if (retryable) response.setHeader('Retry-After', String(retryAfterSeconds));

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      message: translatedMessage,
      error: exceptionResponse.error || exception.name,
      ...(retryable ? { retryAfterSeconds } : {}),
    });
  }
}
