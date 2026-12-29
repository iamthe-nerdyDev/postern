export type AllowedImageType =
  "image/png" | "image/jpeg" | "image/gif" | "image/webp";

/**
 * @param header - first up to 12 bytes of the file
 * @param declared - the declared mime type (fallback only)
 */
export function detectImageType(
  header: Uint8Array,
  declared?: string,
): AllowedImageType | null {
  // PNG: 89 50 4E 47
  if (
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return "image/jpeg";
  }

  // GIF: 47 49 46 ("GIF")
  if (header[0] === 0x47 && header[1] === 0x49 && header[2] === 0x46) {
    return "image/gif";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  ) {
    return "image/webp";
  }

  // fallback to the declared type when the bytes are inconclusive
  if (
    declared === "image/png" ||
    declared === "image/jpeg" ||
    declared === "image/gif" ||
    declared === "image/webp"
  ) {
    return declared;
  }

  return null;
}
