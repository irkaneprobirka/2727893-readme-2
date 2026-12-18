import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Post as DatabasePost, Prisma } from '@prisma/client';
import { Page, Post, PostStatus, PostType } from '@readme/shared-types';
import { PostsRepository } from './posts.repository';
import { PrismaService } from '../prisma/prisma.service';
import { CommentsQuery, PostsQuery, PostSort } from './posts.query';

const counts = { _count: { select: { likes: true, comments: true } } } as const;
type PostRecord = DatabasePost & {
  _count?: { likes: number; comments: number };
};

@Injectable()
export class PrismaPostsRepository extends PostsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  private toEntity(record: PostRecord): Post {
    const { _count, ...post } = record;
    return {
      ...post,
      type: record.type as PostType,
      status: record.status as PostStatus,
      title: record.title ?? undefined,
      videoUrl: record.videoUrl ?? undefined,
      announcement: record.announcement ?? undefined,
      text: record.text ?? undefined,
      quote: record.quote ?? undefined,
      quoteAuthor: record.quoteAuthor ?? undefined,
      photoId: record.photoId ?? undefined,
      url: record.url ?? undefined,
      description: record.description ?? undefined,
      originalId: record.originalId ?? undefined,
      originalAuthorId: record.originalAuthorId ?? undefined,
      likesCount: _count?.likes ?? 0,
      commentsCount: _count?.comments ?? 0,
    };
  }

  private data(post: Post): Prisma.PostUncheckedCreateInput {
    return {
      id: post.id,
      authorId: post.authorId,
      type: post.type,
      status: post.status,
      tags: post.tags,
      createdAt: post.createdAt,
      publishedAt: post.publishedAt,
      isRepost: post.isRepost,
      title: post.title ?? null,
      videoUrl: post.videoUrl ?? null,
      announcement: post.announcement ?? null,
      text: post.text ?? null,
      quote: post.quote ?? null,
      quoteAuthor: post.quoteAuthor ?? null,
      photoId: post.photoId ?? null,
      url: post.url ?? null,
      description: post.description ?? null,
      originalId: post.originalId ?? null,
      originalAuthorId: post.originalAuthorId ?? null,
    };
  }

  private translate(error: unknown): never {
    const code = (error as { code?: string }).code;
    if (code === 'P2002')
      throw new ConflictException('This publication has already been reposted');
    if (code === 'P2025') throw new NotFoundException('Post not found');
    throw error;
  }

  async findById(id: string): Promise<Post | null> {
    const record = await this.prisma.post.findUnique({
      where: { id },
      include: counts,
    });
    return record ? this.toEntity(record) : null;
  }
  async findAll(): Promise<Post[]> {
    return (await this.prisma.post.findMany({ include: counts })).map(
      (record) => this.toEntity(record),
    );
  }
  private snapshot(post: Post): Prisma.InputJsonObject {
    const base = (
      process.env.PUBLIC_API_URL ?? 'http://localhost:3003/api'
    ).replace(/\/$/u, '');
    return {
      id: post.id,
      title: (post.title ?? post.quote ?? post.url ?? 'Фото').slice(0, 300),
      status: post.status,
      url: `${base}/posts/${post.id}`,
    };
  }
  async save(post: Post): Promise<Post> {
    return (await this.findById(post.id))
      ? this.update(post)
      : this.create(post);
  }
  async create(post: Post): Promise<Post> {
    try {
      return this.toEntity(
        await this.prisma.$transaction(async (tx) => {
          const record = await tx.post.create({
            data: this.data(post),
            include: counts,
          });
          await tx.outboxEvent.create({
            data: { payload: this.snapshot(post) },
          });
          return record;
        }),
      );
    } catch (error) {
      return this.translate(error);
    }
  }
  async update(post: Post): Promise<Post> {
    try {
      return this.toEntity(
        await this.prisma.$transaction(async (tx) => {
          const record = await tx.post.update({
            where: { id: post.id },
            data: this.data(post),
            include: counts,
          });
          await tx.outboxEvent.create({
            data: { payload: this.snapshot(post) },
          });
          return record;
        }),
      );
    } catch (error) {
      return this.translate(error);
    }
  }
  async delete(id: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const deleted = await tx.post.deleteMany({ where: { id } });
      if (deleted.count)
        await tx.outboxEvent.create({
          data: {
            payload: {
              id,
              title: '',
              status: 'deleted',
              url: `${process.env.PUBLIC_API_URL ?? 'http://localhost:3003/api'}/posts/${id}`,
            },
          },
        });
      return deleted.count > 0;
    });
  }

  async list(
    query: PostsQuery,
    status = PostStatus.Published,
    authorIds?: string[],
  ): Promise<Page<Post>> {
    const allowed =
      authorIds && query.authorId
        ? authorIds.filter((id) => id === query.authorId)
        : authorIds;
    const where: Prisma.PostWhereInput = {
      status,
      type: query.type,
      authorId: allowed ? { in: allowed } : query.authorId,
      tags: query.tag ? { has: query.tag.toLowerCase() } : undefined,
    };
    const orderBy: Prisma.PostOrderByWithRelationInput[] = [];
    if (query.sort === PostSort.Likes)
      orderBy.push({ likes: { _count: 'desc' } });
    if (query.sort === PostSort.Comments)
      orderBy.push({ comments: { _count: 'desc' } });
    orderBy.push({ publishedAt: 'desc' }, { id: 'desc' });
    const [items, total] = await this.prisma.$transaction([
      this.prisma.post.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: counts,
      }),
      this.prisma.post.count({ where }),
    ]);
    return {
      items: items.map((item) => this.toEntity(item)),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async search(query: string): Promise<Post[]> {
    const words = query
      .split(/\s+/u)
      .filter(Boolean)
      .map((word) => word.replace(/[\\%_]/gu, '\\$&'));
    return (
      await this.prisma.post.findMany({
        where: {
          status: PostStatus.Published,
          OR: words.map((word) => ({
            title: { contains: word, mode: 'insensitive' as const },
          })),
        },
        take: 20,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        include: counts,
      })
    ).map((item) => this.toEntity(item));
  }
  async countByAuthor(authorId: string): Promise<number> {
    return this.prisma.post.count({
      where: { authorId, status: PostStatus.Published },
    });
  }

  async addComment(postId: string, authorId: string, text: string) {
    return this.prisma.comment.create({ data: { postId, authorId, text } });
  }
  async getComment(id: string) {
    return this.prisma.comment.findUnique({ where: { id } });
  }
  async removeComment(id: string): Promise<void> {
    await this.prisma.comment.deleteMany({ where: { id } });
  }
  async listComments(postId: string, query: CommentsQuery) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.comment.findMany({
        where: { postId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.comment.count({ where: { postId } }),
    ]);
    return { items, total, page: query.page, limit: query.limit };
  }
  async like(postId: string, userId: string): Promise<void> {
    await this.prisma.like.upsert({
      where: { postId_userId: { postId, userId } },
      update: {},
      create: { postId, userId },
    });
  }
  async unlike(postId: string, userId: string): Promise<void> {
    await this.prisma.like.deleteMany({ where: { postId, userId } });
  }
}
