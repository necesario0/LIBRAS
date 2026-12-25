import { NOTIFICATIONS_PAGE_SIZE, NOTIFICATION_MESSAGES, formatLibraryDateTime, formatLoanDueAt } from "@libras/shared";
import type { MemberNotification, MyNotificationsResponse, NotificationKind, PushKind, PushSettings, PushSettingsChange } from "@libras/shared";
import { z } from "zod";
import type { AppDeps } from "../app.ts";
import type { Identity } from "../auth/auth-provider.ts";
import { withIdentity } from "../auth/identity.ts";
import type { IdentityScope } from "../auth/identity.ts";
import type { Database, Tx } from "../db.ts";
import { AppError } from "../errors.ts";
import { dueWhen } from "../notices/email.ts";
import type { LoanNoticeSlot } from "../notices/schedule.ts";
import { PUSH_BATCH_SIZE, RECEIPT_BATCH_SIZE } from "../push/sender.ts";
import type { PushMessage } from "../push/sender.ts";

/**
 * Member Notifications and Push notifications (GLOSSARY: Notification, Push
 * notification): one delivery module owning inbox rows, Announcement read
 * marks, push settings, registered phones, shared wording, sweep jobs, and
 * cleanup. The Expo HTTP client remains isolated behind `push/sender.ts`.
 *
 * - Hold ready, Loan due tomorrow, and Loan now overdue write one inbox row
 *   per Member and event regardless of push switches, and send one push per
 *   Member and event to phones of Members with that kind switched on.
 * - Announcements are read directly from `public.announcements` (ADR 0012)
 *   with read marks in `announcement_reads`, and pushed once per running
 *   Announcement by the sweep.
 * - Delivery helpers never throw: a failed Notification or push must never
 *   stop the email or circulation action that caused it.
 */

export type NotificationDeps = Pick<AppDeps, "db" | "clock" | "logger">;
export type DeliveryDeps = Pick<AppDeps, "db" | "clock" | "logger" | "push">;

/** Single mapping between `PushKind` and the PostgreSQL column / enum value. */
const KIND_COLUMNS = {
  holdReady: "hold_ready",
  loanDueTomorrow: "loan_due_tomorrow",
  loanOverdue: "loan_overdue",
  announcement: "announcement",
} as const satisfies Record<PushKind, string>;

const STORED_KINDS = {
  holdReady: KIND_COLUMNS.holdReady,
  loanDueTomorrow: KIND_COLUMNS.loanDueTomorrow,
  loanOverdue: KIND_COLUMNS.loanOverdue,
} as const satisfies Partial<Record<NotificationKind, string>>;

type StoredNotificationKind = keyof typeof STORED_KINDS;
type StoredKindValue = (typeof STORED_KINDS)[StoredNotificationKind];

const KIND_OF_VALUE = Object.fromEntries(
  (Object.entries(STORED_KINDS) as [StoredNotificationKind, StoredKindValue][]).map(([key, value]) => [value, key]),
) as Record<StoredKindValue, StoredNotificationKind>;

const SETTINGS_SELECT = `hold_ready as "holdReady", loan_due_tomorrow as "loanDueTomorrow", loan_overdue as "loanOverdue", announcement`;

/** How many phones of one Member get push notifications: a phone signed in later replaces the oldest beyond this. */
export const MAX_PUSH_DEVICES = 10;

/** How long after a send its receipt is read: Expo has it within about 15 minutes, and keeps it for a day. */
const RECEIPT_DELAY_MS = 15 * 60_000;
const RECEIPT_KEPT_MS = 24 * 60 * 60_000;

/** The title of an Announcement's inbox entry and push notification. Its body is the Announcement's own title. */
export const ANNOUNCEMENT_NOTIFICATION_TITLE = "New from the library";

/** What a stored Notification is about: the Hold of a Hold ready, the Loan of a Loan notice. */
type StoredNotificationSubject = { holdId: string } | { loanId: string };

