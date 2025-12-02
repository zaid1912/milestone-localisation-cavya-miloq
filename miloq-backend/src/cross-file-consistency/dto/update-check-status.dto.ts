import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';

export enum CheckStatus {
  PENDING = 'pending',
  REVIEWED = 'reviewed',
  IGNORED = 'ignored',
  FALSE_POSITIVE = 'false_positive',
}

export class UpdateCheckStatusDto {
  @IsOptional()
  @IsEnum(CheckStatus)
  status?: CheckStatus;

  @IsOptional()
  @IsBoolean()
  isConfirmed?: boolean;

  @IsOptional()
  @IsString()
  comment?: string;
}
