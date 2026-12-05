import { describe, expect, it } from "vitest";
import {
  MAX_EMAIL_LENGTH,
  normalizeWaitlistEmail,
  normalizeWaitlistLocale,
} from "@/lib/waitlist/normalize";

describe("normalizeWaitlistEmail", () => {
  it("lowercases and trims so the unique index sees one person", () => {
    expect(normalizeWaitlistEmail("  Alex@Example.COM ")).toBe("alex@example.com");
    expect(normalizeWaitlistEmail("alex@example.com")).toBe("alex@example.com");
  });

  it("keeps plus-tags and subdomains intact", () => {
    expect(normalizeWaitlistEmail("First.Last+Launch@Sub.Example.co.uk")).toBe(
      "first.last+launch@sub.example.co.uk"
    );
  });

  it("rejects unusable shapes instead of storing them", () => {
    expect(normalizeWaitlistEmail("")).toBeNull();
    expect(normalizeWaitlistEmail("   ")).toBeNull();
    expect(normalizeWaitlistEmail("nope")).toBeNull();
    expect(normalizeWaitlistEmail("a@b")).toBeNull();
    expect(normalizeWaitlistEmail("a b@example.com")).toBeNull();
  });

  it("rejects an address past the RFC length bound", () => {
    const local = "a".repeat(MAX_EMAIL_LENGTH);
    expect(normalizeWaitlistEmail(`${local}@example.com`)).toBeNull();
  });
});

describe("normalizeWaitlistLocale", () => {
  it("accepts the two locales the launch email is written in", () => {
    expect(normalizeWaitlistLocale("en")).toBe("en");
    expect(normalizeWaitlistLocale(" ES ")).toBe("es");
  });

  it("stores null for anything else rather than guessing a fallback", () => {
    expect(normalizeWaitlistLocale("fr")).toBeNull();
    expect(normalizeWaitlistLocale("")).toBeNull();
    expect(normalizeWaitlistLocale("en-US")).toBeNull();
  });
});
