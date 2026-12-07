import { ApiProperty } from '@nestjs/swagger';

const sessionStatuses = ['active', 'revoked', 'expired'] as const;

export class ManagedSession {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt: Date;

  @ApiProperty({ enum: sessionStatuses })
  status: (typeof sessionStatuses)[number];

  @ApiProperty()
  isCurrent: boolean;
}

export class ManagedSessionList {
  @ApiProperty({ format: 'uuid' })
  accountId: string;

  @ApiProperty({ type: [ManagedSession] })
  sessions: ManagedSession[];
}
