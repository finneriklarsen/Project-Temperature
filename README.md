# Project Temperature – app (iOS + Android) and website

One codebase, three targets:

| Target | How it runs |
|---|---|
| **Website** | `npm run build` → upload `dist/` to any static host (Vercel, Netlify, Cloudflare Pages, S3). `/` is the marketing site; the app opens at `/?app` (or the Log in / Start free buttons). |
| **iOS app** | Capacitor project in `ios/` → open in Xcode on a Mac. |
| **Android app** | Capacitor project in `android/` → open in Android Studio. |

Built with React + TypeScript (Vite), Capacitor 7 and Supabase.

## What's in it

- **Sign up / log in with email confirmation.** Sign-up sends a 6-digit code (and a link) to the user's email; they can't log in until it's confirmed. Password reset by email.
- **New questionnaire:** name it, pick survey type (End to end, Phase or stage, Focus area, Results), phases and work domains.
- **Questionnaire:** grouped by phase → area → deliverable; score 1 / 3 / 5 (Red / Amber / Green); remarks per deliverable. Saves automatically as you go.
- **Results:** full RAG status grid (always every area, phase and deliverable), a confidence wheel per phase (save as PNG), observations sorted Red → Amber → Green, Excel export (3 sheets) and a PowerPoint presentation. On phones, exports open the share sheet.
- **PowerPoint:** when a questionnaire is created the user is asked whether they want a presentation; if yes, it is built automatically when the last question is answered (and can be built any time from Results). It holds a headline of what was selected, a RAG overview, RAG status and a confidence wheel per phase, a plan table for every Red and Amber deliverable, specific recommended actions (generated from the weak answers by `src/lib/actions.ts`) and next steps.
- **Previous questionnaires tab:** every named questionnaire, with search, sort, progress ring and RAG bar. Continue, view results, rename, duplicate or delete.
- **Hidden admin panel** (app and website), with changes pushed live to everyone:
  - Branding: app name and accent color
  - Announcement banner (info or warning)
  - Scoring thresholds for the deliverable RAG rule
  - Feature switches: Excel export, PowerPoint presentation, sign-ups, intervention catalog placeholder
  - Website hero text
  - Maintenance mode (locks the app for non-admins)
  - Question bank editor: edit, hide or add questions
  - Users (grant or revoke admin) and activity overview

### Opening the hidden admin panel
- **App:** tap the app name in the top bar 5 times quickly, or tap the version line on the Profile tab 7 times.
- **Website:** press **Ctrl+Shift+A** (⌘+Shift+A on Mac), or tap the footer logo 5 times.
- Only accounts with `is_admin = true` get in. With Supabase connected, nobody else sees anything happen. In demo mode it asks for a passcode (`VITE_DEMO_ADMIN_CODE`, default `mpt-admin`).

## Demo mode vs live mode

With no Supabase keys in `.env`, the app runs in **demo mode**: accounts and questionnaires stay in the browser or on the device, the confirmation code is shown on screen instead of emailed, and admin changes sync live between tabs on the same machine. The preview uses demo mode.

## Going live (≈15 minutes)

1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor:** run `supabase/schema.sql`, then `supabase/seed.sql` (loads the 303 questions).
3. **Authentication → Sign In / Providers → Email:** keep *Confirm email* turned on.
4. **Authentication → Email Templates → Confirm signup:** add the code so app users can type it in:
   ```html
   <h2>Confirm your email</h2>
   <p>Your code is <strong>{{ .Token }}</strong></p>
   <p>Or <a href="{{ .ConfirmationURL }}">confirm in your browser</a>.</p>
   ```
