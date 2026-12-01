const USER = "krinzal";
const LAST_FM = "https://www.last.fm/user/krinzal";

const esc = (value = "") => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
}[c]));

async function json(url) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "krinzal-profile-widget" },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`Request returned ${response.status}`);
  return response.json();
}

async function coverData(url) {
  if (!url) return "";
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) return "";
    const type = response.headers.get("content-type") || "image/jpeg";
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 700000) return "";
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return "";
  }
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=30");
  res.setHeader("Access-Control-Allow-Origin", "*");

  let track = "not listening right now";
  let artist = "";
  let art = "";
  let status = "IDLE";
  let playing = false;

  try {
    const data = await json(`https://api.listenbrainz.org/1/user/${encodeURIComponent(USER)}/playing-now`);
    const listen = data?.payload?.listens?.[0];
    if (listen) {
      const metadata = listen.track_metadata || {};
      const mapping = metadata.mbid_mapping || {};
      track = metadata.track_name || "unknown track";
      artist = metadata.artist_name || "unknown artist";
      status = "NOW PLAYING";
      playing = true;

      if (mapping.caa_release_mbid && mapping.caa_id) {
        art = `https://coverartarchive.org/release/${mapping.caa_release_mbid}/${mapping.caa_id}-250.jpg`;
      } else if (mapping.release_mbid) {
        art = `https://coverartarchive.org/release/${mapping.release_mbid}/front-250`;
      }

      if (!art) {
        const term = encodeURIComponent(`${artist} ${track} ${metadata.release_name || ""}`.trim());
        const search = await json(`https://itunes.apple.com/search?term=${term}&entity=song&limit=8`);
        const candidates = search.results || [];
        candidates.sort((a, b) => {
          const score = x => Number((x.trackName || "").toLowerCase() === track.toLowerCase()) * 2
            + Number((x.artistName || "").toLowerCase() === artist.toLowerCase()) * 2;
          return score(b) - score(a);
        });
        art = candidates[0]?.artworkUrl100?.replace("100x100bb", "600x600bb") || "";
      }
    }
  } catch (error) {
    status = "LISTENBRAINZ UNAVAILABLE";
    track = "could not fetch current track";
    artist = error.message.slice(0, 70);
  }

  const embedded = await coverData(art);
  const cover = embedded
    ? `<image href="${embedded}" x="46" y="46" width="76" height="76" preserveAspectRatio="xMidYMid slice" clip-path="url(#disc)"/>`
    : `<circle cx="84" cy="84" r="37" fill="#242528"/><circle cx="84" cy="84" r="3" fill="#777873"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="168" viewBox="0 0 640 168">
  <defs>
    <clipPath id="disc"><circle cx="84" cy="84" r="38"/></clipPath>
    <style>
      .vinyl{transform-origin:84px 84px;animation:spin 9s linear infinite}
      @keyframes spin{to{transform:rotate(360deg)}}
      .meta{fill:#a6a6a0;font:11px monospace;letter-spacing:1.5px}
      .track{fill:#eeeae1;font:600 19px sans-serif}.artist{fill:#b7b5af;font:14px sans-serif}
    </style>
  </defs>
  <rect width="640" height="168" rx="12" fill="#191a1c" stroke="#343638"/>
  <a href="${LAST_FM}">
    <g class="vinyl">
      <circle cx="84" cy="84" r="56" fill="#0d0e0f" stroke="#777873"/>
      <circle cx="84" cy="84" r="49" fill="none" stroke="#454648"/>
      <circle cx="84" cy="84" r="43" fill="none" stroke="#454648"/>
      ${cover}
      <circle cx="84" cy="84" r="3.5" fill="#eeeae1"/>
    </g>
  </a>
  <circle cx="154" cy="54" r="4" fill="${playing ? "#9bba87" : "#b99b62"}"/>
  <text x="168" y="58" class="meta">${esc(status)}</text>
  <text x="154" y="91" class="track">${esc(track.slice(0, 44))}</text>
  <text x="154" y="117" class="artist">${esc(artist.slice(0, 54))}</text>
</svg>`;

  res.status(200).send(svg);
}
