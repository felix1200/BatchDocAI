import test from "node:test";
import assert from "node:assert/strict";
import { getConfiguredOAuthProviders } from "../lib/supabase/auth-providers.ts";

test("only configured and supported OAuth providers are shown", () => {
  assert.deepEqual(
    getConfiguredOAuthProviders({
      external: {
        google: true,
        facebook: false,
        apple: true,
        azure: true,
        linkedin_oidc: true,
        discord: true,
        x: true,
        custom_oidc: true,
      },
    }),
    ["google", "apple", "azure", "linkedin_oidc", "discord", "x"],
  );
});

test("missing or malformed auth settings safely produce no social providers", () => {
  assert.deepEqual(getConfiguredOAuthProviders(null), []);
  assert.deepEqual(getConfiguredOAuthProviders({}), []);
  assert.deepEqual(getConfiguredOAuthProviders({ external: null }), []);
  assert.deepEqual(getConfiguredOAuthProviders({ external: { google: "true" } }), []);
});
