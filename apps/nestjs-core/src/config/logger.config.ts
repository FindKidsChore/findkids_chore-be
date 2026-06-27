import { WinstonModuleOptions } from 'nest-winston';
import * as winston from 'winston';
import * as DailyRotateFile from 'winston-daily-rotate-file';
// @ts-expect-error DailyRotateFile might not have default exported based on the node env
const DailyRotateFileTransport = DailyRotateFile.default || DailyRotateFile;

// Định dạng log trên console cho dễ nhìn trong quá trình phát triển
const consoleFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.colorize(),
  winston.format.printf(({ timestamp, level, message, context, ...meta }) => {
    const contextStr = context
      ? `[${typeof context === 'object' ? JSON.stringify(context) : String(context as any)}] `
      : '';
    return `${String(timestamp)} [${String(level)}] ${contextStr}${String(message)} ${
      Object.keys(meta).length ? JSON.stringify(meta) : ''
    }`;
  }),
);

// Định dạng log file dưới dạng JSON chuẩn
const fileFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.json(),
);

const isProduction = process.env.NODE_ENV === 'production';
const defaultLogLevel = isProduction ? 'info' : 'debug';

export const winstonConfig: WinstonModuleOptions = {
  // Cấu hình level chung
  level: defaultLogLevel,
  transports: [
    // 1. Log ra console
    new winston.transports.Console({
      format: consoleFormat,
    }),

    // 2. Log lỗi (error) vào file xoay vòng, giới hạn 10MB
    new DailyRotateFileTransport({
      filename: 'logs/error-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '10m', // Giới hạn 10MB theo yêu cầu
      maxFiles: '14d', // Giữ file trong 14 ngày
      level: 'error',
      format: fileFormat,
    }),

    // 3. Log tất cả các level vào file xoay vòng, giới hạn 10MB
    new DailyRotateFileTransport({
      filename: 'logs/combined-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxSize: '10m', // Giới hạn 10MB theo yêu cầu
      maxFiles: '14d',
      format: fileFormat,
    }),
  ],
};