interface NewNotification {
  memberId: string;
  occasion: string;
  title: string;
  body: string;
  about: StoredNotificationSubject;
}

interface PushEvent {
  memberId: string;
  kind: PushKind;
  occasion: string;
}

interface PushContent {
  title: string;
  body: string;
  /** The Announcement a tap opens, for an `announcement` push. */
  announcementId?: string;
}

/** A Hold that just became ready for pickup. */
export interface HoldReadyNotice {
  holdId: string;
  memberId: string;
  bookTitle: string;
  pickupEndsAt: Date;
}

/** A Loan whose notice email just went out. */
export interface NotifiedLoan {
  id: string;
  title: string;
  dueAt: Date;
  slot: LoanNoticeSlot;
}

/** `"A"`, `"A" and "B"`, `"A", "B" and "C"`. */
function titles(loans: readonly NotifiedLoan[]): string {
  const quoted = loans.map((loan) => `"${loan.title}"`);
  return quoted.length <= 1 ? quoted.join("") : `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1) ?? ""}`;
}

function holdReadyWords(notice: Pick<HoldReadyNotice, "bookTitle" | "pickupEndsAt">): PushContent {
  return {
    title: "Your Hold is ready",
    body: `"${notice.bookTitle}" is set aside for you at the library desk until ${formatLibraryDateTime(notice.pickupEndsAt)}.`,
  };
}

/** The words about Loans due tomorrow (or today, for a notice the one-email-a-day rule held back). */
function dueTomorrowWords(loans: readonly NotifiedLoan[], now: Date): PushContent {
  const when = new Set(loans.map((loan) => dueWhen(loan, now)));
  const day = when.size === 1 ? [...when][0] : "soon";
  const [only] = loans;
  if (loans.length === 1 && only) {
    return { title: `Your Loan is due ${day}`, body: `${titles(loans)} is due ${day}, ${formatLoanDueAt(only.dueAt.toISOString())}.` };
  }
  return { title: `Your Loans are due ${day}`, body: `${titles(loans)} are due ${day}.` };
}

/** The words about Loans on their first overdue day. */
function nowOverdueWords(loans: readonly NotifiedLoan[]): PushContent {
  const [only] = loans;
  if (loans.length === 1 && only) {
    return {
      title: "Your Loan is overdue",
      body: `${titles(loans)} was due on ${formatLoanDueAt(only.dueAt.toISOString())}. Please return it to the library desk.`,
    };
  }
  return { title: "Your Loans are overdue", body: `${titles(loans)} are overdue. Please return them to the library desk.` };
}

/** One event per Loan and due date: a Renewal gives the Loan a new due date, and so new pushes and Notifications. */
const loanOccasion = (loan: Pick<NotifiedLoan, "id" | "dueAt">) => `${loan.id}:${loan.dueAt.toISOString()}`;

/**
 * Records a Hold-ready Notification in the Member's inbox and sends its Push
 * notification to every phone of theirs when enabled. Never throws.
 */
export async function notifyHoldReady(deps: DeliveryDeps, notice: HoldReadyNotice): Promise<void> {
  const words = holdReadyWords(notice);
  await recordNotifications(deps, "holdReady", [
    { memberId: notice.memberId, occasion: notice.holdId, ...words, about: { holdId: notice.holdId } },
  ]);
  await pushEvents(deps, "holdReady", [{ memberId: notice.memberId, occasion: notice.holdId }], () => words);
}

/**
 * Records inbox Notifications and (unless `options.push === false`) sends
 * batched Push notifications alongside a Loan notice email that just went out:
 * one Notification per Loan due tomorrow or on its first overdue day, and one
 * push per kind. Weekly still-overdue notices are emails only. Never throws.
 */
