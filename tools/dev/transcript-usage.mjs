// Reads a Claude Code session transcript (JSONL) and summarises the latest turn: the model,
// token usage and the reply. Claude Code writes one JSONL line per content block, so one API
// message can appear several times with the same usage; usage is counted once per message id.

const SYNTHETIC_MODEL = '<synthetic>';

function parseLines(text) {
  const entries = [];
  for (const raw of String(text).split('\n')) {
    if (!raw.trim()) continue;
    try {
      entries.push(JSON.parse(raw));
    } catch {
      // A partially written line is skipped; the next Stop event will see it complete.
    }
  }
  return entries;
}

// A real prompt is typed text. Tool results are also `user` entries, but they do not start a turn.
function promptText(content) {
  if (typeof content === 'string') return content.trim() ? content : null;
  if (Array.isArray(content)) {
    const texts = content
      .filter((block) => block?.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text);
    return texts.length ? texts.join('\n') : null;
  }
  return null;
}

export function summarizeTurn(transcript) {
  const entries = parseLines(transcript);

  let turnStart = 0;
  let prompt = null;
  entries.forEach((entry, index) => {
    if (entry.type !== 'user' || entry.isMeta) return;
    const text = promptText(entry.message?.content);
    if (text !== null) {
      turnStart = index + 1;
      prompt = text;
    }
  });

  const messages = new Map();
  for (const entry of entries.slice(turnStart)) {
    const message = entry.type === 'assistant' ? entry.message : null;
    if (!message || message.model === SYNTHETIC_MODEL) continue;

    const current = messages.get(message.id) ?? { model: null, usage: null, texts: [] };
    current.model = message.model ?? current.model;
    current.usage = message.usage ?? current.usage;
    if (Array.isArray(message.content)) {
      for (const block of message.content) {
        if (block?.type === 'text' && typeof block.text === 'string') {
          current.texts.push(block.text);
        }
      }
    }
    messages.set(message.id, current);
  }

  const turn = {
    model: null,
    prompt,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    replyText: '',
  };

  for (const message of messages.values()) {
    if (message.model) turn.model = message.model;
    const usage = message.usage ?? {};
    turn.inputTokens += usage.input_tokens ?? 0;
    turn.outputTokens += usage.output_tokens ?? 0;
    turn.cacheReadTokens += usage.cache_read_input_tokens ?? 0;
    turn.cacheWriteTokens += usage.cache_creation_input_tokens ?? 0;
  }

  const last = [...messages.values()].at(-1);
  turn.replyText = last ? last.texts.join('\n') : '';

  return turn;
}
