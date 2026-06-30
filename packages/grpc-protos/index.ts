import { join } from 'path';

// Trả về đường dẫn tuyệt đối đến thư mục chứa các file .proto
// Giúp NestJS có thể đọc trực tiếp file .proto bằng @grpc/proto-loader
export const AI_PROTO_PATH = join(__dirname, '../src/ai.proto');
export const AI_PACKAGE_NAME = 'ai';