export async function notifyLoanNotices(
  deps: DeliveryDeps,
  memberId: string,
  loans: readonly NotifiedLoan[],
  options?: { push?: boolean },
): Promise<void> {
  const now = deps.clock.now();
  const dueTomorrow = loans.filter((loan) => loan.slot.kind === "due_tomorrow");
  const nowOverdue = loans.filter((loan) => loan.slot.kind === "now_overdue");
  const entry = (loan: NotifiedLoan, words: { title: string; body: string }): NewNotification => ({
    memberId,
    occasion: loanOccasion(loan),
    ...words,
    about: { loanId: loan.id },
  });

  await recordNotifications(
    deps,
    "loanDueTomorrow",
    dueTomorrow.map((loan) => entry(loan, dueTomorrowWords([loan], now))),
  );
  await recordNotifications(
    deps,
    "loanOverdue",
    nowOverdue.map((loan) => entry(loan, nowOverdueWords([loan]))),
  );

  if (options?.push === false) return;

  const send = (kind: "loanDueTomorrow" | "loanOverdue", list: readonly NotifiedLoan[], words: (claimed: readonly NotifiedLoan[]) => PushContent) =>
    pushEvents(
      deps,
      kind,
      list.map((loan) => ({ memberId, occasion: loanOccasion(loan) })),
      (claimed: readonly PushEvent[]) => words(list.filter((loan) => claimed.some((event) => event.occasion === loanOccasion(loan)))),
    );
  await send("loanDueTomorrow", dueTomorrow, (due) => dueTomorrowWords(due, now));
  await send("loanOverdue", nowOverdue, nowOverdueWords);
}

/**
 * Records Notifications of one kind, at most one per Member and event: an
 * event already recorded adds nothing. A deleted Member gets none. Never
 * throws; logs failures and returns how many were added.
 */
async function recordNotifications(deps: NotificationDeps, kind: StoredNotificationKind, entries: readonly NewNotification[]): Promise<number> {
  if (entries.length === 0) return 0;
  try {
    const result = await deps.db.query(
      `insert into public.notifications (member_id, kind, occasion, title, body, hold_id, loan_id, created_at)
       select e.member_id, $1::text::public.notification_kind, e.occasion, e.title, e.body, e.hold_id, e.loan_id, $8
         from unnest($2::uuid[], $3::text[], $4::text[], $5::text[], $6::uuid[], $7::uuid[])
                as e (member_id, occasion, title, body, hold_id, loan_id)
         join public.members m on m.user_id = e.member_id and m.deleted_at is null
       on conflict on constraint notifications_once do nothing`,
      [
        STORED_KINDS[kind],
        entries.map((entry) => entry.memberId),
        entries.map((entry) => entry.occasion),
        entries.map((entry) => entry.title),
        entries.map((entry) => entry.body),
        entries.map((entry) => ("holdId" in entry.about ? entry.about.holdId : null)),
        entries.map((entry) => ("loanId" in entry.about ? entry.about.loanId : null)),
        deps.clock.now(),
      ],
    );
    return result.rowCount ?? 0;
  } catch (error) {
    deps.logger.error(`The "${kind}" Notifications could not be recorded`, error);
    return 0;
  }
}

/** Every Notification, Announcement read mark, and registered phone of the Member goes: Delete my account. */
export async function forgetMemberNotifications(tx: Tx, memberId: string): Promise<void> {
  await tx.query("delete from public.notifications where member_id = $1", [memberId]);
  await tx.query("delete from public.announcement_reads where member_id = $1", [memberId]);
  await forgetPushDevicesOf(tx, memberId);
}

/** The phone stops getting push notifications: it signed out or its token was rejected. */
export async function forgetPushDevice(db: Database | Tx, token: string): Promise<void> {
  await db.query("delete from public.push_devices where token = $1", [token]);
}

/** Every phone of the Member stops getting push notifications: Sign out of all devices, Delete my account. */
export async function forgetPushDevicesOf(db: Database | Tx, memberId: string): Promise<void> {
  await db.query("delete from public.push_devices where member_id = $1", [memberId]);
}

