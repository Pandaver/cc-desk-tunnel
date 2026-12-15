import { attachmentOf, isClaudePicture, isWindowsPath } from '@cc-desk-tunnel/protocol';

// A file put in a message is its path in double quotes: where it was put on the user's computer, for Claude to read it
// there, or on the service, if it was uploaded (see attachments.ts of the protocol). The window shows such a path as the
// file it is; what is sent, kept and copied is still the text.
export type Piece = { text: string } | { path: string };

// The paths of the computer the session's project is on: a drive path on Windows; elsewhere an absolute path of more
// than one part, so that a quoted "/command" stays words. An uploaded file's is the service's, whatever the computer.
const quoted = /@?"([A-Za-z]:\\[^"\r\n]*|\/[^"\r\n/]+\/[^"\r\n]*)"/g;

export function pieces(text: string, windows: boolean): Piece[] {
  const result: Piece[] = [];
  let at = 0;
  for (const match of text.matchAll(quoted)) {
    const uploaded = !!attachmentOf(match[1]);
    if (!uploaded && isWindowsPath(match[1]) !== windows) continue;
    // An @ before any other file is a word of the user's own.
    const start = match.index + (!uploaded && match[0].startsWith('@') ? 1 : 0);
    if (start > at) result.push({ text: text.slice(at, start) });
    result.push({ path: match[1] });
    at = match.index + match[0].length;
  }
  if (at < text.length) result.push({ text: text.slice(at) });
  return result;
}
// `where` says which computer a path is on, when that is not the session's; an uploaded file's path needs no such word.
export function quote(path: string, where = '') {
  if (!attachmentOf(path)) return `"${path}"${where}`;
  return `${isClaudePicture(path) ? '@' : ''}"${path}"`;
}
export const fileName = (path: string) =>
  attachmentOf(path)?.name.slice(9) ?? (path.split(/[\\/]/).filter(Boolean).at(-1) || path);

// The uploaded files of a message and its words, for a box of plain text, which shows the files beside the words; put
// together again, the files come first.
export function apart(text: string) {
  const uploads: string[] = [];
  const words = text.replace(/@?"([^"\r\n]+)"[ \n]?/g, (found, path: string) => {
    if (!attachmentOf(path)) return found;
    uploads.push(path);
    return '';
  });
  return { uploads, words };
}
export const together = (uploads: string[], words: string) =>
  [uploads.map((path) => quote(path)).join(' '), words].filter(Boolean).join('\n');
// A message in one line: its uploaded files by their names, then the first line of its words.
export function firstLine(text: string) {
  const { uploads, words } = apart(text);
  return [...uploads.map((path) => `[${fileName(path)}]`), words.split(/\r\n?|\n/, 1)[0]]
    .filter(Boolean)
    .join(' ');
}
