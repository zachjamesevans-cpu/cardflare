# Sign in with Apple: the setup (2026-12-22)

The code is in. Apple sign-in starts working once these steps are done.
Until then, the app button fails with "Could not sign in with Apple" and
the website button stays hidden.

## 1. Apple Developer (developer.apple.com → Certificates, IDs & Profiles)

1. **Identifiers → `gg.cardflare.app` → Capabilities → Sign In with Apple**:
   tick it, choose "Enable as a primary App ID", and Save.
2. **Identifiers → + → Services IDs**, for the website: description
   "cardflare web", identifier `gg.cardflare.web`. Then open it, tick
   **Sign In with Apple → Configure**:
   - Primary App ID: `gg.cardflare.app`
   - Domains: `www.cardflare.gg` and your Supabase project's domain
     (`<project-ref>.supabase.co`)
   - Return URL: `https://<project-ref>.supabase.co/auth/v1/callback`
3. **Keys → +**: name "cardflare Sign in with Apple", tick **Sign In
   with Apple**, configure it with `gg.cardflare.app`, Register, and
   **download the .p8 once** (Apple never shows it again). Note the
   **Key ID** and your **Team ID** (top right of the portal).

## 2. Supabase (Authentication → Sign In / Providers → Apple)

- Enable Apple.
- **Client IDs**: `gg.cardflare.app,gg.cardflare.web` (the app's bundle
  id for the phone, the Services ID for the website).
- **Secret Key**: Supabase's own tool turns the .p8, Key ID, Team ID and
  Services ID into the secret it needs. Paste the result. It expires
  after 6 months; set a reminder to renew it.
- Save.

## 3. Vercel (cardflare project → Settings → Environment Variables)

- `AUTH_PROVIDERS` = `apple` (Production). Redeploy. That shows
  "Continue with Apple" on the website's /login and /signup.

## 4. The app

Sign in with Apple is a native piece, so it reaches phones in the next
TestFlight build after this is merged (build 132 or later). Builds 131
and older simply do not show the button. EAS adds the capability to the
provisioning profile on the next build; if the build asks to sign in to
Apple, that is why.

## Before the App Store

Apple requires an account made with Apple to have its Apple token
revoked when the person deletes their account (guideline 5.1.1(v)).
That call needs the key from step 1.3, so it is the next piece to build
once the key exists. Until then, deleting an account removes it from
cardflare but leaves the link in the person's Apple ID settings.
