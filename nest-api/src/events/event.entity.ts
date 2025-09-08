import { Entity, Column, PrimaryGeneratedColumn, ManyToOne } from 'typeorm';
import { Device } from '../devices/device.entity';

@Entity('events')
export class Event {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @ManyToOne(() => Device, (d) => d.events, { eager: true })
  device: Device;

  @Column({ type: 'jsonb' })
  payload: any;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;
}