/** The Member's push switches. Every Member has a row (a trigger adds it with the Member). */
export async function pushSettingsOf(db: Database | Tx, memberId: string): Promise<PushSettings> {
  const { rows } = await db.query<PushSettings>(`select ${SETTINGS_SELECT} from public.push_settings where member_id = $1`, [memberId]);
  const settings = rows[0];
  if (!settings) throw new Error(`Member ${memberId} has no push settings`);
  return settings;
}

/** Changes the named switches and keeps the others. Returns them all. */
export async function changePushSettings(db: Database, memberId: string, change: PushSettingsChange): Promise<PushSettings> {
  const entries = (Object.entries(change) as [PushKind, boolean | undefined][]).filter(
    (entry): entry is [PushKind, boolean] => entry[1] !== undefined,
  );
  if (entries.length === 0) return pushSettingsOf(db, memberId);
  const assignments = entries.map(([kind], index) => `${KIND_COLUMNS[kind]} = $${index + 2}`);
  const { rows } = await db.query<PushSettings>(
    `update public.push_settings set ${assignments.join(", ")} where member_id = $1 returning ${SETTINGS_SELECT}`,
    [memberId, ...entries.map(([, on]) => on)],
  );
  const settings = rows[0];
  if (!settings) throw new Error(`Member ${memberId} has no push settings`);
  return settings;
}

/**
 * Records that this phone gets the Member's push notifications. A token another
 * Member had moves to this one (one phone, one signed-in Member). A Member keeps
 * their `MAX_PUSH_DEVICES` newest phones.
 */
export async function registerPushDevice(deps: Pick<AppDeps, "db" | "clock">, memberId: string, token: string): Promise<void> {
  await deps.db.query(
    `insert into public.push_devices (token, member_id, registered_at) values ($1, $2, $3)
     on conflict (token) do update set member_id = excluded.member_id, registered_at = excluded.registered_at`,
    [token, memberId, deps.clock.now()],
  );
  await deps.db.query(
    `delete from public.push_devices
      where member_id = $1
        and token not in (select token from public.push_devices where member_id = $1 order by registered_at desc, token limit $2)`,
    [memberId, MAX_PUSH_DEVICES],
  );
}

/** Claims events for pushing so a second sweep or call never pushes the same event twice. */
async function claim(deps: DeliveryDeps, kind: PushKind, events: readonly { memberId: string; occasion: string }[]): Promise<PushEvent[]> {
  if (events.length === 0) return [];
  const { rows } = await deps.db.query<{ member_id: string; occasion: string }>(
    `insert into public.push_sends (member_id, kind, occasion, sent_at)
     select e.member_id, $1::text::public.push_kind, e.occasion, $4
       from unnest($2::uuid[], $3::text[]) as e (member_id, occasion)
       join public.push_settings s on s.member_id = e.member_id and s.${KIND_COLUMNS[kind]}
      where exists (select 1 from public.push_devices d where d.member_id = e.member_id)
     on conflict do nothing
     returning member_id, occasion`,
    [KIND_COLUMNS[kind], events.map((event) => event.memberId), events.map((event) => event.occasion), deps.clock.now()],
  );
  return rows.map((row) => ({ memberId: row.member_id, kind, occasion: row.occasion }));
}

async function tokensOf(db: Database, memberIds: readonly string[]): Promise<Map<string, string[]>> {
  if (memberIds.length === 0) return new Map();
  const { rows } = await db.query<{ member_id: string; token: string }>(
    "select member_id, token from public.push_devices where member_id = any($1::uuid[]) order by member_id, registered_at",
    [memberIds],
  );
  const tokens = new Map<string, string[]>();
  for (const row of rows) tokens.set(row.member_id, [...(tokens.get(row.member_id) ?? []), row.token]);
  return tokens;
}

