import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { summarizeTurn } from './transcript-usage.mjs';

const line = (obj) => JSON.stringify(obj);

const userPrompt = (text, uuid = 'u1') => ({
  type: 'user',
  uuid,
  message: { role: 'user', content: text },
});

const toolResult = (uuid = 'tr1') => ({
  type: 'user',
  uuid,
  message: {
    role: 'user',
    content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }],
  },
});

const assistantLine = ({ id, model = 'claude-sonnet-5-5', block, usage }) => ({
  type: 'assistant',
  uuid: `a-${id}-${block.type}`,
  message: {
    id,
    role: 'assistant',
    model,
    content: [block],
    usage,
  },
});

const usage = (input, output, cacheRead = 0, cacheWrite = 0) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: cacheRead,
  cache_creation_input_tokens: cacheWrite,
});

describe('summarizeTurn', () => {
  it('counts usage once per API message even when it is streamed over several lines', () => {
    const text = [
      line(userPrompt('hi')),
      line(assistantLine({ id: 'm1', block: { type: 'thinking', thinking: '...' }, usage: usage(2, 384, 100, 50) })),
      line(assistantLine({ id: 'm1', block: { type: 'text', text: 'Hello' }, usage: usage(2, 384, 100, 50) })),
      line(assistantLine({ id: 'm1', block: { type: 'tool_use', name: 'Read' }, usage: usage(2, 384, 100, 50) })),
    ].join('\n');

    const turn = summarizeTurn(text);

    assert.equal(turn.inputTokens, 2);
    assert.equal(turn.outputTokens, 384);
    assert.equal(turn.cacheReadTokens, 100);
    assert.equal(turn.cacheWriteTokens, 50);
  });

  it('sums separate API messages within the turn', () => {
    const text = [
      line(userPrompt('hi')),
      line(assistantLine({ id: 'm1', block: { type: 'text', text: 'a' }, usage: usage(10, 5) })),
      line(assistantLine({ id: 'm2', block: { type: 'text', text: 'b' }, usage: usage(20, 7) })),
    ].join('\n');

    const turn = summarizeTurn(text);

    assert.equal(turn.inputTokens, 30);
    assert.equal(turn.outputTokens, 12);
  });

  it('counts only messages after the last real user prompt; tool results do not start a new turn', () => {
    const text = [
      line(userPrompt('first question', 'u1')),
      line(assistantLine({ id: 'old', block: { type: 'text', text: 'old answer' }, usage: usage(100, 100) })),
      line(userPrompt('second question', 'u2')),
      line(assistantLine({ id: 'm1', block: { type: 'tool_use', name: 'Read' }, usage: usage(5, 1) })),
      line(toolResult('tr1')),
      line(assistantLine({ id: 'm2', block: { type: 'text', text: 'final answer' }, usage: usage(6, 2) })),
    ].join('\n');

    const turn = summarizeTurn(text);

    assert.equal(turn.inputTokens, 11);
    assert.equal(turn.outputTokens, 3);
    assert.equal(turn.prompt, 'second question');
    assert.equal(turn.replyText, 'final answer');
  });

  it('reports the model of the turn and ignores synthetic placeholder messages', () => {
    const text = [
      line(userPrompt('hi')),
      line(assistantLine({ id: 's1', model: '<synthetic>', block: { type: 'text', text: 'x' }, usage: usage(0, 0) })),
      line(assistantLine({ id: 'm1', model: 'claude-opus-5-5', block: { type: 'text', text: 'real' }, usage: usage(3, 4) })),
    ].join('\n');

    const turn = summarizeTurn(text);

    assert.equal(turn.model, 'claude-opus-5-5');
  });

  it('joins text blocks as the reply and ignores thinking and tool blocks', () => {
    const text = [
      line(userPrompt('hi')),
      line({
        type: 'assistant',
        uuid: 'a1',
        message: {
          id: 'm1',
          role: 'assistant',
          model: 'claude-sonnet-5-5',
          content: [
            { type: 'thinking', thinking: 'private' },
            { type: 'text', text: 'Part one.' },
            { type: 'tool_use', name: 'Read' },
            { type: 'text', text: 'Part two.' },
          ],
          usage: usage(1, 1),
        },
      }),
    ].join('\n');

    assert.equal(summarizeTurn(text).replyText, 'Part one.\nPart two.');
  });

  it('returns zeros and nulls for an empty transcript and skips lines that are not JSON', () => {
    const turn = summarizeTurn('not json\n\n');

    assert.equal(turn.inputTokens, 0);
    assert.equal(turn.outputTokens, 0);
    assert.equal(turn.model, null);
    assert.equal(turn.prompt, null);
    assert.equal(turn.replyText, '');
  });
});
