#!/usr/bin/env node

/**
 * triage.js — Finds issues with sparse descriptions across active repos
 * and uses GitHub Copilot to elaborate them with richer context.
 *
 * Usage: npm run triage
 */

import { execSync } from 'child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'fs';
import { parse } from 'yaml';

const config = parse(readFileSync('config.yaml', 'utf-8'));
const activeRepos = Object.entries(config.projects)
  .filter(([, p]) => p.active)
  .map(([name]) => name);

const GITHUB_USER = config.github_user;
const MIN_BODY_LENGTH = 80; // Issues with body shorter than this get triaged

function getIssues(repo) {
  try {
    const raw = execSync(
      `gh issue list --repo "${GITHUB_USER}/${repo}" --state open --json number,title,body,labels,url --limit 50`,
      { encoding: 'utf-8', timeout: 30000 }
    );
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function needsTriage(issue) {
  const body = (issue.body || '').trim();
  return body.length < MIN_BODY_LENGTH;
}

function elaborateIssue(issue, repo, projectConfig) {
  const prompt = `You are helping triage a GitHub issue for the project "${repo}" (${projectConfig.description || ''}).

The issue currently has a sparse description. Rewrite ONLY the body (not the title) to be more actionable. Include:
- A clear problem statement or goal
- Acceptance criteria (2-4 bullet points)
- Any obvious implementation hints based on the title

Keep it concise (under 200 words). Do not add headings like "## Description". Just write the enriched body text directly.

Current title: ${issue.title}
Current body: ${issue.body || '(empty)'}

Output ONLY the new issue body text, nothing else.`;

  try {
    const result = execSync(
      `gh copilot -p ${JSON.stringify(prompt)}`,
      { encoding: 'utf-8', timeout: 60000 }
    );
    // Strip the trailing stats line (Credits/Tokens/Changes)
    const lines = result.trim().split('\n');
    const cleaned = lines.filter(l =>
      !l.startsWith('Changes') && !l.startsWith('AI Credits') && !l.startsWith('Tokens')
    ).join('\n').trim();
    return cleaned || null;
  } catch (e) {
    console.error(`   ❌ Copilot failed: ${e.message}`);
    return null;
  }
}

function updateIssueBody(repo, number, newBody) {
  const tmpFile = '.triage-body.tmp';
  writeFileSync(tmpFile, newBody);
  try {
    execSync(
      `gh issue edit ${number} --repo "${GITHUB_USER}/${repo}" --body-file "${tmpFile}"`,
      { encoding: 'utf-8', timeout: 15000 }
    );
  } finally {
    try { unlinkSync(tmpFile); } catch {}
  }
}

function suggestSeverity(issue, elaboratedBody) {
  const text = `${issue.title} ${elaboratedBody}`.toLowerCase();
  if (text.includes('crash') || text.includes('data loss') || text.includes('production down')) {
    return 'severity:critical';
  }
  if (text.includes('broken') || text.includes('cannot') || text.includes('blocking')) {
    return 'severity:high';
  }
  if (text.includes('should') || text.includes('improve') || text.includes('upgrade')) {
    return 'severity:medium';
  }
  return 'severity:low';
}

function addLabel(repo, number, label) {
  try {
    execSync(
      `gh issue edit ${number} --repo "${GITHUB_USER}/${repo}" --add-label "${label}"`,
      { encoding: 'utf-8', timeout: 15000 }
    );
  } catch {
    // Label might not exist on this repo, skip
  }
}

// Main
console.log('🏔️  Sherpa Triage');
console.log('='.repeat(40));
console.log(`Scanning ${activeRepos.length} active repos for sparse issues (body < ${MIN_BODY_LENGTH} chars)...\n`);

let totalTriaged = 0;

for (const repo of activeRepos) {
  const projectConfig = config.projects[repo];
  const issues = getIssues(repo);
  const sparse = issues.filter(needsTriage);

  if (sparse.length === 0) continue;

  console.log(`📦 ${repo} — ${sparse.length} issue(s) to triage`);

  for (const issue of sparse) {
    const hasSevetiry = issue.labels?.some(l => l.name.startsWith('severity:'));
    console.log(`   #${issue.number}: ${issue.title}`);

    const newBody = elaborateIssue(issue, repo, projectConfig);
    if (!newBody) continue;

    updateIssueBody(repo, issue.number, newBody);
    console.log(`   ✅ Updated body`);

    if (!hasSevetiry) {
      const severity = suggestSeverity(issue, newBody);
      addLabel(repo, issue.number, severity);
      console.log(`   🏷️  Added ${severity}`);
    }

    totalTriaged++;
  }
  console.log('');
}

console.log('='.repeat(40));
console.log(`✨ Triaged ${totalTriaged} issue(s). Run \`npm run generate\` to refresh the dashboard.`);
