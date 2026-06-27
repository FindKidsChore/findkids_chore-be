import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../common/prisma/prisma.service';
import * as bcrypt from 'bcrypt';
import { OAuth2Client } from 'google-auth-library';
import { Role } from '@prisma/client';
import { randomBytes } from 'crypto';

@Injectable()
export class AuthService {
  private googleClient: OAuth2Client;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {
    this.googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
  }

  private generateJoinCode(): string {
    return randomBytes(3).toString('hex').toUpperCase(); // 6 chars
  }

  private generateTempCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString(); // 6 digit PIN
  }

  // --- LOCAL REGISTRATION / LOGIN --- //

  async registerLocal(dto: any) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new BadRequestException('Email already in use');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);
    const joinCode = this.generateJoinCode();

    const family = await this.prisma.family.create({
      data: {
        name: dto.familyName || 'My Family',
        joinCode,
      },
    });

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        password: hashedPassword,
        name: dto.name,
        role: Role.PARENT,
        familyId: family.id,
      },
    });

    const payload = { sub: user.id, familyId: user.familyId };
    return {
      access_token: this.jwtService.sign(payload),
      user,
    };
  }

  async loginLocal(dto: any) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || !user.password) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(dto.password, user.password);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const payload = { sub: user.id, familyId: user.familyId };
    return {
      access_token: this.jwtService.sign(payload),
      user,
    };
  }

  // --- GOOGLE AUTH --- //

  async loginGoogle(token: string) {
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: token,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      const email = payload?.email;
      const googleId = payload?.sub;
      const name = payload?.name || 'Google User';
      const avatarUrl = payload?.picture;

      if (!email || !googleId) {
        throw new BadRequestException('Invalid Google Token payload');
      }

      let user = await this.prisma.user.findFirst({
        where: { OR: [{ googleId }, { email }] },
      });

      if (!user) {
        // Create new family and user
        const joinCode = this.generateJoinCode();
        const family = await this.prisma.family.create({
          data: { name: 'My Family', joinCode },
        });

        user = await this.prisma.user.create({
          data: {
            email,
            googleId,
            name,
            avatarUrl,
            role: Role.PARENT,
            familyId: family.id,
          },
        });
      } else if (!user.googleId) {
        // Link googleId to existing email account
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: { googleId },
        });
      }

      const jwtPayload = { sub: user.id, familyId: user.familyId };
      return {
        access_token: this.jwtService.sign(jwtPayload),
        user,
      };
    } catch {
      throw new UnauthorizedException('Invalid Google Token');
    }
  }

  // --- LOGIN CODE (FOR ALL FAMILY MEMBERS) --- //

  async generateLoginCode(targetUserId: string, requesterFamilyId: string) {
    // Verify target user is in the same family
    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
    });

    if (!targetUser || targetUser.familyId !== requesterFamilyId) {
      throw new BadRequestException('User not found in your family');
    }

    const code = this.generateTempCode();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // 24 hours validity

    const loginCode = await this.prisma.loginCode.upsert({
      where: { userId: targetUserId },
      update: { code, expiresAt },
      create: { code, userId: targetUserId, expiresAt },
    });

    return { code: loginCode.code, expiresAt: loginCode.expiresAt };
  }

  async loginWithCode(code: string) {
    const loginCode = await this.prisma.loginCode.findUnique({
      where: { code },
      include: { user: true },
    });

    if (!loginCode) {
      throw new UnauthorizedException('Invalid code');
    }

    if (loginCode.expiresAt < new Date()) {
      // Clean up expired code optionally
      await this.prisma.loginCode.delete({ where: { id: loginCode.id } });
      throw new UnauthorizedException('Code expired');
    }

    // Code is valid, issue token
    const user = loginCode.user;
    const payload = { sub: user.id, familyId: user.familyId };

    // Optionally delete code after use for security, but the user requirement implies it can be used within 24h
    // We'll keep it active until expiration, or you can delete it if it's meant to be one-time use.

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password, ...userWithoutPassword } = user;

    return {
      access_token: this.jwtService.sign(payload),
      user: userWithoutPassword,
    };
  }

  // --- SLIDING SESSION (SILENT RENEWAL) --- //

  renewTokenIfNeeded(token: string): string | null {
    try {
      const decoded = this.jwtService.decode(token);
      if (!decoded || !decoded.exp) {
        return null;
      }

      const expTime = decoded.exp * 1000;
      const now = Date.now();
      const timeLeft = expTime - now;

      // Threshold: 1 day (24 hours) in milliseconds
      const threshold = 24 * 60 * 60 * 1000;

      // If token is valid but expires in less than Threshold, generate a new one
      if (timeLeft > 0 && timeLeft < threshold) {
        const newPayload = { sub: decoded.sub, familyId: decoded.familyId };
        return this.jwtService.sign(newPayload);
      }
      return null;
    } catch {
      return null;
    }
  }
}
