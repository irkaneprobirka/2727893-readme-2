import { registerDecorator, ValidationOptions } from 'class-validator';

export function isYoutubeUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return false;
    let id: string | null = null;
    if (url.hostname === 'youtu.be') id = url.pathname.slice(1);
    else if (
      ['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)
    ) {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else
        id =
          /^\/(?:shorts|embed)\/([^/]+)\/?$/u.exec(url.pathname)?.[1] ?? null;
    }
    return typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/u.test(id);
  } catch {
    return false;
  }
}

export function IsYoutubeUrl(options?: ValidationOptions): PropertyDecorator {
  return (object, property) =>
    registerDecorator({
      name: 'isYoutubeUrl',
      target: object.constructor,
      propertyName: String(property),
      options,
      validator: {
        validate: isYoutubeUrl,
        defaultMessage: () => 'videoUrl must be a YouTube video URL',
      },
    });
}

export const TAG_PATTERN = /^\p{L}[\p{L}\p{N}_-]{2,9}$/u;
