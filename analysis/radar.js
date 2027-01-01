const $ = id => document.getElementById(id);
const filters = {
  ai: 'primary_topic.subfield.id:1702',
  vision: 'primary_topic.subfield.id:1707',
  llm: 'title.search:"large language model" OR LLM OR LLMs',
  agents: 'title.search:"AI agent" OR "language agent" OR "LLM agent" OR agentic',
  robot: 'title.search:robot OR robots OR robotics OR robotic',
  all: ''
};
const day = 86400000;
const iso = date => new Date(date).toISOString().slice(0, 10);
let days = 90;
let papers = [];
let version = 0;

function node(tag, cls, text = '') {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}

function render() {
  const query = $('query').value.trim().toLowerCase();
  const list = $('ranking');
  list.replaceChildren();
  papers.forEach((p, i) => {
    if (!(p.title + ' ' + p.doi).toLowerCase().includes(query)) return;
    const row = node('li', 'rank');
    const info = node('div', 'info');
    const link = node('a', '', p.title || p.id);
    link.href = p.doi?.startsWith('https://doi.org/') ? p.doi : p.id;
    link.target = '_blank';
    link.rel = 'noopener';
    info.append(link, node('div', 'meta', [p.publication_date, p.topic || p.primary_topic?.display_name].filter(Boolean).join(' · ')));
    const count = node('div', 'count', p.cited_by_count.toLocaleString('en-US'));
    const track = node('div', 'track');
    const bar = node('div', '');
    bar.style.width = (100 * p.cited_by_count / Math.max(1, papers[0].cited_by_count)) + '%';
    track.append(bar);
    count.append(track);
    row.append(node('span', 'number', i + 1), info, count);
    list.append(row);
  });
  $('empty').hidden = list.childElementCount > 0;
}

async function load(force = false) {
  const current = ++version;
  const field = $('field').value;
  const end = iso(Date.now());
  const range = date => iso(Date.parse(date) - (days - 1) * day);
  const key = ['radar-v1', field, days, end].join(':');
  const params = new URLSearchParams({
    filter: ['from_publication_date:' + range(end), 'to_publication_date:' + end,
      filters[field], 'type:article|preprint|review', 'is_retracted:false'].filter(Boolean).join(','),
    sort: 'cited_by_count:desc', per_page: 100,
    select: 'id,title,publication_date,cited_by_count,doi,primary_topic'
  });
  papers = [];
  $('ranking').replaceChildren();
  $('notice').hidden = $('empty').hidden = true;
  $('status').textContent = '正在查询 OpenAlex…';
  $('dates').textContent = range(end) + ' 至 ' + end;
  let date = end;
  let data;
  try {
    if (!force) {
      try { data = JSON.parse(sessionStorage.getItem(key)); } catch {}
    }
    if (!data) {
      const res = await fetch('https://api.openalex.org/works?' + params, {signal: AbortSignal.timeout(12000)});
      if (!res.ok) throw Error(res.status);
      data = (await res.json()).results;
      if (!Array.isArray(data)) throw Error('Invalid response');
      try { sessionStorage.setItem(key, JSON.stringify(data)); } catch {}
    }
  } catch {
    if (current !== version) return;
    if (field === 'ai' && days === 90) {
      try {
        const backup = await (await fetch('/analysis/snapshot.json')).json();
        data = backup.results;
        date = backup.date;
      } catch {}
    }
    if (current !== version) return;
    $('notice').hidden = false;
    $('notice').textContent = data ? 'OpenAlex 暂不可用，显示 ' + date + ' 的备用快照。' : 'OpenAlex 查询失败，请稍后刷新或切回人工智能 90 天榜。';
    if (!data) {
      $('status').textContent = '未获取数据';
      return;
    }
  }
  if (current !== version) return;
  papers = data;
  $('dates').textContent = range(date) + ' 至 ' + date + ' · 按发表日期筛选';
  $('status').textContent = 'OpenAlex · Top ' + papers.length;
  render();
}

$('windows').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  days = Number(button.dataset.days);
  for (const item of $('windows').children) item.setAttribute('aria-pressed', item === button);
  load();
});
$('field').onchange = () => load();
$('query').oninput = () => { if (papers.length) render(); };
$('refresh').onclick = () => load(true);
window.lucide?.createIcons();
load();
