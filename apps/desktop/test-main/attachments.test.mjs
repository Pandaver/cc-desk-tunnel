import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apart, fileName, firstLine, pieces, quote, together } from '../src/attachments.ts';

test('quoted paths of the project computer are files, where they stand', () => {
  assert.deepEqual(pieces('看 "C:\\a b\\shot.png" 和"D:\\x.txt"。', true), [
    { text: '看 ' },
    { path: 'C:\\a b\\shot.png' },
    { text: ' 和' },
    { path: 'D:\\x.txt' },
    { text: '。' },
  ]);
  assert.deepEqual(pieces('"C:\\only.md"', true), [{ path: 'C:\\only.md' }]);
  assert.deepEqual(pieces('"/Users/me/a.png" ok', false), [
    { path: '/Users/me/a.png' },
    { text: ' ok' },
  ]);
});

test('other quotes stay words', () => {
  const words = (text, windows) => assert.deepEqual(pieces(text, windows), text ? [{ text }] : []);
  words('say "hello" and "/compact"', false);
  words('a POSIX "/Users/me/a.png" in a Windows session', true);
  words('"C:\\a.png" in a session on a Mac', false);
  words('"C:\\broken\nline"', true);
  words('', true);
});

test('a file goes by its name', () => {
  assert.equal(fileName('C:\\Users\\me\\Pictures\\a.png'), 'a.png');
  assert.equal(fileName('/home/me/notes/'), 'notes');
});

test('an uploaded file is shown as one on any computer, and stands apart from the words in a plain box', () => {
  const directory = '/data/state/attachments/1b4e28ba-2fa1-11d2-883f-0016d3cca427/';
  const picture = directory + '0a1b2c3d-shot.png';
  const file = directory + '0a1b2c3e-notes.pdf';
  assert.equal(quote(picture, ' (on PC)'), `@"${picture}"`);
  assert.equal(quote(file), `"${file}"`);
  assert.equal(fileName(picture), 'shot.png');
  for (const windows of [true, false])
    assert.deepEqual(pieces(`看 @"${picture}" 和 "${file}"`, windows), [
      { text: '看 ' },
      { path: picture },
      { text: ' 和 ' },
      { path: file },
    ]);
  // An @ before any other path is not the window's.
  assert.deepEqual(pieces('@"/Users/me/a.png"', false), [
    { text: '@' },
    { path: '/Users/me/a.png' },
  ]);
  for (const [uploads, words] of [
    [[picture, file], ' 两行\n"/etc/hosts"'],
    [[picture], ''],
    [[], '"D:\\a.txt" x'],
  ])
    assert.deepEqual(apart(together(uploads, words)), { uploads, words });
  assert.equal(firstLine(together([picture], '看看\n第二行')), '[shot.png] 看看');
});
