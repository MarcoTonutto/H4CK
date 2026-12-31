import type {
  ActivateAiAgentRequest,
  AdminAdjustMoneyRequest,
  AdminDeleteAccountRequest,
  AdminInviteCreatedResponse,
  AdminInviteListResponse,
  AdminMuteAccountRequest,
  AdminRenameNickRequest,
  AdminMuteRequest,
  AdminSetServerLevelsRequest,
  AdminSetServerLevelsResponse,
  AdminStockAdjustRequest,
  AdminUnmuteAccountRequest,
  AdminPlayerDetail,
  AdminPlayerListResponse,
  AdminReportListResponse,
  AdminReportStatus,
  AdminStatusResponse,
  AdminWarnRequest,
  AdminUnlockAppRequest,
  AiAgentView,
  AiAgentsStatusResponse,
  AiHelpersStatusResponse,
  CasynoSpinResponse,
  CasynoStatusResponse,
  AiHelperView,
  ActivateAiHelperRequest,
  ConfigureAiHelperRequest,
  AuthResponse,
  BankSummaryResponse,
  BitchHoldersResponse,
  BitchStatusResponse,
  ChatConversationSummary,
  ChatMessage,
  CompanyApplicationView,
  ConversationsResponse,
  EntrepeniourStatusResponse,
  FoundCompanyRequest,
  GlobalClock,
  GlobalNews23StatusResponse,
  CancelHackResponse,
  H4ckHistoryResponse,
  H4ckStatusResponse,
  H4ckTargetSearchResponse,
  HackJobView,
  HackTargetCategory,
  LoginRequest,
  MarketStatusResponse,
  MeResponse,
  MemoryStatus,
  MessagesResponse,
  MuteBlockRequest,
  NotificationsListResponse,
  OpenConversationRequest,
  OsNotification,
  OsStatusResponse,
  PlayerCompanyView,
  RegisterRequest,
  RegisterResponse,
  RegistrationModeResponse,
  ReportRequest,
  SearchProfilesResponse,
  ServerHubStatusResponse,
  FakeNewserStatusResponse,
  StartFakeNewserRequest,
  StartHackRequest,
  SaveHomeLayoutResponse,
  StoreStatusResponse,
  UpsertProfileRequest,
  PersonListResponse,
  ProfileSearchHit,
  UserFacesMeResponse,
  UserFacesProfile,
  PublicProfileView,
  WorkCompanyBoardResponse,
  WorkEmployerDeskResponse,
  WorkStatusResponse,
  GamberoDailyJobView,
  GamberoOnboardingStatus,
  MissionsStatusResponse,
  FigaStatusResponse,
  FigaStartRunResponse,
  FigaSubmitRunRequest,
  FigaSubmitRunResponse,
  StockAndTonicStatusResponse,
  StockListingDetailResponse,
  StockTradeResponse,
  StockDividendFrequency,
  StockListingView,
  AmarketStatusResponse,
  AmarketOpenPackResponse,
  AmarketListingView,
  AmarketBountyView,
  AmarketShopStatusResponse,
  MarketObjectListingView,
  DeadDropDonutStatusResponse,
  DeadDropDonutUpgradeId,
  MailStatusResponse,
  VirusStatusResponse,
  AntivirusStatusResponse,
  VirusDisguiseKind,
  SyndicateStatusResponse,
  SyndicateChatHistoryResponse,
  SyndicateChatMessage,
  CompanyChatHistoryResponse,
  CompanyChatMessage,
  CompanyChatStatusResponse,
  SyndicateGroupAttackView,
  SyndicateGroupAttackHackType,
  SyndicateGroupAttackTargetKind,
  SyndicateUpgradeId,
  SyndicateVaultLootShare,
  ReportReason,
} from "@h4ck/shared";

const API_BASE = import.meta.env.VITE_API_URL ?? "";

export function wsUrl(): string {
  if (API_BASE) {
    const base = API_BASE.replace(/^http/, "ws").replace(/\/$/, "");
    return `${base}/ws`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  // Fastify rejects empty bodies when Content-Type is application/json
  // (FST_ERR_CTP_EMPTY_JSON_BODY). Only set JSON content-type when sending a body.
  if (init?.body != null && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });

  if (res.status === 401 && path !== "/api/auth/login") {
    window.dispatchEvent(new Event("h4ck:session-revoked"));
  }

  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}

export function fetchClock(): Promise<GlobalClock> {
  return request<GlobalClock>("/api/clock");
}

export function fetchMe(): Promise<MeResponse> {
  return request<MeResponse>("/api/auth/me");
}

/** Interception bar (API field tracking) + police lock for shell chrome. */
export function fetchOsStatus(): Promise<OsStatusResponse> {
  return request<OsStatusResponse>("/api/os/status");
}

export function fetchRegistrationMode(): Promise<RegistrationModeResponse> {
  return request<RegistrationModeResponse>("/api/auth/registration");
}

