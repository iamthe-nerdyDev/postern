import { client } from "../client/client.gen";
import {
  adminAudit,
  adminBounced,
  adminCreateGroup,
  adminCreateUser,
  adminDeleteGroup,
  adminListGroups,
  adminListUsers,
  adminResetPassword,
  adminSent,
  adminSettings,
  adminSync,
  adminUnrouted,
  adminUpdateGroup,
  adminUserAction,
  aiClassifyThread,
  aiModels,
  aiRefine,
  aiSort,
  aiStatus,
  aiTest,
  bulkDeleteContacts as bulkDeleteContactsSdk,
  bulkDeleteDrafts as bulkDeleteDraftsSdk,
  bulkDeleteThreads as bulkDeleteThreadsSdk,
  bulkFavoriteContacts as bulkFavoriteContactsSdk,
  bulkRemoveScheduled as bulkRemoveScheduledSdk,
  bulkUpdateThreadState as bulkUpdateThreadStateSdk,
  cancelScheduled,
  changePassword,
  createContact,
  createDraft,
  createLabel,
  createSignature,
  deleteContact,
  deleteDraft,
  deleteFile as deleteFileSdk,
  deleteLabel,
  deletePasskey as deletePasskeySdk,
  deleteSignature,
  deleteThread,
  getAiSettings,
  getConfig,
  getDraft,
  getScheduled,
  getThread,
  listContacts,
  listDrafts,
  listLabels,
  listMailboxes,
  listMessages,
  listPasskeys,
  listScheduled,
  listSessions as listSessionsSdk,
  listSignatures,
  listThreads,
  login as loginSdk,
  logout as logoutSdk,
  me as meSdk,
  notifyOnCc as notifyOnCcSdk,
  passkeyLoginOptions as passkeyLoginOptionsSdk,
  passkeyLoginVerify as passkeyLoginVerifySdk,
  passkeyRegisterOptions as passkeyRegisterOptionsSdk,
  passkeyRegisterVerify as passkeyRegisterVerifySdk,
  pushStatus as pushStatusSdk,
  replyToThread,
  retryScheduled,
  revokeOtherSessions as revokeOtherSessionsSdk,
  revokeSession as revokeSessionSdk,
  saveAiSettings,
  sendMessage as sendMessageSdk,
  setMailboxMute,
  setThreadCategory,
  syncMailbox,
  subscribePush as subscribePushSdk,
  testPush as testPushSdk,
  testSignature,
  unsubscribePush as unsubscribePushSdk,
  updateContact,
  updateDraft,
  updateLabel,
  updateSignature,
  updateThreadState as updateThreadStateSdk,
  uploadFile as uploadFileSdk,
  type AdminGroup,
  type AdminSettings,
  type AdminUser,
  type AiSettings,
  type AiStatus,
  type AppUser,
  type AuthSession,
  type CategorySource,
  type Contact,
  type Draft,
  type DraftAttachment,
  type FileUpload,
  type Label,
  type Mailbox,
  type MailCategory,
  type Message,
  type Passkey,
  type PasskeyAuthenticationOptions,
  type PasskeyRegistrationOptions,
  type ScheduledAttachment,
  type ScheduledMessage,
  type ScheduledMessageDetail,
  type SendResult as GeneratedSendResult,
  type Signature,
  type SignatureData,
  type ThreadState,
  type ThreadSummary as GeneratedThreadSummary,
} from "../client";

client.setConfig({
  baseUrl: "",
  credentials: "include",
});

const AUTH_CREDENTIAL_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/password",
  "/api/auth/passkey/login/options",
  "/api/auth/passkey/login/verify",
]);

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

client.interceptors.response.use((response, request) => {
  if (response.status === 401) {
    try {
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "http://localhost";
      const path = new URL(request.url, origin).pathname;
      if (!AUTH_CREDENTIAL_PATHS.has(path)) unauthorizedHandler?.();
    } catch {
      unauthorizedHandler?.();
    }
  }
  return response;
});

