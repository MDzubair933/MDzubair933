const https = require('https');
const fs = require('fs');
const path = require('path');

const USERNAME = 'MDzubair933';
// Exclude personal repos and automated non-OSS telemetry repos so metrics stay 100% authentic.
const EXCLUDED_OWNERS = new Set(['mdzubair933', 'reputed-gamer']);
const MAX_CHIPS = 6;

const OSS_DIR = __dirname;
const REPO_ROOT = path.resolve(OSS_DIR, '..', '..');
const README_PATH = path.join(REPO_ROOT, 'README.md');
const ARCHIVE_PATH = path.join(REPO_ROOT, 'OPEN_SOURCE.md');
const DATA_PATH = path.join(OSS_DIR, 'data.json');

const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': 'MDzubair933-OSS-Tracker/1.0',
      'Accept': 'application/vnd.github+json',
    };
    if (TOKEN) {
      headers['Authorization'] = `Bearer ${TOKEN}`;
    }
    https.get(url, { headers }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 400) {
          return reject(new Error(`GitHub API ${res.statusCode} for ${url}: ${body.slice(0, 200)}`));
        }
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(err);
        }
      });
    }).on('error', reject);
  });
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeMd(str) {
  return String(str).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function formatStars(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 10000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function formatCombinedStars(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M+`;
  if (n >= 1000) return `${Math.floor(n / 1000).toLocaleString('en-US')}k+`;
  return String(n);
}

function shortRepoName(fullName) {
  const [owner, name] = fullName.split('/');
  if (fullName === 'aws-powertools/powertools-lambda-python') return 'aws-powertools';
  if (fullName === 'openai/openai-cookbook') return 'openai-cookbook';
  if (fullName === 'Significant-Gravitas/AutoGPT') return 'AutoGPT';
  if (fullName === 'huggingface/sentence-transformers') return 'sentence-transformers';
  if (name.length <= 16 && (owner === 'morluto' || fullName.includes('accelerate') || fullName.includes('dify') || fullName.includes('boto3'))) {
    return owner === 'morluto' ? fullName : name;
  }
  return name.length > 20 ? name.slice(0, 18) + '…' : name;
}

function measureTextWidth(text, fontSize = 12) {
  // Reliable average advance width for UI sans-serif (slightly generous to avoid clipping)
  let w = 0;
  for (const ch of text) {
    if ('ilIj.,:;|!· '.includes(ch)) w += fontSize * 0.34;
    else if ('mwMW@'.includes(ch)) w += fontSize * 0.86;
    else if (ch >= 'A' && ch <= 'Z') w += fontSize * 0.68;
    else if (ch === '★') w += fontSize * 0.78;
    else w += fontSize * 0.57;
  }
  return Math.ceil(w);
}

async function fetchMergedPRs() {
  const merged = [];
  const repoInfoCache = new Map();
  let page = 1;

  while (page <= 5) {
    const q = encodeURIComponent(`is:pr author:${USERNAME} is:merged`);
    const data = await fetchJson(`https://api.github.com/search/issues?q=${q}&sort=updated&order=desc&per_page=100&page=${page}`);
    const items = data.items || [];
    if (items.length === 0) break;

    for (const item of items) {
      const repoUrl = item.repository_url || '';
      const fullName = repoUrl.replace('https://api.github.com/repos/', '');
      if (!fullName || !fullName.includes('/')) continue;
      const owner = fullName.split('/')[0].toLowerCase();
      if (EXCLUDED_OWNERS.has(owner)) continue;

      if (!repoInfoCache.has(fullName)) {
        const info = await fetchJson(`https://api.github.com/repos/${fullName}`);
        repoInfoCache.set(fullName, {
          stars: info.stargazers_count || 0,
          private: Boolean(info.private),
        });
      }
      const repoInfo = repoInfoCache.get(fullName);
      if (repoInfo.private) continue;

      const mergedAt = (item.pull_request && item.pull_request.merged_at) || item.closed_at || '';
      merged.push({
        repo: fullName,
        stars: repoInfo.stars,
        number: item.number,
        title: item.title,
        url: item.html_url,
        merged_at: mergedAt.slice(0, 10),
      });
    }

    if (items.length < 100) break;
    page += 1;
  }

  merged.sort((a, b) => (b.merged_at.localeCompare(a.merged_at)) || (b.stars - a.stars));
  return merged;
}

function buildTopRepos(prs) {
  const map = new Map();
  for (const pr of prs) {
    if (!map.has(pr.repo)) {
      map.set(pr.repo, { repo: pr.repo, stars: pr.stars, count: 0, latest: pr.merged_at });
    }
    const entry = map.get(pr.repo);
    entry.count += 1;
    if (pr.merged_at > entry.latest) entry.latest = pr.merged_at;
  }
  return Array.from(map.values()).sort((a, b) => (b.stars - a.stars) || (b.count - a.count));
}

function renderTopBadgeSvg(mergedCount) {
  // Exact flat-square 30px height visual match to komarev PROFILE VIEWS badge
  const leftLabel = 'OPEN SOURCE';
  const rightLabel = `${mergedCount} MERGED`;
  const leftW = 104;
  const rightW = Math.max(82, measureTextWidth(rightLabel, 11) + 22);
  const totalW = leftW + rightW;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="30" viewBox="0 0 ${totalW} 30" role="img" aria-label="${leftLabel}: ${rightLabel}">
  <defs>
    <linearGradient id="ossLeftGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#555555" />
      <stop offset="100%" stop-color="#3F3F46" />
    </linearGradient>
    <linearGradient id="ossRightGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2F2C2A" />
      <stop offset="100%" stop-color="#27272A" />
    </linearGradient>
  </defs>
  <rect width="${leftW}" height="30" fill="url(#ossLeftGrad)" />
  <rect x="${leftW}" width="${rightW}" height="30" fill="url(#ossRightGrad)" />
  <rect x="0.5" y="0.5" width="${totalW - 1}" height="29" fill="none" stroke="#3F3F46" stroke-opacity="0.45" />
  <g font-family="Verdana, Geneva, DejaVu Sans, -apple-system, BlinkMacSystemFont, sans-serif" font-size="11" text-rendering="geometricPrecision">
    <text x="${leftW / 2}" y="19" text-anchor="middle" fill="#FFFFFF" font-weight="600" letter-spacing="0.4">${escapeXml(leftLabel)}</text>
    <text x="${leftW + rightW / 2}" y="19" text-anchor="middle" fill="#E8D5B7" font-weight="700" letter-spacing="0.3">${escapeXml(rightLabel)}</text>
  </g>
</svg>
`;
}

function renderCardsRowSvg(mergedCount, repoCount, combinedStars) {
  const starText = formatCombinedStars(combinedStars);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="750" height="110" viewBox="0 0 750 110" fill="none">
  <style>
    * { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Ubuntu, "Helvetica Neue", sans-serif; }
  </style>

  <!-- Card 1: Merged External PRs -->
  <g transform="translate(0, 0)">
    <rect width="234" height="108" rx="10" fill="#0C0A09" stroke="#1C1917" stroke-width="1.2" />
    <text x="117" y="50" text-anchor="middle" font-size="28" font-weight="700" fill="#E8D5B7">${mergedCount}</text>
    <text x="117" y="78" text-anchor="middle" font-size="13" font-weight="500" fill="#8B95A3">Merged External PRs</text>
  </g>

  <!-- Card 2: Major Repositories -->
  <g transform="translate(258, 0)">
    <rect width="234" height="108" rx="10" fill="#0C0A09" stroke="#1C1917" stroke-width="1.2" />
    <text x="117" y="50" text-anchor="middle" font-size="28" font-weight="700" fill="#E8D5B7">${repoCount}</text>
    <text x="117" y="78" text-anchor="middle" font-size="13" font-weight="500" fill="#8B95A3">Repositories</text>
  </g>

  <!-- Card 3: Combined Stars -->
  <g transform="translate(516, 0)">
    <rect width="234" height="108" rx="10" fill="#0C0A09" stroke="#1C1917" stroke-width="1.2" />
    <text x="117" y="50" text-anchor="middle" font-size="28" font-weight="700" fill="#E8D5B7">${escapeXml(starText)}</text>
    <text x="117" y="78" text-anchor="middle" font-size="13" font-weight="500" fill="#8B95A3">Combined Repo Stars</text>
  </g>
</svg>
`;
}

function renderRepoChipSvg(entry) {
  const nameText = shortRepoName(entry.repo);
  const starBadge = `${formatStars(entry.stars)}★`;
  const countBadge = entry.count > 1 ? ` ×${entry.count}` : '';
  const metaText = `${starBadge}${countBadge}`;

  const iconX = 12;
  const nameX = 32;
  const nameW = measureTextWidth(nameText, 12.2);
  const dividerX = nameX + nameW + 9;
  const metaX = dividerX + 9;
  const metaW = measureTextWidth(metaText, 11);
  const totalW = metaX + metaW + 12;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="36" viewBox="0 0 ${totalW} 36" fill="none" role="img" aria-label="${escapeXml(entry.repo)} (${escapeXml(metaText)})">
  <rect x="0.6" y="0.6" width="${totalW - 1.2}" height="34.8" rx="6" fill="#12100E" stroke="#2D2620" stroke-width="1.2" />
  <!-- Merged PR icon (subtle gold) -->
  <g transform="translate(${iconX}, 10.5)">
    <svg width="15" height="15" viewBox="0 0 16 16" fill="#E6B85C">
      <path d="M5.45 5.154A4.25 4.25 0 0 0 9.25 7.5h1.378a2.251 2.251 0 1 1 0 1.5H9.25A5.734 5.734 0 0 1 5 7.123v3.505a2.25 2.25 0 1 1-1.5 0V5.372a2.25 2.25 0 1 1 1.95-.218ZM4.25 13.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm8.5-4.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5ZM5 3.25a.75.75 0 1 0 0 .005V3.25Z"/>
    </svg>
  </g>
  <text x="${nameX}" y="22.2" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', Roboto, sans-serif" font-size="12.2" font-weight="600" letter-spacing="0.2" fill="#F4F4F5">${escapeXml(nameText)}</text>
  <line x1="${dividerX}" y1="10" x2="${dividerX}" y2="26" stroke="#2D2620" stroke-width="1" />
  <text x="${metaX}" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', Roboto, sans-serif" font-size="11" font-weight="600" fill="#E8D5B7">${escapeXml(metaText)}</text>
</svg>
`;
}

function renderArchiveMarkdown(prs, topRepos, combinedStars, updatedIso) {
  const repoLines = topRepos.map((r) => {
    const qUrl = `https://github.com/${r.repo}/pulls?q=is%3Apr+author%3A${USERNAME}+is%3Amerged`;
    return `| [\`${r.repo}\`](https://github.com/${r.repo}) | ${formatStars(r.stars)}★ | [${r.count} merged](${qUrl}) | ${r.latest} |`;
  }).join('\n');

  const prLines = prs.map((p) => {
    return `| [\`${p.repo}\`](https://github.com/${p.repo}) | ${formatStars(p.stars)}★ | [#${p.number}](${p.url}) | ${escapeMd(p.title)} | ${p.merged_at} |`;
  }).join('\n');

  return `# Open Source Contributions — Md Zubair

> Auto-updated archive of merged external pull requests by [@${USERNAME}](https://github.com/${USERNAME}).  
> **${prs.length}** merged PRs across **${topRepos.length}** public repositories (**${formatCombinedStars(combinedStars)}** combined stars).  
> *Last updated: ${updatedIso}*

[← Back to Profile README](./README.md)

## Repositories Summary

| Repository | Stars | Merged PRs | Latest Merge |
| :--- | :---: | :---: | :---: |
${repoLines}

## All Merged Pull Requests (${prs.length})

| Repository | Stars | PR | Title | Merged |
| :--- | :---: | :---: | :--- | :---: |
${prLines}
`;
}

