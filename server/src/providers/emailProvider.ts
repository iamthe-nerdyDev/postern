export interface EmailProvider {
  send(params: {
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
  }): Promise<{ id: string }>;

  getReceivedEmail(emailId: string): Promise<{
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
  }>;

  getReceivedAttachment(
    emailId: string,
    attachmentId: string,
  ): Promise<{ content: Buffer; contentType?: string; filename?: string }>;

  listReceivedEmails(
    limit?: number,
  ): Promise<Array<{ id: string; created_at?: string }>>;
}
