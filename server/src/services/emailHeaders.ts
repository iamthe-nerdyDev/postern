function collectMessageIds(value: unknown, out: string[], depth = 0): void {
  if (value === null || value === undefined || depth > 5) return;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return;

    if (
      (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
      (trimmed.startsWith("{") && trimmed.endsWith("}"))
    ) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") {
          collectMessageIds(parsed, out, depth + 1);
          return;
        }
      } catch {
        // ..
      }
    }

    for (const token of trimmed.split(/[\s,]+/)) {
      const id = token
        .trim()
        .replace(/^<+|>+$/g, "")
        .replace(/^["']|["']$/g, "");
      if (id) out.push(id);
    }

    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectMessageIds(item, out, depth + 1);
    }

    return;
  }

  if (typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) {
      collectMessageIds(item, out, depth + 1);
    }
  }
}

export function parseMessageIds(value: unknown): string[] {
  const out: string[] = [];
  collectMessageIds(value, out);
  return [...new Set(out)];
}

export function getHeader(
  headers: Record<string, unknown> | undefined,
  name: string,
): unknown {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }

  return undefined;
}