async function deliver(deps: DeliveryDeps, messages: readonly PushMessage[]): Promise<number> {
  let accepted = 0;
  for (let start = 0; start < messages.length; start += PUSH_BATCH_SIZE) {
    const batch = messages.slice(start, start + PUSH_BATCH_SIZE);
    try {
      const tickets = await deps.push.send(batch);
      for (const [index, ticket] of tickets.entries()) {
        const token = batch[index]?.to;
        if (token === undefined) continue;
        if (ticket.status === "ok") {
          accepted += 1;
          await deps.db.query("insert into public.push_tickets (id, token, sent_at) values ($1, $2, $3) on conflict do nothing", [
            ticket.id,
            token,
            deps.clock.now(),
          ]);
        } else if (ticket.status === "invalid_token") {
          await forgetPushDevice(deps.db, token);
        } else {
          deps.logger.error(`A push notification was refused: ${ticket.message}`);
        }
      }
    } catch (error) {
      deps.logger.error(`${batch.length} push notifications could not be sent`, error);
    }
  }
  return accepted;
}

async function pushEvents(
  deps: DeliveryDeps,
  kind: PushKind,
  events: readonly { memberId: string; occasion: string }[],
  content: (claimed: readonly PushEvent[]) => PushContent,
): Promise<number> {
  try {
    const claimed = await claim(deps, kind, events);
    if (claimed.length === 0) return 0;
    const byMember = new Map<string, PushEvent[]>();
    for (const event of claimed) byMember.set(event.memberId, [...(byMember.get(event.memberId) ?? []), event]);
    const tokens = await tokensOf(deps.db, [...byMember.keys()]);
    const messages: PushMessage[] = [];
    for (const [memberId, own] of byMember) {
      const { announcementId, ...words } = content(own);
      const data = announcementId === undefined ? { kind } : { kind, announcementId };
      for (const token of tokens.get(memberId) ?? []) messages.push({ to: token, ...words, data });
    }
    return await deliver(deps, messages);
  } catch (error) {
    deps.logger.error(`The "${kind}" push notifications could not be sent`, error);
    return 0;
  }
}

/**
 * The sweep's push receipt job: reads receipts of tickets sent at least 15
 * minutes ago and forgets tokens rejected as no longer registered.
 */
export async function checkPushReceipts(deps: DeliveryDeps): Promise<number> {
  const now = deps.clock.now().getTime();
  await deps.db.query("delete from public.push_tickets where sent_at < $1", [new Date(now - RECEIPT_KEPT_MS)]);
  const { rows } = await deps.db.query<{ id: string; token: string }>(
    "select id, token from public.push_tickets where sent_at <= $1 order by sent_at, id limit $2",
    [new Date(now - RECEIPT_DELAY_MS), RECEIPT_BATCH_SIZE],
  );
  if (rows.length === 0) return 0;
  const receipts = await deps.push.receipts(rows.map((row) => row.id));
  let forgotten = 0;
  for (const row of rows) {
    if (receipts.get(row.id) !== "invalid_token") continue;
    await forgetPushDevice(deps.db, row.token);
    forgotten += 1;
  }
  await deps.db.query("delete from public.push_tickets where id = any($1::text[])", [[...receipts.keys()]]);
  return forgotten;
}

/**
 * The sweep's Announcement job: pushes each running Announcement, once, to every
 * Member who has Announcements switched on and a phone.
 */
export async function pushRunningAnnouncement(deps: DeliveryDeps): Promise<number> {
  const now = deps.clock.now();
  const { rows } = await deps.db.query<{ id: string; title: string }>(
    "select id, title from public.announcements where starts_at <= $1 and ends_at > $1 order by starts_at, created_at",
    [now],
  );
  let accepted = 0;
  for (const announcement of rows) {
    const members = await deps.db.query<{ member_id: string }>(
      `select s.member_id from public.push_settings s
        where s.announcement
          and exists (select 1 from public.push_devices d where d.member_id = s.member_id)
          and not exists (select 1 from public.push_sends p
                           where p.member_id = s.member_id and p.kind = 'announcement' and p.occasion = $1)`,
      [announcement.id],
    );
    accepted += await pushEvents(
      deps,
      "announcement",
      members.rows.map((row) => ({ memberId: row.member_id, occasion: announcement.id })),
      () => ({ title: ANNOUNCEMENT_NOTIFICATION_TITLE, body: announcement.title, announcementId: announcement.id }),
    );
  }
  return accepted;
}

