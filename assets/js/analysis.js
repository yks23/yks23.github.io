/* Snapshot-based rankings. No credentials or external API calls in the browser. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const labels = {robotics:'Robotics', agents:'Agents', language:'Language Models', vision:'Vision', generative:'Generative Models', learning:'Learning'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number = n => new Intl.NumberFormat('en-US').format(n);
  const params = new URLSearchParams(location.search);
  let data, ranked = [], visible = [], selected = null, page = 1;
  let tab = ['papers','saved','reports'].includes(params.get('tab')) ? params.get('tab') : 'papers';
  let days = ['30','90','180','365','custom'].includes(params.get('days')) ? params.get('days') : '90';
  let saved;
  try {const ids = JSON.parse(localStorage.getItem('research-radar-saved') || '[]'); saved = new Set(Array.isArray(ids) ? ids.filter(x => typeof x === 'string') : []);} catch {saved = new Set();}
  const icons = () => window.lucide?.createIcons();
  const utcDate = s => new Date(s + 'T00:00:00Z');
  const dayString = date => date.toISOString().slice(0,10);
  const age = p => Math.max(30, (utcDate(data.date) - utcDate(p.date)) / 86400000 + 1);
  const rate = p => p.citations == null ? null : p.citations * 30 / age(p);
  const delta = p => p.previous_citations == null ? null : p.citations - p.previous_citations;

  function syncURL() {
    const q = new URLSearchParams();
    for (const [k,v] of Object.entries({tab,days,direction:$('direction').value,sort:$('sort').value,q:$('search').value,lab:$('lab-filter').value,verified:$('verified').checked?'1':'0'})) q.set(k,v);
    if(days==='custom'){q.set('from',$('from').value);q.set('to',$('to').value);}
    history.replaceState(null,'',location.pathname+'?'+q);
  }

  function range() {
    if(days==='custom') return [$('from').value, $('to').value];
    const end=utcDate(data.date), start=new Date(end);
    start.setUTCDate(start.getUTCDate()-Number(days)+1);
    return [dayString(start),data.date];
  }

  function render(resetPage=false) {
    if(!data) return;
    if(resetPage) page=1;
    $('loading').hidden=true;
    $('lab-section').hidden=tab!=='reports';
    $('lab-filter-wrap').hidden=tab!=='reports';
    $('direction').closest('label').hidden=tab==='reports';
    $('dates').hidden=days!=='custom';
    document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-pressed',b.dataset.tab===tab);});
    document.querySelectorAll('[data-days]').forEach(b=>{b.classList.toggle('active',b.dataset.days===days);b.setAttribute('aria-pressed',b.dataset.days===days);});
    $('saved-count').textContent=saved.size;
    const [from,to]=range(), query=$('search').value.trim().toLowerCase().replace(/^https?:\/\/arxiv.org\/(abs|pdf)\//,'').replace(/\.pdf$/,'');
    $('message').textContent=!from||!to?'请选择完整的日期范围。':from>to?'开始日期不能晚于结束日期。':'';
    const dir=$('direction').value, lab=$('lab-filter').value, sort=$('sort').value;
    ranked=data.papers.filter(p=> (tab==='reports'||!p.report_only) && p.date>=from && p.date<=to && (!$('verified').checked || p.date_source==='arXiv v1') &&
      (tab==='reports' ? data.reports.includes(p.id) && (lab==='all'||p.labs.includes(lab)) : dir==='all'||p.directions.includes(dir)));
    const compare = sort==='date' ? (a,b)=>b.date.localeCompare(a.date)||b.citations-a.citations : sort==='rate' ? (a,b)=>rate(b)-rate(a)||b.citations-a.citations : sort==='delta' ? (a,b)=>(delta(b)??-Infinity)-(delta(a)??-Infinity)||b.citations-a.citations : (a,b)=>b.citations-a.citations||b.date.localeCompare(a.date);
    ranked.sort(compare);
    const ranks=new Map(ranked.map((p,i)=>[p.id,i+1]));
    visible=ranked.filter(p=>(tab!=='saved'||saved.has(p.id)) && (!query || [p.title,p.id,...p.authors].join(' ').toLowerCase().includes(query)));
    if(sort==='delta' && !ranked.some(p=>delta(p)!==null)) $('message').textContent='尚无跨日对比快照，新增引用暂不可用。';
    $('list-title').textContent={papers:'近期论文',saved:'我的关注',reports:'模型技术报告'}[tab];
    $('result-count').textContent=`${number(visible.length)} 篇 · 筛选样本内排名`;
    $('stat-count').textContent=number(visible.length);
    const cites=visible.map(p=>p.citations).filter(n=>n!=null).sort((a,b)=>a-b), mid=Math.floor(cites.length/2);
    $('stat-median').textContent=cites.length?number(cites.length%2?cites[mid]:(cites[mid-1]+cites[mid])/2):'—';
    $('stat-saved').textContent=number(saved.size);
    $('stat-range').textContent=`${from} — ${to}`;
    $('metric-title').textContent=sort==='rate'?'月均引用':sort==='delta'?'新增引用':'引用量';
    const months=[]; const cursor=utcDate(data.date);cursor.setUTCDate(1);cursor.setUTCMonth(cursor.getUTCMonth()-11);
    for(let i=0;i<12;i++){months.push(dayString(cursor).slice(0,7));cursor.setUTCMonth(cursor.getUTCMonth()+1);}
    const counts=months.map(m=>visible.filter(p=>p.date.startsWith(m)).length), max=Math.max(1,...counts);
    $('chart').innerHTML=months.map((m,i)=>`<div class="bar-group" title="${m}: ${counts[i]} 篇"><div class="bar" style="height:${Math.max(2,counts[i]/max*55)}px"></div><span class="bar-label">${m.slice(5)}</span></div>`).join('');
    $('chart-total').textContent=data.date.slice(0,4);
    const pages=Math.max(1,Math.ceil(visible.length/30));page=Math.max(1,Math.min(page,pages));
    $('rows').innerHTML=visible.slice((page-1)*30,page*30).map(p=>{
      const value=p.citations==null?'—':sort==='rate'?rate(p).toFixed(1):sort==='delta'?(delta(p)===null?'—':number(delta(p))):number(p.citations);
      const sub=sort==='delta'?(p.previous_date?`自 ${p.previous_date}`:'无对比快照'):sort==='rate'?'次 / 30 天':'累计';
      return `<tr><td class="rank">${ranks.get(p.id)}</td><td><button class="paper-title" data-open="${p.id}">${esc(p.title)}</button><div class="paper-authors" title="${esc(p.authors.join(', '))}">${esc(p.authors.slice(0,4).join(', '))}${p.authors.length>4?' et al.':''}</div><div class="paper-tags">${(tab==='reports'?p.labs:p.directions.map(x=>labels[x])).slice(0,3).map(x=>`<span class="tag">${esc(x)}</span>`).join('')}<a href="https://arxiv.org/abs/${p.id}" target="_blank" rel="noopener">${p.id}</a><span class="mobile-date">${p.date}</span>${p.date_source!=='arXiv v1'?'<span>日期未核验</span>':''}</div></td><td class="date">${p.date}</td><td class="count">${value}<small>${sub}</small></td><td><button class="save ${saved.has(p.id)?'saved':''}" data-save="${p.id}" aria-label="${saved.has(p.id)?'取消关注':'关注'} ${esc(p.title)}" aria-pressed="${saved.has(p.id)}" title="${saved.has(p.id)?'取消关注':'关注论文'}"><i data-lucide="bookmark"></i></button></td></tr>`;
    }).join('');
    $('table-wrap').hidden=!visible.length;$('empty').hidden=!!visible.length;$('pagination').hidden=!visible.length;
    $('empty-title').textContent=tab==='saved'&&!saved.size?'尚未关注论文':'暂无匹配论文';
    $('empty-copy').textContent=tab==='saved'&&saved.size?'已关注论文可能不在当前日期或方向范围内。':'当前收录范围内没有匹配结果。';
    $('page-info').textContent=`${(page-1)*30+1}–${Math.min(page*30,visible.length)} / ${number(visible.length)} · 第 ${page} / ${pages} 页`;
    $('prev').disabled=page===1;$('next').disabled=page===pages;$('export').disabled=!visible.length;
    syncURL();icons();
  }

  function toggle(id) {
    saved.has(id)?saved.delete(id):saved.add(id);
    let failed=false;
    try {localStorage.setItem('research-radar-saved',JSON.stringify([...saved]));} catch {failed=true;}
    render();
    if(failed) $('message').textContent='浏览器存储不可用，本次关注仅在当前页面有效。';
    if(selected) $('dialog-save').querySelector('span').textContent=saved.has(selected.id)?'已关注 · 取消':'关注论文';
  }

  function openPaper(id) {
    selected=data.papers.find(p=>p.id===id);if(!selected)return;
    $('dialog-id').textContent='arXiv: '+selected.id;
    $('dialog-title').textContent=selected.title;
    $('dialog-authors').textContent=selected.authors.join(', ');
    $('dialog-meta').textContent=`${selected.date} (${selected.date_source}) · ${selected.citations==null?'引用量未同步':number(selected.citations)+' citations'} · ${selected.categories.join(', ')}`;
    $('dialog-abstract').textContent=selected.abstract||'暂无摘要。';
    $('dialog-arxiv').href='https://arxiv.org/abs/'+selected.id;
    $('dialog-openalex').hidden=!selected.openalex;
    if(selected.openalex) $('dialog-openalex').href=selected.openalex;
    $('dialog-save').querySelector('span').textContent=saved.has(id)?'已关注 · 取消':'关注论文';
    $('paper-dialog').showModal();
  }

  document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{tab=b.dataset.tab;if(tab==='reports'){$('sort').value='date';days='365';}render(true);}));
  document.querySelectorAll('[data-days]').forEach(b=>b.addEventListener('click',()=>{days=b.dataset.days;render(true);}));
  for(const id of ['direction','sort','from','to','verified','lab-filter']) $(id).addEventListener('change',()=>render(true));
  let timer;$('search').addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>render(true),150);});
  $('rows').addEventListener('click',e=>{const save=e.target.closest('[data-save]'),open=e.target.closest('[data-open]');if(save)toggle(save.dataset.save);else if(open)openPaper(open.dataset.open);});
  $('prev').addEventListener('click',()=>{page--;render();});$('next').addEventListener('click',()=>{page++;render();});
  $('reset').addEventListener('click',()=>{$('search').value='';$('direction').value='all';$('lab-filter').value='all';days='365';render(true);});
  $('close-dialog').addEventListener('click',()=>$('paper-dialog').close());
  $('paper-dialog').addEventListener('click',e=>{if(e.target===$('paper-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
  $('dialog-save').addEventListener('click',()=>selected&&toggle(selected.id));
  document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!$('paper-dialog').open){e.preventDefault();$('search').focus();}});
  $('export').addEventListener('click',()=>{
    const cell=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
    const lines=[['arxiv_id','title','first_submitted','date_source','citations','monthly_average','snapshot_date','url'],...visible.map(p=>[p.id,p.title,p.date,p.date_source,p.citations,rate(p)?.toFixed(2),data.date,'https://arxiv.org/abs/'+p.id])];
    const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=`research-radar-${data.date}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });

  async function load() {
    try {
      const response=await fetch('/assets/data/analysis.json',{cache:'no-cache'});
      if(!response.ok)throw Error('HTTP '+response.status);
      data=await response.json();if(!Array.isArray(data.papers)||!data.date)throw Error('Invalid snapshot');
      $('snapshot').textContent='数据快照 '+data.date;
      $('coverage').textContent=`收录 ${number(data.papers.length)} 篇去重论文。每个方向分别检索 30 / 90 / 180 / 365 天窗口内引用最高的 100 篇，以及最新 100 篇；另检索厂商报告。随后核对 arXiv 日期并去重，不是全量数据库。收录窗口 ${data.from} 至 ${data.date}。日期已核验 ${number(data.papers.filter(p=>p.date_source==='arXiv v1').length)} 篇。`;
      $('lab-links').innerHTML=data.labs.map(l=>`<a href="${esc(l.url)}" target="_blank" rel="noopener" title="${esc(l.name)} 官方入口">${esc(l.name)}</a>`).join('');
      $('lab-filter').innerHTML='<option value="all">全部厂商</option>'+data.labs.map(l=>`<option>${esc(l.name)}</option>`).join('');
      for(const [id,key] of [['direction','direction'],['sort','sort'],['lab-filter','lab']]){const value=params.get(key);if([...$(id).options].some(o=>o.value===value))$(id).value=value;}
      $('search').value=params.get('q')||'';$('verified').checked=params.get('verified')!=='0';
      const earlier=utcDate(data.date);earlier.setUTCDate(earlier.getUTCDate()-89);
      $('from').value=/^\d{4}-\d{2}-\d{2}$/.test(params.get('from')||'')?params.get('from'):dayString(earlier);
      $('to').value=/^\d{4}-\d{2}-\d{2}$/.test(params.get('to')||'')?params.get('to'):data.date;
      $('from').min=$('to').min=data.from;$('from').max=$('to').max=data.date;
      render();
    } catch(error) {
      $('snapshot').textContent='快照暂不可用';$('loading').innerHTML='数据暂时无法加载。 <button id="retry">重试</button>';$('retry').onclick=load;
    }
  }
  icons();load();
})();
