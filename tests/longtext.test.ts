import assert from 'node:assert/strict';
import test from 'node:test';
import { chunkSegments, segmentText } from '../shared/language';

const strip = (value: string) => value.replace(/\s+/gu, '');

/** A realistic long-form mixed Telugu/English script, ~9k characters. */
function longMixedText(chars = 9000): string {
  const block =
    'నమస్కారం అందరికీ. మన college లో today examination ఉంది. ' +
    'English is important for every student. ' +
    'ఈరోజు మనం కొత్త విషయాలు నేర్చుకోబోతున్నాం. ';
  return block.repeat(Math.ceil(chars / block.length)).slice(0, chars);
}

test('long mixed text is chunked without losing or duplicating characters', () => {
  const text = longMixedText(9000);
  const chunks = chunkSegments(segmentText(text), 400);

  assert.ok(chunks.length > 1, 'a 9k script must be split into many chunks');
  assert.equal(
    strip(chunks.map((chunk) => chunk.text).join('')),
    strip(text),
    'every character of the original script must survive chunking exactly once',
  );
  assert.deepEqual(
    chunks.map((chunk) => chunk.index),
    chunks.map((_, index) => index),
    'chunks must stay in original sentence order',
  );
});

test('no chunk exceeds the provider-safe size limit', () => {
  const chunks = chunkSegments(segmentText(longMixedText(6000)), 400);
  for (const chunk of chunks) {
    assert.ok(chunk.text.length <= 400, `chunk ${chunk.index} is ${chunk.text.length} chars`);
    assert.ok(chunk.chars <= 400, `chunk ${chunk.index} reports ${chunk.chars} chars`);
  }
});

test('bigger chunk sizes mean fewer requests for long text', () => {
  const segments = segmentText(longMixedText(9000));
  const small = chunkSegments(segments, 400).length;
  const large = chunkSegments(segments, 3000).length;
  assert.ok(large < small, `expected fewer chunks at 3000 chars (${large}) than 400 (${small})`);
});

test('an unpunctuated wall of text is still split within the limit', () => {
  const wall = 'నమస్కారం welcome to the platform '.repeat(200);
  const chunks = chunkSegments(segmentText(wall), 400);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) assert.ok(chunk.text.length <= 400);
  assert.equal(strip(chunks.map((chunk) => chunk.text).join('')), strip(wall));
});
