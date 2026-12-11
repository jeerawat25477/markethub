import { count, desc, eq } from "drizzle-orm";
import type { AdminApplicationDto, SellerApplicationBody, SellerApplicationDto } from "@repo/contracts";
import { db, schema } from "@repo/db";
import { audit } from "../../lib/audit";
import { renderNoticeEmail } from "../../lib/email-layout";
import { DomainError, isUniqueViolation } from "../../lib/errors";
import { enqueueOutbox } from "../../lib/outbox";
import { env } from "../../env";
import type { Executor } from "../cart/queries";

export const APPLICATIONS_PAGE_SIZE = 20;
const a = schema.sellerApplications;

type Row = typeof a.$inferSelect;
const toDto = (r: Row): SellerApplicationDto => ({
  id: r.id,
  storeName: r.storeName,
  storeSlug: r.storeSlug,
  description: r.description,
  contactPhone: r.contactPhone,
  businessType: r.businessType,
  status: r.status,
  rejectReason: r.rejectReason,
  createdAt: r.createdAt.toISOString(),
  reviewedAt: r.reviewedAt?.toISOString() ?? null,
});

/** The store a user runs, if any (store_members; one store per user for now). */
export async function storeOf(userId: string, ex: Executor = db) {
  const [row] = await ex
    .select({ id: schema.stores.id, slug: schema.stores.slug, name: schema.stores.name, status: schema.stores.status, role: schema.storeMembers.role })
    .from(schema.storeMembers)
    .innerJoin(schema.stores, eq(schema.stores.id, schema.storeMembers.storeId))
    .where(eq(schema.storeMembers.userId, userId))
    .limit(1);
  return row ?? null;
}

export async function myApplication(userId: string) {
  const [latest] = await db.select().from(a).where(eq(a.userId, userId)).orderBy(desc(a.createdAt)).limit(1);
  const store = await storeOf(userId);
  return { application: latest ? toDto(latest) : null, store: store && { id: store.id, slug: store.slug, name: store.name } };
}

async function slugTaken(slug: string, ex: Executor) {
  const [store] = await ex.select({ id: schema.stores.id }).from(schema.stores).where(eq(schema.stores.slug, slug)).limit(1);
  return Boolean(store);
}

/** A user asks to open a store. One open request at a time; the slug must be free. */
export async function apply(userId: string, body: SellerApplicationBody) {
  if (await storeOf(userId)) throw new DomainError("already_seller", 409);
  if (await slugTaken(body.storeSlug, db)) throw new DomainError("slug_taken", 409);
  try {
    const [row] = await db
      .insert(a)
      .values({ userId, ...body, storeName: body.storeName.trim(), description: body.description.trim() })
      .returning();
    return toDto(row!);
  } catch (err) {
    if (isUniqueViolation(err, "seller_applications_one_pending_uq")) throw new DomainError("already_pending", 409);
    if (isUniqueViolation(err, "seller_applications_pending_slug_uq")) throw new DomainError("slug_taken", 409);
    throw err;
  }
}

