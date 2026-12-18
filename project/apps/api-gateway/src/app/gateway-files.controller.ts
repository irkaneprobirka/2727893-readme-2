import {
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { OptionalAccessGuard } from '@readme/shared-auth';
import { FileResponseDto } from '@readme/shared-contracts';
import { UploadQueryDto } from './gateway.dto';
import { Upload, UpstreamService } from './upstream.service';

@ApiTags('files')
@Controller('files')
export class GatewayFilesController {
  constructor(private readonly upstream: UpstreamService) {}
  @Post()
  @UseGuards(OptionalAccessGuard)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 1024 * 1024 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ type: FileResponseDto })
  upload(
    @UploadedFile() file: Upload,
    @Query() query: UploadQueryDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.upstream.upload(file, query.kind, authorization);
  }
  @Get(':id/content')
  @ApiOkResponse({
    description: 'JPEG or PNG image',
    content: { 'image/png': {}, 'image/jpeg': {} },
  })
  download(@Param('id', ParseUUIDPipe) id: string) {
    return this.upstream.download(id);
  }
  @Get(':id')
  @ApiOkResponse({ type: FileResponseDto })
  metadata(@Param('id', ParseUUIDPipe) id: string) {
    return this.upstream.request('files', `/files/${id}`);
  }
}
