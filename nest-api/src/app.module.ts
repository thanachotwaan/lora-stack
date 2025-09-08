import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { cfg } from './config';

import { Device } from './devices/device.entity';
import { Command } from './commands/command.entity';
import { Event } from './events/event.entity';

import { DevicesService } from './devices/devices.service';
import { DevicesController } from './devices/devices.controller';

import { CommandsService } from './commands/commands.service';
import { CommandsController } from './commands/commands.controller';

import { SnakeNamingStrategy } from 'typeorm-naming-strategies';


@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [cfg] }),
    HttpModule,
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cs: ConfigService) => ({
        type: 'postgres',
        host: cs.get<string>('db.host'),
        port: cs.get<number>('db.port'),
        username: cs.get<string>('db.user'),
        password: cs.get<string>('db.pass'),
        database: cs.get<string>('db.name'),
        entities: [Device, Command, Event],
        namingStrategy: new SnakeNamingStrategy(),
        synchronize: true, // ใช้แค่ตอน dev
      }),
    }),
    TypeOrmModule.forFeature([Device, Command, Event]),
  ],
  controllers: [DevicesController, CommandsController],
  providers: [DevicesService, CommandsService],
})
export class AppModule {}