/** Where a page of Notifications ends: the time and id of its last entry. Older entries come after it. */
interface Cursor {
  at: Date;
  id: string;
}

const cursorSchema = z.strictObject({ at: z.iso.datetime(), id: z.uuid() });

function encodeCursor(entry: Pick<MemberNotification, "at" | "id">): string {
  return Buffer.from(JSON.stringify({ at: entry.at, id: entry.id })).toString("base64url");
}

function decodeCursor(text: string): Cursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
  } catch {
    parsed = undefined;
  }
  const cursor = cursorSchema.safeParse(parsed);
  if (!cursor.success) throw new AppError(400, "invalid_request", NOTIFICATION_MESSAGES.invalidCursor);
  return { at: new Date(cursor.data.at), id: cursor.data.id };
}

/**
 * The Announcements that are entries of the Member's inbox: those that have
 * started (and really ran: one ended at the moment it started never showed),
 * and that were still running or yet to come when the Member joined.
 */
const MEMBER_ANNOUNCEMENTS = `
  from public.announcements a
  join public.members m on m.user_id = $1
 where a.starts_at <= $2 and a.ends_at > a.starts_at and a.ends_at > m.created_at`;

interface AnnouncementEntryRow {
  id: string;
  title: string;
  starts_at: Date;
}

async function announcementEntries(db: Database, memberId: string, now: Date, before: Cursor | null, limit: number): Promise<AnnouncementEntryRow[]> {
  const { rows } = await db.query<AnnouncementEntryRow>(
    `select a.id, a.title, a.starts_at ${MEMBER_ANNOUNCEMENTS}
       and ($3::timestamptz is null or (a.starts_at, a.id) < ($3::timestamptz, $4::uuid))
     order by a.starts_at desc, a.id desc
     limit $5`,
    [memberId, now, before?.at ?? null, before?.id ?? null, limit],
  );
  return rows;
}

async function announcementIds(db: Database, memberId: string, now: Date): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(`select a.id ${MEMBER_ANNOUNCEMENTS}`, [memberId, now]);
  return rows.map((row) => row.id);
}

interface NotificationRow {
  id: string;
  kind: StoredKindValue;
  title: string;
  body: string;
  created_at: Date;
  read: boolean;
  hold_id: string | null;
  loan_id: string | null;
}

