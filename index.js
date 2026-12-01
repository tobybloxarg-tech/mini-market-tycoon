export class GameRoom {
  constructor(state, env) { this.state = state; this.sessions = new Map(); }
  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket required', { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    if (this.sessions.size >= 2) {
      server.send(JSON.stringify({ type: 'full' }));
      server.close(1013, 'room full');
      return new Response(null, { status: 101, webSocket: client });
    }
    const playerId = crypto.randomUUID();
    this.sessions.set(server, playerId);
    server.send(JSON.stringify({ type: 'welcome', playerId }));
    server.addEventListener('message', event => {
      try {
        const packet = JSON.parse(event.data);
        if (packet.type !== 'state' || !packet.state) return;
        const forwarded = JSON.stringify({ type: 'state', playerId, state: {
          x: Number(packet.state.x) || 0, z: Number(packet.state.z) || 0,
          yaw: Number(packet.state.yaw) || 0, firstPerson: !!packet.state.firstPerson
        }});
        for (const peer of this.sessions.keys()) if (peer !== server) { try { peer.send(forwarded); } catch (_) {} }
      } catch (_) {}
    });
    const leave = () => {
      this.sessions.delete(server);
      for (const peer of this.sessions.keys()) { try { peer.send(JSON.stringify({ type: 'peer-left' })); } catch (_) {} }
    };
    server.addEventListener('close', leave);
    server.addEventListener('error', leave);
    return new Response(null, { status: 101, webSocket: client });
  }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/room\/([A-Z0-9]{4,10})$/i);
    if (!match) return new Response('Use /room/CODE', { status: 404 });
    const room = env.GAME_ROOMS.idFromName(match[1].toUpperCase());
    return env.GAME_ROOMS.get(room).fetch(request);
  }
};
