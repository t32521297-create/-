import type {
  ClientMessage,
  ServerMessage,
} from '../shared/types.ts';

export type NetworkStatus = 'disconnected' | 'connecting' | 'connected';

export class TacticalNetwork {
  private ws: WebSocket | null = null;
  private status: NetworkStatus = 'disconnected';
  private listeners = new Set<(msg: ServerMessage) => void>();
  private statusListeners = new Set<(s: NetworkStatus) => void>();
  private reconnectTimer: number | null = null;
  private shouldReconnect = false;
  private lastJoinPayload: ClientMessage | null = null;
  public rttMs = 0;
  private pingTimer: number | null = null;

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.shouldReconnect = true;
    this.setStatus('connecting');

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.setStatus('connected');
        if (this.lastJoinPayload) {
          this.send(this.lastJoinPayload);
        } else {
          this.send({ type: 'list_rooms' });
        }
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          this.send({ type: 'ping', ts: Date.now() });
        }, 4000);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as ServerMessage;
          if (msg.type === 'pong') {
            this.rttMs = Math.max(0, Date.now() - msg.ts);
          }
          for (const cb of this.listeners) cb(msg);
        } catch {
          // ignore invalid frame
        }
      };

      ws.onclose = () => {
        this.ws = null;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.setStatus('disconnected');
        if (this.shouldReconnect) {
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.setStatus('disconnected');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldReconnect) this.connect();
    }, 2200);
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    this.lastJoinPayload = null;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  public send(msg: ClientMessage): void {
    if (msg.type === 'join_room' || msg.type === 'create_room') {
      if (msg.type === 'join_room') {
        this.lastJoinPayload = msg;
      }
    } else if (msg.type === 'leave_room') {
      this.lastJoinPayload = null;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // socket busy
    }
  }

  public rememberRejoin(msg: Extract<ClientMessage, { type: 'join_room' }>): void {
    this.lastJoinPayload = msg;
  }

  public onMessage(cb: (msg: ServerMessage) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public onStatus(cb: (s: NetworkStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => this.statusListeners.delete(cb);
  }

  private setStatus(s: NetworkStatus): void {
    this.status = s;
    for (const cb of this.statusListeners) cb(s);
  }

  public getStatus(): NetworkStatus {
    return this.status;
  }
}

export const network = new TacticalNetwork();
