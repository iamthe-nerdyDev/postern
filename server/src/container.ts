import {
  createLoginRateLimiter,
  type LoginRateLimiter,
} from "./services/rateLimiter";
import { PushSubscriptionRepository } from "./repositories/pushSubscription";
import { ScheduledMessageRepository } from "./repositories/scheduledMessage";
import { UnroutedEmailRepository } from "./repositories/unroutedEmail";
import { MailboxStateRepository } from "./repositories/mailboxState";
import { WebhookEventRepository } from "./repositories/webhookEvent";
import { ThreadStateRepository } from "./repositories/threadState";
import { AppSettingsRepository } from "./repositories/appSettings";
import { ResendEmailProvider } from "./providers/resendEmailProvider";
import { SignatureRepository } from "./repositories/signature";
import { AuditLogRepository } from "./repositories/auditLog";
import { GridFSFileStorage } from "./providers/gridfsFileStorage";
import { MailboxRepository } from "./repositories/mailbox";
import { MessageRepository } from "./repositories/message";
import { SessionRepository } from "./repositories/session";
import { PasskeyRepository } from "./repositories/passkey";
import { ContactRepository } from "./repositories/contact";
import { PermissionService } from "./services/permission";
import { IndexInitializer } from "./db/indexInitializer";
import { ReceivingService } from "./services/receiving";
import { ThreadRepository } from "./repositories/thread";
import { WebPushNotifier } from "./providers/webPushNotifier";
import { LabelRepository } from "./repositories/label";
import { DraftRepository } from "./repositories/draft";
import { MongoClient, Db } from "mongodb";
import { UserRepository } from "./repositories/user";
import { PasskeyService } from "./services/passkey";
import { FileRepository } from "./repositories/file";
import { BackgroundJobs } from "./services/scheduler";
import { SendingService } from "./services/sending";
import { AuthService } from "./services/auth";
import { PushService } from "./services/push";
import { AiService } from "./services/ai";
import { Config } from "./config";

export interface Container {
  db: Db;
  config: Config;
  client: MongoClient;
  userRepository: UserRepository;
  mailboxRepository: MailboxRepository;
  mailboxStateRepository: MailboxStateRepository;
  threadRepository: ThreadRepository;
  messageRepository: MessageRepository;
  threadStateRepository: ThreadStateRepository;
  unroutedEmailRepository: UnroutedEmailRepository;
  sessionRepository: SessionRepository;
  passkeyRepository: PasskeyRepository;
  pushSubscriptionRepository: PushSubscriptionRepository;
  auditLogRepository: AuditLogRepository;
  webhookEventRepository: WebhookEventRepository;
  signatureRepository: SignatureRepository;
  fileRepository: FileRepository;
  fileStorage: GridFSFileStorage;
  appSettingsRepository: AppSettingsRepository;
  scheduledMessageRepository: ScheduledMessageRepository;
  labelRepository: LabelRepository;
  contactRepository: ContactRepository;
  draftRepository: DraftRepository;
  authService: AuthService;
  loginRateLimiter: LoginRateLimiter;
  passkeyService: PasskeyService;
  permissionService: PermissionService;
  receivingService: ReceivingService;
  sendingService: SendingService;
  pushService: PushService;
  aiService: AiService;
  backgroundJobs: BackgroundJobs;
  emailProvider: ResendEmailProvider;
  pushNotifier: WebPushNotifier;
}

export async function buildContainer(config: Config): Promise<Container> {
  const client = new MongoClient(config.mongodbUri);
  await client.connect();

  const db = client.db(config.mongodbDb);

  await new IndexInitializer(db).ensure();

  const userRepository = new UserRepository(db);
  const mailboxRepository = new MailboxRepository(db);
  const mailboxStateRepository = new MailboxStateRepository(db);
  const threadRepository = new ThreadRepository(db);
  const messageRepository = new MessageRepository(db);
  const threadStateRepository = new ThreadStateRepository(db);
  const unroutedEmailRepository = new UnroutedEmailRepository(db);
  const sessionRepository = new SessionRepository(db);
  const passkeyRepository = new PasskeyRepository(db);
  const pushSubscriptionRepository = new PushSubscriptionRepository(db);
  const auditLogRepository = new AuditLogRepository(db);
  const webhookEventRepository = new WebhookEventRepository(db);
  const signatureRepository = new SignatureRepository(db);
  const fileRepository = new FileRepository(db);
  const fileStorage = new GridFSFileStorage(db);
  const appSettingsRepository = new AppSettingsRepository(db);
  const scheduledMessageRepository = new ScheduledMessageRepository(db);
  const labelRepository = new LabelRepository(db);
  const contactRepository = new ContactRepository(db);
  const draftRepository = new DraftRepository(db);

  const emailProvider = new ResendEmailProvider(config.resendApiKey);
  const pushNotifier = new WebPushNotifier(
    config.vapidPublicKey,
    config.vapidPrivateKey,
    config.vapidSubject,
  );

  const loginRateLimiter = createLoginRateLimiter(config.redisUrl);
  const authService = new AuthService({
    userRepository,
    sessionRepository,
    mailboxRepository,
    auditLogRepository,
    loginRateLimiter,
  });

  const passkeyService = new PasskeyService(
    config,
    passkeyRepository,
    userRepository,
    auditLogRepository,
    authService,
  );

  const permissionService = new PermissionService();

  const pushService = new PushService({
    pushNotifier,
    pushSubscriptionRepository,
    threadStateRepository,
    userRepository,
    mailboxRepository,
    mailboxStateRepository,
  });

  const receivingService = new ReceivingService({
    emailProvider,
    messageRepository,
    threadRepository,
    threadStateRepository,
    mailboxRepository,
    unroutedEmailRepository,
    auditLogRepository,
    pushService,
  });

  const sendingService = new SendingService({
    emailProvider,
    messageRepository,
    threadRepository,
    threadStateRepository,
    mailboxRepository,
    userRepository,
  });

  const aiService = new AiService(appSettingsRepository, threadRepository);
  const backgroundJobs = new BackgroundJobs({
    db,
    scheduledMessageRepository,
    messageRepository,
    draftRepository,
    sendingService,
    aiService,
    fileStorage,
  });

  return {
    config,
    client,
    db,
    userRepository,
    mailboxRepository,
    mailboxStateRepository,
    threadRepository,
    messageRepository,
    threadStateRepository,
    unroutedEmailRepository,
    sessionRepository,
    passkeyRepository,
    pushSubscriptionRepository,
    auditLogRepository,
    webhookEventRepository,
    signatureRepository,
    fileRepository,
    fileStorage,
    appSettingsRepository,
    scheduledMessageRepository,
    labelRepository,
    contactRepository,
    draftRepository,
    authService,
    loginRateLimiter,
    passkeyService,
    permissionService,
    receivingService,
    sendingService,
    pushService,
    aiService,
    backgroundJobs,
    emailProvider,
    pushNotifier,
  };
}

export async function closeContainer(container: Container): Promise<void> {
  await container.backgroundJobs.stop().catch(() => {});
  await container.loginRateLimiter.close().catch(() => {});
  await container.client.close();
}
