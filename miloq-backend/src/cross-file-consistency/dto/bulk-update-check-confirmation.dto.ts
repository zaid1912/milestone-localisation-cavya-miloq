import { ArrayNotEmpty, IsArray, IsBoolean, IsString } from 'class-validator';

export class BulkUpdateCheckConfirmationDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  checkIds: string[];

  @IsBoolean()
  isConfirmed: boolean;
}