export function register(body: RegisterRequest): Promise<RegisterResponse> {
  return request<RegisterResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function accountEmailAction(
  action:
    | "password/forgot"
    | "password/reset"
    | "email/resend"
    | "email/confirm",
  body: { email?: string; token?: string; password?: string },
): Promise<{ message: string }> {
  return request("/api/auth/" + action, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function login(body: LoginRequest): Promise<AuthResponse> {
  return request<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deleteMyAccount(body: {
  password: string;
  confirmPhrase: string;
}): Promise<{ ok: boolean }> {
  return request("/api/account/delete", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function dismissAlphaWelcome(): Promise<{ ok: boolean }> {
  return request("/api/account/welcome/dismiss", { method: "POST" });
}

export function logout(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

export function fetchWorkStatus(): Promise<WorkStatusResponse> {
  return request<WorkStatusResponse>("/api/work");
}

export function fetchWorkCompanyBoard(
  query = "",
): Promise<WorkCompanyBoardResponse> {
  const q = query.trim();
  const path =
    q.length > 0
      ? `/api/work/companies?q=${encodeURIComponent(q)}`
      : "/api/work/companies";
  return request<WorkCompanyBoardResponse>(path);
}

export function fetchWorkEmployerDesk(): Promise<WorkEmployerDeskResponse> {
  return request<WorkEmployerDeskResponse>("/api/work/employer");
}

export function takeJob(jobId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/api/work/take", {
    method: "POST",
    body: JSON.stringify({ jobId }),
  });
}

export function quitJob(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/api/work/quit", { method: "POST" });
}

export function fetchBank(): Promise<BankSummaryResponse> {
  return request<BankSummaryResponse>("/api/bank");
}

/** DEV-only grant (+DEV_MONEY_GRANT) — 404 when cheats are off / production */
export function topUpDevBank(): Promise<{
  ok: boolean;
  granted: number;
  bank: BankSummaryResponse;
}> {
  return request("/api/bank/dev/top-up", { method: "POST" });
}

export function fetchStore(): Promise<StoreStatusResponse> {
  return request<StoreStatusResponse>("/api/store");
}

export function saveHomeLayout(
  items: string[],
): Promise<SaveHomeLayoutResponse> {
  return request<SaveHomeLayoutResponse>("/api/store/home-layout", {
    method: "PUT",
    body: JSON.stringify({ items }),
  });
}

export function installApp(
  appId: string,
): Promise<{ ok: boolean; paid: number; balanceAfter: number }> {
  return request("/api/store/install", {
    method: "POST",
    body: JSON.stringify({ appId }),
  });
}

export function fetchServerHub(): Promise<ServerHubStatusResponse> {
  return request<ServerHubStatusResponse>("/api/serverhub");
}

export function buyServer(): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  memoryCap: number;
  axis: string;
  levelAfter: number;
}> {
  return request("/api/serverhub/buy-server", { method: "POST" });
}

export function upgradeServerAxis(
  axis: "memory" | "power" | "speed" | "security" | "loot",
): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  memoryCap: number;
  axis: string;
  levelAfter: number;
}> {
  return request("/api/serverhub/upgrade", {
    method: "POST",
    body: JSON.stringify({ axis }),
  });
}

export function createBackup(): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  memoryUsedSnapshot: number;
}> {
  return request("/api/serverhub/backup", { method: "POST" });
}

export function fetchMemory(): Promise<{
  memory: MemoryStatus;
  gameDayUtc: string;
}> {
  return request("/api/memory");
}

export function fetchMarket(): Promise<MarketStatusResponse> {
  return request<MarketStatusResponse>("/api/market");
}

export function setInventoryLock(body: {
  kind: "data" | "card" | "virus" | "pack" | "component" | "special";
  subjectKind?: MarketStatusResponse["listablePackets"][number]["subjectKind"];
  subjectId?: string;
  packetId?: string;
  cardId?: string;
  virusId?: string;
  packId?: string;
  componentId?: string;
  specialId?: string;
  locked: boolean;
}): Promise<{ ok: true; locked: boolean }> {
  return request("/api/market/lock", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function createMarketListing(body: {
  packetId?: string;
  subjectKind?: MarketStatusResponse["listablePackets"][number]["subjectKind"];
  subjectId?: string;
  qty?: number;
  price: number;
}): Promise<{ ok: boolean; listing: MarketStatusResponse["listings"][number] }> {
  return request("/api/market/list", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function cancelMarketListing(
  listingId: string,
): Promise<{ ok: boolean }> {
  return request("/api/market/cancel", {
    method: "POST",
    body: JSON.stringify({ listingId }),
  });
}

export function buyMarketListing(listingId: string): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  qty: number;
  packetId: string;
  message: string;
}> {
  return request("/api/market/buy-data", {
    method: "POST",
    body: JSON.stringify({ listingId }),
  });
}

export function stealDataHook(targetId?: string): Promise<{
  ok: boolean;
  deferred?: boolean;
  message?: string;
  jobId?: string;
  endsAt?: string;
}> {
  return request("/api/h4ck/steal-data", {
    method: "POST",
    body: JSON.stringify({ targetId }),
  });
}

export function fetchH4ck(): Promise<H4ckStatusResponse> {
  return request<H4ckStatusResponse>("/api/h4ck");
}

export function fetchH4ckHistory(opts?: {
  limit?: number;
  offset?: number;
  hackType?: string;
  status?: string;
  origin?: "manual" | "ai_agents";
  agentId?: string;
}): Promise<H4ckHistoryResponse> {
  const params = new URLSearchParams();
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  if (opts?.offset != null) params.set("offset", String(opts.offset));
  if (opts?.hackType) params.set("hackType", opts.hackType);
  if (opts?.status) params.set("status", opts.status);
  if (opts?.origin) params.set("origin", opts.origin);
  if (opts?.agentId) params.set("agentId", opts.agentId);
  const q = params.toString();
  return request<H4ckHistoryResponse>(
    `/api/h4ck/history${q ? `?${q}` : ""}`,
  );
}

export function searchH4ckTargets(opts: {
  kind: HackTargetCategory;
  q?: string;
  usableOnly?: boolean;
  limit?: number;
}): Promise<H4ckTargetSearchResponse> {
  const params = new URLSearchParams({ kind: opts.kind });
  if (opts.q != null && opts.q !== "") params.set("q", opts.q);
  if (opts.usableOnly) params.set("usableOnly", "1");
  if (opts.limit != null) params.set("limit", String(opts.limit));
  return request<H4ckTargetSearchResponse>(
    `/api/h4ck/targets?${params.toString()}`,
  );
}

export function startHack(
  body: StartHackRequest,
): Promise<{ ok: boolean; job: HackJobView }> {
  return request("/api/h4ck/start", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function cancelHack(jobId: string): Promise<CancelHackResponse> {
  return request("/api/h4ck/cancel", {
    method: "POST",
    body: JSON.stringify({ jobId }),
  });
}

export function fetchFakeNewser(): Promise<FakeNewserStatusResponse> {
  return request<FakeNewserStatusResponse>("/api/fakenewser");
}

export function startFakeNewser(
  body: StartFakeNewserRequest,
): Promise<{ ok: boolean; job: HackJobView }> {
  return request("/api/fakenewser/start", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function cancelFakeNewserJob(
  jobId: string,
): Promise<CancelHackResponse> {
  return request("/api/fakenewser/cancel", {
    method: "POST",
    body: JSON.stringify({ jobId }),
  });
}

export function sellPacketNpc(body: {
  packetId?: string;
  subjectKind?: MarketStatusResponse["listablePackets"][number]["subjectKind"];
  subjectId?: string;
  qty?: number;
}): Promise<{ ok: boolean; paid: number; balanceAfter: number; qty: number }> {
  return request("/api/market/sell-npc", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function sellPacketNpcBatch(body: {
  lines: Array<{
    subjectKind: MarketStatusResponse["listablePackets"][number]["subjectKind"];
    subjectId: string;
    qty: number;
    packetId?: string;
  }>;
}): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  qty: number;
  lines: Array<{
    subjectKind: MarketStatusResponse["listablePackets"][number]["subjectKind"];
    subjectId: string;
    subjectLabel: string;
    qty: number;
    paid: number;
  }>;
}> {
  return request("/api/market/sell-npc-batch", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function createMarketBounty(body: {
  subjectKind: "player" | "company" | "state";
  subjectId: string;
  qty: number;
  price: number;
}): Promise<{
  ok: boolean;
  bounty: MarketStatusResponse["bounties"][number];
}> {
  return request("/api/market/bounty", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function cancelMarketBounty(
  bountyId: string,
): Promise<{ ok: boolean }> {
  return request("/api/market/bounty/cancel", {
    method: "POST",
    body: JSON.stringify({ bountyId }),
  });
}

export function fillMarketBounty(
  bountyId: string,
  infectedPacketId?: string,
): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  qty: number;
  packetId: string;
}> {
  return request("/api/market/bounty/fill", {
    method: "POST",
    body: JSON.stringify({
      bountyId,
      ...(infectedPacketId ? { infectedPacketId } : {}),
    }),
  });
}

export function createMarketVirusBounty(body: {
  virusType: string;
  qty: number;
  price: number;
}): Promise<{
  ok: boolean;
  bounty: MarketStatusResponse["virusBounties"][number];
}> {
  return request("/api/market/virus-bounty", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function cancelMarketVirusBounty(
  bountyId: string,
): Promise<{ ok: boolean }> {
  return request("/api/market/virus-bounty/cancel", {
    method: "POST",
    body: JSON.stringify({ bountyId }),
  });
}

export function fillMarketVirusBounty(bountyId: string): Promise<{
  ok: boolean;
  paid: number;
  qty: number;
}> {
  return request("/api/market/virus-bounty/fill", {
    method: "POST",
    body: JSON.stringify({ bountyId }),
  });
}

export function forceCompleteHack(
  outcome?: "succeeded" | "failed",
  jobId?: string,
): Promise<{ ok: boolean; job: HackJobView }> {
  return request("/api/h4ck/dev/force-complete", {
    method: "POST",
    body: JSON.stringify({ outcome, jobId }),
  });
}

export function buyParallelThreads(): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  parallelThreadsLevel: number;
  manualHackSlotCap: number;
  nextParallelThreadsCost: number | null;
}> {
  return request("/api/h4ck/parallel-threads", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function startAiHook(agentId?: string): Promise<{
  ok: boolean;
  deferred: boolean;
  message: string;
}> {
  return request("/api/h4ck/start-ai", {
    method: "POST",
    body: JSON.stringify({ agentId }),
  });
}

export function fetchAiAgents(): Promise<AiAgentsStatusResponse> {
  return request<AiAgentsStatusResponse>("/api/ai-agents");
}

export function buyAiAgent(): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  agent: AiAgentView;
}> {
  return request("/api/ai-agents/buy", { method: "POST" });
}

export function activateAiAgent(
  body: ActivateAiAgentRequest,
): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  agent: AiAgentView;
}> {
  return request("/api/ai-agents/activate", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function upgradeAiAgentDataYield(
  agentId: string,
): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  agent: AiAgentView;
}> {
  return request("/api/ai-agents/upgrade", {
    method: "POST",
    body: JSON.stringify({ agentId }),
  });
}

export function stopAiAgent(
  agentId: string,
): Promise<{ ok: boolean; agent: AiAgentView }> {
  return request("/api/ai-agents/stop", {
    method: "POST",
    body: JSON.stringify({ agentId }),
  });
}

export function setAiAgentNotifications(
  agentId: string,
  enabled: boolean,
): Promise<{ ok: boolean; agent: AiAgentView }> {
  return request("/api/ai-agents/notifications", {
    method: "POST",
    body: JSON.stringify({ agentId, enabled }),
  });
}

export function fetchCasyno(): Promise<CasynoStatusResponse> {
  return request<CasynoStatusResponse>("/api/casyno");
}

export function spinCasyno(bet: number): Promise<CasynoSpinResponse> {
  return request<CasynoSpinResponse>("/api/casyno/spin", {
    method: "POST",
    body: JSON.stringify({ bet }),
  });
}

export function fetchAiHelpers(): Promise<AiHelpersStatusResponse> {
  return request<AiHelpersStatusResponse>("/api/ai-helpers");
}

export function searchAiHelperTargets(opts: {
  kind: HackTargetCategory;
  q?: string;
  limit?: number;
}): Promise<H4ckTargetSearchResponse> {
  const params = new URLSearchParams({ kind: opts.kind });
  if (opts.q != null && opts.q !== "") params.set("q", opts.q);
  if (opts.limit != null) params.set("limit", String(opts.limit));
  return request<H4ckTargetSearchResponse>(
    `/api/ai-helpers/targets?${params.toString()}`,
  );
}

export function buyAiHelper(): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  helper: AiHelperView;
}> {
  return request("/api/ai-helpers/buy", { method: "POST" });
}

export function configureAiHelper(
  body: ConfigureAiHelperRequest,
): Promise<{ ok: boolean; helper: AiHelperView }> {
  return request("/api/ai-helpers/configure", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function activateAiHelper(
  body: ActivateAiHelperRequest,
): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  helper: AiHelperView;
}> {
  return request("/api/ai-helpers/activate", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function stopAiHelper(
  helperId: string,
): Promise<{ ok: boolean; helper: AiHelperView }> {
  return request("/api/ai-helpers/stop", {
    method: "POST",
    body: JSON.stringify({ helperId }),
  });
}

export function upgradeAiHelperDataYield(
  helperId: string,
): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  helper: AiHelperView;
}> {
  return request("/api/ai-helpers/upgrade-yield", {
    method: "POST",
    body: JSON.stringify({ helperId }),
  });
}

export function upgradeAiHelperPause(
  helperId: string,
): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  helper: AiHelperView;
}> {
  return request("/api/ai-helpers/upgrade-pause", {
    method: "POST",
    body: JSON.stringify({ helperId }),
  });
}

export function fetchBitch(): Promise<BitchStatusResponse> {
  return request<BitchStatusResponse>("/api/bitch");
}

export function fetchBitchHolders(): Promise<BitchHoldersResponse> {
  return request<BitchHoldersResponse>("/api/bitch/holders");
}

export function setBitchScan(
  enabled: boolean,
): Promise<BitchStatusResponse> {
  return request<BitchStatusResponse>("/api/bitch/scan", {
    method: "POST",
    body: JSON.stringify({ enabled }),
  });
}

export function setBitchContinuousDelete(
  enabled: boolean,
  durationHours?: number,
): Promise<BitchStatusResponse> {
  return request<BitchStatusResponse>("/api/bitch/continuous-delete", {
    method: "POST",
    body: JSON.stringify(
      enabled ? { enabled, durationHours } : { enabled: false },
    ),
  });
}

export function upgradeBitchContinuousDelete(): Promise<BitchStatusResponse> {
  return request<BitchStatusResponse>("/api/bitch/continuous-delete/upgrade", {
    method: "POST",
  });
}

export function fetchDeadDropDonut(): Promise<DeadDropDonutStatusResponse> {
  return request<DeadDropDonutStatusResponse>("/api/deaddropdonut");
}

export function buyDeadDropDonutUpgrade(
  upgradeId: DeadDropDonutUpgradeId,
): Promise<DeadDropDonutStatusResponse & { ok: true; paid: number }> {
  return request("/api/deaddropdonut/upgrade", {
    method: "POST",
    body: JSON.stringify({ upgradeId }),
  });
}

export function quoteAiAgentRun(
  durationDays: number,
): Promise<{ durationDays: number; cost: number }> {
  return request(
    `/api/ai-agents/quote?durationDays=${encodeURIComponent(String(durationDays))}`,
  );
}

/** @deprecated Prefer buyMarketListing */
export function buyDataHook(body: {
  listingId: string;
}): Promise<{
  ok: boolean;
  paid: number;
  balanceAfter: number;
  qty: number;
  packetId: string;
  message: string;
}> {
  return buyMarketListing(body.listingId);
}

export function fetchUserFacesMe(): Promise<UserFacesMeResponse> {
  return request<UserFacesMeResponse>("/api/userfaces/me");
}

export function fetchShowcaseFeed(): Promise<{
  posts: import("@h4ck/shared").ShowcaseFeedPostView[];
}> {
  return request("/api/userfaces/showcase/feed");
}

export function fetchShowcaseChoices(): Promise<{
  choices: import("@h4ck/shared").ShowcaseInventoryChoice[];
}> {
  return request("/api/userfaces/showcase/choices");
}

export function addShowcaseItem(body: {
  kind: import("@h4ck/shared").ShowcaseItemKind;
  key: string;
}): Promise<{ item: import("@h4ck/shared").ShowcaseItemView }> {
  return request("/api/userfaces/showcase", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function removeShowcaseItem(id: string): Promise<{ ok: boolean }> {
  return request(`/api/userfaces/showcase/${id}`, { method: "DELETE" });
}

export function toggleShowcaseHeart(postId: string): Promise<{
  hearted: boolean;
  heartCount: number;
}> {
  return request("/api/userfaces/showcase/heart", {
    method: "POST",
    body: JSON.stringify({ postId }),
  });
}

export function fetchGamberoOnboarding(): Promise<{
  onboarding: GamberoOnboardingStatus | null;
  daily: GamberoDailyJobView | null;
}> {
  return request("/api/gambero/onboarding");
}

export function fetchMissions(): Promise<MissionsStatusResponse> {
  return request("/api/missions");
}

export function upsertUserFacesProfile(
  body: UpsertProfileRequest,
): Promise<{ profile: UserFacesProfile }> {
  return request("/api/userfaces/me", {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function fetchUserFacesAvatarGallery(): Promise<
  import("@h4ck/shared").AvatarGalleryResponse
> {
  return request("/api/userfaces/avatars");
}

export function searchUserFaces(q: string): Promise<SearchProfilesResponse> {
  return request<SearchProfilesResponse>(
    `/api/userfaces/search?q=${encodeURIComponent(q)}`,
  );
}

export function fetchUserFacesProfile(
  nick: string,
): Promise<{ profile: PublicProfileView }> {
  return request(`/api/userfaces/profile/${encodeURIComponent(nick)}`);
}

export function startUserFacesSpy(
  nick: string,
): Promise<{ job: import("@h4ck/shared").HackJobView }> {
  return request("/api/userfaces/spy", {
    method: "POST",
    body: JSON.stringify({ nick }),
  });
}

export function fetchConversations(): Promise<ConversationsResponse> {
  return request<ConversationsResponse>("/api/userfaces/conversations");
}

export function openConversation(
  nick: string,
): Promise<{ conversation: ChatConversationSummary }> {
  const body: OpenConversationRequest = { nick };
  return request("/api/userfaces/conversations", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchUserFacesMessages(
  conversationId: string,
  before?: string,
): Promise<MessagesResponse> {
  const qs = before ? `?before=${encodeURIComponent(before)}` : "";
  return request(
    `/api/userfaces/conversations/${conversationId}/messages${qs}`,
  );
}

export function sendChatMessageHttp(
  conversationId: string,
  body: string,
): Promise<{ message: ChatMessage }> {
  return request(`/api/userfaces/conversations/${conversationId}/messages`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export function fetchUserFacesFriends(): Promise<PersonListResponse> {
  return request<PersonListResponse>("/api/userfaces/friends");
}

export function addUserFacesFriend(
  nick: string,
): Promise<{ ok: boolean; entry: ProfileSearchHit }> {
  return request("/api/userfaces/friends", {
    method: "POST",
    body: JSON.stringify({ nick }),
  });
}

export function removeUserFacesFriend(nick: string): Promise<{ ok: boolean }> {
  return request(`/api/userfaces/friends/${encodeURIComponent(nick)}`, {
    method: "DELETE",
  });
}

export function fetchUserFacesTargets(): Promise<PersonListResponse> {
  return request<PersonListResponse>("/api/userfaces/targets");
}

export function addUserFacesTarget(
  nick: string,
): Promise<{ ok: boolean; entry: ProfileSearchHit }> {
  return request("/api/userfaces/targets", {
    method: "POST",
    body: JSON.stringify({ nick }),
  });
}

export function removeUserFacesTarget(nick: string): Promise<{ ok: boolean }> {
  return request(`/api/userfaces/targets/${encodeURIComponent(nick)}`, {
    method: "DELETE",
  });
}

export function muteNick(nick: string): Promise<{ ok: boolean }> {
  const body: MuteBlockRequest = { nick };
  return request("/api/userfaces/mute", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function unmuteNick(nick: string): Promise<{ ok: boolean }> {
  return request(`/api/userfaces/mute/${encodeURIComponent(nick)}`, {
    method: "DELETE",
  });
}

export function blockNick(nick: string): Promise<{ ok: boolean }> {
  const body: MuteBlockRequest = { nick };
  return request("/api/userfaces/block", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function unblockNick(nick: string): Promise<{ ok: boolean }> {
  return request(`/api/userfaces/block/${encodeURIComponent(nick)}`, {
    method: "DELETE",
  });
}

export function reportNick(
  body: ReportRequest,
): Promise<{ ok: boolean; reportId: string }> {
  return request("/api/userfaces/report", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchNotifications(
  limit = 40,
  channel: "alerts" | "messages" | "all" = "all",
): Promise<NotificationsListResponse> {
  const params = new URLSearchParams({
    limit: String(limit),
    channel,
  });
  return request<NotificationsListResponse>(`/api/notifications?${params}`);
}

export function markNotificationRead(
  id: string,
): Promise<{ notification: OsNotification }> {
  return request(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: "POST",
  });
}

export function markAllNotificationsRead(
  channel: "alerts" | "messages" | "all" = "all",
): Promise<{
  unreadCount: number;
  unreadAlerts: number;
  unreadMessages: number;
}> {
  return request("/api/notifications/read-all", {
    method: "POST",
    body: JSON.stringify({ channel }),
  });
}

export function fetchEntrepeniour(): Promise<EntrepeniourStatusResponse> {
  return request<EntrepeniourStatusResponse>("/api/entrepeniour");
}

export function foundCompany(
  body: FoundCompanyRequest,
): Promise<{ ok: boolean; company: PlayerCompanyView }> {
  return request("/api/entrepeniour/found", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function setCompanyEmployeeSalary(body: {
  accountId: string;
  dailySalary: number;
}): Promise<{ ok: boolean; company: PlayerCompanyView }> {
  return request("/api/entrepeniour/salary", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function investInCompany(body: {
  amount: number;
}): Promise<{ ok: boolean; company: PlayerCompanyView }> {
  return request("/api/entrepeniour/invest", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function openCompanySeat(body: {
  nationId: string;
}): Promise<{ ok: boolean; company: PlayerCompanyView }> {
  return request("/api/entrepeniour/seats", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function closeCompanySeat(body: {
  seatId: string;
}): Promise<{ ok: boolean; company: PlayerCompanyView }> {
  return request("/api/entrepeniour/seats/close", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function moveCompanyHq(body: {
  seatId: string;
}): Promise<{ ok: boolean; company: PlayerCompanyView }> {
  return request("/api/entrepeniour/hq", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fireCompanyEmployee(body: {
  accountId: string;
}): Promise<{ ok: boolean; company: PlayerCompanyView }> {
  return request("/api/entrepeniour/fire", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function applyToCompany(body: {
  companyId: string;
}): Promise<{ application: CompanyApplicationView }> {
  return request("/api/entrepeniour/apply", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function acceptCompanyApplication(body: {
  applicationId: string;
}): Promise<{ ok: boolean; company: PlayerCompanyView }> {
  return request("/api/entrepeniour/applications/accept", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function rejectCompanyApplication(body: {
  applicationId: string;
}): Promise<{ ok: boolean }> {
  return request("/api/entrepeniour/applications/reject", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function leaveCompany(): Promise<{ ok: boolean }> {
  return request("/api/entrepeniour/leave", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function goPublicCompany(): Promise<{
  ok: boolean;
  listing: StockListingView;
}> {
  return request("/api/entrepeniour/go-public", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function setCompanyStockDividend(body: {
  perShare: number;
  frequency: StockDividendFrequency;
}): Promise<{ ok: boolean; listing: StockListingView }> {
  return request("/api/entrepeniour/stock/dividend", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function payCompanyManualDividend(body: {
  perShare: number;
}): Promise<{
  ok: boolean;
  paid: boolean;
  totalPaid: number;
  listing: StockListingView;
}> {
  return request("/api/entrepeniour/stock/dividend/manual", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchStockAndTonic(): Promise<StockAndTonicStatusResponse> {
  return request<StockAndTonicStatusResponse>("/api/stockandtonic");
}

export function fetchStockListing(
  listingId: string,
): Promise<StockListingDetailResponse> {
  return request<StockListingDetailResponse>(
    `/api/stockandtonic/listings/${listingId}`,
  );
}

export function buyStockShares(body: {
  listingId: string;
  qty: number;
}): Promise<StockTradeResponse> {
  return request("/api/stockandtonic/buy", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function sellStockShares(body: {
  listingId: string;
  qty: number;
}): Promise<StockTradeResponse> {
  return request("/api/stockandtonic/sell", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchGlobalNews23(): Promise<GlobalNews23StatusResponse> {
  return request<GlobalNews23StatusResponse>("/api/globalnews23");
}

export function fetchFiga(): Promise<FigaStatusResponse> {
  return request<FigaStatusResponse>("/api/figa");
}

export function markFigaTutorialSeen(): Promise<{ ok: boolean }> {
  return request("/api/figa/tutorial-seen", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function startFigaRun(): Promise<FigaStartRunResponse> {
  return request<FigaStartRunResponse>("/api/figa/start", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function submitFigaRun(
  body: FigaSubmitRunRequest,
): Promise<FigaSubmitRunResponse> {
  return request<FigaSubmitRunResponse>("/api/figa/submit", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function adminFetchStatus(): Promise<AdminStatusResponse> {
  return request<AdminStatusResponse>("/api/admin/status");
}

export function adminFetchPlayers(
  q = "",
  opts?: {
    limit?: number;
    offset?: number;
    sort?: string;
    order?: string;
  },
): Promise<AdminPlayerListResponse> {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  if (opts?.offset != null) params.set("offset", String(opts.offset));
  if (opts?.sort) params.set("sort", opts.sort);
  if (opts?.order) params.set("order", opts.order);
  const suffix = params.toString() ? `?${params}` : "";
  return request<AdminPlayerListResponse>(`/api/admin/players${suffix}`);
}

export function adminFetchPlayer(
  accountId: string,
): Promise<AdminPlayerDetail> {
  return request<AdminPlayerDetail>(
    `/api/admin/players/${encodeURIComponent(accountId)}`,
  );
}

export function adminAdjustMoney(
  accountId: string,
  body: AdminAdjustMoneyRequest,
): Promise<{ ok: boolean; balanceAfter: number }> {
  return request(`/api/admin/players/${encodeURIComponent(accountId)}/money`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function adminUnlockApp(
  accountId: string,
  body: AdminUnlockAppRequest,
): Promise<{ ok: boolean; appId: string }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/unlock-app`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export function adminMutePlayer(
  accountId: string,
  body: AdminMuteAccountRequest,
): Promise<{ ok: boolean; mutedUntil: string }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/mute`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function adminRenamePlayer(
  accountId: string,
  body: AdminRenameNickRequest,
): Promise<{ ok: boolean; nick: string }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/rename`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function adminSetServerLevels(
  accountId: string,
  body: AdminSetServerLevelsRequest,
): Promise<AdminSetServerLevelsResponse> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/server-levels`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function adminSetPlayerBotEnabled(
  accountId: string,
  enabled: boolean,
): Promise<{ ok: boolean; enabled: boolean }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/bot-enabled`,
    { method: "POST", body: JSON.stringify({ enabled }) },
  );
}

export function adminUnmutePlayer(
  accountId: string,
  body: AdminUnmuteAccountRequest,
): Promise<{ ok: boolean }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/unmute`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function adminStockGrant(
  accountId: string,
  body: AdminStockAdjustRequest,
): Promise<{
  ok: boolean;
  listingId: string;
  companyName: string;
  qty: number;
  price: number;
  sharesAfter: number;
  avgCostAfter: number;
  bankInventoryAfter: number;
}> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/stock/grant`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function adminStockRevoke(
  accountId: string,
  body: AdminStockAdjustRequest,
): Promise<{
  ok: boolean;
  listingId: string;
  companyName: string;
  qty: number;
  price: number;
  sharesAfter: number;
  avgCostAfter: number;
  bankInventoryAfter: number;
}> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/stock/revoke`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function adminBlockPlayer(
  accountId: string,
): Promise<{ ok: boolean; sessionsClosed: number }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/block`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function adminUnblockPlayer(
  accountId: string,
): Promise<{ ok: boolean }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/unblock`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function adminDeletePlayer(
  accountId: string,
  body: AdminDeleteAccountRequest,
): Promise<{ ok: boolean }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/delete`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export function adminSyndicateKick(
  accountId: string,
): Promise<{ ok: true; syndicateId: string }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/syndicate/kick`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function adminSyndicateDissolve(
  accountId: string,
): Promise<{ ok: true; syndicateId: string }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/syndicate/dissolve`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function adminSyndicatePurgeChat(
  accountId: string,
): Promise<{ ok: true; deleted: number }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/syndicate/purge-chat`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function adminSyndicateMute(
  accountId: string,
): Promise<{ ok: true; mutedUntil: string }> {
  return request(
    `/api/admin/players/${encodeURIComponent(accountId)}/syndicate/mute`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function adminDeleteSyndicateChatMessage(
  messageId: string,
): Promise<{ ok: true }> {
  return request("/api/admin/syndicate/chat/delete", {
    method: "POST",
    body: JSON.stringify({ messageId }),
  });
}

export function adminFetchInvites(): Promise<AdminInviteListResponse> {
  return request<AdminInviteListResponse>("/api/admin/invites");
}

export function adminCreateInvite(): Promise<AdminInviteCreatedResponse> {
  return request<AdminInviteCreatedResponse>("/api/admin/invites", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function adminRevokeInvite(
  inviteId: string,
): Promise<{ id: string; status: string }> {
  return request(`/api/admin/invites/${encodeURIComponent(inviteId)}/revoke`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function adminFetchReports(
  status: AdminReportStatus | "all" = "pending",
): Promise<AdminReportListResponse> {
  const params = new URLSearchParams();
  params.set("status", status);
  return request<AdminReportListResponse>(`/api/admin/reports?${params}`);
}

export function adminIgnoreReport(
  reportId: string,
): Promise<{ ok: true }> {
  return request(`/api/admin/reports/${encodeURIComponent(reportId)}/ignore`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function adminWarnFromReport(
  reportId: string,
  body: AdminWarnRequest = {},
): Promise<{ ok: true }> {
  return request(`/api/admin/reports/${encodeURIComponent(reportId)}/warn`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function adminMuteFromReport(
  reportId: string,
  body: AdminMuteRequest,
): Promise<{ ok: true; mutedUntil: string }> {
  return request(`/api/admin/reports/${encodeURIComponent(reportId)}/mute`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function adminBlockFromReport(
  reportId: string,
): Promise<{ ok: true; sessionsClosed: number }> {
  return request(`/api/admin/reports/${encodeURIComponent(reportId)}/block`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function fetchAmarket(): Promise<AmarketStatusResponse> {
  return request<AmarketStatusResponse>("/api/amarket");
}

export function fetchAmarketShop(): Promise<AmarketShopStatusResponse> {
  return request<AmarketShopStatusResponse>("/api/amarket/shop");
}

export function buyAmarketShopSku(
  sku: string,
): Promise<AmarketShopStatusResponse> {
  return request<AmarketShopStatusResponse>("/api/amarket/shop/buy", {
    method: "POST",
    body: JSON.stringify({ sku }),
  });
}

export function openAmarketPack(
  packId: string,
): Promise<AmarketOpenPackResponse> {
  return request<AmarketOpenPackResponse>("/api/amarket/pack", {
    method: "POST",
    body: JSON.stringify({ packId }),
  });
}

export function createObjectListing(body: {
  objectKind: "pack" | "component" | "special";
  objectId: string;
  price: number;
}): Promise<MarketObjectListingView> {
  return request("/api/amarket/object/list", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function cancelObjectListing(
  listingId: string,
): Promise<{ ok: boolean }> {
  return request("/api/amarket/object/cancel", {
    method: "POST",
    body: JSON.stringify({ listingId }),
  });
}

export function buyObjectListing(
  listingId: string,
): Promise<AmarketStatusResponse> {
  return request<AmarketStatusResponse>("/api/amarket/object/buy", {
    method: "POST",
    body: JSON.stringify({ listingId }),
  });
}

export function buyAmarketStoreOffer(
  cardId: string,
): Promise<AmarketStatusResponse> {
  return request<AmarketStatusResponse>("/api/amarket/store/buy", {
    method: "POST",
    body: JSON.stringify({ cardId }),
  });
}

export function createAmarketListing(body: {
  cardId: string;
  qty: number;
  price: number;
  infectedCardId?: string;
}): Promise<AmarketListingView> {
  return request<AmarketListingView>("/api/amarket/list", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function cancelAmarketListing(listingId: string): Promise<{ ok: boolean }> {
  return request("/api/amarket/cancel", {
    method: "POST",
    body: JSON.stringify({ listingId }),
  });
}

export function buyAmarketListing(
  listingId: string,
): Promise<AmarketStatusResponse> {
  return request<AmarketStatusResponse>("/api/amarket/buy", {
    method: "POST",
    body: JSON.stringify({ listingId }),
  });
}

export function createAmarketBounty(body: {
  cardId: string;
  qty: number;
  price: number;
}): Promise<AmarketBountyView> {
  return request<AmarketBountyView>("/api/amarket/bounty", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function cancelAmarketBounty(bountyId: string): Promise<{ ok: boolean }> {
  return request("/api/amarket/bounty/cancel", {
    method: "POST",
    body: JSON.stringify({ bountyId }),
  });
}

export function fillAmarketBounty(
  bountyId: string,
  infectedCardId?: string,
): Promise<AmarketStatusResponse> {
  return request<AmarketStatusResponse>("/api/amarket/bounty/fill", {
    method: "POST",
    body: JSON.stringify({
      bountyId,
      ...(infectedCardId ? { infectedCardId } : {}),
    }),
  });
}

export function fetchSyndicate(): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate");
}

export function createSyndicate(
  name: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/create", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function searchSyndicates(
  q: string,
): Promise<{ results: Array<{ id: string; name: string; memberCount: number }> }> {
  return request(
    `/api/syndicate/search?q=${encodeURIComponent(q)}`,
  );
}

export function requestSyndicateJoin(
  syndicateId: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/join-request", {
    method: "POST",
    body: JSON.stringify({ syndicateId }),
  });
}

export function cancelSyndicateJoinRequest(
  requestId: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/join-request/cancel", {
    method: "POST",
    body: JSON.stringify({ requestId }),
  });
}

export function acceptSyndicateJoinRequest(
  requestId: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/join-request/accept", {
    method: "POST",
    body: JSON.stringify({ requestId }),
  });
}

export function declineSyndicateJoinRequest(
  requestId: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>(
    "/api/syndicate/join-request/decline",
    {
      method: "POST",
      body: JSON.stringify({ requestId }),
    },
  );
}

export function inviteToSyndicate(
  nick: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/invite", {
    method: "POST",
    body: JSON.stringify({ nick }),
  });
}

export function acceptSyndicateInvite(
  inviteId: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/invite/accept", {
    method: "POST",
    body: JSON.stringify({ inviteId }),
  });
}

export function declineSyndicateInvite(
  inviteId: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/invite/decline", {
    method: "POST",
    body: JSON.stringify({ inviteId }),
  });
}

export function leaveSyndicate(): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/leave", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function kickSyndicateMember(
  accountId: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/kick", {
    method: "POST",
    body: JSON.stringify({ accountId }),
  });
}

export function setSyndicateVice(
  accountId: string | null,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/vice", {
    method: "POST",
    body: JSON.stringify({ accountId }),
  });
}

export function transferSyndicateLeadership(
  accountId: string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/transfer", {
    method: "POST",
    body: JSON.stringify({ accountId }),
  });
}

export function dissolveSyndicate(): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/dissolve", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function depositToSyndicateVault(
  amount: number,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/deposit", {
    method: "POST",
    body: JSON.stringify({ amount }),
  });
}

export function setSyndicateVaultLootShare(
  vaultLootSharePct: SyndicateVaultLootShare,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/loot-share", {
    method: "POST",
    body: JSON.stringify({ vaultLootSharePct }),
  });
}

export function fetchSyndicateAttacks(): Promise<{
  attacks: SyndicateGroupAttackView[];
}> {
  return request("/api/syndicate/attacks");
}

export function createSyndicateAttack(body: {
  targetKind: SyndicateGroupAttackTargetKind;
  targetId: string;
  hackType: SyndicateGroupAttackHackType;
}): Promise<SyndicateGroupAttackView> {
  return request("/api/syndicate/attacks", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function joinSyndicateAttack(
  attackId: string,
): Promise<SyndicateGroupAttackView> {
  return request("/api/syndicate/attacks/join", {
    method: "POST",
    body: JSON.stringify({ attackId }),
  });
}

export function leaveSyndicateAttack(
  attackId: string,
): Promise<SyndicateGroupAttackView> {
  return request("/api/syndicate/attacks/leave", {
    method: "POST",
    body: JSON.stringify({ attackId }),
  });
}

export function cancelSyndicateAttack(
  attackId: string,
): Promise<SyndicateGroupAttackView> {
  return request("/api/syndicate/attacks/cancel", {
    method: "POST",
    body: JSON.stringify({ attackId }),
  });
}

export function buySyndicateUpgrade(
  upgradeId: SyndicateUpgradeId | string,
): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/upgrade", {
    method: "POST",
    body: JSON.stringify({ upgradeId }),
  });
}

export function sellSyndicateInventory(body: {
  subjectKind: "npc" | "player" | "company" | "state";
  subjectId: string;
  qty: number;
}): Promise<SyndicateStatusResponse> {
  return request<SyndicateStatusResponse>("/api/syndicate/inventory/sell", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchSyndicateChat(opts?: {
  before?: string;
  limit?: number;
}): Promise<SyndicateChatHistoryResponse> {
  const params = new URLSearchParams();
  if (opts?.before) params.set("before", opts.before);
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  const q = params.toString();
  return request<SyndicateChatHistoryResponse>(
    `/api/syndicate/chat${q ? `?${q}` : ""}`,
  );
}

export function sendSyndicateChat(
  body: string,
): Promise<{ message: SyndicateChatMessage }> {
  return request("/api/syndicate/chat", {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export function markSyndicateChatRead(): Promise<{ ok: boolean }> {
  return request("/api/syndicate/chat/read", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function muteSyndicateChatMember(
  accountId: string,
): Promise<SyndicateChatHistoryResponse> {
  return request("/api/syndicate/chat/mute", {
    method: "POST",
    body: JSON.stringify({ accountId }),
  });
}

export function unmuteSyndicateChatMember(
  accountId: string,
): Promise<SyndicateChatHistoryResponse> {
  return request("/api/syndicate/chat/unmute", {
    method: "POST",
    body: JSON.stringify({ accountId }),
  });
}

export function reportSyndicateChatMessage(body: {
  messageId: string;
  reason: ReportReason;
  note?: string;
}): Promise<{ id: string }> {
  return request("/api/syndicate/chat/report", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchCompanyChatStatus(): Promise<CompanyChatStatusResponse> {
  return request("/api/company/chat/status");
}

export function fetchCompanyChat(opts?: {
  before?: string;
  limit?: number;
}): Promise<CompanyChatHistoryResponse> {
  const params = new URLSearchParams();
  if (opts?.before) params.set("before", opts.before);
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  const q = params.toString();
  return request<CompanyChatHistoryResponse>(
    `/api/company/chat${q ? `?${q}` : ""}`,
  );
}

export function sendCompanyChat(
  body: string,
): Promise<{ message: CompanyChatMessage }> {
  return request("/api/company/chat", {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export function markCompanyChatRead(): Promise<{ ok: boolean }> {
  return request("/api/company/chat/read", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function fetchMail(): Promise<MailStatusResponse> {
  return request<MailStatusResponse>("/api/mail");
}

export function sendMail(body: {
  toNick: string;
  title: string;
  body?: string;
  money?: number;
  packetId?: string | null;
  dataSubjectKind?: "npc" | "player" | "company" | "state" | null;
  dataSubjectId?: string | null;
  dataQty?: number;
  cardId?: string | null;
  cardQty?: number;
  infectedCardId?: string | null;
  virusId?: string | null;
  packId?: string | null;
  componentId?: string | null;
  specialId?: string | null;
}): Promise<MailStatusResponse> {
  return request<MailStatusResponse>("/api/mail/send", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function markMailRead(messageId: string): Promise<MailStatusResponse> {
  return request<MailStatusResponse>("/api/mail/read", {
    method: "POST",
    body: JSON.stringify({ messageId }),
  });
}

export function downloadMailAttachments(
  messageId: string,
): Promise<MailStatusResponse> {
  return request<MailStatusResponse>("/api/mail/download", {
    method: "POST",
    body: JSON.stringify({ messageId }),
  });
}

export function fetchVirus(): Promise<VirusStatusResponse> {
  return request<VirusStatusResponse>("/api/virus");
}

export function craftVirus(
  virusType: string,
  data: Array<{
    subjectKind: "npc" | "player" | "company" | "state";
    subjectId: string;
    qty: number;
  }>,
): Promise<VirusStatusResponse> {
  return request<VirusStatusResponse>("/api/virus/craft", {
    method: "POST",
    body: JSON.stringify({ virusType, data }),
  });
}

export function camouflageVirus(body: {
  virusId: string;
  disguiseKind: VirusDisguiseKind;
  cardId?: string | null;
  packetId?: string | null;
  dataQty?: number;
  cardQty?: number;
  packId?: string | null;
  componentId?: string | null;
  specialId?: string | null;
}): Promise<VirusStatusResponse> {
  return request<VirusStatusResponse>("/api/virus/camouflage", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function listVirusOnAmarket(
  virusId: string,
  price: number,
): Promise<VirusStatusResponse> {
  return request<VirusStatusResponse>("/api/virus/list-amarket", {
    method: "POST",
    body: JSON.stringify({ virusId, price }),
  });
}

export function listVirusOnMarket(
  virusId: string,
  price: number,
): Promise<VirusStatusResponse> {
  return request<VirusStatusResponse>("/api/virus/list-market", {
    method: "POST",
    body: JSON.stringify({ virusId, price }),
  });
}

export function fetchAntivirus(): Promise<AntivirusStatusResponse> {
  return request<AntivirusStatusResponse>("/api/antivirus");
}

export function startAntivirusScan(): Promise<AntivirusStatusResponse> {
  return request<AntivirusStatusResponse>("/api/antivirus/scan", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function removeAntivirusInfection(
  infectionId: string,
): Promise<AntivirusStatusResponse> {
  return request<AntivirusStatusResponse>("/api/antivirus/remove", {
    method: "POST",
    body: JSON.stringify({ infectionId }),
  });
}