export type {
  AdminGroup,
  AdminSettings,
  AdminUser,
  AiSettings,
  AiStatus,
  AppUser,
  AuthSession,
  CategorySource,
  Contact,
  Draft,
  DraftAttachment,
  FileUpload,
  Label,
  Mailbox,
  MailCategory,
  Message,
  Passkey,
  PasskeyAuthenticationOptions,
  PasskeyRegistrationOptions,
  ScheduledAttachment,
  ScheduledMessage,
  ScheduledMessageDetail,
  Signature,
  SignatureData,
};

export type ThreadSummary = Omit<
  GeneratedThreadSummary,
  "categorySource" | "isTrashed" | "labelIds"
> & {
  categorySource?: CategorySource | null;
  isTrashed?: boolean;
  labelIds?: string[];
};

export type SendResult = Omit<GeneratedSendResult, "ok"> & { ok: true };

export interface Address {
  name?: string;
  address: string;
}

export interface AttachmentItem {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  contentId?: string;
  isInline?: boolean;
  storage?: string;
  fileId?: string;
}

export type ThreadStateResult = ThreadState & {
  labelIds: string[];
  trashedAt?: string | null;
};

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type ResultLike<T> = Promise<{
  data?: T;
  error?: unknown;
  response?: Response;
}>;

async function unwrap<T>(promise: ResultLike<T>): Promise<T> {
  const result = await promise;
  if (result.error !== undefined) {
    const body = result.error as {
      error?: { code?: string; message?: string };
    };
    const status = result.response?.status ?? 500;
    const code = body?.error?.code ?? "REQUEST_FAILED";
    const message =
      body?.error?.message ??
      (status ? `Request failed (${status})` : "Network request failed");
    throw new ApiError(message, code, status);
  }
  return result.data as T;
}

