import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
});

export const queryKeys = {
  me: ["me"] as const,
  mailboxes: ["mailboxes"] as const,
  threads: (mailboxId: string | undefined) => ["threads", mailboxId ?? "all"] as const,
  thread: (id: string) => ["thread", id] as const,
  messages: (threadId: string) => ["messages", threadId] as const,
  labels: ["labels"] as const,
  contacts: (q: string) => ["contacts", q] as const,
  drafts: ["drafts"] as const,
  scheduled: ["scheduled"] as const,
  scheduledMessage: (id: string) => ["scheduled", id] as const,
  signatures: ["signatures"] as const,
  passkeys: ["passkeys"] as const,
  sessions: ["sessions"] as const,
  aiStatus: ["ai", "status"] as const,
  aiSettings: ["ai", "settings"] as const,
  adminUsers: ["admin", "users"] as const,
  adminGroups: ["admin", "groups"] as const,
};
