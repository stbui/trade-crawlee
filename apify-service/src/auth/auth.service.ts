/**
 * 认证服务
 *
 * 职责：用户注册、登录、身份验证
 */
import { Injectable, Logger, UnauthorizedException, ConflictException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { eq } from 'drizzle-orm';
import * as jwt from 'jsonwebtoken';
import * as bcrypt from 'bcryptjs';
import { apifyUserTable } from '../database/schema';
import { uid, now } from '../common/utils';

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET 环境变量未配置');
}
const JWT_SECRET = process.env.JWT_SECRET;

export interface AuthUser {
  userId: string;
  username: string;
  role: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(private readonly db: DatabaseService) {}

  /** 登录 */
  async login(username: string, password: string) {
    const drizzle = await this.db.getDb();
    const [user] = await drizzle
      .select()
      .from(apifyUserTable)
      .where(eq(apifyUserTable.username, username))
      .limit(1)
      .execute();

    if (!user) throw new UnauthorizedException('用户名或密码错误');

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new UnauthorizedException('用户名或密码错误');

    const token = jwt.sign(
      { userId: user.id, username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' },
    );

    return {
      user: { id: user.id, username: user.username, email: user.email, role: user.role },
      token,
    };
  }

  /** 注册 */
  async register(username: string, email: string, password: string) {
    const drizzle = await this.db.getDb();

    // 检查重复
    const [existing] = await drizzle
      .select()
      .from(apifyUserTable)
      .where(eq(apifyUserTable.username, username))
      .limit(1)
      .execute();
    if (existing) throw new ConflictException('用户名已存在');

    const passwordHash = await bcrypt.hash(password, 10);
    const id = uid();
    const t = now();

    await drizzle
      .insert(apifyUserTable)
      .values({ id, username, email, password_hash: passwordHash, role: 'user', created_at: t, updated_at: t })
      .execute();

    const token = jwt.sign({ userId: id, username, role: 'user' }, JWT_SECRET, { expiresIn: '7d' });

    return {
      user: { id, username, email, role: 'user' },
      token,
    };
  }

  /** 获取当前用户 */
  async me(userId: string) {
    const drizzle = await this.db.getDb();
    const [user] = await drizzle
      .select()
      .from(apifyUserTable)
      .where(eq(apifyUserTable.id, userId))
      .limit(1)
      .execute();
    if (!user) throw new UnauthorizedException('用户不存在');
    return { id: user.id, username: user.username, email: user.email, role: user.role };
  }
}
