'use strict';

/* =========================================================
   日语打卡器 · 2026-11 → 2027-12
   数据存 localStorage，可选 GitHub Gist 跨设备同步
   ========================================================= */

const START  = '2026-11-30';
const TARGET = '2027-12-05';
const KEY    = 'jp_tracker_v1';

const BLOCKS = {
  noon:    { t: '午休 · 11:45–13:00', win: [705, 780] },
  night:   { t: '晚间 · 21:00–23:00', win: [1260, 1380] },
  weekend: { t: '周末',                win: null },
  frag:    { t: '工作中碎片 · 1–2 小时', win: null }
};

const WEEKDAY = [
  { b:'noon',  id:'m_vocab',   n:'MOJiTest 单词',    s:'20 新词 + 到期复习',        m:20 },
  { b:'noon',  id:'m_lesson',  n:'标日新课',          s:'语法点 → 课文逐句拆解',     m:35 },
  { b:'noon',  id:'m_shadow',  n:'跟读录音',          s:'3–5 句，回听自己读的',      m:15 },
  { b:'noon',  id:'m_note',    n:'问题本',            s:'记 3 条卡住的点',           m:5  },
  { b:'night', id:'n_listen',  n:'听力精听',          s:'同一段听到能背',            m:25 },
  { b:'night', id:'n_pattern', n:'句型操练',          s:'当课句型造 10 句',          m:20 },
  { b:'night', id:'n_kanji',   n:'汉字 10 字',        s:'笔顺 + 音训 + 例词',        m:20 },
  { b:'night', id:'n_speak',   n:'单词二轮 + 造句',   s:'造 3 句',                   m:20 },
  { b:'night', id:'n_review',  n:'复盘 + 预习',       s:'过今日错词、看明日课文',    m:20 },
  { b:'night', id:'n_read',    n:'多読 10 分钟',      s:'看不懂就跳过',              m:10, opt:1 },
  { b:'frag',  id:'frag',      n:'碎片时间',          s:'MOJiTest 复习 / 听音频',    m:0  }
];

const SAT = [
  { b:'weekend', id:'w_class', n:'线下课 4 小时', s:'带问题本，多开口',       m:240 },
  { b:'weekend', id:'w_tidy',  n:'课后整理',      s:'1 小时笔记',             m:60  },
  { b:'frag',    id:'frag',    n:'碎片时间',      s:'MOJiTest 复习 / 听音频', m:0   }
];

const SUN = [
  { b:'weekend', id:'w_test',  n:'周测',          s:'本周词 + 语法 + 听力小套', m:60 },
  { b:'weekend', id:'w_prep',  n:'预习下周',      s:'读课文、查生词',          m:60 },
  { b:'weekend', id:'w_audio', n:'录音回听纠音',  s:'抽 20 个词，盯促音长音',  m:30 },
  { b:'frag',    id:'frag',    n:'碎片时间',      s:'MOJiTest 复习 / 听音频',  m:0  }
];

const MILESTONES = [
  { d:'2027-02-28', t:'标日初级上 24 课完成' },
  { d:'2027-03-31', t:'N4 真题自测 · 定 7 月报 N2 还是 N3' },
  { d:'2027-05-31', t:'标日初级下 48 课完成' },
  { d:'2027-07-04', t:'JLPT · N2' },
  { d:'2027-12-05', t:'JLPT · N1（或 N2 保底）' },
  { d:'2028-03-31', t:'研究计划书 + 联系教授' },
  { d:'2028-06-30', t:'出愿' },
  { d:'2029-04-01', t:'筑波入学' }
];

const ALLTASKS = [].concat(WEEKDAY, SAT, SUN);
const TMAP = {};
ALLTASKS.forEach(function (t) { TMAP[t.id] = t; });
TMAP.mo_mock = { id:'mo_mock', n:'本月真题 1 套', s:'N5 → N4 → N3 递进', m:0 };

/* ---------------- 日期 ---------------- */
function pad2(n)  { return n < 10 ? '0' + n : '' + n; }
function iso(d)   { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function parse(s){ const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function dow(s)   { return parse(s).getDay(); }
function todayISO(){ return iso(new Date()); }
function addDays(s, n){ const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
function daysBetween(a, b){ return Math.round((parse(b) - parse(a)) / 86400000); }
function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
  });
}

