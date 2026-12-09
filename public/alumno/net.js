// Talking to the server: session in localStorage, POST actions and the SSE stream.
const KEY = 'chatarras.session';
// `/?tab=1` (demo page): every such tab keeps its own team in sessionStorage; the default stays localStorage.
const store = (() => {
  try {
    return new URLSearchParams(location.search).get('tab') ? sessionStorage : localStorage;
  } catch {
    return localStorage;
  }
})();

export const session = {
  load() {
    try {
      const s = JSON.parse(store.getItem(KEY) || 'null');
      return s && s.teamId && s.token ? s : null;
    } catch {
      return null;
    }
  },
  save(s) {
    try {
      store.setItem(KEY, JSON.stringify(s));
    } catch {}
  },
  clear() {
    try {
      store.removeItem(KEY);
    } catch {}
  },
};

let tokenNow = '';
export const setToken = (t) => (tokenNow = t);

/** POST /api/<name>. Always resolves to the parsed body: {ok:false, error, message} on failure. */
export async function api(name, body = {}) {
  try {
    const r = await fetch(`/api/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tokenNow, ...body }),
    });
    const j = await r.json().catch(() => ({ ok: false, error: 'bad_response', message: 'Algo salió mal.' }));
    return j;
  } catch {
    return { ok: false, error: 'offline', message: 'No hay conexión. Esperá un ratito.' };
  }
}

/**
 * Opens the SSE stream. handlers: state, fightStart, frame, fightEnd, removed, status(online:boolean), badToken.
 * Returns {close()}.
 */
export function connect({ teamId, token }, h) {
  let es = null;
  let closed = false;
  function open() {
    if (closed) return;
    es = new EventSource(`/events?team=${encodeURIComponent(teamId)}&token=${encodeURIComponent(token)}`);
    const on = (name, fn) =>
      es.addEventListener(name, (e) => {
        try {
          fn(JSON.parse(e.data));
        } catch (err) {
          console.error('bad event', name, err);
        }
      });
    on('state', (d) => h.state && h.state(d));
    on('fightStart', (d) => h.fightStart && h.fightStart(d));
    on('frame', (d) => h.frame && h.frame(d));
    on('fightEnd', (d) => h.fightEnd && h.fightEnd(d));
    on('removed', (d) => h.removed && h.removed(d));
    es.onopen = () => h.status && h.status(true);
    es.onerror = async () => {
      h.status && h.status(false);
      if (es.readyState === EventSource.CLOSED && !closed) {
        // The server refused the stream: our token may be gone (a new class). Ask once.
        try {
          const r = await fetch(`/api/state?team=${encodeURIComponent(teamId)}&token=${encodeURIComponent(token)}`);
          if (r.status === 401) return h.badToken && h.badToken();
        } catch {}
        setTimeout(open, 2500);
      }
    };
  }
  open();
  return {
    close() {
      closed = true;
      if (es) es.close();
    },
  };
}
