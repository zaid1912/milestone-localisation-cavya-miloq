import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit() {
    let retries = 5;
    while (retries) {
      try {
        await this.$connect();
        console.log('✅ Prisma connected to DB');
        break;
      } catch (err) {
        retries -= 1;
        console.warn(
          `⚠️ Prisma connection failed. Retries left: ${retries}`,
          err.message,
        );
        if (!retries) throw err;
        await new Promise((res) => setTimeout(res, 2000));
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
