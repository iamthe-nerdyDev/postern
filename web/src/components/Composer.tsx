import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RiAttachmentLine,
  RiCalendarScheduleLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiQuillPenLine,
  RiSaveLine,
  RiSendPlane2Line,
  RiSparklingLine,
  RiCheckLine,
  RiCloseCircleLine,
  RiCloudLine,
  RiCloudOffLine,
  RiLoader2Line,
} from "@remixicon/react";
import {
  api,
  ApiError,
  uploadFile,
  type Contact,
  type Draft,
  type DraftAttachment,
  type Mailbox,
  type Signature,
} from "../lib/api";
import { queryKeys } from "../lib/query";
import { useAiStatus } from "../context/AiStatusContext";
import { useSettings } from "../context/SettingsModal";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Button, Input, Select, Avatar } from "./ui";
import { RichTextEditor } from "./RichTextEditor";
import { cn } from "../lib/utils";

const MAX_ATTACHMENT_TOTAL_BYTES = 40 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function plainTextToHtml(text: string): string {
  if (!text.trim()) return "";
  return text
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function parseList(value: string): string[] {
  return value
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function defaultScheduleValue(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  return toLocalInputValue(d);
}

function signatureWrapper(html: string): string {
  return `<div data-signature-block="true">${html.trim()}</div>`;
}

function parseHtmlBody(html: string): HTMLElement {
  const doc = new DOMParser().parseFromString(
    `<!doctype html><body>${html || ""}</body>`,
    "text/html",
  );
  return doc.body;
}

function hasSignatureBlock(html: string): boolean {
  return /data-signature-block/i.test(html);
}

function plainTextOfHtml(html: string): string {
  const body = parseHtmlBody(html);
  return (body.textContent || "").replace(/\s+/g, " ").trim();
}

function htmlContainsSignature(html: string, signature: Signature): boolean {
  if (hasSignatureBlock(html)) return true;
  const sigText = plainTextOfHtml(signature.html);
  if (!sigText) return false;
  return plainTextOfHtml(html).includes(sigText);
}

function hasMeaningfulHtml(body: HTMLElement): boolean {
  if (/<(img|hr|table|blockquote)\b/i.test(body.innerHTML)) return true;
  return (body.textContent || "").replace(/\u200b/g, "").trim().length > 0;
}

function stripSignatureBlock(html: string): string {
  if (!hasSignatureBlock(html)) return html;
  const body = parseHtmlBody(html);
  body.querySelectorAll("[data-signature-block]").forEach((el) => el.remove());
  return body.innerHTML;
}

function bodyHasContent(html: string): boolean {
  return hasMeaningfulHtml(parseHtmlBody(stripSignatureBlock(html)));
}

function setSignatureBlock(html: string, signatureHtml: string | null): string {
  const body = parseHtmlBody(html);
  const existing = body.querySelector("[data-signature-block]");
  const wrapped =
    signatureHtml && signatureHtml.trim()
      ? signatureWrapper(signatureHtml)
      : null;
  if (existing) {
    if (wrapped) existing.outerHTML = wrapped;
    else existing.remove();
    return body.innerHTML;
  }
  if (!wrapped) return body.innerHTML;
  if (!hasMeaningfulHtml(body)) {
    return `<p></p>${wrapped}`;
  }
  return `${body.innerHTML}${wrapped}`;
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function RecipientField({
  value,
  onChange,
  placeholder,
  contacts,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  contacts: Contact[];
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<string[]>(() => parseList(value));
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Re-parse committed items when the external value changes (e.g. loading a draft)
  useEffect(() => {
    const next = parseList(value);
    if (JSON.stringify(next) !== JSON.stringify(items)) {
      setItems(next);
    }
    setQuery("");
  }, [value, items]);

  useEffect(() => {
    if (!open) return;
    function onDocDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [open]);

  const suggestions = useMemo(() => {
    if (contacts.length === 0) return [];
    const last = query.trim().toLowerCase();
    const already = new Set(items.map((e) => e.toLowerCase()));
    const pool = contacts.filter(
      (c) =>
        !already.has(c.email.toLowerCase()) ||
        (last.length > 0 && c.email.toLowerCase() === last),
    );
    const matched = last
      ? pool.filter(
          (c) =>
            c.email.toLowerCase().includes(last) ||
            c.name.toLowerCase().includes(last) ||
            (c.company ?? "").toLowerCase().includes(last),
        )
      : pool.slice(0, 6);
    return matched.slice(0, 6);
  }, [contacts, items, query]);

  function commitQuery() {
    const trimmed = query.trim();
    if (!trimmed) return;
    const next = [...items, trimmed];
    setItems(next);
    setQuery("");
    setOpen(false);
    onChange(next.join(", "));
  }

  function removeItem(index: number) {
    const next = items.filter((_, i) => i !== index);
    setItems(next);
    onChange(next.join(", "));
  }

  function pick(contact: Contact) {
    if (items.includes(contact.email)) {
      setQuery("");
      setOpen(false);
      return;
    }
    const next = [...items, contact.email];
    setItems(next);
    setQuery("");
    setOpen(false);
    onChange(next.join(", "));
  }

  return (
    <div ref={wrapRef} className="relative min-w-0 flex-1">
      <div
        className={cn(
          "flex items-center flex-nowrap overflow-x-auto gap-0.5 min-h-[44px] sm:h-auto rounded-lg border border-border-button-default bg-background-primary-default p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          items.length === 0 || query.length > 0
            ? "focus-within:ring-2 focus-within:ring-border-focus-ring"
            : "",
        )}
      >
        {items.map((item, i) => {
          const contact = contacts.find(
            (c) => c.email.toLowerCase() === item.toLowerCase(),
          );
          return (
            <span
              key={item + i}
              className="h-max flex shrink-0 min-w-0 items-center gap-1.5 rounded-full bg-background-secondary-default px-1.5 py-1.5"
            >
              <Avatar
                name={contact?.name ?? item}
                seed={contact?.email ?? item}
                size={20}
              />
              <span className="min-w-0 truncate text-body-2-medium text-xs! text-text-primary">
                {contact?.name ?? item}
              </span>
              <button
                type="button"
                onClick={() => removeItem(i)}
                aria-label={`Remove ${item}`}
                className="flex size-5 shrink-0 items-center justify-center rounded-full text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-text-destructive"
              >
                <RiCloseLine className="size-3" aria-hidden />
              </button>
            </span>
          );
        })}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            const val = e.target.value;
            const lastChar = val.slice(-1);
            const beforeTrigger = val.slice(0, -1).trim();
            // Commit on comma or space when what precedes it is a valid email
            if (
              (lastChar === "," || lastChar === " ") &&
              isValidEmail(beforeTrigger)
            ) {
              commitQuery();
              setQuery("");
              return;
            }
            setQuery(val);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitQuery();
            }
            if (e.key === "Backspace" && !query.trim() && items.length > 0) {
              e.preventDefault();
              removeItem(items.length - 1);
            }
          }}
          placeholder={items.length === 0 ? placeholder : undefined}
          className="flex-1 min-w-auto bg-transparent border-0 px-2 text-body-medium text-text-primary outline-none sm:h-[34px]"
          autoComplete="off"
        />
      </div>
      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label="Contact suggestions"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border-button-default bg-background-primary-default p-1 shadow-lg"
        >
          {suggestions.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(c);
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-background-secondary-hover sm:min-h-0"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-medium text-text-primary">
                    {c.name}
                  </span>
                  <span className="block truncate text-body-2-regular text-text-tertiary">
                    {c.email}
                    {c.company ? ` · ${c.company}` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Composer({
  mailbox,
  onClose,
  onSent,
  presetTo,
  presetSubject,
  presetHtml,
  replyToThreadId,
  draft,
}: {
  mailbox: Mailbox;
  onClose: () => void;
  onSent: () => void;
  presetTo?: string[];
  presetSubject?: string;
  presetHtml?: string;
  replyToThreadId?: string;
  draft?: Draft | null;
}) {
  const { status: aiStatus } = useAiStatus();
  const { openSettings } = useSettings();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [to, setTo] = useState(
    draft ? draft.to.join(", ") : (presetTo ?? []).join(", "),
  );
  const [cc, setCc] = useState(draft ? draft.cc.join(", ") : "");
  const [bcc, setBcc] = useState(draft ? draft.bcc.join(", ") : "");
  const [showCc, setShowCc] = useState(
    Boolean(draft && (draft.cc.length || draft.bcc.length)),
  );
  const [subject, setSubject] = useState(
    draft ? draft.subject : (presetSubject ?? ""),
  );
  const [html, setHtml] = useState(draft?.html ?? presetHtml ?? "");
  const [text, setText] = useState(draft?.text ?? "");
  const [sending, setSending] = useState(false);

  const { data: contacts = [] } = useQuery({
    queryKey: queryKeys.contacts(""),
    queryFn: async () => (await api.contacts()).contacts,
    staleTime: 5 * 60_000,
  });
  const { data: signatures = [], isSuccess: signaturesLoaded } = useQuery({
    queryKey: queryKeys.signatures,
    queryFn: async () => (await api.signatures()).signatures,
    staleTime: 5 * 60_000,
  });
  const [signatureId, setSignatureId] = useState(draft?.signatureId ?? "");
  const [attachments, setAttachments] = useState<DraftAttachment[]>(
    draft?.attachments ?? [],
  );
  const [uploading, setUploading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const busyUploading = uploading || uploadingImage;

  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleAt, setScheduleAt] = useState(defaultScheduleValue);
  const [scheduling, setScheduling] = useState(false);

  const [refining, setRefining] = useState(false);
  const [suggestion, setSuggestion] = useState<{
    subject: string;
    body: string;
  } | null>(null);

  const draftIdRef = useRef<string | null>(draft?.id ?? null);
  const sentRef = useRef(false);
  const dirtyRef = useRef(false);
  const versionRef = useRef(0);
  const [draftStatus, setDraftStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [closeBusy, setCloseBusy] = useState<"save" | "discard" | null>(null);
  const stateRef = useRef({
    to,
    cc,
    bcc,
    subject,
    html,
    text,
    attachments,
    signatureId,
  });
  stateRef.current = {
    to,
    cc,
    bcc,
    subject,
    html,
    text,
    attachments,
    signatureId,
  };

  const persistDraft = useCallback(async (): Promise<boolean> => {
    if (sentRef.current) return true;
    const s = stateRef.current;
    const hasDraftContent = Boolean(
      s.to.trim() ||
      s.cc.trim() ||
      s.bcc.trim() ||
      s.subject.trim() ||
      bodyHasContent(s.html) ||
      s.attachments.length > 0,
    );
    if (!hasDraftContent) {
      const id = draftIdRef.current;
      if (id) {
        draftIdRef.current = null;
        await api.deleteDraft(id).catch(() => {});
        await queryClient.invalidateQueries({ queryKey: queryKeys.drafts });
      }
      dirtyRef.current = false;
      setDraftStatus("idle");
      return true;
    }
    const version = versionRef.current;
    const payload = {
      mailboxId: mailbox.id,
      ...(replyToThreadId ? { threadId: replyToThreadId } : {}),
      to: parseList(s.to),
      cc: parseList(s.cc),
      bcc: parseList(s.bcc),
      subject: s.subject,
      html: s.html,
      text: s.text,
      attachments: s.attachments,
      signatureId: s.signatureId || null,
    };
    try {
      if (!draftIdRef.current) setDraftStatus("saving");
      if (draftIdRef.current) {
        await api.updateDraft(draftIdRef.current, payload);
      } else {
        const created = await api.createDraft(payload);
        if (sentRef.current) {
          await api.deleteDraft(created.id).catch(() => {});
          await queryClient.invalidateQueries({ queryKey: queryKeys.drafts });
          return true;
        }
        draftIdRef.current = created.id;
      }
      if (versionRef.current === version) {
        dirtyRef.current = false;
        setDraftStatus("saved");
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.drafts });
      return true;
    } catch {
      if (versionRef.current === version) {
        dirtyRef.current = true;
        setDraftStatus("error");
      }
      return false;
    }
  }, [mailbox.id, replyToThreadId, queryClient]);

  const signatureInitRef = useRef(false);
  useEffect(() => {
    if (!signaturesLoaded || signatureInitRef.current) return;
    signatureInitRef.current = true;
    if (draft) {
      const draftSig = draft.signatureId
        ? signatures.find((s) => s.id === draft.signatureId)
        : undefined;
      if (draftSig) {
        setSignatureId(draftSig.id);
        setHtml((prev) =>
          htmlContainsSignature(prev, draftSig)
            ? prev
            : setSignatureBlock(prev, draftSig.html),
        );
      } else {
        setSignatureId("");
      }
      return;
    }
    const def = signatures.find((s) => s.isDefault) ?? null;
    if (def && (!replyToThreadId || def.useOnReplies)) {
      setSignatureId(def.id);
      setHtml((prev) =>
        htmlContainsSignature(prev, def)
          ? prev
          : setSignatureBlock(prev, def.html),
      );
    }
  }, [signatures, signaturesLoaded, replyToThreadId, draft]);

  function handleSignatureChange(nextId: string) {
    setSignatureId(nextId);
    const sig = signatures.find((s) => s.id === nextId) ?? null;
    setHtml((prev) => setSignatureBlock(prev, sig?.html ?? null));
  }

  const autosaveInitializedRef = useRef(false);
  useEffect(() => {
    if (!autosaveInitializedRef.current) {
      autosaveInitializedRef.current = true;
      return;
    }
    if (sentRef.current) return;
    versionRef.current++;
    dirtyRef.current = true;
    const timer = window.setTimeout(() => {
      void persistDraft();
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    to,
    cc,
    bcc,
    subject,
    html,
    text,
    attachments,
    signatureId,
    persistDraft,
  ]);

  useEffect(() => {
    return () => {
      if (dirtyRef.current && !sentRef.current) {
        void persistDraft();
      }
    };
  }, [persistDraft]);

  function hasDraftContentNow(): boolean {
    const s = stateRef.current;
    return Boolean(
      s.to.trim() ||
      s.cc.trim() ||
      s.bcc.trim() ||
      s.subject.trim() ||
      bodyHasContent(s.html) ||
      s.attachments.length > 0,
    );
  }

  async function discardAndClose() {
    setCloseBusy("discard");
    sentRef.current = true;
    dirtyRef.current = false;
    const id = draftIdRef.current;
    draftIdRef.current = null;
    if (id) {
      await api.deleteDraft(id).catch(() => {});
      await queryClient.invalidateQueries({ queryKey: queryKeys.drafts });
    }
    setCloseBusy(null);
    setShowCloseConfirm(false);
    onClose();
  }

  async function saveAndClose() {
    setCloseBusy("save");
    const saved = await persistDraft();
    if (saved) {
      sentRef.current = true;
      dirtyRef.current = false;
      setShowCloseConfirm(false);
      onClose();
    } else {
      toast.error(
        "Could not save this draft. Check your connection and try again.",
      );
    }
    setCloseBusy(null);
  }

  function requestClose() {
    if (sending || scheduling || closeBusy) return;
    if (hasDraftContentNow()) {
      setShowCloseConfirm(true);
    } else {
      void discardAndClose();
    }
  }

  async function openSettingsKeepingDraft(section: string) {
    const saved = await persistDraft();
    if (!saved) {
      toast.error(
        "Could not save this draft. Check your connection and try again.",
      );
      return;
    }
    sentRef.current = true;
    dirtyRef.current = false;
    onClose();
    openSettings(section);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (showCloseConfirm) {
        if (!closeBusy) setShowCloseConfirm(false);
        return;
      }
      if (!refining && !sending && !scheduling && !busyUploading)
        requestClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    onClose,
    refining,
    sending,
    scheduling,
    busyUploading,
    showCloseConfirm,
    closeBusy,
  ]);

  async function handleFiles(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (files.length === 0) return;

    const existingBytes = attachments.reduce((sum, a) => sum + a.size, 0);
    const newBytes = files.reduce((sum, f) => sum + f.size, 0);
    if (existingBytes + newBytes > MAX_ATTACHMENT_TOTAL_BYTES) {
      toast.error(
        "Attachments exceed the 40 MB total email limit. Remove a file first.",
      );
      return;
    }

    setUploading(true);
    const uploaded: DraftAttachment[] = [];
    try {
      for (const file of files) {
        const res = await uploadFile(file, "attachment");
        uploaded.push({
          id: res.id,
          filename: res.filename || file.name,
          size: res.size,
          contentType: res.contentType,
        });
      }
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not upload attachment",
      );
    } finally {
      if (uploaded.length > 0) {
        setAttachments((prev) => [...prev, ...uploaded]);
      }
      setUploading(false);
    }
  }

  function removeAttachment(id: string) {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  }

  async function submit(scheduledIso?: string) {
    if (busyUploading) {
      toast.error("Wait for uploads to finish before sending.");
      return;
    }
    const toList = parseList(to);
    if (toList.length === 0) {
      toast.error("Add at least one recipient");
      return;
    }
    const isScheduled = Boolean(scheduledIso);
    if (isScheduled) setScheduling(true);
    else setSending(true);
    try {
      const outgoingHtml = html.trim() ? html : "<p></p>";
      const outgoingText = text;
      const attachmentRefs = attachments.map((a) => ({ id: a.id }));

      if (replyToThreadId) {
        await api.reply(replyToThreadId, {
          mailboxId: mailbox.id,
          to: toList,
          cc: parseList(cc),
          bcc: parseList(bcc),
          subject,
          html: outgoingHtml,
          text: outgoingText,
          scheduledAt: scheduledIso,
          attachments: attachmentRefs,
        });
      } else {
        await api.sendMessage({
          mailboxId: mailbox.id,
          to: toList,
          cc: parseList(cc),
          bcc: parseList(bcc),
          subject,
          html: outgoingHtml,
          text: outgoingText,
          scheduledAt: scheduledIso,
          attachments: attachmentRefs,
        });
      }

      sentRef.current = true;
      dirtyRef.current = false;
      const draftId = draftIdRef.current;
      if (draftId) {
        draftIdRef.current = null;
        await api.deleteDraft(draftId).catch(() => {});
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.drafts });
      if (isScheduled) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.scheduled });
      } else {
        await queryClient.invalidateQueries({ queryKey: ["threads"] });
        if (replyToThreadId) {
          await queryClient.invalidateQueries({
            queryKey: queryKeys.thread(replyToThreadId),
          });
          await queryClient.invalidateQueries({
            queryKey: queryKeys.messages(replyToThreadId),
          });
        }
      }
      onSent();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not send message",
      );
    } finally {
      setSending(false);
      setScheduling(false);
    }
  }

  function scheduleSend() {
    if (!scheduleAt) {
      toast.error("Pick a date and time to schedule this message");
      return;
    }
    const date = new Date(scheduleAt);
    if (Number.isNaN(date.getTime())) {
      toast.error("Pick a valid date and time");
      return;
    }
    if (date.getTime() <= Date.now()) {
      toast.error("Scheduled time must be in the future");
      return;
    }
    void submit(date.toISOString());
  }

  async function refine() {
    if (!text.trim() && !subject.trim()) {
      toast.error("Write a subject or message before asking AI to refine it.");
      return;
    }
    if (!aiStatus.configured) {
      if (user?.role === "owner") {
        toast.error(
          "AI is not configured yet. Connect an OpenAI-compatible provider in Settings.",
          {
            action: {
              label: "Open AI settings",
              onClick: () => {
                void openSettingsKeepingDraft("ai");
              },
            },
          },
        );
      } else {
        toast.error(
          "AI is not configured yet. Ask a workspace owner to connect a provider in Settings → AI.",
        );
      }
      return;
    }
    setRefining(true);
    try {
      const res = await api.aiRefine({ subject, body: text });
      setSuggestion(res);
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "AI could not refine this draft",
      );
    } finally {
      setRefining(false);
    }
  }

  function acceptSuggestion() {
    if (!suggestion) return;
    setSubject(suggestion.subject);
    setHtml(plainTextToHtml(suggestion.body));
    setText(suggestion.body);
    setSuggestion(null);
    toast.success("AI suggestion applied.");
  }

  function discardSuggestion() {
    setSuggestion(null);
    toast.info("AI suggestion discarded. Your draft was not changed.");
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-neutral-950/40 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={replyToThreadId ? "Reply" : "New message"}
        className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-border-button-default bg-background-primary-default shadow-xl sm:max-h-[92dvh] sm:rounded-2xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-separator-border px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="text-title-3-semibold text-text-primary">
              {replyToThreadId ? "Reply" : "New message"}
            </h2>
            {draftStatus !== "idle" && (
              <span
                role="status"
                className={cn(
                  "flex items-center gap-1.25",
                  draftStatus === "error"
                    ? "text-status-rose-text"
                    : "text-text-tertiary",
                )}
              >
                {draftStatus === "saving" ? (
                  <>
                    <RiLoader2Line className="size-3.5 animate-spin" />
                    <span className="text-caption-1-medium">Saving draft…</span>
                  </>
                ) : draftStatus === "saved" ? (
                  <>
                    <RiCloudLine className="size-3.5" />
                    <span className="text-caption-1-medium">Draft saved</span>
                  </>
                ) : (
                  <>
                    <RiCloudOffLine className="size-3.5" />
                    <span className="text-caption-1-medium">
                      Draft not saved
                    </span>
                  </>
                )}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={closeBusy !== null}
            aria-label="Close"
            className="-me-1 flex size-10 items-center justify-center rounded-lg text-foreground-icon-secondary hover:bg-background-secondary-hover disabled:opacity-50 sm:size-auto sm:p-1.5"
          >
            <RiCloseLine className="size-5" aria-hidden />
          </button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="w-14 shrink-0 text-body-medium text-text-secondary sm:w-12">
              To
            </span>
            <RecipientField
              value={to}
              onChange={setTo}
              placeholder="name@example.com"
              contacts={contacts}
            />
            <button
              type="button"
              onClick={() => setShowCc((v) => !v)}
              className="flex h-10 shrink-0 items-center px-1 text-body-2-medium text-text-secondary hover:text-text-primary hover:underline sm:h-auto sm:px-0"
            >
              Cc/Bcc
            </button>
          </div>
          {showCc && (
            <>
              <div className="flex items-center gap-2 sm:gap-3">
                <span className="w-14 shrink-0 text-body-medium text-text-secondary sm:w-12">
                  Cc
                </span>
                <RecipientField
                  value={cc}
                  onChange={setCc}
                  contacts={contacts}
                />
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                <span className="w-14 shrink-0 text-body-medium text-text-secondary sm:w-12">
                  Bcc
                </span>
                <RecipientField
                  value={bcc}
                  onChange={setBcc}
                  contacts={contacts}
                />
              </div>
            </>
          )}
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="w-14 shrink-0 text-body-medium text-text-secondary sm:w-12">
              Subject
            </span>
            <Input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="h-10 flex-1 sm:h-9"
            />
          </div>

          <RichTextEditor
            html={html}
            onChange={(nextHtml, nextText) => {
              setHtml(nextHtml);
              setText(nextText);
            }}
            onError={(message) => {
              if (message) toast.error(message);
            }}
            onUploadingChange={setUploadingImage}
          />

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
              aria-label="Attach files"
            />
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiAttachmentLine}
              loading={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="h-10 sm:h-auto"
            >
              {uploading ? "Uploading…" : "Attach files"}
            </Button>
            {signatures.length > 0 ? (
              <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
                <RiQuillPenLine
                  className="size-4 shrink-0 text-foreground-icon-tertiary"
                  aria-hidden
                />
                <Select
                  aria-label="Signature"
                  value={signatureId}
                  onChange={(e) => handleSignatureChange(e.target.value)}
                  wrapperClassName="min-w-0 flex-1 sm:w-auto sm:flex-none"
                  className="h-10 min-w-0 w-full sm:h-9 sm:w-auto"
                >
                  <option value="">No signature</option>
                  {signatures.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.isDefault ? " (default)" : ""}
                    </option>
                  ))}
                </Select>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void openSettingsKeepingDraft("signatures");
                }}
                className="flex h-10 items-center gap-1.5 px-1 text-body-2-medium text-text-tertiary hover:text-text-primary hover:underline sm:h-auto"
              >
                <RiQuillPenLine className="size-4" aria-hidden />
                Add a signature
              </button>
            )}
          </div>

          {attachments.length > 0 && (
            <ul className="flex flex-col gap-1.5" aria-label="Attachments">
              {attachments.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center gap-2 rounded-lg border border-border-button-default bg-background-secondary-default px-3.5 py-1.5"
                >
                  <RiAttachmentLine
                    className="size-3.5 shrink-0 text-foreground-icon-tertiary"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-body-2-medium text-text-primary">
                    {a.filename}
                  </span>
                  <span className="shrink-0 text-caption-1-medium text-text-tertiary">
                    {formatBytes(a.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(a.id)}
                    aria-label={`Remove ${a.filename}`}
                    className="flex size-8 shrink-0 items-center justify-center rounded-md text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-text-destructive"
                  >
                    <RiDeleteBinLine className="size-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {suggestion && (
            <div
              role="region"
              aria-label="AI suggestion"
              className="rounded-xl border border-border-button-default bg-background-secondary-default p-3"
            >
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <RiSparklingLine
                  className="size-4 text-accent-600"
                  aria-hidden
                />
                <span className="text-body-medium text-text-primary">
                  AI suggestion
                </span>
                <span className="text-body-2-regular text-text-tertiary">
                  Your draft is unchanged until you accept.
                </span>
              </div>
              {suggestion.subject && (
                <div className="mb-2">
                  <p className="text-caption-1-medium uppercase tracking-[0.06em] text-text-tertiary">
                    Subject
                  </p>
                  <p className="text-body-medium text-text-primary">
                    {suggestion.subject}
                  </p>
                </div>
              )}
              <div>
                <p className="text-caption-1-medium uppercase tracking-[0.06em] text-text-tertiary">
                  Body
                </p>
                <p className="mt-0.5 max-h-44 overflow-y-auto whitespace-pre-wrap text-body-regular text-text-primary">
                  {suggestion.body}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-end gap-2">
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiCloseCircleLine}
                  onClick={discardSuggestion}
                >
                  Discard
                </Button>
                <Button
                  size="small"
                  leadingIcon={RiCheckLine}
                  onClick={acceptSuggestion}
                >
                  Use suggestion
                </Button>
              </div>
            </div>
          )}
        </div>

        {showSchedule && (
          <div className="flex flex-wrap items-center gap-2 border-t border-separator-border bg-background-secondary-default px-4 py-3 sm:px-5">
            <label
              htmlFor="schedule-at"
              className="text-body-2-medium text-text-secondary"
            >
              Send at
            </label>
            <input
              id="schedule-at"
              type="datetime-local"
              value={scheduleAt}
              min={toLocalInputValue(new Date())}
              onChange={(e) => setScheduleAt(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-lg border border-border-button-default bg-background-primary-default px-2.5 text-body-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring/25 sm:h-9 sm:flex-none"
            />
            <Button
              size="small"
              leadingIcon={RiCalendarScheduleLine}
              onClick={scheduleSend}
              loading={scheduling}
              disabled={sending || busyUploading}
              className="h-10 sm:h-auto"
            >
              Schedule send
            </Button>
            <button
              type="button"
              onClick={() => setShowSchedule(false)}
              className="h-10 px-2 text-body-2-medium text-text-tertiary hover:text-text-primary sm:ms-auto sm:h-auto sm:px-0"
            >
              Close
            </button>
          </div>
        )}

        <footer className="flex flex-col gap-2 border-t border-separator-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-5">
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiSparklingLine}
              onClick={refine}
              loading={refining}
              className="h-10 flex-1 sm:h-auto sm:flex-none"
              title={
                aiStatus.configured
                  ? `Refine with AI${aiStatus.model ? ` (${aiStatus.model})` : ""}`
                  : "AI is not configured"
              }
            >
              {refining ? (
                "Refining…"
              ) : (
                <>
                  <span className="sm:hidden">Refine</span>
                  <span className="hidden sm:inline">Refine with AI</span>
                </>
              )}
            </Button>
            <Button
              variant="ghost"
              size="small"
              leadingIcon={RiCalendarScheduleLine}
              onClick={() => setShowSchedule((v) => !v)}
              aria-expanded={showSchedule}
              className="h-10 flex-1 sm:h-auto sm:flex-none"
            >
              Schedule
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Button
              variant="secondary"
              onClick={requestClose}
              className="h-11 sm:h-auto"
            >
              Cancel
            </Button>
            <Button
              leadingIcon={RiSendPlane2Line}
              onClick={() => submit()}
              loading={sending}
              disabled={scheduling || busyUploading}
              className="h-11 sm:h-auto"
            >
              {sending ? "Sending…" : "Send"}
            </Button>
          </div>
        </footer>
      </div>

      {showCloseConfirm && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-neutral-950/40 p-4 backdrop-blur-sm">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="composer-close-title"
            aria-describedby="composer-close-description"
            className="w-full max-w-md rounded-2xl border border-border-button-default bg-background-primary-default p-4 shadow-xl sm:p-5"
          >
            <h3
              id="composer-close-title"
              className="text-title-3-semibold text-text-primary"
            >
              Save as draft?
            </h3>
            <p
              id="composer-close-description"
              className="mt-1.5 text-body-2-regular text-text-secondary"
            >
              Keep this message so you can finish it later, or discard it and
              delete any saved draft.
            </p>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
              <Button
                variant="secondary"
                onClick={() => setShowCloseConfirm(false)}
                disabled={closeBusy !== null}
                className="h-10 sm:h-auto"
              >
                Keep editing
              </Button>
              <Button
                variant="secondary"
                leadingIcon={RiDeleteBinLine}
                onClick={() => void discardAndClose()}
                loading={closeBusy === "discard"}
                disabled={closeBusy !== null}
                className="h-10 sm:h-auto"
              >
                Discard
              </Button>
              <Button
                leadingIcon={RiSaveLine}
                onClick={() => void saveAndClose()}
                loading={closeBusy === "save"}
                disabled={closeBusy !== null}
                className="h-10 sm:h-auto"
              >
                Save as draft
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
