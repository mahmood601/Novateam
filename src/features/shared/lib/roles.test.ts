import { describe, expect, it } from "vitest";
import { isAdminRole, isSuperAdminRole, parseRole } from "./roles";

describe("roles", () => {
  describe("parseRole", () => {
    it("returns admin for 'admin'", () => {
      expect(parseRole("admin")).toBe("admin");
    });

    it("returns super-admin for 'super-admin'", () => {
      expect(parseRole("super-admin")).toBe("super-admin");
    });

    it("falls back to student for unknown, null, or invalid values", () => {
      expect(parseRole("student")).toBe("student");
      expect(parseRole("owner")).toBe("student");
      expect(parseRole("")).toBe("student");
      expect(parseRole(null)).toBe("student");
      expect(parseRole(undefined)).toBe("student");
      expect(parseRole(123)).toBe("student");
    });
  });

  describe("isAdminRole", () => {
    it("returns true for admin and super-admin", () => {
      expect(isAdminRole("admin")).toBe(true);
      expect(isAdminRole("super-admin")).toBe(true);
    });

    it("returns false for student, null, and undefined", () => {
      expect(isAdminRole("student")).toBe(false);
      expect(isAdminRole(null)).toBe(false);
      expect(isAdminRole(undefined)).toBe(false);
    });
  });

  describe("isSuperAdminRole", () => {
    it("returns true only for super-admin", () => {
      expect(isSuperAdminRole("super-admin")).toBe(true);
      expect(isSuperAdminRole("admin")).toBe(false);
      expect(isSuperAdminRole("student")).toBe(false);
      expect(isSuperAdminRole(null)).toBe(false);
      expect(isSuperAdminRole(undefined)).toBe(false);
    });
  });
});
