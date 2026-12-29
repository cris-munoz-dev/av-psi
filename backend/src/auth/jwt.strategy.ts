import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { passportJwtSecret } from 'jwks-rsa';
import type { Role } from '@prisma/client';
import { SecretManagerService } from '../shared/services/secret-manager.service';
import { PrismaService } from '../shared/services/prisma.service';

export interface AuthenticatedUser {
  userId: string;
  dbUserId: string | null;
  email: string | null;
  role: Role;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    secretManager: SecretManagerService,
    private readonly prisma: PrismaService,
  ) {
    const supabaseUrl = secretManager.get('SUPABASE_URL');

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 5,
        jwksUri: `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
      }),
      algorithms: ['ES256', 'HS256'],
    });
  }

  async validate(
    payload: Record<string, unknown> & {
      sub?: string;
      email?: string;
    },
  ): Promise<AuthenticatedUser> {
    if (!payload?.sub) {
      throw new UnauthorizedException('El token no contiene un usuario válido');
    }

    const user = await this.prisma.user.findUnique({
      where: { authId: payload.sub },
      select: { id: true, email: true, role: true },
    });

    return {
      userId: payload.sub,
      dbUserId: user?.id ?? null,
      email: user?.email ?? payload.email ?? null,
      // The application database is the source of truth for roles.
      // Authenticated Supabase users without a local record can only act as
      // PATIENT, which allows them to create their own profile.
      role: user?.role ?? 'PATIENT',
    };
  }
}
