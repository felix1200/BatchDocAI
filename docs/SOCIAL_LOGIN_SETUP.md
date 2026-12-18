# Social sign-in setup

BatchDoc AI uses Supabase Auth. The login page supports Google, Facebook, Apple, Microsoft, GitHub, LinkedIn, Discord, and X (Twitter), alongside the existing email magic-link flow. It checks Supabase Auth settings at request time and only displays providers that are actually enabled, so users will not see dead-end buttons for providers that have not been configured.

## Supabase callback URLs

In Supabase Dashboard → Authentication → URL Configuration:

- Site URL: `https://batchdoc-ai.vercel.app`
- Redirect URL: `https://batchdoc-ai.vercel.app/auth/callback`
- Local development redirect: `http://localhost:3000/auth/callback`

For each OAuth provider's developer console, use this Supabase callback URL as the OAuth redirect/callback URI:

`https://pygtnjgatzowvcbziihz.supabase.co/auth/v1/callback`

Do not use the app's `/auth/callback` route as the provider's callback URI. The provider returns to Supabase first; Supabase then redirects to BatchDoc AI.

## Enable providers

In Supabase Dashboard → Authentication → Sign In / Providers, enable the providers you want to offer and enter each provider's Client ID and Client Secret:

- Google: create a Web OAuth client in Google Cloud; add `https://batchdoc-ai.vercel.app` as an authorized JavaScript origin and the Supabase callback above as an authorized redirect URI.
- Facebook: create a Facebook Login app; add the Supabase callback above under Valid OAuth Redirect URIs and configure the app domain as `batchdoc-ai.vercel.app`.
- Apple: create a Services ID and configure Sign in with Apple, including the Supabase callback URL as the return URL.
- Microsoft: configure the Microsoft Entra ID app registration and add the Supabase callback as a Web redirect URI. Supabase's provider identifier is `azure`.
- GitHub: create an OAuth App and set its Authorization callback URL to the Supabase callback above.
- LinkedIn: create a LinkedIn app, request the Sign In with LinkedIn using OpenID Connect product, and add the Supabase callback above to its authorized redirect URLs.
- Discord: create an application in the Discord Developer Portal, add the Supabase callback above as an OAuth2 redirect URI, and configure the client ID and secret.
- X (Twitter): create an app in the X Developer Portal, enable OAuth 2.0 with the required user authentication scopes, and add the Supabase callback above as the callback/redirect URI.

Save the Client ID and Client Secret in Supabase's provider settings, not in browser code or `NEXT_PUBLIC_*` environment variables. The credentials are not stored in the BatchDoc AI repository or Vercel.

## Testing

1. Enable and save at least Google in Supabase first.
2. Open `https://batchdoc-ai.vercel.app/login`.
3. Select Continue with Google and complete the consent screen.
4. Confirm the browser returns to `/dashboard` and the account remains signed in after refresh.
5. Repeat for other providers once each provider has been configured.

Email magic-link sign-in remains available if a social provider is not yet configured.
