import { userRoute } from "@/lib/api";
import { getOrder } from "@/lib/commerce/orders";

export const maxDuration = 300;

const POLL_MS = 5_000;
/** Close before the platform does. The browser's EventSource then reconnects by itself. */
const STREAM_MS = 280_000;

/** Live tracking over server-sent events: one message per status change, ending when the order is finished. */
export const GET = userRoute<{ id: string }>(async (user, request, { id }) => {
  const first = await getOrder(user.id, id);
  const encoder = new TextEncoder();
  const deadline = Date.now() + STREAM_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let lastStatus = "";
      const send = (order: typeof first) => {
        const changed = order.status !== lastStatus;
        lastStatus = order.status;
        // A comment line keeps the connection open when nothing changed.
        controller.enqueue(encoder.encode(changed ? `data: ${JSON.stringify(order)}\n\n` : ": waiting\n\n"));
        const finished = order.status === "DELIVERED" || order.status === "CANCELLED";
        if (finished) controller.enqueue(encoder.encode("event: end\ndata: {}\n\n"));
        if (finished || Date.now() > deadline) controller.close();
        else timer = setTimeout(poll, POLL_MS);
      };
      const poll = () => getOrder(user.id, id).then(send).catch((error) => controller.error(error));
      request.signal.addEventListener("abort", () => clearTimeout(timer));
      send(first);
    },
    cancel: () => clearTimeout(timer),
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" },
  });
});
