import { IsString, IsNotEmpty, MinLength, MaxLength } from 'class-validator';

export class SignupWithInvitationDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(50)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(100)
  password: string;

  @IsString()
  @IsNotEmpty()
  token: string;
}