import {
  EmailProvider,
  SentEmailContent,
  SentEmailSummary,
} from "./emailProvider";
import { Resend } from "resend";

function parseAddressString(s: string): { email: string; name?: string } {
  const match = /^(.*?)\s*<([^>]+)>\s*$/.exec(s.trim());
  if (match) {
    return {
      name: match[1].trim() || undefined,
      email: match[2],
    };
  }

  return { email: s.trim() };
}

export class ResendEmailProvider implements EmailProvider {
  private readonly resend: Resend;

  constructor(apiKey: string) {
    this.resend = new Resend(apiKey);
  }

  getResend(): Resend {
    return this.resend;
  }

  async send(params: {
    from: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    replyTo?: string[];
    subject: string;
    html: string;
    text: string;
    attachments?: Array<{
      filename: string;
      content: string; // base64
      contentType?: string;
      contentId?: string;
      inline?: boolean;
    }>;
    headers?: Record<string, string>;
    idempotencyKey?: string;
  }): Promise<{ id: string }> {
    const response = await this.resend.emails.send(
      {
        from: params.from,
        to: params.to,
        cc: params.cc,
        bcc: params.bcc,
        replyTo: params.replyTo,
        subject: params.subject,
        html: params.html,
        text: params.text,
        attachments: params.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType,
          contentId: a.contentId,
        })),
        headers: params.headers,
      },
      params.idempotencyKey
        ? { idempotencyKey: params.idempotencyKey }
        : undefined,
    );

    const { data, error } = response as any;
    if (!data || !data.id) {
      const reason = error?.message || data?.message || "Unknown error";
      throw new Error(`Resend send failed: ${reason}`);
    }

    return { id: data.id };
  }

  async getReceivedEmail(emailId: string): Promise<{
    html?: string;
    text?: string;
    headers?: Record<string, string>;
    from?: { email?: string; name?: string };
    to?: Array<{ email: string; name?: string }>;
    cc?: Array<{ email: string; name?: string }>;
    bcc?: Array<{ email: string; name?: string }>;
    reply_to?: Array<{ email: string; name?: string }>;
    subject?: string;
    attachments?: Array<{
      id: string;
      filename: string;
      content_type: string;
      size: number;
      content_id?: string;
    }>;
    envelope?: { recipient?: string };
  }> {
    const response = await this.resend.emails.receiving.get(emailId, {
      html_format: "cid",
    });

    const email = (response as any).data ?? response;
    const toList = (Array.isArray(email.to) ? email.to : []).map((s: string) =>
      parseAddressString(s),
    );
    const ccList = (Array.isArray(email.cc) ? email.cc : []).map((s: string) =>
      parseAddressString(s),
    );
    const bccList = (Array.isArray(email.bcc) ? email.bcc : []).map(
      (s: string) => parseAddressString(s),
    );
    const replyToList = (
      Array.isArray(email.reply_to) ? email.reply_to : []
    ).map((s: string) => parseAddressString(s));

    return {
      html: email.html ?? undefined,
      text: email.text ?? undefined,
      headers: email.headers ?? undefined,
      from: email.from ? parseAddressString(email.from) : undefined,
      to: toList,
      cc: ccList,
      bcc: bccList,
      reply_to: replyToList,
      subject: email.subject ?? undefined,
      attachments: (email.attachments ?? []).map((a: any) => ({
        id: a.id,
        filename: a.filename ?? "",
        content_type: a.content_type,
        size: a.size ?? 0,
        content_id: a.content_id ?? undefined,
      })),
      envelope: {
        recipient:
          Array.isArray(email.received_for) && email.received_for.length > 0
            ? email.received_for[0]
            : undefined,
      },
    };
  }

  async getReceivedAttachment(
    emailId: string,
    attachmentId: string,
  ): Promise<{ content: Buffer; contentType?: string; filename?: string }> {
    const metaResponse = await this.resend.emails.receiving.attachments.get({
      emailId,
      id: attachmentId,
    });

    const meta = (metaResponse as any).data ?? metaResponse;
    if (!meta?.download_url) {
      throw new Error("Resend did not return an attachment download URL");
    }

    const download = await fetch(meta.download_url);
    if (!download.ok) {
      throw new Error(
        `Could not download attachment from Resend (${download.status})`,
      );
    }

    return {
      content: Buffer.from(await download.arrayBuffer()),
      contentType: meta.content_type ?? undefined,
      filename: meta.filename ?? undefined,
    };
  }

  private parseReceivedList(response: unknown): {
    emails: Array<{ id: string; created_at?: string }>;
    hasMore: boolean;
  } {
    const body = (response as any)?.data ?? response;
    const items = Array.isArray(body)
      ? body
      : Array.isArray(body?.data)
        ? body.data
        : [];

    return {
      emails: items.map((e: any) => ({
        id: e.id,
        created_at: e.created_at,
      })),
      hasMore: Boolean(body && !Array.isArray(body) && body.has_more),
    };
  }

  async listReceivedEmails(
    limit = 50,
  ): Promise<Array<{ id: string; created_at?: string }>> {
    const response = await this.resend.emails.receiving.list({
      limit,
    });

    return this.parseReceivedList(response).emails;
  }

  async listReceivedEmailsForRecipient(params: {
    recipient: string;
    limit?: number;
    after?: string;
  }): Promise<{
    emails: Array<{ id: string; created_at?: string }>;
    hasMore: boolean;
  }> {
    const response = await this.resend.emails.receiving.list({
      to: [params.recipient],
      limit: params.limit ?? 100,
      ...(params.after ? { after: params.after } : {}),
    });

    return this.parseReceivedList(response);
  }

  async listSentEmails(params: {
    limit?: number;
    after?: string;
  }): Promise<{ emails: SentEmailSummary[]; hasMore: boolean }> {
    const response = await this.resend.emails.list({
      limit: params.limit ?? 100,
      ...(params.after ? { after: params.after } : {}),
    });
    const body = (response as any)?.data ?? response;
    const items = Array.isArray(body)
      ? body
      : Array.isArray(body?.data)
        ? body.data
        : [];

    return {
      emails: items.map((e: any) => ({
        id: e.id,
        from: typeof e.from === "string" ? e.from : undefined,
        to: Array.isArray(e.to) ? e.to : [],
        subject: typeof e.subject === "string" ? e.subject : undefined,
        created_at: e.created_at,
        last_event: e.last_event,
      })),
      hasMore: Boolean(body && !Array.isArray(body) && body.has_more),
    };
  }

  async getSentEmail(emailId: string): Promise<SentEmailContent> {
    const response = await this.resend.emails.get(emailId);
    const email = (response as any)?.data ?? response;
    if (!email || typeof email !== "object" || email.error) {
      return {};
    }

    return {
      html: email.html ?? undefined,
      text: email.text ?? undefined,
      headers: email.headers ?? undefined,
      from:
        typeof email.from === "string"
          ? parseAddressString(email.from)
          : undefined,
      to: (Array.isArray(email.to) ? email.to : []).map((s: string) =>
        parseAddressString(s),
      ),
      cc: (Array.isArray(email.cc) ? email.cc : []).map((s: string) =>
        parseAddressString(s),
      ),
      bcc: (Array.isArray(email.bcc) ? email.bcc : []).map((s: string) =>
        parseAddressString(s),
      ),
      reply_to: (Array.isArray(email.reply_to) ? email.reply_to : []).map(
        (s: string) => parseAddressString(s),
      ),
      subject: email.subject ?? undefined,
      message_id: email.message_id ?? undefined,
      created_at: email.created_at ?? undefined,
      last_event: email.last_event ?? undefined,
    };
  }
}
