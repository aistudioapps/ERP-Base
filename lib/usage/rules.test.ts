import { describe, expect, it } from "vitest";
import { daysToReport, moduleOfArea, moduleOfPath, reportUrl, userCode } from "./rules";

describe("usage rules", () => {
  it("maps pages to modules", () => {
    expect(moduleOfPath("/crm/enquiries/abc?x=1")).toBe("erp-crm");
    expect(moduleOfPath("/rate-card")).toBe("erp-rate-card");
    expect(moduleOfPath("/settings/users")).toBe("erp-settings");
    expect(moduleOfPath("/")).toBe("erp-home");
    expect(moduleOfPath("/profile")).toBe("erp-home");
  });
  it("maps activity areas to modules, and leaves sign-ins out", () => {
    expect(moduleOfArea("Orders")).toBe("erp-orders");
    expect(moduleOfArea("Roles")).toBe("erp-settings");
    expect(moduleOfArea("Sign-in")).toBeNull();
  });
  it("accepts only https (or this machine) for the owner address", () => {
    expect(reportUrl("https://owner.example.com/")).toBe("https://owner.example.com");
    expect(reportUrl("http://owner.example.com")).toBeNull();
    expect(reportUrl("http://localhost:3100")).toBe("http://localhost:3100");
    expect(reportUrl("")).toBeNull();
    expect(reportUrl(undefined)).toBeNull();
  });
  it("makes a stable code that is not the id and differs by key", () => {
    const a = userCode("secret-one", "user-1");
    expect(a).toBe(userCode("secret-one", "user-1"));
    expect(a).not.toContain("user-1");
    expect(a).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(a).not.toBe(userCode("secret-two", "user-1"));
  });
  it("lists the days to send: yesterday first time, a catch-up after a gap, never today, at most 14", () => {
    expect(daysToReport(null, null, "2026-12-30")).toEqual(["2026-12-29"]);
    expect(daysToReport("2026-12-27", null, "2026-12-30")).toEqual(["2026-12-28", "2026-12-29"]);
    expect(daysToReport("2026-12-29", null, "2026-12-30")).toEqual([]);
    expect(daysToReport("2026-01-01", null, "2026-12-30")).toHaveLength(14);
  });
});
