import { execSync } from 'child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { parse as parseYaml } from 'yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load config.yaml as the single source of truth
const configRaw = readFileSync(join(__dirname, 'config.yaml'), 'utf-8');
const config = parseYaml(configRaw);

const GITHUB_USER = config.github_user;

// Build PROJECTS from config, filtering to active only
const PROJECTS = {};
for (const [name, proj] of Object.entries(config.projects)) {
  if (!proj.active) continue;
  PROJECTS[name] = {
    category: proj.category,
    priority: proj.priority,
    desc: proj.description,
    tags: proj.tags || [],
    notes: proj.notes || null,
    deadline: proj.deadline || null,
  };
}

function gh(cmd) {
  try {
    const result = execSync(`gh ${cmd}`, { encoding: 'utf-8', timeout: 30000 });
    return JSON.parse(result);
  } catch (e) {
    return [];
  }
}

function fetchRepoIssues(repo) {
  return gh(`issue list --repo ${GITHUB_USER}/${repo} --state open --limit 20 --json number,title,labels,updatedAt,createdAt,url,body`);
}

function fetchRepoPRs(repo) {
  return gh(`pr list --repo ${GITHUB_USER}/${repo} --state open --limit 10 --json number,title,labels,updatedAt,url,isDraft`);
}

function scoreIssue(issue, project) {
  let score = 0;
  const labels = issue.labels?.map(l => l.name) || [];
  
  // Priority from project config
  score += (5 - project.priority) * 10;
  
  // Bug bonus
  if (labels.includes('bug')) score += 20;
  
  // Enhancement bonus
  if (labels.includes('enhancement')) score += 10;

  // Severity bonus (from labels: severity:critical, severity:high, etc.)
  if (labels.includes('severity:critical')) score += 40;
  else if (labels.includes('severity:high')) score += 25;
  else if (labels.includes('severity:medium')) score += 15;
  else if (labels.includes('severity:low')) score += 5;
  
  // Recency bonus (updated in last 7 days)
  const daysSinceUpdate = (Date.now() - new Date(issue.updatedAt).getTime()) / (1000 * 60 * 60 * 24);
  if (daysSinceUpdate < 7) score += 15;
  if (daysSinceUpdate < 1) score += 10;
  
  // Deadline urgency bonus — closer deadline = higher score
  if (project.deadline) {
    const daysUntilDeadline = (new Date(project.deadline).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    if (daysUntilDeadline < 14) score += 30;
    else if (daysUntilDeadline < 30) score += 20;
    else if (daysUntilDeadline < 60) score += 10;
  }
  
  // Penalize smoke test spam (they're auto-generated)
  if (issue.title.startsWith('🚨 Staging smoke test')) score -= 15;

  // Boost untriaged issues so they surface for attention
  const body = (issue.body || '').trim();
  if (body.length < 80) score += 10;
  
  return score;
}

function categorizeIssue(issue) {
  const labels = issue.labels?.map(l => l.name) || [];
  if (labels.includes('bug')) return 'fix';
  if (labels.includes('enhancement')) return 'build';
  return 'triage';
}

function generateAgentBrief(topActions) {
  const lines = topActions.slice(0, 5).map((a, i) => 
    `${i + 1}. [${a.repo}] ${a.title} (${a.url})`
  );
  
  return `You are my personal projects maintenance agent.

Here is today's prioritized queue:
${lines.join('\n')}

Start with the top 3 actions. Verify live GitHub state before recommending changes. Do not merge, close, release, or modify repos without asking me first.`;
}

console.log('🔄 Fetching GitHub data...');

const allIssues = [];
const allPRs = [];

for (const [repo, config] of Object.entries(PROJECTS)) {
  process.stdout.write(`  📦 ${repo}...`);
  const issues = fetchRepoIssues(repo);
  const prs = fetchRepoPRs(repo);
  
  issues.forEach(issue => {
    const needsTriage = (issue.body || '').trim().length < 80;
    allIssues.push({
      ...issue,
      repo,
      category: categorizeIssue(issue),
      projectCategory: config.category,
      score: scoreIssue(issue, config),
      projectDesc: config.desc,
      needsTriage,
    });
  });
  
  prs.forEach(pr => {
    allPRs.push({ ...pr, repo, projectCategory: config.category });
  });
  
  console.log(` ${issues.length} issues, ${prs.length} PRs`);
}

// Deduplicate smoke tests - keep only the latest per repo
const smokeTests = allIssues.filter(i => i.title.startsWith('🚨 Staging smoke test'));
const smokeByRepo = {};
smokeTests.forEach(i => {
  if (!smokeByRepo[i.repo] || new Date(i.updatedAt) > new Date(smokeByRepo[i.repo].updatedAt)) {
    smokeByRepo[i.repo] = i;
  }
});
const smokeTestIds = new Set(smokeTests.map(i => `${i.repo}-${i.number}`));
const keptSmokeIds = new Set(Object.values(smokeByRepo).map(i => `${i.repo}-${i.number}`));

const dedupedIssues = allIssues.filter(i => {
  const id = `${i.repo}-${i.number}`;
  if (smokeTestIds.has(id) && !keptSmokeIds.has(id)) return false;
  return true;
});

// Sort by score
dedupedIssues.sort((a, b) => b.score - a.score);

// Build queues
const queues = {
  fix: dedupedIssues.filter(i => i.category === 'fix'),
  build: dedupedIssues.filter(i => i.category === 'build'),
  triage: dedupedIssues.filter(i => i.category === 'triage'),
  explore: dedupedIssues.filter(i => i.projectCategory === 'infra' || i.projectCategory === 'maker'),
  write: dedupedIssues.filter(i => i.projectCategory === 'content'),
};

// Top actions (highest scored across all)
const topActions = dedupedIssues.slice(0, 5);

// Stats
const stats = {
  totalIssues: dedupedIssues.length,
  totalPRs: allPRs.length,
  activeProjects: Object.keys(PROJECTS).length,
  bugs: queues.fix.length,
  features: queues.build.length,
};

// Smoke test summary
const smokeTestSummary = Object.entries(smokeByRepo).map(([repo, issue]) => {
  const totalForRepo = smokeTests.filter(i => i.repo === repo).length;
  return { repo, latest: issue, totalFailures: totalForRepo };
});

// Load previous data for diff
let previousData = null;
const dataPath = join(__dirname, 'src', 'data.json');
try {
  previousData = JSON.parse(readFileSync(dataPath, 'utf-8'));
} catch (e) {
  // No previous data, that's fine
}

// Generate data
const dashboardData = {
  generatedAt: new Date().toISOString(),
  user: GITHUB_USER,
  stats,
  topActions,
  queues,
  smokeTestSummary,
  allPRs,
  projects: PROJECTS,
  agentBrief: generateAgentBrief(topActions),
};

// Compute changes
function computeChanges(prev, curr) {
  const changes = [];
  if (!prev) {
    changes.push({ text: 'First run — no previous data to compare.' });
    return changes;
  }

  // Issue count changes
  const prevIssueCount = prev.stats?.totalIssues || 0;
  const currIssueCount = curr.stats.totalIssues;
  if (currIssueCount > prevIssueCount) {
    changes.push({ text: `+${currIssueCount - prevIssueCount} new issue(s)` });
  } else if (currIssueCount < prevIssueCount) {
    changes.push({ text: `${prevIssueCount - currIssueCount} issue(s) closed` });
  }

  // PR count changes
  const prevPRCount = prev.stats?.totalPRs || 0;
  const currPRCount = curr.stats.totalPRs;
  if (currPRCount > prevPRCount) {
    changes.push({ text: `+${currPRCount - prevPRCount} new PR(s)` });
  } else if (currPRCount < prevPRCount) {
    changes.push({ text: `${prevPRCount - currPRCount} PR(s) merged/closed` });
  }

  // New issues (by title, across all queues)
  const prevIssueKeys = new Set(
    Object.values(prev.queues || {}).flat().map(i => `${i.repo}#${i.number}`)
  );
  const currIssues = Object.values(curr.queues).flat();
  const newIssues = currIssues.filter(i => !prevIssueKeys.has(`${i.repo}#${i.number}`));
  const closedIssueKeys = [...prevIssueKeys].filter(
    key => !currIssues.some(i => `${i.repo}#${i.number}` === key)
  );

  newIssues.slice(0, 5).forEach(i => {
    changes.push({ text: `📥 New: [${i.repo}] ${i.title}`, url: i.url });
  });
  if (newIssues.length > 5) changes.push({ text: `   ...and ${newIssues.length - 5} more` });

  closedIssueKeys.slice(0, 5).forEach(key => {
    const prev_issue = Object.values(prev.queues).flat().find(i => `${i.repo}#${i.number}` === key);
    if (prev_issue) changes.push({ text: `✅ Closed: [${prev_issue.repo}] ${prev_issue.title}`, url: prev_issue.url });
  });
  if (closedIssueKeys.length > 5) changes.push({ text: `   ...and ${closedIssueKeys.length - 5} more` });

  // Top action change
  const prevTop = prev.topActions?.[0];
  const currTop = curr.topActions[0];
  if (prevTop && currTop && `${prevTop.repo}#${prevTop.number}` !== `${currTop.repo}#${currTop.number}`) {
    changes.push({ text: `🔝 New top action: [${currTop.repo}] ${currTop.title}`, url: currTop.url });
  }

  if (changes.length === 0) changes.push({ text: 'No changes since last refresh.' });
  return changes;
}

const changes = computeChanges(previousData, dashboardData);
dashboardData.changes = changes;

// Write data file
mkdirSync(join(__dirname, 'src'), { recursive: true });
writeFileSync(dataPath, JSON.stringify(dashboardData, null, 2));

console.log('\n✅ Dashboard data generated!');
console.log(`   📊 ${stats.totalIssues} issues across ${stats.activeProjects} projects`);
console.log(`   🐛 ${stats.bugs} bugs | ✨ ${stats.features} features | 📋 ${queues.triage.length} to triage`);
console.log(`   🔝 Top action: [${topActions[0]?.repo}] ${topActions[0]?.title}`);
console.log('');
console.log('   📋 Changes:');
changes.forEach(c => console.log(`      ${c.text}`));
console.log('\n   Run: npm run dev');
