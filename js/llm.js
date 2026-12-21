/**
 * Stockroom — bring-your-own-key LLM transport.
 *
 * The app is served as static files, so there is no server to keep a secret.
 * The user pastes an OpenAI-compatible key, it is stored in localStorage with
 * this browser only, and requests go straight from the browser to the provider.
 * A key is never hardcoded and never leaves the machine except to the endpoint
 * the user typed in.
 */

const STORAGE_KEY = 'stockroom-llm';

const DEFAULTS = {
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  apiKey: ''
};

const STATUS_MESSAGES = {
  401: 'That API key was rejected. Update it in AI settings.',
  429: 'Rate limited by the provider. Try again in a moment.'
};

const NETWORK_MESSAGE = 'Could not reach the AI endpoint.';

/* ------------------------------------------------------------------ *
 * config
 * ------------------------------------------------------------------ */

function normaliseBase(value) {
  let base = String(value || '').trim();
  if (!base) return DEFAULTS.baseUrl;
  if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
  base = base.replace(/\/+$/, '');
  base = base.replace(/\/chat\/completions$/i, '');
  return base || DEFAULTS.baseUrl;
}

function normaliseModel(value) {
  const model = String(value || '').trim();
  return model || DEFAULTS.model;
}

function normaliseKey(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (err) {
    return null;
  }
}

export function getLlmConfig() {
  const stored = readStored() || {};
  return {
    baseUrl: normaliseBase(stored.baseUrl),
    model: normaliseModel(stored.model),
    apiKey: normaliseKey(stored.apiKey)
  };
}

export function setLlmConfig(partial) {
  const next = Object.assign(getLlmConfig(), partial || {});
  const config = {
    baseUrl: normaliseBase(next.baseUrl),
    model: normaliseModel(next.model),
    apiKey: normaliseKey(next.apiKey)
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (err) {
    /* private mode / quota: the settings still apply for this session */
  }
  return config;
}

export function clearLlmConfig() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    /* nothing to clear */
  }
}

export function hasLlmKey() {
  return Boolean(getLlmConfig().apiKey);
}

/** `sk-…f4a1` — enough to recognise a key, not enough to leak it. */
export function maskKey(key) {
  const value = normaliseKey(typeof key === 'string' ? key : getLlmConfig().apiKey);
  if (!value) return '';
  if (value.length <= 8) return '••••••••';
  return value.slice(0, 3) + '…' + value.slice(-4);
}

/* ------------------------------------------------------------------ *
 * requests
 * ------------------------------------------------------------------ */

function statusMessage(status) {
  return STATUS_MESSAGES[status] || 'The AI provider returned ' + status + '.';
}

async function postChat({ messages, stream, signal }) {
  const config = getLlmConfig();

  if (!config.apiKey) {
    throw new Error('Add your API key in AI settings first.');
  }

  let response;
  try {
    response = await fetch(config.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + config.apiKey
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        stream: Boolean(stream),
        temperature: 0.4
      }),
      signal
    });
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    throw new Error(NETWORK_MESSAGE);
  }

  if (!response.ok) {
    throw new Error(statusMessage(response.status));
  }
  if (!response.body) {
    throw new Error('The AI provider returned an empty response.');
  }

  return response;
}

/**
 * Server-sent-events chat completion. Calls `onToken(text)` for every delta
 * and resolves when the provider sends `[DONE]` (or the body ends).
 */
export async function streamChat({ messages, onToken, signal }) {
  const response = await postChat({ messages, stream: true, signal });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const emit = typeof onToken === 'function' ? onToken : () => {};

  let buffer = '';
  let finished = false;

  /* Returns true once a `[DONE]` frame has been seen. */
  const handleLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(':')) return false;
    if (!trimmed.startsWith('data:')) return false;

    const payload = trimmed.slice(5).trim();
    if (payload === '[DONE]') return true;

    let frame;
    try {
      frame = JSON.parse(payload);
    } catch (err) {
      return false;
    }

    const choice = frame && frame.choices && frame.choices[0];
    const delta = choice && choice.delta ? choice.delta.content : '';
    if (typeof delta === 'string' && delta) emit(delta);
    return false;
  };

  try {
    while (!finished) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer) handleLine(buffer);
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();

      for (const line of lines) {
        if (handleLine(line)) {
          finished = true;
          break;
        }
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    throw new Error(NETWORK_MESSAGE);
  } finally {
    try {
      await reader.cancel();
    } catch (err) {
      /* the stream is already closed */
    }
  }
}

/** Same request without streaming — used for the one-shot insight. */
export async function completeOnce({ messages, signal }) {
  const response = await postChat({ messages, stream: false, signal });

  let payload;
  try {
    payload = await response.json();
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    throw new Error('The AI provider returned an unreadable response.');
  }

  const choice = payload && payload.choices && payload.choices[0];
  const message = choice && choice.message ? choice.message.content : '';
  return typeof message === 'string' ? message.trim() : '';
}
