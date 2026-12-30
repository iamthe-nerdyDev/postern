export interface ProviderAddress {
  email?: string;
  name?: string;
}

export interface SentEmailSummary {
  id: string;
  from?: string;
  to?: string[];
  subject?: string;
  created_at?: string;
  last_event?: string;
}

export interface SentEmailContent {
  html?: string;
  text?: string;
  headers?: Record<string, unknown>;
  from?: ProviderAddress;
  to?: ProviderAddress[];
  cc?: ProviderAddress[];
  bcc?: ProviderAddress[];
  reply_to?: ProviderAddress[];
  subject?: string;
  message_id?: string;
  created_at?: string;
  last_event?: string;
}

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

  listReceivedEmailsForRecipient(params: {
    recipient: string;
    limit?: number;
    after?: string;
  }): Promise<{
    emails: Array<{ id: string; created_at?: string }>;
    hasMore: boolean;
  }>;

  listSentEmails(params: {
    limit?: number;
    after?: string;
  }): Promise<{ emails: SentEmailSummary[]; hasMore: boolean }>;

  getSentEmail(emailId: string): Promise<SentEmailContent>;
}
