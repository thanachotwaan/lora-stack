import { Injectable } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Command } from './command.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Device } from '../devices/device.entity';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CommandsService {
  private adapterUrl: string;
  private adapterKey: string;

  constructor(
    @InjectRepository(Command) private cmds: Repository<Command>,
    @InjectRepository(Device) private devices: Repository<Device>,
    private http: HttpService,
    private config: ConfigService,
  ) {
    this.adapterUrl = this.config.get<string>('adapter.url')!;
    this.adapterKey = this.config.get<string>('adapter.key')!;
  }

  async enqueueAndSend(deviceId: string, kind: 'on' | 'off' | 'dim', value?: number) {
    const device = await this.devices.findOneByOrFail({ id: deviceId });

    const cmd = this.cmds.create({
      device,
      kind,
      value: value ?? null,
      status: 'queued',
    });
    await this.cmds.save(cmd);

    const url = `${this.adapterUrl}/${kind}`;
    const body: any = {
      devEui: device.devEui,
      fPort: device.fport,
      addrHex: device.addrHex,
    };
    if (kind === 'dim') body.percent = value ?? 100;

    await firstValueFrom(
      this.http.post(url, body, {
        headers: { 'x-api-key': this.adapterKey, 'Content-Type': 'application/json' },
      }),
    );

    await this.cmds.update(cmd.id, { status: 'sent', sentAt: new Date() });
    return { id: cmd.id, status: 'sent' };
  }
}
