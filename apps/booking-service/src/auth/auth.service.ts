import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource, Repository } from 'typeorm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { RefreshToken, User } from '@app/common';
import { LoginDto, RegisterDto } from './dto/auth.dto.js';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepo: Repository<RefreshToken>,
    private readonly jwtService: JwtService,
    private readonly dataSource: DataSource,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.userRepo.findOne({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = this.userRepo.create({
      name: dto.name,
      email: dto.email,
      passwordHash,
    });
    const saved = await this.userRepo.save(user);
    return this.issueTokenPair(saved);
  }

  async login(dto: LoginDto) {
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: dto.email })
      .getOne();

    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.issueTokenPair(user);
  }

  async refresh(refreshToken: string) {
    const tokenHash = this.hashRefreshToken(refreshToken);
    return this.dataSource.transaction(async (manager) => {
      const refreshTokenRepository =
        manager.getRepository(RefreshToken);
      const stored = await refreshTokenRepository.findOne({
        where: { tokenHash },
        lock: { mode: 'pessimistic_write' },
      });

      if (!stored) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      if (stored.revokedAt) {
        await this.revokeTokenFamilyWithRepository(
          refreshTokenRepository,
          stored.familyId,
        );
        throw new UnauthorizedException(
          'Refresh token reuse detected; please sign in again',
        );
      }

      if (stored.expiresAt <= new Date()) {
        await this.revokeTokenFamilyWithRepository(
          refreshTokenRepository,
          stored.familyId,
        );
        throw new UnauthorizedException('Refresh token has expired');
      }

      const user = await manager.getRepository(User).findOne({
        where: { id: stored.userId },
      });
      if (!user) {
        await this.revokeTokenFamilyWithRepository(
          refreshTokenRepository,
          stored.familyId,
        );
        throw new UnauthorizedException('Invalid refresh token');
      }

      const replacement = await this.createRefreshTokenWithRepository(
        refreshTokenRepository,
        user,
        stored.familyId,
      );

      stored.revokedAt = new Date();
      stored.replacedByTokenHash = replacement.tokenHash;
      await refreshTokenRepository.save(stored);

      return this.issueTokenPair(user, replacement.refreshToken);
    });
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      const tokenHash = this.hashRefreshToken(refreshToken);
      const stored = await this.refreshTokenRepo.findOne({
        where: { tokenHash, userId },
      });
      if (stored) {
        await this.revokeTokenFamily(stored.familyId);
      }
    } else {
      await this.refreshTokenRepo
        .createQueryBuilder()
        .update(RefreshToken)
        .set({ revokedAt: new Date() })
        .where('userId = :userId', { userId })
        .andWhere('revokedAt IS NULL')
        .execute();
    }

    return { loggedOut: true };
  }

  private async issueTokenPair(user: User, refreshToken?: string) {
    let issuedRefreshToken = refreshToken;
    if (!issuedRefreshToken) {
      const created = await this.createRefreshToken(user);
      issuedRefreshToken = created.refreshToken;
    }

    const payload = { sub: user.id, email: user.email, name: user.name };
    return {
      accessToken: this.jwtService.sign(payload),
      refreshToken: issuedRefreshToken,
      user: { id: user.id, name: user.name, email: user.email },
    };
  }

  private async createRefreshToken(
    user: User,
    familyId = randomUUID(),
  ): Promise<{ refreshToken: string; tokenHash: string }> {
    return this.createRefreshTokenWithRepository(
      this.refreshTokenRepo,
      user,
      familyId,
    );
  }

  private async createRefreshTokenWithRepository(
    repository: Repository<RefreshToken>,
    user: User,
    familyId: string,
  ): Promise<{ refreshToken: string; tokenHash: string }> {
    const refreshToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashRefreshToken(refreshToken);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await repository.save(
      repository.create({
        userId: user.id,
        tokenHash,
        familyId,
        replacedByTokenHash: null,
        revokedAt: null,
        expiresAt,
      }),
    );

    return { refreshToken, tokenHash };
  }

  private async revokeTokenFamily(familyId: string) {
    await this.revokeTokenFamilyWithRepository(
      this.refreshTokenRepo,
      familyId,
    );
  }

  private async revokeTokenFamilyWithRepository(
    repository: Repository<RefreshToken>,
    familyId: string,
  ) {
    await repository
      .createQueryBuilder()
      .update(RefreshToken)
      .set({ revokedAt: new Date() })
      .where('familyId = :familyId', { familyId })
      .andWhere('revokedAt IS NULL')
      .execute();
  }

  private hashRefreshToken(refreshToken: string) {
    return createHash('sha256').update(refreshToken).digest('hex');
  }

}
