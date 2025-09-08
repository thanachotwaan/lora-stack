import { Body, Controller, Param, Post } from '@nestjs/common';
import { CommandsService } from './commands.service';

@Controller('devices') // <— prefix แค่ 'devices'
export class CommandsController {
  constructor(private readonly svc: CommandsService) {}

  // POST /devices/:id/commands
  @Post(':id/commands')
  create(
    @Param('id') id: string,
    @Body() dto: { kind: 'on' | 'off' | 'dim'; value?: number },
  ) {
    return this.svc.enqueueAndSend(id, dto.kind, dto.value);
  }
}
