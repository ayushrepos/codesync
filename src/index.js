import { DurableObject } from 'cloudflare:workers';

function sanitizeRoomId(raw) {
  const cleaned = String(raw || 'default')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  return cleaned || 'default';
}

export class EditorRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.content = null;
  }

  async loadContent() {
    if (this.content === null) {
      this.content = (await this.ctx.storage.get('content')) ?? '';
    }
    return this.content;
  }

  async fetch(request) {
    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const content = await this.loadContent();
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);

    server.send(
      JSON.stringify({
        type: 'sync',
        content,
        peers: this.ctx.getWebSockets().length,
      })
    );

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(ws, message) {
    let msg;
    try {
      msg = JSON.parse(typeof message === 'string' ? message : new TextDecoder().decode(message));
    } catch {
      return;
    }

    const currentContent = await this.loadContent();

    if (msg.type === 'async-edit' && typeof msg.content === 'string') {
      this.content = msg.content;
      await this.ctx.storage.put('content', this.content);

      const payload = JSON.stringify({
        type: 'async-edit',
        content: this.content,
      });

      for (const peer of this.ctx.getWebSockets()) {
        if (peer !== ws) {
          try {
            peer.send(payload);
          } catch {
            // Ignore dead sockets; the runtime will clean them up.
          }
        }
      }
    } else if (msg.type === 'request-sync') {
      try {
        ws.send(
          JSON.stringify({
            type: 'sync',
            content: currentContent,
            peers: this.ctx.getWebSockets().length,
          })
        );
      } catch {
        // Ignore send failures.
      }
    }
  }

  async webSocketClose(ws, code, reason) {
    try {
      ws.close(code, reason);
    } catch {
      // Ignore if already closed.
    }
  }

  async webSocketError(ws) {
    try {
      ws.close(1011, 'WebSocket error');
    } catch {
      // Ignore.
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      const roomId = sanitizeRoomId(url.searchParams.get('room'));
      const id = env.EDITOR_ROOM.idFromName(roomId);
      const stub = env.EDITOR_ROOM.get(id);
      return stub.fetch(request);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
