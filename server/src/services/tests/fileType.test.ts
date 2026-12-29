import { describe, it, expect } from "vitest";
import { detectImageType } from "../fileType";

function bytes(...b: number[]): Uint8Array {
  const arr = new Uint8Array(12);
  b.forEach((v, i) => (arr[i] = v));
  return arr;
}

describe("image file-type detection", () => {
  it("detects PNG from bytes", () => {
    expect(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47))).toBe("image/png");
  });

  it("detects JPEG from bytes", () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff))).toBe("image/jpeg");
  });

  it("detects GIF from bytes", () => {
    expect(detectImageType(bytes(0x47, 0x49, 0x46))).toBe("image/gif");
  });

  it("detects WebP from RIFF/WEBP bytes", () => {
    const header = bytes(
      0x52,
      0x49,
      0x46,
      0x46,
      0,
      0,
      0,
      0,
      0x57,
      0x45,
      0x42,
      0x50,
    );
    expect(detectImageType(header)).toBe("image/webp");
  });

  it("rejects SVG and unknown types", () => {
    expect(
      detectImageType(bytes(0x3c, 0x73, 0x76, 0x67), "image/svg+xml"),
    ).toBeNull();
    expect(detectImageType(bytes(0, 0, 0, 0), "application/pdf")).toBeNull();
  });

  it("allows a declared image type when bytes are inconclusive", () => {
    expect(detectImageType(bytes(0, 0, 0, 0), "image/png")).toBe("image/png");
  });
});
