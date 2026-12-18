import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  StreamableFile,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type Upstream = 'account' | 'blog' | 'files' | 'notifications';
export interface Upload {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}
const DEFAULTS = {
  account: 'http://127.0.0.1:3000',
  blog: 'http://127.0.0.1:3001',
  files: 'http://127.0.0.1:3002',
  notifications: 'http://127.0.0.1:3004',
};
const KEYS = {
  account: 'ACCOUNT_URL',
  blog: 'BLOG_URL',
  files: 'FILE_STORAGE_URL',
  notifications: 'NOTIFICATIONS_URL',
};

@Injectable()
export class UpstreamService {
  constructor(private readonly config: ConfigService) {}
  private async fetch(
    service: Upstream,
    route: string,
    method: string,
    body?: unknown,
    authorization?: string,
    multipart = false,
  ): Promise<Response> {
    const base = (
      this.config.get<string>(KEYS[service]) ?? DEFAULTS[service]
    ).replace(/\/$/u, '');
    const headers: Record<string, string> = {};
    if (authorization) headers.authorization = authorization;
    if (body !== undefined && !multipart)
      headers['content-type'] = 'application/json';
    let response: Response;
    try {
      response = await fetch(`${base}/api${route}`, {
        method,
        headers,
        body:
          body === undefined
            ? undefined
            : multipart
              ? (body as FormData)
              : JSON.stringify(body),
        signal: AbortSignal.timeout(
          service === 'notifications' ? 120000 : 10000,
        ),
        redirect: 'error',
      });
    } catch (error) {
      if ((error as Error).name === 'TimeoutError')
        throw new GatewayTimeoutException('Upstream timed out');
      throw new BadGatewayException('Upstream is unavailable');
    }
    if (response.status >= 500)
      throw new BadGatewayException('Upstream service failed');
    if (!response.ok) {
      const error = await response
        .json()
        .catch(() => ({ message: 'Upstream request failed' }));
      throw new HttpException(error, response.status);
    }
    return response;
  }
  async request<T>(
    service: Upstream,
    route: string,
    method = 'GET',
    body?: unknown,
    authorization?: string,
  ): Promise<T> {
    const response = await this.fetch(
      service,
      route,
      method,
      body,
      authorization,
    );
    return response.status === 204
      ? (undefined as T)
      : (response.json() as Promise<T>);
  }
  async upload(file: Upload, kind: string | undefined, authorization?: string) {
    if (!file) throw new BadRequestException('Image file is required');
    const body = new FormData();
    body.append(
      'file',
      new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }),
      file.originalname,
    );
    const response = await this.fetch(
      'files',
      `/files?kind=${encodeURIComponent(kind ?? 'photo')}`,
      'POST',
      body,
      authorization,
      true,
    );
    return response.json();
  }
  async download(id: string) {
    const response = await this.fetch('files', `/files/${id}/content`, 'GET');
    return new StreamableFile(Buffer.from(await response.arrayBuffer()), {
      type: response.headers.get('content-type') ?? 'application/octet-stream',
    });
  }
}
