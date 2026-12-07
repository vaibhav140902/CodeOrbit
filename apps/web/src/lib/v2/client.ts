import { getFirebaseClientServices } from "@/lib/firebase/client";

const REF_STORAGE_KEY = "co_v2_ref_handle";

export function captureReferralFromWindow(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref")?.trim().toLowerCase() || "";
    if (/^[a-z0-9-]{3,30}$/.test(ref)) {
      window.sessionStorage.setItem(REF_STORAGE_KEY, ref);
      return ref;
    }
    const saved = window.sessionStorage.getItem(REF_STORAGE_KEY) || "";
    return /^[a-z0-9-]{3,30}$/.test(saved) ? saved : null;
  } catch {
    return null;
  }
}

export async function v2Request<T>(
  path: string,
  body?: unknown,
  options?: { githubToken?: string | null }
): Promise<T> {
  const services = await getFirebaseClientServices();
  const token = await services?.auth.currentUser?.getIdToken();
  const isForm = body instanceof FormData;
  const ghToken =
    options?.githubToken ||
    (typeof window !== "undefined" ? window.sessionStorage.getItem("co_v2_gh_token") : null);

  const response = await fetch(`/api/v2/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(ghToken ? { "X-GitHub-Token": ghToken } : {}),
      ...(!isForm && body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    cache: "no-store",
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((result as { message?: string }).message || "Request could not be completed.");
  }
  return result as T;
}
