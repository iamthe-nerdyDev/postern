export interface Entity {
  readonly id: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export type Role = "owner" | "member";
export type MessageDirection = "in" | "out";
export type OutboundStatus =
  | "queued"
  | "sent"
  | "delivered"
  | "delayed"
  | "bounced"
  | "complained"
  | "failed"
  | "suppressed";

export type RecipientRole = "to" | "cc" | "bcc";
export type MailCategory =
  "primary" | "important" | "social" | "promotions" | "spam";
export type CategorySource = "ai" | "manual";

export interface Address {
  name?: string;
  address: string;
}

export interface AttachmentItem {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  resendAttachmentId?: string;
  contentId?: string;
  isInline?: boolean;
  storage?: "gridfs";
  fileId?: string;
}

export interface MessageEvent {
  type: string;
  at: Date;
  detail?: Record<string, unknown>;
}

export class User implements Entity {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName?: string;
  readonly passwordHash: string;
  readonly role: Role;
  readonly mustChangePassword: boolean;
  readonly isActive: boolean;
  readonly createdBy?: string;
  readonly lastLoginAt?: Date;
  readonly notifyOnCc: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(props: {
    id: string;
    email: string;
    firstName: string;
    lastName?: string;
    passwordHash: string;
    role?: Role;
    mustChangePassword?: boolean;
    isActive?: boolean;
    createdBy?: string;
    lastLoginAt?: Date;
    notifyOnCc?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
  }) {
    this.id = props.id;
    this.email = props.email.toLowerCase();
    this.firstName = props.firstName;
    this.lastName = props.lastName;
    this.passwordHash = props.passwordHash;
    this.role = props.role ?? "member";
    this.mustChangePassword = props.mustChangePassword ?? false;
    this.isActive = props.isActive ?? true;
    this.createdBy = props.createdBy;
    this.lastLoginAt = props.lastLoginAt;
    this.notifyOnCc = props.notifyOnCc ?? true;
    this.createdAt = props.createdAt ?? new Date();
    this.updatedAt = props.updatedAt ?? new Date();
  }

  get displayName(): string {
    return this.lastName
      ? `${this.firstName} ${this.lastName}`
      : this.firstName;
  }

  canViewMailbox(mailbox: Mailbox): boolean {
    if (this.role === "owner") return true;
    if (mailbox.type === "personal") return mailbox.ownerUserId === this.id;
    return mailbox.memberUserIds.includes(this.id);
  }

  canSendFrom(address: string): boolean {
    return this.email.toLowerCase() === address.toLowerCase();
  }
}

export class Mailbox implements Entity {
  readonly id: string;
  readonly address: string;
  readonly type: "personal" | "group";
  readonly ownerUserId?: string;
  readonly memberUserIds: string[];
  readonly displayName?: string;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(props: {
    id: string;
    address: string;
    type: "personal" | "group";
    ownerUserId?: string;
    memberUserIds?: string[];
    displayName?: string;
    isActive?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
  }) {
    this.id = props.id;
    this.address = props.address.toLowerCase();
    this.type = props.type;
    this.ownerUserId = props.ownerUserId;
    this.memberUserIds = props.memberUserIds ?? [];
    this.displayName = props.displayName;
    this.isActive = props.isActive ?? true;
    this.createdAt = props.createdAt ?? new Date();
    this.updatedAt = props.updatedAt ?? new Date();
  }

  hasMember(userId: string): boolean {
    if (this.type === "personal") return this.ownerUserId === userId;
    return this.memberUserIds.includes(userId);
  }

  isOwner(userId: string): boolean {
    return this.ownerUserId === userId;
  }
}

export class Thread implements Entity {
  readonly id: string;
  readonly mailboxId: string;
  readonly subject: string;
  readonly normalizedSubject: string;
  readonly participants: string[];
  readonly rfcMessageIds: string[];
  readonly messageCount: number;
  readonly snippet: string;
  readonly lastMessageAt: Date;
  readonly category?: MailCategory;
  readonly categorySource?: CategorySource;
  readonly aiCheckedAt?: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(props: {
    id: string;
    mailboxId: string;
    subject: string;
    normalizedSubject: string;
    participants?: string[];
    rfcMessageIds?: string[];
    messageCount?: number;
    snippet?: string;
    lastMessageAt?: Date;
    category?: MailCategory;
    categorySource?: CategorySource;
    aiCheckedAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
  }) {
    this.id = props.id;
    this.mailboxId = props.mailboxId;
    this.subject = props.subject;
    this.normalizedSubject = props.normalizedSubject;
    this.participants = props.participants ?? [];
    this.rfcMessageIds = props.rfcMessageIds ?? [];
    this.messageCount = props.messageCount ?? 0;
    this.snippet = props.snippet ?? "";
    this.lastMessageAt = props.lastMessageAt ?? new Date();
    this.category = props.category;
    this.categorySource = props.categorySource;
    this.aiCheckedAt = props.aiCheckedAt;
    this.createdAt = props.createdAt ?? new Date();
    this.updatedAt = props.updatedAt ?? new Date();
  }
}

export class Message implements Entity {
  readonly id: string;
  readonly threadId: string;
  readonly mailboxId: string;
  readonly direction: MessageDirection;
  readonly resendEmailId?: string;
  readonly rfcMessageId?: string;
  readonly inReplyTo?: string;
  readonly references: string[];
  readonly from: Address;
  readonly to: Address[];
  readonly cc: Address[];
  readonly bcc: Address[];
  readonly replyTo: Address[];
  readonly subject: string;
  readonly html?: string;
  readonly text?: string;
  readonly attachments: AttachmentItem[];
  readonly sentByUserId?: string;
  readonly recipientRole?: RecipientRole;
  readonly status: OutboundStatus | "received";
  readonly statusReason?: string;
  readonly events: MessageEvent[];
  readonly occurredAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(props: {
    id: string;
    threadId: string;
    mailboxId: string;
    direction: MessageDirection;
    resendEmailId?: string;
    rfcMessageId?: string;
    inReplyTo?: string;
    references?: string[];
    from: Address;
    to?: Address[];
    cc?: Address[];
    bcc?: Address[];
    replyTo?: Address[];
    subject: string;
    html?: string;
    text?: string;
    attachments?: AttachmentItem[];
    sentByUserId?: string;
    recipientRole?: RecipientRole;
    status?: OutboundStatus | "received";
    statusReason?: string;
    events?: MessageEvent[];
    occurredAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
  }) {
    this.id = props.id;
    this.threadId = props.threadId;
    this.mailboxId = props.mailboxId;
    this.direction = props.direction;
    this.resendEmailId = props.resendEmailId;
    this.rfcMessageId = props.rfcMessageId;
    this.inReplyTo = props.inReplyTo;
    this.references = props.references ?? [];
    this.from = props.from;
    this.to = props.to ?? [];
    this.cc = props.cc ?? [];
    this.bcc = props.bcc ?? [];
    this.replyTo = props.replyTo ?? [];
    this.subject = props.subject;
    this.html = props.html;
    this.text = props.text;
    this.attachments = props.attachments ?? [];
    this.sentByUserId = props.sentByUserId;
    this.recipientRole = props.recipientRole;
    this.status =
      props.status ?? (props.direction === "in" ? "received" : "queued");
    this.statusReason = props.statusReason;
    this.events = props.events ?? [];
    this.occurredAt = props.occurredAt ?? new Date();
    this.createdAt = props.createdAt ?? new Date();
    this.updatedAt = props.updatedAt ?? new Date();
  }

  isInbound(): boolean {
    return this.direction === "in";
  }

  isOutbound(): boolean {
    return this.direction === "out";
  }
}
