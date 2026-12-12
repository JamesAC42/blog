import { describe, expect, it } from "vitest";
import { LinkSchema, ProjectSchema, safeHref } from "@/lib/content/schema";

describe("safeHref", () => {
  it("keeps web, mail and on-site links", () => {
    expect(safeHref(" https://hanbok.study/x?y=1 ")).toBe("https://hanbok.study/x?y=1");
    expect(safeHref("http://example.com")).toBe("http://example.com");
    expect(safeHref("mailto:a@example.com")).toBe("mailto:a@example.com");
    expect(safeHref("/articles")).toBe("/articles");
    expect(safeHref("#about")).toBe("#about");
  });
  it("completes a bare domain or email address", () => {
    expect(safeHref("github.com/someone")).toBe("https://github.com/someone");
    expect(safeHref("a@example.com")).toBe("mailto:a@example.com");
  });
  it("drops anything that could run script or leave the site oddly", () => {
    expect(safeHref("javascript:alert(1)")).toBe("");
    expect(safeHref("JaVaScRiPt:alert(1)")).toBe("");
    expect(safeHref("data:text/html,<script>1</script>")).toBe("");
    expect(safeHref("//evil.example")).toBe("");
    expect(safeHref("vbscript:x")).toBe("");
    expect(safeHref("")).toBe("");
  });
  it("is applied by the stored schemas", () => {
    expect(LinkSchema.parse({ label: "x", url: "javascript:alert(1)" }).url).toBe("");
    const p = ProjectSchema.parse({ id: "a", name: "A", url: "example.com", src: "javascript:1" });
    expect(p.url).toBe("https://example.com");
    expect(p.src).toBe("");
  });
});
