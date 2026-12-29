import { UnauthorizedException } from '@nestjs/common';

jest.mock('jwks-rsa', () => ({
  passportJwtSecret: jest.fn(() => 'test-secret-provider'),
}));

import { JwtStrategy } from './jwt.strategy';
import { SecretManagerService } from '../shared/services/secret-manager.service';
import { PrismaService } from '../shared/services/prisma.service';

function createStrategy() {
  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
  };
  const secretManager = {
    get: jest.fn().mockReturnValue('https://example.supabase.co'),
  };

  const strategy = new JwtStrategy(
    secretManager as unknown as SecretManagerService,
    prisma as unknown as PrismaService,
  );

  return { strategy, prisma, secretManager };
}

describe('JwtStrategy', () => {
  it('uses the role stored in the application database', async () => {
    const { strategy, prisma } = createStrategy();
    prisma.user.findUnique.mockResolvedValue({
      id: 'db-user-1',
      email: 'admin@example.cl',
      role: 'ADMIN',
    });

    const result = await strategy.validate({
      sub: 'supabase-user-1',
      email: 'jwt@example.cl',
      user_metadata: { role: 'PATIENT' },
    });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { authId: 'supabase-user-1' },
      select: { id: true, email: true, role: true },
    });
    expect(result).toEqual({
      userId: 'supabase-user-1',
      dbUserId: 'db-user-1',
      email: 'admin@example.cl',
      role: 'ADMIN',
    });
  });

  it('defaults to PATIENT when the Supabase user has no local record', async () => {
    const { strategy, prisma } = createStrategy();
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await strategy.validate({
      sub: 'supabase-user-2',
      email: 'paciente@example.cl',
      user_metadata: { role: 'ADMIN' },
    });

    expect(result).toEqual({
      userId: 'supabase-user-2',
      dbUserId: null,
      email: 'paciente@example.cl',
      role: 'PATIENT',
    });
  });

  it('rejects tokens without a subject', async () => {
    const { strategy, prisma } = createStrategy();

    await expect(strategy.validate({})).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
