/**
 * 认证控制器
 *
 * 前缀: /api/auth
 */
import { Controller, Get, Post, Body, UseGuards, Req, Res, Logger, BadRequestException } from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { User, AuthUser } from '../common/decorators/user.decorator';

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(private readonly authService: AuthService) {}

  @Post('login')
  async login(
    @Body() body: { username: string; password: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const { username, password } = body;
    if (!username || !password) throw new BadRequestException('用户名和密码不能为空');

    const result = await this.authService.login(username, password);

    // 设置 cookie
    res.cookie('token', result.token, {
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      sameSite: 'lax',
      path: '/',
    });

    return { error_code: 0, data: result.user };
  }

  @Post('register')
  async register(
    @Body() body: { username: string; email: string; password: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const { username, email, password } = body;
    if (!username || !email || !password) throw new BadRequestException('请填写完整信息');

    const result = await this.authService.register(username, email, password);

    res.cookie('token', result.token, {
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      sameSite: 'lax',
      path: '/',
    });

    return { error_code: 0, data: result.user };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@User() user: AuthUser) {
    const userInfo = await this.authService.me(user.userId);
    return { error_code: 0, data: userInfo };
  }

  @Post('logout')
  async logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('token', { path: '/' });
    return { error_code: 0, data: null };
  }
}
