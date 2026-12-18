import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AccessGuard, OptionalAccessGuard } from '@readme/shared-auth';
import {
  CommentResponseDto,
  CommentsQuery,
  CreateCommentDto,
  CreatePostDto,
  PostsQuery,
  SearchQuery,
  UpdatePostDto,
} from '@readme/shared-contracts';
import {
  GatewayCommentsPageDto,
  GatewayPostDto,
  GatewayPostsPageDto,
} from './gateway.dto';
import { GatewayService } from './gateway.service';
import { UpstreamService } from './upstream.service';

function queryString(query: object) {
  return new URLSearchParams(
    Object.entries(query)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)]),
  ).toString();
}

@ApiTags('posts')
@Controller('posts')
export class GatewayPostsController {
  constructor(
    private readonly gateway: GatewayService,
    private readonly upstream: UpstreamService,
  ) {}
  @Post()
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: GatewayPostDto })
  create(
    @Body() dto: CreatePostDto,
    @Headers('authorization') authorization: string,
  ) {
    return this.gateway.mutatePost('/posts', 'POST', dto, authorization);
  }
  @Get()
  @ApiOkResponse({ type: GatewayPostsPageDto })
  findAll(@Query() query: PostsQuery) {
    return this.gateway.posts(`/posts?${queryString(query)}`);
  }
  @Get('drafts')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: GatewayPostsPageDto })
  drafts(
    @Query() query: PostsQuery,
    @Headers('authorization') authorization: string,
  ) {
    return this.gateway.posts(
      `/posts/drafts?${queryString(query)}`,
      authorization,
    );
  }
  @Get('feed')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: GatewayPostsPageDto })
  feed(
    @Query() query: PostsQuery,
    @Headers('authorization') authorization: string,
  ) {
    return this.gateway.posts(
      `/posts/feed?${queryString(query)}`,
      authorization,
    );
  }
  @Get('search')
  @ApiOkResponse({ type: [GatewayPostDto] })
  search(@Query() query: SearchQuery) {
    return this.gateway.search(`/posts/search?${queryString(query)}`);
  }
  @Get(':id')
  @UseGuards(OptionalAccessGuard)
  @ApiOkResponse({ type: GatewayPostDto })
  getById(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.gateway.post(id, authorization);
  }
  @Patch(':id')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: GatewayPostDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePostDto,
    @Headers('authorization') authorization: string,
  ) {
    return this.gateway.mutatePost(`/posts/${id}`, 'PATCH', dto, authorization);
  }
  @Delete(':id')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization: string,
  ) {
    return this.upstream.request(
      'blog',
      `/posts/${id}`,
      'DELETE',
      undefined,
      authorization,
    );
  }
  @Post(':id/reposts')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: GatewayPostDto })
  repost(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization: string,
  ) {
    return this.gateway.mutatePost(
      `/posts/${id}/reposts`,
      'POST',
      undefined,
      authorization,
    );
  }
  @Put(':id/likes')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @HttpCode(204)
  @ApiNoContentResponse()
  like(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization: string,
  ) {
    return this.upstream.request(
      'blog',
      `/posts/${id}/likes`,
      'PUT',
      undefined,
      authorization,
    );
  }
  @Delete(':id/likes')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @HttpCode(204)
  @ApiNoContentResponse()
  unlike(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization: string,
  ) {
    return this.upstream.request(
      'blog',
      `/posts/${id}/likes`,
      'DELETE',
      undefined,
      authorization,
    );
  }
  @Post(':id/comments')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: CommentResponseDto })
  addComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCommentDto,
    @Headers('authorization') authorization: string,
  ) {
    return this.upstream.request(
      'blog',
      `/posts/${id}/comments`,
      'POST',
      dto,
      authorization,
    );
  }
  @Get(':id/comments')
  @ApiOkResponse({ type: GatewayCommentsPageDto })
  comments(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CommentsQuery,
  ) {
    return this.gateway.comments(`/posts/${id}/comments?${queryString(query)}`);
  }
  @Delete(':id/comments/:commentId')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @HttpCode(204)
  @ApiNoContentResponse()
  removeComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Headers('authorization') authorization: string,
  ) {
    return this.upstream.request(
      'blog',
      `/posts/${id}/comments/${commentId}`,
      'DELETE',
      undefined,
      authorization,
    );
  }
}
