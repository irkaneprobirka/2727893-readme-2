import { Module } from '@nestjs/common';
import { MessagingModule } from '@readme/shared-messaging';
import { PublicationRelay } from './publication-relay';
import { AccessAuthModule } from '@readme/shared-auth';
import { FileMetadataClient } from '@readme/shared-core';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaPostsRepository } from './prisma-posts.repository';
import { PostsController } from './posts.controller';
import { PostsRepository } from './posts.repository';
import { PostsService } from './posts.service';

@Module({
  imports: [PrismaModule, AccessAuthModule, MessagingModule],
  controllers: [PostsController],
  providers: [
    { provide: PostsRepository, useClass: PrismaPostsRepository },
    PostsService,
    PublicationRelay,
    FileMetadataClient,
  ],
  exports: [PostsService],
})
export class PostsModule {}
