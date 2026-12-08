import { handle } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { bus, canReceive } from '@/lib/server/realtime';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PING_MS = 25_000;
// Koneksi ditutup berkala agar token & status akun diperiksa ulang; klien otomatis menyambung kembali.
const MAX_AGE_MS = 10 * 60 * 1000;

/**
 * GET /stream — Server-Sent Events untuk pembaruan real-time (notifikasi, status laporan, komentar).
 * Autentikasi lewat header Authorization (klien memakai fetch streaming, bukan EventSource).
 */
export const GET = handle(async (req) => {
  const user = await requireUser(req);
  const enc = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const write = (text) => {
        if (closed) return;
        try { controller.enqueue(enc.encode(text)); } catch { cleanup(); }
      };
      const onEvent = (event) => {
        if (!canReceive(user, event)) return;
        const { audience, ...data } = event;
        write(`data: ${JSON.stringify(data)}\n\n`);
      };
      const ping = setInterval(() => write(': ping\n\n'), PING_MS);
      const expire = setTimeout(() => { cleanup(); try { controller.close(); } catch {} }, MAX_AGE_MS);
      cleanup = () => {
        if (closed) return;
        closed = true;
        bus.off('event', onEvent);
        clearInterval(ping);
        clearTimeout(expire);
      };
      bus.on('event', onEvent);
      req.signal?.addEventListener('abort', () => { cleanup(); try { controller.close(); } catch {} });
      write(`retry: 3000\ndata: ${JSON.stringify({ type: 'ready' })}\n\n`);
    },
    cancel() { cleanup(); },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // no-transform mencegah kompresi gzip Next.js menahan (buffer) stream.
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
});
