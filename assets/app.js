import {marked, purify} from './markdown.js';

const $ = (selector, parent = document) => parent.querySelector(selector);
const all = (selector, parent = document) => [...parent.querySelectorAll(selector)];
const text = node => node?.textContent.trim() ?? '';
const num = n => String(n).padStart(2, '0');
function el(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `./assets/icons.svg#${name}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}
all('[data-icon]').forEach(i => i.replaceWith(icon(i.dataset.icon)));

let toastTimer;
function announce(message) {
  const toast = $('#toast');
  ($('dialog[open]') || document.body).append(toast);
  toast.textContent = message;
  toast.classList.add('shown');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('shown'), 2900);
}
async function copy(value, message) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const field = el('textarea');
    field.value = value;
    field.readOnly = true;
    const previous = document.activeElement;
    ($('dialog[open]') || document.body).append(field);
    field.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch { /* denied */ }
    field.remove();
    previous?.focus({preventScroll:true});
    if (!copied) return announce('无法访问剪贴板，请打开原文复制');
  }
  announce(message);
}

async function load(name) {
  const response = await fetch('./' + encodeURIComponent(name), {cache:'no-cache'});
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw Error(name);
  const source = await response.text();
  if (!source.trim()) throw Error(name);
  return source;
}
function parse(source) {
  const fragment = purify.sanitize(marked.parse(source, {gfm:true, async:false}), {
    RETURN_DOM_FRAGMENT:true, USE_PROFILES: {html:true},
    FORBID_TAGS:['style','form','button','textarea','select','video','audio','img'],
    FORBID_ATTR:['style','id','name','class','srcset']
  });
  for (const input of all('input',fragment)) {
    if (input.type !== 'checkbox') input.remove();
    else input.disabled = true;
  }
  for (const table of all('table',fragment)) {
    const scroll = el('div', '', 'table-scroll');
    table.replaceWith(scroll);
    scroll.append(table);
  }
  return fragment;
}
// Extract sections from sanitised Markdown DOM, never from raw Markdown lines.
function section(heading) {
  const part = document.createDocumentFragment();
  for (let n = heading?.nextElementSibling; n; n = n.nextElementSibling) {
    if (/^H[1-6]$/.test(n.tagName) && n.tagName <= heading.tagName) break;
    if (n.tagName !== 'HR') part.append(n.cloneNode(true));
  }
  return part;
}
const topic = (doc, label) => section(all('h2,h3',doc).find(h => text(h).includes(label)));

const files = JSON.parse(text($('#manifest')));
const groups = [1,2,3,4].map(i => files.filter(f => f.startsWith(num(i)+'_')).sort().reverse());
const documents = new Map();
function read(file) {
  if (!documents.has(file)) {
    const entry = load(file).then(source => ({source,doc:parse(source)}));
    documents.set(file,entry);
    entry.catch(() => documents.delete(file));
  }
  return documents.get(file);
}

// The visitor page never mounts a complete source document. Read the requested tab only.
const reader = $('#reader');
const months = $('#months');
const copyFile = $('#copy-file');
for (const file of groups[2]) months.add(new Option(file.slice(-10,-3),file));
let sequence = 0;
async function select(index) {
  const request = ++sequence;
  const file = index === 2 ? months.value : groups[index][0];
  months.hidden = index !== 2 || groups[2].length < 2;
  all('#tabs button').forEach((btn,k) => btn.setAttribute('aria-pressed',String(k === index)));
  $('#filename').textContent = file;
  $('#raw').href = './' + encodeURIComponent(file);
  $('#paper').textContent = '读取中…';
  reader.scrollTop = 0;
  copyFile.disabled = true;
  try {
    const entry = await read(file);
    if (request !== sequence) return;
    $('#paper').replaceChildren(entry.doc.cloneNode(true));
    copyFile.onclick = () => copy(entry.source, '已复制 '+file);
    copyFile.disabled = false;
  } catch {
    if (request === sequence) $('#paper').textContent = '暂时无法读取，请重试或打开原始 .md。';
  }
}
['静态宪章','每日主线','动态语料库','作品与行动素材池'].forEach((name,index) => {
  const button = el('button');
  button.append(el('span',num(index+1),'mono'),name);
  button.onclick = () => select(index);
  $('#tabs').append(button);
});
months.onchange = () => select(2);
reader.onclose = () => { ++sequence; $('#paper').replaceChildren(); };
for (const modal of all('dialog')) {
  modal.onclick = event => { if (event.target === modal && event.clientX < modal.getBoundingClientRect().left) modal.close(); };
}
function openDocument(i) {
  reader.showModal();
  select(i-1);
}
document.addEventListener('click', e => {
  const opener = e.target.closest('[data-doc]');
  if (opener) openDocument(Number(opener.dataset.doc));
});

function noteCards(doc) {
  const dialog = $('#note');
  let date = '', count = 0;
  for (const header of all('h2,h3',doc)) {
    if (header.tagName === 'H2') { date = text(header); continue; }
    const body = section(header);
    const judgement = all('li',body).find(li => text(li).includes('核心判断'));
    if (!judgement) continue;
    const summary = text(judgement).replace(/^核心判断\s*[：:]\s*/,'').split(/(?<=[。！？])/u)[0];
    const title = text(header).replace(/^\d+[.、]\s*/,'');
    // Leave operational notes and local file paths in the optional archive.
    if (/private[\\/]|[a-z]:[\\/]|L[123]\b/i.test(title+summary)) continue;
    const meta = `${num(++count)}   /   ${date}`;
    const tile = el('button');
    tile.append(el('span',meta,'mono'),icon('arrow-up-right'),el('strong',title),el('span',summary,'excerpt'));
    tile.onclick = () => {
      $('#note-meta').textContent = meta;
      $('#note-title').textContent = title;
      $('#note-body').replaceChildren(body.cloneNode(true));
      dialog.showModal();
      dialog.scrollTop = 0;
    };
    $('#selections').append(tile);
    if (count === 4) break;
  }
  if (!count) $('#selections').textContent = '本月语料正在整理，可从「全部语料」阅读往期内容。';
}

function linkFor(href, label, symbol, download=false, filename='') {
  if (!href) return null;
  const url = new URL(href,location.href);
  if (url.protocol !== 'https:' && url.origin !== location.origin) return null;
  const link = el('a',label);
  link.href = url.href;
  link.append(icon(symbol));
  if (download && url.origin === location.origin) link.download = filename;
  else { link.target = '_blank'; link.rel = 'noopener'; }
  return link;
}
function project(work) {
  const {category,id,title,tagline,highlights,featured,status,playUrl,downloadUrl,repoUrl} = work;
  const game = category === 'game';
  const card = el('article','',`project ${category}${featured?' featured':''}`);
  card.dataset.type = category;
  const top = el('div','','project-label mono');
  top.append(el('span',`${id}   /   ${game?'ARCADE':'AI SYSTEM'}`),el('span',status === '实验中'?'IN LAB · 即将上线':status,'state'));
  const info = el('div','','info');
  const tags = el('div','','tags');
  for (const tag of highlights) tags.append(el('span',tag));
  const actions = el('div','','project-actions');
  if (status !== '实验中') {
    if (playUrl === './llms.txt') {
      const docs = el('button','原始文档');
      docs.dataset.doc = '1';
      docs.append(icon('book-open'));
      actions.append(docs);
    }
    const play = linkFor(playUrl,game?'在线试玩':playUrl === './llms.txt'?'/llms.txt':'在线体验',game?'play':'arrow-up-right');
    const dlName = downloadUrl.toLowerCase().endsWith('.html') ? `${title.replace(/[\\/:*?"<>|·\s]+/g,'-').replace(/^-|-$/g,'')}.html` : '';
    const download = linkFor(downloadUrl,game?'下载本地玩':'下载', 'arrow-down',true,dlName);
    const repo = linkFor(repoUrl,'GitHub','arrow-up-right');
    actions.append(...[play,download,repo].filter(Boolean));
  }
  info.append(el('h3',title),el('p',tagline),tags,actions);
  const screen = el('div','','screen');
  screen.setAttribute('aria-hidden','true');
  const img = el('img');
  img.src = `./assets/${game?'arcade':featured?'memory':'circuit'}.svg`;
  img.alt = '';
  screen.append(img);
  card.append(top,info,screen);
  return card;
}
function portfolio(works) {
  const cards = works.map(project);
  const filters = all('.filters button');
  const host = $('#projects');
  host.replaceChildren(...cards);
  for (const button of filters) button.onclick = () => {
    const filter = button.dataset.category;
    for (const b of filters) b.setAttribute('aria-pressed',String(b === button));
    for (const card of cards) card.hidden = filter !== 'all' && card.dataset.type !== filter;
    host.classList.toggle('single', host.querySelectorAll('.project:not(.featured):not([hidden])').length === 1);
  };
}

load('llms.txt').then(full => {
  $('.sync time').textContent = full.match(/最近同步：([\d :\-]+)/)?.[1] || '';
  all('[data-copy]').forEach(button => {
    button.disabled = false;
    button.onclick = () => copy(full, '已复制完整上下文 · llms.txt');
  });
}).catch(() => {
  for (const b of all('[data-copy]')) b.hidden = true;
  announce('暂时无法载入上下文，请打开 /llms.txt');
});
const worksReady = load('05_公开作品集.json').then(JSON.parse).then(portfolio).catch(() => {
  $('#projects').textContent = '作品暂时无法载入，请刷新重试。';
});
const notesReady = read(groups[2][0]).then(({doc}) => noteCards(doc)).catch(() => {
  $('#selections').textContent = '语料暂时无法载入，请刷新重试。';
});
read(groups[3][0]).then(({doc}) => {
  const book = text($('li',topic(doc,'在读书籍'))).match(/《[^》]+》/u);
  if (book) $('#book').textContent = book[0];
}).catch(() => { /* Preserve the editorial caption when offline. */ });
Promise.all([worksReady,notesReady]).then(() => {
  const hash = location.hash;
  if (!restoring && ['#works','#notes','#about'].includes(hash)) $(hash).scrollIntoView({behavior:'instant'});
  if (hash === '#reader') openDocument(1);
  dispatchEvent(new Event('portfolio:ready'));
});

const clamp = t => Math.min(1, Math.max(0,t));
let scene, frame;
function update() {
  frame = null;
  const unfold = clamp(scrollY / $('#home').offsetHeight);
  const drift = clamp(1-$('#notes').getBoundingClientRect().top / innerHeight);
  const night = clamp(1-$('#about').getBoundingClientRect().top / innerHeight);
  $('#shadow').style.opacity = 1-unfold;
  scene?.position({unfold,drift,night});
}
function schedule() { if (!frame) frame = requestAnimationFrame(update); }
addEventListener('scroll',schedule,{passive:true});
addEventListener('resize',schedule);
new ResizeObserver(schedule).observe($('main'));
update();
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
async function graphics() {
  if (reduce.matches) {
    scene?.dispose();
    scene = null;
    return;
  }
  try {
    const {init} = await import('./scene.js?v=2');
    if (!reduce.matches) scene = init($('#space'),$('#instrument'),$('#motion'),icon);
    update();
  } catch { document.body.classList.remove('webgl'); }
}
graphics();
reduce.addEventListener('change',graphics);
