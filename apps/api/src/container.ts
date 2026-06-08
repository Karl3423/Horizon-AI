import type { Config } from '@horizon/shared-config';
import type { LoggerPort, ClockPort } from '@horizon/application';
import {
  CreateChatUseCase,
  CreateTaskUseCase,
  CancelTaskUseCase,
  DeleteChatUseCase,
  FinalizeUploadUseCase,
  GetFileUseCase,
  GetMessagesUseCase,
  GetTaskUseCase,
  InitUploadUseCase,
  ListChatsUseCase,
  ListFilesUseCase,
  ListTasksUseCase,
  LoginUseCase,
  LogoutUseCase,
  RefreshTokenUseCase,
  RegisterUserUseCase,
  RenameChatUseCase,
  SendMessageUseCase,
} from '@horizon/application';
import { Argon2PasswordHasher, JwtTokenService } from '@horizon/auth';
import {
  AuthPortAdapter,
  ChatPortAdapter,
  FilePortAdapter,
  MemoryPortAdapter,
  MessagePortAdapter,
  TaskPortAdapter,
  UserPortAdapter,
  createPrisma,
  disconnectPrisma,
} from '@horizon/database';
import type { PrismaClient } from '@horizon/database';
import {
  BullTaskQueueAdapter,
  QUEUE_NAMES,
  RedisEventBus,
  TaskLogStream,
  createQueue,
  disconnectAllRedis,
  getQueueRedis,
  getRedis,
} from '@horizon/queue';
import type { AgentTaskJobData } from '@horizon/queue';
import { S3FileStorage } from '@horizon/storage';
import { ModeRouter } from '@horizon/agents';
import { RedisLivePreviewRegistry, type LivePreviewRegistry } from '@horizon/sandbox';
import {
  AIRouter,
  OpenAIProvider,
  AnthropicProvider,
  MistralProvider,
  OllamaProvider,
} from '@horizon/ai-router';
import { createPinoLogger } from './logger.js';
import { AIRouterChatLLMAdapter } from './adapters/chat-llm.adapter.js';
import { ModeRouterAdapter } from './adapters/mode-router.adapter.js';

export interface Container {
  readonly config: Config;
  readonly logger: LoggerPort;
  readonly prisma: PrismaClient;
  readonly storage: S3FileStorage;
  readonly eventBus: RedisEventBus;
  readonly logStream: TaskLogStream;
  readonly useCases: {
    readonly register: RegisterUserUseCase;
    readonly login: LoginUseCase;
    readonly refresh: RefreshTokenUseCase;
    readonly logout: LogoutUseCase;
    readonly createChat: CreateChatUseCase;
    readonly listChats: ListChatsUseCase;
    readonly sendMessage: SendMessageUseCase;
    readonly getMessages: GetMessagesUseCase;
    readonly renameChat: RenameChatUseCase;
    readonly deleteChat: DeleteChatUseCase;
    readonly createTask: CreateTaskUseCase;
    readonly getTask: GetTaskUseCase;
    readonly listTasks: ListTasksUseCase;
    readonly cancelTask: CancelTaskUseCase;
    readonly initUpload: InitUploadUseCase;
    readonly finalizeUpload: FinalizeUploadUseCase;
    readonly listFiles: ListFilesUseCase;
    readonly getFile: GetFileUseCase;
  };
  readonly tokens: JwtTokenService;
  readonly memoryRepo: MemoryPortAdapter;
  readonly livePreviews: LivePreviewRegistry;
  readonly tasksPort: TaskPortAdapter;
  shutdown(): Promise<void>;
}

const defaultClock: ClockPort = {
  now: () => new Date(),
  nowMs: () => Date.now(),
};

