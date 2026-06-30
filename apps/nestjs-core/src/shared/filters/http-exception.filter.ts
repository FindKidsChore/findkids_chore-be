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

    // Default message from exception if not translated
    const originalMessage =
      typeof exceptionResponse === 'string'
        ? exceptionResponse
        : exceptionResponse.message || exception.message;

    const env = this.configService.get<string>('NODE_ENV', 'development');
    const isDev = env === 'development' || env === 'dev';

    // Retrieve translated message if the original message matches a known constant key
    let translatedMessage = originalMessage;

    // Check if the message is an array (e.g. from class-validator)
    if (Array.isArray(originalMessage)) {
      // For validation errors, we might keep them as is for now, or translate later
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

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      message: translatedMessage,
      error: exceptionResponse.error || exception.name,
    });
  }
}
