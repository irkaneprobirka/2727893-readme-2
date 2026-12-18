require('./ascii-test-path.cjs')(__filename);
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { mkdtemp, mkdir, rm } = require('node:fs/promises');
const { randomBytes, randomUUID } = require('node:crypto');
const path = require('node:path');
const net = require('node:net');
const root = path.join(__dirname, '..');
process.env.MONGOMS_DOWNLOAD_DIR ??= path.join(root, '.cache/mongodb-binaries');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { PrismaClient } = require('@prisma/client');
const { JwtService } = require('@nestjs/jwt');
const accessSecret = randomBytes(48).toString('hex');
const refreshSecret = randomBytes(48).toString('hex');
const children = new Map();
let mongo, postgres, prisma, directory, uri;
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlWQAAAAASUVORK5CYII=',
  'base64',
);

async function freePort() {
  const listener = net.createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return port;
}
async function api(port, route, method = 'GET', body, token) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(
    `http://127.0.0.1:${port === 3180 || port === 3181 ? 3183 : port}/api${route}`,
    {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    },
  );
  const result = {
    status: response.status,
    body: response.status === 204 ? undefined : await response.json(),
  };
  return result;
}
function status(result, expected, label) {
  assert.equal(
    result.status,
    expected,
    `${label}: ${JSON.stringify(result.body)}`,
  );
  return result.body;
}
async function upload(buffer, mime = 'image/png', kind = 'avatar', token) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), 'test.png');
  const response = await fetch(`http://127.0.0.1:3183/api/files?kind=${kind}`, {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  return { status: response.status, body: await response.json() };
}
async function stop(name) {
  const child = children.get(name);
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill();
  await exited;
}
async function start(name, port) {
  const child = spawn(process.execPath, [`dist/apps/${name}/main.js`], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: uri,
      MONGO_URL: mongo.getUri(
        name === 'account'
          ? 'readme-account-api-test'
          : 'readme-files-api-test',
      ),
      JWT_ACCESS_SECRET: accessSecret,
      JWT_REFRESH_SECRET: refreshSecret,
      FILE_STORAGE_URL: 'http://127.0.0.1:3182',
      ACCOUNT_URL: 'http://127.0.0.1:3180',
      BLOG_URL: 'http://127.0.0.1:3181',
      PUBLIC_API_URL: 'http://127.0.0.1:3183/api',
      UPLOAD_DIR: path.join(directory, 'files'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  children.set(name, child);
  let logs = '';
  child.stdout.on('data', (data) => {
    logs += data;
  });
  child.stderr.on('data', (data) => {
    logs += data;
  });
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/docs-json`);
      assert.equal(response.status, 200);
      break;
    } catch (error) {
      if (attempt > 100 || child.exitCode !== null)
        throw new Error(`${name}: ${logs}`, { cause: error });
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}
async function main() {
  try {
    const cache = path.join(root, '.cache');
    await mkdir(cache, { recursive: true });
    directory = await mkdtemp(path.join(cache, 'api-test-'));
    mongo = await MongoMemoryServer.create({ binary: { version: '8.0.17' } });
    const EmbeddedPostgres = (await import('embedded-postgres')).default;
    const port = await freePort(),
      password = randomBytes(24).toString('hex');
    let pgLogs = '';
    postgres = new EmbeddedPostgres({
      databaseDir: path.join(directory, 'postgres'),
      user: 'readme_test',
      password,
      port,
      persistent: true,
      authMethod: 'scram-sha-256',
      autoRehydrateSymlinks: true,
      createPostgresUser: false,
      initdbFlags: ['--encoding=UTF8'],
      postgresFlags: ['-h', '127.0.0.1'],
      onLog: (value) => {
        pgLogs += value;
      },
      onError: (value) => {
        pgLogs += String(value);
      },
    });
    try {
      await postgres.initialise();
      await postgres.start();
    } catch (error) {
      throw new Error(pgLogs, { cause: error });
    }
    await postgres.createDatabase('readme_api_test');
    uri = `postgresql://readme_test:${password}@127.0.0.1:${port}/readme_api_test?schema=public`;
    const migration = spawnSync(
      process.execPath,
      ['tools/prisma.cjs', 'migrate', 'deploy'],
      {
        cwd: root,
        env: { ...process.env, DATABASE_URL: uri },
        encoding: 'utf8',
        windowsHide: true,
      },
    );
    if (migration.status !== 0)
      throw new Error(migration.stderr || migration.stdout);
    prisma = new PrismaClient({ datasources: { db: { url: uri } } });
    await start('file-storage', 3182);
    await start('account', 3180);
    await start('blog', 3181);
    await start('api-gateway', 3183);

    const avatar = status(await upload(png), 201, 'anonymous avatar upload');
    status(await upload(Buffer.from('not an image')), 400, 'fake image');
    status(
      await upload(png, 'image/png', 'photo'),
      401,
      'anonymous publication image',
    );
    status(
      await upload(Buffer.concat([png, Buffer.alloc(600 * 1024)])),
      400,
      'oversized avatar',
    );
    const invalid = status(
      await api(3180, '/users/register', 'POST', {
        email: 'bad',
        name: 'x',
        password: 'x',
      }),
      400,
      'invalid registration',
    );
    assert.ok(invalid.message.length >= 3);
    const users = [],
      tokens = [];
    for (const [index, name] of [
      'Alice Reader',
      'Bob Reader',
      'Carol Reader',
    ].entries()) {
      const email = `reader${index}@example.com`;
      users.push(
        status(
          await api(3180, '/users/register', 'POST', {
            email,
            name,
            password: 'secret12',
            ...(index === 0 ? { avatarId: avatar.id } : {}),
          }),
          201,
          'register',
        ),
      );
      const pair = status(
        await api(3180, '/auth/login', 'POST', { email, password: 'secret12' }),
        200,
        'login',
      );
      assert.ok(pair.accessToken && pair.refreshToken);
      tokens.push(pair);
      assert.equal(users[index].passwordHash, undefined);
    }
    const [alice, bob, carol] = users,
      [a, b, c] = tokens;
    status(await api(3180, '/auth/check'), 401, 'anonymous auth check');
    assert.equal(
      status(
        await api(3180, '/auth/check', 'GET', undefined, a.accessToken),
        200,
        'auth check',
      ).id,
      alice.id,
    );
    status(
      await api(3180, '/auth/check', 'GET', undefined, a.refreshToken),
      401,
      'refresh cannot be used as access',
    );
    status(
      await api(
        3180,
        '/users/register',
        'POST',
        {
          email: 'other@example.com',
          name: 'Other Reader',
          password: 'secret12',
        },
        a.accessToken,
      ),
      403,
      'registered client cannot register',
    );
    status(
      await api(3180, '/auth/login', 'POST', {
        email: alice.email,
        password: 'wrong123',
      }),
      401,
      'wrong password',
    );
    const jwt = new JwtService({ secret: accessSecret });
    const expired = jwt.sign(
      { sub: alice.id, email: alice.email, tokenUse: 'access' },
      { issuer: 'readme', audience: 'readme-api', expiresIn: -1 },
    );
    status(
      await api(3180, '/auth/check', 'GET', undefined, expired),
      401,
      'expired token',
    );

    const linkData = {
      type: 'link',
      url: 'https://example.com',
      tags: ['Node', 'node', 'TypeScript'],
    };
    status(await api(3181, '/posts', 'POST', linkData), 401, 'anonymous post');
    status(
      await api(
        3181,
        '/posts',
        'POST',
        { ...linkData, authorId: bob.id },
        a.accessToken,
      ),
      400,
      'author cannot be impersonated',
    );
    const link = status(
      await api(3181, '/posts', 'POST', linkData, a.accessToken),
      201,
      'link',
    );
    assert.equal(link.authorId, alice.id);
    assert.equal(link.author.name, alice.name);
    assert.equal(link.author.email, alice.email);
    assert.deepEqual(link.tags, ['node', 'typescript']);
    assert.equal(link.createdAt, link.publishedAt);
    const videoData = {
      type: 'video',
      title: 'A practical TypeScript video',
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    };
    const video = status(
      await api(3181, '/posts', 'POST', videoData, a.accessToken),
      201,
      'video',
    );
    const textData = {
      type: 'text',
      title: 'Useful TypeScript notes for readers',
      announcement: 'x'.repeat(50),
      text: 'x'.repeat(100),
    };
    status(
      await api(3181, '/posts', 'POST', textData, a.accessToken),
      201,
      'text',
    );
    status(
      await api(
        3181,
        '/posts',
        'POST',
        {
          type: 'quote',
          quote: 'Programs must be written for people to read.',
          quoteAuthor: 'Harold Abelson',
        },
        a.accessToken,
      ),
      201,
      'quote',
    );
    status(
      await api(
        3181,
        '/posts',
        'POST',
        { type: 'photo', photoId: avatar.id },
        a.accessToken,
      ),
      201,
      'photo',
    );
    for (const data of [
      { ...videoData, title: 'short' },
      {
        ...videoData,
        videoUrl: 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      },
      { ...textData, text: 'short' },
      { type: 'quote', quote: 'short', quoteAuthor: 'x' },
      { type: 'photo', photoId: randomUUID() },
      { ...linkData, url: 'javascript:alert(1)' },
      { ...linkData, tags: Array(9).fill('node') },
      { ...linkData, tags: ['1node'] },
    ])
      status(
        await api(3181, '/posts', 'POST', data, a.accessToken),
        400,
        'post validation',
      );
    const route = `/posts/${link.id}`;
    status(
      await api(
        3181,
        route,
        'PATCH',
        { description: 'Not yours' },
        b.accessToken,
      ),
      403,
      'foreign edit',
    );
    status(
      await api(3181, route, 'DELETE', undefined, b.accessToken),
      403,
      'foreign delete',
    );
    status(
      await api(3181, route, 'PATCH', { type: 'quote' }, a.accessToken),
      400,
      'immutable type',
    );
    status(
      await api(
        3181,
        `/posts/${video.id}`,
        'PATCH',
        { title: 'short' },
        a.accessToken,
      ),
      400,
      'partial update validates merged content',
    );
    const draft = status(
      await api(
        3181,
        '/posts',
        'POST',
        { ...linkData, status: 'draft' },
        a.accessToken,
      ),
      201,
      'draft',
    );
    status(await api(3181, `/posts/${draft.id}`), 404, 'private draft');
    status(
      await api(3181, `/posts/${draft.id}`, 'GET', undefined, b.accessToken),
      404,
      'foreign draft',
    );
    status(
      await api(3181, `/posts/${draft.id}`, 'GET', undefined, a.accessToken),
      200,
      'own draft',
    );
    assert.equal(
      status(
        await api(3181, '/posts/drafts', 'GET', undefined, a.accessToken),
        200,
        'drafts',
      ).items.length,
      1,
    );
    status(
      await api(
        3181,
        `/posts/${draft.id}/likes`,
        'PUT',
        undefined,
        a.accessToken,
      ),
      404,
      'no draft likes',
    );
    console.log(
      'PASS: JWT access checks, five post types, image validation, ownership and draft privacy',
    );

    const comment = status(
      await api(
        3181,
        `${route}/comments`,
        'POST',
        { text: 'A useful comment from another reader.' },
        b.accessToken,
      ),
      201,
      'comment',
    );
    status(
      await api(
        3181,
        `${route}/comments`,
        'POST',
        { text: 'short' },
        b.accessToken,
      ),
      400,
      'comment length',
    );
    status(
      await api(
        3181,
        `${route}/comments/${comment.id}`,
        'DELETE',
        undefined,
        a.accessToken,
      ),
      403,
      'foreign comment',
    );
    status(
      await api(
        3181,
        `${route}/comments/${comment.id}`,
        'DELETE',
        undefined,
        b.accessToken,
      ),
      204,
      'own comment',
    );
    await prisma.comment.createMany({
      data: Array.from({ length: 53 }, () => ({
        id: randomUUID(),
        postId: link.id,
        authorId: bob.id,
        text: 'A comment for pagination testing.',
      })),
    });
    const comments = status(
      await api(3181, `${route}/comments`),
      200,
      'comments page',
    );
    assert.equal(comments.items.length, 50);
    assert.equal(comments.total, 53);
    assert.equal(
      status(
        await api(3181, `${route}/comments?page=2`),
        200,
        'second comments page',
      ).items.length,
      3,
    );
    for (const result of await Promise.all(
      Array.from({ length: 4 }, () =>
        api(3181, `${route}/likes`, 'PUT', undefined, b.accessToken),
      ),
    ))
      status(result, 204, 'idempotent like');
    assert.equal(
      status(await api(3181, route), 200, 'liked post').likesCount,
      1,
    );
    status(
      await api(3181, `${route}/likes`, 'PUT', undefined, a.accessToken),
      204,
      'second like',
    );
    assert.equal(
      status(await api(3181, '/posts?sort=likes'), 200, 'likes sort').items[0]
        .id,
      link.id,
    );
    assert.equal(
      status(await api(3181, '/posts?sort=comments'), 200, 'comments sort')
        .items[0].commentsCount,
      53,
    );
    status(
      await api(3181, `${route}/likes`, 'DELETE', undefined, b.accessToken),
      204,
      'unlike',
    );
    const repost = status(
      await api(3181, `${route}/reposts`, 'POST', undefined, b.accessToken),
      201,
      'repost',
    );
    assert.equal(repost.originalId, link.id);
    assert.equal(repost.originalAuthorId, alice.id);
    assert.equal(repost.authorId, bob.id);
    assert.equal(repost.isRepost, true);
    status(
      await api(3181, `${route}/reposts`, 'POST', undefined, b.accessToken),
      409,
      'duplicate repost',
    );
    status(
      await api(3181, `${route}/reposts`, 'POST', undefined, a.accessToken),
      400,
      'self repost',
    );
    await prisma.post.createMany({
      data: Array.from({ length: 27 }, (_, index) => ({
        id: randomUUID(),
        authorId: alice.id,
        type: 'text',
        title: `Quasar publication number ${index}`,
        announcement: 'x'.repeat(50),
        text: 'x'.repeat(100),
        tags: ['quasar'],
      })),
    });
    assert.equal(
      status(await api(3181, '/posts'), 200, 'default page').items.length,
      25,
    );
    assert.equal(
      status(await api(3181, '/posts?limit=10&page=2'), 200, 'custom page')
        .items.length,
      10,
    );
    assert.equal(
      status(await api(3181, '/posts/search?query=Quasar'), 200, 'search cap')
        .length,
      20,
    );
    const tagged = status(
      await api(3181, '/posts?tag=QUASAR&type=text'),
      200,
      'tag and type',
    );
    assert.equal(tagged.total, 27);
    const bobPosts = status(
      await api(3181, `/posts?authorId=${bob.id}`),
      200,
      'author filter',
    );
    assert.ok(bobPosts.items.every((post) => post.authorId === bob.id));
    status(await api(3181, '/posts?limit=26'), 400, 'page limit');
    status(await api(3181, '/posts?page=bad'), 400, 'invalid page');
    status(await api(3181, '/posts/not-a-uuid'), 400, 'UUID pipe');
    console.log(
      'PASS: comments, concurrent unique likes, reposts, filtering, sorting, search and pagination',
    );

    const bobPost = status(
      await api(3181, '/posts', 'POST', linkData, b.accessToken),
      201,
      'Bob post',
    );
    const carolPost = status(
      await api(3181, '/posts', 'POST', linkData, c.accessToken),
      201,
      'Carol post',
    );
    status(
      await api(
        3180,
        `/users/${alice.id}/subscribe`,
        'POST',
        undefined,
        a.accessToken,
      ),
      400,
      'self subscription',
    );
    status(
      await api(
        3180,
        `/users/${bob.id}/subscribe`,
        'POST',
        undefined,
        a.accessToken,
      ),
      204,
      'subscribe',
    );
    status(
      await api(
        3180,
        `/users/${bob.id}/subscribe`,
        'POST',
        undefined,
        a.accessToken,
      ),
      204,
      'duplicate subscribe',
    );
    assert.equal(
      status(await api(3180, `/users/${bob.id}`), 200, 'subscriber count')
        .subscribersCount,
      1,
    );
    const feed = status(
      await api(3181, '/posts/feed', 'GET', undefined, a.accessToken),
      200,
      'feed',
    );
    assert.ok(feed.items.some((post) => post.id === bobPost.id));
    assert.ok(feed.items.every((post) => post.authorId !== carol.id));
    status(
      await api(
        3180,
        `/users/${bob.id}/subscribe`,
        'DELETE',
        undefined,
        a.accessToken,
      ),
      204,
      'unsubscribe',
    );
    assert.equal(
      status(await api(3180, `/users/${bob.id}`), 200, 'unsubscribed count')
        .subscribersCount,
      0,
    );
    assert.ok(
      status(
        await api(3181, '/posts/feed', 'GET', undefined, a.accessToken),
        200,
        'updated feed',
      ).items.every((post) => post.authorId === alice.id),
    );

    const rotated = status(
      await api(3180, '/auth/refresh', 'POST', {
        refreshToken: b.refreshToken,
      }),
      200,
      'refresh',
    );
    status(
      await api(3180, '/auth/refresh', 'POST', {
        refreshToken: b.refreshToken,
      }),
      401,
      'refresh replay',
    );
    status(
      await api(3180, '/auth/logout', 'POST', {
        refreshToken: rotated.refreshToken,
      }),
      204,
      'logout',
    );
    status(
      await api(3180, '/auth/refresh', 'POST', {
        refreshToken: rotated.refreshToken,
      }),
      401,
      'revoked token',
    );
    status(
      await api(
        3180,
        '/auth/password',
        'PATCH',
        { currentPassword: 'wrong123', newPassword: 'newsecret12' },
        a.accessToken,
      ),
      401,
      'current password',
    );
    status(
      await api(
        3180,
        '/auth/password',
        'PATCH',
        { currentPassword: 'secret12', newPassword: 'newsecret12' },
        a.accessToken,
      ),
      204,
      'change password',
    );
    status(
      await api(3180, '/auth/refresh', 'POST', {
        refreshToken: a.refreshToken,
      }),
      401,
      'password change revokes sessions',
    );
    status(
      await api(3180, '/auth/login', 'POST', {
        email: alice.email,
        password: 'secret12',
      }),
      401,
      'old password',
    );
    const newPair = status(
      await api(3180, '/auth/login', 'POST', {
        email: alice.email,
        password: 'newsecret12',
      }),
      200,
      'new password',
    );
    console.log(
      'PASS: subscriptions, feed, refresh rotation/replay, logout and password change',
    );

    await stop('account');
    await stop('blog');
    await stop('file-storage');
    await start('file-storage', 3182);
    await start('account', 3180);
    await start('blog', 3181);
    status(
      await api(3180, '/auth/check', 'GET', undefined, newPair.accessToken),
      200,
      'user persisted',
    );
    status(await api(3181, `/posts/${carolPost.id}`), 200, 'post persisted');
    const download = await fetch(
      `http://127.0.0.1:3182/api/files/${avatar.id}/content`,
    );
    assert.equal(download.status, 200);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
    status(
      await api(3181, route, 'DELETE', undefined, newPair.accessToken),
      204,
      'delete own post',
    );
    assert.equal(await prisma.comment.count({ where: { postId: link.id } }), 0);
    assert.equal(await prisma.like.count({ where: { postId: link.id } }), 0);
    const profile = status(
      await api(3180, `/users/${alice.id}`),
      200,
      'aggregated profile',
    );
    assert.equal(typeof profile.postsCount, 'number');
    assert.ok(profile.avatarUrl.includes('/api/files/'));
    const image = await fetch(profile.avatarUrl);
    assert.equal(image.status, 200);
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
    console.log(
      'PASS: API Gateway aggregation, media, profile counters and persistence',
    );
  } finally {
    for (const name of children.keys()) await stop(name);
    await prisma?.$disconnect();
    await postgres?.stop();
    await mongo?.stop();
    if (
      directory &&
      path
        .resolve(directory)
        .startsWith(path.resolve(root, '.cache') + path.sep)
    )
      await rm(directory, { recursive: true, force: true });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
