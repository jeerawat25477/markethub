/** Hiding reviews (Phase 7A). A hidden review leaves the product page and the rating. */
import { sql } from "drizzle-orm";
import type { AdminReviewList } from "@repo/contracts";
import { db } from "@repo/db";
import { audit } from "../../lib/audit";
import { DomainError } from "../../lib/errors";
import { rows } from "../cart/queries";
import { recompute } from "../reviews";
import { adminActor, iso, like, paginate } from "./common";

type Status = "visible" | "hidden";

export async function list(query: { status?: Status; q?: string; page?: number }): Promise<AdminReviewList> {
  const term = like(query.q);
  const where = sql`where true ${query.status ? sql`and r.status = ${query.status}` : sql``}
    ${term ? sql`and (r.body ilike ${term} or p.title ilike ${term} or u.email ilike ${term})` : sql``}`;
  const from = sql`from reviews r join products p on p.id = r.product_id join stores s on s.id = p.store_id join "user" u on u.id = r.user_id`;
  const pg = await paginate(sql`${from} ${where}`, query.page);
  const list = await rows<{
    id: string; slug: string; title: string; store: string; userId: string; name: string; email: string; rating: number; body: string;
    status: Status; hiddenReason: string | null; sellerReply: string | null; createdAt: Date;
  }>(sql`
    select r.id, p.slug, p.title, s.name as store, u.id as "userId", u.name, u.email, r.rating, r.body, r.status,
      r.hidden_reason as "hiddenReason", r.seller_reply as "sellerReply", r.created_at as "createdAt"
    ${from} ${where} order by r.created_at desc, r.id limit ${pg.limit} offset ${pg.offset}`);
  return {
    items: list.map((r) => ({
      id: r.id,
      product: { slug: r.slug, title: r.title },
      store: r.store,
      author: { id: r.userId, name: r.name, email: r.email },
      rating: r.rating,
      body: r.body,
      status: r.status,
      hiddenReason: r.hiddenReason,
      sellerReply: r.sellerReply,
      createdAt: iso(r.createdAt)!,
    })),
    page: pg.page,
    pageCount: pg.pageCount,
    total: pg.total,
  };
}

export async function setHidden(adminId: string, id: string, hide: boolean, reason?: string) {
  await db.transaction(async (tx) => {
    const [r] = await rows<{ status: Status; productId: string }>(sql`select status, product_id as "productId" from reviews where id = ${id} for update`, tx);
    if (!r) throw new DomainError("not_found", 404);
    if (r.status === (hide ? "hidden" : "visible")) throw new DomainError(hide ? "already_hidden" : "not_hidden", 409);
    const why = reason?.trim() ?? null;
    // updated_at is left alone: it marks the buyer's own edits ("edited")
    await tx.execute(sql`
      update reviews set status = ${hide ? "hidden" : "visible"}, hidden_reason = ${hide ? why : null},
        hidden_at = ${hide ? sql`now()` : null}, hidden_by = ${hide ? adminId : null}
      where id = ${id}`);
    await recompute(tx, r.productId);
    await audit(tx, adminActor(adminId), hide ? "review.hide" : "review.unhide", "review", id, hide ? { reason: why } : {});
  });
}
