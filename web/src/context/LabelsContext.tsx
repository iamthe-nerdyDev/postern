import {
  createContext,
  useContext,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Label } from "../lib/api";
import { queryKeys } from "../lib/query";
import { useAuth } from "./AuthContext";

interface LabelsState {
  labels: Label[];
  loading: boolean;
  refresh: () => Promise<void>;
  createLabel: (name: string, color: string) => Promise<Label>;
  updateLabel: (id: string, patch: { name?: string; color?: string }) => Promise<Label>;
  deleteLabel: (id: string) => Promise<void>;
}

const LabelsContext = createContext<LabelsState | null>(null);

export function LabelsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: queryKeys.labels,
    queryFn: async () => (await api.labels()).labels,
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
  });

  const labels = user ? data ?? [] : [];

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: queryKeys.labels });
  }

  async function createLabel(name: string, color: string) {
    const label = await api.createLabel({ name, color });
    queryClient.setQueryData<Label[]>(queryKeys.labels, (prev = []) => [...prev, label]);
    return label;
  }

  async function updateLabel(id: string, patch: { name?: string; color?: string }) {
    const label = await api.updateLabel(id, patch);
    queryClient.setQueryData<Label[]>(queryKeys.labels, (prev = []) =>
      prev.map((l) => (l.id === id ? label : l))
    );
    return label;
  }

  async function deleteLabel(id: string) {
    await api.deleteLabel(id);
    queryClient.setQueryData<Label[]>(queryKeys.labels, (prev = []) =>
      prev.filter((l) => l.id !== id)
    );
    await queryClient.invalidateQueries({ queryKey: ["threads"] });
    await queryClient.invalidateQueries({ queryKey: ["thread"] });
  }

  return (
    <LabelsContext.Provider
      value={{
        labels,
        loading: Boolean(user) && isPending,
        refresh,
        createLabel,
        updateLabel,
        deleteLabel,
      }}
    >
      {children}
    </LabelsContext.Provider>
  );
}

export function useLabels(): LabelsState {
  const ctx = useContext(LabelsContext);
  if (!ctx) throw new Error("useLabels must be used within LabelsProvider");
  return ctx;
}
