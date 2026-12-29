export function resolveActiveMailbox<T extends { id: string }>(
  mailboxes: T[],
  requestedId?: string | null,
): T | null {
  return mailboxes.find((mailbox) => mailbox.id === requestedId) ?? mailboxes[0] ?? null;
}

export function withMailboxParam(path: string, mailboxId?: string | null): string {
  if (!mailboxId) return path;
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.set("mailbox", mailboxId);
  return `${base}?${params.toString()}`;
}
