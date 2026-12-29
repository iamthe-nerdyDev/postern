import type { SignatureData } from "./api";

export const SIGNATURE_LAYOUTS: Array<{
  id: "simple" | "photo" | "company";
  label: string;
  description: string;
}> = [
  { id: "simple", label: "Simple", description: "Name, title and contact lines." },
  { id: "photo", label: "With photo", description: "Photo or logo on the left, details on the right." },
  { id: "company", label: "Company", description: "Logo header, divider, details and social links." },
];

export const SOCIAL_FIELDS: Array<{ key: string; label: string; placeholder: string }> = [
  { key: "linkedin", label: "LinkedIn", placeholder: "linkedin.com/in/jane" },
  { key: "x", label: "X", placeholder: "x.com/jane" },
  { key: "instagram", label: "Instagram", placeholder: "instagram.com/jane" },
  { key: "github", label: "GitHub", placeholder: "github.com/jane" },
  { key: "youtube", label: "YouTube", placeholder: "youtube.com/@jane" },
  { key: "website", label: "Website", placeholder: "jane.dev" },
];

export function emptySignatureData(): SignatureData {
  return {
    layout: "simple",
    fullName: "",
    jobTitle: "",
    company: "",
    phone: "",
    website: "",
    address: "",
    imageUrl: "",
    imageWidth: 72,
    imageHeight: 72,
    imageAlt: "",
    socials: {},
  };
}

function esc(value: string | undefined | null): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeUrl(value: string | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return "";
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(v)
    ? v
    : /^[\w-]+(\.[\w-]+)+/.test(v)
      ? `https://${v}`
      : "";
  if (!candidate) return "";
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.toString();
  } catch {
    return "";
  }
}

function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function contactRows(data: SignatureData): string {
  const rows: string[] = [];
  const rowStyle = "padding:1px 0;color:#475569;font-size:12.5px;line-height:1.5;";
  if (data.phone?.trim()) {
    rows.push(
      `<tr><td style="${rowStyle}">${esc(data.phone.trim())}</td></tr>`
    );
  }
  const site = normalizeUrl(data.website);
  if (site) {
    rows.push(
      `<tr><td style="${rowStyle}"><a href="${esc(site)}" style="color:#2563eb;text-decoration:none;">${esc(displayUrl(site))}</a></td></tr>`
    );
  }
  if (data.address?.trim()) {
    rows.push(
      `<tr><td style="${rowStyle}">${esc(data.address.trim()).replace(/\n/g, "<br>")}</td></tr>`
    );
  }
  return rows.join("");
}

function socialRow(data: SignatureData): string {
  const parts: string[] = [];
  for (const field of SOCIAL_FIELDS) {
    const raw = data.socials?.[field.key];
    const url = normalizeUrl(raw);
    if (!url) continue;
    parts.push(
      `<a href="${esc(url)}" style="color:#2563eb;text-decoration:none;font-size:12px;">${esc(field.label)}</a>`
    );
  }
  if (parts.length === 0) return "";
  return `<tr><td style="padding:8px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#64748b;">${parts.join('&nbsp;&nbsp;·&nbsp;&nbsp;')}</td></tr>`;
}

function nameAndTitle(data: SignatureData): string {
  const rows: string[] = [];
  if (data.fullName?.trim()) {
    rows.push(
      `<tr><td style="padding:0 0 2px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;line-height:1.35;color:#0f172a;">${esc(data.fullName.trim())}</td></tr>`
    );
  }
  const subtitle = [data.jobTitle?.trim(), data.company?.trim()].filter(Boolean).join(" · ");
  if (subtitle) {
    rows.push(
      `<tr><td style="padding:0 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:12.5px;line-height:1.45;color:#475569;">${esc(subtitle)}</td></tr>`
    );
  }
  return rows.join("");
}

function imageMarkup(data: SignatureData, fallbackW: number, fallbackH: number): string {
  const src = normalizeUrl(data.imageUrl);
  if (!src) return "";
  const width = Math.max(1, Math.min(300, Math.round(data.imageWidth || fallbackW)));
  const height = Math.max(1, Math.min(300, Math.round(data.imageHeight || fallbackH)));
  const alt = esc(data.imageAlt?.trim() || data.fullName?.trim() || data.company?.trim() || "Logo");
  return `<img src="${esc(src)}" alt="${alt}" width="${width}" height="${height}" style="display:block;border:0;width:${width}px;height:${height}px;" />`;
}

