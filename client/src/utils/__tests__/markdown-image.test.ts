import { describe, expect, it } from "bun:test";
import { isMarkdownImageLinkAtEnd, shouldRenderMarkdownImageAsBlock } from "../markdown-image";

describe("markdown image layout classification", () => {
  it("treats images at the start of content or on a new line as blocks", () => {
    expect(shouldRenderMarkdownImageAsBlock("", 0)).toBe(true);
    expect(shouldRenderMarkdownImageAsBlock("   \n", 0)).toBe(true);
    expect(shouldRenderMarkdownImageAsBlock("paragraph\n", 1)).toBe(true);
    expect(shouldRenderMarkdownImageAsBlock("paragraph\n  ", 1)).toBe(true);
  });

  it("keeps inline images embedded in text inline", () => {
    expect(shouldRenderMarkdownImageAsBlock("hello ", 0)).toBe(false);
    expect(shouldRenderMarkdownImageAsBlock("text before (with paren)", 0)).toBe(false);
    expect(shouldRenderMarkdownImageAsBlock("| cell ", 0)).toBe(false);
  });

  it("corrects the trailing-image detector", () => {
    expect(isMarkdownImageLinkAtEnd("![alt](https://example.com/a.png)")).toBe(true);
    expect(isMarkdownImageLinkAtEnd("text (not an image)")).toBe(false);
    expect(isMarkdownImageLinkAtEnd("text ![alt](https://example.com/a.png)")).toBe(false);
    expect(isMarkdownImageLinkAtEnd("text\n![alt](https://example.com/a.png)")).toBe(true);
  });
});
