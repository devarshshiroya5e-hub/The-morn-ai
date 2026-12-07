import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAiMessageBlocks } from '../src/components/AiMessageContent';

test('AI message parser renders Markdown emphasis as safe text nodes', () => {
  const blocks = parseAiMessageBlocks('### Recommendation\nPrioritize **customer validation** and *measure* weekly.');
  assert.equal(blocks.length, 2);
  assert.ok(blocks[0].type === 'heading');
  assert.ok(blocks[1].type === 'paragraph');
  assert.deepEqual(blocks[1], {
    type: 'paragraph',
    children: [
      { type: 'text', value: 'Prioritize ' },
      { type: 'strong', value: 'customer validation' },
      { type: 'text', value: ' and ' },
      { type: 'emphasis', value: 'measure' },
      { type: 'text', value: ' weekly.' },
    ],
  });
});

test('AI message parser handles ordered and unordered lists', () => {
  const blocks = parseAiMessageBlocks('- **Validate** demand\n- Interview 5 users\n\n1. Set a hypothesis\n2. Record evidence');
  assert.equal(blocks.length, 2);
  assert.ok(blocks[0].type === 'list');
  assert.equal(blocks[0].ordered, false);
  assert.equal(blocks[0].items.length, 2);
  assert.ok(blocks[1].type === 'list');
  assert.equal(blocks[1].ordered, true);
  assert.equal(blocks[1].items.length, 2);
});

test('AI message parser preserves fenced code and treats HTML as plain text', () => {
  const blocks = parseAiMessageBlocks('```ts\nconst safe = true;\n```\n\n<script>alert(1)</script>');
  assert.deepEqual(blocks[0], { type: 'code-block', language: 'ts', value: 'const safe = true;' });
  assert.deepEqual(blocks[1], {
    type: 'paragraph',
    children: [{ type: 'text', value: '<script>alert(1)</script>' }],
  });
});
