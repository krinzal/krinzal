const USER = "krinzal";

const esc = (value = "") => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
}[c]));

export default async function handler(req, res) {
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=60");
  res.setHeader("Access-Control-Allow-Origin", "*");

  let rows = [];
  try {
    const response = await fetch(
      `https://api.github.com/users/${USER}/events?per_page=100`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "krinzal-profile-widget"
        },
        signal: AbortSignal.timeout(8000)
      }
    );
    if (!response.ok) throw new Error(`GitHub API returned ${response.status}`);
    const events = await response.json();
    const seen = new Set();

    for (const event of events) {
      if (event.type !== "PushEvent" || event.actor?.login?.toLowerCase() !== USER) continue;
      const fullName = event.repo?.name || "";
      if (!fullName || fullName.toLowerCase() === `${USER}/${USER}` || seen.has(fullName)) continue;
      const commits = event.payload?.commits || [];
      if (!commits.length) continue;
      const message = (commits[commits.length - 1].message || "Updated repository").split("\n")[0];
      rows.push({
        name: fullName.split("/").pop(),
        url: `https://github.com/${fullName}`,
        message: message.slice(0, 68),
        date: (event.created_at || "").slice(0, 10)
      });
      seen.add(fullName);
      if (rows.length === 3) break;
    }
  } catch (error) {
    rows = [{ name: "GitHub API unavailable", url: "https://github.com/krinzal", message: error.message, date: "" }];
  }

  if (!rows.length) {
    rows = [{ name: "No recent public pushes", url: "https://github.com/krinzal", message: "Private repository activity is not included", date: "" }];
  }

  const content = rows.map((row, i) => {
    const y = 72 + i * 34;
    return `<a href="${esc(row.url)}"><text x="28" y="${y}" class="repo">${esc(row.name)}</text><text x="190" y="${y}" class="message">${esc(row.message)}</text><text x="612" y="${y}" class="date" text-anchor="end">${esc(row.date)}</text></a>`;
  }).join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="180" viewBox="0 0 640 180">
  <style>
    .bg{fill:#191a1c;stroke:#343638}.heading{fill:#eeeae1;font:600 12px monospace;letter-spacing:2px}
    .repo{fill:#e5e2da;font:600 14px monospace}.message{fill:#aaa9a3;font:12px sans-serif}
    .date{fill:#777873;font:11px monospace}a{text-decoration:none}
  </style>
  <rect class="bg" x=".5" y=".5" width="639" height="179" rx="12"/>
  <text x="28" y="34" class="heading">RECENT PUBLIC ACTIVITY</text>
  <path d="M28 48H612" stroke="#343638"/>
  ${content}
</svg>`;

  res.status(200).send(svg);
}