/* ---------------- 状态 ---------------- */
let S = load();
let viewOffset = 0;
let tab = 'today';

function load(){
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const o = JSON.parse(raw);
      if (o && o.days) { o.settings = o.settings || {}; return o; }
    }
  } catch (e) { /* ignore */ }
  return { v: 1, days: {}, settings: {}, ts: Date.now() };
}
function save(){
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
}
function ensure(dk){
  if (!S.days[dk]) S.days[dk] = { t: {}, note: '', ts: Date.now() };
  return S.days[dk];
}
function touch(){
  S.ts = Date.now();
  save();
  if (syncEnabled()) queuePush();
}

/* ---------------- 计算 ---------------- */
function argDate(){
  const t = todayISO();
  let d = addDays(t, viewOffset);
  if (d < START) d = START;
  if (d > t) d = t;
  return d;
}
function currentTasks(dk){
  const d = dow(dk);
  if (d === 6) return SAT;
  if (d === 0) return SUN;
  return WEEKDAY;
}
function minMet(dk){
  const r = S.days[dk];
  if (!r) return false;
  const d = dow(dk);
  if (d === 6) return !!r.t.w_class;
  if (d === 0) return !!r.t.w_test;
  return !!(r.t.m_vocab && r.t.n_listen && r.t.m_shadow);
}
function streak(){
  let n = 0;
  let d = todayISO();
  if (!minMet(d)) d = addDays(d, -1);
  let guard = 0;
  while (minMet(d) && guard++ < 3000) { n++; d = addDays(d, -1); }
  return n;
}
function bestStreak(){
  const end = todayISO();
  const total = daysBetween(START, end);
  let best = 0, cur = 0;
  for (let i = 0; i <= total; i++) {
    const dk = addDays(START, i);
    if (minMet(dk)) { cur++; if (cur > best) best = cur; }
    else cur = 0;
  }
  return best;
}

/* ---------------- 渲染 · 头部 ---------------- */
const DOWNAME = ['周日','周一','周二','周三','周四','周五','周六'];

function renderHeader(){
  const dk = argDate();
  const dt = parse(dk);
  document.getElementById('hdate').textContent = (dt.getMonth() + 1) + ' 月 ' + dt.getDate() + ' 日';
  document.getElementById('hdow').textContent =
    DOWNAME[dt.getDay()] + (dk === todayISO() ? ' · 今天' : '');

  document.getElementById('hstreak').textContent = streak();
  document.getElementById('hleft').textContent = Math.max(0, daysBetween(todayISO(), TARGET));
  document.getElementById('hpct').textContent =
    Math.round(Math.min(1, daysBetween(START, todayISO()) / daysBetween(START, TARGET)) * 100) + '%';

  const tasks = currentTasks(dk);
  const rec = S.days[dk] || { t: {} };
  const tot = tasks.filter(function (t) { return !t.opt; }).length;
  const done = tasks.filter(function (t) { return !t.opt && rec.t[t.id]; }).length;
  document.getElementById('hbar').style.width = (tot ? done / tot * 100 : 0) + '%';
  document.getElementById('hcount').textContent = done + '/' + tot;

  document.getElementById('prev').disabled = dk <= START;
  document.getElementById('next').disabled = dk >= todayISO();
}

/* ---------------- 渲染 · 今日 ---------------- */
function taskRow(t, rec, dk){
  const on = !!rec.t[t.id];
  return '' +
    '<div class="task' + (on ? ' on' : '') + (t.opt ? ' opt' : '') +
    '" data-id="' + t.id + '" data-date="' + dk + '">' +
      '<span class="box">' + (on ? '✓' : '') + '</span>' +
      '<span class="txt"><span class="n">' + esc(t.n) + '</span>' +
      '<span class="s">' + esc(t.s) + '</span></span>' +
      '<span class="min">' + (t.m ? t.m + '′' : '') + '</span>' +
    '</div>';
}

