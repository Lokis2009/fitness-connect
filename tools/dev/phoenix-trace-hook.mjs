#!/usr/bin/env node
/**
 * Shared Cursor & Claude Code hook script that forwards AI dev events
 * as OpenInference-compatible OTLP/protobuf spans to a local Arize Phoenix instance.
 *
 * Usage:
 *   node tools/dev/phoenix-trace-hook.mjs <provider> <eventName>
 *
 * Always fails open (exits 0) so it never blocks Cursor or Claude Code when Phoenix is down.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { summarizeTurn } from './transcript-usage.mjs';

const PHOENIX_URL = process.env.PHOENIX_COLLECTOR_ENDPOINT || 'http://127.0.0.1:6006';
const PROJECT_NAME = process.env.PHOENIX_PROJECT_NAME || 'dev-ai-tools';
const MAX_ATTR_LEN = 8000;

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => (data += chunk));
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(''));
  });
}

function truncate(value) {
  if (value === undefined || value === null) return '';
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  return str.length > MAX_ATTR_LEN ? `${str.slice(0, MAX_ATTR_LEN)}... [truncated]` : str;
}

function classifySpan(eventName) {
  const lower = eventName.toLowerCase();
  if (lower.includes('tool')) return 'TOOL';
  if (lower.includes('response') || lower === 'stop') return 'LLM';
  return 'AGENT';
}

function extractFields(payload) {
  const sessionId =
    payload.conversation_id ||
    payload.session_id ||
    payload.generation_id ||
    payload.transcript_path ||
    '';

  const input =
    payload.prompt ??
    payload.user_prompt ??
    payload.tool_input ??
    payload.input ??
    payload.command ??
    '';

  const output =
    payload.text ??
    payload.response ??
    payload.agent_response ??
    payload.tool_response ??
    payload.tool_output ??
    payload.output ??
    payload.status ??
    '';

  return {
    sessionId,
    model: payload.model || '',
    toolName: payload.tool_name || payload.tool || '',
    cwd: payload.cwd || payload.workspace_roots?.[0] || '',
    input,
    output,
  };
}

async function main() {
  const provider = process.argv[2] || 'unknown';
  const eventName = process.argv[3] || 'event';

  const raw = await readStdin();
  let payload = {};
  if (raw.trim()) {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = { raw };
    }
  }

  let phoenixOtel;
  try {
    phoenixOtel = await import('@arizeai/phoenix-otel');
  } catch {
    return;
  }

  const { register, trace } = phoenixOtel;
  const providerInstance = register({
    projectName: PROJECT_NAME,
    url: PHOENIX_URL,
    batch: false,
    diagLogLevel: undefined,
  });

  const { sessionId, model, toolName, cwd, input, output } = extractFields(payload);
  const spanKind = classifySpan(eventName);
  const spanName = toolName ? `${provider}.${eventName}:${toolName}` : `${provider}.${eventName}`;

  const attributes = {
    'openinference.span.kind': spanKind,
    'dev.ai.provider': provider,
    'dev.ai.event': eventName,
  };
  if (sessionId) {
    attributes['session.id'] = truncate(sessionId);
    attributes['dev.ai.session_hash'] = createHash('sha256')
      .update(String(sessionId))
      .digest('hex')
      .slice(0, 16);
  }
  if (model) attributes['llm.model_name'] = truncate(model);
  if (toolName) attributes['tool.name'] = truncate(toolName);
  if (cwd) attributes['dev.ai.cwd'] = truncate(cwd);
  if (input !== '') attributes['input.value'] = truncate(input);
  if (output !== '') attributes['output.value'] = truncate(output);

  // Claude Code only reports usage in its transcript, so read it when a turn ends.
  if (provider === 'claude-code' && eventName === 'Stop' && payload.transcript_path) {
    try {
      const turn = summarizeTurn(readFileSync(payload.transcript_path, 'utf8'));
      const promptTokens = turn.inputTokens + turn.cacheReadTokens + turn.cacheWriteTokens;
      if (turn.model) attributes['llm.model_name'] = turn.model;
      if (turn.prompt) attributes['input.value'] = truncate(turn.prompt);
      if (turn.replyText) attributes['output.value'] = truncate(turn.replyText);
      attributes['llm.token_count.prompt'] = promptTokens;
      attributes['llm.token_count.prompt_details.cache_read'] = turn.cacheReadTokens;
      attributes['llm.token_count.prompt_details.cache_write'] = turn.cacheWriteTokens;
      attributes['llm.token_count.completion'] = turn.outputTokens;
      attributes['llm.token_count.total'] = promptTokens + turn.outputTokens;
    } catch {
      // Missing or unreadable transcript: keep the span without usage.
    }
  }

  const tracer = trace.getTracer('fitness-connect.dev-hooks', '1.0.0');
  const span = tracer.startSpan(spanName, { attributes });
  span.end();

  await Promise.race([
    providerInstance.forceFlush().then(() => providerInstance.shutdown()),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);
}

try {
  await main();
} catch {
  // Fail open: never block Cursor or Claude Code if Phoenix is not running.
}
process.exit(0);
