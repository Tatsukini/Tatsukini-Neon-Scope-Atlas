/* NEON//SCOPE ATLAS — front-end. Talks to C# via WebView2 bridge; falls back to snapshot.json in browser preview. */
(() => {
  'use strict';

  const CHANNELS = {
    canary: { id: 'canary', label: 'Canary', letter: 'C', repo: 'scopeCanary', role: '试验频道 / 最新功能先行' },
    stable: { id: 'stable', label: 'Stable', letter: 'S', repo: 'scopeStable', role: '稳定版 / 月底与最后 canary 对齐' },
  };
  const ROLE_LABEL = { scope: 'NEON//SCOPE', manager: '插件管理器', api: 'Addon-API', plugin: '官方插件' };
  const ROLE_SHORT = { scope: 'SCOPE', manager: 'MANAGER', api: 'ADDON API', plugin: 'PLUGIN' };
  const ROLE_ORDER = { scope: 0, manager: 1, api: 2, plugin: 3 };
  const CHECK_ITEMS = [
    '确认 Canary 体检：无 error / 无未解释 warn',
    '运行回归：suite 22/22 · edge 8/8 · features 5/5 · studio 20/20',
    '更新 README / CHANGELOG / EXE使用说明 / PLUGIN_SPEC / RELEASE notes',
    '构建并发布本月最后一个 Canary（exe + zip，tag 指向源码提交）',
    '月底：插件管理器 R ← C 同步（版本 / API / 图标 / 协议文档）',
    '月底：Addon-API R ← C 同步（版本 / API / README）',
    '月底：Stable 源码 / 版本 / tag / Release 对齐本次 Canary',
    '核对 Release 资产完整性与 tag 指向；关闭旧 tag / 旧资产',
  ];

  const state = {
    data: null,
    bridge: !!(window.chrome && window.chrome.webview),
    snapshotMode: false,
    channel: localStorage.getItem('atlas.channel') === 'stable' ? 'stable' : 'canary',
    manager: localStorage.getItem('atlas.manager') === 'R' ? 'R' : 'C',
    api: localStorage.getItem('atlas.api') === 'R' ? 'R' : 'C',
    auto: localStorage.getItem('atlas.auto') !== '0',
    filter: localStorage.getItem('atlas.filter') || 'all',
    loading: true,
    refreshing: false,
    error: null,
    modalOpen: false,
    notes: localStorage.getItem('atlas.notes') || '',
    notesSavedAt: null,
    checks: {},
  };

  // ── bridge ─────────────────────────────────────────────────
  const pending = new Map();
  let seq = 0;
  if (state.bridge) {
    window.chrome.webview.addEventListener('message', (e) => {
      const msg = e.data;
      if (!msg || msg.id == null || !pending.has(msg.id)) return;
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.ok) p.resolve(msg.data);
      else p.reject(new Error(msg.error || 'ATLAS 桥接错误'));
    });
  }
  function call(action, payload = {}, timeout = 45000) {
    return new Promise((resolve, reject) => {
      if (!state.bridge) { reject(new Error('当前为浏览器预览模式（无桌面桥接）')); return; }
      const id = ++seq;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('请求超时：' + action)); }, timeout);
      pending.set(id, { resolve, reject, timer });
      window.chrome.webview.postMessage({ id, action, payload });
    });
  }

  async function loadSnapshot() {
    const res = await fetch('snapshot.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('无法读取 snapshot.json（浏览器预览需要先运行 ATLAS --dump）');
    const data = await res.json();
    data.source = 'snapshot';
    data.stale = true;
    state.snapshotMode = true;
    return data;
  }

  async function refresh(force = true) {
    if (state.refreshing) return;
    state.refreshing = true;
    state.error = null;
    render();
    try {
      const data = state.bridge ? await call('overview', { force }) : await loadSnapshot();
      if (!data || !data.repos) throw new Error('返回数据为空');
      state.data = data;
      initChecks();
      if (data.errors && data.errors.length) toast(`抓取完成，但有 ${data.errors.length} 条告警`, true);
    } catch (err) {
      state.error = String(err && err.message ? err.message : err);
      if (!state.data) { /* keep loading error state */ }
      toast('刷新失败：' + state.error, true);
    } finally {
      state.loading = false;
      state.refreshing = false;
      render();
      if (state.data) window.__ATLAS_READY = true;
    }
  }

  // ── helpers ─────────────────────────────────────────────────
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const attr = esc;
  const pluginKeys = () => Object.keys(state.data?.repos || {}).filter(key => repo(key)?.role === 'plugin');
  const repo = (k) => (state.data && state.data.repos ? state.data.repos[k] : null);
  const plugin = (r) => (r && r.files ? r.files.plugin : null);
  const core = (r) => (r && r.files ? r.files.core : null);
  const norm = (s) => String(s == null ? '' : s).trim().replace(/__/g, '_');
  const relTag = (r) => (r && r.release && r.release.tag) || '—';
  const topTag = (r) => (r && r.tags && r.tags.length ? r.tags[0].name : relTag(r));
  const ago = (iso) => {
    if (!iso) return '—';
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return '—';
    const s = (Date.now() - t) / 1000;
    if (s < 60) return '刚刚';
    if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
    if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
    if (s < 86400 * 45) return Math.floor(s / 86400) + ' 天前';
    return new Date(t).toISOString().slice(0, 10);
  };
  const dt = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '—';
    return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const fmtTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '—';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  };
  const bytes = (n) => {
    if (!n) return '—';
    if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    if (n > 1024) return (n / 1024).toFixed(1) + ' KB';
    return n + ' B';
  };
  const sevText = { ok: '通过', warn: '注意', error: '需处理', pending: '待月底', info: '提示' };
  const sevIcon = { ok: '✓', warn: '!', error: '×', pending: '↻', info: 'i' };

  function syncWindow() {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    const last = new Date(y, m + 1, 0);
    const lastStart = new Date(y, m + 1, 0, 0, 0, 0, 0);
    const todayStart = new Date(y, m, now.getDate());
    const days = Math.max(0, Math.round((lastStart - todayStart) / 86400000));
    const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
    return {
      days, monthKey, isWindow: days === 0,
      label: `${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`,
      full: `${y}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`,
    };
  }
  function initChecks() {
    const sw = syncWindow();
    const key = 'atlas.checks.' + sw.monthKey;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { saved = {}; }
    state.checks = saved;
    state.checkKey = key;
  }
  function saveChecks() { try { localStorage.setItem(state.checkKey || ('atlas.checks.' + syncWindow().monthKey), JSON.stringify(state.checks)); } catch { } }

  function toast(text, isErr = false) {
    const root = $('#toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast' + (isErr ? ' err' : '');
    el.textContent = text;
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; setTimeout(() => el.remove(), 300); }, 3000);
  }

  async function doCopy(text, label = '已复制') {
    try {
      if (state.bridge) await call('copy', { text });
      else if (navigator.clipboard) await navigator.clipboard.writeText(text);
      else throw new Error('无剪贴板');
      toast(`${label} · ${String(text).slice(0, 46)}${String(text).length > 46 ? '…' : ''}`);
    } catch (e) { toast('复制失败：' + (e.message || e), true); }
  }
  async function doOpen(url) {
    try {
      if (state.bridge) await call('open', { url });
      else window.open(url, '_blank', 'noopener');
    } catch (e) { toast('打开失败：' + (e.message || e), true); }
  }

  // ── health ─────────────────────────────────────────────────
  // Channel-specific patches may differ even after host API alignment.
  function pairState(c, r) {
    if (!c.version || !r.version || !Number(c.apiVersion) || !Number(r.apiVersion)) return '缺少版本信息';
    if (Number(c.apiVersion) !== Number(r.apiVersion)) return 'API 待对齐';
    return c.version === r.version ? '已同步' : 'API 一致，版本独立';
  }
  function expectedApi(ch, cr) {
    if (ch === 'canary') return 3;
    if (cr?.version) return cr.version.localeCompare('0.2.0','en',{numeric:true}) >= 0 ? 3 : 1;
    return cr?.hostApi || 1;
  }
  function incompatible(p,ch) {
    const core = repo(CHANNELS[ch].repo)?.files?.core;
    const rules = p.compatibility || {};
    return ![1,2,3].includes(Number(p.apiVersion)) || Number(p.apiVersion) > (core?.hostApi || expectedApi(ch,core))
      || (rules.channels && (!Array.isArray(rules.channels) || !rules.channels.includes(ch)))
      || (rules.requires && (!Array.isArray(rules.requires) || rules.requires.some(name => !core?.capabilities?.includes(name))))
      || (rules.minVersion && String(core?.version || '').localeCompare(rules.minVersion,'en',{numeric:true}) < 0)
      || ((!rules.minVersion || rules.minVersion === core?.version) && rules.minBuild && String(core?.build || '').localeCompare(rules.minBuild,'en',{numeric:true}) < 0);
  }

  function buildHealth() {
    const out = [];
    const H = (sev, title, detail, tags = []) => out.push({ sev, title, detail, tags });
    const c = repo('scopeCanary'), s = repo('scopeStable');
    const mc = repo('managerC'), mr = repo('managerR'), ac = repo('apiC'), ar = repo('apiR');
    const ch = state.channel;

    const scopes = [
      ['scopeCanary', 'NEON//SCOPE Canary', 'canary', 3, 'AGPL-3.0-or-later', c],
      ['scopeStable', 'NEON//SCOPE Stable', 'stable', expectedApi('stable', core(s)), expectedApi('stable', core(s)) >= 3 ? 'AGPL-3.0-or-later' : 'GPL-3.0-or-later', s],
    ];
    for (const [key, label, chKey, api, lic, r] of scopes) {
      if (!r) { H('error', `${label} 仓库数据缺失`, '未能从 GitHub / 缓存读取该仓库。', [key]); continue; }
      const f = r.files || {}, cr = f.core || {}, rel = r.release, appTag = cr.versionTag || '';
      const probs = [];
      if (cr.hostApi && cr.hostApi !== api) probs.push(['warn',label+' 宿主 API 与版本不符','API '+cr.hostApi+' · 预期 API '+api]);
      if (cr.channelKind !== chKey || cr.releaseRepo !== r.fullName)
        probs.push(['error',label+' 频道或更新源错误',String(cr.channelKind)+' · '+cr.releaseRepo]);
      if (!cr.version || !cr.build) probs.push(['error', `${label} 版本常量解析失败`, 'js/core.js 未找到 APP_VERSION / APP_BUILD']);
      if (!rel) probs.push(['warn', `${label} 没有 GitHub Release`, '更新器无法发现该频道版本']);
      else if (rel.tag !== appTag) probs.push(['error', `${label} 发布 tag ≠ APP_VERSION_TAG`, `release ${rel.tag} · app ${appTag}；更新器会判定不是当前版本`]);
      else {
        const names = (rel.assets || []).map((a) => a.name);
        if (!names.some((n) => /\.exe$/i.test(n)) || !names.some((n) => /\.zip$/i.test(n))) probs.push(['warn', `${label} Release 资产不完整`, names.join(' · ') || '无资产']);
      }
      if (f.badges) {
        const b = norm(f.badges[chKey]);
        if (b !== norm(appTag)) probs.push(['warn', `${label} README 徽章与构建不一致`, `README ${b || '无'} · 应为 ${appTag}`]);
      } else probs.push(['warn', `${label} README 未找到 ${chKey} 徽章`, '无法确认文档与构建一致']);
      if (f.exeFirst && appTag && !f.exeFirst.includes(cr.build || '@@')) probs.push(['warn', `${label} EXE使用说明 首行不一致`, f.exeFirst]);
      if (f.licenseKind && f.licenseKind !== lic) probs.push(['warn', `${label} LICENSE 类型不符合频道约定`, `${f.licenseKind} · 预期 ${lic}`]);
      if (f.specVersion && String(f.specVersion) !== String(cr.hostApi ?? api)) probs.push(['warn', `${label} PLUGIN_SPEC 版本不符`, `v${f.specVersion} · 预期 API ${cr.hostApi ?? api}`]);
      if (probs.length) for (const [sev, t, d] of probs) H(sev, t, d, [key]);
      else H('ok', `${label} 版本链路自洽`, `tag ${appTag} · ${cr.version} / build ${cr.build} · README / EXE / Release 资产 / 许可 / 协议 全部一致`, [key]);

      if (rel && r.tags && r.mainSha) {
        const t = r.tags.find((x) => x.name === rel.tag);
        if (t && t.sha && t.sha !== r.mainSha) {
          const idx = (r.commits || []).findIndex((x) => x.sha === t.sha);
          H('info', `${label} main 领先发布 tag`, idx > 0
            ? `main ${r.mainShort} 比 ${rel.tag} 多 ${idx} 个提交，具体差异请核对提交内容`
            : `main ${r.mainShort} ≠ ${rel.tag} @ ${t.short || t.sha.slice(0, 7)}`, [key]);
        }
      }
    }

    // C/R monthly separation
    const pair = (cRepo, rRepo, label, keyC, keyR) => {
      if (!cRepo || !rRepo) return;
      const cp = plugin(cRepo) || {}, rp = plugin(rRepo) || {};
      const status = pairState(cp,rp);
      const severity = status === '已同步' ? 'ok' : status === 'API 一致，版本独立' ? 'info' : 'pending';
      H(severity, label+' C/R · '+status, 'C '+(cp.version || '?')+' / API '+(cp.apiVersion || '?')+' · R '+(rp.version || '?')+' / API '+(rp.apiVersion || '?'), [keyC,keyR]);
    };
    pair(mc, mr, '插件管理器', 'managerC', 'managerR');
    pair(ac, ar, 'Addon-API', 'apiC', 'apiR');

    // license consistency (manifest vs LICENSE)
    const nonScope = [
      ['managerC', '插件管理器 C'], ['managerR', '插件管理器 R'], ['apiC', 'Addon-API C'], ['apiR', 'Addon-API R'],
      ...pluginKeys().map(key => [key, repo(key).label]),
    ];
    let licChecked = 0, licBad = 0;
    for (const [key, label] of nonScope) {
      const r = repo(key), p = plugin(r);
      if (!r || !p) continue;
      const pl = String(p.license || ''), kind = (r.files && r.files.licenseKind) || 'unknown';
      const sourceLicense = r.files?.entryLicense;
      if (!pl || kind === 'unknown' || pl !== kind || (sourceLicense && sourceLicense !== kind)) { licBad++; H('warn', `${label} 许可声明不一致`, `plugin.json=${pl || '无'} · LICENSE=${kind} · 入口 SPDX=${sourceLicense || '未读取'}`, [key]); }
      else licChecked++;
    }
    if (!licBad && licChecked) H('ok', '插件许可声明一致', `${licChecked} 个插件仓库的 plugin.json 与 LICENSE 匹配`);

    // selected manager / API compatibility
    const host = core(ch === 'canary' ? c : s);
    const hostApi = host?.hostApi || expectedApi(ch,host);
    for (const [group,variant,key] of [['管理器',state.manager,'manager'],['Addon-API',state.api,'api']]) {
      const selected = key + variant;
      const p = plugin(repo(selected));
      const expected = ch === 'canary' ? 'C' : 'R';
      if (!p || expected !== variant) H('warn',group+' 频道不匹配或清单缺失',ch+' 应使用 '+expected,[selected]);
      else if (key === 'manager' && hostApi === 1)
        H('pending','当前宿主使用内置管理器','外部管理器 '+variant+' 需要 API '+p.apiVersion,[selected]);
      else H(incompatible(p,ch)?'warn':'ok', group+' '+variant+' · '+p.version,
        '插件 API '+p.apiVersion+' / 宿主 API '+hostApi,[selected]);
    }
    for (const key of Object.keys(state.data.repos)) {
      const r = repo(key);
      if (r.role === 'scope') continue;
      const p = plugin(r);
      if (!p) { H('warn', r.label+' 缺少清单', r.fullName, [key]); continue; }
      const tag = r.tags?.find(t => t.name.replace(/^v/i,'') === p.version);
      if (!tag) H('warn',r.label+' 缺少对应标签',p.version,[key]);
      else if (tag.sha && r.mainSha && tag.sha !== r.mainSha)
        H('info',r.label+' 分支与版本标签不同',tag.name+' · '+r.mainShort,[key]);
      if (r.role === 'plugin' && incompatible(p, ch))
        H('warn',r.label+' 与当前宿主不兼容','API '+p.apiVersion+' · '+(p.compatibility?.minBuild || '请检查宿主版本'),[key]);
    }
    if (c && c.files && c.files.core && c.files.core.managerBundled === true) H('info', 'Canary 源码 APP_ADDON_MANAGER_BUNDLED=true', '自用 / dev 构建会内置管理器；发布包用 build-native.ps1 -ForDistribution 关闭内置并改为按频道安装 C/R 管理器。', ['scopeCanary']);
    if (state.data.stale) H('warn', '数据来自缓存 / 快照', state.snapshotMode ? '当前为浏览器预览快照，不是实时 GitHub 数据。' : '本次实时刷新部分失败，显示的是上一次快照。', []);
    if (state.data.errors && state.data.errors.length) H('warn', `抓取告警 ${state.data.errors.length} 条`, state.data.errors.slice(0, 3).join(' · '), []);
    return out;
  }

  // ── render pieces ──────────────────────────────────────────
  const logo = `<svg class="brand-logo" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ed8ff"/><stop offset=".42" stop-color="#fff"/><stop offset=".74" stop-color="#ffc4dc"/><stop offset="1" stop-color="#c8b8ff"/></linearGradient></defs><rect width="64" height="64" fill="url(#lg)"/><rect x="5" y="5" width="54" height="54" fill="none" stroke="#20335a" stroke-width="1.4"/><polygon points="29.2,51 36.8,51 32.8,13 30.8,13" fill="#4a9fe8"/><polygon points="35.6,51 43.2,51 33.4,13 31.2,13" fill="#ff7fb4"/><polygon points="22,37 44,37 46,42 19,42" fill="#8d7bff"/><rect x="46" y="46" width="4" height="4" fill="#4a9fe8"/><rect x="51" y="46" width="4" height="4" fill="#ff7fb4"/><rect x="56" y="46" width="4" height="4" fill="#8d7bff"/></svg>`;

  function topbar() {
    const last = state.data ? fmtTime(state.data.generatedAt) : '—';
    return `<header class="topbar">
      <div class="brand">${logo}<div><div class="brand-name">NEON<span class="slash">//</span>SCOPE <span class="atlas">ATLAS</span></div><div class="brand-sub">CHANNEL OPS · 双频道维护台</div></div></div>
      <div class="channel-box"><span class="channel-label">OBSERVE</span>
        <div class="seg">
          <button data-action="channel" data-value="canary" class="${state.channel === 'canary' ? 'on' : ''}"><b>C</b> Canary <small>${esc(core(repo('scopeCanary'))?.build || '—')}</small></button>
          <button data-action="channel" data-value="stable" class="${state.channel === 'stable' ? 'on' : ''}"><b>S</b> Stable <small>${esc(core(repo('scopeStable'))?.build || '—')}</small></button>
        </div>
      </div>
      <div class="top-right">
        <span class="live"><i class="dot live"></i>${state.snapshotMode ? 'SNAPSHOT' : (state.auto ? 'LIVE' : 'PAUSED')}</span>
        <label class="switch" title="每 60 秒自动刷新"><input type="checkbox" id="auto-toggle" ${state.auto ? 'checked' : ''}/> AUTO 60s</label>
        <button class="btn primary" data-action="refresh" ${state.refreshing ? 'disabled' : ''}>${state.refreshing ? '<i class="spin"></i> 刷新中' : '↻ 刷新'}</button>
        <span class="updated">${state.data ? `更新 ${last}` : '等待数据'}</span>
      </div>
    </header>`;
  }

  function hero() {
    const r = repo(state.channel === 'canary' ? 'scopeCanary' : 'scopeStable');
    const cr = core(r) || {};
    const rel = r && r.release;
    const pMan = plugin(state.manager === 'C' ? repo('managerC') : repo('managerR')) || {};
    const pApi = plugin(state.api === 'C' ? repo('apiC') : repo('apiR')) || {};
    const chMeta = CHANNELS[state.channel];
    const hostApi = cr.hostApi || expectedApi(state.channel,cr);
    const tagOk = rel && rel.tag === cr.versionTag;
    const mainShort = r && r.mainShort ? r.mainShort : '—';
    return `<div class="focus panel plain">
      <div class="focus-top">
        <span class="pill ${state.channel === 'canary' ? 'blue' : 'pink'}">${chMeta.letter} · ${chMeta.label.toUpperCase()}</span>
        <span class="focus-kicker">FOCUS / ${esc(chMeta.role)}</span>
        <span class="pill ${tagOk ? 'ok' : 'warn'}" style="margin-left:auto">${tagOk ? '版本链路一致' : '需要检查版本链路'}</span>
      </div>
      <div class="focus-grid">
        <div>
          <div class="focus-ver"><span class="focus-v">${esc(cr.version || '—')}</span><span class="focus-build">BUILD ${esc(cr.build || '—')}</span></div>
          <div class="focus-label">CURRENT CHANNEL BUILD</div>
          <div class="focus-tag">${esc(cr.versionTag || '无法解析 APP_VERSION_TAG')}</div>
          <div class="focus-meta">
            <span class="kv">${rel ? `发布 <b>${esc(rel.tag || '—')}</b>` : '无 GitHub Release'}</span>
            <span class="kv">main <b>${esc(mainShort)}</b></span>
            <span class="kv">${esc(r && r.mainDate ? ago(r.mainDate) : '—')}</span>
          </div>
          <div class="focus-actions">
            <button class="btn small" data-action="open" data-url="${attr(r && r.htmlUrl ? r.htmlUrl : '')}">↗ 打开仓库</button>
            ${rel && rel.url ? `<button class="btn small" data-action="open" data-url="${attr(rel.url)}">↗ Release</button>` : ''}
            ${cr.versionTag ? `<button class="btn small" data-action="copy" data-copy="${attr(cr.versionTag)}">复制 tag</button>` : ''}
            ${r ? `<button class="btn small" data-action="repo-detail" data-key="${attr(r.key)}">详情</button>` : ''}
          </div>
        </div>
        <div class="focus-side">
          <div class="line"><span>观察组合</span><b>${esc(chMeta.label)} · 管理器 ${esc(state.manager)} · API ${esc(state.api)}</b></div>
          <div class="line"><span>插件管理器</span><b>${esc(state.manager)} · ${esc(pMan.version || '—')} · API ${esc(pMan.apiVersion ?? '—')}</b></div>
          <div class="line"><span>Addon-API</span><b>${esc(state.api)} · ${esc(pApi.version || '—')} · API ${esc(pApi.apiVersion ?? '—')}</b></div>
          <div class="line"><span>宿主插件 API</span><b>API ${hostApi} · ${esc(r && r.files && r.files.specVersion ? 'PLUGIN_SPEC v' + r.files.specVersion : '未读取')}</b></div>
          <div class="line"><span>许可</span><b>${esc(r && r.files && r.files.licenseKind ? r.files.licenseKind : '—')}</b></div>
          <div class="line"><span>Build 提交</span><b>${esc(r && r.mainSha ? r.mainSha.slice(0, 10) : '—')}</b></div>
        </div>
      </div>
      <div class="deco"><i style="background:#9ed8ff"></i><i style="background:#fff"></i><i style="background:#ffc4dc"></i><i style="background:#c8b8ff"></i></div>
    </div>`;
  }

  function observe() {
    const mc = plugin(repo('managerC')) || {}, mr = plugin(repo('managerR')) || {};
    const ac = plugin(repo('apiC')) || {}, ar = plugin(repo('apiR')) || {};
    const expected = state.channel === 'canary' ? { m: 'C', a: 'C' } : { m: 'R', a: 'R' };
    const matched = state.manager === expected.m && state.api === expected.a;
    return `<div class="observe panel plain">
      <div class="sec-head" style="margin-bottom:2px"><span class="sec-index">02</span><span class="sec-title">观察对象</span><span class="sec-en">OBSERVATION TARGET</span></div>
      <div class="observe-row">
        <div class="lab"><span>PLUGIN MANAGER / 插件管理器</span><em>${state.manager === 'C' ? `C · ${esc(mc.version || '—')} · API ${esc(mc.apiVersion ?? '—')}` : `R · ${esc(mr.version || '—')} · API ${esc(mr.apiVersion ?? '—')}`}</em></div>
        <div class="seg mini">
          <button data-action="manager" data-value="C" class="${state.manager === 'C' ? 'on' : ''}"><b>C</b> ${esc(mc.version || '—')} <small>Canary</small></button>
          <button data-action="manager" data-value="R" class="${state.manager === 'R' ? 'on' : ''}"><b>R</b> ${esc(mr.version || '—')} <small>Stable</small></button>
        </div>
      </div>
      <div class="observe-row">
        <div class="lab"><span>ADDON API / 公共 API 插件</span><em>${state.api === 'C' ? `C · ${esc(ac.version || '—')} · API ${esc(ac.apiVersion ?? '—')}` : `R · ${esc(ar.version || '—')} · API ${esc(ar.apiVersion ?? '—')}`}</em></div>
        <div class="seg mini">
          <button data-action="api" data-value="C" class="${state.api === 'C' ? 'on' : ''}"><b>C</b> ${esc(ac.version || '—')} <small>Canary</small></button>
          <button data-action="api" data-value="R" class="${state.api === 'R' ? 'on' : ''}"><b>R</b> ${esc(ar.version || '—')} <small>Stable</small></button>
        </div>
      </div>
      <div class="match ${matched ? 'ok' : 'warn'}">${matched ? '✓ 观察组合匹配：' + state.channel.toUpperCase() + ' 宿主 + ' + state.manager + ' 管理器 + ' + state.api + ' Addon-API' : '! 跨频道观察：' + state.channel.toUpperCase() + ' 宿主 + ' + state.manager + ' 管理器 + ' + state.api + ' Addon-API（用于对比 / 排查，不代表兼容）'}</div>
      <div class="hint"><b>双版本强分离：</b>平时 C / R 各自维护；只有每月底 C → R 同步一次。NEON//SCOPE、插件管理器、Addon-API 都遵循同一规则；Canary 不向下兼容，由 Stable 月底向上对齐。<br>切换观察对象只影响本页视图与兼容性提示，不改任何仓库。</div>
    </div>`;
  }

  function healthPanel() {
    const items = buildHealth();
    const counts = { ok: 0, warn: 0, error: 0, pending: 0, info: 0 };
    items.forEach((i) => { counts[i.sev] = (counts[i.sev] || 0) + 1; });
    return `<section class="panel panel-pad">
      <div class="sec-head"><span class="sec-index">03</span><span class="sec-title">维护体检</span><span class="sec-en">HEALTH CHECK</span><span class="sec-note">${items.length} 项 · 实时</span></div>
      <div class="metrics">
        <div class="metric ok"><span class="n">${counts.ok}</span><span class="l">PASS / 通过</span></div>
        <div class="metric warn"><span class="n">${counts.warn}</span><span class="l">ATTENTION / 注意</span></div>
        <div class="metric error"><span class="n">${counts.error}</span><span class="l">ACTION / 需处理</span></div>
        <div class="metric pending"><span class="n">${counts.pending}</span><span class="l">PENDING / 待核对</span></div>
      </div>
      <div class="health-list">${items.length ? items.map((it) => `<div class="health-item ${it.sev}">
        <span class="h-ico">${sevIcon[it.sev] || 'i'}</span>
        <div class="grow"><div class="h-title">${esc(it.title)}</div>${it.detail ? `<div class="h-detail">${esc(it.detail)}</div>` : ''}
          ${it.tags && it.tags.length ? `<div class="h-tags">${it.tags.map((t) => `<span class="h-tag">${esc(t)}</span>`).join('')}</div>` : ''}
        </div></div>`).join('') : '<div class="health-empty">暂无体检数据</div>'}</div>
    </section>`;
  }

  function matrixRows() {
    const ch = state.channel;
    const rows = [];
    const mk = (key, o) => rows.push({ key, ...o });
    for (const [key, label, chId] of [['scopeCanary', 'NEON//SCOPE Canary', 'canary'], ['scopeStable', 'NEON//SCOPE Stable', 'stable']]) {
      const r = repo(key), cr = core(r) || {}, f = r ? (r.files || {}) : {};
      const ok = r && r.release && r.release.tag === cr.versionTag && norm(f.badges && f.badges[chId]) === norm(cr.versionTag);
      mk(key, {
        role: 'scope', label, sub: chId === 'canary' ? 'Canary 频道 · 最后 canary' : 'Stable 频道 · 月度对齐',
        version: cr.version || '—', build: cr.build, api: f.specVersion ? 'SPEC v' + f.specVersion : '—', tag: relTag(r),
        license: f.licenseKind || '—', selected: ch === chId,
        status: ok ? ['ok', '链路一致'] : ['warn', '有差异'], selectAs: ['channel', chId],
      });
    }
    for (const [key, label, variant, selected] of [['managerC', '插件管理器 C', 'C', state.manager === 'C'], ['managerR', '插件管理器 R', 'R', state.manager === 'R']]) {
      const r = repo(key), p = plugin(r) || {};
      mk(key, { role: 'manager', label, sub: variant === 'C' ? 'Canary 侧 · 可加载 API 3' : 'Stable 侧 · 正式频道', version: p.version || '—', api: p.apiVersion != null ? 'API ' + p.apiVersion : '—', tag: topTag(r), license: (r && r.files && r.files.licenseKind) || p.license || '—', selected, status: variant !== (ch==='canary'?'C':'R') ? ['pending','其他频道'] : incompatible(p,ch) ? ['warn','需匹配宿主'] : ['ok','匹配'], selectAs: ['manager', variant] });
    }
    for (const [key, label, variant, selected] of [['apiC', 'Addon-API C', 'C', state.api === 'C'], ['apiR', 'Addon-API R', 'R', state.api === 'R']]) {
      const r = repo(key), p = plugin(r) || {};
      mk(key, { role: 'api', label, sub: (variant === 'C' ? 'Canary' : 'Stable') + (Number(p.apiVersion) >= 3 ? ' · 含分析 / 时间轴包装' : ' · 基础工具箱'), version: p.version || '—', api: p.apiVersion != null ? 'API ' + p.apiVersion : '—', tag: topTag(r), license: (r && r.files && r.files.licenseKind) || p.license || '—', selected, status: variant !== (ch==='canary'?'C':'R') ? ['pending','其他频道'] : incompatible(p,ch) ? ['warn','需匹配宿主'] : ['ok','匹配'], selectAs: ['api', variant] });
    }
    for (const key of pluginKeys()) {
      const r = repo(key), p = plugin(r) || {};
      const bad = incompatible(p,ch);
      mk(key, { role: 'plugin', label: r ? r.label : key, sub: '官方 GitHub 插件', version: p.version || '—', api: p.apiVersion != null ? 'API ' + p.apiVersion : '—', tag: topTag(r), license: (r && r.files && r.files.licenseKind) || p.license || '—', selected: false, status: bad ? ['warn', '需匹配宿主'] : ['ok', '可安装'], selectAs: null });
    }
    return rows;
  }

  function matrixPanel() {
    const rows = matrixRows();
    return `<section class="panel panel-pad">
      <div class="sec-head"><span class="sec-index">04</span><span class="sec-title">版本矩阵</span><span class="sec-en">VERSION MATRIX</span><span class="sec-note">点击管理器 / API 行可切换观察对象</span></div>
      <div class="matrix-wrap"><table class="matrix"><thead><tr><th>对象</th><th>版本</th><th>API</th><th>最新 tag / Release</th><th>许可</th><th>状态</th><th></th></tr></thead><tbody>
        ${rows.map((row, idx) => {
          const r = repo(row.key);
          return `<tr class="${row.selected ? 'selected' : ''}" ${row.selectAs ? `data-row-select="${row.selectAs[0]}" data-row-value="${row.selectAs[1]}"` : ''}>
            <td><div class="obj"><span class="ix">${String(idx + 1).padStart(2, '0')}</span><div><b>${esc(row.label)}</b><span class="sub">${esc(row.sub)}</span></div></div></td>
            <td><span class="ver">${esc(row.version)}</span>${row.build ? `<span class="faint mono" style="font-size:8.5px"> / ${esc(row.build)}</span>` : ''}</td>
            <td><span class="pill ${row.role === 'manager' ? 'pink' : row.role === 'api' ? 'purple' : row.role === 'scope' ? 'blue' : 'white'}">${esc(row.api)}</span></td>
            <td><span class="tagtxt">${esc(row.tag)}</span></td>
            <td><span class="mono" style="font-size:9px">${esc(row.license)}</span></td>
            <td><span class="pill ${row.status[0]}">${esc(row.status[1])}</span>${row.selected ? ' <span class="pill white">观察中</span>' : ''}</td>
            <td><div class="act"><button class="btn icon" title="打开仓库" data-action="open" data-url="${attr(r && r.htmlUrl ? r.htmlUrl : '')}">↗</button>${r && r.release && r.release.url ? `<button class="btn icon" title="打开 Release" data-action="open" data-url="${attr(r.release.url)}">⤓</button>` : ''}</div></td>
          </tr>`;
        }).join('')}
      </tbody></table></div>
    </section>`;
  }

  function repoDesc(r) {
    const p = plugin(r);
    // manifest is the source of truth for plugin repos; GitHub repo descriptions
    // are often left over from an older release.
    const d = (p && p.description) || (r && r.description) || '—';
    return esc(d);
  }

  function repoCard(r, idx) {
    if (!r) return '';
    const p = plugin(r);
    const cr = core(r);
    const f = r.files || {};
    const selected = (r.role === 'scope' && ((r.channel === 'canary' && state.channel === 'canary') || (r.channel === 'stable' && state.channel === 'stable')))
      || (r.role === 'manager' && state.manager === (r.key === 'managerC' ? 'C' : 'R'))
      || (r.role === 'api' && state.api === (r.key === 'apiC' ? 'C' : 'R'));
    const version = p ? (p.version || '—') : (cr ? (cr.version || '—') : '—');
    const build = cr ? cr.build : null;
    const api = p && p.apiVersion != null ? 'API ' + p.apiVersion : (f.specVersion ? 'SPEC v' + f.specVersion : '—');
    const lic = f.licenseKind || (p && p.license) || '—';
    const tags = r.tags || [];
    const tagOptions = tags.map((t) => `<option value="${attr(t.name)}">${esc(t.name)}</option>`).join('');
    const install = r.role !== 'scope' ? `<button class="btn small primary" data-action="copy" data-copy="${attr(r.installId || r.fullName)}" title="复制安装 ID">复制 ID</button>` : `<button class="btn small primary" data-action="copy" data-copy="${attr(r.fullName)}" title="复制仓库">复制仓库</button>`;
    const releaseBtn = r.release && r.release.url ? `<button class="btn small" data-action="open" data-url="${attr(r.release.url)}" title="打开 Release">⤓</button>` : '';
    return `<article class="repo-card role-${r.role} ${selected ? 'selected' : ''}" data-repo-card="${attr(r.key)}">
      <div class="repo-card-top"><span class="repo-idx">R${String(idx + 1).padStart(2, '0')}</span><span class="repo-role ${r.role}">${ROLE_SHORT[r.role] || r.role}</span><span class="pill ${r.channel === 'canary' ? 'blue' : r.channel === 'stable' ? 'pink' : 'white'}">${r.channel === 'shared' ? '共享' : r.channel === 'canary' ? 'C' : 'S'}</span>${selected ? '<span class="pill white" style="margin-left:auto">观察中</span>' : ''}</div>
      <div class="rc-label">${esc(r.label || r.fullName)}</div>
      <div class="rc-path" title="${attr(r.fullName)}">${esc(r.fullName)}</div>
      <div class="rc-desc">${repoDesc(r)}</div>
      <div class="rc-version"><span class="v">${esc(version)}</span>${build ? `<span class="b">BUILD ${esc(build)}</span>` : ''}<span class="pill ${r.role === 'manager' ? 'pink' : r.role === 'api' ? 'purple' : r.role === 'scope' ? 'blue' : 'white'}">${esc(api)}</span><span class="pill white">${esc(lic)}</span></div>
      <div class="rc-meta"><span>main <b>${esc(r.mainShort || '—')}</b></span><span>${esc(ago(r.mainDate || r.pushedAt))}</span>${r.release ? `<span>release <b>${esc(r.release.tag || '—')}</b></span>` : '<span>无 Release</span>'}</div>
      <div class="rc-commit"><span class="mono">${esc(r.mainShort || '—')}</span><span>${esc(r.mainMessage || r.description || '—')}</span></div>
      ${r.role === 'scope' && cr && cr.versionTag ? `<div class="rc-alert" style="color:#1c6da4;background:#eff9ff;border-color:#b9e3fb">versionTag ${esc(cr.versionTag)}</div>` : ''}
      <div class="rc-foot">
        <select data-tag-repo="${attr(r.fullName)}" data-tag-label="${attr(r.label || r.fullName)}" ${tags.length ? '' : 'disabled'} title="${r.role === 'scope' ? '查看该 tag 的版本常量' : '查看该 tag 的 plugin.json'}"><option value="">${tags.length ? (r.role === 'scope' ? '查看 tag 版本…' : '查看 tag 清单…') : '无 tag'}</option>${tagOptions}</select>
        <button class="btn small" data-action="repo-detail" data-key="${attr(r.key)}">详情</button>
        ${releaseBtn}
        ${install}
      </div>
    </article>`;
  }

  function reposPanel() {
    const keys = Object.keys(state.data.repos || {}).sort((a, b) => {
      const ra = state.data.repos[a], rb = state.data.repos[b];
      return (ROLE_ORDER[ra.role] ?? 9) - (ROLE_ORDER[rb.role] ?? 9) || (ra.key < rb.key ? -1 : 1);
    });
    const filters = [['all', '全部'], ['scope', 'SCOPE'], ['manager', '管理器'], ['api', 'ADDON API'], ['plugin', '插件']];
    const shown = keys.filter((k) => state.filter === 'all' || state.data.repos[k].role === state.filter);
    return `<section class="panel panel-pad">
      <div class="sec-head"><span class="sec-index">05</span><span class="sec-title">仓库档案</span><span class="sec-en">REPOSITORIES</span>
        <div class="repo-filters">${filters.map(([id, label]) => `<button data-action="filter" data-value="${id}" class="${state.filter === id ? 'on' : ''}">${label} ${id === 'all' ? keys.length : keys.filter((k) => state.data.repos[k].role === id).length}</button>`).join('')}</div>
      </div>
      <div class="repo-grid">${shown.map((k, i) => repoCard(state.data.repos[k], keys.indexOf(k))).join('') || '<div class="empty-state">没有符合条件的仓库</div>'}</div>
    </section>`;
  }

  function activityPanel() {
    const keys = [state.channel === 'canary' ? 'scopeCanary' : 'scopeStable', state.manager === 'C' ? 'managerC' : 'managerR', state.api === 'C' ? 'apiC' : 'apiR'];
    const items = [];
    const seen = new Set();
    for (const key of keys) {
      const r = repo(key); if (!r) continue;
      for (const c of (r.commits || [])) {
        if (!c.sha || seen.has(c.sha)) continue; seen.add(c.sha);
        items.push({ ...c, label: r.label, key });
      }
    }
    items.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    const top = items.slice(0, 9);
    return `<section class="panel panel-pad">
      <div class="sec-head"><span class="sec-index">06</span><span class="sec-title">最近提交</span><span class="sec-en">ACTIVITY</span><span class="sec-note">${esc(state.channel.toUpperCase())} + 管理器 ${esc(state.manager)} + Addon-API ${esc(state.api)}</span></div>
      <div class="activity-list">${top.length ? top.map((c) => `<div class="act-item"><span class="act-date">${esc(ago(c.date))}</span><span class="act-scope">${esc(c.label || c.key)}</span><span class="act-msg">${esc(c.message || '—')}</span><span class="act-sha">${esc(c.short || '')}</span></div>`).join('') : '<div class="empty-state">暂无提交数据</div>'}</div>
    </section>`;
  }

  function syncPanel() {
    const sw = syncWindow();
    const pairs = [
      ['插件管理器', 'managerC', 'managerR'], ['Addon-API', 'apiC', 'apiR'],
    ];
    return `<section class="panel sync">
      <div class="sec-head"><span class="sec-index">07</span><span class="sec-title">月末同步窗口</span><span class="sec-en">MONTH-END SYNC</span></div>
      <div class="sync-count"><span class="sync-days">${sw.isWindow ? 'NOW' : sw.days}</span><span class="sync-unit">${sw.isWindow ? '同步窗口已开启' : 'DAYS UNTIL SYNC WINDOW'}</span></div>
      <div class="sync-window">每月最后一天 · ${esc(sw.full)} · ${sw.isWindow ? '今天可以对齐' : '当前保持双版本分离'}</div>
      <div class="sync-rule"><b>更新规则：</b>平时 Canary / Stable 强分离；月底核对宿主功能与插件 API。C/R 可独立发布修复，API 版本一致不代表实现完全相同。</div>
      ${pairs.map(([label, ck, rk]) => {
        const cp = plugin(repo(ck)) || {}, rp = plugin(repo(rk)) || {};
        const status = pairState(cp,rp); const same = status === '已同步' || status === 'API 一致，版本独立';
        return `<div class="sync-pair">
          <div class="sync-pair-top"><b>${label}</b><span class="pill ${same ? 'ok' : 'pending'}">${status}</span></div>
          <div class="sync-rail">
            <div class="sync-node c"><div class="ch">C · CANARY</div><div class="val">${esc(cp.version || '—')} <span class="sub">/ API ${esc(cp.apiVersion ?? '—')}</span></div></div>
            <div class="sync-arrow">→</div>
            <div class="sync-node r"><div class="ch">R · STABLE</div><div class="val">${esc(rp.version || '—')} <span class="sub">/ API ${esc(rp.apiVersion ?? '—')}</span></div></div>
          </div>
        </div>`;
      }).join('')}
      <div class="sync-note">${sw.isWindow ? '今天处于同步窗口：确认 canary 最后一个构建已发布后，把 R 同步到 C，并将 Stable 对齐到该 canary。' : `当前不是同步窗口：保持 R 停在稳定版侧（当前版），不要提前同步 C 的新功能；${sw.days} 天后再执行。`}</div>
    </section>`;
  }

  function checklistPanel() {
    const sw = syncWindow();
    const done = CHECK_ITEMS.filter((_, i) => state.checks[i]).length;
    const pct = Math.round((done / CHECK_ITEMS.length) * 100);
    return `<section class="panel panel-pad">
      <div class="sec-head"><span class="sec-index">08</span><span class="sec-title">月底维护清单</span><span class="sec-en">CHECKLIST · ${esc(sw.monthKey)}</span>
        <span class="check-progress"><span class="check-bar"><i style="width:${pct}%"></i></span>${done}/${CHECK_ITEMS.length}</span></div>
      <div class="checklist">${CHECK_ITEMS.map((text, i) => `<label class="check ${state.checks[i] ? 'done' : ''}"><input type="checkbox" data-check="${i}" ${state.checks[i] ? 'checked' : ''}/><span>${esc(text)}</span></label>`).join('')}</div>
      <div class="btn-row"><button class="btn small ghost" data-action="reset-checks">重置本月清单</button><span class="saved" style="align-self:center">仅保存在本机；不修改任何仓库</span></div>
    </section>`;
  }

  function notesPanel() {
    return `<section class="panel panel-pad notes">
      <div class="sec-head"><span class="sec-index">09</span><span class="sec-title">维护便签</span><span class="sec-en">FIELD NOTES</span><span class="saved" data-notes-saved style="margin-left:auto">${state.notesSavedAt ? '已保存 ' + fmtTime(state.notesSavedAt) : '自动保存到本机'}</span></div>
      <textarea id="notes-area" spellcheck="false" placeholder="记录本轮维护结论、待确认项、发布备注…">${esc(state.notes)}</textarea>
    </section>`;
  }

  function footer() {
    const d = state.data;
    const src = !d ? '—' : state.snapshotMode ? '预览快照（snapshot.json）' : d.source === 'cache' ? '本地缓存（实时刷新失败）' : 'GitHub API';
    const token = d && d.hasToken ? `token · ${d.tokenSource || 'gh'}` : 'public API（未认证）';
    return `<footer class="footer">
      <span>DATA <b>${esc(src)}</b></span><span class="sep"></span><span>${esc(token)}</span><span class="sep"></span><span>生成 <b>${esc(d ? dt(d.generatedAt) : '—')}</b></span><span class="sep"></span><span>AUTO <b>${state.auto ? '60s' : 'off'}</b></span><span class="sep"></span><span>APP <b>ATLAS ${esc(d?.app?.version || '—')}</b></span>
      <span style="margin-left:auto;display:flex;gap:6px;align-items:center"><button class="btn small ghost" data-action="open-data">缓存目录</button><button class="btn small ghost" data-action="refresh">↻ 刷新</button></span>
    </footer>`;
  }

  function render() {
    const app = $('#app');
    if (!app) return;
    if (!state.data) {
      if (state.error) {
        app.innerHTML = `<div class="panel panel-pad" style="max-width:720px;margin:80px auto"><div class="sec-head"><span class="sec-index">!</span><span class="sec-title">ATLAS 无法读取数据</span></div><div class="modal-error">${esc(state.error)}</div><div class="btn-row"><button class="btn primary" data-action="refresh">重试</button><button class="btn" data-action="open-data">打开数据目录</button></div><p class="muted" style="font-size:10px">桌面应用会通过 GitHub API / 本机缓存读取；浏览器预览需要 web/snapshot.json。若使用 gh CLI，请确认已登录（gh auth status）。</p></div>`;
        return;
      }
      app.innerHTML = `${topbar()}<div class="boot"><i class="spin"></i>&nbsp; ATLAS 正在读取频道数据…</div>`;
      return;
    }
    const errs = state.error ? `<div class="error-banner">刷新失败：${esc(state.error)}（显示的是上一次数据）</div>` : '';
    app.innerHTML = `${topbar()}${errs}
      ${state.snapshotMode ? '<div class="warn-banner">浏览器预览模式：正在读取静态快照 snapshot.json，不是实时数据；桌面版才走 GitHub API。</div>' : ''}
      <div class="hero">${hero()}${observe()}</div>
      <div class="main-grid">
        <div class="col-main">${healthPanel()}${matrixPanel()}${reposPanel()}${activityPanel()}</div>
        <div class="col-side">${syncPanel()}${checklistPanel()}${notesPanel()}</div>
      </div>
      ${footer()}`;
  }

  // ── modal ─────────────────────────────────────────────────
  function openModal(inner) {
    state.modalOpen = true;
    $('#modal-root').innerHTML = `<div class="modal-veil" data-veil><div class="modal" role="dialog" aria-modal="true">${inner}</div></div>`;
  }
  function closeModal() {
    state.modalOpen = false;
    $('#modal-root').innerHTML = '';
  }
  function modalHead(kicker, title, sub) {
    return `<div class="modal-head"><div><div class="modal-kicker">${esc(kicker)}</div><div class="modal-title">${esc(title)}</div><div class="modal-sub">${esc(sub)}</div></div><button class="modal-close" data-modal-close title="关闭">×</button></div>`;
  }
  const rawUrl = (repoFull, ref, path) => `https://raw.githubusercontent.com/${repoFull}/${encodeURIComponent(ref)}/${path}`;
  const ghTree = (repoFull, ref) => `https://github.com/${repoFull}/tree/${encodeURIComponent(ref)}`;

  async function inspectRef(repoFull, ref, label) {
    openModal(`${modalHead('TAG INSPECTOR / 版本快照', `${label || repoFull} @ ${ref}`, repoFull)}<div class="modal-body"><div class="modal-loading"><i class="spin"></i> 正在读取 ${esc(ref)} 的清单…</div></div>`);
    try {
      const data = await call('manifest', { repo: repoFull, ref });
      let body = '';
      if (data.plugin) {
        const p = data.plugin || {};
        body += `<div class="modal-grid">
          ${mkv('name', p.name)}${mkv('id', p.id)}${mkv('version', p.version)}${mkv('apiVersion', p.apiVersion)}${mkv('license', p.license)}${mkv('entry', p.entry)}${mkv('depends', p.depends ? JSON.stringify(p.depends) : '—')}${mkv('icon', p.icon || '—')}${mkv('permissions', Array.isArray(p.permissions) ? p.permissions.join(', ') : '—')}${mkv('repository', p.repository || '—')}
        </div>`;
        if (p.description) body += `<div><h4>DESCRIPTION</h4><div class="mkv"><div class="v">${esc(p.description)}</div></div></div>`;
        body += `<div><h4>README · 前 50 行</h4><pre>${esc(data.readmeHead || '（无 README）')}</pre></div>`;
      } else if (data.core) {
        const c = data.core;
        body += `<div class="modal-grid">${mkv('APP_VERSION', c.version)}${mkv('APP_CHANNEL', c.channel)}${mkv('APP_BUILD', c.build)}${mkv('APP_VERSION_TAG', c.versionTag)}${mkv('APP_CHANNEL_KIND', c.channelKind)}${mkv('APP_RELEASE_REPO', c.releaseRepo)}${mkv('MANAGER_BUNDLED', c.managerBundled)}${mkv('EXE首行', data.exeFirst || '—')}</div><div><h4>README 首行</h4><pre>${esc(data.readmeHeading || '—')}</pre></div>`;
      }
      body += `<div class="row wrap" style="gap:6px"><button class="btn small primary" data-action="open" data-url="${attr(ghTree(repoFull, ref))}">↗ 在 GitHub 查看该版本</button><button class="btn small" data-action="copy" data-copy="${attr(data.pluginText || JSON.stringify(data.plugin || data.core || {}))}">复制清单 JSON</button></div>`;
      openModal(`${modalHead('TAG INSPECTOR / 版本快照', `${label || repoFull} @ ${ref}`, `${repoFull} · license ${data.licenseKind || '—'}${data.specVersion ? ' · spec v' + data.specVersion : ''}`)}<div class="modal-body">${body}</div>`);
    } catch (err) {
      openModal(`${modalHead('TAG INSPECTOR / 版本快照', `${label || repoFull} @ ${ref}`, repoFull)}<div class="modal-body"><div class="modal-error">${esc(err.message || err)}</div><div class="btn-row"><button class="btn small" data-modal-close>关闭</button></div></div>`);
    }
  }
  function mkv(k, v) { return `<div class="mkv"><span class="k">${esc(k)}</span><span class="v">${esc(v == null || v === '' ? '—' : v)}</span></div>`; }

  function openRepoDetail(key) {
    const r = repo(key); if (!r) return;
    const f = r.files || {}, p = plugin(r), cr = core(r);
    const tags = r.tags || [];
    const commits = r.commits || [];
    let body = `<div class="modal-grid">
      ${mkv('repo', r.fullName)}${mkv('role', r.role + (r.channel ? ' · ' + r.channel : ''))}${mkv('main', (r.mainShort || '—') + ' · ' + (r.mainMessage || ''))}${mkv('pushed', r.mainDate ? dt(r.mainDate) + ' (' + ago(r.mainDate) + ')' : '—')}${mkv('release', r.release ? r.release.tag : '无')}${mkv('license', f.licenseKind || (p && p.license) || '—')}${p ? `${mkv('version', p.version)}${mkv('id', p.id)}${mkv('entry', p.entry)}${mkv('apiVersion', p.apiVersion)}${mkv('permissions', Array.isArray(p.permissions) ? p.permissions.join(', ') : '—')}${mkv('depends', p.depends ? JSON.stringify(p.depends) : '—')}` : ''}${cr ? `${mkv('APP_VERSION', cr.version)}${mkv('APP_CHANNEL', cr.channel)}${mkv('APP_BUILD', cr.build)}${mkv('APP_CHANNEL_KIND', cr.channelKind)}${mkv('APP_RELEASE_REPO', cr.releaseRepo)}${mkv('versionTag', cr.versionTag)}${mkv('managerBundled', cr.managerBundled)}` : ''}
    </div>`;
    if (r.description) body += `<div><h4>DESCRIPTION</h4><div class="mkv"><div class="v">${esc(r.description)}</div></div></div>`;
    if (r.release) {
      const assets = (r.release.assets || []).map((a) => `<span class="pill white">${esc(a.name)} · ${bytes(a.size)}</span>`).join(' ');
      body += `<div><h4>RELEASE · ${esc(r.release.tag)}</h4><div class="row wrap" style="gap:5px">${assets || '<span class="muted">无资产</span>'}</div></div>`;
    }
    if (tags.length) body += `<div><h4>TAGS · 点击查看该版本清单</h4><div class="row wrap" style="gap:4px">${tags.slice(0, 16).map((t) => `<button class="btn small" data-action="inspect" data-repo="${attr(r.fullName)}" data-ref="${attr(t.name)}" data-label="${attr(r.label || r.fullName)}">${esc(t.name)}</button>`).join('')}</div></div>`;
    if (commits.length) body += `<div><h4>RECENT COMMITS</h4><div class="activity-list">${commits.slice(0, 6).map((c) => `<div class="act-item"><span class="act-date">${esc(ago(c.date))}</span><span class="act-msg">${esc(c.message)}</span><span class="act-sha">${esc(c.short)}</span></div>`).join('')}</div></div>`;
    body += `<div class="row wrap" style="gap:6px"><button class="btn small primary" data-action="open" data-url="${attr(r.htmlUrl || '')}">↗ 打开 GitHub 仓库</button>${r.release && r.release.url ? `<button class="btn small" data-action="open" data-url="${attr(r.release.url)}">↗ Release</button>` : ''}${r.role !== 'scope' ? `<button class="btn small" data-action="copy" data-copy="${attr(r.installId || r.fullName)}">复制安装 ID</button>` : ''}</div>`;
    openModal(`${modalHead('REPOSITORY / 仓库档案', r.label || r.fullName, r.fullName)}<div class="modal-body">${body}</div>`);
  }

  // ── events ────────────────────────────────────────────────
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-veil]') && e.target.matches('[data-veil]')) { closeModal(); return; }
    const closeBtn = e.target.closest('[data-modal-close]');
    if (closeBtn) { closeModal(); return; }
    const act = e.target.closest('[data-action]');
    if (act) {
      const a = act.dataset.action;
      if (a === 'refresh') { refresh(true); return; }
      if (a === 'channel') { setChannel(act.dataset.value); return; }
      if (a === 'manager') { state.manager = act.dataset.value === 'R' ? 'R' : 'C'; localStorage.setItem('atlas.manager', state.manager); render(); return; }
      if (a === 'api') { state.api = act.dataset.value === 'R' ? 'R' : 'C'; localStorage.setItem('atlas.api', state.api); render(); return; }
      if (a === 'filter') { state.filter = act.dataset.value || 'all'; localStorage.setItem('atlas.filter', state.filter); render(); return; }
      if (a === 'copy') { doCopy(act.dataset.copy || ''); return; }
      if (a === 'open') { doOpen(act.dataset.url || ''); return; }
      if (a === 'open-data') { if (state.bridge) call('openData').catch((err) => toast('打开失败：' + err.message, true)); else toast('仅桌面应用可打开缓存目录'); return; }
      if (a === 'repo-detail') { openRepoDetail(act.dataset.key || ''); return; }
      if (a === 'inspect') { inspectRef(act.dataset.repo, act.dataset.ref, act.dataset.label); return; }
      if (a === 'reset-checks') { state.checks = {}; saveChecks(); render(); toast('已重置本月清单'); return; }
      return;
    }
    const row = e.target.closest('[data-row-select]');
    if (row) {
      const kind = row.dataset.rowSelect, val = row.dataset.rowValue;
      if (kind === 'channel') setChannel(val);
      else if (kind === 'manager') { state.manager = val; localStorage.setItem('atlas.manager', val); render(); }
      else if (kind === 'api') { state.api = val; localStorage.setItem('atlas.api', val); render(); }
    }
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'auto-toggle') {
      state.auto = !!el.checked;
      localStorage.setItem('atlas.auto', state.auto ? '1' : '0');
      render();
      toast(state.auto ? '已开启 60 秒自动刷新' : '已暂停自动刷新');
      return;
    }
    if (el.dataset && el.dataset.check != null) {
      const idx = Number(el.dataset.check);
      if (el.checked) state.checks[idx] = true; else delete state.checks[idx];
      saveChecks();
      render();
      return;
    }
    if (el.dataset && el.dataset.tagRepo) {
      const ref = el.value;
      const repoFull = el.dataset.tagRepo;
      const label = el.dataset.tagLabel || repoFull;
      el.value = '';
      if (ref) inspectRef(repoFull, ref, label);
    }
  });

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el && el.id === 'notes-area') {
      state.notes = el.value;
      try { localStorage.setItem('atlas.notes', state.notes); } catch { }
      state.notesSavedAt = new Date();
      const s = document.querySelector('[data-notes-saved]');
      if (s) s.textContent = '已保存 ' + fmtTime(state.notesSavedAt);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.modalOpen) closeModal();
    if (e.key === 'F5') { e.preventDefault(); refresh(true); }
  });

  function setChannel(ch) {
    state.channel = ch === 'stable' ? 'stable' : 'canary';
    localStorage.setItem('atlas.channel', state.channel);
    // 默认把管理器 / API 跟着通道切换；用户仍可手动覆盖为跨频道对比
    state.manager = state.channel === 'canary' ? 'C' : 'R';
    state.api = state.channel === 'canary' ? 'C' : 'R';
    localStorage.setItem('atlas.manager', state.manager);
    localStorage.setItem('atlas.api', state.api);
    render();
  }

  // ── boot ──────────────────────────────────────────────────
  window.__atlasDebug = { call, inspectRef, state, refresh };
  initChecks();
  render();
  refresh(true);
  setInterval(() => {
    if (state.auto && state.data && !state.modalOpen && !state.refreshing && document.visibilityState === 'visible') refresh(false);
  }, 60000);
  setInterval(() => {
    const el = document.querySelector('.sync-days'); if (!el || state.modalOpen) return;
    const sw = syncWindow();
    el.textContent = sw.isWindow ? 'NOW' : String(sw.days);
    const win = document.querySelector('.sync-window');
    if (win) win.textContent = `每月最后一天 · ${sw.full} · ${sw.isWindow ? '今天可以对齐' : '当前保持双版本分离'}`;
    const note = document.querySelector('.sync-note');
    if (note) note.textContent = sw.isWindow ? '今天处于同步窗口：确认 canary 最后一个构建已发布后，把 R 同步到 C，并将 Stable 对齐到该 canary。' : `当前不是同步窗口：保持 R 停在稳定版侧（当前版），不要提前同步 C 的新功能；${sw.days} 天后再执行。`;
  }, 30000);
})();
