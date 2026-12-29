import {
  loadAttachmentContents,
  prepareOutboundHtml,
  type ResolvedAttachment,
} from "./attachments";
import { ScheduledMessageRepository } from "../repositories/scheduledMessage";
import { GridFSFileStorage } from "../providers/gridfsFileStorage";
import { MessageRepository } from "../repositories/message";
import { Db, type Document } from "mongodb";
import { Agenda, type Job } from "agenda";
import { DraftRepository } from "../repositories/draft";
import { SendingService } from "./sending";
import { MongoBackend } from "@agendajs/mongo-backend";
import { AiService } from "./ai";

export interface BackgroundJobsDeps {
  db: Db;
  scheduledMessageRepository: ScheduledMessageRepository;
  messageRepository: MessageRepository;
  draftRepository: DraftRepository;
  sendingService: SendingService;
  aiService: AiService;
  fileStorage: GridFSFileStorage;
}

export const SEND_SCHEDULED_JOB = "send scheduled message";
export const CLASSIFY_THREADS_JOB = "classify pending threads";
export const CLEANUP_COMPOSER_FILES_JOB = "cleanup abandoned composer files";
export const RECOVER_SCHEDULED_JOB = "recover scheduled messages";

const MAX_SEND_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [30_000, 120_000];
const STALE_SENDING_MS = 10 * 60 * 1000;

export class BackgroundJobs {
  private readonly agenda: Agenda;
  private started = false;

  constructor(private readonly deps: BackgroundJobsDeps) {
    this.agenda = new Agenda({
      name: "postern",
      backend: new MongoBackend({
        mongo: deps.db,
        collection: "agendaJobs",
      }),
      processEvery: 1000,
      defaultConcurrency: 5,
      maxConcurrency: 20,
      defaultLockLifetime: 5 * 60 * 1000,
      removeOnComplete: true,
    });

    this.defineJobs();
  }

  private defineJobs(): void {
    this.agenda.define<{ scheduledId: string }>(
      SEND_SCHEDULED_JOB,
      async (job) => {
        await this.processScheduledMessage(job);
      },
      {
        concurrency: 10,
        lockLifetime: 5 * 60 * 1000,
        backoff: (ctx) =>
          ctx.attempt < MAX_SEND_ATTEMPTS
            ? RETRY_DELAYS_MS[
                Math.min(ctx.attempt - 1, RETRY_DELAYS_MS.length - 1)
              ]
            : null,
      },
    );

    this.agenda.define(CLASSIFY_THREADS_JOB, async () => {
      await this.deps.aiService.classifyPending(8).catch((err) => {
        console.error("AI classify job error:", err);
      });
    });

    this.agenda.define(CLEANUP_COMPOSER_FILES_JOB, async () => {
      await this.cleanupComposerFiles();
    });

    this.agenda.define(RECOVER_SCHEDULED_JOB, async () => {
      await this.recoverAndReschedule().catch((err) => {
        console.error("Scheduled message recovery job error:", err);
      });
    });
  }

  async start(): Promise<void> {
    if (this.started) return;
    await this.agenda.start();
    await this.recoverAndReschedule();

    await this.ensureEvery("30 seconds", CLASSIFY_THREADS_JOB);
    await this.ensureEvery("24 hours", CLEANUP_COMPOSER_FILES_JOB);
    await this.ensureEvery("1 minute", RECOVER_SCHEDULED_JOB);
    this.started = true;
  }

  private isDuplicateKeyError(err: unknown): boolean {
    if (typeof err !== "object" || err === null) return false;
    const code = (err as { code?: unknown }).code;
    return (
      code === 11000 ||
      /E11000/.test(String((err as { message?: unknown }).message ?? ""))
    );
  }

  private agendaJobs() {
    return this.deps.db.collection("agendaJobs");
  }

  private async findActiveScheduledJob(
    scheduledId: string,
  ): Promise<Document | null> {
    return this.agendaJobs().findOne({
      name: SEND_SCHEDULED_JOB,
      "data.scheduledId": scheduledId,
      nextRunAt: { $type: "date" },
    });
  }

  private async ensureEvery(interval: string, name: string): Promise<void> {
    try {
      await this.agenda.every(interval, name);
    } catch (err) {
      if (this.isDuplicateKeyError(err)) return;
      throw err;
    }
  }

  private async createScheduledJob(
    scheduledId: string,
    scheduledAt: Date,
  ): Promise<string> {
    const runAt =
      scheduledAt.getTime() <= Date.now() ? new Date() : scheduledAt;

    let jobId = "";
    try {
      const job = await this.agenda.schedule(runAt, SEND_SCHEDULED_JOB, {
        scheduledId,
      });
      jobId = job.attrs._id?.toString() ?? "";
    } catch (err) {
      if (!this.isDuplicateKeyError(err)) throw err;
      const existing = await this.findActiveScheduledJob(scheduledId);
      if (!existing) throw err;
      if (!existing.lockedAt) {
        await this.agendaJobs().updateOne(
          { _id: existing._id, lockedAt: null },
          { $set: { nextRunAt: runAt } },
        );
      }
      jobId = existing._id.toString();
    }

    if (jobId) {
      await this.deps.scheduledMessageRepository.setAgendaJobId(
        scheduledId,
        jobId,
      );
    }

    return jobId;
  }

