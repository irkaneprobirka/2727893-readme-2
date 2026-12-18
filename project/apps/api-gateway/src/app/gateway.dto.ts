import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import {
  CommentResponseDto,
  PostResponseDto,
  UserResponseDto,
} from '@readme/shared-contracts';

export class AuthorDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) name!: string | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
}
export class GatewayPostDto extends PostResponseDto {
  @ApiProperty({ type: AuthorDto }) author!: AuthorDto;
  @ApiPropertyOptional({ type: AuthorDto }) originalAuthor?: AuthorDto;
  @ApiPropertyOptional() photoUrl?: string;
}
export class GatewayCommentDto extends CommentResponseDto {
  @ApiProperty({ type: AuthorDto }) author!: AuthorDto;
}
export class GatewayUserDto extends UserResponseDto {
  @ApiProperty() postsCount!: number;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
}
export class UploadQueryDto {
  @ApiPropertyOptional({ enum: ['avatar', 'photo'] })
  @IsOptional()
  @IsIn(['avatar', 'photo'])
  kind?: string;
}
export class GatewayPostsPageDto {
  @ApiProperty({ type: [GatewayPostDto] }) items!: GatewayPostDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
}
export class GatewayCommentsPageDto {
  @ApiProperty({ type: [GatewayCommentDto] }) items!: GatewayCommentDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
}
