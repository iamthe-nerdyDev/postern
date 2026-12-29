export class RecipientResolver {
  /**
   * @param mailboxAddresses - addresses of mailboxes we own (lowercased)
   * @param to - To header addresses
   * @param cc - Cc header addresses
   * @param envelopeRecipient - the SMTP envelope recipient (may be undefined)
   */
  resolve({
    mailboxAddresses,
    to,
    cc,
    envelopeRecipient,
  }: {
    mailboxAddresses: string[];
    to: string[];
    cc: string[];
    envelopeRecipient?: string | null;
  }): Array<{ mailboxAddress: string; role: "to" | "cc" | "bcc" }> {
    const mailboxSet = new Set(mailboxAddresses.map((a) => a.toLowerCase()));
    const toSet = new Set(to.map((a) => a.toLowerCase()));
    const ccSet = new Set(cc.map((a) => a.toLowerCase()));
    const results: Array<{
      mailboxAddress: string;
      role: "to" | "cc" | "bcc";
    }> = [];

    const seen = new Set<string>();

    for (const addr of mailboxAddresses) {
      const key = addr.toLowerCase();
      if (seen.has(key)) continue;
      if (!mailboxSet.has(key)) continue;

      if (toSet.has(key)) {
        results.push({ mailboxAddress: addr, role: "to" });
        seen.add(key);
      } else if (ccSet.has(key)) {
        results.push({ mailboxAddress: addr, role: "cc" });
        seen.add(key);
      }
    }

    if (envelopeRecipient) {
      const envKey = envelopeRecipient.toLowerCase();
      if (
        mailboxSet.has(envKey) &&
        !toSet.has(envKey) &&
        !ccSet.has(envKey) &&
        !seen.has(envKey)
      ) {
        results.push({
          mailboxAddress: envelopeRecipient,
          role: "bcc",
        });
      }
    }

    return results;
  }

  static addresses(list: { address: string }[]): string[] {
    return list.map((a) => a.address.toLowerCase());
  }
}
