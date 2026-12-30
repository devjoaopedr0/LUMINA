import { Module } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { PreferencesController } from './preferences.controller';
import { PreferencesService } from './preferences.service';

@Module({
  controllers: [UsersController, PreferencesController],
  providers: [UsersService, UsersRepository, PreferencesService],
  exports: [UsersService, UsersRepository],
})
export class UsersModule {}
