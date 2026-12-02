(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ProgressSource = window.KnowledgeLive?.EventSource || EventSource;
  const all = selector => [...document.querySelectorAll(selector)];
  const titles = { home: '首页', work: '开始工作', team: 'AI 团队', memory: '长期记忆', projects: '项目', search: '知识检索', activity: '活动记录' };
  const modules = { terminal: 'Agent 工作台', vectorHub: '知识索引', eventBridge: '开发事件', engine: '知识引擎' };
  // The workflow module is optional until its public release is pinned: an
  // absent package is "未安装" (informational), never a service failure of
  // the four pinned runtimes, so it renders separately from `modules`.
  const frames = {
    terminal: { id: 'workFrame', url: '/modules/terminal/agent-terminal/?embed=1&apiBase=/api/terminal&transport=live', view: 'work', ready: false },
    eventBridge: { id: 'bridgeFrame', url: '/modules/eventbridge/?embed=1&apiBase=/api/eventbridge', view: 'activity', ready: false },
    engine: { id: 'engineFrame', url: '/modules/engine/?embed=1&apiBase=/api/engine', ready: false },
    workflow: { id: 'workflowFrame', url: '/workflow-ui/?embed=1&apiBase=/api/workflow', view: 'team', ready: false },
  };
  const knowledgePanel = { providerId: 'kb.knowledge.references', version: 0, registered: false, registering: false, failed: false, error: null, panelId: '', pending: null, sending: null, queued: false, deliveredPanelId: '' };
  const panelRequests = new Map();
  let panelRequestSeq = 0;
  const state = {
    brain: { id: 'brain-default', name: '我的智脑', domains: [] }, root: '', projects: [], projectId: localStorage.getItem('kb.project') || '', view: 'home',
    health: {}, snapshot: { projects: [], runs: [], events: [], memories: [] }, engineAvailable: false, epoch: 0, contexts: new Map(), stream: null, importId: '', preflight: null, preflightEpoch: 0,
    overview: null, overviewError: null, overviewLoading: false, overviewEpoch: 0,
    groups: { items: [], total: 0, loading: false, epoch: 0 },
    memory: { tab: 'library', folder: 'all', q: '', items: [], total: 0, cursors: [null], page: 0, loading: false, epoch: 0 },
    candidates: { items: [], total: 0, cursors: [null], page: 0, projectFilter: null, loading: false, epoch: 0 },
    projects: [], projectsPage: { q: '', domain: '', items: [], total: 0, cursors: [null], page: 0, loading: false, epoch: 0, detail: null },
    detailGroups: { detail: null, epoch: 0 },
    search: { q: '', draft: '', projectId: '', scope: 'brain', type: 'all', mode: 'fast', pack: null, done: false, results: [], page: 0, loading: false, epoch: 0, request: null },
    activityFilter: 'all', activityTab: 'updates', activityProject: null, activityBefore: null, activityPage: null, runDetails: new Map(),
    pendingOpenRun: '',
    teamSummary: { data: null, error: null, loading: false, epoch: 0 },
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const activeProject = () => state.projects.find(p => p.projectId === state.projectId);
  const domainName = id => state.brain.domains.find(d => d.id === id)?.name || '未分组';
  const projectName = id => state.projects.find(p => p.projectId === id)?.name || id;
  const time = value => value ? new Date(value).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const clamp2 = text => String(text || '').replace(/\n\s*\n/g, '\n');
  const recoveryLabel = run => {
    const recovery = run.recovery;
    if (['failed', 'index-pending'].includes(run.state)) {
      // 与 retry-scheduler 对齐：数据错误、无待执行恢复、暂停或耗尽预算都是
      // 「需要处理」；配置问题「等待配置」；只有已有下一次自动恢复安排才显示
      // 「自动恢复中」。data-failed 从不安排 nextRetryAt，不能落进自动恢复。
      if (!recovery) return '需要处理';
      if (recovery.kind === 'config-blocked') return '等待配置';
      if (recovery.budgetExhaustedAt || recovery.paused) return '需要处理';
      if (recovery.kind === 'data-failed' || !recovery.nextRetryAt) return '需要处理';
      return '自动恢复中';
    }
    return '';
  };
  const label = run => run.state === 'queued' && run.phase === 'waiting-previous' ? '等待前一条提交恢复'
    : ['failed', 'index-pending'].includes(run.state) ? `${({ failed: '知识维护失败', 'index-pending': '知识索引待修复' })[run.state]} · ${recoveryLabel(run)}`
    : ({ queued: '排队', running: '知识维护中', succeeded: '知识已更新 · 可检索', cancelled: '已取消' })[run.state] || run.state;
  const badge = (text, status = '') => `<span class="status ${esc(status)}">${esc(text)}</span>`;
  let toastTimer, refreshTimer, preflightTimer, logStream, logEpoch = 0, referenceEpoch = 0, snapshotEpoch = 0, registryEpoch = 0, registryPromise = null, resumeImport = false, unbindProjectId = '', unbinding = false;
  let captureEpoch = 0, captureBusy = false;
  let registryStream = null, registryReceipt = null, registryRefreshTimer;
  let toastUndo = null;
  async function api(url, options = {}) {
    const { allowNotReady, signal, timeoutMs = (options.method || 'GET') === 'GET' && !url.includes('pick-folder') ? 8000 : 0, ...init } = options;
    if (init.body && typeof init.body !== 'string') init.body = JSON.stringify(init.body);
    if (init.body) init.headers = { 'Content-Type': 'application/json', ...init.headers };
    const controller = new AbortController();
    const timer = timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      const response = await fetch(url, { ...init, signal: requestSignal });
      const data = await response.json();
      if (!response.ok || data.ok === false && !allowNotReady) throw Object.assign(new Error(data.error?.message || data.message || (typeof data.error === 'string' ? data.error : `请求失败 (${response.status})`)), { code: data.error?.code || data.error, operationId: data.error?.operationId || response.headers.get('X-Operation-Id') || '' });
      return data;
    } catch (error) { if (controller.signal.aborted) throw new Error('状态读取超时，保留上次内容，请稍后重试。'); throw error; }
    finally { clearTimeout(timer); }
  }
  function toast(text, undo = null) {
    const box = $('toast');
    box.textContent = '';
    const span = document.createElement('span'); span.textContent = text; box.append(span);
    if (undo) { const button = document.createElement('button'); button.textContent = '撤销'; button.dataset.action = 'toast-undo'; box.append(button); toastUndo = undo; }
    box.hidden = false; clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; toastUndo = null; }, 6000);
  }
  function on(id, event, callback) { $(id).addEventListener(event, e => Promise.resolve(callback(e)).catch(error => toast(error.message))); }
  function post(key, message) { const frame = frames[key]; if (frame.ready) $(frame.id).contentWindow.postMessage(message, location.origin); }
  function postTheme(key) {
    if (!frames[key].ready) return;
    const root = document.documentElement;
    const message = { type: 'kb:theme', theme: root.dataset.theme };
    if (key === 'workflow') {
      const style = getComputedStyle(root);
      const tokens = ['page', 'surface', 'surface2', 'line', 'text', 'muted', 'accent', 'accent-soft', 'good', 'bad', 'bad-soft'];
      message.palette = Object.fromEntries(tokens.map(token => [token, style.getPropertyValue('--' + token).trim()]));
    }
    post(key, message);
  }
  function initializeFrame(key) { const frame = frames[key]; if (!frame.initialized) { $(frame.id).src = frame.url; frame.initialized = true; } }
  function frameVisible(key) {
    if (key === 'engine') return $('engineDialog').open;
    if (key === 'eventBridge') return state.view === 'activity' && state.activityTab === 'sessions';
    return key === 'terminal' && state.view === frames.terminal.view;
  }
  function frameContext(key) {
    const project = activeProject();
    const frame = frames[key];
    if (!frame.ready) return;
    const ref = key === 'eventBridge' ? project?.modules?.eventBridge?.projectId || project?.workspacePath : project?.projectId;
    frame.requestId = `${state.epoch}:${key}`;
    const signature = JSON.stringify([state.epoch, ref || '', document.documentElement.dataset.theme, frameVisible(key)]);
    if (frame.contextSignature === signature) return;
    frame.contextSignature = signature;
    postTheme(key);
    post(key, { type: 'kb:select-project', project: ref || '', projectId: project?.projectId || '', requestId: frame.requestId });
    post(key, { type: 'kb:visibility', visible: frameVisible(key) });
  }
  function knowledgePanelFailed(reason) {
    if (knowledgePanel.failed) return;
    if (knowledgePanel.pending) { clearTimeout(knowledgePanel.pending.timer); knowledgePanel.pending = null; }
    knowledgePanel.failed = true;
    knowledgePanel.error = reason;
    knowledgePanel.sending = null; knowledgePanel.queued = false;
    if (knowledgePanel.panelId) toast('知识引用暂时无法加载，请关闭引用标签后重试。');
  }
  function panelRequest(type, payload, timeoutMs = 6000) {
    if (!frames.terminal.ready) return Promise.resolve({ ok: false, code: 'NOT_READY', error: '终端尚未就绪' });
    return new Promise(resolve => {
      const requestId = `kpanel-${++panelRequestSeq}`;
      const timer = setTimeout(() => { if (panelRequests.has(requestId)) { panelRequests.delete(requestId); resolve({ ok: false, code: 'TIMEOUT', error: '面板响应超时' }); } }, timeoutMs);
      panelRequests.set(requestId, reply => { clearTimeout(timer); resolve(reply); });
      post('terminal', { type, requestId, ...payload });
    });
  }
  function knowledgePayload(projectId) {
    const context = state.contexts.get(projectId);
    return {
      title: '本次知识引用', projectId: String(projectId || ''), projectName: state.projects.find(project => project.projectId === projectId)?.name || '',
      theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
      status: context?.status || 'not-retrieved',
      references: (context?.references || []).slice(0, 50).map(r => ({
        entryId: String(r.entryId || ''), title: String(r.title || r.entryId || ''),
        text: String(r.text || '').slice(0, 800), source: `${r.projectId ? projectName(r.projectId) : ''} / ${r.entryId || ''}`,
      })),
    };
  }
  async function resetKnowledgePanel() {
    if (knowledgePanel.registering) return;
    knowledgePanel.registering = true;
    knowledgePanel.registered = false; knowledgePanel.failed = false; knowledgePanel.error = null;
    knowledgePanel.panelId = ''; knowledgePanel.version = 0;
    knowledgePanel.ready = false;
    knowledgePanel.sending = null; knowledgePanel.queued = false; knowledgePanel.deliveredPanelId = '';
    if (knowledgePanel.pending) { clearTimeout(knowledgePanel.pending.timer); knowledgePanel.pending = null; }
    try {
      const reply = await panelRequest('kb:panel/register', { panel: {
        providerId: knowledgePanel.providerId, panelType: 'knowledge', title: '本次知识引用',
        url: '/knowledge-panel.html', capabilities: ['read-only'], multiInstance: 'single', appliesTo: { projects: '*' },
      } });
      if (reply.ok) { knowledgePanel.registered = true; if (knowledgePanel.panelId) void pushKnowledgeToPanel(); }
      else if (!knowledgePanel.failed) knowledgePanelFailed('注册被拒绝');
    } catch (error) { if (!knowledgePanel.failed) knowledgePanelFailed(error.message); }
    finally { knowledgePanel.registering = false; }
  }
  async function pushKnowledgeToPanel(projectId = state.projectId, panelId = knowledgePanel.panelId) {
    if (!knowledgePanel.registered || knowledgePanel.failed || !projectId || !panelId) return;
    if (knowledgePanel.ready === false) return;
    if (knowledgePanel.sending) { knowledgePanel.queued = true; return; }
    const transfer = { projectId, epoch: state.epoch };
    knowledgePanel.sending = transfer;
    const current = () => knowledgePanel.sending === transfer && state.epoch === transfer.epoch && state.projectId === projectId && knowledgePanel.registered && !knowledgePanel.failed;
    try {
      if (!current() || !panelId) return;
      knowledgePanel.panelId = panelId;
      const version = ++knowledgePanel.version;
      if (knowledgePanel.pending) clearTimeout(knowledgePanel.pending.timer);
      const timer = setTimeout(() => {
        if (knowledgePanel.pending && knowledgePanel.pending.version === version) knowledgePanelFailed('面板未确认内容');
      }, 8000);
      knowledgePanel.pending = { version, projectId, panelId, timer };
      const relayed = await panelRequest('kb:panel/content', { panelId: knowledgePanel.panelId, providerId: knowledgePanel.providerId, version, content: knowledgePayload(projectId) });
      if (current() && !relayed.ok) knowledgePanelFailed('内容投递失败');
    } finally {
      if (knowledgePanel.sending === transfer) {
        knowledgePanel.sending = null;
        if (knowledgePanel.queued) { knowledgePanel.queued = false; void pushKnowledgeToPanel(); }
      }
    }
  }
  function handlePanelState(message) {
    const panel = (message.panels || []).find(p => p.providerId === knowledgePanel.providerId);
    if (!panel) {
      if (knowledgePanel.pending) { clearTimeout(knowledgePanel.pending.timer); knowledgePanel.pending = null; }
      knowledgePanel.panelId = ''; knowledgePanel.deliveredPanelId = '';
      knowledgePanel.ready = false;
      knowledgePanel.failed = false; knowledgePanel.error = null;
      knowledgePanel.sending = null; knowledgePanel.queued = false;
      return;
    }
    if (panel.panelId !== knowledgePanel.panelId) {
      knowledgePanel.failed = false; knowledgePanel.error = null;
      knowledgePanel.deliveredPanelId = '';
    }
    if (panel.panelId) knowledgePanel.panelId = panel.panelId;
    knowledgePanel.ready = panel.ready !== false;
    if (!knowledgePanel.ready) {
      if (knowledgePanel.pending) { clearTimeout(knowledgePanel.pending.timer); knowledgePanel.pending = null; }
      knowledgePanel.deliveredPanelId = '';
      return;
    }
    if (panel.error && panel.error !== 'CONTENT_ACK_ERROR') { knowledgePanelFailed('面板加载失败'); return; }
    if (!knowledgePanel.pending) {
      if (!knowledgePanel.sending && knowledgePanel.deliveredPanelId !== panel.panelId) void pushKnowledgeToPanel(state.projectId, panel.panelId);
      return;
    }
    const pending = knowledgePanel.pending;
    if (pending.projectId !== state.projectId || pending.panelId !== panel.panelId) {
      clearTimeout(pending.timer); knowledgePanel.pending = null;
      if (!knowledgePanel.sending) void pushKnowledgeToPanel(state.projectId, panel.panelId);
      return;
    }
    const ack = panel.content?.ack;
    if (ack && String(ack.version) === String(pending.version)) {
      clearTimeout(pending.timer);
      knowledgePanel.pending = null;
      if (ack.ok && !panel.error) { knowledgePanel.deliveredPanelId = panel.panelId; }
      else knowledgePanelFailed(ack.error || '面板渲染失败');
    } else if (panel.error && panel.error !== 'CONTENT_ACK_ERROR') {
      clearTimeout(pending.timer);
      knowledgePanel.pending = null;
      knowledgePanelFailed('面板加载失败');
    }
  }
  function setView(view) {
    if (!titles[view]) view = 'home';
    const changed = state.view !== view;
    state.view = view;
    history.replaceState(null, '', `#${view}`);
    all('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    all('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
    $('pageTitle').textContent = titles[view];
    if (view === 'work') initializeFrame('terminal');
    if (view === 'activity' && state.activityTab === 'sessions' && activeProject()) initializeFrame('eventBridge');
    if (view === 'team') {
      initializeFrame('workflow');
      if (changed) post('workflow', { type: 'kb:refresh' });
    }
    Object.keys(frames).forEach(key => post(key, { type: 'kb:visibility', visible: frameVisible(key) }));
    render();
    if (view === 'home') { void loadOverview(); void loadTeamSummary(true); }
    if (view === 'memory') { void loadGroups(); void loadMemoryPage(); void loadCandidates(); }
    if (view === 'projects') {
      void loadTeamSummary();
      if (!state.projectsPage.detail) void loadProjectsPage();
    }
    if (view === 'search') renderSearch();
    if (view === 'activity' && (changed || state.activityProject !== state.projectId)) void loadActivityPage();
  }
  function selectProject(id) {
    if (id === state.projectId && activeProject()) return;
    state.projectId = id; state.epoch++;
    if (state.candidates.projectFilter === null) { state.candidates.page = 0; state.candidates.cursors = [null]; }
    state.snapshot.runs = []; state.activityProject = null; state.activityBefore = null; state.runDetails = new Map();
    void refreshSnapshot();
    referenceEpoch++; $('referenceDialog').close();
    if ($('logsDialog').open) loadLogs().catch(error => toast(error.message));
    if (!$('systemDrawer').hidden) loadAgentCapture().catch(error => toast(error.message));
    localStorage.setItem('kb.project', id);
    $('projectSelect').value = id;
    Object.keys(frames).forEach(frameContext);
    if (knowledgePanel.registered && !knowledgePanel.failed && frames.terminal.ready) void pushKnowledgeToPanel(id);
    render(); setView(state.view);
  }
  function renderProjectOptions() {
    $('projectSelect').innerHTML = state.projects.length ? state.projects.map(p => `<option value="${esc(p.projectId)}">${esc(p.name)}</option>`).join('') : '<option value="">尚未导入项目</option>';
    $('projectSelect').disabled = !state.projects.length;
    $('projectSelect').value = state.projectId;
  }
  function render() {
    const project = activeProject();
    $('brainLabel').textContent = state.brain.name; $('homeTitle').textContent = state.brain.name;
    $('breadcrumb').textContent = project ? `${state.brain.name} / ${domainName(project.domainId)} / ${project.name}` : state.brain.name;
    const candidatesTotal = state.overview?.totals?.candidates ?? 0;
    $('memoryCount').textContent = candidatesTotal; $('memoryCount').hidden = !candidatesTotal;
    const needsTotal = state.overview?.needsTotal ?? 0;
    $('homeCount').textContent = needsTotal; $('homeCount').hidden = !needsTotal;
    if (state.view === 'home') renderHome();
    if (state.view === 'projects') renderProjects();
    if (state.view === 'memory') renderMemories();
    if (state.view === 'search') renderSearch();
    if (state.view === 'activity') renderActivity();
    renderSystem();
  }
  // ============ 首页：全局待办 + 候选 + 组合入口 ============
  async function loadOverview(force = false) {
    if (state.overviewLoading && !force) return;
    const epoch = ++state.overviewEpoch;
    state.overviewLoading = true;
    try {
      const overview = await api('/api/engine/overview');
      if (epoch !== state.overviewEpoch) return;
      state.overview = overview; state.overviewError = null;
    } catch (error) {
      if (epoch !== state.overviewEpoch) return;
      state.overviewError = error.message;
    } finally { if (epoch === state.overviewEpoch) state.overviewLoading = false; }
    if (state.view === 'home') renderHome();
    render();
  }
  // AI 团队跨项目摘要（独立工作流模块）。不可达与未安装分开呈现：未安装
  // 是中性提示（第五模块在正式发布前是可选依赖），不冒充服务故障。
  async function loadTeamSummary(includeTasks = false) {
    const epoch = ++state.teamSummary.epoch;
    state.teamSummary.loading = true;
    try {
      const [data, activeTasks] = await Promise.all([
        api('/api/workflow/overview'),
        includeTasks ? api('/api/workflow/workflow-tasks?limit=5').catch(() => null) : null,
      ]);
      if (epoch !== state.teamSummary.epoch) return;
      state.teamSummary.data = data;
      state.teamSummary.tasks = activeTasks && activeTasks.tasks ? activeTasks.tasks.filter(t => !['done', 'cancelled'].includes(t.status)).slice(0, 4) : [];
      state.teamSummary.error = null;
    } catch (error) {
      if (epoch !== state.teamSummary.epoch) return;
      state.teamSummary.data = null; state.teamSummary.tasks = [];
      state.teamSummary.error = error.code === 'MODULE_UNREACHABLE' ? 'MODULE_UNREACHABLE' : error.message;
    } finally {
      if (epoch === state.teamSummary.epoch) state.teamSummary.loading = false;
    }
    if (state.view === 'home') renderHome();
    if (state.view === 'projects') renderProjectTeams();
  }
  const TEAM_PHASE_LABEL = { clarify: '明确任务', plan: '规划', implement: '实现', verify: '程序验证', review: '审查', rework: '整改', deliver: '交付' };
  const TEAM_STATUS_LABEL = { draft: '草稿', ready: '就绪', in_progress: '进行中', verifying: '验证中', in_review: '审查中', done: '已交付', blocked: '受阻', cancelled: '已取消' };
  const TEAM_OBS_LABEL = { connected: '有活动', stale: '久无活动', disconnected: '断开', partial: '部分采集', unknown: '未观测' };
  function teamWorkflowRow(task) {
    const satisfied = task.acceptance ? task.acceptance.filter(a => a.status === 'satisfied' || a.status === 'waived').length : 0;
    const rework = task.reworkItems && task.reworkItems.length ? `<span class="badge warn">整改 ${task.reworkItems.length}</span>` : '';
    const obs = task.observation ? TEAM_OBS_LABEL[task.observation.state] || task.observation.state : '';
    return `<div class="row"><div><b>${esc(task.title)}</b><small>${esc(projectName(task.projectId))} · ${TEAM_PHASE_LABEL[task.phase] || task.phase} · 验收 ${satisfied}/${task.acceptance ? task.acceptance.length : 0} · ${esc(obs)}${task.updatedAt ? ' · ' + time(task.updatedAt) : ''}${task.nextAction ? `<br>下一步：${esc(String(task.nextAction).slice(0, 90))}` : ''}</small></div><div class="actions-row">${rework}<span class="badge ${task.status === 'blocked' ? 'warn' : task.status === 'done' ? 'ok' : 'info'}">${TEAM_STATUS_LABEL[task.status] || task.status}</span></div></div>`;
  }
  function teamSummaryCard() {
    const summary = state.teamSummary;
    const installed = state.health?.workflow?.installed !== false;
    if (summary.error === 'MODULE_UNREACHABLE' && !installed) {
      return `<section class="panel" style="margin-top:24px"><div class="section-heading"><h2>AI 团队工作流</h2></div><p class="small-empty">独立工作流模块尚未安装（可选模块）。安装后这里会显示正在工作的任务、检查与审查状态。</p></section>`;
    }
    if (summary.error) {
      return `<section class="panel" style="margin-top:24px"><div class="section-heading"><h2>AI 团队工作流</h2></div><p class="small-empty">工作流服务不可达（${esc(summary.error)}），任务状态暂不可用；不影响其他知识功能。<button data-action="reload-team-summary">重试</button></p></section>`;
    }
    if (summary.loading && !summary.data) {
      return `<section class="panel" style="margin-top:24px"><div class="section-heading"><h2>AI 团队工作流</h2></div><p class="small-empty">正在读取工作流状态…</p></section>`;
    }
    const data = summary.data;
    if (!data) return '';
    if (!data.team) {
      return `<section class="panel" style="margin-top:24px"><div class="section-heading"><h2>AI 团队工作流</h2><button data-go="team">创建我的团队</button></div><p class="small-empty">还没有 AI 开发团队。创建后这里会实时显示正在工作的任务、程序检查与审查状态。</p></section>`;
    }
    const rows = (summary.tasks || []).map(teamWorkflowRow).join('') || '<p class="small-empty">当前没有进行中的任务。在原生客户端用 pk-team 开始任务，或到 AI 团队页新建。</p>';
    return `<section class="panel" style="margin-top:24px"><div class="section-heading"><h2>AI 团队工作流 · ${esc(data.team.name)}</h2><button data-go="team">查看全部任务</button></div>
      <p class="small-empty">${data.tasks.active} 个进行中 · ${data.tasks.blocked} 个受阻 · ${data.members.enabled}/${data.members.total} 名成员启用</p>
      ${rows}</section>`;
  }
  function needRow(item) {
    if (item.kind === 'run') return `<div class="row"><div><b>${esc(item.title)} · ${esc(projectName(item.projectId))}</b><small>${esc(item.commitSha?.slice(0, 8) || '')} ${esc(item.error?.message || '')}</small></div>${badge(recoveryLabel(item) || '需要处理', 'issue')}<button data-open-run="${esc(item.runId)}" data-run-project="${esc(item.projectId)}">去处理</button></div>`;
    if (item.kind === 'journal') return `<div class="row"><div><b>提交事件消费受阻</b><small>${esc(item.journalId)} · ${esc(item.message)}</small></div>${badge('需要处理', 'issue')}</div>`;
    if (item.kind === 'late-commit') return `<div class="row"><div><b>晚到的旧提交待受控处理</b><small>${esc(projectName(item.projectId))} · ${esc(String(item.commitSha || '').slice(0, 12))}</small></div>${badge('需要处理', 'issue')}</div>`;
    if (item.kind === 'scope-index') return `<div class="row"><div><b>共享知识索引待恢复</b><small>${esc(item.name)} · ${esc(item.message)}</small></div>${badge('需要处理', 'issue')}</div>`;
    return '';
  }
  function renderHome() {
    // The team summary belongs on every home variant: a missing engine or an
    // empty registry must not hide the cross-project task entry.
    if (!state.projectsLoaded) { $('homeContent').innerHTML = (state.projectsError ? '<div class="empty">项目登记读取失败，未把失败当作空知识库。<button data-action="refresh">重试读取</button></div>' : '<div class="empty">正在读取项目登记…</div>') + teamSummaryCard(); return; }
    if (state.overviewError) {
      $('homeContent').innerHTML = `<div class="empty">全局状态读取失败：${esc(state.overviewError)}<br>已保存的待办与记忆不受影响，也不会显示为零待办。<button data-action="reload-overview">重试</button></div>${teamSummaryCard()}`;
      return;
    }
    if (!state.overview) { $('homeContent').innerHTML = '<div class="empty">正在读取全局待办…</div>' + teamSummaryCard(); return; }
    if (!state.projects.length) { $('homeContent').innerHTML = `<div class="empty"><h2>从第一个项目开始</h2><p>选择代码目录和知识目录，保留项目原有文件。</p><button class="primary" data-action="import">导入第一个项目</button></div>${teamSummaryCard()}`; return; }
    const overview = state.overview;
    const needs = overview.needsPreview || [];
    const candidates = overview.candidatesPreview || [];
    const recovering = overview.recoveringPreview || [];
    const groups = overview.groupsPreview || [];
    const needsRows = needs.slice(0, 3).map(needRow).join('') || '<p class="small-empty">目前没有需要你处理的事项。</p>';
    const candidateRows = candidates.slice(0, 3).map(m => `<div class="row"><div><b>${esc(m.title)}</b><small>${esc(clamp2(m.text).slice(0, 120))}</small><small>${m.evidence ? `来源：${esc(projectName(m.evidence.projectId))} · commit ${esc(m.evidence.commitSha.slice(0, 8))}` : '来源：手动添加'}</small></div><button data-action="review-candidate" data-id="${esc(m.id)}">审核</button></div>`).join('') || '<p class="small-empty">没有待确认的记忆。智脑不会自动把项目行为当作你的偏好。</p>';
    const comboCards = groups.slice(0, 4).map(g => `<button class="combo-card" data-action="open-group" data-id="${esc(g.id)}"><div><b>${esc(g.name)}</b><small>${g.memberCount} 条记忆 · ${g.boundProjectCount} 个项目</small></div><span aria-hidden="true">›</span></button>`).join('') || '<p class="small-empty">还没有记忆组合。到「长期记忆」创建第一个组合。</p>';
    $('homeContent').innerHTML = `
      <div class="grid2">
        <section class="panel"><h2>需要处理 ${overview.needsTotal ? badge(overview.needsTotal, 'issue') : ''}</h2>${needsRows}
          ${overview.needsTotal > needs.length ? '<button data-action="activity-needs">查看全部待办</button>' : ''}
          ${overview.totals?.recovering ? `<div class="recovery-banner">${overview.totals?.recovering} 项正在自动恢复，无需操作<button data-action="activity-recovering">查看</button></div>` : ''}
        </section>
        <section class="panel"><h2>待确认记忆 ${overview.totals?.candidates ? badge(overview.totals?.candidates, '') : ''}</h2>${candidateRows}
          ${overview.totals?.candidates > candidates.length ? '<button data-go="memory" data-memory-tab="candidate">查看候选箱</button>' : ''}
        </section>
      </div>
      ${teamSummaryCard()}
      <section class="panel" style="margin-top:24px"><div class="section-heading" style="margin-bottom:12px"><h2>记忆组合</h2><button data-go="memory">管理记忆</button></div><div class="combo-grid">${comboCards}</div></section>`;
  }
  // ============ 长期记忆：组合 + 独立小记忆 + 候选 ============
  async function loadGroups() {
    const epoch = ++state.groups.epoch;
    state.groups.loading = true;
    let groups = state.groups.items;
    try {
      const result = await api('/api/engine/memory-groups?limit=100');
      groups = result.groups;
      if (epoch === state.groups.epoch) {
        state.groups.items = groups;
        state.groups.total = result.total;
      }
    } catch (error) { if (epoch === state.groups.epoch) toast('组合列表读取失败：' + error.message); }
    finally { if (epoch === state.groups.epoch) state.groups.loading = false; }
    if (epoch === state.groups.epoch && state.view === 'memory') renderMemories();
    return groups;
  }
  const groupById = id => state.groups.items.find(g => g.id === id);
  async function loadMemoryPage() {
    const memory = state.memory;
    const epoch = ++memory.epoch;
    memory.loading = true;
    try {
      const params = new URLSearchParams({ status: 'confirmed', limit: '10' });
      if (memory.folder === 'ungrouped') params.set('ungrouped', '1');
      else if (memory.folder !== 'all') params.set('groupId', memory.folder);
      if (memory.q.trim()) params.set('q', memory.q.trim());
      const cursor = memory.cursors[memory.page];
      if (cursor) params.set('cursor', cursor);
      const result = await api('/api/engine/memories?' + params);
      if (epoch !== memory.epoch) return;
      memory.items = result.memories; memory.total = result.total;
      if (result.nextCursor) memory.cursors[memory.page + 1] = result.nextCursor; else memory.cursors.length = memory.page + 1;
    } catch (error) { if (epoch === memory.epoch) toast('记忆列表读取失败：' + error.message); }
    finally { if (epoch === memory.epoch) memory.loading = false; }
    if (state.view === 'memory') renderMemories();
  }
  const candidateProjectId = () => state.candidates.projectFilter ?? activeProject()?.projectId ?? '';
  const candidateSourceProjectId = memory => memory.evidence?.projectId || null;
  async function projectCandidates(projectId) {
    const params = new URLSearchParams({ status: 'candidate', sourceProjectId: projectId });
    const result = await api('/api/engine/memories?' + params);
    return result.memories.filter(memory => candidateSourceProjectId(memory) === projectId)
      .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')) || a.id.localeCompare(b.id));
  }
  async function loadCandidates() {
    const candidates = state.candidates;
    const epoch = ++candidates.epoch;
    candidates.loading = true;
    const projectId = candidateProjectId();
    if (state.view === 'memory' && state.memory.tab === 'candidate') renderMemories();
    try {
      if (projectId) {
        const items = await projectCandidates(projectId);
        if (epoch !== candidates.epoch) return;
        candidates.total = items.length;
        candidates.page = Math.min(candidates.page, Math.max(0, Math.ceil(items.length / 10) - 1));
        const start = candidates.page * 10;
        candidates.items = items.slice(start, start + 10);
        candidates.cursors = Array.from({ length: Math.ceil(items.length / 10) }, (_, page) => page * 10);
      } else {
        const params = new URLSearchParams({ status: 'candidate', limit: '10' });
        const cursor = candidates.cursors[candidates.page];
        if (cursor) params.set('cursor', cursor);
        const result = await api('/api/engine/memories?' + params);
        if (epoch !== candidates.epoch) return;
        candidates.items = result.memories; candidates.total = result.total;
        if (result.nextCursor) candidates.cursors[candidates.page + 1] = result.nextCursor; else candidates.cursors.length = candidates.page + 1;
      }
    } catch (error) { if (epoch === candidates.epoch) toast('候选列表读取失败：' + error.message); }
    finally { if (epoch === candidates.epoch) candidates.loading = false; }
    if (state.view === 'memory') renderMemories();
  }
  function memoryCard(m) {
    const scopeText = m.groups?.length ? `组合：${m.groups.map(g => esc(g.name)).join('、')}` : '未归组合';
    const statusBadge = m.targetAvailable === false ? badge('目标已失效，不会注入', 'issue') : m.syncStatus === 'pending' ? badge('写入待恢复', 'issue') : '';
    return `<article class="memory-item"><button class="reference" data-action="memory-detail" data-id="${esc(m.id)}"><b>${esc(m.title)}</b><small>${esc(clamp2(m.text).slice(0, 160))}</small><small>${scopeText}</small></button><div class="actions">${statusBadge}<button data-action="memory-edit" data-id="${esc(m.id)}">编辑</button><button data-action="memory-groups" data-id="${esc(m.id)}">组合归属</button>${m.sourceType !== 'manual' ? `<button data-action="memory-evidence" data-id="${esc(m.id)}">查看依据</button>` : ''}<button data-action="memory-delete" data-id="${esc(m.id)}">删除</button></div></article>`;
  }
  function pagerUi(kind, page, total, pageSize) {
    const pages = Math.max(1, Math.ceil(total / pageSize));
    if (total <= pageSize && page === 0) return '';
    return `<div class="pager"><span>${total ? page * pageSize + 1 : 0}–${Math.min((page + 1) * pageSize, total)} / ${total}</span><div class="actions"><button data-page="${kind}" data-value="${page - 1}" ${page === 0 ? 'disabled' : ''}>上一页</button><span>${page + 1} / ${pages}</span><button data-page="${kind}" data-value="${page + 1}" ${page + 1 >= pages ? 'disabled' : ''}>下一页</button></div></div>`;
  }
  function renderMemories() {
    if (!state.engineAvailable) { $('memoryContent').innerHTML = '<div class="empty">知识引擎暂时不可用。未读取到的记忆不会显示为已确认。</div>'; return; }
    const memory = state.memory, candidates = state.candidates;
    if (memory.tab === 'candidate') {
      const projectId = candidateProjectId();
      const projectOptions = ['<option value="">全部项目</option>', ...state.projects.map(project => `<option value="${esc(project.projectId)}" ${project.projectId === projectId ? 'selected' : ''}>${esc(project.name)}</option>`)].join('');
      const rows = candidates.items.map(m => `<div class="row"><div><b>${esc(m.title)}</b><small>${esc(clamp2(m.text).slice(0, 140))}</small><small>${m.evidence ? `来源：${esc(projectName(m.evidence.projectId))} · ${esc(m.evidence.commitSha.slice(0, 8))}` : '来源：手动添加'}</small></div><button class="primary" data-action="review-candidate" data-id="${esc(m.id)}">审核</button></div>`).join('');
      $('memoryContent').innerHTML = `<div class="segmented" style="margin-bottom:20px"><button data-memory-tab="library">记忆库</button><button class="active" data-memory-tab="candidate">候选箱 ${candidates.total || ''}</button></div>
        <label>按项目查看<select id="candidateProjectFilter">${projectOptions}</select></label>
        ${candidates.loading ? '<p class="small-empty">正在读取候选…</p>' : rows || '<div class="empty small-empty">这个范围内没有待确认的记忆。</div>'}
        ${pagerUi('candidate', candidates.page, candidates.total, 10)}`;
      return;
    }
    const current = memory.folder !== 'all' && memory.folder !== 'ungrouped' ? groupById(memory.folder) : null;
    const folderName = current ? current.name : memory.folder === 'ungrouped' ? '未归组合' : '全部记忆';
    const folders = `<aside class="memory-folders">
        <button class="${memory.folder === 'all' ? 'active' : ''}" data-folder="all">全部记忆</button>
        <button class="${memory.folder === 'ungrouped' ? 'active' : ''}" data-folder="ungrouped">未归组合</button>
        <hr>
        ${state.groups.items.map(g => `<button class="${memory.folder === g.id ? 'active' : ''}" data-folder="${esc(g.id)}">${esc(g.name)} <small>${g.memberCount}</small></button>`).join('')}
        <hr>
        <button data-action="new-group">＋ 新建组合</button>
      </aside>`;
    const header = `<div class="section-heading" style="margin-bottom:12px"><div><h2>${esc(folderName)}</h2><p>${current ? `<button class="link-button" data-action="group-projects" data-id="${esc(current.id)}">应用到项目（${current.boundProjectCount}）</button>` : memory.folder === 'ungrouped' ? '不在任何组合中的记忆；加入组合并应用到项目后生效。' : '包含全部已确认记忆；同一记忆被多处引用时只保留一条。'}</p></div>
      <div class="actions">${current ? `<button data-action="group-settings" data-id="${esc(current.id)}">组合设置</button><button data-action="add-existing" data-id="${esc(current.id)}">选入已有记忆</button>` : ''}<button class="primary" data-action="new-memory">＋ 添加记忆</button></div></div>`;
    const items = memory.items.map(m => memoryCard(m)).join('') || '<div class="empty small-empty">没有匹配的记忆。</div>';
    $('memoryContent').innerHTML = `<div class="segmented" style="margin-bottom:20px"><button class="active" data-memory-tab="library">记忆库</button><button data-memory-tab="candidate">候选箱 ${state.overview?.totals?.candidates || ''}</button></div>
      <div class="memory-layout">${folders}<section class="memory-main">
        ${header}
        <div class="actions" style="margin-bottom:16px"><input id="memoryQuery" placeholder="查找记忆标题或内容" aria-label="查找记忆" value="${esc(memory.q)}" style="flex:1"></div>
        <div class="memory-list">${items}</div>
        ${pagerUi('memory', memory.page, memory.total, 10)}
      </section></div>`;
  }
  // ============ 项目：服务端分页 + 组合标签 + 生效记忆 ============
  async function loadProjectsPage() {
    const projects = state.projectsPage;
    const epoch = ++projects.epoch;
    projects.loading = true;
    try {
      const params = new URLSearchParams({ limit: '20' });
      if (projects.q.trim()) params.set('q', projects.q.trim());
      if (projects.domain) params.set('domain', projects.domain);
      const cursor = projects.cursors[projects.page];
      if (cursor) params.set('cursor', cursor);
      const result = await api('/api/projects/page?' + params);
      if (epoch !== projects.epoch) return;
      projects.items = result.projects; projects.total = result.total;
      if (result.nextCursor) projects.cursors[projects.page + 1] = result.nextCursor; else projects.cursors.length = projects.page + 1;
      await Promise.allSettled(result.projects.map(async p => {
        try { const groups = await api(`/api/engine/projects/${encodeURIComponent(p.projectId)}/memory-groups`); if (epoch === projects.epoch) p.groups = groups.groups; } catch { if (epoch === projects.epoch) p.groups = []; }
      }));
    } catch (error) { if (epoch === projects.epoch) toast('项目列表读取失败：' + error.message); }
    finally { if (epoch === projects.epoch) projects.loading = false; }
    if (state.view === 'projects') renderProjects();
  }
  async function openProjectDetail(projectId) {
    state.projectsPage.detail = projectId;
    state.detailGroups.loadingDetail = projectId;
    try { await Promise.all([loadProjectsPage(), loadDetail(projectId)]); }
    finally { if (state.detailGroups.loadingDetail === projectId) state.detailGroups.loadingDetail = null; }
    renderProjects();
  }
  async function loadDetail(projectId) {
    const epoch = ++state.detailGroups.epoch;
    const detail = { projectId, groups: [], effective: { items: [], total: 0, cursors: [null], page: 0 } };
    state.detailGroups.detail = detail;
    state.detailGroups.loadingDetail = projectId;
    try {
      const [groups, effective] = await Promise.all([
        api(`/api/engine/projects/${encodeURIComponent(projectId)}/memory-groups`),
        api(`/api/engine/projects/${encodeURIComponent(projectId)}/effective-memories?limit=10`),
      ]);
      if (epoch !== state.detailGroups.epoch) return;
      detail.groups = groups.groups;
      detail.effective.items = effective.memories; detail.effective.total = effective.total;
      if (effective.nextCursor) detail.effective.cursors[1] = effective.nextCursor;
    } catch (error) { if (epoch === state.detailGroups.epoch) toast('项目详情读取失败：' + error.message); }
    if (state.view === 'projects') renderProjects();
  }
  async function loadDetailEffectivePage() {
    const detail = state.detailGroups.detail;
    if (!detail) return;
    const epoch = state.detailGroups.epoch;
    const cursor = detail.effective.cursors[detail.effective.page];
    try {
      const params = new URLSearchParams({ limit: '10' });
      if (cursor) params.set('cursor', cursor);
      const effective = await api(`/api/engine/projects/${encodeURIComponent(detail.projectId)}/effective-memories?` + params);
      if (epoch !== state.detailGroups.epoch) return;
      detail.effective.items = effective.memories; detail.effective.total = effective.total;
      if (effective.nextCursor) detail.effective.cursors[detail.effective.page + 1] = effective.nextCursor; else detail.effective.cursors.length = detail.effective.page + 1;
    } catch (error) { toast('生效记忆读取失败：' + error.message); }
    renderProjects();
  }
  function groupTag(group, projectId) {
    return `<span class="group-tag" draggable="true" data-drag-group="${esc(group.id)}" data-project="${esc(projectId)}"><span>${esc(group.name)}</span><button data-action="unlink-group" data-id="${esc(group.id)}" data-project="${esc(projectId)}" aria-label="从项目移除组合 ${esc(group.name)}" draggable="false">×</button></span>`;
  }
  function projectHasTeam(projectId) {
    return state.teamSummary.data?.projects?.some(project => project.projectId === projectId && project.enabled);
  }
  function projectTeamActions(projectId) {
    const { data, error } = state.teamSummary;
    if (error) return '<button class="link-button" data-action="reload-project-teams">团队状态读取失败 · 重试</button>';
    if (!data) return '<small>正在读取团队…</small>';
    if (!data.team) return '<button data-go="team">创建团队</button>';
    const id = esc(projectId);
    if (!projectHasTeam(projectId)) return `<button data-action="project-team" data-id="${id}">＋ 团队</button>`;
    const name = esc(data.team.name);
    return `<span class="group-tag team-tag"><span>团队 · ${name}</span><button data-action="project-team" data-id="${id}" aria-label="解除挂载团队 ${name}" title="解除挂载">×</button></span>`;
  }
  function projectTeamControl(projectId) {
    return `<div data-project-team="${esc(projectId)}">${projectTeamActions(projectId)}</div>`;
  }
  function renderProjectTeams() {
    all('[data-project-team]').forEach(control => {
      control.innerHTML = projectTeamActions(control.dataset.projectTeam);
    });
  }
  function renderProjects() {
    const detailId = state.projectsPage.detail;
    const detailLoading = state.detailGroups.loadingDetail === detailId;
    if (detailId && detailLoading && state.detailGroups.detail?.projectId === detailId) return renderProjectDetail();
    if (detailId && !detailLoading && state.projectsPage.items.some(p => p.projectId === detailId) && state.detailGroups.detail?.projectId === detailId) return renderProjectDetail();
    if (!detailLoading) state.projectsPage.detail = null;
    const rows = state.projectsPage.items.map(p => `<div class="project-row" data-drop-project="${esc(p.projectId)}">
        <div class="project-name"><button class="link-button" data-action="project-detail" data-id="${esc(p.projectId)}">${esc(p.name)}</button><small>${esc(domainName(p.domainId))}</small></div>
        <div class="group-tags">${(p.groups || []).slice(0, 3).map(g => groupTag(g, p.projectId)).join('') || '<small>未挂载组合</small>'}${(p.groups || []).length > 3 ? `<button class="link-button" data-action="project-detail" data-id="${esc(p.projectId)}">＋${p.groups.length - 3}</button>` : ''}</div>
        <button data-action="project-groups" data-id="${esc(p.projectId)}">＋ 组合</button>
        ${projectTeamControl(p.projectId)}
      </div>`).join('') || '<div class="empty small-empty">没有匹配的项目。</div>';
    $('projectsContent').innerHTML = `
      <div class="actions" style="margin-bottom:16px">
        <input id="projectQuery" placeholder="搜索全部项目（名称或目录）" aria-label="搜索项目" value="${esc(state.projectsPage.q)}" style="flex:1">
        <select id="projectDomainFilter" aria-label="按领域筛选"><option value="">全部领域</option>${state.brain.domains.map(d => `<option value="${esc(d.id)}" ${state.projectsPage.domain === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
      </div>
      <div class="dragbar" data-unlink-drop><span>拖动组合到项目行可应用；把项目上的标签拖回这里解除</span>${state.groups.items.map(g => `<button draggable="true" data-drag-group="${esc(g.id)}" data-action="group-projects" data-id="${esc(g.id)}">${esc(g.name)}</button>`).join('')}</div>
      ${rows}
      ${pagerUi('projects', state.projectsPage.page, state.projectsPage.total, 20)}`;
  }
  function renderProjectDetail() {
    const detail = state.detailGroups.detail;
    const project = state.projectsPage.items.find(p => p.projectId === detail.projectId);
    if (!project) { state.projectsPage.detail = null; return renderProjects(); }
    const effective = detail.effective;
    const items = effective.items.map(m => `<article class="memory-item"><button class="reference" data-action="memory-detail" data-id="${esc(m.id)}"><b>${esc(m.title)}</b><small>${esc(clamp2(m.text).slice(0, 160))}</small><small>${(m.sources || []).map(s => esc(s.groupName)).join(' · ')}</small></button></article>`).join('') || '<div class="empty small-empty">为项目添加组合后，在这里查看生效记忆。</div>';
    $('projectsContent').innerHTML = `
      <div class="section-heading"><button class="link-button" data-action="project-list">‹ 返回项目列表</button><div class="actions"><button data-action="unbind">解绑并保留数据</button><button data-action="edit-project" data-id="${esc(project.projectId)}">项目设置</button></div></div>
      <h2>${esc(project.name)}</h2><p>${esc(domainName(project.domainId))}</p>
      <div class="detail-path">${esc(project.workspacePath)}</div>
      <section class="panel" style="margin-top:20px"><div class="section-heading" style="margin-bottom:12px"><h2>使用的组合</h2><button data-action="project-groups" data-id="${esc(project.projectId)}">＋ 添加组合</button></div>
        <div class="group-tags">${detail.groups.map(g => groupTag(g, project.projectId)).join('') || '<small>尚未添加组合</small>'}</div></section>
      <section class="panel" style="margin-top:20px"><div class="section-heading"><h2>AI 团队</h2>${projectTeamControl(project.projectId)}</div></section>
      <section class="panel" style="margin-top:20px"><div class="section-heading"><h2>生效记忆 <small>${effective.total} 条 · 已按记忆去重</small></h2>
        <button data-action="export-memories" data-id="${esc(project.projectId)}" ${effective.total ? '' : 'disabled'}>导出 Markdown</button></div>
        <div class="memory-list">${items}</div>
        ${pagerUi('effective', effective.page, effective.total, 10)}</section>`;
  }
  async function exportProjectMemories(projectId) {
    const project = state.projectsPage.items.find(item => item.projectId === projectId);
    if (!project) return;
    const items = new Map(), cursors = new Set();
    let cursor = null, total = null;
    do {
      const params = new URLSearchParams({ limit: '100' });
      if (cursor) params.set('cursor', cursor);
      const page = await api(`/api/engine/projects/${encodeURIComponent(projectId)}/effective-memories?${params}`);
      total ??= page.total;
      if (page.total !== total || (page.nextCursor && cursors.has(page.nextCursor))) throw new Error('生效记忆列表已变化，请重新导出。');
      for (const memory of page.memories) items.set(memory.id, memory);
      cursor = page.nextCursor;
      if (cursor) cursors.add(cursor);
    } while (cursor);
    if (items.size !== total) throw new Error('生效记忆列表已变化，请重新导出。');
    const memories = [...items.values()].filter(memory => memory.syncStatus === 'ready' && memory.targetAvailable && memory.sources.some(source => source.kind === 'group'));
    if (!memories.length) return toast('当前没有已同步的生效记忆。');
    const sections = memories.map(memory => {
      const sources = memory.sources.map(source => source.groupName);
      const provenance = memory.evidence ? [projectName(memory.evidence.projectId), memory.evidence.entryId, memory.evidence.commitSha].filter(Boolean).join(' / ') : '';
      return `## ${memory.title}\n\n${memory.text}\n\n生效来源：${sources.join('、')}${provenance ? `\n\n依据：${provenance}` : ''}\n`;
    });
    const markdown = `# ${project.name.replace(/[\r\n]+/g, ' ')} · 生效记忆\n\n${sections.join('\n')}`;
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim() || 'project'}-MEMORY.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  // ============ 检索：真实引擎 API ============
  const searchTitle = item => String(item.title || item.entryId || '来源').replace(/^\s*\*\*(.*?)\*\*\s*$/, '$1');
  function searchSourceButton(kind, index, text, className, label) {
    return `<button type="button" class="${className}" data-action="search-pack-source" data-kind="${kind}" data-index="${index}"${label ? ` aria-label="${esc(label)}"` : ''}>${text}</button>`;
  }
  function renderSearchPack(pack, type, query) {
    const heading = pack.mode === 'agentic' ? '智能检索' : '快速检索';
    // Which recall took part. A file fallback means the vector service could
    // not be used for this scope at all.
    const backend = pack.status === 'file-fallback' ? '文件检索' : pack.backend === 'hybrid+markdown-truth' ? '向量+词法' : pack.backend ? '仅词法' : '';
    const reasons = {
      'model-unavailable': '检索模型不可用。可在「系统状态 → 智能上下文」检查模型配置。',
      'model-rate-limited': '检索模型请求受限。',
      'model-busy': '检索模型正在处理其他请求。',
      'model-failed': '检索模型请求失败。',
      'invalid-model-output': '检索模型未返回可核对的答案格式。',
      'model-output-limit': '检索模型的回复被输出上限截断。可在「系统状态 → 智能上下文」换一个模型。',
      deadline: '检索达到设定时限。',
      'input-budget': '检索达到上下文预算，可能还有相关资料。',
      'tool-budget': '检索达到读取预算，可能还有相关资料。',
      'search-unavailable': '当前无法读取知识文件。',
    };
    const facts = pack.facts || [];
    const numbers = new Map(facts.map((fact, index) => [fact.id, index]));
    const points = (pack.answer?.points || []).filter(point => point.evidenceIds?.length && point.evidenceIds.every(id => numbers.has(id)));
    const status = points.length ? (pack.answer.partial ? '已找到部分答案' : '已找到答案')
      : { ready: '已找到相关资料', partial: '已找到相关资料', degraded: '基础检索结果', no_reliable_match: '暂无可靠匹配' }[pack.packStatus];
    const providerStatus = pack.budget?.unusableReplies?.findLast(reply => reply.error === pack.degraded)?.providerStatus;
    const reason = pack.degraded === 'model-failed' && Number.isInteger(providerStatus)
      ? `检索模型请求失败（服务商 HTTP ${providerStatus}）。` : reasons[pack.degraded];
    const answer = points.length ? `<section class="search-answer" aria-label="检索回答"><h2>回答</h2><ul>${points.map(point => {
      const sources = point.evidenceIds.map(id => {
        const index = numbers.get(id);
        return searchSourceButton('fact', index, `[${index + 1}]`, 'search-citation', `查看来源 ${index + 1} ${searchTitle(facts[index])}`);
      }).join('');
      return `<li><span>${esc(point.text)}</span>${sources}</li>`;
    }).join('')}</ul></section>` : '';
    const sourceRows = facts.map((fact, index) => {
      const source = [fact.spaceId?.startsWith('project:') ? projectName(fact.projectId) : fact.spaceId?.startsWith('domain:') ? '领域知识' : '共享知识', fact.entryId,
        fact.commitSha ? `提交 ${fact.commitSha.slice(0, 8)}` : ''].filter(Boolean).join(' / ');
      return `<article class="result-row">${searchSourceButton('fact', index, `<b>[${index + 1}] ${esc(searchTitle(fact))}</b><small>${esc(source)}</small>${points.length ? '' : `<p>${esc(clamp2(fact.text))}</p>`}`, 'reference')}</article>`;
    }).join('');
    const memories = (pack.memories || []).map((item, index) => `<article class="result-row">${searchSourceButton('memory', index,
      `<b>${esc(searchTitle(item))}</b><small>${esc(clamp2(item.text))}</small>`, 'reference')}<small>${item.policy === 'always' ? '强制约束' : '适用记忆'}</small></article>`).join('');
    const gaps = (pack.knowledgeGaps || [])
      .filter(gap => type === 'memory' || (gap.code !== 'incomplete-constraints'
        && (gap.code !== 'missing-knowledge' || !points.length && !(pack.degraded && facts.length))))
      .map(gap => `<li>${esc(gap.message)}</li>`).join('');
    const conflicts = pack.conflictingEvidence?.length ? '<p>部分资料与当前要求可能冲突，请核对来源。</p>' : '';
    const omitted = pack.omittedMemoryIds?.length ? `<p>${esc(pack.omittedMemoryIds.join(', '))}</p>` : '';
    // The first query of the first round is the question itself; what follows
    // is what the plan step split it into.
    const rounds = (pack.searchTrace?.rounds || []).filter(round => round && Array.isArray(round.queries));
    const trace = type === 'memory' || !rounds.length ? '' : `<details class="search-trace"><summary>检索过程</summary><ol>${rounds.map((round, index) => {
      const startsWithQuestion = index === 0 && round.queries[0] === query;
      const keywords = round.queries.slice(startsWithQuestion ? 1 : 0).map(query => `<span class="search-query">${esc(query)}</span>`).join('');
      const reads = Number.isFinite(round.reads) && round.reads ? `<span class="search-reads">读取 ${round.reads} 段</span>` : '';
      const found = `${index ? '新增' : '命中'} ${Number.isFinite(round.newDocuments) ? round.newDocuments : 0} 篇`;
      return `<li><b>第 ${index + 1} 轮</b><div>${startsWithQuestion ? '<span class="search-query is-question">原问题</span>' : ''}${keywords}${reads}</div><small>${found}</small></li>`;
    }).join('')}</ol></details>`;
    return `<p class="muted">${heading}${status ? ` · ${status}` : ''} · ${pack.budget?.rounds || 0} 轮 · ${(pack.durationMs / 1000).toFixed(1)} 秒${backend ? ` · ${backend}` : ''}</p>
      ${answer}${reason ? `<p class="muted">${esc(reason)}</p>` : ''}
      ${type !== 'memory' && sourceRows ? `<section class="search-sources" aria-label="知识来源"><h2>知识来源</h2>${sourceRows}</section>` : ''}
      ${type !== 'knowledge' && memories ? `<section class="search-sources" aria-label="相关记忆"><h2>相关记忆</h2>${memories}</section>` : ''}
      ${gaps ? `<ul>${gaps}</ul>` : ''}${conflicts}${omitted}${trace}`;
  }
  function renderSearch() {
    const search = state.search;
    const projectOptions = [`<option value="">全部项目</option>`, ...state.projects.map(p => `<option value="${esc(p.projectId)}" ${search.projectId === p.projectId ? 'selected' : ''}>${esc(p.name)}</option>`)].join('');
    const typeOptions = [['all', '知识与记忆'], ['knowledge', '项目知识'], ['memory', '长期记忆']].map(([id, name]) => `<option value="${id}" ${search.type === id ? 'selected' : ''}>${name}</option>`).join('');
    let resultsHtml = '<div class="empty small-empty">输入关键词，查找已保存的项目知识和长期记忆。</div>';
    if (search.done && search.pack) {
      resultsHtml = renderSearchPack(search.pack, search.type, search.q);
    } else if (search.done) {
      const filtered = search.results.map((row, index) => ({ row, index })).filter(({ row }) => search.type === 'all' || (search.type === 'memory') === Boolean(row.memoryId));
      const pageRows = filtered.slice(search.page * 8, (search.page + 1) * 8).map(({ row: r, index }) => `<article class="result-row"><button class="reference" data-action="search-detail" data-index="${index}"><b>${esc(r.title)}</b><small>${esc(clamp2(r.snippet || r.chunk_text || '').slice(0, 180))}</small></button><small>${r.memoryId ? '长期记忆' : `${esc(projectName(r.scope_project_id || r.projectId))}${r.commitSha ? ` · commit ${esc(r.commitSha.slice(0, 8))}` : ''}`}</small></article>`).join('');
      resultsHtml = `<p class="muted" style="margin:12px 0">${search.results.length} 条结果${filtered.length !== search.results.length ? `（当前筛选 ${filtered.length} 条）` : ''}</p>${pageRows || '<div class="empty small-empty">没有找到匹配内容，试试其他关键词。</div>'}${pagerUi('search', search.page, filtered.length, 8)}`;
    }
    $('searchContent').innerHTML = `
      <form id="searchForm"><div class="actions" style="margin-bottom:12px">
        <input name="query" placeholder="搜索知识或记忆，例如：测试、索引" aria-label="搜索知识和记忆" value="${esc(search.draft)}" style="flex:1">
        <button class="primary" type="submit">搜索</button></div>
        <div class="actions">
          <select name="project" aria-label="检索项目">${projectOptions}</select>
          <select name="mode" aria-label="检索模式"><option value="fast">快速检索</option><option value="deep" ${search.mode === 'deep' ? 'selected' : ''}>智能检索</option></select>
          <select name="type" aria-label="检索类型">${typeOptions}</select>
          <select name="scope" aria-label="检索范围">${[['brain', '整个智脑'], ['domain', '所属领域'], ['project', '当前项目']].map(([id, name]) => `<option value="${id}" ${search.scope === id ? 'selected' : ''}>${name}</option>`).join('')}</select>
        </div></form>
      ${search.loading ? '<div class="empty small-empty">正在检索…</div>' : resultsHtml}`;
    const form = $('searchForm');
    if (form) {
      form.addEventListener('submit', event => { event.preventDefault(); runSearch(new FormData(form)); });
      form.elements.query.addEventListener('input', () => { state.search.draft = form.elements.query.value; });
    }
  }
  async function runSearch(formData) {
    const search = state.search;
    const query = String(formData.get('query') || '').trim();
    if (!query) { toast('请输入检索关键词。'); return; }
    search.q = query;
    search.draft = search.q;
    search.projectId = String(formData.get('project') || '');
    search.type = String(formData.get('type') || 'all');
    search.scope = String(formData.get('scope') || 'brain');
    search.mode = formData.get('mode') === 'deep' ? 'deep' : 'fast';
    search.pack = null;
    search.page = 0;
    const epoch = ++search.epoch;
    search.request?.abort();
    const request = new AbortController();
    search.request = request;
    search.loading = true; search.done = false;
    renderSearch();
    try {
      const deep = search.mode === 'deep';
      const wholeBrain = !search.projectId && search.scope === 'brain';
      const project = activeProject();
      // The engine resolves brain and domain scopes through a project it knows.
      const brainProjects = wholeBrain ? state.projects.filter(p => p.brainId === state.brain.id && p.modules?.engine?.registered) : [];
      const anchor = brainProjects.find(p => p.projectId === project?.projectId) || brainProjects[0] || project;
      const projectId = search.projectId || anchor?.projectId;
      if (!projectId) throw new Error('请先登记一个项目。');
      const body = { query, scope: search.scope, limit: 30, projectId };
      if (wholeBrain && !deep) body.intent = 'search';
      if (deep && search.type !== 'memory') body.answer = true;
      const result = await api(deep ? '/api/engine/context/agentic' : '/api/engine/search', {
        method: 'POST', body, timeoutMs: deep ? 126000 : 15000, signal: request.signal,
      });
      if (epoch !== search.epoch) return;
      search.results = result.results || [];
      if (deep) search.pack = result;
      search.done = true;
    } catch (error) {
      if (epoch !== search.epoch) return;
      search.results = []; search.done = true;
      toast('检索失败：' + error.message);
    } finally {
      if (epoch === search.epoch) {
        search.loading = false;
        search.request = null;
      }
    }
    renderSearch();
  }
  // ============ 活动记录 ============
  function maintenanceWarning() {
    const status = state.snapshot.maintenance;
    if (!status || !state.engineAvailable) return null;
    if (Object.hasOwn(status, 'projectId') && status.projectId !== (state.projectId || null)) return null;
    if (status.journal?.error) return { title: '提交事件消费受阻', message: '部分提交可能尚未生成分析任务，请查看诊断日志并恢复事件消费。', failures: status.journal.failures || [] };
    if (status.executionEnabled === false || status.consuming === false) return { title: '提交维护尚未启用', message: '请在系统状态中检查项目接线；事件消费恢复后，已捕获的提交才能进入分析队列。', failures: [] };
    return null;
  }
  function gitFailureDetails(error) {
    const details = error?.details;
    if (details?.gitStage !== 'patch' && !(error?.phase === 'evidence.prepared' && details?.args?.[0] === 'diff')) return '';
    const reason = details.reason || details.error;
    const timing = [
      Number.isFinite(details.elapsedMs) && `已运行 ${(details.elapsedMs / 1000).toFixed(1)} 秒`,
      Number.isFinite(details.timeoutMs) && `限时 ${details.timeoutMs / 1000} 秒`,
      Number.isFinite(details.outputBytes) && `已读取 ${(details.outputBytes / (1024 * 1024)).toFixed(1)} MiB`,
    ].filter(Boolean);
    const explanation = details.outputStream === 'stderr' ? 'Git 诊断输出超限' : ({ timeout: '耗时超限', 'git-output-limit': '输出超限' }[reason] || details.error);
    return `<p>失败阶段：Git 补丁生成${explanation ? ` · ${esc(explanation)}` : ''}${timing.length ? `<br>${timing.join(' · ')}` : ''}</p>`;
  }
  function gitEvidenceCoverage(coverage) {
    const scope = {
      'text-patch': '已保留完整文本差异与二进制 Git 对象标识',
      'selected-file-patches': `已保留全部变更路径与 Git 对象标识，以及 ${coverage?.textPathCount ?? 0} 项文本补丁`,
      'file-object-list': '已按 Git 变更清单与对象标识归档，补丁未收录',
    }[coverage?.kind];
    if (!scope) return '';
    const skipped = Number.isInteger(coverage?.preflightSkippedPaths) && coverage.preflightSkippedPaths > 0
      ? ` · ${coverage.preflightSkippedPaths} 项在生成补丁前已仅归档对象标识` : '';
    return `<p>证据范围：${esc(scope)}${skipped}</p>`;
  }
  function renderActivity() {
    all('[data-activity-tab]').forEach(button => button.classList.toggle('active', button.dataset.activityTab === state.activityTab));
    $('activityUpdates').hidden = state.activityTab !== 'updates'; $('activitySessions').hidden = state.activityTab !== 'sessions';
    if (state.activityTab === 'sessions') return;
    const filters = [['all', '全部'], ['recovering', '自动恢复'], ['needs', '需处理'], ['completed', '已完成'], ['changes', '操作记录']];
    const filterBar = `<div class="section-heading" style="margin-bottom:16px;flex-wrap:wrap"><div class="segmented">${filters.map(([id, name]) => `<button data-activity-filter="${id}" class="${state.activityFilter === id ? 'active' : ''}">${name}</button>`).join('')}</div><button data-go="team">查看团队代码检查</button></div>`;
    let body;
    if (state.activityFilter === 'changes') {
      const events = state.snapshot.events || [];
      body = events.map(e => `<div class="row"><div><b>${esc(e.summary)}</b><small>${e.projectId ? esc(projectName(e.projectId)) + ' · ' : ''}${time(e.at)}</small></div></div>`).join('') || '<div class="empty small-empty">还没有操作记录。</div>';
    } else {
      const runs = (state.activityProject === state.projectId ? state.activityPage?.runs || [] : state.snapshot.runs)
        .filter(r => !state.projectId || r.projectId === state.projectId)
        .map(r => ({ ...state.runDetails?.get(r.runId), ...r }))
        .filter(r => state.activityFilter === 'all'
          || (state.activityFilter === 'needs' && ['failed', 'index-pending'].includes(r.state) && recoveryLabel(r) !== '自动恢复中')
          || (state.activityFilter === 'recovering' && recoveryLabel(r) === '自动恢复中')
          || (state.activityFilter === 'completed' && r.state === 'succeeded'));
      const open = new Set(all('.run[open]').map(d => d.dataset.runId));
      body = state.engineAvailable ? runs.map(r => `<details class="run" data-run-id="${esc(r.runId)}" ${open.has(r.runId) ? 'open' : ''}><summary><time>${time(r.startedAt)}</time><strong>${esc(projectName(r.projectId))} · ${esc(r.commitSha.slice(0, 8))}</strong>${badge(label(r), ['failed', 'index-pending'].includes(r.state) && recoveryLabel(r) !== '自动恢复中' ? 'issue' : r.state === 'succeeded' ? 'up' : '')}</summary><div><p>提交：${esc(r.commitSha)}<br>阶段：${esc(r.phase)} · 入口：${esc(r.trigger)}<br>知识晋升：${time(r.promotedAt)} · 索引：${esc(r.indexState)}${r.recovery ? `<br>恢复：${esc(recoveryLabel(r))} · 本轮已尝试 ${r.recovery.attempts} 次${r.recovery.nextRetryAt ? ` · 下次 ${time(r.recovery.nextRetryAt)}` : ''}` : ''}</p>${gitEvidenceCoverage(r.patchCoverage)}${r.error ? `<p class="error">${esc(r.error.message)} (${esc(r.error.code)})</p>${gitFailureDetails(r.error)}${r.error.details?.resource ? `<p>失败资源：${esc(r.error.details.resource)}${r.error.details.evidenceRoot ? `（${esc(r.error.details.evidenceRoot)}）` : ''}</p>` : ''}${r.error.details?.upstreamMessage ? `<p>失败原因：${esc(r.error.details.upstreamMessage)}<br>类别：${esc(r.error.details.failureKind)} · HTTP：${esc(r.error.details.httpStatus ?? '—')} · 尝试：${esc(r.error.details.attempt)}</p>` : ''}` : ''}${(r.staging?.operations || []).map(op => `<div class="operation">${esc(op.operation)} · ${esc(op.path)}<br>${esc(op.reason)}</div>`).join('')}${['failed', 'index-pending'].includes(r.state) ? `<button data-retry-run="${esc(r.runId)}">重试失败阶段</button>` : ''}</div></details>`).join('') || '<div class="empty small-empty">此分类没有记录。</div>' : '<div class="empty small-empty">知识引擎离线。记录仍保留在本机，连接恢复后自动读取。</div>';
      const nav = `<div class="actions" style="margin-top:12px">${state.activityBefore ? '<button data-run-page="">回到最新记录</button>' : ''}${state.activityPage?.nextCursor ? `<button data-run-page="${esc(state.activityPage.nextCursor)}">更早的记录</button>` : ''}</div>`;
      body += nav;
    }
    $('activityUpdates').innerHTML = filterBar + body;
    applyPendingOpenRun();
    renderMaintenanceWarning();
  }
  // A home「去处理」click must land on its exact run even though the activity
  // list re-renders from several async sources (snapshot refresh, SSE, older-
  // page loads): the pending id survives those renders and is applied once
  // the row really exists, so the race can never swallow the expansion.
  function applyPendingOpenRun() {
    if (!state.pendingOpenRun) return;
    const row = document.querySelector(`details.run[data-run-id="${CSS.escape(state.pendingOpenRun)}"]`);
    if (!row) return;
    state.pendingOpenRun = '';
    if (!row.open) row.open = true;
    row.scrollIntoView({ block: 'center' });
  }
  function renderMaintenanceWarning() {
    const warning = maintenanceWarning();
    if (warning) {
      const notice = document.createElement('div'); notice.className = 'empty error';
      const title = document.createElement('strong'); title.textContent = warning.title;
      const message = document.createElement('p'); message.textContent = warning.message;
      notice.append(title, message);
      for (const failure of warning.failures) {
        const detail = document.createElement('small');
        detail.textContent = `${failure.code} · ${failure.journalId}${failure.sequence === null ? '' : ` · 事件 ${failure.sequence}`}`;
        notice.append(detail);
      }
      $('activityUpdates').prepend(notice);
    }
  }
  let activityEpoch = 0;
  // The home「需要处理」panel is an entry into handling, not a read-only
  // preview: one click opens the exact failed run in the activity view —
  // expanded, details loading, retry within reach — instead of leaving the
  // user to hunt for the record the home page already named.
  async function openRunDetail(runId, projectId) {
    state.activityTab = 'updates';
    state.pendingOpenRun = runId;
    if (projectId && projectId !== state.projectId) selectProject(projectId);
    setView('activity');
    await loadActivityPage();
    applyPendingOpenRun();
    if (!document.querySelector(`details.run[data-run-id="${CSS.escape(runId)}"]`)) {
      state.pendingOpenRun = '';
      toast('这条记录不在最近一页运行中，请从活动记录列表手动查找。');
    }
  }
  async function loadActivityPage(before = state.activityBefore) {
    const epoch = ++activityEpoch, projectId = state.projectId;
    if (!projectId) return;
    try {
      const result = await api(`/api/engine/runs?summary=1&limit=50&projectId=${encodeURIComponent(projectId)}${before ? `&before=${encodeURIComponent(before)}` : ''}`);
      if (epoch !== activityEpoch || projectId !== state.projectId) return;
      state.activityProject = projectId; state.activityPage = result; state.activityBefore = before;
      if (state.view === 'activity') renderActivity();
    } catch { if (epoch === activityEpoch) toast('运行列表刷新失败，保留已有记录。'); }
  }
  document.addEventListener('toggle', async event => {
    const node = event.target;
    if (!node.matches?.('.run[open]') || !node.dataset.runId || node.dataset.loading) return;
    const id = node.dataset.runId, projectId = state.projectId;
    state.runDetails ||= new Map(); if (state.runDetails.has(id)) return;
    node.dataset.loading = '1';
    try { const result = await api(`/api/engine/runs/${encodeURIComponent(id)}`); if (projectId !== state.projectId || result.run.projectId !== projectId) return; state.runDetails.set(id, result.run); renderActivity(); }
    catch { if (projectId === state.projectId) toast('运行详情读取失败，请重新展开重试。'); }
    finally { delete node.dataset.loading; }
  }, true);
  async function openReference(reference) {
    const id = state.projectId;
    const epoch = ++referenceEpoch;
    $('referenceTitle').textContent = reference.title || reference.entryId;
    $('referenceMeta').textContent = reference.meta || [projectName(reference.projectId), reference.entryId, reference.commitSha ? `commit ${reference.commitSha}` : ''].filter(Boolean).join(' / ');
    $('referenceContent').textContent = reference.text || '读取知识文件…'; $('referenceDialog').showModal();
    if (reference.entryId && reference.readFile !== false) {
      const projectId = reference.requestProjectId || (state.projects.some(p => p.projectId === reference.projectId) ? reference.projectId : id);
      const body = { projectId, spaceId: reference.spaceId, entryId: reference.entryId,
        ...(reference.documentHash ? { contextRead: true, documentHash: reference.documentHash } : {}) };
      const current = () => epoch === referenceEpoch && id === state.projectId && $('referenceDialog').open;
      try {
        const result = await api('/api/engine/get', { method: 'POST', body });
        if (current()) $('referenceContent').textContent = result.chunks.map(c => c.chunk_text).join('\n');
      } catch (error) {
        if (current()) $('referenceContent').textContent = error.message;
      }
    }
  }
  async function refreshSnapshot() {
    const epoch = ++snapshotEpoch;
    const projectId = state.projectId;
    try { const snapshot = await api(`/api/engine/snapshot?summary=1&limit=50${projectId ? `&projectId=${encodeURIComponent(projectId)}` : ''}`); if (epoch !== snapshotEpoch || projectId !== state.projectId || !navigator.onLine) return; state.snapshot = snapshot; state.engineAvailable = true; state.snapshotStale = false; }
    catch { if (epoch !== snapshotEpoch) return; state.snapshotStale = true; }
    render();
    if (state.view === 'activity') void loadActivityPage();
    if (state.view === 'home') void loadOverview(true);
  }
  function scheduleRefresh() { if (!navigator.onLine) return; clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { refreshSnapshot(); post('eventBridge', { type: 'kb:refresh' }); }, 160); }
  function connectProgress() {
    if (!navigator.onLine || !state.health.engine?.up || state.stream) return;
    const stream = new ProgressSource('/api/engine/progress?summary=1'); state.stream = stream;
    stream.addEventListener('snapshot', () => { if (state.stream !== stream) return; $('activityConnection').textContent = '已连接实时更新'; scheduleRefresh(); });
    stream.addEventListener('progress', () => { if (state.stream === stream) scheduleRefresh(); });
    stream.onerror = () => { if (state.stream === stream) $('activityConnection').textContent = '连接中断，正在恢复快照'; };
  }
  function connectRegistryEvents() {
    if (registryStream || !navigator.onLine) return;
    const stream = registryStream = new ProgressSource('/api/registry/events');
    const changed = event => {
      if (registryStream !== stream) return;
      let receipt; try { receipt = JSON.parse(event.data); } catch { return; }
      const signature = `${receipt.instanceId}:${receipt.revision}`;
      const previous = registryReceipt; registryReceipt = signature;
      if (!previous || previous === signature) return;
      clearTimeout(registryRefreshTimer);
      registryRefreshTimer = setTimeout(() => { if (!document.hidden) void refreshRegistry(); }, 100);
    };
    stream.addEventListener('registry-snapshot', changed);
    stream.addEventListener('registry-changed', changed);
  }
  function refreshRegistry(force = false) {
    if (!navigator.onLine) return Promise.resolve();
    if (registryPromise && !force) return registryPromise;
    const epoch = ++registryEpoch;
    const job = (async () => {
      try {
        const apply = () => { if (epoch !== registryEpoch) return; renderProjectOptions(); renderSystem(); setView(state.view); };
        const projects = api('/api/projects/projection').then(result => {
          if (epoch !== registryEpoch) return;
          state.projects = result.projects; state.projectsLoaded = true; state.projectsError = null;
          if (!activeProject()) { state.projectId = state.projects[0]?.projectId || ''; state.epoch++; }
          Object.keys(frames).forEach(frameContext); apply();
        }).catch(error => { if (epoch === registryEpoch) { state.projectsError = error.message; render(); } throw error; });
        const brain = api('/api/brain').then(brain => {
          if (epoch !== registryEpoch) return;
          state.brain = brain.brain; state.root = brain.knowledgeRoot;
          state.indexStorage = { path: brain.indexStoragePath, ...brain.configuration?.indexStorage }; state.scopeStatus = brain.configuration?.scopeStatus; apply();
        });
        const health = api('/api/modules/health').then(health => { if (epoch !== registryEpoch) return; state.health = health.modules; state.ownership = health.ownership; apply(); connectProgress(); });
        const results = await Promise.allSettled([projects, brain, health, refreshSnapshot()]);
        if (epoch === registryEpoch && results.some(r => r.status === 'rejected')) toast('部分状态暂未刷新，已有内容已保留。');
      } catch (error) { toast(error.message); }
      finally { if (epoch === registryEpoch) { registryPromise = null; connectProgress(); } }
    })();
    registryPromise = job;
    return job;
  }
  function renderSystem() {
    const down = Object.keys(modules).filter(key => !state.health[key]?.up);
    const pending = state.ownership?.owner === 'engine' && !state.ownership.ready;
    const storagePending = !!state.indexStorage?.expectedPath && state.indexStorage.status !== 'ready';
    renderStorageInfo();
    $('systemDot').className = `dot ${down.length || pending ? 'issue' : 'up'}`;
    $('systemTitle').textContent = pending ? '知识引擎连接待恢复' : down.length ? '部分服务需要处理' : '系统连接正常';
    $('systemDetail').textContent = pending ? `${state.ownership.message || '服务恢复后自动重试。'}${state.ownership.error ? ` · ${state.ownership.error.step} (${state.ownership.error.code})` : ''}` : down.length ? down.map(k => modules[k]).join('、') : '本机知识服务已连接';
    if (!pending && state.ownership?.pendingProjects?.length) { $('systemDot').className = 'dot issue'; $('systemTitle').textContent = '部分项目接线待恢复'; $('systemDetail').textContent = state.ownership.message; }
    if (state.snapshotStale) { $('systemDot').className = 'dot issue'; $('systemTitle').textContent = '知识状态刷新未完成'; $('systemDetail').textContent = '保留上次有效内容，连接恢复后自动更新。'; }
    if (storagePending && !pending && !down.length) { $('systemDot').className = 'dot issue'; $('systemTitle').textContent = '索引目录接线待恢复'; $('systemDetail').textContent = `目标目录：${state.indexStorage.expectedPath}。请在系统状态中修复接线。`; }
    if (state.root && state.scopeStatus?.status === 'pending' && !pending && !down.length) { $('systemDot').className = 'dot issue'; $('systemTitle').textContent = '共享知识接线待恢复'; $('systemDetail').textContent = '已有知识与长期记忆保留，请在系统状态中修复接线。'; }
    const maintenance = maintenanceWarning();
    if (maintenance && state.health.engine?.up && !pending) { $('systemDot').className = 'dot issue'; $('systemTitle').textContent = maintenance.title; $('systemDetail').textContent = maintenance.message; }
    const workflowInstalled = state.health.workflow?.installed !== false;
    const workflowRow = state.health.workflow
      ? `<div class="row"><div><b>AI 团队工作流</b><small>${esc(state.health.workflow.url || '')}</small></div>${workflowInstalled
        ? badge(state.health.workflow.up ? '在线' : '离线', state.health.workflow.up ? 'up' : 'issue')
        : badge('未安装', '')}</div>`
      : '';
    $('moduleHealth').innerHTML = Object.entries(modules).map(([key, name]) => `<div class="row"><div><b>${esc(name)}</b><small>${esc(state.health[key]?.url || '')}</small></div>${badge(state.health[key]?.up ? '在线' : '离线', state.health[key]?.up ? 'up' : 'issue')}</div>`).join('') + workflowRow;
    if (!navigator.onLine) {
      $('systemDot').className = 'dot issue'; $('systemTitle').textContent = '网页连接中断';
      $('systemDetail').textContent = '恢复连接后自动读取状态，后台维护不受影响。';
      $('moduleHealth').innerHTML = '<p>当前网页无法确认服务状态，连接恢复后重新读取。</p>';
    }
  }
  async function openSystem() {
    $('systemDrawer').hidden = false; $('drawerBackdrop').hidden = false;
    $('brainName').value = state.brain.name; $('knowledgeRoot').value = state.root;
    renderStorageInfo();
    const view = agentCaptureView(state.projectId);
    const pending = [...view.checks.entries()].filter(([key, check]) => key !== 'overview' && check.checkedAt === 0);
    await Promise.all([loadMaintenance(), loadAgentCapture(), ...pending.map(([key]) => {
      const full = key.startsWith('details:');
      return loadAgentCapture({ client: full ? key.slice('details:'.length) : key, full });
    })]);
  }
  function renderStorageInfo() {
    $('indexStoragePath').textContent = state.indexStorage?.actualPath || state.indexStorage?.path || '设置知识根目录后自动确定';
    $('indexStorageStatus').textContent = state.indexStorage?.status === 'ready' ? '索引目录已生效。' : `索引接线待恢复；目标目录：${state.indexStorage?.expectedPath || state.indexStorage?.path || '尚未设置'}`;
  }
  const agentCaptureViews = new Map();
  const agentCaptureMarkup = new WeakMap();
  const AGENT_CAPTURE_CACHE_MS = 30_000;
  function agentCaptureView(projectId) {
    if (!agentCaptureViews.has(projectId)) agentCaptureViews.set(projectId, { agents: new Map(), checks: new Map() });
    return agentCaptureViews.get(projectId);
  }
  function renderAgentCapture(view) {
    const list = $('agentCaptureList');
    const rows = new Map(Array.from(list.querySelectorAll('.agent-capture-row'), row => [row.dataset.agentClient, row]));
    if (!rows.size && view.agents.size) list.replaceChildren();
    const badgeState = { connected: 'up', error: 'issue', 'check-failed': 'issue' };
    const badgeText = { checking: '检测中', connected: '已接入', disconnected: '未接入', error: '异常', 'not-detected': '未检测到', 'check-failed': '检测未完成' };
    for (const agent of view.agents.values()) {
        const capture = agent.developmentCapture || {};
        const knowledge = agent.knowledgeIntegration;
        const scan = agent.scan;
        const checkError = scan?.error || knowledge?.error || capture.error || agent.commandCheck;
        const timedOut = ['ETIMEDOUT', 'INTEGRATION_STATUS_TIMEOUT'].includes(checkError?.code);
        const summary = capture.installed === true ? 'connected'
          : capture.state === 'check-failed' && agent.summary !== 'error' ? 'check-failed' : agent.summary || 'checking';
        const switchOn = summary === 'connected';
        const title = summary === 'check-failed' && timedOut ? '检测超时'
          : scan?.stale && switchOn ? '上次核验已接入' : badgeText[summary] || summary;
        const software = agent.available ? '检测到命令' : agent.configFound ? '检测到配置'
          : summary === 'not-detected' ? '未找到命令或配置' : '客户端状态尚未核实';
        const auto = agent.automaticContext;
        const mcp = agent.mcpStartup;
        const mcpLine = mcp ? `<small>MCP ${mcp.state === 'ready' ? '已通过' : '未通过'}${mcp.code ? `（${esc(mcp.code)}）` : ''}${mcp.detail ? ` · ${esc(mcp.detail)}` : ''}</small>` : '';
        const repairLine = agent.repair ? `<small>启动自动修复：${agent.repair.state === 'repaired' ? '成功' : `失败${agent.repair.error ? ` · ${esc(agent.repair.error)}` : ''}`}</small>` : '';
        const recheck = Boolean(checkError) || summary === 'check-failed' || auto?.state === 'check-failed' || mcp?.code === 'PROBE_TIMEOUT';
        const refresh = `<button data-agent-check="${esc(agent.client)}" ${captureBusy ? 'disabled' : ''}>重新检测</button>`;
        const details = [
          `<small>${esc(software)}${capture.detail ? ` · ${esc(capture.detail)}` : ''}</small>`,
          knowledge?.detail ? `<small>知识插件：${esc(knowledge.detail)}</small>` : '',
          auto ? `<small>开发前知识：${esc(auto.detail)}</small>` : '',
          mcpLine,
          checkError ? `<small>${timedOut ? '本次检查超时' : '本次检查未完成'}（${esc(checkError.code)}）</small>` : '',
          `<small data-agent-checked-at></small>`,
          repairLine,
          summary === 'error' ? `<div class="actions"><button data-agent-retry="1" data-agent-client="${esc(agent.client)}" ${captureBusy ? 'disabled' : ''}>重试修复</button></div>` : '',
          recheck ? '' : `<div class="actions">${refresh}</div>`,
        ].filter(Boolean).join('');
        const detected = agent.available || agent.configFound;
        const disabled = captureBusy || (!switchOn && (!detected || ['checking', 'check-failed'].includes(summary)));
        const markup = `<div class="agent-capture-row" data-agent-client="${esc(agent.client)}"><div><b>${esc(agent.label)}</b> ${badge(title, badgeState[summary] || '')}<details class="agent-detail"><summary>详情</summary>${details}</details></div><div class="actions">${recheck ? refresh : ''}<button data-agent-switch="${switchOn ? 'uninstall' : 'install'}" data-agent-client="${esc(agent.client)}" ${disabled ? 'disabled' : ''}>${switchOn ? '移除' : '接入'}</button></div></div>`;
        let row = rows.get(agent.client);
        rows.delete(agent.client);
        if (agentCaptureMarkup.get(row) !== markup) {
          const template = document.createElement('template');
          template.innerHTML = markup;
          const next = template.content.firstElementChild;
          const oldDetails = row?.querySelector('details');
          next.querySelector('details').open = oldDetails?.open === true;
          const focused = document.activeElement;
          const focusSelector = row?.contains(focused) && ['summary', '[data-agent-switch]', '[data-agent-check]', '[data-agent-retry]'].find(selector => focused.matches(selector));
          if (row) row.replaceWith(next); else list.append(next);
          if (focusSelector) next.querySelector(focusSelector)?.focus({ preventScroll: true });
          row = next;
          agentCaptureMarkup.set(row, markup);
        }
        const timestamp = row.querySelector('[data-agent-checked-at]');
        const checkedAt = scan?.checkedAt ? `上次核验 ${time(scan.checkedAt)}` : '';
        if (timestamp.textContent !== checkedAt) timestamp.textContent = checkedAt;
    }
    for (const row of rows.values()) row.remove();
    if (!view.agents.size && !list.textContent) list.textContent = '正在检查采集配置…';
  }
  async function loadAgentCapture({ client, full = false, force = false } = {}) {
    const projectId = state.projectId;
    const view = agentCaptureView(projectId);
    const visible = () => projectId === state.projectId && !$('systemDrawer').hidden;
    if (visible()) renderAgentCapture(view);
    if (captureBusy) return;
    const key = full ? `details:${client}` : client || 'overview';
    const check = view.checks.get(key) || {};
    if (check.request && check.epoch === captureEpoch) return check.request;
    if (!force && check.checkedAt && Date.now() - check.checkedAt < AGENT_CAPTURE_CACHE_MS) return;
    clearTimeout(check.timer);
    view.checks.set(key, check);
    const epoch = captureEpoch;
    check.epoch = epoch;
    const params = new URLSearchParams();
    if (projectId) params.set('projectId', projectId);
    if (client) params.set('clients', client);
    if (!full) params.set('captureOnly', '1');
    if (force) params.set('refresh', '1');
    const request = api('/api/integrations/status?' + params).then(result => {
      if (epoch !== captureEpoch || view.checks.get(key) !== check) return;
      for (const row of result.clients) {
        const previous = view.agents.get(row.client);
        const next = { ...previous, ...row };
        if (previous && row.developmentCapture?.state === 'checking' && typeof previous.developmentCapture?.installed === 'boolean') {
          Object.assign(next, { developmentCapture: previous.developmentCapture, summary: previous.summary, available: previous.available, configFound: previous.configFound });
        }
        if (full && !row.mcpStartup && row.scan?.state === 'ready') delete next.mcpStartup;
        view.agents.set(row.client, next);
      }
      const pending = ['checking', 'refreshing'].includes(result.scan?.state)
        || result.clients.some(row => row.developmentCapture?.state === 'checking' || row.knowledgeIntegration?.state === 'checking' || row.summary === 'checking');
      check.checkedAt = pending ? 0 : Date.now();
      if (visible()) {
        renderAgentCapture(view);
        if (pending) check.timer = setTimeout(() => {
          if (visible() && epoch === captureEpoch) void loadAgentCapture({ client, full });
        }, 1500);
      }
    }).catch(error => {
      if (epoch !== captureEpoch || !visible()) return;
      const message = `无法刷新采集状态：${error.message}`;
      if (view.agents.size) toast(message);
      else $('agentCaptureList').textContent = message;
    }).finally(() => {
      if (check.request === request) check.request = null;
    });
    check.request = request;
    return request;
  }
  function retryAgentCheck(client) {
    return loadAgentCapture({ client, full: true, force: true });
  }
  async function refreshChangedAgent(client) {
    for (const [projectId, view] of agentCaptureViews) {
      for (const key of [client, `details:${client}`]) {
        clearTimeout(view.checks.get(key)?.timer);
        view.checks.delete(key);
      }
      const agent = view.agents.get(client);
      if (agent) {
        delete agent.knowledgeIntegration;
        delete agent.automaticContext;
        delete agent.mcpStartup;
      }
      if (projectId !== state.projectId) view.checks.delete('overview');
    }
    return loadAgentCapture({ client, force: true });
  }
  async function changeAgentAccess(client, operation) {
    if (captureBusy) return;
    captureBusy = true; captureEpoch++;
    renderAgentCapture(agentCaptureView(state.projectId));
    $('agentCaptureFeedback').textContent = operation === 'install' ? '正在接入，保留第三方配置…' : '正在移除，已有记录保留…';
    try {
      const result = await api(`/api/integrations/${operation}`, { method: 'POST', body: { clients: [client] } });
      const success = result.complete === true;
      $('agentCaptureFeedback').textContent = success
        ? operation === 'install' ? '已写入接入配置。重新打开该客户端后，可在活动页面核实采集。' : '已移除，第三方配置与已有记录保留。'
        : `操作未完成，展开详情查看原因；更多请查系统诊断记录（操作 ID：${result.operationId || '—'}）。`;
      $('agentCaptureFeedback').classList.toggle('issue', !success);
    } catch (error) { $('agentCaptureFeedback').textContent = `操作失败：${error.message}`; $('agentCaptureFeedback').classList.add('issue'); }
    finally { captureBusy = false; await refreshChangedAgent(client); post('eventBridge', { type: 'kb:refresh-agents' }); }
  }
  async function retryAgentRepair(client) {
    if (captureBusy) return;
    captureBusy = true; captureEpoch++;
    renderAgentCapture(agentCaptureView(state.projectId));
    $('agentCaptureFeedback').textContent = '正在重试修复…';
    try {
      const result = await api('/api/integrations/install', { method: 'POST', body: { clients: [client] } });
      $('agentCaptureFeedback').textContent = result.complete === true ? '修复成功，重新打开客户端后生效。' : `修复未完成，详情见系统诊断记录（操作 ID：${result.operationId || '—'}）。`;
      $('agentCaptureFeedback').classList.toggle('issue', result.complete !== true);
    } catch (error) { $('agentCaptureFeedback').textContent = `修复失败：${error.message}`; $('agentCaptureFeedback').classList.add('issue'); }
    finally { captureBusy = false; await refreshChangedAgent(client); post('eventBridge', { type: 'kb:refresh-agents' }); }
  }
  async function loadLogs() {
    const epoch = ++logEpoch;
    logStream?.close(); logStream = null;
    const params = new URLSearchParams({ pageSize: '100', q: $('logsSearch').value.trim() });
    const projectOnly = $('logsScope').value === 'project' && Boolean(state.projectId);
    if (projectOnly) params.set('projectId', state.projectId);
    const result = await api(`/api/logs?${params}`);
    if (epoch !== logEpoch || !$('logsDialog').open) return;
    $('logsDialog').dataset.streamCursor = result.streamCursor || '';
    $('logsContent').replaceChildren();
    for (const record of [...(result.entries || [])].reverse()) appendLog(record);
    $('logsStatus').textContent = `${(result.entries || []).length} 条诊断记录 · ${projectOnly ? '当前项目' : '系统与所有项目'}`;
    if (!$('logsSearch').value.trim()) {
      const streamParams = new URLSearchParams({ streamCursor: result.streamCursor || '' });
      if (projectOnly) streamParams.set('projectId', state.projectId);
      logStream = new ProgressSource(`/api/logs/stream?${streamParams}`);
      logStream.addEventListener('logs/appended', event => { if (epoch === logEpoch && $('logsDialog').open) appendLog(JSON.parse(event.data).record); });
    }
  }
  function appendLog(record) {
    const row = document.createElement('details'); row.className = 'log-entry';
    row.dataset.level = record.level;
    const summary = document.createElement('summary'); summary.className = 'row';
    const date = document.createElement('time'); date.textContent = time(record.ts || record.at);
    const text = document.createElement('pre'); text.textContent = record.message || '';
    const detail = document.createElement('pre'); detail.className = 'log-detail';
    detail.textContent = JSON.stringify(record, null, 2);
    summary.append(date, text); row.append(summary, detail); $('logsContent').append(row);
    while ($('logsContent').childElementCount > 100) $('logsContent').firstElementChild.remove();
  }
  function closeSystem() {
    for (const check of agentCaptureView(state.projectId).checks.values()) clearTimeout(check.timer);
    $('systemDrawer').hidden = true; $('drawerBackdrop').hidden = true;
    if (resumeImport) {
      resumeImport = false;
      $('importDialog').showModal();
      checkImport().catch(error => toast(error.message));
    }
  }
  async function loadMaintenance() {
    try {
      const [profiles, saved, settings, capabilities] = await Promise.all([
        api('/api/terminal/profiles'), api('/api/terminal/maintenance-default'), api('/api/settings'),
        api('/api/engine/context/capabilities').catch(() => null),
      ]);
      const list = Array.isArray(profiles) ? profiles : profiles.profiles || [];
      const context = settings.settings.agenticContext || {};
      $('agenticContextEnabled').checked = context.enabled === true;
      $('agenticContextTimeout').value = (context.deepTimeoutMs || 60000) / 1000;
      $('agenticContextModel').innerHTML = '<option value="">仅确定性检索</option>' + list.filter(p => p.enabled && p.credentialConfigured)
        .flatMap(p => (p.models.list?.length ? p.models.list.map(model => model.id) : [p.models.default]).filter(Boolean)
          .map(model => `<option value="${esc(JSON.stringify([p.id, model]))}">${esc(p.name)} · ${esc(model)}</option>`)).join('');
      if (context.profileId && context.model) $('agenticContextModel').value = JSON.stringify([context.profileId, context.model]);
      $('agenticContextStatus').textContent = context.enabled && !capabilities?.enabled ? '等待兼容的知识引擎。'
        : capabilities?.modelConfigured && capabilities.enabled ? '已配置检索模型。' : '';
      $('maintenanceModel').innerHTML = '<option value="">尚未选择后台默认模型</option>' + list.filter(p => p.enabled && p.credentialConfigured).map(p => `<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.models.default)}</option>`).join('');
      $('maintenanceModel').value = saved.profileId || '';
      $('configurationStatus').textContent = saved.profileId ? '此默认模型仅用于后台维护。' : '先配置供应商，再选择后台默认模型。';
      const embedding = await api('/api/terminal/embedding-config');
      $('embeddingStatus').textContent = embedding.configured ? `已配置 · ${embedding.config.model}` : '未配置，使用文本检索降级。';
      const capture = (await api('/api/terminal/health')).conversationCapture;
      $('captureStatus').textContent = !capture ? '工作台对话接线尚未启用。' : capture.error ? `工作台对话待恢复 · ${capture.pending} 条事件保留在本机，请检查接线。` : capture.pending ? `工作台对话正在同步 · ${capture.pending} 条待写入。` : capture.enabled ? '工作台对话自动保存到开发会话记录。' : '工作台对话捕获已关闭。';
    } catch { $('maintenanceModel').innerHTML = '<option value="">工作台暂时不可用</option>'; $('configurationStatus').textContent = '无法读取模型配置，请恢复工作台服务。'; }
  }
  async function saveAgenticContext() {
    const [profileId, model] = JSON.parse($('agenticContextModel').value || '[null,null]');
    const agenticContext = { enabled: $('agenticContextEnabled').checked, profileId, model,
      deepTimeoutMs: Number($('agenticContextTimeout').value) * 1000 };
    const result = await api('/api/settings', { method: 'PATCH', body: { agenticContext } });
    const runtime = result.configuration.agenticContext;
    $('agenticContextStatus').textContent = runtime?.pending ? '已保存，等待兼容的知识引擎。'
      : runtime?.enabled && runtime.modelConfigured ? '已保存检索模型。' : '已保存。';
  }
  async function openEmbedding() {
    const [profiles, embedding] = await Promise.all([api('/api/terminal/profiles'), api('/api/terminal/embedding-config')]);
    const list = Array.isArray(profiles) ? profiles : profiles.profiles || [];
    $('embeddingProfile').innerHTML = '<option value="">独立凭据</option>' + list.filter(p => p.enabled && p.credentialConfigured).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    const saved = embedding.config || {};
    $('embeddingProfile').value = saved.profileId || '';
    $('embeddingProvider').value = saved.provider || 'minimax';
    $('embeddingModel').value = saved.model || 'embo-01';
    $('embeddingEndpoint').value = saved.endpoint || '';
    $('embeddingSecret').value = '';
    $('embeddingSecretLabel').hidden = !!saved.profileId;
    $('embeddingFeedback').textContent = embedding.configured ? '配置已保存。留空凭据不会覆盖现有密钥。' : '向量检索尚未配置。';
    closeSystem(); $('embeddingDialog').showModal();
  }
  async function saveEmbedding(enabled = true) {
    const body = enabled ? { provider: $('embeddingProvider').value, model: $('embeddingModel').value, endpoint: $('embeddingEndpoint').value, profileId: $('embeddingProfile').value || null, secret: $('embeddingSecret').value } : { enabled: false };
    await api('/api/terminal/embedding-config', { method: 'PUT', body });
    $('embeddingSecret').value = '';
    const result = await api('/api/modules/configure', { method: 'POST', body: {} });
    $('embeddingFeedback').textContent = !enabled ? '已停用向量模型，知识文件保留。' : result.configuration.embedding ? '已保存并同步到向量检索服务。' : '配置已保存，向量服务待恢复。请检查模块连接。';
    await loadMaintenance();
  }
  async function repair() {
    const project = activeProject(); if (!project) return toast('请先导入项目。');
    const result = await api(`/api/projects/${encodeURIComponent(project.projectId)}/module-register`, { method: 'POST', body: {} });
    const pending = Object.entries(result.modules).filter(([, v]) => !v.ok).map(([key]) => modules[key]);
    $('wiringFeedback').textContent = pending.length ? `项目已登记，待恢复：${pending.join('、')}` : '四个模块已连接。';
    toast($('wiringFeedback').textContent); await refreshRegistry(true); Object.keys(frames).forEach(frameContext);
  }
  async function pick(target) {
    const result = await api('/api/terminal/system/pick-folder');
    if (result.cancelled || !result.path) return;
    $(target).value = result.path; $(target).dispatchEvent(new Event('input', { bubbles: true }));
  }
  function openImport() {
    resumeImport = false; $('setupImportRoot').hidden = true;
    $('importForm').reset(); state.importId = `project-${crypto.randomUUID()}`; state.preflight = null; state.preflightEpoch++;
    $('importDomain').innerHTML = '<option value="">未分组</option>' + state.brain.domains.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
    $('importDomain').value = activeProject()?.domainId || '';
    $('gitInitChoice').hidden = true; $('replaceHookChoice').hidden = true; $('confirmImport').disabled = true; $('preflightStatus').textContent = '填写目录后检查导入条件。'; $('importDialog').showModal();
  }
  function importInput() { return { projectId: state.importId, brainId: state.brain.id, domainId: $('importDomain').value || null, localPath: $('importCode').value.trim(), knowledgePath: $('importKnowledge').value.trim(), displayName: $('importName').value.trim(), knowledgeLanguage: 'zh-CN', confirmGitInit: $('importForm').elements.confirmGitInit.checked, replaceManagedHookProjectId: $('importForm').elements.confirmReplaceHook.checked ? state.preflight?.checks.hook?.replacementProjectId : undefined }; }
  const problemLabels = { KNOWLEDGE_ROOT_MISSING: '请在系统状态中设置知识根目录。', AI_PROFILE_REQUIRED: '请配置可用模型；后台默认模型在系统状态中设置。', DUPLICATE_PROJECT: '此项目已导入，请打开已有项目。', HOOK_CONFLICT: '存在第三方 Hook，不会覆盖。请先检查冲突。', PATH_MISSING: '代码目录不存在。', PATH_REQUIRED: '请选择代码目录。' };
  async function checkImport() {
    const epoch = ++state.preflightEpoch; $('confirmImport').disabled = true;
    $('setupImportRoot').hidden = true;
    if (!$('importCode').value.trim()) return;
    $('preflightStatus').textContent = '正在检查目录、仓库与接线条件…';
    try {
      const result = await api('/api/projects/preflight-import', { method: 'POST', body: importInput(), allowNotReady: true });
      if (epoch !== state.preflightEpoch || !$('importDialog').open) return;
      state.preflight = result; $('gitInitChoice').hidden = !result.plannedGitInit; $('replaceHookChoice').hidden = !result.checks.hook?.replacementProjectId;
      const messages = result.problems.map(p => problemLabels[p.code] || p.message);
      $('setupImportRoot').hidden = !result.problems.some(p => p.code === 'KNOWLEDGE_ROOT_MISSING');
      $('preflightStatus').textContent = result.ready ? result.plannedGitInit ? '目录检查通过。请确认初始化 Git；不分析历史。' : '检查通过。只建立当前提交的跟踪基线，不分析历史。' : [...new Set(messages)].join('\n');
      $('preflightStatus').classList.toggle('issue', !result.ready);
      $('confirmImport').disabled = !result.ready || result.plannedGitInit && !$('importForm').elements.confirmGitInit.checked || result.checks.hook?.replacementProjectId && !$('importForm').elements.confirmReplaceHook.checked || !$('importKnowledge').value.trim();
    } catch (error) { if (epoch === state.preflightEpoch) $('preflightStatus').textContent = error.message; }
  }
  // ============ 通用对话框（appDialog） ============
  function appDialogOpen(title, bodyHtml, actions = []) {
    $('appDialogTitle').textContent = title;
    $('appDialogBody').innerHTML = bodyHtml;
    $('appDialogFeedback').hidden = true; $('appDialogFeedback').classList.remove('issue');
    $('appDialogActions').innerHTML = '';
    for (const action of actions) {
      const button = document.createElement('button');
      button.textContent = action.label;
      if (action.class) button.className = action.class;
      if (action.form) { button.type = 'submit'; button.setAttribute('form', action.form); }
      else { button.type = 'button'; button.addEventListener('click', () => Promise.resolve(action.run()).catch(error => appDialogError(error.message))); }
      $('appDialogActions').append(button);
    }
    $('appDialog').showModal();
  }
  function appDialogError(message) { $('appDialogFeedback').textContent = message; $('appDialogFeedback').hidden = false; $('appDialogFeedback').classList.add('issue'); }
  function appDialogClose() { $('appDialog').close(); }
  function confirmDialog(title, text, confirmLabel, run) {
    appDialogOpen(title, `<p class="feedback" style="margin:0">${esc(text)}</p>`, [
      { label: '取消', run: appDialogClose },
      { label: confirmLabel, class: 'danger', run: async () => { appDialogClose(); await run(); } },
    ]);
  }
  function memoryById(id) {
    return state.memory.items.find(m => m.id === id) || state.candidates.items.find(m => m.id === id) || state.detailGroups.detail?.effective.items.find(m => m.id === id);
  }
  async function memoryEditor(memory = null) {
    const [groups, capabilities] = await Promise.all([
      memory ? state.groups.items : loadGroups(), api('/api/engine/context/capabilities').catch(() => null),
    ]);
    const groupOptions = ['<option value="">暂不加入组合</option>', ...groups.map(g => `<option value="${esc(g.id)}" ${memory?.groups?.[0]?.id === g.id ? 'selected' : ''}>${esc(g.name)}</option>`)].join('');
    const policyOptions = [['auto', '按任务筛选'], ['always', '强制约束'], ['on-demand', '按需读取']]
      .map(([id, name]) => `<option value="${id}" ${(memory?.injectionPolicy || 'auto') === id ? 'selected' : ''}>${name}</option>`).join('');
    appDialogOpen(memory ? '编辑记忆' : '添加记忆', `
      <form id="memoryForm">
        <label>标题<input name="title" maxlength="120" required value="${esc(memory?.title || '')}" placeholder="例如：开发时保护日常服务"></label>
        <label>内容<textarea name="text" required rows="8" placeholder="这是一条完整记忆，可以包含多个段落和列表。">${esc(memory?.text || '')}</textarea></label>
        ${capabilities ? `<label>智能模式注入策略<select name="injectionPolicy">${policyOptions}</select></label>` : ''}
        ${memory ? '' : `<label>加入组合<select name="groupId">${groupOptions}</select></label>`}
        <p class="muted">记忆通过组合生效。各组合共享同一条正文。</p>
      </form>`, [
      { label: '取消', run: appDialogClose },
      { label: memory ? '保存' : '添加', class: 'primary', form: 'memoryForm' },
    ]);
    const form = $('memoryForm');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const title = form.elements.title.value.trim();
      const text = form.elements.text.value.trim();
      const injectionPolicy = form.elements.injectionPolicy?.value;
      const body = { title, text, ...(injectionPolicy ? { injectionPolicy } : {}) };
      if (!title || !text) return appDialogError('请填写标题和记忆内容。');
      try {
        if (memory) {
          await api(`/api/engine/memories/${encodeURIComponent(memory.id)}`, { method: 'PATCH', body });
        } else {
          const groupId = form.elements.groupId.value;
          await api('/api/engine/memories', { method: 'POST', body: { ...body, brainId: state.brain.id, ...(groupId ? { groupId } : {}) } });
        }
        appDialogClose();
        toast(memory ? '记忆已保存，多行内容保持在同一条记忆中。' : '记忆已保存。');
        await Promise.all([loadMemoryPage(), loadGroups(), loadOverview(true)]);
        if (state.projectsPage.detail) await loadDetail(state.projectsPage.detail);
      } catch (error) { appDialogError(error.message); }
    });
  }
  function textTrigrams(text) {
    const normalized = text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    return new Set(Array.from({ length: Math.max(0, normalized.length - 2) }, (_, i) => normalized.slice(i, i + 3)));
  }
  function nearbyCandidates(memory, candidates) {
    const base = textTrigrams(memory.text);
    return candidates.filter(candidate => candidate.id !== memory.id).map(candidate => {
      const terms = textTrigrams(candidate.text);
      let shared = 0;
      for (const term of terms) if (base.has(term)) shared++;
      return { candidate, similarity: shared ? 2 * shared / (base.size + terms.size) : 0 };
    }).filter(item => item.similarity >= 0.5)
      .sort((a, b) => b.similarity - a.similarity).slice(0, 3).map(item => item.candidate);
  }
  async function reviewCandidate(memory) {
    const sourceProjectId = candidateSourceProjectId(memory);
    const sourceGroups = sourceProjectId ? api(`/api/engine/projects/${encodeURIComponent(sourceProjectId)}/memory-groups`).catch(() => null) : null;
    const groups = await loadGroups();
    const bound = (await sourceGroups)?.groups || [];
    const preferred = bound.length === 1 ? bound[0].id : '';
    const groupOptions = ['<option value="">仅收录到记忆库（暂不生效）</option>', ...groups.map(group => `<option value="${esc(group.id)}" ${group.id === preferred ? 'selected' : ''}>${esc(group.name)}</option>`)].join('');
    appDialogOpen('审核候选记忆', `
      <form id="reviewForm">
        <h3>${esc(memory.title)}</h3>
        <p class="feedback" style="white-space:pre-wrap">${esc(memory.text)}</p>
        <p class="muted">${memory.evidence ? `来源：${esc(projectName(memory.evidence.projectId))} · commit ${esc(memory.evidence.commitSha.slice(0, 8))} · ${esc(memory.evidence.entryId)}` : '来源：手动添加'}</p>
        ${memory.evidence?.quote ? `<details class="agent-detail" style="margin:12px 0"><summary>查看原始依据（冻结原文）</summary><p class="feedback" style="white-space:pre-wrap">${esc(memory.evidence.quote)}</p></details>` : ''}
        <details class="agent-detail" data-role="similar" hidden></details>
        <label>确认后加入组合<select name="groupId">${groupOptions}</select></label>
        <p class="muted" data-role="impact"></p>
      </form>`, [
      { label: '忽略', class: 'danger', run: async () => { await api(`/api/engine/memories/${encodeURIComponent(memory.id)}`, { method: 'PATCH', body: { status: 'ignored' } }); appDialogClose(); toast('已忽略候选。'); await Promise.all([loadCandidates(), loadOverview(true)]); } },
      { label: '取消', run: appDialogClose },
      { label: '确认收录', class: 'primary', form: 'reviewForm' },
    ]);
    const form = $('reviewForm');
    const dialogIsOpen = () => form.isConnected && $('appDialog').open;
    const updateImpact = async () => {
      const groupId = form.elements.groupId.value;
      const group = groupById(groupId);
      const impact = form.querySelector('[data-role="impact"]');
      impact.textContent = group
        ? `加入「${group.name}」后生效于 ${group.boundProjectCount} 个项目。`
        : '确认后保存在记忆库中，应用到项目的组合才会让它生效。';
      if (!group?.boundProjectCount) return;
      const result = await api(`/api/engine/memory-groups/${encodeURIComponent(groupId)}`).catch(() => null);
      if (!dialogIsOpen() || form.elements.groupId.value !== groupId || !result?.group?.boundProjectIds) return;
      const names = result.group.boundProjectIds.slice(0, 5).map(projectName).join('、');
      impact.textContent = `加入「${group.name}」后生效于 ${names}${result.group.boundProjectIds.length > 5 ? '等 ' + result.group.boundProjectIds.length + ' 个项目' : ''}。`;
    };
    form.elements.groupId.addEventListener('change', updateImpact);
    void updateImpact();
    if (sourceProjectId) void projectCandidates(sourceProjectId).then(candidates => {
      if (!dialogIsOpen()) return;
      const related = nearbyCandidates(memory, candidates);
      if (!related.length) return;
      const details = form.querySelector('[data-role="similar"]');
      details.innerHTML = `<summary>可能重复的候选（${related.length}）</summary>${related.map(item => `<p class="feedback" style="white-space:pre-wrap"><b>${esc(item.title)}</b><br>${esc(item.text)}</p>`).join('')}`;
      details.hidden = false;
    }).catch(() => {});
    let saving = false;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (saving) return;
      saving = true;
      try {
        const groupId = form.elements.groupId.value;
        await api(`/api/engine/memories/${encodeURIComponent(memory.id)}`, { method: 'PATCH', body: { status: 'confirmed', ...(groupId ? { groupId } : {}) } });
        appDialogClose();
        toast(groupId ? `已确认并加入「${groupById(groupId)?.name}」。` : '已确认，保留在记忆库中。');
        await Promise.all([loadCandidates(), loadGroups(), loadMemoryPage(), loadOverview(true)]);
      } catch (error) { appDialogError(error.message); }
      finally { saving = false; }
    });
  }
  // ---- 记忆详情 ----
  function memoryDetail(memory) {
    const groups = memory.groups || [];
    appDialogOpen(memory.title, `
      <p class="muted">${memory.sourceType === 'manual' ? `手动添加 · ${time(memory.createdAt)}` : memory.evidence ? `${esc(projectName(memory.evidence.projectId))} · commit ${esc(memory.evidence.commitSha.slice(0, 8))} · ${time(memory.updatedAt)}` : time(memory.updatedAt)}</p>
      <p class="feedback" style="white-space:pre-wrap;max-height:40vh;overflow:auto">${esc(memory.text)}</p>
      <p class="muted">所在组合：${groups.map(g => esc(g.name)).join('、') || '未归组合'}</p>`, [
      { label: '关闭', run: appDialogClose },
      ...(memory.status === 'confirmed' ? [
        { label: '组合归属', run: () => memoryGroupsDialog(memory) },
        { label: '编辑', class: 'primary', run: () => memoryEditor(memory) },
      ] : []),
    ]);
  }
  // ---- 记忆的组合归属（多选差量） ----
  async function memoryGroupsDialog(memory) {
    await loadGroups();
    const checks = state.groups.items.map(g => `<label class="checkbox"><input type="checkbox" name="groups" value="${esc(g.id)}" ${memory.groups?.some(mg => mg.id === g.id) ? 'checked' : ''}><span>${esc(g.name)} <small>${g.memberCount} 条</small></span></label>`).join('') || '<p class="muted">先创建一个组合。</p>';
    appDialogOpen('选择记忆所在的组合', `
      <form id="memoryGroupsForm">${checks}</form>
      <p class="muted">同一条记忆可被多个组合引用，内容只维护一份。</p>`, [
      { label: '取消', run: appDialogClose },
      { label: '保存', class: 'primary', run: async () => {
        const chosen = new Set([...$('memoryGroupsForm').querySelectorAll('[name=groups]:checked')].map(x => x.value));
        const current = new Set((memory.groups || []).map(g => g.id));
        const add = [...chosen].filter(id => !current.has(id));
        const remove = [...current].filter(id => !chosen.has(id));
        await Promise.all(state.groups.items.filter(g => add.includes(g.id) || remove.includes(g.id)).map(g =>
          api(`/api/engine/memory-groups/${encodeURIComponent(g.id)}/members`, { method: 'POST', body: { addMemoryIds: add.includes(g.id) ? [memory.id] : [], removeMemoryIds: remove.includes(g.id) ? [memory.id] : [] } })));
        appDialogClose(); toast('组合归属已更新，仍共享同一条记忆。');
        await Promise.all([loadGroups(), loadMemoryPage()]);
        if (state.projectsPage.detail) await loadDetail(state.projectsPage.detail);
      } },
    ]);
  }
  // ---- 组合设置 / 新建 ----
  function groupEditor(group = null) {
    appDialogOpen(group ? '组合设置' : '新建组合', `
      <form id="groupForm">
        <label>组合名称<input name="name" maxlength="80" required value="${esc(group?.name || '')}" placeholder="例如：通用约定"></label>
        ${group ? `<p class="muted">${group.memberCount} 条独立记忆 · ${group.boundProjectCount} 个项目使用。删除组合会保留其中的小记忆。</p>` : '<p class="muted">先创建组合，再添加或选入独立的小记忆。</p>'}
      </form>`, [
      ...(group ? [{ label: '删除组合', class: 'danger', run: () => confirmDialog('删除组合？', `「${group.name}」将解除 ${group.boundProjectCount} 个项目的关联。里面的小记忆仍保留在「全部记忆」中。`, '删除', async () => {
        await api(`/api/engine/memory-groups/${encodeURIComponent(group.id)}`, { method: 'DELETE' });
        state.memory.folder = 'all';
        toast('组合已删除，小记忆保留。');
        await Promise.all([loadGroups(), loadMemoryPage(), loadOverview(true)]);
        if (state.projectsPage.detail) await loadDetail(state.projectsPage.detail); else await loadProjectsPage();
      }) }] : []),
      { label: '取消', run: appDialogClose },
      { label: '保存', class: 'primary', form: 'groupForm' },
    ]);
    $('groupForm').addEventListener('submit', async event => {
      event.preventDefault();
      const name = $('groupForm').elements.name.value.trim();
      if (!name) return appDialogError('请填写组合名称。');
      try {
        if (group) await api(`/api/engine/memory-groups/${encodeURIComponent(group.id)}`, { method: 'PATCH', body: { name } });
        else {
          const created = await api('/api/engine/memory-groups', { method: 'POST', body: { brainId: state.brain.id, name } });
          state.memory.folder = created.group.id; state.memory.page = 0; state.memory.cursors = [null];
        }
        appDialogClose(); toast('组合已保存。');
        await Promise.all([loadGroups(), loadMemoryPage()]);
      } catch (error) { appDialogError(error.message); }
    });
  }
  // ---- 组合应用到项目（跨页差量选择） ----
  async function groupProjectsDialog(group) {
    await loadGroups();
    const fresh = groupById(group.id) || group;
    const selected = new Set();
    const page = { items: [], total: 0, cursors: [null], index: 0, q: '' };
    appDialogOpen(`「${fresh.name}」使用范围`, `
      <input id="applyProjectQuery" placeholder="查找项目" aria-label="查找需要应用组合的项目" style="width:100%;margin-bottom:12px">
      <div id="applyProjectList" style="max-height:40vh;overflow:auto"></div>
      <div id="applyProjectPager"></div>
      <p class="muted" id="applyProjectCount" style="margin-top:12px"></p>`, [
      { label: '取消', run: appDialogClose },
      { label: '保存应用范围', class: 'primary', run: async () => {
        // Diff against the CURRENT server state, not the loaded snapshot:
        // unviewed pages keep their relations, only explicit changes ship.
        const detail = await api(`/api/engine/memory-groups/${encodeURIComponent(fresh.id)}`);
        const current = new Set(detail.group.boundProjectIds);
        const addProjectIds = [...selected].filter(id => !current.has(id));
        const removeProjectIds = [...current].filter(id => !selected.has(id));
        if (addProjectIds.length || removeProjectIds.length) {
          await api(`/api/engine/memory-groups/${encodeURIComponent(fresh.id)}/project-bindings`, { method: 'POST', body: { addProjectIds, removeProjectIds } });
        }
        appDialogClose(); toast('应用范围已保存。');
        await Promise.all([loadGroups(), loadProjectsPage(), loadOverview(true)]);
        if (state.projectsPage.detail) await loadDetail(state.projectsPage.detail);
      } },
    ]);
    const renderList = async () => {
      const params = new URLSearchParams({ limit: '7' });
      if (page.q.trim()) params.set('q', page.q.trim());
      const cursor = page.cursors[page.index];
      if (cursor) params.set('cursor', cursor);
      const result = await api('/api/projects/page?' + params);
      page.items = result.projects; page.total = result.total;
      if (result.nextCursor) page.cursors[page.index + 1] = result.nextCursor; else page.cursors.length = page.index + 1;
      $('applyProjectList').innerHTML = result.projects.map(p => `<label class="checkbox"><input type="checkbox" data-apply-project value="${esc(p.projectId)}" ${selected.has(p.projectId) ? 'checked' : ''}><span>${esc(p.name)} <small>${esc(domainName(p.domainId))}</small></span></label>`).join('') || '<p class="muted">没有匹配项目。</p>';
      const pages = Math.max(1, Math.ceil(result.total / 7));
      $('applyProjectPager').innerHTML = `<div class="pager"><span>${result.total} 个项目</span><div class="actions"><button data-apply-page="${page.index - 1}" ${page.index === 0 ? 'disabled' : ''}>上一页</button><span>${page.index + 1} / ${pages}</span><button data-apply-page="${page.index + 1}" ${page.index + 1 >= pages ? 'disabled' : ''}>下一页</button></div></div>`;
      $('applyProjectCount').textContent = `已选择 ${selected.size} 个项目，翻页后继续保留选择。`;
    };
    try {
      const detail = await api(`/api/engine/memory-groups/${encodeURIComponent(fresh.id)}`);
      for (const id of detail.group.boundProjectIds) selected.add(id);
    } catch { /* server state read failed: only explicit selections will ship */ }
    await renderList();
    const body = $('appDialogBody');
    const onQuery = event => { page.q = event.target.value; page.index = 0; page.cursors = [null]; renderList().catch(() => {}); };
    const onChange = event => {
      if (event.target.dataset?.applyProject !== undefined && event.target.type === 'checkbox') {
        if (event.target.checked) selected.add(event.target.value); else selected.delete(event.target.value);
        $('applyProjectCount').textContent = `已选择 ${selected.size} 个项目，翻页后继续保留选择。`;
      }
    };
    const onClick = event => {
      const button = event.target.closest('[data-apply-page]');
      if (!button || button.disabled) return;
      event.preventDefault(); event.stopPropagation();
      page.index = Number(button.dataset.applyPage); renderList().catch(() => {});
    };
    $('applyProjectQuery').addEventListener('input', onQuery);
    body.addEventListener('change', onChange);
    body.addEventListener('click', onClick, true);
    $('appDialog').addEventListener('close', () => { body.removeEventListener('change', onChange); body.removeEventListener('click', onClick, true); }, { once: true });
  }
  // ---- 项目的组合选择（多选差量） ----
  async function projectGroupsDialog(projectId) {
    await loadGroups();
    const project = state.projectsPage.items.find(p => p.projectId === projectId);
    if (!project) return;
    const current = new Set((project.groups || []).map(g => g.id));
    const selected = new Set(current);
    const checks = state.groups.items.map(g => `<label class="checkbox"><input type="checkbox" data-project-group value="${esc(g.id)}" ${selected.has(g.id) ? 'checked' : ''}><span>${esc(g.name)} <small>${g.memberCount} 条记忆</small></span></label>`).join('') || '<p class="muted">还没有组合。</p>';
    appDialogOpen(`为 ${project.name} 选择组合`, `
      ${checks}
      <p class="muted">只调整这个项目的引用关系。</p>`, [
      { label: '取消', run: appDialogClose },
      { label: '保存', class: 'primary', run: async () => {
        const addGroupIds = [...selected].filter(id => !current.has(id));
        const removeGroupIds = [...current].filter(id => !selected.has(id));
        if (addGroupIds.length || removeGroupIds.length) {
          await api(`/api/engine/projects/${encodeURIComponent(projectId)}/memory-groups/bind`, { method: 'POST', body: { addGroupIds, removeGroupIds } });
        }
        appDialogClose(); toast('已保存项目组合。');
        await loadProjectsPage();
        if (state.projectsPage.detail === projectId) await loadDetail(projectId);
      } },
    ]);
    const body = $('appDialogBody');
    const onChange = event => {
      if (event.target.dataset?.projectGroup !== undefined && event.target.type === 'checkbox') {
        if (event.target.checked) selected.add(event.target.value); else selected.delete(event.target.value);
      }
    };
    body.addEventListener('change', onChange);
    $('appDialog').addEventListener('close', () => body.removeEventListener('change', onChange), { once: true });
  }
  function projectTeamDialog(projectId) {
    const project = state.projectsPage.items.find(p => p.projectId === projectId);
    const team = state.teamSummary.data?.team;
    if (!project || !team) return;
    const enabled = !projectHasTeam(projectId);
    const title = enabled ? '挂载团队' : '解除挂载';
    const detail = enabled ? '此项目将启用该团队的工作流。' : '此项目将停用团队工作流，已有任务和检查记录会保留。';
    const url = `/api/workflow/projects/${encodeURIComponent(projectId)}/settings`;
    let saving = false;
    appDialogOpen(`${project.name} · ${title}`, `<p><b>${esc(team.name)}</b></p><p class="muted">${detail}</p>`, [
      { label: '取消', run: () => { if (!saving) appDialogClose(); } },
      { label: title, class: 'primary', run: async () => {
        if (saving) return;
        saving = true;
        try {
          const { settings } = await api(url);
          if (settings.enabled !== enabled) {
            await api(url, { method: 'PUT', body: {
              ...settings,
              enabled,
              expectedRevision: settings.revision ?? 0,
              requestId: `project-team-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
            } });
          }
          appDialogClose();
          toast(enabled ? '已挂载团队。' : '已解除挂载。');
          await loadTeamSummary();
        } finally { saving = false; }
      } },
    ]);
  }
  // ---- 选入已有记忆到组合 ----
  async function addExistingDialog(group) {
    const selected = new Set();
    const page = { items: [], total: 0, cursors: [null], index: 0, q: '' };
    appDialogOpen('选入已有记忆', `
      <input id="existingQuery" placeholder="查找已有记忆" aria-label="查找已有记忆" style="width:100%;margin-bottom:12px">
      <div id="existingList" style="max-height:40vh;overflow:auto"></div>
      <div id="existingPager"></div>
      <p class="muted" id="existingCount" style="margin-top:12px"></p>`, [
      { label: '取消', run: appDialogClose },
      { label: `加入「${group.name}」`, class: 'primary', run: async () => {
        if (!selected.size) return appDialogError('请先选择记忆。');
        await api(`/api/engine/memory-groups/${encodeURIComponent(group.id)}/members`, { method: 'POST', body: { addMemoryIds: [...selected] } });
        appDialogClose(); toast('已加入组合，没有复制记忆内容。');
        await Promise.all([loadGroups(), loadMemoryPage()]);
        if (state.projectsPage.detail) await loadDetail(state.projectsPage.detail);
      } },
    ]);
    const renderList = async () => {
      const params = new URLSearchParams({ status: 'confirmed', limit: '6' });
      if (page.q.trim()) params.set('q', page.q.trim());
      const cursor = page.cursors[page.index];
      if (cursor) params.set('cursor', cursor);
      const result = await api('/api/engine/memories?' + params);
      page.items = result.memories; page.total = result.total;
      if (result.nextCursor) page.cursors[page.index + 1] = result.nextCursor; else page.cursors.length = page.index + 1;
      $('existingList').innerHTML = result.memories.map(m => `<label class="checkbox"><input type="checkbox" data-existing-memory value="${esc(m.id)}" ${selected.has(m.id) ? 'checked' : ''}><span>${esc(m.title)}<small style="display:block">${esc(clamp2(m.text).slice(0, 65))}</small></span></label>`).join('') || '<p class="muted">没有匹配的已有记忆。</p>';
      const pages = Math.max(1, Math.ceil(result.total / 6));
      $('existingPager').innerHTML = `<div class="pager"><span>${result.total} 条</span><div class="actions"><button data-existing-page="${page.index - 1}" ${page.index === 0 ? 'disabled' : ''}>上一页</button><span>${page.index + 1} / ${pages}</span><button data-existing-page="${page.index + 1}" ${page.index + 1 >= pages ? 'disabled' : ''}>下一页</button></div></div>`;
      $('existingCount').textContent = `已选择 ${selected.size} 条，加入后共享原内容。`;
    };
    await renderList();
    const body = $('appDialogBody');
    const onQuery = event => { page.q = event.target.value; page.index = 0; page.cursors = [null]; renderList().catch(() => {}); };
    const onChange = event => {
      if (event.target.dataset?.existingMemory !== undefined && event.target.type === 'checkbox') {
        if (event.target.checked) selected.add(event.target.value); else selected.delete(event.target.value);
        $('existingCount').textContent = `已选择 ${selected.size} 条，加入后共享原内容。`;
      }
    };
    const onClick = event => {
      const button = event.target.closest('[data-existing-page]');
      if (!button || button.disabled) return;
      event.preventDefault(); event.stopPropagation();
      page.index = Number(button.dataset.existingPage); renderList().catch(() => {});
    };
    $('existingQuery').addEventListener('input', onQuery);
    body.addEventListener('change', onChange);
    body.addEventListener('click', onClick, true);
    $('appDialog').addEventListener('close', () => { body.removeEventListener('change', onChange); body.removeEventListener('click', onClick, true); }, { once: true });
  }
  // ============ 全局事件 ============
  document.addEventListener('click', e => {
    const button = e.target.closest('button'); if (!button) return;
    const execute = async () => {
      if (button.dataset.view) setView(button.dataset.view);
      if (button.dataset.go) setView(button.dataset.go);
      if (button.dataset.close && !(button.dataset.close === 'unbindDialog' && unbinding)) $(button.dataset.close).close();
      if (button.dataset.selectProject) selectProject(button.dataset.selectProject);
      if (button.dataset.memoryTab) { state.memory.tab = button.dataset.memoryTab; state.memory.page = 0; state.memory.cursors = [null]; renderMemories(); if (button.dataset.memoryTab === 'candidate') void loadCandidates(); }
      if (button.dataset.activityTab) { state.activityTab = button.dataset.activityTab; setView('activity'); post('eventBridge', { type: 'kb:visibility', visible: state.activityTab === 'sessions' }); post('eventBridge', { type: 'kb:refresh' }); }
      if (button.dataset.activityFilter) { state.activityFilter = button.dataset.activityFilter; renderActivity(); }
      if (button.dataset.folder) { state.memory.folder = button.dataset.folder; state.memory.q = ''; state.memory.page = 0; state.memory.cursors = [null]; await loadMemoryPage(); }
      if (button.dataset.page) {
        const target = button.dataset.page;
        const next = Math.max(0, Number(button.dataset.value) || 0);
        if (target === 'memory') { if (state.memory.cursors[next] !== undefined) { state.memory.page = next; await loadMemoryPage(); } }
        else if (target === 'candidate') { if (state.candidates.cursors[next] !== undefined) { state.candidates.page = next; await loadCandidates(); } }
        else if (target === 'projects') { if (state.projectsPage.cursors[next] !== undefined) { state.projectsPage.page = next; await loadProjectsPage(); } }
        else if (target === 'effective') { const detail = state.detailGroups.detail; if (detail && detail.effective.cursors[next] !== undefined) { detail.effective.page = next; await loadDetailEffectivePage(); } }
        else if (target === 'search') { state.search.page = next; renderSearch(); }
      }
      if (button.dataset.action === 'import') openImport();
      if (button.dataset.action === 'refresh') await refreshRegistry(true);
      if (button.dataset.action === 'reload-overview') { await loadOverview(true); await loadTeamSummary(true); }
      if (button.dataset.action === 'reload-team-summary') await loadTeamSummary(true);
      if (button.dataset.action === 'repair') await repair();
      if (button.dataset.action === 'system') await openSystem();
      if (button.dataset.action === 'activity-needs') { state.activityFilter = 'needs'; setView('activity'); renderActivity(); }
      if (button.dataset.action === 'activity-recovering') { state.activityFilter = 'recovering'; setView('activity'); renderActivity(); }
      if (button.dataset.agentSwitch) await changeAgentAccess(button.dataset.agentClient, button.dataset.agentSwitch);
      if (button.dataset.agentRetry) await retryAgentRepair(button.dataset.agentClient);
      if (button.dataset.agentCheck) await retryAgentCheck(button.dataset.agentCheck);
      if (button.dataset.action === 'unbind') { const p = activeProject(); if (p && !unbinding) { unbindProjectId = p.projectId; $('unbindProjectName').textContent = `解绑「${p.name}」？`; $('unbindFeedback').textContent = ''; $('unbindDialog').showModal(); } }
      if (button.dataset.openRun) await openRunDetail(button.dataset.openRun, button.dataset.runProject || '');
      if (button.dataset.retryRun) { await api(`/api/engine/runs/${encodeURIComponent(button.dataset.retryRun)}/retry`, { method: 'POST', body: {} }); await refreshSnapshot(); toast('已提交重试，最终结果以运行状态为准。'); }
      if (button.dataset.runPage !== undefined) await loadActivityPage(button.dataset.runPage || null);
      if (button.dataset.action === 'toast-undo') { const undo = toastUndo; toastUndo = null; $('toast').hidden = true; await undo?.(); }
      if (button.dataset.action === 'new-group') groupEditor();
      if (button.dataset.action === 'group-settings') groupEditor(groupById(button.dataset.id));
      if (button.dataset.action === 'group-projects') await groupProjectsDialog(groupById(button.dataset.id));
      if (button.dataset.action === 'open-group') { setView('memory'); state.memory.tab = 'library'; state.memory.folder = button.dataset.id; state.memory.q = ''; state.memory.page = 0; state.memory.cursors = [null]; await loadMemoryPage(); }
      if (button.dataset.action === 'new-memory') await memoryEditor();
      if (button.dataset.action === 'export-memories') await exportProjectMemories(button.dataset.id);
      if (button.dataset.action === 'memory-edit') memoryEditor(memoryById(button.dataset.id));
      if (button.dataset.action === 'memory-detail') { const memory = memoryById(button.dataset.id); if (memory) memoryDetail(memory); else toast('列表已刷新，请重试。'); }
      if (button.dataset.action === 'memory-groups') { const memory = memoryById(button.dataset.id); if (memory) await memoryGroupsDialog(memory); }
      if (button.dataset.action === 'review-candidate') { const memory = state.candidates.items.find(m => m.id === button.dataset.id) || state.overview?.candidatesPreview?.find(m => m.id === button.dataset.id); if (memory) await reviewCandidate(memory); else { await loadCandidates(); const fresh = state.candidates.items.find(m => m.id === button.dataset.id); if (fresh) await reviewCandidate(fresh); else toast('候选不存在或已处理。'); } }
      if (button.dataset.action === 'memory-evidence') { const memory = memoryById(button.dataset.id); if (memory?.evidence) await openReference({ ...memory.evidence, readFile: false, text: memory.evidence.quote, title: '记忆来源依据（冻结原文）' }); }
      if (button.dataset.action === 'memory-delete') { const memory = memoryById(button.dataset.id); if (memory) confirmDialog('删除这条记忆？', `「${memory.title}」将从所有组合中移除。其他小记忆保留。`, '删除', async () => {
        await api(`/api/engine/memories/${encodeURIComponent(memory.id)}`, { method: 'DELETE' });
        toast('已删除记忆。');
        await Promise.all([loadMemoryPage(), loadGroups(), loadOverview(true)]);
        if (state.projectsPage.detail) await loadDetail(state.projectsPage.detail);
      }); }
      if (button.dataset.action === 'unlink-group') {
        const groupId = button.dataset.id, projectId = button.dataset.project;
        await api(`/api/engine/projects/${encodeURIComponent(projectId)}/memory-groups/bind`, { method: 'POST', body: { removeGroupIds: [groupId] } });
        toast('已解除关联，其他项目不变。', async () => {
          await api(`/api/engine/projects/${encodeURIComponent(projectId)}/memory-groups/bind`, { method: 'POST', body: { addGroupIds: [groupId] } });
          await loadProjectsPage(); if (state.projectsPage.detail === projectId) await loadDetail(projectId);
          toast('已恢复关联。');
        });
        await loadProjectsPage(); if (state.projectsPage.detail === projectId) await loadDetail(projectId);
      }
      if (button.dataset.action === 'project-detail') await openProjectDetail(button.dataset.id);
      if (button.dataset.action === 'project-list') { state.projectsPage.detail = null; renderProjects(); }
      if (button.dataset.action === 'project-groups') await projectGroupsDialog(button.dataset.id);
      if (button.dataset.action === 'project-team') projectTeamDialog(button.dataset.id);
      if (button.dataset.action === 'reload-project-teams') await loadTeamSummary();
      if (button.dataset.action === 'edit-project') { const p = state.projectsPage.items.find(x => x.projectId === button.dataset.id); if (p) { await openProjectDetail(p.projectId); selectProject(p.projectId); await openSystem(); } }
      if (button.dataset.action === 'add-existing') { const group = groupById(state.memory.folder); if (group) await addExistingDialog(group); else toast('请先在左侧选择一个组合。'); }
      if (button.dataset.action === 'search-detail') { const row = state.search.results[Number(button.dataset.index)]; if (row) await openReference({ projectId: row.scope_project_id || row.projectId, spaceId: row.space_id, entryId: row.entry_id, commitSha: row.commitSha, title: row.title, text: row.snippet || row.chunk_text }); }
      if (button.dataset.action === 'search-pack-source') {
        const pack = state.search.pack;
        const index = Number(button.dataset.index);
        if (button.dataset.kind === 'memory') {
          const item = pack?.memories?.[index];
          if (item) await openReference({ ...item, title: searchTitle(item), readFile: false, meta: '相关记忆' });
        } else {
          const fact = pack?.facts?.[index];
          if (fact) await openReference({ ...fact, title: searchTitle(fact),
            requestProjectId: fact.spaceId?.startsWith('project:') ? fact.projectId : pack.projectId });
        }
      }
    };
    execute().catch(error => toast(error.message));
  });
  document.addEventListener('input', event => {
    if (event.target.id === 'memoryQuery') { state.memory.q = event.target.value; state.memory.page = 0; state.memory.cursors = [null]; clearTimeout(event.target.dataset.timer || 0); event.target.dataset.timer = setTimeout(() => loadMemoryPage(), 250); }
    if (event.target.id === 'projectQuery') { state.projectsPage.q = event.target.value; state.projectsPage.page = 0; state.projectsPage.cursors = [null]; clearTimeout(event.target.dataset.timer || 0); event.target.dataset.timer = setTimeout(() => loadProjectsPage(), 250); }
  });
  document.addEventListener('change', async event => {
    if (event.target.id === 'projectDomainFilter') { state.projectsPage.domain = event.target.value; state.projectsPage.page = 0; state.projectsPage.cursors = [null]; await loadProjectsPage(); }
    if (event.target.id === 'candidateProjectFilter') {
      state.candidates.projectFilter = event.target.value;
      state.candidates.page = 0;
      state.candidates.cursors = [null];
      await loadCandidates();
    }
  });
  // 拖放：组合 → 项目行 = 应用；标签 → 拖回条 = 解除（键盘等价操作见各按钮/对话框）
  let drag = null;
  document.addEventListener('dragstart', event => {
    const chip = event.target.closest('[data-drag-group]');
    if (!chip) return;
    drag = { groupId: chip.dataset.dragGroup, projectId: chip.dataset.project || null };
    event.dataTransfer.effectAllowed = 'copyMove';
    event.dataTransfer.setData('text/plain', drag.groupId);
  });
  document.addEventListener('dragover', event => {
    const dropProject = event.target.closest('[data-drop-project]');
    const unlinkBar = event.target.closest('[data-unlink-drop]');
    if (!drag || !dropProject && !unlinkBar) return;
    event.preventDefault();
    unlinkBar?.classList.add('over');
  });
  document.addEventListener('drop', async event => {
    const dropProject = event.target.closest('[data-drop-project]');
    const unlinkBar = event.target.closest('[data-unlink-drop]');
    if (!drag || !dropProject && !unlinkBar) return;
    event.preventDefault();
    all('.over').forEach(node => node.classList.remove('over'));
    try {
      if (dropProject) {
        if (dropProject.dataset.dropProject === drag.projectId) return;
        await api(`/api/engine/projects/${encodeURIComponent(dropProject.dataset.dropProject)}/memory-groups/bind`, { method: 'POST', body: { addGroupIds: [drag.groupId] } });
        toast('已应用到项目。');
      } else if (unlinkBar && drag.projectId) {
        await api(`/api/engine/projects/${encodeURIComponent(drag.projectId)}/memory-groups/bind`, { method: 'POST', body: { removeGroupIds: [drag.groupId] } });
        toast('已解除关联，其他项目不变。');
      }
    } catch (error) { toast(error.message); }
    finally { drag = null; await loadProjectsPage(); if (state.projectsPage.detail) await loadDetail(state.projectsPage.detail); }
  });
  document.addEventListener('dragend', () => { drag = null; all('.over').forEach(node => node.classList.remove('over')); });
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || !event.data || typeof event.data !== 'object') return;
    const key = Object.keys(frames).find(k => $(frames[k].id).contentWindow === event.source); if (!key) return;
    const message = event.data;
    if (message.type === 'kb:open-integrations' && key === 'eventBridge') { openSystem().then(() => $('agentCaptureSection').scrollIntoView({ block: 'start' })).catch(error => toast(error.message)); return; }
    if (message.type === 'kb:ready') { frames[key].ready = true; frameContext(key); if (key === 'terminal') void resetKnowledgePanel(); if (frames[key].openSettings) { post(key, { type: 'kb:open-settings' }); frames[key].openSettings = false; } }
    if (key === 'terminal' && typeof message.type === 'string' && message.type.startsWith('kb:panel/')) {
      if (message.type === 'kb:panel/state') { handlePanelState(message); return; }
      const settle = panelRequests.get(message.requestId);
      if (settle) { panelRequests.delete(message.requestId); settle(message); }
      return;
    }
    if (message.requestId && message.requestId !== frames[key].requestId) return;
    if (message.type === 'kb:knowledge' && key === 'terminal') {
      const project = state.projects.find(p => p.modules.terminal.projectId === message.projectId);
      if (project) { state.contexts.set(project.projectId, message.knowledge); if (project.projectId === state.projectId) { void pushKnowledgeToPanel(project.projectId); } }
    }
  });
  on('projectSelect', 'change', e => selectProject(e.target.value));
  on('themeToggle', 'click', () => { document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('kb.theme', document.documentElement.dataset.theme); applyAppearance(); Object.keys(frames).filter(key => key !== 'workflow').forEach(postTheme); void pushKnowledgeToPanel(); });
  const appearanceTokens = ['page','surface','surface2','surface3','line','text','muted','faint','nav','accent','accent-soft','good','bad','bad-soft'];
  const appearanceDefaults = {
    pure: {
      light: { page:'#ffffff',surface:'#ffffff',surface2:'#f6f6f7',surface3:'#ececee',line:'#e2e2e5',text:'#1a1a1e',muted:'#6d6d75',faint:'#8a8a92',nav:'#fafafa',accent:'#2f6db5','accent-soft':'#e2ecf8',good:'#2e7d5b',bad:'#b04a4a','bad-soft':'#f7ecec' },
      dark: { page:'#0e0e10',surface:'#1a1c26',surface2:'#20222e',surface3:'#2a2c3c',line:'#343644',text:'#eef0f6',muted:'#b3bad0',faint:'#8b91a6',nav:'#131319',accent:'#7da2ff','accent-soft':'#242e48',good:'#8cc8a8',bad:'#e89898','bad-soft':'#3a272b' },
    },
    oled: {
      light: { page:'#ffffff',surface:'#ffffff',surface2:'#f6f6f7',surface3:'#ececee',line:'#e2e2e5',text:'#1a1a1e',muted:'#6d6d75',faint:'#8a8a92',nav:'#fafafa',accent:'#2f6db5','accent-soft':'#e2ecf8',good:'#2e7d5b',bad:'#b04a4a','bad-soft':'#f7ecec' },
      dark: { page:'#000000',surface:'#101118',surface2:'#16171e',surface3:'#1e1f26',line:'#2e2f3a',text:'#f2f2f5',muted:'#b3bad0',faint:'#8b91a6',nav:'#050506',accent:'#7da2ff','accent-soft':'#1e263c',good:'#8cc8a8',bad:'#e89898','bad-soft':'#352428' },
    },
    steel: {
      light: { page:'#f3f5f7',surface:'#ffffff',surface2:'#f8f9fb',surface3:'#edf1f4',line:'#dce2e8',text:'#202733',muted:'#687587',faint:'#8e99a7',nav:'#eef1f4',accent:'#516f89','accent-soft':'#e6edf3',good:'#397761',bad:'#a05252','bad-soft':'#fbeeee' },
      dark: { page:'#171a1f',surface:'#20252d',surface2:'#252b34',surface3:'#2c333e',line:'#39424f',text:'#e6ebf0',muted:'#a0aaba',faint:'#788393',nav:'#1b2028',accent:'#8aa8cf','accent-soft':'#293748',good:'#81b29a',bad:'#d88b8b','bad-soft':'#39292d' },
    },
  };
  const appearance = { preset: 'pure', overrides: { light: {}, dark: {} }, skinTheme: 'light' };
  const sanitizeSkinTokens = source => {
    const themes = {};
    for (const theme of ['light', 'dark']) {
      themes[theme] = {};
      const entries = source?.[theme] && typeof source[theme] === 'object' ? source[theme] : {};
      for (const token of appearanceTokens) if (/^#[0-9a-fA-F]{6}$/.test(String(entries[token] || ''))) themes[theme][token] = String(entries[token]).toLowerCase();
    }
    return themes;
  };
  function applyAppearance() {
    const root = document.documentElement;
    root.dataset.skin = appearanceDefaults[appearance.preset] ? appearance.preset : 'pure';
    if (!root.style) return;
    const theme = root.dataset.theme === 'dark' ? 'dark' : 'light';
    for (const token of appearanceTokens) root.style.removeProperty(`--${token}`);
    for (const [token, value] of Object.entries(appearance.overrides[theme] || {})) if (appearanceTokens.includes(token)) root.style.setProperty(`--${token}`, value);
    postTheme('workflow');
  }
  function syncAppearanceControls() {
    if (!$('skinPreset')) return;
    $('skinPreset').value = appearance.preset;
    all('#skinThemeTabs button').forEach(button => button.classList.toggle('active', button.dataset.skinTheme === appearance.skinTheme));
    all('#skinColors input[data-token], .skin-more input[data-token]').forEach(input => {
      const token = input.dataset.token;
      const fallback = appearanceDefaults[appearance.preset]?.[appearance.skinTheme]?.[token] || '#000000';
      input.value = (appearance.overrides[appearance.skinTheme]?.[token] || fallback).toLowerCase();
    });
  }
  async function saveAppearance() {
    const result = await api('/api/appearance', { method: 'PATCH', body: { appearance: { preset: appearance.preset, overrides: appearance.overrides } } });
    appearance.preset = result.appearance.preset; appearance.overrides = sanitizeSkinTokens(result.appearance.overrides);
    applyAppearance(); syncAppearanceControls();
    $('appearanceStatus').textContent = '皮肤已保存，对本机所有入口生效。';
  }
  async function loadAppearance() {
    try {
      const result = await api('/api/appearance', { allowNotReady: true });
      if (result.appearance) { appearance.preset = result.appearance.preset || 'pure'; appearance.overrides = sanitizeSkinTokens(result.appearance.overrides); }
    } catch { /* 服务未就绪时保持默认皮肤，不阻塞启动 */ }
    applyAppearance(); syncAppearanceControls();
  }
  on('skinPreset', 'change', () => { appearance.preset = $('skinPreset').value; applyAppearance(); syncAppearanceControls(); $('appearanceStatus').textContent = '预设已切换（即时预览），记得保存。'; });
  all('#skinThemeTabs button').forEach(button => button.addEventListener('click', () => { appearance.skinTheme = button.dataset.skinTheme; syncAppearanceControls(); }));
  all('#skinColors input[data-token], .skin-more input[data-token]').forEach(input => input.addEventListener('input', () => {
    appearance.overrides[appearance.skinTheme] = { ...appearance.overrides[appearance.skinTheme], [input.dataset.token]: input.value.toLowerCase() };
    applyAppearance(); $('appearanceStatus').textContent = '颜色已应用（即时预览），记得保存。';
  }));
  on('saveAppearance', 'click', saveAppearance);
  on('resetAppearance', 'click', async () => { appearance.preset = 'pure'; appearance.overrides = { light: {}, dark: {} }; await saveAppearance(); toast('已恢复默认皮肤。'); });
  on('exportSkin', 'click', () => {
    const tokens = {};
    for (const theme of ['light', 'dark']) tokens[theme] = { ...appearanceDefaults[appearance.preset][theme], ...appearance.overrides[theme] };
    const skin = { schema: 'kb-skin/v1', name: '我的皮肤', preset: appearance.preset, tokens };
    const url = URL.createObjectURL(new Blob([JSON.stringify(skin, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'kb-skin.json'; link.click(); URL.revokeObjectURL(url);
  });
  on('importSkin', 'click', () => $('importSkinFile').click());
  $('importSkinFile').addEventListener('change', async event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    try {
      const skin = JSON.parse(await file.text());
      if (skin.schema !== 'kb-skin/v1') throw new Error('不是有效的 kb-skin/v1 皮肤文件。');
      if (appearanceDefaults[skin.preset]) appearance.preset = skin.preset;
      appearance.overrides = sanitizeSkinTokens(skin.tokens);
      await saveAppearance(); toast(`已导入皮肤「${String(skin.name || '未命名').slice(0, 40)}」。`);
    } catch (error) { toast(`导入失败：${error.message}`); }
  });
  on('openSystem', 'click', openSystem); on('closeSystem', 'click', closeSystem); on('drawerBackdrop', 'click', closeSystem);
  on('agentCaptureList', 'click', event => {
    const summary = event.target.closest('.agent-detail > summary');
    if (summary && !summary.parentElement.open) {
      return loadAgentCapture({ client: summary.closest('.agent-capture-row').dataset.agentClient, full: true });
    }
  });
  on('repairWiring', 'click', repair);
  function openWorkbenchProviders() {
    closeSystem();
    setView('work');
    if (frames.terminal.ready) post('terminal', { type: 'kb:open-settings' });
    else {
      frames.terminal.openSettings = true;
      toast('正在打开模型供应商管理…');
    }
  }
  // 模型供应商管理只保留系统抽屉这一个入口：工作台对话框的模型菜单里已有“管理模型”，页内不再重复放按钮。
  // Provider management keeps the system drawer as its one shell entry: the workbench model menu already has
  // "manage models", so the page no longer carries a second button for it.
  on('configureProviders', 'click', openWorkbenchProviders);
  on('saveMaintenance', 'click', async () => { await api('/api/terminal/maintenance-default', { method: 'PUT', body: { profileId: $('maintenanceModel').value || null } }); const result = await api('/api/modules/configure', { method: 'POST', body: {} }); $('configurationStatus').textContent = result.configuration.model ? '后台默认模型已保存并同步；被阻塞的维护任务会自动继续。' : '配置已保存，后台运行配置尚未同步，请检查模块连接。'; await loadOverview(true); });
  on('saveAgenticContext', 'click', saveAgenticContext);
  on('openEmbedding', 'click', openEmbedding);
  on('embeddingProfile', 'change', () => { $('embeddingSecretLabel').hidden = !!$('embeddingProfile').value; });
  on('embeddingProvider', 'change', () => { $('embeddingModel').value = $('embeddingProvider').value === 'minimax' ? 'embo-01' : 'text-embedding-3-small'; });
  on('embeddingForm', 'submit', async event => { event.preventDefault(); await saveEmbedding(); });
  on('disableEmbedding', 'click', () => saveEmbedding(false));
  on('embeddingDialog', 'close', () => { $('embeddingSecret').value = ''; });
  on('saveBrainSettings', 'click', async () => { await api('/api/brain', { method: 'PATCH', body: { name: $('brainName').value } }); const saved = await api('/api/settings', { method: 'PATCH', body: { knowledge: { rootPath: $('knowledgeRoot').value } } }); toast(saved.configuration?.scopeStatus?.status === 'pending' ? '设置已保存，共享知识接线待恢复；已有知识保留。' : saved.configuration?.indexStorage?.status === 'ready' ? '设置已保存，索引目录已生效；已有知识未移动。' : '设置已保存，索引目录接线待恢复；已有知识保留。'); await refreshRegistry(true); if (resumeImport) closeSystem(); });
  on('setupImportRoot', 'click', async () => { $('importDialog').close(); resumeImport = true; await openSystem(); $('knowledgeRoot').focus(); });
  on('pickRoot', 'click', () => pick('knowledgeRoot')); on('pickCode', 'click', () => pick('importCode')); on('pickKnowledge', 'click', () => pick('importKnowledge'));
  on('openEngine', 'click', () => { closeSystem(); initializeFrame('engine'); $('engineDialog').showModal(); post('engine', { type: 'kb:visibility', visible: true }); });
  on('engineDialog', 'close', () => post('engine', { type: 'kb:visibility', visible: false }));
  on('openLogs', 'click', async () => { closeSystem(); $('logsDialog').showModal(); await loadLogs(); });
  on('logsDialog', 'close', () => { logEpoch++; logStream?.close(); logStream = null; });
  on('logsScope', 'change', loadLogs);
  on('copyReference', 'click', async () => {
    const text = $('referenceMeta').textContent + '\n\n' + $('referenceContent').textContent;
    try { await navigator.clipboard.writeText(text); }
    catch { const field = document.createElement('textarea'); field.value = text; document.body.append(field); field.select(); const copied = document.execCommand('copy'); field.remove(); if (!copied) throw new Error('复制失败，请选择引用内容手动复制。'); }
    toast('已复制知识与来源。');
  });
  on('loadLogs', 'click', loadLogs);
  on('exportLogs', 'click', async () => { const params = new URLSearchParams({ q: $('logsSearch').value.trim() }); if ($('logsScope').value === 'project' && state.projectId) params.set('projectId', state.projectId); const response = await fetch(`/api/logs/export?${params}`); if (!response.ok) throw new Error('诊断导出失败。'); const blob = await response.blob(); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'knowledge-diagnostics.jsonl'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
  on('createDomain', 'click', () => { $('domainForm').reset(); $('domainDialog').showModal(); });
  on('domainForm', 'submit', async e => { e.preventDefault(); await api('/api/domains', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); $('domainDialog').close(); await refreshRegistry(true); });
  on('unbindForm', 'submit', async e => {
    e.preventDefault(); if (!unbindProjectId || unbinding) return;
    const projectId = unbindProjectId;
    unbinding = true; $('confirmUnbind').disabled = true; $('confirmUnbind').textContent = '正在解绑…';
    $('unbindFeedback').textContent = '正在停止项目接线并移除登记，磁盘文件不会删除。';
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE', body: { deleteKnowledge: false } });
      state.contexts.delete(projectId);
      state.projects = state.projects.filter(project => project.projectId !== projectId);
      if (state.projectsPage.detail === projectId) state.projectsPage.detail = null;
      if (state.projectId === projectId) { state.projectId = state.projects[0]?.projectId || ''; state.epoch++; }
      renderProjectOptions(); render(); Object.keys(frames).forEach(frameContext);
      $('unbindDialog').close(); unbindProjectId = '';
      await refreshRegistry(true); localStorage.setItem('kb.project', state.projectId);
      Object.keys(frames).forEach(frameContext);
      toast('项目已从列表移除，代码、知识和会话仍保留。');
    } catch (error) { $('unbindFeedback').textContent = error.message; }
    finally { unbinding = false; $('confirmUnbind').disabled = false; $('confirmUnbind').textContent = '解绑并保留数据'; }
  });
  on('unbindDialog', 'cancel', e => { if (unbinding) e.preventDefault(); });
  on('importForm', 'input', e => {
    if (e.target.id === 'importCode') { const name = e.target.value.trim().split(/[\\/]/).filter(Boolean).pop() || ''; $('importName').value = name; if (state.root) $('importKnowledge').value = `${state.root.replace(/[\\/]+$/, '')}/${name}-${state.importId.slice(-6)}`; }
    clearTimeout(preflightTimer); $('confirmImport').disabled = true; preflightTimer = setTimeout(checkImport, 250);
  });
  on('importForm', 'submit', async e => {
    e.preventDefault(); if (!state.preflight?.ready || state.preflight.plannedGitInit && !$('importForm').elements.confirmGitInit.checked || state.preflight.checks.hook?.replacementProjectId && !$('importForm').elements.confirmReplaceHook.checked) return;
    $('confirmImport').disabled = true; $('confirmImport').textContent = '正在登记…';
    let failed = false, registered = false;
    try { const result = await api('/api/projects/import', { method: 'POST', body: importInput() }); registered = true; state.projectId = result.projectId; state.epoch++; $('importDialog').close(); await refreshRegistry(true); Object.keys(frames).forEach(frameContext); setView('projects'); state.projectsPage.page = 0; state.projectsPage.cursors = [null]; await loadProjectsPage(); toast(Object.values(result.modules).every(m => m.ok) ? '项目已导入，四个模块已连接。' : '项目已导入，部分接线待恢复。'); }
    catch (error) {
      failed = true;
      if (registered) { toast(`项目已登记，但页面状态刷新失败：${error.message}`); return; }
      $('preflightStatus').textContent = `导入失败：${error.message}\n错误码：${error.code || 'UNKNOWN'}${error.operationId ? `\n操作 ID：${error.operationId}` : ''}\n请在系统诊断记录中查看详细原因。`;
      $('preflightStatus').classList.add('issue'); $('confirmImport').disabled = false;
    }
    finally { $('confirmImport').textContent = '导入项目'; if ($('importDialog').open && !failed) checkImport(); }
  });
  window.addEventListener('hashchange', () => setView(location.hash.slice(1)));
  window.addEventListener('offline', () => {
    snapshotEpoch++; clearTimeout(refreshTimer);
    state.stream?.close(); state.stream = null; registryStream?.close(); registryStream = null; logStream?.close(); logStream = null; logEpoch++;
    state.engineAvailable = false; $('activityConnection').textContent = '连接中断，恢复后自动读取快照';
    renderSystem(); render();
  });
  window.addEventListener('online', () => {
    connectRegistryEvents();
    $('activityConnection').textContent = state.engineAvailable && state.stream?.readyState === EventSource.OPEN ? '已连接实时更新' : '正在恢复快照'; refreshRegistry();
    if ($('logsDialog').open) loadLogs().catch(error => toast(error.message));
  });
  window.addEventListener('beforeunload', () => { state.stream?.close(); registryStream?.close(); clearTimeout(registryRefreshTimer); logStream?.close(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { connectRegistryEvents(); void refreshRegistry(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSystem(); });
  document.documentElement.dataset.theme = localStorage.getItem('kb.theme') === 'dark' ? 'dark' : 'light';
  applyAppearance(); void loadAppearance();
  state.view = titles[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
  setView(state.view); refreshRegistry();
  connectRegistryEvents();
})();
