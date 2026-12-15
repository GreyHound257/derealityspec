import { beginLoading, endLoading } from "./loading";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "/api/v1";

export const BACKEND_ORIGIN = API_BASE_URL.startsWith("http")
  ? API_BASE_URL.replace(/\/api\/v1\/?$/, "")
  : "";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
}

function getCookieValue(name: string): string {
  if (typeof document === "undefined") return "";
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : "";
}

/**
 * Wrapper around native fetch with HTTP-only cookie JWT auth, CSRF double-submit header, timeout guard, and FormData support.
 */
export async function apiFetch(endpoint: string, options: ApiFetchOptions = {}) {
  const { timeoutMs = 30000, ...fetchOptions } = options;
  const isFormData =
    typeof FormData !== "undefined" && fetchOptions.body instanceof FormData;

  const method = (fetchOptions.method || "GET").toUpperCase();
  const headers: Record<string, string> = isFormData
    ? { ...(fetchOptions.headers as Record<string, string>) }
    : {
        "Content-Type": "application/json",
        ...(fetchOptions.headers as Record<string, string>),
      };

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = getCookieValue("csrf_token");
    if (csrf && !headers["X-CSRF-Token"] && !headers["x-csrf-token"]) {
      headers["X-CSRF-Token"] = csrf;
    }
  }

  const controller = new AbortController();
  const externalSignal = fetchOptions.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }
  const timer =
    timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

  let response: Response;
  beginLoading();
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...fetchOptions,
      signal: controller.signal,
      credentials: "include",
      headers,
    });
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    if (isAbort && !externalSignal?.aborted) {
      throw new ApiError(
        "Request timed out waiting for the backend server. It may still be waking up — please retry.",
        408
      );
    }
    throw new ApiError(
      "Cannot reach the backend API server. Verify your backend service is running and reachable.",
      0
    );
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
    endLoading();
  }

  if (!response.ok) {
    let errorMessage = "An error occurred";
    try {
      const errorData = await response.json();
      if (typeof errorData.detail === "string") {
        errorMessage = errorData.detail;
      } else if (Array.isArray(errorData.detail)) {
        errorMessage = errorData.detail
          .map((d: { msg?: string }) => d.msg)
          .join(", ");
      }
    } catch {
      errorMessage = response.statusText || errorMessage;
    }
    if (
      response.status === 401 &&
      typeof window !== "undefined" &&
      !endpoint.startsWith("/auth/login") &&
      !endpoint.startsWith("/auth/reset-password") &&
      !endpoint.startsWith("/auth/forgot-password")
    ) {
      window.dispatchEvent(
        new CustomEvent("drs:session-expired", { detail: { message: errorMessage } })
      );
    }
    throw new ApiError(errorMessage, response.status);
  }

  if (response.status !== 204) {
    return await response.json();
  }
  return null;
}