export async function listApplications(status: SellerApplicationDto["status"] | undefined, page: number) {
  const where = status ? eq(a.status, status) : undefined;
  const [{ total }] = (await db.select({ total: count() }).from(a).where(where)) as [{ total: number }];
  const pageCount = Math.max(1, Math.ceil(total / APPLICATIONS_PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const rows = await db
    .select({ app: a, name: schema.user.name, email: schema.user.email })
    .from(a)
    .innerJoin(schema.user, eq(schema.user.id, a.userId))
    .where(where)
    // Oldest pending first (a queue); otherwise newest first
    .orderBy(status === "pending" ? a.createdAt : desc(a.createdAt))
    .limit(APPLICATIONS_PAGE_SIZE)
    .offset((current - 1) * APPLICATIONS_PAGE_SIZE);
  const items: AdminApplicationDto[] = rows.map((r) => ({ ...toDto(r.app), applicant: { id: r.app.userId, name: r.name, email: r.email } }));
  return { items, page: current, pageCount };
}

/** Locks a pending application with its applicant, inside the caller's transaction. */
async function lockPending(tx: Executor, id: string) {
  const [row] = await tx.select().from(a).where(eq(a.id, id)).for("update").limit(1);
  if (!row) throw new DomainError("not_found", 404);
  if (row.status !== "pending") throw new DomainError("not_pending", 409);
  const [applicant] = await tx
    .select({ email: schema.user.email, name: schema.user.name, locale: schema.user.locale, role: schema.user.role })
    .from(schema.user)
    .where(eq(schema.user.id, row.userId));
  return { row, applicant: applicant! };
}

const COPY = {
  approved: {
    th: {
      subject: (s: string) => `ร้าน ${s} ได้รับการอนุมัติแล้ว`,
      heading: "ยินดีด้วย ร้านของคุณพร้อมขายแล้ว",
      body: (s: string) => [`คำขอเปิดร้าน "${s}" ได้รับการอนุมัติแล้ว`, "เข้า Seller Center เพื่อเพิ่มสินค้าและเผยแพร่ได้ทันที"],
      button: "ไปที่ Seller Center",
    },
    en: {
      subject: (s: string) => `${s} is approved`,
      heading: "Your store is ready to sell",
      body: (s: string) => [`Your request to open "${s}" was approved.`, "Open Seller Center to add products and publish them."],
      button: "Open Seller Center",
    },
  },
  rejected: {
    th: {
      subject: (s: string) => `ผลการพิจารณาคำขอเปิดร้าน ${s}`,
      heading: "คำขอเปิดร้านยังไม่ผ่าน",
      body: (s: string, reason: string) => [`คำขอเปิดร้าน "${s}" ยังไม่ได้รับการอนุมัติ`, `เหตุผล: ${reason}`, "แก้ไขแล้วยื่นคำขอใหม่ได้"],
      button: "ยื่นคำขอใหม่",
    },
    en: {
      subject: (s: string) => `About your store request: ${s}`,
      heading: "Your store request was not approved",
      body: (s: string, reason: string) => [`Your request to open "${s}" was not approved.`, `Reason: ${reason}`, "You can fix it and apply again."],
      button: "Apply again",
    },
  },
} as const;

async function mailResult(
  tx: Executor,
  applicant: { email: string; name: string; locale: string | null },
  kind: "approved" | "rejected",
  storeName: string,
  reason = "",
) {
  const locale = applicant.locale === "en" ? "en" : "th";
  const copy = COPY[kind][locale];
  const path = kind === "approved" ? "/seller" : "/sell";
  await enqueueOutbox(
    "email.send",
    renderNoticeEmail({
      to: applicant.email,
      locale,
      subject: copy.subject(storeName),
      greeting: locale === "th" ? `สวัสดีคุณ ${applicant.name}` : `Hi ${applicant.name},`,
      heading: copy.heading,
      paragraphs: [...copy.body(storeName, reason)],
      button: { label: copy.button, url: `${env.APP_URL}${locale === "en" ? "/en" : ""}${path}` },
    }),
    tx,
  );
}

/** Opens the store: store + owner membership + seller role + audit + email, in one transaction. */
export async function approve(adminId: string, id: string) {
  try {
    return await db.transaction(async (tx) => {
      const { row, applicant } = await lockPending(tx, id);
      if (await storeOf(row.userId, tx)) throw new DomainError("already_seller", 409);
      if (await slugTaken(row.storeSlug, tx)) throw new DomainError("slug_taken", 409);
      const [store] = await tx
        .insert(schema.stores)
        .values({
          slug: row.storeSlug,
          name: row.storeName,
          description: row.description || null,
          contactPhone: row.contactPhone,
          contactEmail: applicant.email,
          ownerUserId: row.userId,
        })
        .returning({ id: schema.stores.id });
      await tx.insert(schema.storeMembers).values({ storeId: store!.id, userId: row.userId, role: "owner" });
      // Admins keep their role (it already includes store:manage)
      if (applicant.role !== "admin") await tx.update(schema.user).set({ role: "seller" }).where(eq(schema.user.id, row.userId));
      await tx.update(a).set({ status: "approved", reviewedBy: adminId, reviewedAt: new Date(), storeId: store!.id }).where(eq(a.id, id));
      await audit(tx, { type: "user", id: adminId }, "seller_application.approve", "seller_application", id, {
        storeId: store!.id,
        storeSlug: row.storeSlug,
        userId: row.userId,
      });
      await mailResult(tx, applicant, "approved", row.storeName);
      return { storeId: store!.id };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("slug_taken", 409);
    throw err;
  }
}

export async function reject(adminId: string, id: string, reason: string) {
  await db.transaction(async (tx) => {
    const { row, applicant } = await lockPending(tx, id);
    const why = reason.trim();
    await tx.update(a).set({ status: "rejected", rejectReason: why, reviewedBy: adminId, reviewedAt: new Date() }).where(eq(a.id, id));
    await audit(tx, { type: "user", id: adminId }, "seller_application.reject", "seller_application", id, { reason: why, userId: row.userId });
    await mailResult(tx, applicant, "rejected", row.storeName, why);
  });
}

