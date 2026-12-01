# Profile widgets

The dynamic widgets are Vercel serverless functions. They read their data when GitHub requests the image, so they do not depend on a GitHub Actions schedule.

## Deploy

1. Import `krinzal/krinzal` at https://vercel.com/new.
2. Keep the Framework Preset as **Other**. No build command or environment variables are required.
3. Deploy the project.
4. Copy the production domain Vercel assigns to it.

Endpoints:

- `https://YOUR-DOMAIN/api/recent-repos` — recent public pushes from GitHub.
- `https://YOUR-DOMAIN/api/now-playing` — current ListenBrainz track, with Last.fm click-through.

The endpoints use short edge-cache windows. GitHub may additionally cache embedded images through its image proxy, so the profile page can lag behind the live endpoint.

## Discord presence

The README uses Lanyard's public presence image endpoint. Join the Lanyard Discord server once to make your presence available: https://discord.gg/lanyard
