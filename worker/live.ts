import {DurableObject, exports} from 'cloudflare:workers';
import type {Context} from 'hono';

import type {LiveMessage} from '../shared/types.ts';
import type {App} from './env.ts';

/**
 * Everyone watching one tournament. It only passes messages on and stores nothing, and sleeps
 * between them while the connections stay open.
 */
export class LiveRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override fetch() {
    const {0: client, 1: server} = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, {status: 101, webSocket: client});
  }

  send(message: LiveMessage) {
    const text = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(text);
      } catch {
        // It is closing.
      }
    }
  }

  /** Viewers come back to find out what they may still see. */
  closeAll() {
    for (const socket of this.ctx.getWebSockets()) socket.close(1000, 'changed');
  }

  override webSocketClose(socket: WebSocket) {
    socket.close();
  }
}

export const room = (tournamentId: string) => exports.LiveRoom.getByName(tournamentId);

/** Tells viewers after the response is sent. Scoring never waits for it or fails with it. */
export function tell(c: Context<App>, tournamentId: string, ...messages: LiveMessage[]) {
  const send = async () => {
    for (const message of messages) await room(tournamentId).send(message);
  };
  c.executionCtx.waitUntil(send().catch(console.error));
}
