(() => {
  const base = 'https://raw.githubusercontent.com/yks23/yks23.github.io/radar-data/';
  let mode = 'topics', dates, rows, titles, ranked = [], limit = 50;
  const tracks = {
    'Coding': /\bcod(?:ing|e generation|e repair|e agent)|software (?:engineering|development|agent)|swe bench|repository level/,
    'Web / GUI': /\b(?:browser|web|gui|computer use|desktop|mobile agent|ui agent)\b/,
    '工具调用': /\b(?:tool[s]?|function calling|mcp|model context protocol)\b/,
    '记忆': /\b(?:memor(?:y|ies)|long term context|context engineering|persistent context)\b/,
    '多智能体': /\b(?:multi ?agent|agent collaboration|agent coordination|agent teams|agent to agent)\w*/,
    '规划与推理': /\b(?:planning|reasoning|task decomposition|long horizon|reflection)\b/,
    '安全': /\b(?:safety|security|prompt injection|attack|jailbreak|guardrail|red teaming)\w*/,
    '科研智能体': /scientific (?:discovery|research)|research agent|ai scientist|automated research|deep research/
  };
  const broad = /^(?:(?:large |small )?language models?(?: \(llms?\))?|llms?|ai|artificial intelligence|machine learning|generative ai|agentic(?: ai)?|(?:(?:ai|llm|llm-based|autonomous|language model|intelligent|language) )?agents?)$/i;
  let focus = 'LLM Agent';
  function classify(p) {
    const text = [p[1],...p[3]].join(' | ').toLowerCase().replace(/[-‐‑–]/g,' ');
    const sub = Object.keys(tracks).filter(t=>tracks[t].test(text));
    const explicit = /\b(?:(?:llm|language model|language|coding|code|gui|browser|web|computer use|research|software engineering|tool using) agents?|agentdojo|webarena|swe agent)\b/.test(text);
    const technical = /\b(?:llms?|language models?|gpt|vlms?|benchmarks?|workflows?|orchestration|tool use|self evolution|reinforcement learning)\b/.test(text)
      || sub.some(t=>!['安全','多智能体'].includes(t));
    const agent = !/principal agent/.test(text) && (explicit ||
      (technical && /\b(?:agentic|(?:ai|llm based|autonomous) agents?)\b/.test(text)) ||
      (/\b(?:llms?|language models?|gpt|vlms?)\b/.test(text) && /\b(?:multi)?agents?\b/.test(text)));
    p[5] = agent ? ['LLM Agent',...sub] : [];
    p[6] = p[3].filter(k=>!broad.test(k) && !/^(autonomous ai agents?|ai governance|ai ethics|artificial consciousness|superintelligence)$/.test(k));
  }
  for (const track of [focus,...Object.keys(tracks),'全部 AI']) {
    const btn = node('button','',track);
    btn.setAttribute('aria-pressed',track===focus);
    btn.onclick=()=>{
      focus=track;
      for(const item of $('focus').children) item.setAttribute('aria-pressed',item===btn);
      $('find').value='';
      compute();
    };
    $('focus').append(btn);
  }
  const byCount = (a,b) => b[1]-a[1];
  const label = k => typeof k === 'number' ? titles[k] || 'OpenAlex W' + k : k;
  const link = (id, title) => {
    const a = node('a','',title);
    a.href = 'https://openalex.org/W' + id;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  };
  async function get(file) {
    const res = await fetch(base + file, {signal:AbortSignal.timeout(45000)});
    if (!res.ok) throw Error(file);
    if (!file.endsWith('.gz')) return res.json();
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf[0] !== 31) return JSON.parse(new TextDecoder().decode(buf));
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  }
  async function init() {
    $('retry').hidden = true;
    $('period').textContent = '正在加载 AI 论文…';
    try {
      const meta = await get('index.json');
      const parts = await Promise.all(meta.weeks.map(w => get(w+'.week.gz')));
      const data = Object.assign({}, ...parts);
      titles = await get('titles.json');
      if (meta.dates.some(d=>!data[d])) throw Error('Missing dates');
      for(const group of Object.values(data)) group.forEach(classify);
      rows = data;
      dates = meta.dates;
      $('updated').textContent = 'OpenAlex · ' + meta.updated + ' 更新';
      $('until').max = $('until').value = dates[0];
      $('until').min = dates[dates.length-2];
      if (mode !== 'most') compute();
    } catch {
      $('period').textContent = '每日数据暂不可用，仍可查看累计引用榜。';
      $('retry').hidden = false;
    }
  }
  function keys(p) {
    return mode === 'flow' ? p[4] : $('dimension').value === 'topic' ? [p[2]] : focus==='全部 AI' ? p[3] : p[6];
  }
  function count(group, extract) {
    const map = new Map();
    for (const p of group) for (const k of extract(p)) map.set(k,(map.get(k)||0)+1);
    return map;
  }
  let now, prev;
  function compute() {
    if (!rows || mode === 'most') return;
    const start = Math.max(0,dates.indexOf($('until').value));
    const max = Math.floor((dates.length-start)/2);
    $('span').max = max;
    const n = Math.max(1,Math.min(max,Math.floor(+$('span').value)));
    $('span').value = n;
    $('until').value = dates[start];
    const windowAt = i => dates.slice(i,i+n).flatMap(d=>rows[d]).filter(p=>focus==='全部 AI'||p[5].includes(focus));
    now = windowAt(start);
    prev = windowAt(start+n);
    const period = i => dates[i+n-1] + ' 至 ' + dates[i];
    $('period').textContent = '本期 ' + period(start) + '　对比 ' + period(start+n) + ' · UTC';
    const info = $('metrics');
    info.replaceChildren();
    const covered = now.filter(p=>p[4].length).length;
    for (const [title,v] of [['本期论文',now.length.toLocaleString()],['上期论文',prev.length.toLocaleString()],
      ['可追溯引用',now.reduce((sum,p)=>sum+p[4].length,0).toLocaleString()],
      ['参考文献覆盖率',now.length ? (100*covered/now.length).toFixed(1)+'%' : '—']]) {
      const metric = node('div','',title);
      metric.append(node('strong','',v));
      info.append(metric);
    }
    const a = count(now,keys), b = count(prev,keys);
    ranked = Array.from(a,([k,v])=>[k,v,b.get(k)||0]);
    sortRows();
  }
  function sortRows() {
    const order = $('sort').value;
    const score = ([,v,b]) => order==='rate' ? (b>=5 ? v/b : -1) : order==='gain' ? v-b : v;
    ranked.sort((a,b)=>score(b)-score(a)||byCount(a,b));
    limit = 50;
    show();
  }
  function expand(detail,[key]) {
    if (!detail.open || detail.children.length>1) return;
    const group = now.filter(p=>keys(p).includes(key));
    const old = prev.filter(p=>keys(p).includes(key));
    const panel = node('div','panel');
    if (mode==='flow') panel.append(link(key,'查看被引论文 ↗'));
    const extract = mode==='flow' ? p=>[p[2]] : p=>p[4];
    const last = count(old,extract);
    panel.append(node('h3','',mode==='flow'?'引用来自哪些领域 · 本期 / 上期':'核心被引论文 · 本期 / 上期'));
    for (const [k,v] of [...count(group,extract)].sort(byCount).slice(0,5)) {
      const line = node('div','source');
      line.append(typeof k==='number'?link(k,label(k)):node('span','',k),node('span','',v+' / '+(last.get(k)||0)));
      panel.append(line);
    }
    panel.append(node('h3','',(mode==='flow'?'引用它的新论文':'相关新论文')+' · '+group.length));
    let at=0;
    const more=node('button','','查看更多');
    function append() {
      more.remove();
      for(const [id,title,topic,tags] of group.slice(at,at+10)){
        panel.append(link(id,title),node('div','meta',[topic,...tags.slice(0,4)].join(' · ')));
      }
      at+=10;
      if(at<group.length) panel.append(more);
    }
    more.onclick=append;
    append();
    detail.append(panel);
  }
  function chart(top) {
    const el=$('chart');
    el.replaceChildren();
    if(!top.length) return;
    const items=top.slice(0,6);
    const focus=k=>{
      $('find').value=typeof k==='number'?String(k):k;
      show();
      $('daily-list').querySelector('details').open=true;
    };
    if(mode==='topics'){
      const tiles=node('div','tiles');
      for(const [k,v,b] of items) {
        const tile=node('button','tile',label(k));
        tile.style.flexGrow=v;
        tile.style.background=v>=b?'#e5f1e9':'#faede4';
        tile.append(node('b','',v+' · '+(v>=b?'+':'')+(v-b)));
        tile.onclick=()=>focus(k);
        tiles.append(tile);
      }
      el.append(tiles);
      return;
    }
    const links=new Map(items.map(([k])=>[k,new Map()]));
    for(const p of now) for(const ref of p[4]){
      const m=links.get(ref);
      if(m) m.set(p[2],1+(m.get(p[2])||0));
    }
    const sources=new Map();
    for(const m of links.values()) for(const [k,v] of m) sources.set(k,v+(sources.get(k)||0));
    const fields=[...sources].sort(byCount).slice(0,6);
    const left=node('div','ends'),right=node('div','ends'),flow=node('div','streams');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 300 300');
    svg.setAttribute('preserveAspectRatio','none');
    const scale=36/Math.max(...fields.map(r=>r[1]),...items.map(r=>r[1]));
    const offsets=items.map((_,i)=>i*50+7);
    fields.forEach(([name],i)=>{
      let y=i*50+7;
      const tag=node('span','',name);
      tag.title=name;
      left.append(tag);
      items.forEach(([key],j)=>{
        const amount=links.get(key).get(name)||0;
        if(!amount) return;
        const w=scale*amount, a=y+w/2, b=offsets[j]+w/2;
        const path=document.createElementNS(svg.namespaceURI,'path');
        path.setAttribute('d','M0 '+a+' C150 '+a+' 150 '+b+' 300 '+b);
        path.setAttribute('stroke',['#437f6c','#4674a4','#c08543','#916a83','#63838a','#9d6552'][i]);
        path.setAttribute('stroke-width',w);
        const title=document.createElementNS(svg.namespaceURI,'title');
        title.textContent=name+' → '+label(key)+' · '+amount;
        path.append(title);
        svg.append(path);
        y+=w;
        offsets[j]+=w;
      });
    });
    items.forEach(([key])=>{
      const tag=node('button','',label(key));
      tag.title=label(key);
      tag.onclick=()=>focus(key);
      right.append(tag);
    });
    flow.append(left,svg,right);
    if(fields.length) el.append(node('div','meta','新论文主主题 → 榜单前六篇 · 仅展示引用最多的六个来源主题'),flow);
  }
  function show() {
    if (!rows || mode==='most') return;
    const query = $('find').value.trim().toLowerCase();
    const order = $('sort').value;
    const top = ranked.filter(([k,v,b])=>(order!=='rate'||b>=5)&&(order!=='new'||(!b&&v>=3))&&
      (label(k).toLowerCase().includes(query)||String(k)===query));
    chart(top);
    const peak = Math.max(1,...top.slice(0,limit).map(r=>r[1]));
    const box=$('daily-list');
    box.replaceChildren();
    const head=node('div','flowrow labels');
    for(const title of [mode==='flow'?'被引用的论文':'研究热点','本期','上期',order==='gain'?'净增':'变化']) head.append(node('span','',title));
    box.append(head);
    if(!top.length) box.append(node('p','','本期没有匹配结果。'));
    top.slice(0,limit).forEach((row,i)=>{
      const [key,v,b]=row;
      const detail=node('details','entry'), summary=node('summary','flowrow');
      const name=node('span','work',label(key));
      name.prepend(node('span','ordinal',i+1));
      const delta = order==='gain' ? (v>b?'+':'')+(v-b) : !b?'新出现':(v>b?'+':'')+((v-b)*100/b).toFixed(0)+'%';
      summary.append(name,node('b','',v),node('span','',b),node('span',v>=b?'up':'down',delta));
      const bar=node('div','volume');
      bar.style.width=(100*v/peak)+'%';
      summary.append(bar);
      detail.append(summary);
      detail.ontoggle=()=>expand(detail,row);
      box.append(detail);
    });
    if(top.length>limit) {
      const more=node('button','next','再看 50 条');
      more.onclick=()=>{limit+=50;show()};
      box.append(more);
    }
  }
  document.querySelectorAll('[data-mode]').forEach(btn=>btn.onclick=()=>{
    mode=btn.dataset.mode;
    for(const item of btn.parentElement.children) {
      item.classList.toggle('active',item===btn);
      item.setAttribute('aria-pressed',item===btn);
    }
    $('most').hidden=mode!=='most';
    $('daily').hidden=mode==='most';
    $('dimension').hidden=mode!=='topics';
    $('find').value='';
    if(mode==='most') { if(!papers.length) load(); }
    else compute();
  });
  $('retry').onclick=init;
  $('find').oninput=()=>{limit=50;show()};
  $('sort').onchange=sortRows;
  for(const id of ['until','span','dimension']) $(id).onchange=compute;
  init();
})();
