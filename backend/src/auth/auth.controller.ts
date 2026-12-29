import { Controller, Get, Req, UnauthorizedException } from '@nestjs/common';
import { Roles } from './roles.decorator';
import type { AuthenticatedUser } from './jwt.strategy';
import { RequestWithTrace } from '../shared/middlewares/trace-id.middleware';

type AuthenticatedRequest = RequestWithTrace & {
  user?: AuthenticatedUser;
};

@Controller('auth')
export class AuthController {
  @Get('me')
  @Roles('PATIENT', 'ADMIN')
  getMe(@Req() req: AuthenticatedRequest) {
    if (!req.user) {
      throw new UnauthorizedException('Usuario no autenticado');
    }

    return {
      id: req.user.dbUserId,
      authId: req.user.userId,
      email: req.user.email,
      role: req.user.role,
    };
  }
}
