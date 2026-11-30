import { Global, Module } from '@nestjs/common';
import { SharedLimitsService } from '../common/shared-limits.service';
import { PrismaService } from './prisma.service';

/**
 * @Global() so PrismaService is available everywhere without every feature
 * module needing to import DatabaseModule explicitly.
 */
@Global()
@Module({
  providers: [PrismaService, SharedLimitsService],
  exports: [PrismaService, SharedLimitsService],
})
export class DatabaseModule {}
