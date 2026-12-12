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
    document.body.append(field);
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
function disclosure(title, body) {
  const details = el('details');
  const summary = el('summary');
  summary.append(title, icon('chevron-down'));
  const content = el('div','','prose');
  content.append(body);
  details.append(summary,content);
  return details;
}

function system(charter, log) {
  const rows = all('tbody tr',log).map(tr => all('td',tr).map(text))
    .filter(row => row.length >= 5 && !/🔒|仅本地|私有/.test(row[2]+row[1]));
  $('#updated').textContent = rows.map(r => r[4]).sort().at(-1) || '';
  for (const [name, type, state, next] of rows) {
    const title = el('span',name);
    const status = el('small',state.replace(/^[🟢🟡⚪🔴✅]\s*/u,''));
    status.classList.toggle('running', /进行中|已完成/.test(state));
    title.append(status);
    $('#board').append(disclosure(title, `${type} · ${next}`));
  }
  const stages = all('ol > li', topic(charter,'工程里程碑'));
  const labels = ['一','二','三'];
  const active = stages.findIndex((_,i) => rows.some(r => r[1].includes('阶段'+labels[i]) && /未开始|待启动/.test(r[2])));
  const current = active === -1 ? Math.max(0, ...labels.map((label,i) =>
    rows.some(r => r[1].includes('阶段'+label) && /进行中/.test(r[2])) ? i : 0)) : Math.max(0,active-1);
  stages.forEach((stage,i) => {
    const name = text($('strong',stage)).split('：').at(-1).split('（')[0] || text(stage);
    const label = el('span',name);
    label.prepend(el('b',num(i+1),'mono'));
    const item = disclosure(label, stage.querySelector('ul') || text(stage));
    if (i <= current) item.classList.add('on');
    $('#phases').append(item);
  });
  const latest = all('h2',log).filter(h => /^\d{4}-\d\d-\d\d/.test(text(h)))
    .sort((a,b) => text(b).localeCompare(text(a)))[0];
  const day = section(latest);
  $('#day').textContent = text(latest);
  for (const li of all('ol > li',topic(day,'今日核心主线'))) {
    $('#goals').append(el('p',text($('strong',li)) || text(li)));
  }
  const list = topic(day, '待办清单');
  const total = all('input',list).length;
  const done = all('input:checked',list).length;
  $('#tasks').append(disclosure(`待办清单　${done} / ${total}`, list));
  $('#tasks details').open = true;
}

function notes(corpus) {
  const dialog = $('dialog');
  dialog.onclick = e => { if (e.clientX < dialog.getBoundingClientRect().left) dialog.close(); };
  let count = 0;
  for (const {doc} of corpus) {
    let date = '';
    for (const header of all('h2,h3',doc)) {
      if (header.tagName === 'H2') { date = text(header); continue; }
      const body = section(header);
      const judgement = all('li',body).find(li => text(li).includes('核心判断'));
      const summary = text(judgement).replace(/^核心判断\s*[：:]\s*/,'') || text(body);
      const title = text(header).replace(/^\d+[.、]\s*/,'');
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
      $('#notes').append(tile);
    }
  }
}

function kernel(charter, pool) {
  const principles = el('div','','principles');
  all('li',topic(charter,'沟通原则')).forEach((li,i) => {
    const name = $('strong',li);
    const block = el('div');
    block.append(el('small','P / '+num(i+1),'mono'),el('h3',text(name)),el('p',text(li).slice(text(name).length).replace(/^：/,'')));
    principles.append(block);
  });
  $('#rules').append(principles,disclosure('标准软件工程执行流程', topic(charter,'标准软件工程执行流程')));
  const radar = $('#radar');
  const projects = $('ul',topic(pool,'工具与原型方向池'));
  for (const item of [...(projects?.children || [])]) {
    const title = $('strong', item);
    title?.remove();
    const body = document.createDocumentFragment();
    body.append(...item.childNodes);
    radar.append(disclosure(text(title),body));
  }
  radar.append(el('h3','在读书籍'),topic(pool,'在读书籍'),el('h3','信源雷达'));
  const tags = el('div','','tags');
  for (const source of all('li',topic(pool,'信源渠道'))) tags.append(el('span',text($('strong', source)) || text(source)));
  radar.append(tags);
  const buttons = all('.switches button');
  buttons.forEach(button => button.onclick = () => {
    for (const b of buttons) {
      b.setAttribute('aria-pressed',String(b === button));
      document.getElementById(b.getAttribute('aria-controls')).hidden = b !== button;
    }
  });
}

