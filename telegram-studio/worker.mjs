import { DurableObject } from 'cloudflare:workers';

const ROOT = '/telegram-studio';
const NO_CACHE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const MAX_IMAGE = 900_000;
const CONTACT_KEYBOARD = { inline_keyboard: [[{
  text: 'Написать в Telegram', url: 'https://t.me/razim954'
}]] };
const escapeHtml = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function json(value, status = 200) {
  return Response.json(value, { status, headers: NO_CACHE });
}

function credential(request) {
  const authorization = request.headers.get('Authorization') ?? '';
  if (authorization.startsWith('Bearer ')) return authorization.slice(7);
  if (!authorization.startsWith('Basic ')) return '';
  try {
    const fields = atob(authorization.slice(6));
    return fields.startsWith('editor:') ? fields.slice(7) : '';
  } catch {
    return '';
  }
}

async function authorized(request, secret) {
  if (!secret || secret.length < 32) return false;
  const incoming = credential(request);
  if (!incoming || incoming.length > 256) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([incoming, secret].map(async value =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))));
  return a.reduce((difference, byte, index) => difference | (byte ^ b[index]), 0) === 0;
}

function validPost(post) {
  return /^[a-z0-9][a-z0-9-]{0,79}$/.test(post?.id ?? '') &&
    typeof post.caption === 'string' && post.caption.trim() && post.caption.length <= 1024 &&
    typeof post.publishAt === 'string' && Number.isFinite(Date.parse(post.publishAt)) &&
    /(?:Z|[+-]\d\d:\d\d)$/.test(post.publishAt);
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path !== ROOT && !path.startsWith(ROOT + '/')) return json({ error: 'Not found' }, 404);
    if (!await authorized(request, env.STUDIO_EDITOR_KEY)) {
      return new Response('Authentication required', { status: 401, headers: {
        ...NO_CACHE, 'WWW-Authenticate': 'Basic realm="BRAZKA Telegram Studio", charset="UTF-8"'
      } });
    }
    const queue = env.QUEUE.getByName('telegram');
    if (request.method === 'GET' && (path === ROOT || path === ROOT + '/')) {
      const rows = await queue.list();
      const states = { queued: 'В очереди', sending: 'Отправляется', sent: 'Опубликован',
        failed: 'Ошибка', uncertain: 'Проверить вручную', canceled: 'Отменён' };
      const entries = rows.map(row => {
        const when = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short',
          timeZone: 'Asia/Vladivostok' }).format(row.publish_at);
        return '<article><img loading="lazy" alt="" src="' + ROOT + '/cards/' + escapeHtml(row.id) +
          '.jpg"><div><h2>' + escapeHtml(row.caption.split('\n')[0]) + '</h2><p>' +
          escapeHtml(when) + ' · ' + states[row.state] + '</p><pre>' + escapeHtml(row.caption) +
          '</pre></div></article>';
      }).join('');
      return new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Telegram · BRAZKA</title><style>body{margin:0 auto;padding:24px;max-width:850px;background:#171224;color:#fff4df;font:16px system-ui}article{display:flex;gap:20px;margin-bottom:22px;padding:14px;background:#251d3a;border-radius:12px}img{width:min(38%,200px);height:auto;object-fit:contain;align-self:start}h2{font-size:18px;margin:0}p{color:#d2bce9}pre{white-space:pre-wrap;font:inherit}article>div{min-width:0;overflow-wrap:anywhere}</style><h1>Очередь Telegram</h1>' +
        (entries || '<p>В очереди пока пусто.</p>'), { headers: {
        ...NO_CACHE, 'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'"
      } });
    }
    if (path === ROOT + '/posts' && request.method === 'GET') return json(await queue.list());
    if (path === ROOT + '/posts' && request.method === 'POST') {
      if (!request.headers.get('Authorization')?.startsWith('Bearer ')) return json({ error: 'Bearer required' }, 403);
      const length = Number(request.headers.get('Content-Length'));
      if (length > MAX_IMAGE + 12_000) return json({ error: 'Upload too large' }, 413);
      if (!request.headers.get('Content-Type')?.includes('multipart/form-data')) {
        return json({ error: 'Expected multipart form' }, 415);
      }
      const upload = await request.formData().catch(() => null);
      let data;
      try { data = JSON.parse(upload?.get('post')); } catch { return json({ error: 'Invalid post' }, 400); }
      const image = upload?.get('image');
      if (!validPost(data) || !(image instanceof File) || image.type !== 'image/jpeg' ||
          image.size > MAX_IMAGE || image.size < 4) return json({ error: 'Invalid post or JPEG' }, 400);
      const bytes = await image.arrayBuffer();
      const start = new Uint8Array(bytes, 0, 2);
      if (start[0] !== 255 || start[1] !== 216) return json({ error: 'Invalid JPEG' }, 400);
      if (!await queue.add(data, bytes)) return json({ error: 'Post ID already exists' }, 409);
      return json({ id: data.id, state: 'queued' }, 201);
    }
    const card = path.match(/^\/telegram-studio\/cards\/([a-z0-9-]+)\.jpg$/);
    if (card && request.method === 'GET') {
      const image = await queue.image(card[1]);
      if (image) return new Response(image, { headers: { ...NO_CACHE, 'Content-Type': 'image/jpeg' } });
    }
    const post = path.match(/^\/telegram-studio\/posts\/([a-z0-9-]+)$/);
    if (post && request.method === 'DELETE' && request.headers.get('Authorization')?.startsWith('Bearer ')) {
      if (await queue.cancel(post[1])) return json({ state: 'canceled' });
      return json({ error: 'Post is no longer queued' }, 409);
    }
    return json({ error: 'Not found' }, 404);
  },

  async scheduled(_event, env) {
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHANNEL) return;
    await env.QUEUE.getByName('telegram').publish();
  }
};

