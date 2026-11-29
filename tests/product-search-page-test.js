'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { applyDriverIsolation } = require('./helpers/parallel-qa-engine-endpoint-isolate');
const { guardedCreateEngineServer } = require('./helpers/parallel-qa-engine-endpoint-guard');
const { listen } = require('./helpers/agentic-context-fixture');
const { launchCdpBrowser, waitFor } = require('./helpers/cdp-browser');
const freePort = require('./helpers/free-port');

function complete({ prompt }) {
  const { sources, leads } = JSON.parse(prompt);
  const value = sources ? { complete: false, points: [{ text: '项目甲的标记值为 47。', evidenceIds: [sources[0].id] }] }
    : leads ? { evidence: [leads[0].refId], gaps: ['incomplete-constraints'] } : { queries: [] };
  return { text: JSON.stringify(value) };
}

async function main() {
  const { layout, chrome } = applyDriverIsolation({ prefix: 'pk-product-search', captureChrome: true });
  process.env.KB_MODULES_REGISTER = '1';
  const { createRuntime, startServer } = require('../src/server/server-app');
  const { ModuleBridge } = require('../src/module_bridge/module-bridge');
  const fixture = layout.temp;
  const knowledgeRoot = path.join(fixture, 'knowledge');
  fs.mkdirSync(knowledgeRoot);
  const offline = http.createServer((req, res) => res.writeHead(503).end());
  const offlineUrl = await listen(offline);
  const token = crypto.randomBytes(24).toString('hex');
  const supersededQuery = 'fixtureSession waiting for cancellation';
  let oldStarted = false, oldCancelled = false;
  const model = input => {
    if (JSON.parse(input.prompt).question !== supersededQuery) return complete(input);
    oldStarted = true;
    return new Promise((resolve, reject) => {
      input.signal.addEventListener('abort', () => {
        oldCancelled = true;
        reject(input.signal.reason);
      }, { once: true });
    });
  };
  let engine, server, browser;
  try {
    engine = guardedCreateEngineServer({ dataDir: path.join(fixture, 'engine'), managed: true, consume: false,
      runtimeToken: token, contextModel: model, vectorUrl: offlineUrl, bridgeUrl: offlineUrl });
    await engine.ready;
    const engineUrl = await listen(engine.server);
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const dataDir = path.join(fixture, 'data');
    const app = createRuntime({ dataDir, analysisOwner: 'engine' });
    app.moduleBridge = new ModuleBridge({ dataDir, runtimeToken: token, engineUrl, terminalUrl: offlineUrl, vectorHubUrl: offlineUrl,
      eventBridgeUrl: offlineUrl, workflowUrl: offlineUrl, settingsStore: app.settingsStore, registryStore: app.registryStore,
      projectStore: app.projectStore, logger: app.logger });
    server = await startServer({ runtime: app, port, host: '127.0.0.1', integrationOptions: { homeDir: layout.home } });
    const request = (route, method = 'GET', body) => fetch(base + route, { method, signal: AbortSignal.timeout(5000),
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    await waitFor(async () => (await request('/api/health')).ok, 'isolated search shell');
    assert.equal((await request('/api/settings', 'PATCH', { knowledge: { rootPath: knowledgeRoot } })).status, 200);
    const register = async (name, marker) => {
      const repo = path.join(fixture, `repo-${marker}`);
      const knowledge = path.join(knowledgeRoot, `kb-${marker}`);
      fs.mkdirSync(repo);
      fs.mkdirSync(knowledge);
      const git = args => execFileSync('git', ['-C', repo, ...args], { stdio: 'ignore', windowsHide: true });
      git(['init', '-q', '-b', 'main']);
      git(['-c', 'user.name=Search Test', '-c', 'user.email=search@local.invalid', 'commit', '--allow-empty', '-qm', 'Fixture']);
      const response = await request('/api/projects/import', 'POST', { localPath: repo, knowledgePath: knowledge, displayName: name });
      const imported = await response.json();
      assert.equal(response.status, 201, JSON.stringify(imported.error));
      assert.equal(imported.modules.engine.ok, true);
      fs.writeFileSync(path.join(knowledge, 'note.md'), `# ${name}检索笔记\n\nfixtureSession 最近进度，标记值为 ${marker}。\n`);
      return imported.projectId;
    };
    const first = await register('项目甲', 47);
    await register('项目乙', 86);

    browser = await launchCdpBrowser({ chrome, profileDir: path.join(fixture, 'browser'), url: base + '/#search' });
    const run = expression => browser.evaluate(expression);
    await waitFor(() => run("document.querySelector('#searchForm select[name=project]')?.options.length === 3"), 'two projects in search');
    const search = (project, mode, scope, query = 'fixtureSession 标记值') => run(`(() => {
      const form = document.getElementById('searchForm');
      form.elements.project.value = ${JSON.stringify(project)};
      form.elements.mode.value = ${JSON.stringify(mode)};
      form.elements.scope.value = ${JSON.stringify(scope)};
      form.elements.query.value = ${JSON.stringify(query)};
      form.requestSubmit();
    })()`);
    await search('', 'fast', 'brain', 'fixtureSession 最近进度');
    const resultText = "document.getElementById('searchContent').innerText";
    await waitFor(() => run(`${resultText}.includes('项目甲检索笔记') && ${resultText}.includes('项目乙检索笔记')`), 'fast results from both projects');
    assert.equal(await run("document.querySelector('#searchForm select[name=project]').value"), '');

    await search(first, 'fast', 'project');
    await waitFor(() => run(`${resultText}.includes('项目甲检索笔记') && !${resultText}.includes('项目乙检索笔记')`), 'fast results scoped to one project');

    engine.coordinator.context.configureAgentic({ enabled: true, profileId: 'fixture', model: 'fixture' });
    await search(first, 'deep', 'project');
    await waitFor(() => run("document.querySelector('.search-citation') !== null"), 'cited smart answer');
    assert.ok(await run(`${resultText}.includes('已找到部分答案') && !${resultText}.includes('当前约束的依据不完整')`));
    assert.ok(await run(`(() => {
      const trace = document.querySelector('details.search-trace');
      const answer = document.querySelector('.search-answer');
      return trace && !trace.open && !!(answer.compareDocumentPosition(trace) & Node.DOCUMENT_POSITION_FOLLOWING);
    })()`));
    await run("document.querySelector('.search-citation').click()");
    await waitFor(() => run("document.querySelector('#referenceDialog').open && document.querySelector('#referenceContent').textContent.includes('标记值为 47')"), 'citation opens the original document');
    await run("document.querySelector('#referenceDialog').close()");
    await search(first, 'deep', 'project', supersededQuery);
    await waitFor(() => oldStarted, 'the first smart request entered the model');
    await search('', 'fast', 'brain', 'fixtureSession 最近进度');
    await waitFor(() => oldCancelled, 'the new request cancelled the old model call');
    await waitFor(() => run(`${resultText}.includes('项目甲检索笔记') && ${resultText}.includes('项目乙检索笔记')`), 'the newer search results are displayed');
    assert.deepEqual(browser.exceptions, []);
    console.log('product-search-page-test PASS');
  } finally {
    await browser?.close();
    await server?.stop('search-page-test');
    await engine?.close();
    offline.closeAllConnections();
    await new Promise(resolve => offline.close(resolve));
  }
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