function buildChipsBlock(topRepos) {
  return topRepos.slice(0, MAX_CHIPS).map((r, i) => {
    const url = `https://github.com/${r.repo}/pulls?q=is%3Apr+author%3A${USERNAME}+is%3Amerged`;
    const file = `./assets/oss/repo_chip_${i + 1}.svg`;
    return `<a href="${url}"><img src="${file}" height="36" alt="${escapeXml(r.repo)}" /></a>`;
  }).join('&nbsp;\n');
}

function updateReadmeMarkers(readme, topRepos, mergedCount) {
  const chipsHtml = buildChipsBlock(topRepos);
  const linkLine = `<p><a href="./OPEN_SOURCE.md"><b>View all ${mergedCount} merged pull requests →</b></a></p>`;

  const startMarker = '<!-- OSS-CHIPS:START -->';
  const endMarker = '<!-- OSS-CHIPS:END -->';
  const block = `${startMarker}\n${chipsHtml}\n<br/><br/>\n${linkLine}\n${endMarker}`;

  if (readme.includes(startMarker) && readme.includes(endMarker)) {
    return readme.replace(
      new RegExp(`${startMarker}[\\s\\S]*?${endMarker}`),
      block
    );
  }
  return readme;
}

async function main() {
  fs.mkdirSync(OSS_DIR, { recursive: true });
  const prs = await fetchMergedPRs();
  const topRepos = buildTopRepos(prs);
  const combinedStars = topRepos.reduce((acc, r) => acc + r.stars, 0);
  const updatedIso = new Date().toISOString().slice(0, 10);

  // Save data snapshot
  fs.writeFileSync(
    DATA_PATH,
    JSON.stringify({ updated: updatedIso, mergedCount: prs.length, repoCount: topRepos.length, combinedStars, topRepos, prs }, null, 2) + '\n',
    'utf8'
  );

  // Generate hero pill badge matching PROFILE VIEWS
  fs.writeFileSync(path.join(OSS_DIR, 'badge_oss.svg'), renderTopBadgeSvg(prs.length), 'utf8');

  // Generate fixed-height 3-card summary row matching stats_cards_row.svg
  fs.writeFileSync(path.join(OSS_DIR, 'oss_cards_row.svg'), renderCardsRowSvg(prs.length, topRepos.length, combinedStars), 'utf8');

  // Clean old chip SVGs beyond MAX_CHIPS
  for (const fn of fs.readdirSync(OSS_DIR)) {
    if (/^repo_chip_\d+\.svg$/.test(fn)) {
      fs.unlinkSync(path.join(OSS_DIR, fn));
    }
  }

  // Generate Top-6 repo chips
  const topSix = topRepos.slice(0, MAX_CHIPS);
  topSix.forEach((entry, idx) => {
    fs.writeFileSync(path.join(OSS_DIR, `repo_chip_${idx + 1}.svg`), renderRepoChipSvg(entry), 'utf8');
  });

  // Generate full archive page
  fs.writeFileSync(ARCHIVE_PATH, renderArchiveMarkdown(prs, topRepos, combinedStars, updatedIso), 'utf8');

  // Update markers in README.md if present
  if (fs.existsSync(README_PATH)) {
    const current = fs.readFileSync(README_PATH, 'utf8');
    const updated = updateReadmeMarkers(current, topRepos, prs.length);
    if (updated !== current) {
      fs.writeFileSync(README_PATH, updated, 'utf8');
    }
  }

  console.log(`Generated OSS assets: ${prs.length} merged PRs, ${topRepos.length} repos, ${formatCombinedStars(combinedStars)} combined stars`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
