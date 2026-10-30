// WebSocket connection with automatic reconnect + backoff.
// Emits on the bus: 'net:open', 'net:close', 'net:msg' (JSON), 'net:snapshot' (decoded).
import { decodeSnapshot, MSG_SNAPSHOT } from '@shared/protocol.js';
import { emit, state } from './state.js';

class Connection {
  constructor() {
    this.ws = null;
    this.retry = 0;
    this.timer = null;
    this.queue = [];
    this.wantOpen = false;
    this.pingTimer = null;
  }

  url() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${location.host}${import.meta.env.BASE_URL}ws`;
  }

  connect() {
    this.wantOpen = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    clearTimeout(this.timer);
    let ws;
    try {
      ws = new WebSocket(this.url());
    } catch (err) {
      console.warn('[net] failed to create socket', err);
      this.scheduleReconnect();
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      state.connected = true;
      emit('net:open');
      const q = this.queue;
      this.queue = [];
      for (const m of q) this.send(m);
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.send({ t: 'ping', ts: performance.now() }), 2000);
      this.send({ t: 'ping', ts: performance.now() });
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.t === 'pong') {
          state.ping = Math.round(performance.now() - msg.ts);
          emit('net:ping', state.ping);
          return;
        }
        emit('net:msg', msg);
      } else if (ev.data instanceof ArrayBuffer) {
        if (ev.data.byteLength < 1) return;
        const type = new DataView(ev.data).getUint8(0);
        if (type !== MSG_SNAPSHOT) return;
        try {
          emit('net:snapshot', decodeSnapshot(ev.data));
        } catch (err) {
          console.warn('[net] bad snapshot', err);
        }
      }
    };
    ws.onclose = () => {
      clearInterval(this.pingTimer);
      if (this.ws !== ws) return;
      this.ws = null;
      state.connected = false;
      emit('net:close');
      if (this.wantOpen) this.scheduleReconnect();
    };
    ws.onerror = () => {
      /* onclose follows */
    };
  }

  scheduleReconnect() {
    clearTimeout(this.timer);
    const delay = Math.min(8000, 500 * 2 ** this.retry) * (0.8 + Math.random() * 0.4);
    this.retry++;
    emit('net:reconnecting', { delay, attempt: this.retry });
    this.timer = setTimeout(() => this.connect(), delay);
  }

  send(msg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return true;
    }
    // Only queue things that make sense to deliver late.
    if (msg.t === 'join') {
      this.queue = this.queue.filter((m) => m.t !== 'join');
      this.queue.push(msg);
      this.connect();
    }
    return false;
  }

  isOpen() {
    return !!(this.ws && this.ws.readyState === WebSocket.OPEN);
  }
}

let conn = null;

/** Returns the active connection (real or mock). */
export async function createConnection(useMock) {
  if (useMock) {
    const { MockConnection } = await import('./mock.js');
    conn = new MockConnection();
  } else {
    conn = new Connection();
  }
  return conn;
}

export function send(msg) {
  return conn ? conn.send(msg) : false;
}

export function getConnection() {
  return conn;
}