function viewToday(){
  const dk = argDate();
  const tasks = currentTasks(dk);
  const rec = S.days[dk] || { t: {}, note: '' };
  const isToday = dk === todayISO();
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();

  let h = '';

  /* 最低完成线 */
  const ok = minMet(dk);
  const desc = dow(dk) === 6 ? '线下课 4 小时' :
               dow(dk) === 0 ? '周测 1 小时' :
               '20′ MOJiTest + 25′ 听力 + 15′ 跟读';
  h += '<div class="banner' + (ok ? ' ok' : '') + '">' +
         '<span class="dot"></span>' +
         '<span class="bt"><b>最低完成线</b><span>' + desc + '</span></span>' +
         '<span class="tag">' + (ok ? '已达成' : '未达成') + '</span>' +
       '</div>';

  ['noon','night','weekend','frag'].forEach(function (b) {
    const list = tasks.filter(function (t) { return t.b === b; });
    if (!list.length) return;
    const win = BLOCKS[b].win;
    const isNow = isToday && win && nowMin >= win[0] && nowMin < win[1];
    h += '<section><h2>' + esc(BLOCKS[b].t) + '</h2>' +
         '<div class="block' + (isNow ? ' now' : '') + '">';
    list.forEach(function (t) { h += taskRow(t, rec, dk); });
    h += '</div></section>';
  });

  /* 本月真题 */
  const m = dk.slice(0, 7);
  let monthDone = false;
  Object.keys(S.days).forEach(function (k) {
    if (k.slice(0, 7) === m && S.days[k].t.mo_mock) monthDone = true;
  });
  const mockOn = !!rec.t.mo_mock || monthDone;
  h += '<section><h2>本月目标</h2><div class="block">' +
         '<div class="task' + (mockOn ? ' on' : '') + '" data-id="mo_mock" data-date="' + dk + '">' +
           '<span class="box">' + (mockOn ? '✓' : '') + '</span>' +
           '<span class="txt"><span class="n">真题 1 套</span>' +
           '<span class="s">' + m + ' · 记录分数</span></span>' +
           '<span class="min"></span>' +
         '</div></div></section>';

  /* 记录 */
  h += '<section><h2>今日记录</h2>' +
       '<textarea id="note" data-date="' + dk + '" placeholder="卡在哪、明天先做什么、老师强调的点…">' +
       esc(rec.note || '') + '</textarea></section>';

  return h;
}

/* ---------------- 渲染 · 统计 ---------------- */
function viewStats(){
  const tk = todayISO();
  const totalSpan = daysBetween(START, TARGET);
  const passed = Math.max(0, Math.min(daysBetween(START, tk), totalSpan));

  let okDays = 0, minutes = 0;
  Object.keys(S.days).forEach(function (k) {
    if (minMet(k)) okDays++;
    const t = S.days[k].t;
    Object.keys(t).forEach(function (id) {
      const task = TMAP[id];
      if (task && task.m) minutes += task.m;
    });
  });

  const rate = passed > 0 ? Math.round(okDays / (passed + 1) * 100) : 0;

  let h = '<div class="sgrid">' +
    '<div class="scell good"><b>' + streak() + '</b><span>当前连续（天）</span></div>' +
    '<div class="scell"><b>' + bestStreak() + '</b><span>最长连续（天）</span></div>' +
    '<div class="scell"><b>' + okDays + '</b><span>累计达标（天）</span></div>' +
    '<div class="scell"><b>' + rate + '%</b><span>达标率</span></div>' +
    '<div class="scell"><b>' + Math.round(minutes / 60) + '</b><span>累计投入（小时）</span></div>' +
    '<div class="scell"><b>' + passed + '</b><span>已过天数</span></div>' +
  '</div>';

  /* 热力图：最近 13 周 */
  let cells = '';
  for (let i = 90; i >= 0; i--) {
    const dk = addDays(tk, -i);
    let lvl = 0;
    if (dk >= START) {
      const r = S.days[dk];
      if (r) {
        const tasks = currentTasks(dk).filter(function (t) { return !t.opt; });
        const done = tasks.filter(function (t) { return r.t[t.id]; }).length;
        const ratio = tasks.length ? done / tasks.length : 0;
        if (ratio >= 0.85) lvl = 3;
        else if (ratio >= 0.5) lvl = 2;
        else if (ratio > 0) lvl = 1;
      }
    }
    cells += '<i class="' + (lvl ? 'l' + lvl : '') + '" title="' + dk + '"></i>';
  }

  h += '<section><h2>近 13 周</h2><div class="block"><div class="heatwrap">' +
       '<div class="heat">' + cells + '</div>' +
       '<div class="heatlegend"><span>少</span><i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><span>多</span></div>' +
       '</div></div></section>';

  /* 里程碑 */
  let ms = '';
  let nextFound = false;
  MILESTONES.forEach(function (m) {
    const left = daysBetween(tk, m.d);
    let cls = '';
    let note = '';
    if (left < 0) { cls = ' past'; note = '已过'; }
    else if (!nextFound) { cls = ' next'; nextFound = true; note = '还剩 ' + left + ' 天'; }
    else { note = '还剩 ' + left + ' 天'; }
    ms += '<div class="ms' + cls + '">' +
            '<span class="d">' + m.d.slice(5).replace('-', '/') + '</span>' +
            '<span class="t">' + esc(m.t) + '</span>' +
            '<span class="n">' + note + '</span>' +
          '</div>';
  });

  h += '<section><h2>里程碑</h2><div class="block">' + ms + '</div></section>';
  return h;
}

