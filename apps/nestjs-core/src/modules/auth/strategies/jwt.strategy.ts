import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { RedisService } from '../../../shared/redis/redis.service';
import type { Request } from 'express';
import * as jwt from 'jsonwebtoken';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
  ) {
    super({
      // 1. Trích xuất Token từ Header Bearer
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      // 2. Không bỏ qua lỗi hết hạn Token (bắt buộc check)
      ignoreExpiration: false,
      // 3. Chỉ chấp nhận thuật toán bất đối xứng RS256
      algorithms: ['RS256'],
      // 4. Khai báo secretOrKeyProvider để lấy Khóa Công Khai (Public Key) động theo từng Token/Session.
      secretOrKeyProvider: (
        request: Request,
        rawJwtToken: string,
        done: (err: any, secretOrKey?: string | Buffer) => void,
      ) => {
        try {
          // Bóc tách nội dung Token (không Verify chữ ký lúc này) để lấy userId (sub) và sessionId (sid)
          const decoded = jwt.decode(rawJwtToken) as jwt.JwtPayload;
          if (!decoded || !decoded.sub) {
            return done(new UnauthorizedException('Invalid token payload'));
          }

          // Lấy Public Key của phiên làm việc hiện tại từ Redis
          const redisKey = decoded.sid
            ? `jwt:public_key:${decoded.sub}:${decoded.sid}`
            : `jwt:public_key:${decoded.sub}`;

          redisService
            .get(redisKey)
            .then((publicKey) => {
              if (!publicKey) {
                return done(
                  new UnauthorizedException('Session expired or key not found'),
                );
              }
              // Trả về Public Key để Passport tiến hành Verify chữ ký RS256
              done(null, publicKey);
            })
            .catch((error) => {
              done(error);
            });
        } catch (error) {
          done(error);
        }
      },
      // Cho phép truyền request vào callback `validate` bên dưới
      passReqToCallback: true,
    });
  }

  /**
   * Hàm này chỉ chạy SAU KHI Token đã được Passport Verify chữ ký thành công
   * và chưa bị hết hạn (exp).
   */
  async validate(req: Request, payload: any) {
    const authHeader = req.headers.authorization;
    const token = authHeader?.split(' ')[1];

    // Kiểm tra Token có nằm trong danh sách đen (Blacklist - Logout) hay không
    if (token) {
      const isBlacklisted = await this.redisService.get(`blacklist:${token}`);
      if (isBlacklisted) {
        throw new UnauthorizedException('Token has been revoked/logged out');
      }
    }

    // Lấy thông tin user hiện tại từ Database
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user) {
      throw new UnauthorizedException();
    }

    // Xóa password trước khi gán vào request context (req.user)
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password, ...result } = user;

    // Trả về đối tượng user đã làm sạch kèm theo sessionId
    return {
      ...result,
      sessionId: payload.sid || null,
    };
  }
}
