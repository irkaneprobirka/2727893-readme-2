import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, MaxLength } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({ writeOnly: true })
  @IsString()
  @MaxLength(4096)
  refreshToken!: string;
}
export class ChangePasswordDto {
  @ApiProperty({ writeOnly: true })
  @IsString()
  @Length(6, 12)
  currentPassword!: string;
  @ApiProperty({ writeOnly: true })
  @IsString()
  @Length(6, 12)
  newPassword!: string;
}
export class TokenPairDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty() refreshToken!: string;
  @ApiProperty({ example: 900 }) expiresIn!: number;
}