/* ---------------- 渲染 · 设置 ---------------- */
function viewMore(){
  const g = (S.settings && S.settings.gist) || {};
  return '' +
  '<section><h2>跨设备同步 · GitHub Gist</h2><div class="block"><div class="pad">' +
    '<p class="hint">用你自己的一个 <b>私有 Gist</b> 当同步仓库，数据不经过任何第三方服务器。' +
    'Token 只存在本机浏览器里。需用 <b>classic PAT</b>，只勾 <code>gist</code> 这一个权限。</p>' +
    '<label class="field"><span>Token</span>' +
      '<input id="gtoken" type="password" autocomplete="off" placeholder="ghp_..." value="' + esc(g.token || '') + '"></label>' +
    '<label class="field"><span>Gist ID（留空则点下面自动创建）</span>' +
      '<input id="gid" type="text" autocomplete="off" placeholder="留空自动创建" value="' + esc(g.id || '') + '"></label>' +
    '<div class="row">' +
      '<button class="btn" id="gnew">新建 Gist 并绑定</button>' +
      '<button class="btn ghost" id="gpull">立即拉取</button>' +
      '<button class="btn ghost" id="gsave">保存</button>' +
    '</div>' +
    '<p class="hint" id="gmsg">' + (syncEnabled() ? '已启用自动同步' : '未启用同步：仅本机保存') + '</p>' +
  '</div></div></section>' +

  '<section><h2>备份 / 迁移</h2><div class="block"><div class="pad">' +
    '<div class="row">' +
      '<button class="btn ghost" id="exp">导出 JSON 文件</button>' +
      '<button class="btn ghost" id="imp">导入 JSON 文件</button>' +
      '<button class="btn ghost" id="share">生成同步码</button>' +
    '</div>' +
    '<textarea id="shareout" style="margin-top:10px;min-height:64px;font-size:11px;display:none"></textarea>' +
    '<p class="hint">同步码不含 Token，可直接粘到另一台设备的同一输入框里导入。</p>' +
    '<label class="field" style="margin-top:6px"><span>粘贴同步码导入</span>' +
      '<input id="sharein" type="text" placeholder="z... 或 p..." autocomplete="off"></label>' +
    '<div class="row"><button class="btn ghost" id="shareimport">导入同步码</button></div>' +
    '<input id="filein" type="file" accept="application/json,.json" style="display:none">' +
  '</div></div></section>' +

  '<section><h2>规则</h2><div class="block"><div class="pad">' +
    '<p class="hint">' +
      '<b>工作日达标</b>：MOJiTest + 听力精听 + 跟读 三项都打勾。<br>' +
      '<b>周六达标</b>：线下课打勾。<b>周日达标</b>：周测打勾。<br>' +
      '连续天数按「最低完成线」计算，一天断链从头算。<br>' +
      '多読是可选任务，不计入分母。' +
    '</p>' +
    '<div class="row"><button class="btn ghost" id="reset">清空全部数据</button></div>' +
  '</div></div></section>' +

  '<p class="hint" style="text-align:center;margin-top:24px">目标 2027-12-05 · 筑波 2029-04</p>';
}