function reader(groups) {
  const names = ['静态宪章','每日主线','动态语料库','作品与行动素材池'];
  const months = $('#months');
  for (const {file} of groups[2]) months.add(new Option(file.slice(-10,-3),file));
  const copyFile = $('#copy-file');
  function select(index) {
    const entry = index === 2 ? groups[2].find(d => d.file === months.value) : groups[index][0];
    months.hidden = index !== 2 || groups[2].length < 2;
    all('#tabs button').forEach((btn,k) => btn.setAttribute('aria-pressed',String(k === index)));
    $('#paper').replaceChildren(entry.doc.cloneNode(true));
    $('#filename').textContent = entry.file;
    $('#raw').href = './' + encodeURIComponent(entry.file);
    copyFile.onclick = () => copy(entry.source, '已复制「'+names[index]+'」原文');
    copyFile.disabled = false;
  }
  names.forEach((name,index) => {
    const button = el('button');
    button.append(el('span',num(index+1),'mono'),name,icon('arrow-down-right'));
    button.onclick = () => select(index);
    $('#tabs').append(button);
  });
  months.onchange = () => select(2);
  select(0);
}

const failure = () => { $('#error').hidden = false; };
load('llms.txt').then(full => {
  $('.sync time').textContent = full.match(/最近同步：([\d :\-]+)/)?.[1] || '';
  all('[data-copy]').forEach(button => {
    button.disabled = false;
    button.onclick = () => copy(full, '已复制完整上下文 · llms.txt');
  });
}).catch(failure);
const files = JSON.parse(text($('#manifest')));
Promise.all(files.map(async file => {
  const source = await load(file);
  return {file,source,doc:parse(source)};
})).then(docs => {
  const groups = [1,2,3,4].map(i => docs.filter(d => d.file.startsWith(num(i)+'_')));
  reader(groups);
  system(groups[0][0].doc, groups[1][0].doc);
  notes(groups[2]);
  kernel(groups[0][0].doc, groups[3][0].doc);
  if (['#system','#field','#kernel','#reader'].includes(location.hash)) $(location.hash).scrollIntoView({behavior:'instant'});
}).catch(failure);

const sections = all('main > section');
const links = all('.rail a');
const clamp = t => Math.min(1, Math.max(0,t));
let scene, frame;
function update() {
  frame = null;
  const offsets = sections.map(s => s.getBoundingClientRect().top / innerHeight);
  const index = offsets.filter(y => y < .42).length - 1;
  links.forEach((a,i) => i === index ? a.setAttribute('aria-current','location') : a.removeAttribute('aria-current'));
  document.body.classList.toggle('scrolled', scrollY > 8);
  document.body.classList.toggle('away', $('.actions').getBoundingClientRect().bottom < 84);
  const night = clamp((.78-offsets[3])/.66);
  document.body.classList.toggle('night', offsets[3] < .09);
  $('.rail').classList.toggle('dark', offsets[3] < .5);
  document.documentElement.style.setProperty('--boundary', `${Math.min(125,Math.max(-25,offsets[3]*100))}vh`);
  const topology = $('.topology span').getBoundingClientRect();
  const unfold = clamp((1-offsets[1])/.96);
  const drift = clamp((1-offsets[2])/.82);
  const read = clamp((1-offsets[4])/.84);
  $('#shadow').style.opacity = 1-unfold;
  $('#fallback').style.opacity = 1-unfold;
  scene?.position({unfold,drift,night,read,topology});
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
    const {init} = await import('./scene.js');
    if (!reduce.matches) scene = init($('#space'),$('#instrument'),$('#motion'),icon);
    update();
  } catch { document.body.classList.remove('webgl'); }
}
graphics();
reduce.addEventListener('change',graphics);
