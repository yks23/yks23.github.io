const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
const colors = ['#77e3db','#9ebaff','#ff907d','#c3a1ff','#ffbe77','#a5d77e','#7bc3fb','#ff99c4','#e2d8ab'];
const tau = Math.PI*2;
let db, anchors, peers, selected, points=[], labels=[], days=90, near=false, width, height, hover;
const gold = '#ffd28b';
const all = () => +$('field').value<0;
const seed = () => $('seed').value;
const active = p => all() || p.group===+$('field').value;
const anchor = p => anchors.find(a=>a.id===p.anchor);
function elem(tag,text) {
  const e=document.createElement(tag);
  e.textContent=text;
  return e;
}
function select(p) {
  selected=p;
  const info=$('info');
  info.replaceChildren();
  if(!p) { info.textContent='当前范围暂无论文'; return; }
  const a=elem('a',p.title+' ↗');
  a.href=p.url;
  a.target='_blank';
  a.rel='noopener';
  info.append(a,elem('p',db.groups[p.group]+' · '+p.date+' · '+p.cites+' 次引用'));
  if(p.mine){
    const tag=elem('span','◎ Kaisen Yang');
    tag.className='gold';
    info.append(tag);
    if(seed()!==p.id) {
      const action=elem('button','查看这篇论文的近邻 →');
      action.onclick=()=>pickSeed(p);
      info.append(document.createElement('br'),action);
    }
  } else {
    const match=anchor(p);
    const btn=elem('button','◎ '+match.title);
    btn.onclick=()=>pickSeed(match);
    info.append(btn);
    if(p.common) info.append(elem('p',p.common+' 篇共同参考文献'));
  }
  for(const b of $('list').children) b.classList.toggle('on',b.dataset.id===p.id);
}
function pickSeed(p) {
  $('field').value=p.group;
  options(p.id);
  refresh();
}
function options(value='') {
  $('seed').replaceChildren(new Option('我的论文 · 全部',''));
  for(const a of anchors.filter(active)) $('seed').add(new Option(a.title,a.id));
  $('seed').value=value;
}
function refresh() {
  const cutoff=new Date(Date.parse(db.updated)-days*86400000).toISOString().slice(0,10);
  peers=db.papers.filter(p=>!p.mine && active(p) && p.date>=cutoff && (!seed()||p.anchor===seed()));
  peers.sort((a,b)=>(near?b.score-a.score:0)||b.cites-a.cites||b.score-a.score);
  $('hot').classList.toggle('on',!near);
  $('near').classList.toggle('on',near);
  $('total').textContent=peers.length+' 篇同行论文';
  const list=$('list');
  list.replaceChildren();
  peers.forEach((p,i)=>{
    const btn=elem('button','');
    btn.dataset.id=p.id;
    btn.append(elem('b',i+1),elem('span',p.title),elem('strong',p.cites));
    btn.onclick=()=>{select(p);layout()};
    list.append(btn);
  });
  list.scrollTop=0;
  select(peers[0]||anchors.find(a=>a.id===seed())||anchors.find(active));
  layout();
}
function layout() {
  if(!db) return;
  hover=null;
  $('tip').hidden=true;
  width=canvas.clientWidth;height=canvas.clientHeight;
  const ratio=Math.min(2,devicePixelRatio);
  canvas.width=width*ratio;canvas.height=height*ratio;
  ctx.setTransform(ratio,0,0,ratio,0,0);
  points=[];labels=[];
  const mobile=width<570;
  const scale=all()?Math.min(width/880,height/620,1):Math.min(width/600,1.3);
  const radius=p=>1.4+scale*(1.5+1.25*Math.sqrt(p.cites));
  db.groups.forEach((name,g)=>{
    if(!all()&&g!==+$('field').value) return;
    const x=width*(all()?(g%3+.5)/3:.5);
    const y=height*(all()?(Math.floor(g/3)+.47)/3:.48);
    const R=(all()?Math.min(width/3,height/3):Math.min(width,height))*.408;
    labels.push({name,x,y,R,g});
    const centers=anchors.filter(p=>p.group===g&&(!seed()||p.id===seed()));
    const local=peers.filter(p=>p.group===g);
    const nodes=[];
    function put(p,cx,cy,d,i,parent){
      const r=radius(p);
      let best, minimum=Infinity;
      for(let j=0;j<120;j++){
        const angle=i*2.4+j*2.4;
        const dist=d+j*R/180;
        const px=cx+Math.cos(angle)*dist,py=cy+Math.sin(angle)*dist;
        let cost=Math.max(0,Math.hypot(px-x,py-y)+r-R)*3;
        for(const n of nodes) cost+=Math.max(0,n.r+r+(n.p.mine||p.mine?5:2)-Math.hypot(n.x-px,n.y-py));
        if(cost<minimum){minimum=cost;best={x:px,y:py,r,p,parent}}
        if(!cost) break;
      }
      nodes.push(best);
      return best;
    }
    const pos=new Map();
    centers.forEach((p,i)=>pos.set(p.id,put(p,x,y,centers.length===1?0:R*.36,i)));
    const show=local.slice(0,all()?(mobile?12:22):80);
    if(selected?.group===g&&!selected.mine&&!show.includes(selected)) show.unshift(selected);
    show.forEach((p,i)=>{
      const a=pos.get(p.anchor);
      put(p,a.x,a.y,R*(.16+.57/(1+12*p.score)),i,a);
    });
    points.push(...nodes);
  });
}
let random=310;
const rand=()=>((random=random*16807%2147483647)/2147483647);
const stars=Array.from({length:700},()=>[rand(),rand(),rand()]);
const dust=Array.from({length:480},(_,i)=>{
  const t=rand(),a=t*4.7+(i%3)*tau/3+rand()*.65;
  return [t*Math.cos(a),t*Math.sin(a),rand()];
});
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let last=-100;
function draw(time){
  requestAnimationFrame(draw);
  if(!db||time-last<45) return;
  last=time;
  const t=reduced.matches?0:time/1000;
  ctx.clearRect(0,0,width,height);
  ctx.fillStyle='#e6f3ff';
  for(const [x,y,m] of stars){
    ctx.globalAlpha=.14+.23*m+.12*Math.sin(t+9*x);
    ctx.fillRect(x*width,y*height,.4+m,.4+m);
  }
  for(const l of labels){
    ctx.save();
    ctx.translate(l.x,l.y);
    ctx.rotate(l.g+t*.018);
    ctx.fillStyle=colors[l.g];
    for(const [x,y,m] of dust){
      ctx.globalAlpha=.06+.35*m;
      ctx.fillRect(x*l.R,y*l.R,.5+m,.5+m);
    }
    ctx.restore();
    ctx.globalAlpha=1;
    ctx.font=width<570?'12px system-ui':'14px system-ui';
    ctx.fillStyle=colors[l.g];
    ctx.textAlign='center';
    ctx.fillText(l.name,l.x,l.y+l.R+(width<570&&all()?25:15));
  }
  for(const n of points){
    if(!n.parent) continue;
    ctx.strokeStyle=colors[n.p.group];
    ctx.globalAlpha=(n===hover || n.p===selected || n.parent.p===selected || n.parent===hover) ? .85 : .105;
    ctx.beginPath();ctx.moveTo(n.x,n.y);ctx.lineTo(n.parent.x,n.parent.y);ctx.stroke();
  }
  ctx.globalAlpha=1;
  for(const {x,y,r,p} of points){
    const color=colors[p.group];
    const fill=ctx.createRadialGradient(x-r*.33,y-r*.45,0,x,y,r);
    fill.addColorStop(0,'#fff');fill.addColorStop(.37,color);fill.addColorStop(1,color+'69');
    ctx.fillStyle=fill;
    ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
    if(p.mine){
      ctx.strokeStyle=gold;ctx.lineWidth=1.4;ctx.beginPath();ctx.ellipse(x,y,r+5,r*.8+2,-.45,0,tau);ctx.stroke();
    }
    if(p===selected||p===hover?.p){
      ctx.strokeStyle='#fff';ctx.lineWidth=1.3;ctx.beginPath();ctx.arc(x,y,r+7+Math.sin(3*t),0,tau);ctx.stroke();
    }
    ctx.lineWidth=1;
  }
}
function hit(e){
  const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
  let best,dist=Infinity;
  for(const n of points){
    const d=Math.hypot(n.x-x,n.y-y);
    if(d<Math.max(8,n.r+4)&&d<dist){dist=d;best=n}
  }
  return best;
}
canvas.onpointermove=e=>{
  hover=hit(e);
  const tip=$('tip');
  tip.hidden=!hover;
  canvas.style.cursor=hover?'pointer':all()?'zoom-in':'default';
  if(!hover) return;
  tip.textContent=hover.p.title+' · '+hover.p.cites+' 次引用';
  tip.style.left=Math.max(0,Math.min(width-tip.offsetWidth,hover.x+14))+'px';
  tip.style.top=Math.max(0,hover.y-tip.offsetHeight-12)+'px';
};
canvas.onpointerleave=()=>{hover=null;$('tip').hidden=true};
canvas.onclick=e=>{
  const n=hit(e);
  if(n){
    select(n.p);
    $('list').querySelector('.on')?.scrollIntoView({block:'nearest'});
    if(width<570) $('info').scrollIntoView({block:'nearest'});
  } else if(all()){
    const rect=canvas.getBoundingClientRect();
    const g=labels.find(l=>Math.hypot(e.clientX-rect.left-l.x,e.clientY-rect.top-l.y)<l.R+30);
    if(g){$('field').value=g.g;options();refresh()}
  }
};
async function boot(){
  try{
    const res=await fetch('https://raw.githubusercontent.com/yks23/yks23.github.io/radar-data/universe.json');
    if(!res.ok) throw Error();
    db=await res.json();
    anchors=db.papers.filter(p=>p.mine);
    $('date').textContent='OpenAlex · '+db.updated;
    db.groups.forEach((name,i)=>$('field').add(new Option(name,i)));
    $('field').onchange=()=>{options();refresh()};
    $('seed').onchange=refresh;
    $('hot').onclick=()=>{near=false;refresh()};
    $('near').onclick=()=>{near=true;refresh()};
    for(const b of $('period').children) b.onclick=()=>{
      days=+b.dataset.n;
      for(const item of $('period').children) item.classList.toggle('on',item===b);
      refresh();
    };
    options();refresh();
    new ResizeObserver(layout).observe(canvas);
    requestAnimationFrame(draw);
  } catch(e){
    $('info').textContent='星图加载失败，请刷新重试。';
    console.error(e);
  }
}
window.lucide?.createIcons();
boot();
