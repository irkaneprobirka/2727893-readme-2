import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PostStatus, PostType } from '@readme/shared-types';
import { IsYoutubeUrl, TAG_PATTERN } from './post.validators';

export class CreatePostDto {
  @ApiProperty({ enum: PostType }) @IsEnum(PostType) type!: PostType;
  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.Published })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;
  @ApiPropertyOptional({
    minLength: 20,
    maxLength: 50,
    description: 'Required for text and video',
  })
  @ValidateIf((post) => [PostType.Text, PostType.Video].includes(post.type))
  @IsString()
  @Length(20, 50)
  title?: string;
  @ApiPropertyOptional({ description: 'Required for video' })
  @ValidateIf((post) => post.type === PostType.Video)
  @IsYoutubeUrl()
  videoUrl?: string;
  @ApiPropertyOptional({
    minLength: 50,
    maxLength: 255,
    description: 'Required for text',
  })
  @ValidateIf((post) => post.type === PostType.Text)
  @IsString()
  @Length(50, 255)
  announcement?: string;
  @ApiPropertyOptional({
    minLength: 100,
    maxLength: 1024,
    description: 'Required for text',
  })
  @ValidateIf((post) => post.type === PostType.Text)
  @IsString()
  @Length(100, 1024)
  text?: string;
  @ApiPropertyOptional({
    minLength: 20,
    maxLength: 300,
    description: 'Required for quote',
  })
  @ValidateIf((post) => post.type === PostType.Quote)
  @IsString()
  @Length(20, 300)
  quote?: string;
  @ApiPropertyOptional({
    minLength: 3,
    maxLength: 50,
    description: 'Required for quote',
  })
  @ValidateIf((post) => post.type === PostType.Quote)
  @IsString()
  @Length(3, 50)
  quoteAuthor?: string;
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Uploaded image ID, required for photo',
  })
  @ValidateIf((post) => post.type === PostType.Photo)
  @IsUUID()
  photoId?: string;
  @ApiPropertyOptional({ description: 'Required for link' })
  @ValidateIf((post) => post.type === PostType.Link)
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  url?: string;
  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
  @ApiPropertyOptional({ type: [String], maxItems: 8 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @Matches(TAG_PATTERN, { each: true })
  tags?: string[];
  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  publishedAt?: string;
}

export class UpdatePostDto extends PartialType(
  OmitType(CreatePostDto, ['type'] as const),
) {}

export class PostResponseDto extends CreatePostDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) authorId!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty() isRepost!: boolean;
  @ApiPropertyOptional() originalId?: string;
  @ApiPropertyOptional() originalAuthorId?: string;
  @ApiProperty() likesCount!: number;
  @ApiProperty() commentsCount!: number;
}

export class PostsPageDto {
  @ApiProperty({ type: [PostResponseDto] }) items!: PostResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
}

export class CreateCommentDto {
  @ApiProperty({ minLength: 10, maxLength: 300 })
  @IsString()
  @Length(10, 300)
  text!: string;
}

export class CommentResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() postId!: string;
  @ApiProperty() authorId!: string;
  @ApiProperty() text!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

export class CommentsPageDto {
  @ApiProperty({ type: [CommentResponseDto] }) items!: CommentResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
}