export const api = {
  login: (email: string, password: string) =>
    unwrap<{ user: AppUser }>(loginSdk({ body: { email, password } })),
  logout: async () => {
    await unwrap(logoutSdk());
    return { ok: true } as const;
  },
  me: () => unwrap<{ user: AppUser }>(meSdk()),
  sessions: () => unwrap<{ sessions: AuthSession[] }>(listSessionsSdk()),
  revokeSession: async (id: string) => {
    await unwrap(revokeSessionSdk({ path: { id } }));
    return { ok: true } as const;
  },
  revokeOtherSessions: () =>
    unwrap<{ ok: boolean; revoked: number }>(revokeOtherSessionsSdk()),
  changePassword: async (currentPassword: string, newPassword: string) => {
    await unwrap(changePassword({ body: { currentPassword, newPassword } }));
    return { ok: true } as const;
  },
  notifyOnCc: (value: boolean) =>
    unwrap<{ ok: boolean; notifyOnCc: boolean }>(
      notifyOnCcSdk({ body: { notifyOnCc: value } }),
    ),
  config: () => unwrap(getConfig()),

  passkeys: () => unwrap<{ passkeys: Passkey[] }>(listPasskeys()),
  passkeyRegisterOptions: () =>
    unwrap<PasskeyRegistrationOptions>(passkeyRegisterOptionsSdk()),
  verifyPasskeyRegistration: (
    response: Record<string, unknown>,
    name?: string,
  ) =>
    unwrap<{ passkey: Passkey }>(
      passkeyRegisterVerifySdk({
        body: { response, name },
      }),
    ),
  deletePasskey: async (id: string) => {
    await unwrap(deletePasskeySdk({ path: { id } }));
    return { ok: true } as const;
  },
  passkeyLoginOptions: (email?: string) =>
    unwrap<PasskeyAuthenticationOptions>(
      passkeyLoginOptionsSdk({ body: email ? { email } : undefined }),
    ),
  verifyPasskeyLogin: (response: Record<string, unknown>) =>
    unwrap<{ user: AppUser }>(
      passkeyLoginVerifySdk({ body: { response } }),
    ),

  mailboxes: () => unwrap<{ mailboxes: Mailbox[] }>(listMailboxes()),
  setMailboxMute: async (id: string, isMuted: boolean) => {
    await unwrap(setMailboxMute({ path: { id }, body: { isMuted } }));
  },
  syncMailbox: (id: string, maxImported?: number) =>
    unwrap<{
      ok: boolean;
      mailboxId: string;
      address: string;
      imported: number;
      skipped: number;
      failed: number;
      scanned: number;
      hasMore: boolean;
    }>(
      syncMailbox({
        path: { id },
        body: maxImported ? { maxImported } : {},
      }),
    ),

  threads: (mailboxId?: string) =>
    unwrap<{ threads: ThreadSummary[] }>(
      listThreads({ query: mailboxId ? { mailboxId } : undefined }),
    ),
  thread: (id: string) =>
    unwrap<ThreadSummary>(getThread({ path: { id } })),
  messages: (threadId: string) =>
    unwrap<{ messages: Message[] }>(listMessages({ path: { id: threadId } })),
  updateThreadState: async (
    id: string,
    patch: {
      isRead?: boolean;
      isArchived?: boolean;
      isStarred?: boolean;
      isMuted?: boolean;
      isTrashed?: boolean;
      labelIds?: string[];
    },
  ): Promise<ThreadStateResult> => {
    const result = await unwrap<ThreadState>(
      updateThreadStateSdk({ path: { id }, body: patch }),
    );
    return { ...result, labelIds: result.labelIds ?? [] };
  },
  deleteThread: async (id: string) => {
    await unwrap(deleteThread({ path: { id } }));
    return { ok: true } as const;
  },
  bulkUpdateThreadState: async (
    ids: string[],
    patch: {
      isRead?: boolean;
      isArchived?: boolean;
      isStarred?: boolean;
      isMuted?: boolean;
      isTrashed?: boolean;
      labelIds?: string[];
    },
  ): Promise<number> => {
    const result = await unwrap<{ updated: number }>(
      bulkUpdateThreadStateSdk({ body: { ids, patch } }),
    );
    return result.updated;
  },
  bulkDeleteThreads: async (ids: string[]): Promise<number> => {
    const result = await unwrap<{ deleted: number }>(
      bulkDeleteThreadsSdk({ body: { ids } }),
    );
    return result.deleted;
  },
  setThreadCategory: async (id: string, category: MailCategory | null) => {
    const result = await unwrap(
      setThreadCategory({ path: { id }, body: { category } }),
    );
    return result as {
      category: MailCategory;
      categorySource: CategorySource | null;
    };
  },

  sendMessage: async (params: {
    mailboxId?: string;
    threadId?: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    html: string;
    text?: string;
    replyTo?: string[];
    scheduledAt?: string;
    attachments?: Array<{ id: string; contentId?: string; isInline?: boolean }>;
  }): Promise<SendResult> =>
    (await unwrap<GeneratedSendResult>(
      sendMessageSdk({ body: params }),
    )) as SendResult,
  reply: async (
    threadId: string,
    params: {
      mailboxId: string;
      to: string[];
      cc?: string[];
      bcc?: string[];
      subject: string;
      html: string;
      text?: string;
      scheduledAt?: string;
      attachments?: Array<{ id: string; contentId?: string; isInline?: boolean }>;
    },
  ): Promise<SendResult> =>
    (await unwrap<GeneratedSendResult>(
      replyToThread({ path: { threadId }, body: params }),
    )) as SendResult,

  drafts: () => unwrap<{ drafts: Draft[] }>(listDrafts()),
  draft: (id: string) => unwrap<Draft>(getDraft({ path: { id } })),
  createDraft: (params: {
    mailboxId: string;
    threadId?: string;
    to?: string[];
    cc?: string[];
    bcc?: string[];
    subject?: string;
    html?: string;
    text?: string;
    attachments?: DraftAttachment[];
    signatureId?: string | null;
  }) => unwrap<Draft>(createDraft({ body: params })),
  updateDraft: (
    id: string,
    params: Partial<{
      mailboxId: string;
      threadId: string;
      to: string[];
      cc: string[];
      bcc: string[];
      subject: string;
      html: string;
      text: string;
      attachments: DraftAttachment[];
      signatureId: string | null;
    }>,
  ) => unwrap<Draft>(updateDraft({ path: { id }, body: params })),
  deleteDraft: async (id: string) => {
    await unwrap(deleteDraft({ path: { id } }));
    return { ok: true } as const;
  },
  bulkDeleteDrafts: async (ids: string[]): Promise<number> => {
    const result = await unwrap<{ deleted: number }>(
      bulkDeleteDraftsSdk({ body: { ids } }),
    );
    return result.deleted;
  },

  scheduled: () =>
    unwrap<{ scheduled: ScheduledMessage[] }>(listScheduled()),
  scheduledMessage: (id: string) =>
    unwrap<ScheduledMessageDetail>(getScheduled({ path: { id } })),
  cancelScheduled: async (id: string) => {
    await unwrap(cancelScheduled({ path: { id } }));
    return { ok: true } as const;
  },
  bulkRemoveScheduled: async (ids: string[]): Promise<number> => {
    const result = await unwrap<{ removed: number }>(
      bulkRemoveScheduledSdk({ body: { ids } }),
    );
    return result.removed;
  },
  retryScheduled: async (id: string) => {
    await unwrap(retryScheduled({ path: { id } }));
    return { ok: true } as const;
  },

  labels: () => unwrap<{ labels: Label[] }>(listLabels()),
  createLabel: (params: { name: string; color?: string }) =>
    unwrap<Label>(createLabel({ body: params })),
  updateLabel: (id: string, params: { name?: string; color?: string }) =>
    unwrap<Label>(updateLabel({ path: { id }, body: params })),
  deleteLabel: async (id: string) => {
    await unwrap(deleteLabel({ path: { id } }));
    return { ok: true } as const;
  },

  contacts: (q?: string) =>
    unwrap<{ contacts: Contact[] }>(
      listContacts({ query: q ? { q } : undefined }),
    ),
  createContact: (params: {
    name: string;
    email: string;
    company?: string;
    phone?: string;
    notes?: string;
    favorite?: boolean;
  }) => unwrap<Contact>(createContact({ body: params })),
  updateContact: (
    id: string,
    params: Partial<{
      name: string;
      email: string;
      company: string;
      phone: string;
      notes: string;
      favorite: boolean;
    }>,
  ) => unwrap<Contact>(updateContact({ path: { id }, body: params })),
  deleteContact: async (id: string) => {
    await unwrap(deleteContact({ path: { id } }));
    return { ok: true } as const;
  },
  bulkFavoriteContacts: async (
    ids: string[],
    favorite: boolean,
  ): Promise<number> => {
    const result = await unwrap<{ updated: number }>(
      bulkFavoriteContactsSdk({ body: { ids, favorite } }),
    );
    return result.updated;
  },
  bulkDeleteContacts: async (ids: string[]): Promise<number> => {
    const result = await unwrap<{ deleted: number }>(
      bulkDeleteContactsSdk({ body: { ids } }),
    );
    return result.deleted;
  },

  aiStatus: () => unwrap<AiStatus>(aiStatus()),
  aiSettings: () => unwrap<AiSettings>(getAiSettings()),
  saveAiSettings: (params: {
    apiUrl: string;
    model: string;
    apiKey?: string;
    clearApiKey?: boolean;
  }) => unwrap<AiSettings>(saveAiSettings({ body: params })),
  aiModels: (params: { apiUrl?: string; apiKey?: string }) =>
    unwrap<{ models: string[] }>(aiModels({ body: params })),
  aiTest: () => unwrap<{ ok: boolean; reply: string }>(aiTest()),
  aiRefine: (params: { subject: string; body: string; instruction?: string }) =>
    unwrap<{ subject: string; body: string }>(aiRefine({ body: params })),
  aiClassifyThread: (threadId: string) =>
    unwrap<{ category: MailCategory }>(
      aiClassifyThread({ path: { id: threadId } }),
    ),
  aiSort: (mailboxId: string) =>
    unwrap<{ ok: boolean; classified: number; failed: number; total: number }>(
      aiSort({ body: { mailboxId } }),
    ),

  signatures: () => unwrap<{ signatures: Signature[] }>(listSignatures()),
  createSignature: (params: {
    name: string;
    html: string;
    text?: string;
    isDefault?: boolean;
    useOnReplies?: boolean;
    data?: SignatureData | null;
  }) => unwrap<Signature>(createSignature({ body: params })),
  updateSignature: (
    id: string,
    params: Partial<{
      name: string;
      html: string;
      text: string;
      isDefault: boolean;
      useOnReplies: boolean;
      data: SignatureData | null;
    }>,
  ) => unwrap<Signature>(updateSignature({ path: { id }, body: params })),
  testSignature: (id: string) =>
    unwrap<{ ok: boolean; messageId: string; threadId: string }>(
      testSignature({ path: { id } }),
    ),
  deleteSignature: async (id: string) => {
    await unwrap(deleteSignature({ path: { id } }));
    return { ok: true } as const;
  },

  adminUsers: () => unwrap<{ users: AdminUser[] }>(adminListUsers()),
  createUser: (params: {
    email: string;
    firstName: string;
    lastName?: string;
    password?: string;
    role?: "owner" | "member";
  }) =>
    unwrap<{
      id: string;
      email: string;
      firstName: string;
      lastName?: string;
      role: string;
      password: string;
    }>(adminCreateUser({ body: params })),
  resetPassword: (id: string) =>
    unwrap<{ password: string }>(adminResetPassword({ path: { id } })),
  setUserActive: async (id: string, active: boolean) => {
    await unwrap(
      adminUserAction({
        path: { id, action: active ? "reactivate" : "deactivate" },
      }),
    );
    return { ok: true } as const;
  },
  adminGroups: () => unwrap<{ groups: AdminGroup[] }>(adminListGroups()),
  createGroup: (params: {
    address: string;
    displayName?: string;
    memberUserIds?: string[];
    ownerUserId?: string | null;
  }) => unwrap<AdminGroup>(adminCreateGroup({ body: params })),
  updateGroup: (
    id: string,
    params: {
      displayName?: string | null;
      memberUserIds?: string[];
      ownerUserId?: string | null;
    },
  ) => unwrap<AdminGroup>(adminUpdateGroup({ path: { id }, body: params })),
  deleteGroup: async (id: string) => {
    await unwrap(adminDeleteGroup({ path: { id } }));
    return { ok: true } as const;
  },
  bounced: () => unwrap<{ bounced: any[] }>(adminBounced()),
  sentLog: () => unwrap<{ sent: any[] }>(adminSent()),
  unrouted: () => unwrap<{ unrouted: any[] }>(adminUnrouted()),
  audit: () => unwrap<{ audit: any[] }>(adminAudit()),
  settings: () => unwrap<AdminSettings>(adminSettings()),
  sync: () =>
    unwrap<{ ok: boolean; imported: number; total: number }>(adminSync()),

  subscribePush: async (sub: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }) => {
    await unwrap(subscribePushSdk({ body: sub }));
    return { ok: true } as const;
  },
  pushStatus: (endpoint: string) =>
    unwrap<{ registered: boolean; registeredForUser: boolean }>(
      pushStatusSdk({ query: { endpoint } }),
    ),
  unsubscribePush: async (endpoint: string) => {
    await unwrap(unsubscribePushSdk({ query: { endpoint } }));
    return { ok: true } as const;
  },
  testPush: () =>
    unwrap<{
      ok: boolean;
      sent: number;
      failed: number;
      errors: string[];
    }>(testPushSdk()),
};

export async function uploadFile(
  file: File,
  purpose: string,
): Promise<FileUpload> {
  return unwrap<FileUpload>(
    uploadFileSdk({
      body: {
        file,
        purpose: purpose as "composer" | "signature" | "attachment",
      },
    }),
  );
}

export async function deleteFile(id: string): Promise<void> {
  try {
    await unwrap(deleteFileSdk({ path: { id } }));
  } catch {
    return;
  }
}
