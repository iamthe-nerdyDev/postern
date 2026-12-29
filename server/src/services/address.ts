export function slugPart(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

export function baseLocalPart(firstName: string, lastName?: string): string {
  const parts = [
    slugPart(firstName),
    lastName ? slugPart(lastName) : "",
  ].filter(Boolean);
  return parts.join(".");
}

/**
 * Pick an available local part, adding 2, 3, … on collision.
 *
 * @param base - the preferred local part (no domain)
 * @param taken - function that reports whether a full address is taken
 * @param domain - the sending domain
 */
export async function suggestAvailableLocalPart(
  base: string,
  taken: (address: string) => Promise<boolean>,
  domain: string,
): Promise<string> {
  if (!base) base = "user";

  let candidate = base;
  let n = 1;
  while (await taken(`${candidate}@${domain}`)) {
    n += 1;
    candidate = `${base}${n}`;
  }

  return candidate;
}