export function buildSignatureHtml(data: SignatureData): string {
  const layout = data.layout === "photo" || data.layout === "company" ? data.layout : "simple";
  const base = "border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;color:#0f172a;";

  if (layout === "photo" && normalizeUrl(data.imageUrl)) {
    const image = imageMarkup(data, 72, 72);
    const details = `<table cellpadding="0" cellspacing="0" border="0" style="${base}"><tbody>${nameAndTitle(data)}${contactRows(data)}${socialRow(data)}</tbody></table>`;
    return `<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;"><tbody><tr><td width="88" valign="top" style="width:88px;padding:0 16px 0 0;">${image}</td><td valign="top" style="padding:0;">${details}</td></tr></tbody></table>`;
  }

  if (layout === "company") {
    const rows: string[] = [];
    const logo = imageMarkup(data, 130, 48);
    if (logo) {
      rows.push(`<tr><td style="padding:0 0 8px;">${logo}</td></tr>`);
    }
    if (data.company?.trim()) {
      rows.push(
        `<tr><td style="padding:0 0 2px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;line-height:1.35;color:#0f172a;">${esc(data.company.trim())}</td></tr>`
      );
    }
    rows.push(
      `<tr><td style="padding:8px 0;"><table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;width:100%;"><tbody><tr><td height="1" bgcolor="#e2e8f0" style="height:1px;background-color:#e2e8f0;font-size:1px;line-height:1px;">&nbsp;</td></tr></tbody></table></td></tr>`
    );
    rows.push(`<tr><td><table cellpadding="0" cellspacing="0" border="0" style="${base}"><tbody>${nameAndTitle(data)}${contactRows(data)}${socialRow(data)}</tbody></table></td></tr>`);
    return `<table cellpadding="0" cellspacing="0" border="0" width="360" style="border-collapse:collapse;width:360px;max-width:100%;font-family:Arial,Helvetica,sans-serif;"><tbody>${rows.join("")}</tbody></table>`;
  }

  return `<table cellpadding="0" cellspacing="0" border="0" style="${base}"><tbody>${nameAndTitle(data)}${contactRows(data)}${socialRow(data)}</tbody></table>`;
}

export function signatureHasContent(data: SignatureData): boolean {
  return Boolean(
    data.fullName?.trim() ||
      data.jobTitle?.trim() ||
      data.company?.trim() ||
      data.phone?.trim() ||
      data.website?.trim() ||
      data.address?.trim() ||
      normalizeUrl(data.imageUrl) ||
      Object.values(data.socials ?? {}).some((v) => normalizeUrl(v))
  );
}

export async function resizeImageFile(file: File, maxWidth = 1200): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    if (bitmap.width <= maxWidth) {
      bitmap.close?.();
      return file;
    }
    const scale = maxWidth / bitmap.width;
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const type = file.type === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, type, 0.9)
    );
    if (!blob) return file;
    return new File([blob], file.name, { type: blob.type });
  } catch {
    return file;
  }
}

export function measureImage(
  url: string,
  maxWidth: number,
  maxHeight: number
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || maxWidth;
      const h = img.naturalHeight || maxHeight;
      const scale = Math.min(1, maxWidth / w, maxHeight / h);
      resolve({
        width: Math.max(1, Math.round(w * scale)),
        height: Math.max(1, Math.round(h * scale)),
      });
    };
    img.onerror = () => resolve({ width: maxWidth, height: maxHeight });
    img.src = url;
  });
}

export function previewSignatureText(data: SignatureData): string {
  const lines = [
    data.fullName?.trim(),
    [data.jobTitle?.trim(), data.company?.trim()].filter(Boolean).join(" · "),
    data.phone?.trim(),
    data.website?.trim(),
    data.address?.trim(),
    ...Object.values(data.socials ?? {}).filter(Boolean),
  ].filter(Boolean);
  return lines.length ? `-- \n${lines.join("\n")}` : "";
}
