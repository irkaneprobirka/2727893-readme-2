import {
  BadGatewayException,
  Injectable,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { Publication, Subscriber } from './notification.schemas';

export abstract class Mailer {
  abstract digest(user: Subscriber, posts: Publication[]): Promise<void>;
}
@Injectable()
export class SmtpMailer extends Mailer implements OnModuleDestroy {
  private readonly transport: Transporter;
  private readonly from: string;
  constructor(config: ConfigService) {
    super();
    this.from = config.getOrThrow<string>('MAIL_FROM');
    const user = config.get<string>('SMTP_USER');
    this.transport = createTransport({
      host: config.getOrThrow<string>('SMTP_HOST'),
      port: Number(config.getOrThrow('SMTP_PORT')),
      secure: config.get('SMTP_SECURE') === 'true',
      auth: user
        ? { user, pass: config.getOrThrow('SMTP_PASSWORD') }
        : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 30000,
    });
  }
  async digest(user: Subscriber, posts: Publication[]): Promise<void> {
    try {
      await this.transport.sendMail({
        from: this.from,
        to: user.email,
        subject: 'Новые публикации Readme',
        text: `Здравствуйте, ${user.name}!\n\nНовые публикации:\n\n${posts.map((post) => `${post.title}\n${post.url}`).join('\n\n')}`,
      });
    } catch {
      throw new BadGatewayException(
        'SMTP delivery failed; pending notifications retained',
      );
    }
  }
  onModuleDestroy() {
    this.transport.close();
  }
}
