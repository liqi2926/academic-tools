/**
 * Relative-URL-safe API & SSE client (supports APP_BASE_PATH reverse proxy).
 */

const APP_BASE_URL = new URL(".", window.location.href);

export function apiUrl(pathname) {
  return new URL(String(pathname).replace(/^\//, ""), APP_BASE_URL).toString();
}

export async function apiJson(pathname, options = {}) {
  const res = await fetch(apiUrl(pathname), {
    cache: "no-store",
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export async function readSSE(pathname, body, { signal, onEvent }) {
  const res = await fetch(apiUrl(pathname), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => res.statusText);
    let parsedMsg = errText;
    try {
      const parsed = JSON.parse(errText);
      if (parsed.error) parsedMsg = parsed.error;
    } catch {
      // keep raw text
    }
    throw new Error(`启动失败 (HTTP ${res.status})：${parsedMsg}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const processChunk = (chunk) => {
    const line = chunk
      .split("\n")
      .find((part) => part.startsWith("data:"));
    if (!line) return;
    const jsonStr = line.slice(5).trim();
    if (!jsonStr) return;
    let ev;
    try {
      ev = JSON.parse(jsonStr);
    } catch {
      return;
    }
    onEvent(ev);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";
    for (const chunk of chunks) {
      processChunk(chunk);
    }
  }
  if (buffer.trim()) {
    processChunk(buffer);
  }
}
