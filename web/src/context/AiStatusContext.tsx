import {
  createContext,
  useContext,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type AiStatus } from "../lib/api";
import { queryKeys } from "../lib/query";
import { useAuth } from "./AuthContext";

interface AiStatusState {
  status: AiStatus;
  loading: boolean;
  refresh: () => Promise<void>;
}

const AiStatusContext = createContext<AiStatusState | null>(null);

export function AiStatusProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: queryKeys.aiStatus,
    queryFn: () => api.aiStatus(),
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const status: AiStatus = user ? data ?? { configured: false } : { configured: false };

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: queryKeys.aiStatus });
  }

  return (
    <AiStatusContext.Provider
      value={{ status, loading: Boolean(user) && isPending, refresh }}
    >
      {children}
    </AiStatusContext.Provider>
  );
}

export function useAiStatus(): AiStatusState {
  const ctx = useContext(AiStatusContext);
  if (!ctx) throw new Error("useAiStatus must be used within AiStatusProvider");
  return ctx;
}
