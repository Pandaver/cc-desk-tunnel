import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { ATTACHMENT_LIMIT, attachmentOf } from '@cc-desk-tunnel/protocol';
import { Attachments } from '../src/attachments.ts';

const png = new Uint8Array(Buffer.from('89504e470d0a1a0a0000', 'hex'));
async function fixture(t: TestContext) {
  const dataDir = mkdtempSync(join(tmpdir(), 'cc-attachments-'));
  const session: string = randomUUID();
  const attachments = new Attachments(dataDir, (id) => id === session);
  const server = createServer((request, response) => {
    attachments.handle(request, response).catch(() => response.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(dataDir, { recursive: true, force: true });
  });
  const url = (name: string, id = session) =>
    `http://127.0.0.1:${port}/?${new URLSearchParams({ session: id, name })}`;
  const upload = async (name: string, body: BodyInit = png, id: string = session) => {
    const response = await fetch(url(name, id), { method: 'POST', body });
    return { status: response.status, path: response.ok ? (await response.json()).path : '' };
  };
  return { dataDir, session, attachments, url, upload };
}

test('an uploaded file stays in the directory of its session whatever its name says', async (t) => {
  const { dataDir, session, attachments, upload } = await fixture(t);
  const directory = join(dataDir, 'attachments', session);
  for (const [given, kept] of [
    ['图 1.png', '图_1.png'],
    ['../../sessions.sqlite', 'sessions.sqlite'],
    ['..\\..\\a".png', 'a_.png'],
    ['..', '..'],
    ['', 'file'],
    ['x'.repeat(300) + '.png', 'x'.repeat(50) + '.png'],
  ]) {
    const { status, path } = await upload(given);
    assert.equal(status, 200);
    assert.equal(dirname(path), directory);
    assert.equal(basename(path).slice(9), kept);
    assert.deepEqual(attachmentOf(path), { sessionId: session, name: basename(path) });
    assert.deepEqual(new Uint8Array(readFileSync(path)), png);
  }
  for (const id of [randomUUID(), '..', ''])
    assert.equal((await upload('a.png', png, id)).status, 404);
  assert.deepEqual(readdirSync(join(dataDir, 'attachments')), [session]);
  await attachments.remove(session);
  assert.equal(existsSync(directory), false);
});

test('only pictures are sent back, by what they hold and not by their names', async (t) => {
  const { dataDir, session, url, upload } = await fixture(t);
  const show = async (name: string) => {
    const response = await fetch(url(name));
    await response.arrayBuffer();
    return { status: response.status, type: response.headers.get('content-type') };
  };
  const picture = basename((await upload('a.txt')).path);
  assert.deepEqual(await show(picture), { status: 200, type: 'image/png' });
  const page = basename((await upload('a.png', '<svg onload="alert(1)"/>')).path);
  assert.equal((await show(page)).status, 404);
  writeFileSync(join(dataDir, 'secret.png'), png);
  for (const name of [
    '../../secret.png',
    '..\\..\\secret.png',
    `${picture}/../${picture}`,
    session,
  ])
    assert.equal((await show(name)).status, 404);
});

test('a file over the limit is refused and leaves nothing behind', async (t) => {
  const { dataDir, session, url } = await fixture(t);
  const said = await fetch(url('a.bin'), {
    method: 'POST',
    body: Buffer.alloc(ATTACHMENT_LIMIT + 1),
  }).then(
    (response) => response.status,
    () => 413,
  );
  assert.equal(said, 413);
  // Sent in pieces, it does not say its size beforehand.
  await assert.rejects(
    fetch(url('a.bin'), {
      method: 'POST',
      body: new Blob([Buffer.alloc(ATTACHMENT_LIMIT + 1)]).stream(),
      duplex: 'half',
    } as RequestInit),
  );
  const directory = join(dataDir, 'attachments', session);
  assert.deepEqual(existsSync(directory) ? readdirSync(directory) : [], []);
});
