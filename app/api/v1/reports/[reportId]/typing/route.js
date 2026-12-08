import { handle, ok, readJson, Errors } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rateLimit';
import { findViewableReport } from '@/lib/server/comments';
import { publishTyping } from '@/lib/server/realtime';

/**
 * POST /reports/{id}/typing — { typing: boolean }
 * Memberi tahu peserta diskusi bahwa pengguna sedang mengetik komentar. Aturan akses sama dengan menambah komentar.
 */
export const POST = handle(async (req, { params }) => {
  const user = await requireUser(req);
  rateLimit(`typing:${user.id}`, 60, 60 * 1000);
  const r = await findViewableReport(user, params.reportId);
  if (user.role === 'officer' && r.assigned_officer_id !== user.id) {
    throw Errors.forbiddenOwnership('Petugas hanya dapat berkomentar pada laporan yang ditugaskan kepadanya');
  }
  const b = await readJson(req);
  publishTyping(r, user, b.typing !== false);
  return ok(undefined, 'OK');
});
