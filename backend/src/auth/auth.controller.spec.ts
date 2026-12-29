import { UnauthorizedException } from '@nestjs/common';
import { AuthController } from './auth.controller';

type AuthRequest = Parameters<AuthController['getMe']>[0];

describe('AuthController', () => {
  const controller = new AuthController();

  it('returns the authenticated user from the request', () => {
    const request = {
      trx_trace_id: 'trace-1',
      user: {
        userId: 'supabase-user-1',
        dbUserId: 'db-user-1',
        email: 'admin@example.cl',
        role: 'ADMIN',
      },
    } as unknown as AuthRequest;

    expect(controller.getMe(request)).toEqual({
      id: 'db-user-1',
      authId: 'supabase-user-1',
      email: 'admin@example.cl',
      role: 'ADMIN',
    });
  });

  it('rejects unauthenticated requests', () => {
    const request = {
      trx_trace_id: 'trace-2',
    } as unknown as AuthRequest;

    expect(() => controller.getMe(request)).toThrow(UnauthorizedException);
  });
});
