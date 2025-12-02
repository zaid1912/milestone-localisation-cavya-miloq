import { IsArray, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateConsistencyAnalysisDto {
  @IsString()
  @IsNotEmpty()
  analysisName: string;

  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  selectedFileIds: string[];

  @IsOptional()
  @IsString()
  termListFileId?: string;
}
