import { Entity, Column, PrimaryGeneratedColumn, OneToMany } from 'typeorm';
import { Command } from '../commands/command.entity';
import { Event } from '../events/event.entity';

@Entity('devices')
export class Device {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ unique: true })
  devEui: string;

  @Column()
  addrHex: string;

  @Column({ default: 223 })
  fport: number;

  @Column({ default: 'C' })
  deviceClass: string; // 'A' | 'C'

  @Column({ type: 'timestamptz', nullable: true })
  lastSeen: Date | null;

  @OneToMany(() => Command, (c) => c.device)
  commands: Command[];

  @OneToMany(() => Event, (e) => e.device)
  events: Event[];
}
