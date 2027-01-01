"""Collect recent arXiv peers and match them to the author's public bibliography."""
import math
import re
from radar_daily import ROOT, today, dt, fetch, dump, cf, Counter, Path

# arXiv seeds map to curated, narrower title queries, not publisher disciplines.
groups = [
    ("科研智能体", "2611.40962 2608.20318 2604.12290 2610.30113 2610.12341",
     "scientific agents|research agents|AI scientist|automated research|scientific discovery|agentic science|self-evolving agents"),
    ("Coding & Web", "2611.09017 2609.29718 2608.23564 2606.32014",
     "coding agents|software engineering agents|web agents|browser agents|GUI agents|computer use agents|SWE-bench"),
    ("智能体协作", "2611.12856 2611.16861 2611.03601",
     "multi-agent LLM|LLM multi-agent|multi-agent systems|agent orchestration|agent collaboration|multi-agent reasoning"),
    ("扩散语言模型", "2602.18176 2606.17999",
     "diffusion language|masked diffusion|diffusion LLM|discrete diffusion|dLLM"),
    ("低比特量化", "2609.33601 2509.23582 2512.06353",
     "LLM quantization|quantization of large language|diffusion transformer quantization|quantization for diffusion|low-bit quantization|activation quantization"),
    ("记忆与安全", "2608.12435 2609.00092 2610.40751",
     "agent memory|agentic memory|long-term memory|recurrent memory|agent safety|LLM safety|memory for LLM"),
    ("具身智能", "2611.31002 2611.01560 2610.26765 2610.18867 2505.23757",
     "vision-language-action|robot manipulation|embodied agents|robot learning|dexterous manipulation"),
    ("世界模型", "2610.08791 2603.22193 2512.23328",
     "world models|physical reasoning|spatial reasoning|human-object interaction generation"),
    ("知识图谱", "2025.acl-long.907", "knowledge graph construction|knowledge graph reasoning|knowledge graphs for LLM"),
]
select = "id,title,doi,cited_by_count,publication_date,keywords,referenced_works"
end = today - dt.timedelta(days=1)


def collect(task):
    query, days = task
    since = today - dt.timedelta(days=days)
    search = " OR ".join('"' + term + '"' for term in query.split("|"))
    result = fetch(filter=f"primary_location.source.id:S4306400194,from_publication_date:{since},"
                   f"to_publication_date:{end},is_retracted:false,title.search:{search}",
                   select=select, sort="cited_by_count:desc", per_page=100)
    return result["results"]


def tokens(p):
    words = set(re.findall("[a-z0-9]+", p["title"].lower()))
    words -= set("the to of by is with on in via and for from how are a an at towards can using".split())
    return words | {k["display_name"].lower() for k in p["keywords"]}


def similarity(p, q, weights):
    a, b = p["terms"], q["terms"]
    lexical = sum(weights[k] for k in a & b) / max(1, sum(weights[k] for k in a | b))
    r, s = p["refs"], q["refs"]
    coupling = len(r & s) / math.sqrt(max(1, len(r)*len(s)))
    return .6*lexical + .4*coupling if r and s else lexical


def pack(p, g, mine):
    return dict(id=p["id"].split("/")[-1], title=p["title"], url=p["doi"] or p["id"],
                date=p["publication_date"], cites=p["cited_by_count"], group=g, mine=mine)


def build():
    bib = Path("_bibliography/papers.bib").read_text().lower()
    ids = {("10.18653/v1/" if "acl" in k else "10.48550/arxiv.")+k:g
           for g, (_, seeds, _) in enumerate(groups) for k in seeds.split() if k in bib}
    seeds = fetch(filter="doi:"+"|".join(ids), select=select, per_page=100)["results"]
    aliases = {"10.52202/085713-2557":"10.48550/arxiv.2505.23757",
               "10.1109/cvpr54509.2026.01490":"10.48550/arxiv.2603.22193"}
    own = {}
    for p in seeds:
        doi = p["doi"].split("doi.org/")[-1].lower()
        own[p["id"]] = ids[aliases.get(doi,doi)]
    docs = {p["id"]:p for p in seeds}
    candidates = {}
    with cf.ThreadPoolExecutor(max_workers=3) as pool:
        tasks = [(q,days) for _,_,q in groups for days in (30,90,180)]
        for i, papers in enumerate(pool.map(collect,tasks)):
            g = i // 3
            for p in papers:
                if p["id"] in own or not p["title"]:
                    continue
                docs[p["id"]] = p
                candidates.setdefault(p["id"], set()).add(g)
    counts = Counter()
    for p in docs.values():
        p["terms"], p["refs"] = tokens(p), set(p["referenced_works"])
        counts.update(p["terms"])
    weights = {k:1+math.log((1+len(docs))/(1+n)) for k,n in counts.items()}
    out = [pack(p,own[p["id"]],True) for p in seeds]
    seen = {re.sub(r"\W","",p["title"].lower()) for p in seeds}
    for key in sorted(candidates,key=lambda k:-docs[k]["cited_by_count"]):
        p = docs[key]
        title = re.sub(r"\W","",p["title"].lower())
        if title in seen:
            continue
        seen.add(title)
        choices = [(similarity(p,q,weights),q["id"]) for q in seeds if own[q["id"]] in candidates[key]]
        if not choices:
            continue
        score, anchor = max(choices)
        item = pack(p,own[anchor],False)
        item.update(anchor=anchor.split("/")[-1], score=round(score,4),
                    common=len(p["refs"] & docs[anchor]["refs"]))
        out.append(item)
    if len(own)!=len(ids) or len(set(own.values()))!=len(groups) or len(out)<100:
        raise ValueError("Missing records: "+str(set(ids)-{p["doi"].split("doi.org/")[-1] for p in seeds}))
    dump(ROOT/"universe.json",dict(updated=str(today),groups=[g[0] for g in groups],papers=out))


if __name__ == "__main__":
    build()
