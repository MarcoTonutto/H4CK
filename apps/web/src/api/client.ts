import type {
  AuthResponse,
  BankSummaryResponse,
  GlobalClock,
  LoginRequest,
  MeResponse,
  RegisterRequest,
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
