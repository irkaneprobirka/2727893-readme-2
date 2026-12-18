import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AccessGuard } from '@readme/shared-auth';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}
  @Post('digest')
  @HttpCode(200)
  @UseGuards(AccessGuard)
  @ApiOkResponse({
    schema: { type: 'object', properties: { sent: { type: 'integer' } } },
  })
  dispatch() {
    return this.notifications.dispatch();
  }
}
