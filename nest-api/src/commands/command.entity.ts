import { Entity, Column, PrimaryGeneratedColumn, ManyToOne } from 'typeorm';
import { Device } from '../devices/device.entity';

@Entity('commands')
export class Command {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Device, (d) => d.commands, { eager: true })
  device: Device;

  @Column()
  kind: 'on' | 'off' | 'dim';

  @Column({ type: 'int', nullable: true })
  value: number | null;

  @Column({ default: 'queued' })
  status: 'queued' | 'sent' | 'acked' | 'failed';

  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  ackAt: Date | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;
}
