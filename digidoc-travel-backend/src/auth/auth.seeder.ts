import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from '../users/entities/user.entity.js';
import { Role } from '../roles/entities/role.entity.js';

// Seed idempotente de roles y usuario admin inicial para QA.
// Solo crea el admin si QA_ADMIN_PASSWORD está definida (ej. en Render).
// Localmente con docker-compose no se crea nada salvo los roles base.
const BASE_ROLES = ['admin', 'supervisor', 'consultor', 'asesor'];

@Injectable()
export class AuthSeeder implements OnModuleInit {
  private readonly logger = new Logger(AuthSeeder.name);

  constructor(
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  async onModuleInit(): Promise<void> {
    for (const name of BASE_ROLES) {
      const exists = await this.roleRepo.findOne({ where: { name } });
      if (!exists) await this.roleRepo.save(this.roleRepo.create({ name }));
    }

    const email = process.env.QA_ADMIN_EMAIL;
    const password = process.env.QA_ADMIN_PASSWORD;
    if (!email || !password) return;

    const existing = await this.userRepo.findOne({ where: { email } });
    if (existing) return;

    const adminRole = await this.roleRepo.findOne({ where: { name: 'admin' } });
    const hashed = await bcrypt.hash(password, 12);
    await this.userRepo.save(
      this.userRepo.create({
        email,
        password: hashed,
        firstName: 'QA',
        lastName: 'Admin',
        roles: adminRole ? [adminRole] : [],
      }),
    );
    this.logger.log(`QA admin user seeded: ${email}`);
  }
}