export class EditorialQueue extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY, caption TEXT NOT NULL, buttons TEXT NOT NULL, publish_at INTEGER NOT NULL,
      image BLOB NOT NULL, state TEXT NOT NULL DEFAULT 'queued', started_at INTEGER, telegram_id INTEGER
    )`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS queue_due ON posts (state, publish_at)');
  }

  list() {
    return this.sql.exec('SELECT id, caption, publish_at, state, telegram_id FROM posts ORDER BY publish_at DESC LIMIT 50').toArray();
  }

  async add(post, image) {
    const [inserted] = this.sql.exec(`INSERT OR IGNORE INTO posts (id, caption, buttons, publish_at, image)
      VALUES (?, ?, ?, ?, ?) RETURNING id`, post.id, post.caption,
      JSON.stringify(CONTACT_KEYBOARD.inline_keyboard.flat()), Date.parse(post.publishAt), image).toArray();
    if (inserted) await this.armNext();
    return Boolean(inserted);
  }

  async armNext() {
    if (!this.env.TELEGRAM_BOT_TOKEN || !this.env.TELEGRAM_CHANNEL) return;
    const [next] = this.sql.exec("SELECT MIN(publish_at) AS due FROM posts WHERE state = 'queued'").toArray();
    if (next.due !== null) {
      const [sending] = this.sql.exec("SELECT 1 AS active FROM posts WHERE state = 'sending' LIMIT 1").toArray();
      const earliest = Date.now() + (sending ? 20_000 : 1000);
      await this.ctx.storage.setAlarm(Math.max(earliest, next.due));
    }
  }

  async alarm() {
    if (!this.env.TELEGRAM_BOT_TOKEN || !this.env.TELEGRAM_CHANNEL) return;
    await this.publish();
    await this.armNext();
  }

  image(id) {
    return this.sql.exec('SELECT image FROM posts WHERE id = ?', id).toArray()[0]?.image;
  }

  cancel(id) {
    return Boolean(this.sql.exec(`UPDATE posts SET state = 'canceled' WHERE id = ? AND state = 'queued'
      RETURNING id`, id).toArray().length);
  }

  async publish() {
    const now = Date.now();
    // A timeout can happen after Telegram accepted the post. Require inspection before resending.
    this.sql.exec("UPDATE posts SET state = 'uncertain' WHERE state = 'sending' AND started_at < ?", now - 300_000);
    const [post] = this.sql.exec(`UPDATE posts SET state = 'sending', started_at = ?
      WHERE id = (SELECT id FROM posts WHERE state = 'queued' AND publish_at <= ? ORDER BY publish_at, id LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM posts WHERE state = 'sending')
      RETURNING id, caption, image`, now, now).toArray();
    if (!post) return;
    let state = 'uncertain';
    let messageId = null;
    try {
      const data = new FormData();
      data.set('chat_id', this.env.TELEGRAM_CHANNEL);
      data.set('caption', post.caption);
      data.set('photo', new Blob([post.image], { type: 'image/jpeg' }), 'brazka.jpg');
      data.set('reply_markup', JSON.stringify(CONTACT_KEYBOARD));
      const response = await fetch('https://api.telegram.org/bot' + this.env.TELEGRAM_BOT_TOKEN + '/sendPhoto',
        { method: 'POST', body: data, signal: AbortSignal.timeout(15_000) });
      const result = await response.json();
      if (result.ok && Number.isInteger(result.result?.message_id)) {
        state = 'sent';
        messageId = result.result.message_id;
      } else if (result.ok === false && [400, 401, 403, 429].includes(result.error_code)) {
        state = 'failed';
      }
    } catch {
      // Do not log URLs or error details that may contain the bot token.
    }
    this.sql.exec("UPDATE posts SET state = ?, telegram_id = ? WHERE id = ? AND state = 'sending'",
      state, messageId, post.id);
  }
}
