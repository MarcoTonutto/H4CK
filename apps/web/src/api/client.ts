import type {
  AuthResponse,
  BankSummaryResponse,
  GlobalClock,
  LoginRequest,
  MarketStatusResponse,
  MeResponse,
  MemoryStatus,
  RegisterRequest,
  ServerHubStatusResponse,
  StoreStatusResponse,
  WorkStatusResponse,
} from "@h4ck/shared";

const API_BASE = import.meta.env.VITE_API_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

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

  return res.json() as Promise<T>;
}

export function fetchClock(): Promise<GlobalClock> {
  return request<GlobalClock>("/api/clock");
}

export function fetchMe(): Promise<MeResponse> {
  return request<MeResponse>("/api/auth/me");
}

export function register(body: RegisterRequest): Promise<AuthResponse> {
  return request<AuthResponse>("/api/auth/register", {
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

export function logout(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

export function fetchWorkStatus(): Promise<WorkStatusResponse> {
  return request<WorkStatusResponse>("/api/work");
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

export function fetchStore(): Promise<StoreStatusResponse> {
  return request<StoreStatusResponse>("/api/store");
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
}> {
  return request("/api/serverhub/buy-server", { method: "POST" });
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

export function stealDataHook(targetId?: string): Promise<{
  ok: boolean;
  deferred: boolean;
  message: string;
}> {
  return request("/api/h4ck/steal-data", {
    method: "POST",
    body: JSON.stringify({ targetId }),
  });
}

export function buyDataHook(body?: {
  listingId?: string;
  qty?: number;
}): Promise<{ ok: boolean; deferred: boolean; message: string }> {
  return request("/api/market/buy-data", {
    method: "POST",
    body: JSON.stringify(body ?? {}),
  });
}
