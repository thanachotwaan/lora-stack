import { Injectable } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Device } from './device.entity';
import { InjectRepository } from '@nestjs/typeorm';

@Injectable()
export class DevicesService {
  constructor(@InjectRepository(Device) private repo: Repository<Device>) {}

  list() {
    return this.repo.find();
  }

  get(id: string) {
    return this.repo.findOneBy({ id });
  }

  create(input: Partial<Device>) {
    const dev = this.repo.create(input);
    return this.repo.save(dev);
  }
}
