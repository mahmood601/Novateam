import { afterEach, describe, expect, it, vi } from "vitest";
import { hasAnyPerm, hasPerm, isGrantActive, type Grant } from "./permissions";

function makeGrant(overrides: Partial<Grant> = {}): Grant {
  return {
    id: 1,
    user_id: "user-1",
    scope: "quiz",
    subject_id: "subj-1",
    level: "contribute",
    expires_at: null,
    granted_by: "super-1",
    ...overrides,
  };
}

describe("permissions", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("isGrantActive", () => {
    const now = new Date("2026-06-15T12:00:00Z").getTime();

    it("returns true when expires_at is null", () => {
      expect(isGrantActive({ expires_at: null }, now)).toBe(true);
    });

    it("returns true when expires_at is in the future", () => {
      expect(isGrantActive({ expires_at: "2026-06-15T12:00:01Z" }, now)).toBe(true);
    });

    it("returns false when expires_at is equal to or before now", () => {
      expect(isGrantActive({ expires_at: "2026-06-15T12:00:00Z" }, now)).toBe(false);
      expect(isGrantActive({ expires_at: "2026-06-15T11:59:59Z" }, now)).toBe(false);
    });
  });

  describe("hasPerm", () => {
    it("always allows super-admin regardless of grants", () => {
      expect(hasPerm("super-admin", [], "admins", null, "manage")).toBe(true);
      expect(hasPerm("super-admin", [], "quiz", "subj-99", "manage")).toBe(true);
    });

    it("always denies student, null, and undefined", () => {
      const grants = [makeGrant({ scope: "quiz", subject_id: null, level: "manage" })];
      expect(hasPerm("student", grants, "quiz", "subj-1", "contribute")).toBe(false);
      expect(hasPerm(null, grants, "quiz", "subj-1", "contribute")).toBe(false);
      expect(hasPerm(undefined, grants, "quiz", "subj-1", "contribute")).toBe(false);
    });

    it("enforces level hierarchy: contribute < publish < manage", () => {
      const grants = [makeGrant({ level: "publish" })];
      expect(hasPerm("admin", grants, "quiz", "subj-1", "contribute")).toBe(true);
      expect(hasPerm("admin", grants, "quiz", "subj-1", "publish")).toBe(true);
      expect(hasPerm("admin", grants, "quiz", "subj-1", "manage")).toBe(false);
    });

    it("matches specific subject grants and rejects other subjects", () => {
      const grants = [makeGrant({ subject_id: "subj-1", level: "manage" })];
      expect(hasPerm("admin", grants, "quiz", "subj-1", "manage")).toBe(true);
      expect(hasPerm("admin", grants, "quiz", "subj-2", "contribute")).toBe(false);
      expect(hasPerm("admin", grants, "quiz", null, "contribute")).toBe(false);
    });

    it("treats subject_id: null as a wildcard covering all subjects", () => {
      const grants = [makeGrant({ subject_id: null, level: "publish" })];
      expect(hasPerm("admin", grants, "quiz", "any-subject", "publish")).toBe(true);
      expect(hasPerm("admin", grants, "quiz", null, "publish")).toBe(true);
    });

    it("ignores grants for a different scope", () => {
      const grants = [makeGrant({ scope: "lecture", subject_id: null, level: "manage" })];
      expect(hasPerm("admin", grants, "quiz", "subj-1", "contribute")).toBe(false);
    });

    it("ignores expired grants", () => {
      vi.spyOn(Date, "now").mockReturnValue(
        new Date("2026-06-15T12:00:00Z").getTime(),
      );
      const expired = [makeGrant({ expires_at: "2026-06-15T11:00:00Z", level: "manage" })];
      expect(hasPerm("admin", expired, "quiz", "subj-1", "contribute")).toBe(false);
    });
  });

  describe("hasAnyPerm", () => {
    it("allows super-admin for any scope and level", () => {
      expect(hasAnyPerm("super-admin", [], "subjects", "manage")).toBe(true);
    });

    it("denies non-admin roles", () => {
      const grants = [makeGrant({ level: "manage" })];
      expect(hasAnyPerm("student", grants, "quiz", "contribute")).toBe(false);
    });

    it("returns true if admin has at least one active grant meeting min level for scope", () => {
      const grants = [
        makeGrant({ scope: "lecture", level: "contribute" }),
        makeGrant({ id: 2, scope: "quiz", subject_id: "subj-2", level: "publish" }),
      ];
      expect(hasAnyPerm("admin", grants, "quiz", "publish")).toBe(true);
      expect(hasAnyPerm("admin", grants, "quiz", "manage")).toBe(false);
      expect(hasAnyPerm("admin", grants, "subjects", "contribute")).toBe(false);
    });
  });
});
