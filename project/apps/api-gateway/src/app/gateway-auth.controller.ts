import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  AccessClaims,
  AccessGuard,
  AnonymousGuard,
  CurrentUser,
} from '@readme/shared-auth';
import {
  ChangePasswordDto,
  LoginUserDto,
  RefreshTokenDto,
  TokenPairDto,
} from '@readme/shared-contracts';
import { UpstreamService } from './upstream.service';
import { GatewayService } from './gateway.service';
import { GatewayUserDto } from './gateway.dto';

@ApiTags('authentication')
@Controller('auth')
export class GatewayAuthController {
  constructor(
    private readonly upstream: UpstreamService,
    private readonly gateway: GatewayService,
  ) {}
  @Post('login')
  @HttpCode(200)
  @UseGuards(AnonymousGuard)
  @ApiOkResponse({ type: TokenPairDto })
  login(@Body() dto: LoginUserDto) {
    return this.upstream.request('account', '/auth/login', 'POST', dto);
  }
  @Post('refresh')
  @HttpCode(200)
  @ApiOkResponse({ type: TokenPairDto })
  refresh(@Body() dto: RefreshTokenDto) {
    return this.upstream.request('account', '/auth/refresh', 'POST', dto);
  }
  @Post('logout')
  @HttpCode(204)
  @ApiNoContentResponse()
  logout(@Body() dto: RefreshTokenDto) {
    return this.upstream.request('account', '/auth/logout', 'POST', dto);
  }
  @Patch('password')
  @HttpCode(204)
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiNoContentResponse()
  changePassword(
    @Body() dto: ChangePasswordDto,
    @Headers('authorization') authorization: string,
  ) {
    return this.upstream.request(
      'account',
      '/auth/password',
      'PATCH',
      dto,
      authorization,
    );
  }
  @Get('check')
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: GatewayUserDto })
  check(@CurrentUser() user: AccessClaims) {
    return this.gateway.profile(user.sub);
  }
}
