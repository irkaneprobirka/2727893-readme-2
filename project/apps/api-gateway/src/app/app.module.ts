import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AccessAuthModule } from '@readme/shared-auth';
import { GatewayService } from './gateway.service';
import { UpstreamService } from './upstream.service';
import { GatewayAuthController } from './gateway-auth.controller';
import { GatewayUsersController } from './gateway-users.controller';
import { GatewayPostsController } from './gateway-posts.controller';
import { GatewayFilesController } from './gateway-files.controller';
import { GatewayNotificationsController } from './gateway-notifications.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['apps/api-gateway/.env', '.env'],
    }),
    AccessAuthModule,
  ],
  controllers: [
    GatewayAuthController,
    GatewayUsersController,
    GatewayPostsController,
    GatewayFilesController,
    GatewayNotificationsController,
  ],
  providers: [GatewayService, UpstreamService],
})
export class AppModule {}
