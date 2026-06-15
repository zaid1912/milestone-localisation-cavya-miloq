// Wraps a long-running handler so the connection keeps receiving bytes while it
// works, preventing corporate proxies (e.g. Zscaler) from resetting the idle
// socket during AI generation. Emits NDJSON events: {"type":"ping"} keep-alives,
// then a final {"type":"result"|"error","status","body"}. Client
// reader: readHeartbeatStream in lib/api.ts.

const HEARTBEAT_INTERVAL_MS = 15_000; // < the ~90-100s idle window proxies enforce

/**
 * Runs `produce()` while emitting keep-alive pings, then forwards its Response
 * (status + JSON body) as the final event. The wrapped handler is unchanged.
 */
export function streamWithHeartbeat(
  produce: () => Promise<Response>,
  intervalMs: number = HEARTBEAT_INTERVAL_MS,
): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (obj: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
        } catch {
          // controller already closed (client gone)
        }
      };

      // first byte immediately, then on an interval
      send({ type: "ping" });
      const timer = setInterval(() => send({ type: "ping" }), intervalMs);

      try {
        const res = await produce();
        let body: unknown = null;
        try {
          body = await res.json();
        } catch {
          body = null;
        }
        send({ type: "result", status: res.status, body });
      } catch (err) {
        send({
          type: "error",
          status: 500,
          body: {
            error: err instanceof Error ? err.message : "Request failed",
          },
        });
      } finally {
        clearInterval(timer);
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      // no buffering/caching by intermediaries (would re-introduce the idle gap)
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
