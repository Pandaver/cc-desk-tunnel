// A file uploaded for a message: the service keeps it with the session and answers with its path there,
// `<data directory>/attachments/<session>/<eight hex digits>-<its name>`. A message holds that path in double quotes like
// any file's. A picture's has an @ before it, for which Claude Code puts the picture itself in the message: Claude sees it
// without a call of its tools.
export const ATTACHMENT_LIMIT = 20 * 1024 * 1024;
export type Attachment = { sessionId: string; name: string };

const uploaded =
  /[\\/]attachments[\\/]([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})[\\/]([0-9a-f]{8}-[^\\/"\r\n]+)$/;
export function attachmentOf(path: string): Attachment | null {
  const found = uploaded.exec(path);
  return found && { sessionId: found[1], name: found[2] };
}
// The kinds Claude Code's Read takes as pictures.
export const isClaudePicture = (name: string) => /\.(?:png|jpe?g|gif|webp)$/i.test(name);
