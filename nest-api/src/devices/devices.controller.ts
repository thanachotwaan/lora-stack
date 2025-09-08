import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { DevicesService } from './devices.service';
import { Device } from './device.entity';

@Controller('devices')
export class DevicesController {
  constructor(private readonly svc: DevicesService) {}

  @Get()
  list() {
    return this.svc.list();
  }

  @Get(':id')
  one(@Param('id') id: string) {
    return this.svc.get(id);
  }

  @Post()
  create(@Body() body: Partial<Device>) {
    return this.svc.create(body);
  }
}