5. **Authentication → URL Configuration:** set *Site URL* to your website domain, and add `https://your-domain.com/?app` to the redirect URLs.
6. For real volumes of email, set up custom SMTP (Authentication → SMTP), for example Resend, Postmark or SendGrid. Supabase's built-in sender is rate-limited and meant for testing.
7. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_SITE_URL`.
8. Sign up with your own email, confirm it, then make yourself admin once in the SQL Editor:
   ```sql
   update public.profiles set is_admin = true where email = 'you@example.com';
   ```
   After that you can grant admin to others from the admin panel.

### AI-written recommendations (optional)

The PowerPoint presentation and the answer-detail panel can use recommendations written by Claude for every Red and Amber deliverable. They run in a Supabase Edge Function (`supabase/functions/recommend`), so the Anthropic API key never reaches the app or website. Without it, the app keeps the built-in rule-based recommendations.

1. Create an API key in the [Claude Console](https://platform.claude.com) (Settings → API keys).
2. Install the [Supabase CLI](https://supabase.com/docs/guides/cli), then from this folder:
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   supabase functions deploy recommend
   ```
3. Optional: `supabase secrets set AI_DAILY_LIMIT=20` changes how many AI requests each user can make per day (default 20).

The function uses Claude Opus 5.5. Recommendations are saved on the questionnaire and only regenerated when the answers or remarks behind the Red and Amber items change. You can switch the feature off in the admin panel under "AI-written recommendations".

## Website hosting (GitHub Pages)

`.github/workflows/deploy-website.yml` builds the site and publishes it on every push to `main`.
One-time setup in the repository on GitHub:
1. GitHub Pages needs a public repository on a free account (private repositories need GitHub Pro or Team).
   To make it public: Settings → General → Danger Zone → Change visibility.
2. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Actions tab → *Deploy website* → **Run workflow** (or push any change).

The site then appears at `https://finneriklarsen.github.io/Project-Temperature/`, and the app at `…/Project-Temperature/?app`.
Without Supabase variables it runs in demo mode. To go live, add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
and `VITE_SITE_URL` as repository variables (Settings → Secrets and variables → Actions → Variables).
A custom domain can be added under Settings → Pages.

## Commands

```bash
npm install
```
```bash
npm run dev            # website + app in the browser at http://localhost:5173 (app: /?app)
```
```bash
npm run build          # production web build into dist/
```
```bash
npm run ios            # build, sync and open Xcode (Mac only)
```
```bash
npm run android        # build, sync and open Android Studio
```
```bash
npm run build:preview  # rebuild the phone-frame demo in preview/
```

### Publishing to the stores
- **iOS:** needs a Mac with Xcode and an Apple Developer account ($99/year). In Xcode, set the Team and bundle id (`com.mpt.assurance` in `capacitor.config.ts`; change it to your own domain), then Product → Archive → upload to App Store Connect.
- **Android:** needs a Google Play Console account ($25 one-time). In Android Studio: Build → Generate Signed App Bundle, then upload the `.aab` to Play Console.
- App icons and splash screens: put a 1024×1024 `icon.png` in `assets/`, then run `npx @capacitor/assets generate`.

## Project layout

```
src/
  data/questions.json     303 questions parsed from the workbook
  lib/bank.ts             filtering, domain mapping, scoring rule, progress
  lib/exportXlsx.ts       Excel export (Questionnaire, RAG Status, Observations)
  lib/exportPptx.tsx      PowerPoint presentation (pptxgenjs)
  lib/actions.ts          Turns weak answers into recommended actions
  lib/store.tsx           app state, live config and question bank
  backend/                demo (local) and Supabase backends behind one interface
  components/             Wheel (SVG), RagGrid, UI pieces
  screens/                Landing (website), Auth, Home, Assessment, Previous, Profile, Admin
supabase/schema.sql       tables, row level security, realtime
supabase/seed.sql         question bank seed (regenerate: npm run seed)
ios/ android/             Capacitor native projects
preview/                  phone-frame demo page
docs/MPT_App_Handoff.md   original spec
```

## Open items carried over from the spec
- Confirm the deliverable RAG rule. The default is the average of answered questions: ≥ 4.33 Green, ≤ 2.34 Red. Admins can change it live.
- Confirm the mapping from work domains to workstreams (`DOMAINS` in `src/lib/bank.ts`).
- Intervention Catalog still needs a data source.
- Wheel export to PowerPoint is not built yet. Wheels can be saved as PNG.
