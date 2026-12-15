import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { lstat, mkdir, readFile, rm } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ATTACHMENT_LIMIT } from '@cc-desk-tunnel/protocol';

// The files uploaded for messages (see attachments.ts of the protocol), a directory for each session, removed with it.
// Claude Code may read them and not change them (see confinement.ts): the service, which is not confined, reads them
// back for the clients, and a link put there would have it hand out its own secrets.
export const ATTACHMENTS = 'attachments';

// A name is made here: of the one the client gives only letters, digits and a few signs stay, so that it is one part of a
// path, needs no quoting, and cannot be another file's.
const named = /^[0-9a-f]{8}-[\p{L}\p{M}\p{N}._-]+$/u;
function nameFor(given: string) {
  const name = given
    .split(/[\\/]/)
    .at(-1)!
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '_');
  const extension = /\.[a-z0-9]{1,12}$/i.exec(name)?.[0] ?? '';
  const stem = [...name.slice(0, name.length - extension.length)].slice(0, 50).join('');
  return `${randomBytes(4).toString('hex')}-${stem || 'file'}${extension}`;
}

// What a picture is by its first bytes, whatever its name says. Nothing else is sent back: a page or an SVG would run in
// the browser as the service's own.
function pictureType(data: Buffer) {
  if (data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (/^GIF8[79]a/.test(data.toString('latin1', 0, 6))) return 'image/gif';
  if (/^RIFF[^]{4}WEBP/.test(data.toString('latin1', 0, 12))) return 'image/webp';
  return undefined;
}

export class Attachments {
  private directory: string;
  private known: (sessionId: string) => boolean;
  constructor(dataDir: string, known: (sessionId: string) => boolean) {
    this.directory = join(dataDir, ATTACHMENTS);
    this.known = known;
  }
  // Answers a client that is signed in: POST keeps the body as a file of the session, GET gives one of its pictures.
  async handle(request: IncomingMessage, response: ServerResponse) {
    const query = new URL(request.url ?? '/', 'http://localhost').searchParams;
    const sessionId = query.get('session') ?? '';
    const name = query.get('name') ?? '';
    // Only the ID of a session there is becomes part of a path.
    if (!this.known(sessionId)) return void response.writeHead(404).end();
    const directory = join(this.directory, sessionId);
    if (request.method === 'POST') return this.save(directory, name, request, response);
    if (request.method === 'GET' && named.test(name))
      return this.show(join(directory, name), response);
    response.writeHead(404).end();
  }
  private async save(
    directory: string,
    name: string,
    request: IncomingMessage,
    response: ServerResponse,
  ) {
    if (Number(request.headers['content-length'] ?? 0) > ATTACHMENT_LIMIT)
      return void response.writeHead(413, { Connection: 'close' }).end();
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const path = join(directory, nameFor(name));
    let size = 0;
    try {
      await pipeline(
        request,
        async function* (chunks: AsyncIterable<Buffer>) {
          for await (const chunk of chunks) {
            size += chunk.length;
            if (size > ATTACHMENT_LIMIT) throw new Error('Attachment too large');
            yield chunk;
          }
        },
        createWriteStream(path, { flags: 'wx', mode: 0o600 }),
      );
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ path }));
  }
  private async show(path: string, response: ServerResponse) {
    const found = await lstat(path).catch(() => undefined);
    const data = found?.isFile() ? await readFile(path) : undefined;
    const type = data && pictureType(data);
    if (!type) return void response.writeHead(404).end();
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': data.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(data);
  }
  remove(sessionId: string) {
    return rm(join(this.directory, sessionId), { recursive: true, force: true });
  }
}