function toMemberNotification(row: NotificationRow): MemberNotification {
  const about =
    row.hold_id !== null ? { kind: "hold" as const, holdId: row.hold_id } : row.loan_id !== null ? { kind: "loan" as const, loanId: row.loan_id } : null;
  if (about === null) throw new Error(`Notification ${row.id} is about nothing`);
  return { id: row.id, kind: KIND_OF_VALUE[row.kind], title: row.title, body: row.body, at: row.created_at.toISOString(), read: row.read, about };
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const newestFirst = (a: MemberNotification, b: MemberNotification) => compare(b.at, a.at) || compare(b.id, a.id);

async function countUnread(scope: IdentityScope, memberId: string, announcements: readonly string[]): Promise<number> {
  const { rows } = await scope.query<{ unread: number }>(
    `select ((select count(*) from public.notifications where member_id = $1 and read_at is null)
             + cardinality($2::uuid[])
             - (select count(*) from public.announcement_reads where member_id = $1 and announcement_id = any($2::uuid[])))::int as unread`,
    [memberId, announcements],
  );
  return rows[0]?.unread ?? 0;
}

/**
 * A page of the Member's Notifications, newest first: `NOTIFICATIONS_PAGE_SIZE`
 * of them, older than `before` when given, with the unread count of all of them.
 */
export async function listNotifications(deps: NotificationDeps, identity: Identity, before: string | undefined): Promise<MyNotificationsResponse> {
  const now = deps.clock.now();
  const cursor = before === undefined ? null : decodeCursor(before);
  const memberId = identity.userId;
  const announcements = await announcementEntries(deps.db, memberId, now, cursor, NOTIFICATIONS_PAGE_SIZE + 1);
  const allAnnouncements = await announcementIds(deps.db, memberId, now);

  const { own, readAnnouncements, unread } = await withIdentity(deps.db, identity, async (scope) => {
    const rows = await scope.query<NotificationRow>(
      `select id, kind::text as kind, title, body, created_at, read_at is not null as read, hold_id, loan_id
         from public.notifications
        where member_id = $1 and ($2::timestamptz is null or (created_at, id) < ($2::timestamptz, $3::uuid))
        order by created_at desc, id desc
        limit $4`,
      [memberId, cursor?.at ?? null, cursor?.id ?? null, NOTIFICATIONS_PAGE_SIZE + 1],
    );
    const reads = await scope.query<{ announcement_id: string }>(
      "select announcement_id from public.announcement_reads where member_id = $1 and announcement_id = any($2::uuid[])",
      [memberId, announcements.map((row) => row.id)],
    );
    return {
      own: rows.rows,
      readAnnouncements: new Set(reads.rows.map((row) => row.announcement_id)),
      unread: await countUnread(scope, memberId, allAnnouncements),
    };
  });

  const merged = [
    ...own.map(toMemberNotification),
    ...announcements.map(
      (row): MemberNotification => ({
        id: row.id,
        kind: "announcement",
        title: ANNOUNCEMENT_NOTIFICATION_TITLE,
        body: row.title,
        at: row.starts_at.toISOString(),
        read: readAnnouncements.has(row.id),
        about: { kind: "announcement", announcementId: row.id },
      }),
    ),
  ].sort(newestFirst);
  const page = merged.slice(0, NOTIFICATIONS_PAGE_SIZE);
  const last = page.at(-1);
  return { notifications: page, nextCursor: merged.length > NOTIFICATIONS_PAGE_SIZE && last ? encodeCursor(last) : null, unread };
}

/** How many of the Member's Notifications are unread. */
export async function unreadNotifications(deps: NotificationDeps, identity: Identity): Promise<number> {
  const announcements = await announcementIds(deps.db, identity.userId, deps.clock.now());
  return withIdentity(deps.db, identity, (scope) => countUnread(scope, identity.userId, announcements));
}

/**
 * Marks one of the Member's Notifications read (again is harmless) and returns
 * the unread count. 404 when the Member has no Notification with that id.
 */
export async function markNotificationRead(deps: NotificationDeps, identity: Identity, id: string): Promise<number> {
  const now = deps.clock.now();
  const memberId = identity.userId;
  const announcements = await announcementIds(deps.db, memberId, now);
  return withIdentity(deps.db, identity, async (scope) => {
    const own = await scope.query("update public.notifications set read_at = coalesce(read_at, $3) where id = $1 and member_id = $2", [id, memberId, now]);
    if (own.rowCount === 0) {
      if (!announcements.includes(id)) throw new AppError(404, "notification_not_found", NOTIFICATION_MESSAGES.notFound);
      await scope.query(
        "insert into public.announcement_reads (member_id, announcement_id, read_at) values ($1, $2, $3) on conflict do nothing",
        [memberId, id, now],
      );
    }
    return countUnread(scope, memberId, announcements);
  });
}

/** Marks every Notification of the Member read, and returns the unread count. */
export async function markAllNotificationsRead(deps: NotificationDeps, identity: Identity): Promise<number> {
  const now = deps.clock.now();
  const memberId = identity.userId;
  const announcements = await announcementIds(deps.db, memberId, now);
  return withIdentity(deps.db, identity, async (scope) => {
    await scope.query("update public.notifications set read_at = $2 where member_id = $1 and read_at is null", [memberId, now]);
    await scope.query(
      `insert into public.announcement_reads (member_id, announcement_id, read_at)
       select $1, unnest($2::uuid[]), $3
       on conflict do nothing`,
      [memberId, announcements, now],
    );
    return countUnread(scope, memberId, announcements);
  });
}