  async ensureScheduledJob(
    scheduledId: string,
    scheduledAt: Date,
  ): Promise<string> {
    const existing = await this.findActiveScheduledJob(scheduledId);
    if (existing) {
      const runAt =
        scheduledAt.getTime() <= Date.now() ? new Date() : scheduledAt;
      const existingRunAt = new Date(existing.nextRunAt as Date);
      if (
        !existing.lockedAt &&
        Math.abs(existingRunAt.getTime() - runAt.getTime()) > 1000
      ) {
        await this.agendaJobs().updateOne(
          { _id: existing._id, lockedAt: null },
          { $set: { nextRunAt: runAt } },
        );
      }

      const jobId = existing._id.toString();
      await this.deps.scheduledMessageRepository.setAgendaJobId(
        scheduledId,
        jobId,
      );

      return jobId;
    }

    const jobId = await this.createScheduledJob(scheduledId, scheduledAt);
    await this.agendaJobs()
      .deleteMany({
        name: SEND_SCHEDULED_JOB,
        "data.scheduledId": scheduledId,
        nextRunAt: null,
        lockedAt: null,
      })
      .catch(() => {});

    return jobId;
  }

  async stop(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    await this.agenda.stop();
  }

  async recoverAndReschedule(): Promise<void> {
    const recovered =
      await this.deps.scheduledMessageRepository.resetStaleSending(
        new Date(Date.now() - STALE_SENDING_MS),
      );

    if (recovered > 0) {
      console.log(
        `Recovered ${recovered} stale scheduled message(s) for retry`,
      );
    }

    const pending = await this.deps.scheduledMessageRepository.findPending();
    for (const doc of pending) {
      try {
        await this.ensureScheduledJob(doc.id, doc.scheduledAt);
      } catch (err) {
        console.error(`Could not schedule message ${doc.id}:`, err);
      }
    }
  }

  async scheduleMessage(
    scheduledId: string,
    scheduledAt: Date,
  ): Promise<string> {
    await this.cancelScheduledMessage(scheduledId);
    return this.createScheduledJob(scheduledId, scheduledAt);
  }

  async cancelScheduledMessage(
    scheduledId: string,
    agendaJobId?: string,
  ): Promise<void> {
    if (agendaJobId) {
      await this.agenda.cancel({ id: agendaJobId });
    }

    await this.agenda.cancel({
      name: SEND_SCHEDULED_JOB,
      data: { scheduledId },
    });
  }

  async processScheduledMessage(
    job: Job<{ scheduledId: string }>,
  ): Promise<void> {
    const scheduledId = job.attrs.data?.scheduledId;
    if (!scheduledId) return;

    const existing =
      await this.deps.scheduledMessageRepository.findById(scheduledId);
    if (
      !existing ||
      existing.status === "cancelled" ||
      existing.status === "sent" ||
      existing.status === "failed"
    ) {
      return;
    }

    if (existing.status === "sending") {
      const cutoff = new Date(Date.now() - STALE_SENDING_MS);
      if (!existing.updatedAt || existing.updatedAt >= cutoff) return;

      const reset =
        await this.deps.scheduledMessageRepository.resetStaleSendingFor(
          scheduledId,
          cutoff,
        );

      if (!reset) return;
    }

    const claimed =
      await this.deps.scheduledMessageRepository.claim(scheduledId);
    if (!claimed) return;

    try {
      const storedItems = (claimed.attachments ??
        []) as unknown as ResolvedAttachment[];
      const attachments =
        storedItems.length > 0
          ? await loadAttachmentContents(
              this.deps.fileStorage,
              claimed.userId,
              storedItems,
            )
          : [];

      const outgoingHtml = prepareOutboundHtml(claimed.html, attachments);
      const result = await this.deps.sendingService.sendNewMessage(
        claimed.userId,
        {
          mailboxId: claimed.mailboxId,
          threadId: claimed.threadId,
          to: claimed.to,
          cc: claimed.cc,
          bcc: claimed.bcc,
          subject: claimed.subject,
          html: outgoingHtml,
          text: claimed.text,
          replyTo: claimed.replyTo,
          idempotencyKey: claimed.id,
          recordFailure: false,
          attachments: attachments.map((a) => ({
            id: a.fileId || a.id,
            filename: a.filename,
            contentType: a.contentType,
            size: a.size,
            content: a.content ?? "",
            contentId: a.contentId,
            isInline: a.isInline,
          })),
        },
      );

      await this.deps.scheduledMessageRepository.markSent(claimed.id, {
        messageId: result.messageId,
        resendEmailId: result.resendEmailId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Send failed";
      const attempt = (job.attrs.failCount ?? 0) + 1;
      if (attempt < MAX_SEND_ATTEMPTS) {
        await this.deps.scheduledMessageRepository.markRetry(
          claimed.id,
          message,
        );
      } else {
        await this.deps.scheduledMessageRepository.markFailed(
          claimed.id,
          message,
        );
      }

      throw err;
    }
  }

  async cleanupComposerFiles(): Promise<number> {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const oldFiles = await this.deps.fileStorage.findUploadsOlderThan(cutoff);
    if (oldFiles.length === 0) return 0;
    const drafts = await this.deps.draftRepository.find({
      "attachments.0": { $exists: true },
    });

    const scheduled = await this.deps.scheduledMessageRepository.find({
      "attachments.0": { $exists: true },
    });

    const draftRefs = new Set<string>();
    for (const d of drafts) {
      for (const a of d.attachments ?? []) {
        draftRefs.add(a.id);
      }
    }

    const scheduledRefs = new Set<string>();
    for (const s of scheduled) {
      for (const a of s.attachments ?? []) {
        scheduledRefs.add(a.fileId || a.id);
        scheduledRefs.add(a.id);
      }
    }

    let removed = 0;
    for (const file of oldFiles) {
      if (draftRefs.has(file.id) || scheduledRefs.has(file.id)) continue;
      const used = await this.deps.messageRepository.findByAttachmentFileId(
        file.id,
      );

      if (used) continue;
      await this.deps.fileStorage.deleteById(file.id);
      removed++;
    }

    return removed;
  }
}
