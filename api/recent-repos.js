const USER = "krinzal";

const esc = (value = "") => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
}[c]));

async function githubJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "krinzal-profile-widget"
    },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`GitHub API returned ${response.status}`);
  return response.json();
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=60");
  res.setHeader("Access-Control-Allow-Origin", "*");

  let rows = [];
  try {
    // Repository pushed_at is more dependable than the short-lived public
    // Events feed, which can omit pushes and is limited to recent activity.
    const repos = await githubJson(
      `https://api.github.com/users/${USER}/repos?type=owner&sort=pushed&direction=desc&per_page=100`
    );

    const recent = repos
      .filter(repo => repo.name.toLowerCase() !== USER.toLowerCase())
      .filter(repo => !repo.archived && repo.pushed_at)
      .slice(0, 3);

    rows = await Promise.all(recent.map(async repo => {
      let message = "Recently pushed";
      try {
        const commits = await githubJson(
          `https://api.github.com/repos/${repo.full_name}/commits?per_page=1`
        );
        message = (commits[0]?.commit?.message || message).split("\n")[0].slice(0, 68);
      } catch {
        // Keep the repository and pushed date visible even if commit lookup fails.
      }
      return {
        name: repo.name,
        url: repo.html_url,
        message,
        date: (repo.pushed_at || "").slice(0, 10)
      };
    }));
  } catch (error) {
    rows = [{
      name: "GitHub API unavailable",
      url: "https://github.com/krinzal",
      message: error.message,
      date: ""
    }];
  }

  if (!rows.length) {
    rows = [{
      name: "No public repositories found",
      url: "https://github.com/krinzal",
      message: "Public repository activity will appear here",
      date: ""
    }];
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
  <text x="28" y="34" class="heading">LAST WORKED ON</text>
  <path d="M28 48H612" stroke="#343638"/>
  ${content}
</svg>`;

  res.status(200).send(svg);
}
