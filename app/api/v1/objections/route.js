import { handle, paged, Errors, getPagination, pageMeta } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { requireUser } from '@/lib/server/auth';
import { OBJECTION_SELECT, serializeObjections } from '@/lib/server/objections';

const STATUSES = ['pending', 'clarification_requested', 'rejected', 'reopened'];

/** GET /objections (admin) — antrean keberatan warga lintas laporan. */
export const GET = handle(async (req) => {
  await requireUser(req, ['admin']);
  const sp = new URL(req.url).searchParams;
  const { page, perPage, offset } = getPagination(sp);
  const where = ['r.deleted_at IS NULL'];
  const params = [];
  const status = sp.get('status');
  if (status) {
    const list = status.split(',');
    if (!list.every((s) => STATUSES.includes(s))) throw Errors.validation({ status: ['Status keberatan tidak valid.'] });
    where.push(`ob.status IN (${list.map(() => '?').join(',')})`);
    params.push(...list);
  }
  const w = where.join(' AND ');
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM report_objections ob JOIN reports r ON r.id = ob.report_id WHERE ${w}`, params);
  const rows = await query(`${OBJECTION_SELECT} WHERE ${w} ORDER BY ob.created_at DESC LIMIT ? OFFSET ?`, [...params, perPage, offset]);
  return paged(await serializeObjections(rows), pageMeta(page, perPage, total));
});
