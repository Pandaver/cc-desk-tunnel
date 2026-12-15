import { ATTACHMENT_LIMIT, isClaudePicture } from '@cc-desk-tunnel/protocol';
import { browserEndpoint } from './browser-api.ts';
import { t } from './i18n.ts';

async function browserUpload(sessionId: string, file: File) {
  const tooLarge = () => new Error(t('session:composer.uploadTooLarge', { name: file.name }));
  if (file.size > ATTACHMENT_LIMIT) throw tooLarge();
  const url = browserEndpoint('attachments');
  url.search = new URLSearchParams({ session: sessionId, name: file.name }).toString();
  const response = await fetch(url, {
    method: 'POST',
    mode: 'same-origin',
    credentials: 'same-origin',
    redirect: 'error',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
    signal: AbortSignal.timeout(300_000),
  }).catch(() => undefined);
  if (response?.status === 413) throw tooLarge();
  const path = response?.ok ? ((await response.json()) as { path?: unknown }).path : undefined;
  if (typeof path !== 'string')
    throw new Error(t('session:composer.uploadFailed', { name: file.name }));
  return path;
}

// The path a file put in a message goes by. A browser uploads every file. The desktop uploads pictures, so that Claude
// sees them in the message; any other file is on this computer and stays there, for Claude to work on the file itself.
// A picture the service does not take (one from before it took any, a proxy that refuses its size) is read where it is
// as well: one that was only on the clipboard is saved on this computer first.
export async function pathForMessage(sessionId: string, file: File | string) {
  const desktop = window.desktop;
  if (!desktop) return browserUpload(sessionId, file as File);
  const path = typeof file === 'string' ? file : desktop.pathForFile(file);
  if (path && !isClaudePicture(path)) return path;
  if (path) return desktop.uploadPicture(sessionId, path).catch(() => path);
  const { name, type } = file as File;
  const bytes = new Uint8Array(await (file as File).arrayBuffer());
  return desktop
    .uploadPicture(sessionId, { name, bytes })
    .catch(() => desktop.saveImage(type, bytes));
}
