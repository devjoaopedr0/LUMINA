import { ComparisonService } from './comparison.service';
import { Module } from '@nestjs/common';
import { InstitutionalAnalyticsModule } from '../institutional-analytics/institutional-analytics.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [InstitutionalAnalyticsModule],
  controllers: [ReportsController],
  providers: [ReportsService, ComparisonService],
})
export class ReportsModule {}
