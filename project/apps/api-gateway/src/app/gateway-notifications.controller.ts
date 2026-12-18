import { Controller, Headers, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AccessGuard } from '@readme/shared-auth';
import { UpstreamService } from './upstream.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class GatewayNotificationsController {
  constructor(private readonly upstream: UpstreamService) {}
  @Post('digest')
  @HttpCode(200)
  @UseGuards(AccessGuard)
  @ApiOkResponse({
    schema: { type: 'object', properties: { sent: { type: 'integer' } } },
  })
  dispatch(@Headers('authorization') authorization: string) {
    return this.upstream.request(
      'notifications',
      '/notifications/digest',
      'POST',
      undefined,
      authorization,
    );
  }
}
