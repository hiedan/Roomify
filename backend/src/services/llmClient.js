const config = require('../config');

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

function buildContents(message, history = []) {
  const contents = [];
  for (const turn of history) {
    contents.push({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.content }],
    });
  }
  contents.push({
    role: 'user',
    parts: [{ text: message }],
  });
  return contents;
}

/**
 * Backend-only LLM HTTPS adapter using Node 18+ native fetch and AbortController.
 * Never logs or exposes AI_API_KEY; returns a structured outcome so callers can
 * trigger deterministic Vietnamese fallbacks cleanly.
 */
async function generateCompletion({ systemPrompt, message, history = [] }) {
  const apiKey = (process.env.AI_API_KEY ?? config.ai.apiKey ?? '').trim();
  if (!apiKey) {
    return { ok: false, reason: 'missing_api_key' };
  }

  const model = (process.env.AI_MODEL ?? config.ai.model ?? 'gemini-2.0-flash').trim();
  const parsedTimeout = Number(process.env.AI_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0
    ? parsedTimeout
    : config.ai.timeoutMs;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
    const body = {
      contents: buildContents(message, history),
      ...(systemPrompt
        ? { systemInstruction: { parts: [{ text: systemPrompt }] } }
        : {}),
    };

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ok: false, reason: 'http_error', status: response.status };
    }

    const payload = await response.json();
    const parts = payload?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('').trim()
      : '';

    if (!text) {
      return { ok: false, reason: 'empty_response' };
    }

    return { ok: true, text };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { ok: false, reason: 'timeout' };
    }
    return { ok: false, reason: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { generateCompletion };