export async function createContainer(config: Config): Promise<Container> {
  const logger = createPinoLogger({
    level: config.LOG_LEVEL,
    service: 'horizon-api',
    pretty: config.NODE_ENV !== 'production',
  });

  const prisma = createPrisma({ databaseUrl: config.DATABASE_URL });
  await prisma.$connect();

  const storage = new S3FileStorage({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    accessKey: config.S3_ACCESS_KEY,
    secretKey: config.S3_SECRET_KEY,
    bucket: config.S3_BUCKET,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
  });

  const pub = getRedis(config.REDIS_URL, config.REDIS_CACHE_DB);
  const sub = getRedis(config.REDIS_URL, config.REDIS_CACHE_DB, { lazyConnect: false }).duplicate();
  await sub.connect().catch(() => {});
  const eventBus = new RedisEventBus(pub, sub);
  const logStream = new TaskLogStream(getRedis(config.REDIS_URL, config.REDIS_CACHE_DB));
  const livePreviews = new RedisLivePreviewRegistry(
    getRedis(config.REDIS_URL, config.REDIS_CACHE_DB),
  );

  const queueRedis = getQueueRedis(config.REDIS_URL, config.REDIS_QUEUE_DB);
  const taskQueue = new BullTaskQueueAdapter(
    createQueue<AgentTaskJobData>(QUEUE_NAMES.agentTasks, queueRedis),
  );

  const users = new UserPortAdapter(prisma);
  const chats = new ChatPortAdapter(prisma);
  const messages = new MessagePortAdapter(prisma);
  const tasks = new TaskPortAdapter(prisma);
  const files = new FilePortAdapter(prisma);
  const memoryRepo = new MemoryPortAdapter(prisma);
  const auth = new AuthPortAdapter(prisma);

  const aiRouter = new AIRouter({
    providers: [
      new OpenAIProvider({ apiKey: config.OPENAI_API_KEY ?? '' }),
      new AnthropicProvider({ apiKey: config.ANTHROPIC_API_KEY ?? '' }),
      new MistralProvider({ apiKey: config.MISTRAL_API_KEY ?? '' }),
      new OllamaProvider({ host: config.OLLAMA_HOST ?? 'http://localhost:11434' }),
    ],
  });
  const modeRouter = new ModeRouterAdapter(new ModeRouter(aiRouter));
  const chatLLM = new AIRouterChatLLMAdapter(aiRouter);

  const hasher = new Argon2PasswordHasher();
  const tokens = new JwtTokenService({
    accessSecret: config.JWT_ACCESS_SECRET,
    refreshSecret: config.JWT_REFRESH_SECRET,
    accessTtlSec: config.JWT_ACCESS_TTL,
    refreshTtlSec: config.JWT_REFRESH_TTL,
    issuer: 'horizon-ai',
    audience: 'horizon-ai-clients',
  });

  return {
    config,
    logger,
    prisma,
    storage,
    eventBus,
    logStream,
    tokens,
    memoryRepo,
    livePreviews,
    tasksPort: tasks,
    useCases: {
      register: new RegisterUserUseCase(users, hasher, eventBus),
      login: new LoginUseCase(users, hasher, tokens, defaultClock, auth),
      refresh: new RefreshTokenUseCase(users, tokens, defaultClock, auth),
      logout: new LogoutUseCase(tokens, defaultClock, auth),
      createChat: new CreateChatUseCase(chats, eventBus),
      listChats: new ListChatsUseCase(chats),
      sendMessage: new SendMessageUseCase(
        chats,
        messages,
        tasks,
        taskQueue,
        eventBus,
        modeRouter,
        chatLLM,
      ),
      getMessages: new GetMessagesUseCase(chats, messages),
      renameChat: new RenameChatUseCase(chats),
      deleteChat: new DeleteChatUseCase(chats),
      createTask: new CreateTaskUseCase(tasks, taskQueue, eventBus),
      getTask: new GetTaskUseCase(tasks),
      listTasks: new ListTasksUseCase(tasks),
      cancelTask: new CancelTaskUseCase(tasks, taskQueue, eventBus),
      initUpload: new InitUploadUseCase(storage),
      finalizeUpload: new FinalizeUploadUseCase(storage, files, eventBus),
      listFiles: new ListFilesUseCase(files),
      getFile: new GetFileUseCase(files, storage),
    },
    async shutdown() {
      await prisma.$disconnect().catch(() => {});
      await disconnectAllRedis().catch(() => {});
      await disconnectPrisma().catch(() => {});
    },
  };
}
