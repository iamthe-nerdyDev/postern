export type SessionDeviceKind = "computer" | "phone" | "tablet" | "unknown";

export interface SessionDeviceInfo {
  label: string;
  kind: SessionDeviceKind;
}

function detectBrowser(ua: string): string | undefined {
  if (/Edg(?:iOS|A)?\//i.test(ua)) return "Edge";
  if (/OPR\/|Opera/i.test(ua)) return "Opera";
  if (/FxiOS\/|Firefox\//i.test(ua)) return "Firefox";
  if (/CriOS\/|Chrome\//i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua)) return "Safari";
  return undefined;
}

function detectOs(ua: string): string | undefined {
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Android/i.test(ua)) return "Android";
  if (/Windows/i.test(ua)) return "Windows";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macOS";
  if (/Linux/i.test(ua)) return "Linux";
  return undefined;
}

function detectKind(ua: string): SessionDeviceKind {
  if (/iPad/i.test(ua)) return "tablet";
  if (/iPhone|iPod/i.test(ua)) return "phone";
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? "phone" : "tablet";
  if (/Macintosh|Mac OS X|Windows|Linux|CrOS/i.test(ua)) return "computer";
  return "unknown";
}

export function describeSessionDevice(userAgent?: string): SessionDeviceInfo {
  const ua = userAgent?.trim();
  if (!ua) return { label: "Unknown device", kind: "unknown" };

  const browser = detectBrowser(ua);
  const os = detectOs(ua);
  if (browser && os) return { label: `${browser} on ${os}`, kind: detectKind(ua) };
  if (browser) return { label: browser, kind: detectKind(ua) };
  if (os) return { label: `Device on ${os}`, kind: detectKind(ua) };
  return { label: "Unknown device", kind: detectKind(ua) };
}
