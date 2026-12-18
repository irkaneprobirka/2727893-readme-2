import { HttpException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Comment, Page, Post, PublicUser } from '@readme/shared-types';
import { UpstreamService } from './upstream.service';

@Injectable()
export class GatewayService {
  constructor(
    private readonly upstream: UpstreamService,
    private readonly config: ConfigService,
  ) {}
  fileUrl(id: string): string {
    return `${(this.config.get<string>('PUBLIC_API_URL') ?? 'http://localhost:3003/api').replace(/\/$/u, '')}/files/${id}/content`;
  }
  private async author(id: string) {
    try {
      const user = await this.upstream.request<PublicUser>(
        'account',
        `/users/${id}`,
      );
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarId ? this.fileUrl(user.avatarId) : null,
      };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 404)
        return { id, name: null, email: null, avatarUrl: null };
      throw error;
    }
  }
  async enrichPosts(posts: Post[]) {
    const ids = [
      ...new Set(
        posts.flatMap((post) => [
          post.authorId,
          ...(post.originalAuthorId ? [post.originalAuthorId] : []),
        ]),
      ),
    ];
    const authors = new Map(
      await Promise.all(
        ids.map(async (id) => [id, await this.author(id)] as const),
      ),
    );
    return posts.map((post) => ({
      ...post,
      author: authors.get(post.authorId),
      ...(post.originalAuthorId
        ? { originalAuthor: authors.get(post.originalAuthorId) }
        : {}),
      ...(post.photoId ? { photoUrl: this.fileUrl(post.photoId) } : {}),
    }));
  }
  async post(id: string, authorization?: string) {
    return (
      await this.enrichPosts([
        await this.upstream.request<Post>(
          'blog',
          `/posts/${id}`,
          'GET',
          undefined,
          authorization,
        ),
      ])
    )[0];
  }
  async posts(route: string, authorization?: string) {
    const result = await this.upstream.request<Page<Post>>(
      'blog',
      route,
      'GET',
      undefined,
      authorization,
    );
    return { ...result, items: await this.enrichPosts(result.items) };
  }
  async search(route: string) {
    return this.enrichPosts(await this.upstream.request<Post[]>('blog', route));
  }
  async mutatePost(
    route: string,
    method: string,
    body: unknown,
    authorization: string,
  ) {
    return (
      await this.enrichPosts([
        await this.upstream.request<Post>(
          'blog',
          route,
          method,
          body,
          authorization,
        ),
      ])
    )[0];
  }
  async profile(id: string) {
    const [user, stats] = await Promise.all([
      this.upstream.request<PublicUser & { subscribersCount: number }>(
        'account',
        `/users/${id}`,
      ),
      this.upstream.request<{ postsCount: number }>(
        'blog',
        `/posts/stats/${id}`,
      ),
    ]);
    return {
      ...user,
      ...stats,
      avatarUrl: user.avatarId ? this.fileUrl(user.avatarId) : null,
    };
  }
  async comments(route: string) {
    const result = await this.upstream.request<Page<Comment>>('blog', route);
    const authors = new Map(
      await Promise.all(
        [...new Set(result.items.map((item) => item.authorId))].map(
          async (id) => [id, await this.author(id)] as const,
        ),
      ),
    );
    return {
      ...result,
      items: result.items.map((comment) => ({
        ...comment,
        author: authors.get(comment.authorId),
      })),
    };
  }
}