/* ---------------- 主渲染 ---------------- */
function render(){
  renderHeader();
  const v = document.getElementById('view');
  if (tab === 'today') v.innerHTML = viewToday();
  else if (tab === 'stats') v.innerHTML = viewStats();
  else v.innerHTML = viewMore();
}

/* ---------------- 同步 ---------------- */
function syncCfg(){ return (S.settings && S.settings.gist) || {}; }
function syncEnabled(){ const g = syncCfg(); return !!(g.token && g.id); }

function setMsg(text, err){
  const el = document.getElementById('gmsg');
  if (el) { el.textContent = text; el.style.color = err ? '#ff7b7b' : ''; }
}

function mergeState(a, b){
  const out = { v: 1, days: {}, settings: a.settings || {}, ts: Math.max(a.ts || 0, b.ts || 0) };
  const keys = new Set(Object.keys(a.days || {}).concat(Object.keys(b.days || {})));
  keys.forEach(function (k) {
    const x = a.days ? a.days[k] : null;
    const y = b.days ? b.days[k] : null;
    if (!x) out.days[k] = y;
    else if (!y) out.days[k] = x;
    else out.days[k] = ((x.ts || 0) >= (y.ts || 0)) ? x : y;
  });
  return out;
}

let pushTimer = null;
function queuePush(){
  if (!syncEnabled()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(function () {
    gistPush().catch(function (e) { setMsg('推送失败：' + e.message, true); });
  }, 2000);
}

async function gistPull(){
  const g = syncCfg();
  if (!g.token || !g.id) return;
  const r = await fetch('https://api.github.com/gists/' + g.id, {
    headers: { Authorization: 'Bearer ' + g.token, Accept: 'application/vnd.github+json' }
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const f = j.files && j.files['jp-tracker.json'];
  if (f && f.content) {
    const remote = JSON.parse(f.content);
    const settings = S.settings;
    S = mergeState(S, remote);
    S.settings = settings;
    save();
    render();
  }
  setMsg('已同步 · ' + new Date().toLocaleTimeString());
}

async function gistPush(){
  const g = syncCfg();
  if (!g.token || !g.id) return;
  const payload = { v: 1, days: S.days, ts: Date.now() };
  const r = await fetch('https://api.github.com/gists/' + g.id, {
    method: 'PATCH',
    headers: {
      Authorization: 'Bearer ' + g.token,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      files: { 'jp-tracker.json': { content: JSON.stringify(payload) } }
    })
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  setMsg('已推送 · ' + new Date().toLocaleTimeString());
}

async function gistCreate(token){
  const payload = { v: 1, days: S.days, ts: Date.now() };
  const r = await fetch('https://api.github.com/gists', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      description: 'jp-tracker sync',
      public: false,
      files: { 'jp-tracker.json': { content: JSON.stringify(payload) } }
    })
  });
  if (!r.ok) throw new Error('HTTP ' + r.status + '（Token 是否勾了 gist 权限？）');
  const j = await r.json();
  return j.id;
}

/* ---------------- 同步码 ---------------- */
function b64url(bytes){
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(str){
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function encodeShare(){
  const data = { v: 1, days: S.days };
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    const buf = new Uint8Array(await new Response(stream).arrayBuffer());
    return 'z' + b64url(buf);
  }
  return 'p' + b64url(bytes);
}
async function decodeShare(code){
  const kind = code[0];
  const bytes = unb64url(code.slice(1));
  if (kind === 'p') return JSON.parse(new TextDecoder().decode(bytes));
  if (kind !== 'z') throw new Error('格式不对');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

/* ---------------- 交互 ---------------- */
function toggle(dk, id){
  const r = ensure(dk);
  if (r.t[id]) delete r.t[id]; else r.t[id] = 1;
  r.ts = Date.now();
  touch();
  render();
}

function bind(){
  document.getElementById('view').addEventListener('click', function (e) {
    const taskEl = e.target.closest ? e.target.closest('.task') : null;
    if (taskEl) { toggle(taskEl.dataset.date, taskEl.dataset.id); return; }

    const btn = e.target.closest ? e.target.closest('button') : null;
    if (!btn) return;
    const id = btn.id;

    if (id === 'gsave') {
      const token = document.getElementById('gtoken').value.trim();
      const gid = document.getElementById('gid').value.trim();
      S.settings.gist = { token: token, id: gid };
      touch();
      setMsg(gid ? '已保存，正在同步…' : '已保存 Token，请新建 Gist 或填 ID');
      if (gid) gistPull().catch(function (e) { setMsg('拉取失败：' + e.message, true); });
      render();
    }
    if (id === 'gnew') {
      const token = document.getElementById('gtoken').value.trim();
      if (!token) { setMsg('先填 Token', true); return; }
      setMsg('正在创建 Gist…');
      gistCreate(token).then(function (gid) {
        S.settings.gist = { token: token, id: gid };
        touch();
        setMsg('已创建并绑定：' + gid);
        render();
      }).catch(function (e) { setMsg('创建失败：' + e.message, true); });
    }
    if (id === 'gpull') {
      setMsg('拉取中…');
      gistPull().catch(function (e) { setMsg('拉取失败：' + e.message, true); });
    }
    if (id === 'exp') {
      const data = { v: 1, days: S.days, exportedAt: new Date().toISOString() };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'jp-tracker-' + todayISO() + '.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }
    if (id === 'imp') document.getElementById('filein').click();
    if (id === 'share') {
      encodeShare().then(function (code) {
        const box = document.getElementById('shareout');
        box.style.display = 'block';
        box.value = code;
        box.select();
        if (navigator.clipboard) navigator.clipboard.writeText(code).catch(function () {});
        setMsg('同步码已生成（共 ' + code.length + ' 字符）');
      });
    }
    if (id === 'shareimport') {
      const code = document.getElementById('sharein').value.trim();
      if (!code) return;
      decodeShare(code).then(function (obj) {
        S = mergeState(S, obj);
        touch();
        render();
        setMsg('同步码导入成功');
      }).catch(function (e) { setMsg('导入失败：' + e.message, true); });
    }
    if (id === 'reset') {
      if (confirm('确定清空全部打卡记录？此操作不可撤销。')) {
        S = { v: 1, days: {}, settings: S.settings, ts: Date.now() };
        save();
        render();
      }
    }
  });

  document.getElementById('view').addEventListener('input', function (e) {
    if (e.target.id === 'note') {
      const dk = e.target.dataset.date;
      ensure(dk).note = e.target.value;
      ensure(dk).ts = Date.now();
      clearTimeout(window.__noteTimer);
      window.__noteTimer = setTimeout(function () { touch(); }, 500);
    }
  });

  document.getElementById('view').addEventListener('change', function (e) {
    if (e.target.id !== 'filein') return;
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const obj = JSON.parse(reader.result);
        S = mergeState(S, obj);
        touch();
        render();
        setMsg('导入成功');
      } catch (err) { setMsg('导入失败：' + err.message, true); }
    };
    reader.readAsText(f);
  });
}

function init(){
  document.querySelectorAll('nav button').forEach(function (b) {
    b.addEventListener('click', function () {
      tab = b.dataset.tab;
      document.querySelectorAll('nav button').forEach(function (x) {
        x.classList.toggle('on', x === b);
      });
      render();
      window.scrollTo(0, 0);
    });
  });

  document.getElementById('prev').addEventListener('click', function () {
    if (argDate() > START) { viewOffset--; render(); }
  });
  document.getElementById('next').addEventListener('click', function () {
    if (argDate() < todayISO()) { viewOffset++; render(); }
  });

  bind();
  render();

  if (syncEnabled()) gistPull().catch(function () { /* 静默失败 */ });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && syncEnabled()) {
      gistPull().catch(function () { /* ignore */ });
    }
  });

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* ignore */ });
  }
}

document.addEventListener('DOMContentLoaded', init);
