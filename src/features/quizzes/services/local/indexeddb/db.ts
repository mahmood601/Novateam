import { Dexie, type Table } from "dexie";
import type {
  Answer,
  AppFont,
  CachedSection,
  CachedSubject,
  CachedYear,
  Favorite,
  Passage,
  Question,
} from "../../../types";
import type {
  CachedLecture,
  CachedLectureContent,
} from "../../../../lectures/types/cached-lecture";
export type {
  Answer,
  AppFont,
  CachedSection,
  CachedSubject,
  CachedYear,
  Favorite,
  Passage,
  Question,
} from "../../../types";
export type {
  CachedLecture,
  CachedLectureContent,
} from "../../../../lectures/types/cached-lecture";

// NOTE: لا ترفع SCHEMA_VERSION إلا عند تغيير بنية جدولي questions أو passages فعلاً،
// لأن checkAndMigrateIfNeeded() تمسح الأسئلة المحمّلة محلياً ومفاتيح sync_* عند رفعه.
export const SCHEMA_VERSION = 6;
export const SCHEMA_KEY = "db_schema_version";
export const SYNC_KEY = (subject: string) => `sync_${subject}`;
export const PASSAGES_SYNC_KEY = (subject: string) => `passages_sync_${subject}`;

class AppDB extends Dexie {
  questions!: Table<Question, string>;
  answers!: Table<Answer, string>;
  favorites!: Table<Favorite, string>;
  sections!: Table<CachedSection, number>;
  subjects!: Table<CachedSubject, string>;
  years!: Table<CachedYear, string>;
  passages!: Table<Passage, string>;
  appFont!: Table<AppFont, string>;
  lectures!: Table<CachedLecture, string>;
  lectureContents!: Table<CachedLectureContent, string>;

  constructor() {
    super("db");

    this.version(2).stores({
      questions: `
        $id,
        subject,
        season_id,
        year_id,
        [subject+season_id],
        [subject+year_id]
      `,
      answers: `
        $id,
        subject,
        season_id,
        year_id,
        [subject+season_id],
        [subject+year_id]
      `,
      favorites: `
        $id,
        questionId,
        subject,
        [subject+questionId]
      `,
      sections: `
        id,
        subject_id,
        type,
        [subject_id+type]
      `,
      subjects: `id, *year_keys`,
      years: `id`,
    });

    this.version(3).stores({
      years: `id, *subjects`,
    });

    this.version(4).stores({
      questions: `
        $id,
        subject,
        season_id,
        year_id,
        passage_id,
        [subject+season_id],
        [subject+year_id]
      `,
      passages: `
        $id,
        subject_id,
        season_id,
        year_id,
        [subject_id+season_id],
        [subject_id+year_id]
      `,
    });

    this.version(5).stores({
      answers: `
        $id,
        subject,
        season_id,
        year_id,
        answeredAt,
        [subject+season_id],
        [subject+year_id]
      `,
    });

    this.version(6).stores({
      appFont: `id`,
    });

    // Lecture metadata (list) is synced in bulk per subject; content is
    // kept in its own store so opening the lectures list never pulls the
    // full JSON body of every lecture with it (see lectures.ts).
    this.version(7).stores({
      lectures: `
        id,
        subject_id,
        season_id,
        status,
        [subject_id+season_id]
      `,
      lectureContents: `id`,
    });
  }
}

const db = new AppDB();
export { db };

/** مقارنة رقمية آمنة بين طابعين زمنيين ISO بدل المقارنة النصية */
export function isRemoteNewer(
  remote: string | number | null | undefined,
  local: string | number | null | undefined,
): boolean {
  if (remote === null || remote === undefined || remote === "") return false;
  if (local === null || local === undefined || local === "") return true;

  const remoteMs = typeof remote === "number" ? remote : Date.parse(remote);
  const localMs = typeof local === "number" ? local : Date.parse(local);

  if (Number.isFinite(remoteMs) && Number.isFinite(localMs)) {
    return remoteMs > localMs;
  }
  return String(remote) > String(local);
}

export function saveLastSync(subject: string, timestamp?: string | number) {
  const value =
    timestamp !== undefined && timestamp !== ""
      ? String(timestamp)
      : new Date().toISOString();
  localStorage.setItem(SYNC_KEY(subject), value);
}

export function getLastSync(subject: string): string | null {
  return localStorage.getItem(SYNC_KEY(subject));
}

export function resetSync(subject: string) {
  localStorage.removeItem(SYNC_KEY(subject));
}

export function resetPassagesSync(subject: string) {
  localStorage.removeItem(PASSAGES_SYNC_KEY(subject));
}
