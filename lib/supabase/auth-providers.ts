import type { Provider } from "@supabase/supabase-js";

export type BatchDocOAuthProvider = Provider | "x";

export const SUPPORTED_OAUTH_PROVIDERS: readonly BatchDocOAuthProvider[] = [
  "google",
  "facebook",
  "apple",
  "azure",
  "github",
  "linkedin_oidc",
  "discord",
  "x",
];

type AuthSettings = {
  external?: Record<string, unknown>;
};

export function getConfiguredOAuthProviders(settings: unknown): BatchDocOAuthProvider[] {
  if (!settings || typeof settings !== "object") return [];
  const external = (settings as AuthSettings).external;
  if (!external || typeof external !== "object") return [];
  return SUPPORTED_OAUTH_PROVIDERS.filter(provider => external[provider] === true);
}

export async function fetchConfiguredOAuthProviders(): Promise<BatchDocOAuthProvider[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return [];

  try {
    const baseUrl = url.endsWith("/") ? url.slice(0, -1) : url;
    const response = await fetch(`${baseUrl}/auth/v1/settings`, {
      headers: { apikey: publishableKey },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return [];
    return getConfiguredOAuthProviders(await response.json());
  } catch {
    return [];
  }
}
