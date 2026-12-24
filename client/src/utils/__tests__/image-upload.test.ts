import { describe, expect, it } from "bun:test";
import { normalizeImageUrl, parseImageUrlMetadata } from "../image-upload";

describe("normalizeImageUrl", () => {
  it("keeps relative image paths intact", () => {
    expect(normalizeImageUrl("./photo.png")).toBe("./photo.png");
    expect(normalizeImageUrl("../photo.png")).toBe("../photo.png");
    expect(normalizeImageUrl("images/photo.png")).toBe("images/photo.png");
    expect(normalizeImageUrl("photo.png")).toBe("photo.png");
  });

  it("keeps absolute, data, blob, and protocol-relative URLs intact", () => {
    expect(normalizeImageUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(normalizeImageUrl("http://example.com/a.png")).toBe("http://example.com/a.png");
    expect(normalizeImageUrl("/uploads/a.png")).toBe("/uploads/a.png");
    expect(normalizeImageUrl("//cdn.example.com/a.png")).toBe("//cdn.example.com/a.png");
    expect(normalizeImageUrl("data:image/png;base64,abc")).toBe("data:image/png;base64,abc");
    expect(normalizeImageUrl("blob:https://example.com/id")).toBe("blob:https://example.com/id");
  });

  it("adds https only to host-looking URLs that are missing a protocol", () => {
    expect(normalizeImageUrl("cdn.example.com/images/a.png")).toBe("https://cdn.example.com/images/a.png");
    expect(normalizeImageUrl("img.example.co.uk:8080/a.png")).toBe("https://img.example.co.uk:8080/a.png");
  });
});

describe("parseImageUrlMetadata", () => {
  it("parses blurhash and dimensions from the fragment without breaking relative paths", () => {
    expect(parseImageUrlMetadata("images/photo.png#blurhash=abc&width=640&height=480")).toEqual({
      src: "images/photo.png",
      blurhash: "abc",
      width: 640,
      height: 480,
    });
  });
});
