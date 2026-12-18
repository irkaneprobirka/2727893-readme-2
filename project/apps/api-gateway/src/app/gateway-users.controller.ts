import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AccessGuard, AnonymousGuard } from '@readme/shared-auth';
import { RegisterUserDto, UserResponseDto } from '@readme/shared-contracts';
import { GatewayService } from './gateway.service';
import { UpstreamService } from './upstream.service';
import { GatewayUserDto } from './gateway.dto';

@ApiTags('users')
@Controller('users')
export class GatewayUsersController {
  constructor(
    private readonly upstream: UpstreamService,
    private readonly gateway: GatewayService,
  ) {}
  @Post('register')
  @UseGuards(AnonymousGuard)
  @ApiCreatedResponse({ type: UserResponseDto })
  register(@Body() dto: RegisterUserDto) {
    return this.upstream.request('account', '/users/register', 'POST', dto);
  }
  @Get('me/subscriptions')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: [String] })
  following(@Headers('authorization') authorization: string) {
    return this.upstream.request(
      'account',
      '/users/me/subscriptions',
      'GET',
      undefined,
      authorization,
    );
  }
  @Post(':id/subscribe')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @HttpCode(204)
  @ApiNoContentResponse()
  subscribe(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization: string,
  ) {
    return this.upstream.request(
      'account',
      `/users/${id}/subscribe`,
      'POST',
      undefined,
      authorization,
    );
  }
  @Delete(':id/subscribe')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @HttpCode(204)
  @ApiNoContentResponse()
  unsubscribe(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization: string,
  ) {
    return this.upstream.request(
      'account',
      `/users/${id}/subscribe`,
      'DELETE',
      undefined,
      authorization,
    );
  }
  @Get(':id')
  @ApiOkResponse({ type: GatewayUserDto })
  profile(@Param('id', ParseUUIDPipe) id: string) {
    return this.gateway.profile(id);
  }
}
