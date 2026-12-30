import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { queryKeys } from "../lib/query";
import { Sidebar } from "../components/Sidebar";
import { TopBar } from "../components/TopBar";
import { PullToRefresh } from "../components/PullToRefresh";
import { ThreadView } from "../components/ThreadView";
import { Composer } from "../components/Composer";
import { useSettings } from "../context/SettingsModal";
import { useSidebar } from "../context/SidebarContext";
import { useMediaQuery } from "../lib/useMediaQuery";
import type { Mailbox } from "../lib/api";

export function ThreadPage() {
  const { threadId } = useParams<{ threadId: string }>();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { openSettings } = useSettings();
  const isDesktopNav = useMediaQuery("(min-width: 1024px)");
  const {
    collapsed: sidebarCollapsed,
    toggle: toggleSidebar,
    setCollapsed: setSidebarCollapsed,
  } = useSidebar();
  const [mobileNav, setMobileNav] = useState(false);
  const fromParam = new URLSearchParams(location.search).get("from");
  const fromTrash = fromParam === "trash";
  const fromArchived = fromParam === "archived";
  const fromStarred = fromParam === "starred";
  const fromSent = fromParam === "sent";

  const [composing, setComposing] = useState(false);

  const mailboxesQuery = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    staleTime: 5 * 60_000,
  });
  const mailboxes: Mailbox[] = mailboxesQuery.data ?? [];

  useEffect(() => {
    function onTourSidebar(e: Event) {
      const detail = (e as CustomEvent<{ open?: boolean }>).detail;
      setMobileNav(Boolean(detail?.open));
    }
    window.addEventListener("postern:tour-sidebar", onTourSidebar);
    return () =>
      window.removeEventListener("postern:tour-sidebar", onTourSidebar);
  }, []);

  const { data: thread } = useQuery({
    queryKey: queryKeys.thread(threadId ?? ""),
    queryFn: () => api.thread(threadId!),
    enabled: Boolean(threadId),
    staleTime: 30_000,
  });

  const activeMailbox = mailboxes.find((m) => m.id === thread?.mailboxId) ?? null;

  function goBack() {
    const params = new URLSearchParams(location.search);
    params.delete("from");
    const mb = thread?.mailboxId ?? params.get("mailbox");
    if (mb) params.set("mailbox", mb);
    const base = fromTrash
      ? "/trash"
      : fromArchived
        ? "/archived"
        : fromStarred
          ? "/starred"
          : fromSent
            ? "/sent"
            : "/";
    const q = params.toString();
    navigate(`${base}${q ? `?${q}` : ""}`);
  }

  const desktopSidebar = (
    <Sidebar
      activeMailboxId={thread?.mailboxId}
      onOpenSettings={openSettings}
      onCollapse={() => setSidebarCollapsed(true)}
      onCompose={() => setComposing(true)}
    />
  );
  const mobileSidebar = (
    <Sidebar
      activeMailboxId={thread?.mailboxId}
      onOpenSettings={openSettings}
      onClose={() => setMobileNav(false)}
      onCompose={() => setComposing(true)}
    />
  );

  return (
    <div className="flex h-dvh bg-background-full">
      {!sidebarCollapsed && (
        <div className="hidden w-[260px] shrink-0 border-e border-separator-border lg:block">
          {desktopSidebar}
        </div>
      )}

      {mobileNav && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            className="absolute inset-0 bg-neutral-950/30"
            aria-label="Close menu"
            onClick={() => setMobileNav(false)}
          />
          <div className="absolute inset-y-0 start-0 w-[280px] border-e border-separator-border">
            {mobileSidebar}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          title={thread?.subject || "Thread"}
          onBack={goBack}
          onMenu={() => {
            if (isDesktopNav) toggleSidebar();
            else setMobileNav(true);
          }}
          sidebarCollapsed={sidebarCollapsed}
        />

        <PullToRefresh
          disabled={!threadId}
          onRefresh={async () => {
            if (!threadId) return;
            await Promise.all([
              queryClient.invalidateQueries({
                queryKey: queryKeys.thread(threadId),
              }),
              queryClient.invalidateQueries({
                queryKey: queryKeys.messages(threadId),
              }),
              queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes }),
            ]);
          }}
        >
          <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-6">
            {threadId && <ThreadView threadId={threadId} onClose={goBack} />}
          </div>
        </PullToRefresh>
      </div>
      {composing && activeMailbox && (
        <Composer
          mailbox={activeMailbox}
          onClose={() => setComposing(false)}
          onSent={() => setComposing(false)}
        />
      )}
    </div>
  );
}
