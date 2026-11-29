# filekeep

A private, hosted-ready file library. Users sign in to upload, browse, and download their own files from any device. Large uploads use resumable transfers.

## What this does (and does not) provide

Files are stored in your Supabase project's private Storage bucket, not on the laptop running this website. That means the laptop can be off and the files remain available, as long as Supabase and the website are online.

Storage is **not unlimited**. Maximum file size, total capacity, bandwidth, and cost depend on your Supabase plan and project configuration. Resumable uploads make interrupted large transfers easier to continue; they do not bypass provider limits.

## Configure Supabase

1. Create a Supabase project and open its SQL Editor.
2. Run [`supabase/schema.sql`](./supabase/schema.sql). It creates the private `private-files` bucket and row-level policies that confine each signed-in user to their own folder.
3. In the Supabase project's Storage settings, configure a maximum file size and any allowed MIME types appropriate for your plan. Check the current plan's storage and bandwidth costs.
4. Copy `.env.example` to `.env`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project URL and publishable/anon key from the project's API settings.
5. In Supabase Authentication settings, configure allowed signup, email confirmation, and password rules. Set the site's URL and any deployed redirect URLs.

The browser key is intentionally the publishable/anon key. **Never put a Supabase `service_role` or secret key in this frontend or in a `VITE_` variable.** Keep Row Level Security and the bucket policies enabled.

## Run locally

```sh
npm install
npm run dev
```

For production, run `npm run build` and deploy the generated `dist` directory to a static host such as Cloudflare Pages, Netlify, or Vercel. Add the same two `VITE_` variables to the host's build-time environment settings, then add the production URL to Supabase's allowed site/redirect URLs.

## Included features

- Email/password sign-up and sign-in
- Private, per-account file listing
- Resumable uploads, drag-and-drop, and upload progress
- Temporary signed download links
- Delete confirmation, search, type filters, and paginated listing

There is no public file-sharing link feature; files are accessible only to the account that uploaded them.

This starter does not include per-account quotas, billing controls, or content moderation. Before allowing open public sign-ups, enable email verification and provider abuse/rate controls, configure bucket size/type limits, and monitor storage and bandwidth usage to avoid unexpected charges.
