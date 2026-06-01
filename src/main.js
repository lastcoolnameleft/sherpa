import initialData from './data.json';
import './style.css';

let data = initialData;

// Format date
function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { 
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit'
  });
}

function daysAgo(iso) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24));
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days}d ago`;
}

// Render stats
function renderStats() {
  const el = document.getElementById('stats');
  const { stats } = data;
  el.innerHTML = `
    <div class="stat-card">
      <div class="stat-label">Action items</div>
      <div class="stat-value">${stats.bugs + Math.min(stats.features, 3)}</div>
      <div class="stat-sub">ready to work on</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Active projects</div>
      <div class="stat-value">${stats.activeProjects}</div>
      <div class="stat-sub">monitored</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Open PRs</div>
      <div class="stat-value">${stats.totalPRs}</div>
      <div class="stat-sub">portfolio-wide</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Open issues</div>
      <div class="stat-value">${stats.totalIssues}</div>
      <div class="stat-sub">portfolio-wide</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Bugs</div>
      <div class="stat-value">${stats.bugs}</div>
      <div class="stat-sub">to fix</div>
    </div>
  `;
}

// Render top actions
function renderTopActions() {
  const el = document.getElementById('top-actions');
  const actions = data.topActions.slice(0, 5);
  
  el.innerHTML = actions.map(action => {
    const labels = action.labels?.map(l => l.name) || [];
    const type = labels.includes('bug') ? 'bug' : labels.includes('enhancement') ? 'enhancement' : 'triage';
    const typeLabel = type === 'bug' ? 'Fix Bug' : type === 'enhancement' ? 'Build Feature' : 'Triage';
    const triageBtn = action.needsTriage
      ? `<button class="btn-triage" onclick="triageIssue('${action.repo}', ${action.number}, this)">✨ Triage</button>`
      : '';
    
    return `
      <div class="action-card">
        <span class="action-type ${type}">${typeLabel}</span>
        <div class="action-body">
          <a class="action-title" href="${action.url}" target="_blank">${action.title}</a>
          <div class="action-meta">${action.repo} · updated ${daysAgo(action.updatedAt)}</div>
          <div class="action-tags">
            <span class="tag">${action.projectCategory}</span>
            ${labels.filter(l => l !== 'bug' && l !== 'enhancement').map(l => `<span class="tag">${l}</span>`).join('')}
            ${triageBtn}
          </div>
        </div>
        <div class="priority-badge">
          <span class="priority-label">score</span>
          <span class="priority-score">${action.score}</span>
        </div>
      </div>
    `;
  }).join('');
}

// Render queues
function renderQueues() {
  const el = document.getElementById('queues');
  
  // Collect all needs-triage items across all queues
  const triageItems = Object.values(data.queues).flat().filter(i => i.needsTriage);

  const queueConfig = [
    { key: 'needsTriage', title: 'Needs triage', icon: '✍️', items: triageItems },
    { key: 'fix', title: 'Fix bugs', icon: '🐛' },
    { key: 'build', title: 'Build features', icon: '✨' },
    { key: 'explore', title: 'Explore & tinker', icon: '🧪' },
  ];
  
  el.innerHTML = queueConfig.map(q => {
    const items = q.items || data.queues[q.key] || [];
    return `
      <div class="queue-column">
        <div class="queue-header">
          <span class="queue-title">${q.icon} ${q.title}</span>
          <span class="queue-count">${items.length}</span>
        </div>
        ${items.slice(0, 5).map(item => `
          <div class="queue-item">
            <a href="${item.url}" target="_blank">${item.title}</a>
            <div class="queue-item-meta">
              ${item.repo} · ${daysAgo(item.updatedAt)}
              ${item.needsTriage ? `<button class="btn-triage btn-triage-sm" onclick="triageIssue('${item.repo}', ${item.number}, this)">✨ Triage</button>` : ''}
            </div>
          </div>
        `).join('')}
        ${items.length > 5 ? `<div class="queue-item"><a href="#" class="queue-more-link" onclick="expandQueue(this, '${q.key}'); return false;">+${items.length - 5} more</a></div>` : ''}
      </div>
    `;
  }).join('');
}

// Expand a queue to show all items
function expandQueue(link, queueKey) {
  const queueConfig = [
    { key: 'needsTriage', title: 'Needs triage', icon: '✍️', items: Object.values(data.queues).flat().filter(i => i.needsTriage) },
    { key: 'fix', title: 'Fix bugs', icon: '🐛' },
    { key: 'build', title: 'Build features', icon: '✨' },
    { key: 'explore', title: 'Explore & tinker', icon: '🧪' },
  ];
  const q = queueConfig.find(c => c.key === queueKey);
  const items = q.items || data.queues[q.key] || [];
  const hidden = items.slice(5);
  const container = link.closest('.queue-column');
  const moreDiv = link.closest('.queue-item');
  const html = hidden.map(item => `
    <div class="queue-item">
      <a href="${item.url}" target="_blank">${item.title}</a>
      <div class="queue-item-meta">
        ${item.repo} · ${daysAgo(item.updatedAt)}
        ${item.needsTriage ? `<button class="btn-triage btn-triage-sm" onclick="triageIssue('${item.repo}', ${item.number}, this)">✨ Triage</button>` : ''}
      </div>
    </div>
  `).join('');
  moreDiv.insertAdjacentHTML('beforebegin', html);
  moreDiv.remove();
}
window.expandQueue = expandQueue;
function renderSmokeTests() {
  if (!data.smokeTestSummary?.length) return;
  
  const section = document.getElementById('smoke-section');
  const el = document.getElementById('smoke-tests');
  section.style.display = 'block';
  
  el.innerHTML = data.smokeTestSummary.map(s => `
    <div class="smoke-card">
      <span class="smoke-repo">${s.repo}</span>
      <span class="smoke-detail"> — ${s.totalFailures} failure(s), latest: ${daysAgo(s.latest.updatedAt)}</span>
      <button class="btn-agent" onclick="copyAgentFix('${s.repo}', '${s.latest.url}')">🤖 Send to agent</button>
    </div>
  `).join('');
}

// Agent brief
function renderAgentBrief() {
  document.getElementById('generated-at').textContent = formatDate(data.generatedAt);
  document.getElementById('agent-brief').textContent = data.agentBrief;
  
  document.getElementById('copy-brief').addEventListener('click', () => {
    navigator.clipboard.writeText(data.agentBrief);
    const btn = document.getElementById('copy-brief');
    btn.textContent = '✓ Copied!';
    btn.classList.add('copied');
    setTimeout(() => {
      btn.textContent = 'Copy agent brief';
      btn.classList.remove('copied');
    }, 2000);
  });
}

// Copy agent fix for specific issue
window.copyAgentFix = function(repo, url) {
  const prompt = `Fix the staging smoke test failure in ${repo}. The issue is at ${url}. Check the latest CI logs, identify the root cause, and propose a fix. Do not merge without my approval.`;
  navigator.clipboard.writeText(prompt);
  alert(`Copied agent prompt for ${repo}!`);
};

// Triage an issue via Copilot
window.triageIssue = async function(repo, number, btn) {
  const action = data.topActions.find(a => a.repo === repo && a.number === number)
    || Object.values(data.queues).flat().find(i => i.repo === repo && i.number === number);
  const title = action?.title || '';

  btn.disabled = true;
  btn.textContent = '⏳ Triaging...';

  try {
    const res = await fetch('/api/triage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo, number, title }),
    });
    const result = await res.json();
    if (result.ok) {
      btn.textContent = '✅ Done';
      btn.classList.add('triaged');
      // Mark as no longer needing triage locally
      if (action) action.needsTriage = false;
    } else {
      btn.textContent = '❌ Failed';
      setTimeout(() => { btn.textContent = '✨ Triage'; btn.disabled = false; }, 3000);
    }
  } catch (e) {
    console.error(e);
    btn.textContent = '❌ Failed';
    setTimeout(() => { btn.textContent = '✨ Triage'; btn.disabled = false; }, 3000);
  }
};

// Re-render all sections with current data
function renderAll() {
  renderStats();
  renderAgentBrief();
  renderTopActions();
  renderQueues();
  renderSmokeTests();
}

// Refresh button
function initRefresh() {
  const btn = document.getElementById('refresh-btn');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = '⏳ Refreshing...';
    try {
      const res = await fetch('/api/refresh', { method: 'GET' });
      if (res.ok) {
        const result = await res.json();
        if (result.data) {
          data = result.data;
          renderAll();
        }
        if (result.changes && result.changes.length > 0) {
          showChanges(result.changes);
        } else {
          btn.textContent = '✅ No changes';
        }
        setTimeout(() => { btn.textContent = '🔄 Refresh'; btn.disabled = false; }, 2000);
      } else {
        btn.textContent = '❌ Failed';
        setTimeout(() => { btn.textContent = '🔄 Refresh'; btn.disabled = false; }, 3000);
      }
    } catch (e) {
      btn.textContent = '❌ Failed';
      console.error(e);
      setTimeout(() => { btn.textContent = '🔄 Refresh'; btn.disabled = false; }, 3000);
    }
  });
}

function showChanges(changes) {
  // Remove any existing toast
  document.querySelector('.changes-toast')?.remove();

  const toast = document.createElement('div');
  toast.className = 'changes-toast';
  toast.innerHTML = `
    <strong>What changed:</strong>
    <ul>${changes.map(c => {
      if (c.url) {
        return `<li><a href="${c.url}" target="_blank">${c.text}</a></li>`;
      }
      return `<li>${c.text}</li>`;
    }).join('')}</ul>
    <button class="btn-dismiss" onclick="this.parentElement.remove()">✕</button>
  `;
  document.body.prepend(toast);
}

// Init
initRefresh();
renderAll();
