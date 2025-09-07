// ---------------- Packrat engine for CRLF/PEG ----------------
function compileCRLF(ast){
  const rules = {};
  const ok = (v,p)=>({ok:true,value:v,pos:p});
  const fail = {ok:false};
  const pack = fn => { const memo=new Map(); return (s,p)=>{ if(memo.has(p)) return memo.get(p); const r=fn(s,p); memo.set(p,r); return r; }; };

  const toFn = n => {
    switch(n.kind){
      case 'nothing': return pack((s,p)=>ok([],p));
      case 'terminal': { const t=n.value; return pack((s,p)=>(p<s.length && s[p]===t)?ok(t,p+1):fail); }
      case 'range': { const {from,to}=n; return pack((s,p)=>(p<s.length && s[p]>=from && s[p]<=to)?ok(s[p],p+1):fail); }
      case 'rule': { const name=n.name; return pack((s,p)=>{ const f=rules[name]; if(!f) throw new Error('Unknown rule: '+name); return f(s,p); }); }
      case 'sequence': { const parts=(n.of||[]).map(toFn); return pack((s,p)=>{ let q=p, vals=[]; for(const f of parts){ const r=f(s,q); if(!r.ok) return fail; vals.push(r.value); q=r.pos; } return ok(vals,q); }); }
      case 'alternative': { const alts=(n.of||[]).map(toFn); return pack((s,p)=>{ for(const f of alts){ const r=f(s,p); if(r.ok) return r; } return fail; }); }
      case 'negation': { const nxt=toFn(n.next); return pack((s,p)=> nxt(s,p).ok ? fail : ok(null,p)); }
      case 'star': { const e=toFn(n.expr); return pack((s,p)=>{ let out=[],q=p,r; while((r=e(s,q)).ok){ out.push(r.value); q=r.pos; } return ok(out,q); }); }
      case 'plus': { const e=toFn(n.expr); return pack((s,p)=>{ const a=e(s,p); if(!a.ok) return fail; let out=[a.value],q=a.pos,r; while((r=e(s,q)).ok){ out.push(r.value); q=r.pos; } return ok(out,q); }); }
      case 'optional': { const e=toFn(n.expr); return pack((s,p)=>{ const r=e(s,p); return r.ok ? ok([r.value], r.pos) : ok([], p); }); }
      default: throw new Error('Unsupported node kind: '+n.kind);
    }
  };

  // forward fill
  for (const k of Object.keys(ast.rules||{})) rules[k]=()=>{ throw new Error('forward ref '+k); };
  for (const [k,v] of Object.entries(ast.rules||{})) rules[k]=toFn(v);

  return {
    rules: Object.keys(rules),
    parse(start,input){
      const src=[...input].map(ch=>ch.codePointAt(0));
      const entry = rules[start] || rules[Object.keys(rules)[0]];
      const r = entry(src,0);
      return {...r, length:src.length, input};
    }
  };
}

// ---------------- UI helpers ----------------
function safe(s){return s.replace(/[&<>]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[m]));}
function highlight(el,input,pos){ el.innerHTML=`<span class="consumed">${safe(input.slice(0,pos))||'∅'}</span><span class="remaining">${safe(input.slice(pos))}</span>`; }
function cpChar(n){ try{return String.fromCodePoint(n);}catch{return'?';} }
function renderTree(el,v){
  el.innerHTML=''; el.appendChild(r(v));
  function r(x){
    if (Array.isArray(x)){ const ul=document.createElement('ul'); for(const i of x){ const li=document.createElement('li'); li.appendChild(r(i)); ul.appendChild(li); } return ul; }
    if (x===null){ const s=document.createElement('span'); s.textContent='null'; s.style.color='#999'; return s; }
    if (typeof x==='number'){ const s=document.createElement('span'); s.innerHTML=`[${x}] <span style="color:#888">‘${safe(cpChar(x))}’</span>`; return s; }
    if (typeof x==='object'){ const d=document.createElement('details'); const sum=document.createElement('summary'); sum.textContent='{...}'; d.appendChild(sum);
      const ul=document.createElement('ul'); for(const [k,val] of Object.entries(x)){ const li=document.createElement('li'); li.innerHTML=`<span style="color:#9aa0a6">${k}:</span> `; li.appendChild(r(val)); ul.appendChild(li); } d.appendChild(ul); return d; }
    const s=document.createElement('span'); s.textContent=String(x); return s;
  }
}
function diffGoldenInto(goldenText, parsedText, outEl){
  const g = goldenText.split(/\r?\n/);
  const p = parsedText.split(/\r?\n/);
  const max = Math.max(g.length, p.length);
  let html='';
  for (let i=0;i<max;i++){
    const gl = g[i] ?? '';
    const pl = p[i] ?? '';
    const line = safe(gl);
    html += (gl===pl) ? (line + (i<max-1?'\n':'')) : (`<span class="diff-line">${line}</span>` + (i<max-1?'\n':''));
  }
  outEl.innerHTML = html;
}
function switchTab(name){
  document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active', t.dataset.tab===name));
  document.querySelectorAll('.pane').forEach(p=>p.classList.remove('active'));
  document.getElementById('pane-'+name).classList.add('active');
}
document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>switchTab(t.dataset.tab));

// ---------------- Examples (from PEG.md), trimmed to essentials ----------------
const JSON_CRLF = JSON.stringify({
  lang:"PEG",
  ast:{
    kind:"grammar",
    rules:{
      "JSON-text":{kind:"sequence",of:[{kind:"rule",name:"ws"},{kind:"rule",name:"value"},{kind:"rule",name:"ws"}]},
      value:{kind:"alternative",of:[{kind:"rule",name:"null"},{kind:"rule",name:"true"},{kind:"rule",name:"false"},{kind:"rule",name:"number"},{kind:"rule",name:"string"},{kind:"rule",name:"array"},{kind:"rule",name:"object"}]},
      ws:{kind:"star",expr:{kind:"alternative",of:[{kind:"terminal",value:32},{kind:"terminal",value:9},{kind:"terminal",value:13},{kind:"terminal",value:10}]}},
      null:{kind:"sequence",of:[110,117,108,108].map(v=>({kind:"terminal",value:v}))},
      true:{kind:"sequence",of:[116,114,117,101].map(v=>({kind:"terminal",value:v}))},
      false:{kind:"sequence",of:[102,97,108,115,101].map(v=>({kind:"terminal",value:v}))},
      number:{kind:"sequence",of:[
        {kind:"optional",expr:{kind:"rule",name:"minus"}},
        {kind:"rule",name:"int"},
        {kind:"optional",expr:{kind:"rule",name:"frac"}},
        {kind:"optional",expr:{kind:"rule",name:"exp"}}
      ]},
      minus:{kind:"terminal",value:45},
      int:{kind:"alternative",of:[
        {kind:"rule",name:"zero"},
        {kind:"sequence",of:[{kind:"rule",name:"digit1-9"},{kind:"star",expr:{kind:"rule",name:"DIGIT"}}]}
      ]},
      zero:{kind:"terminal",value:48},
      "digit1-9":{kind:"range",from:49,to:57},
      frac:{kind:"sequence",of:[{kind:"rule",name:"decimal-point"},{kind:"plus",expr:{kind:"rule",name:"DIGIT"}}]},
      "decimal-point":{kind:"terminal",value:46},
      exp:{kind:"sequence",of:[{kind:"rule",name:"e"},{kind:"optional",expr:{kind:"alternative",of:[{kind:"rule",name:"minus"},{kind:"rule",name:"plus"}]}},{kind:"plus",expr:{kind:"rule",name:"DIGIT"}}]},
      e:{kind:"alternative",of:[{kind:"terminal",value:101},{kind:"terminal",value:69}]},
      plus:{kind:"terminal",value:43},
      string:{kind:"sequence",of:[{kind:"rule",name:"quotation-mark"},{kind:"star",expr:{kind:"rule",name:"char"}},{kind:"rule",name:"quotation-mark"}]},
      char:{kind:"alternative",of:[
        {kind:"rule",name:"unescaped"},
        {kind:"sequence",of:[{kind:"rule",name:"escape"},{kind:"alternative",of:[
          {kind:"terminal",value:34},{kind:"terminal",value:92},{kind:"terminal",value:47},{kind:"terminal",value:98},{kind:"terminal",value:102},{kind:"terminal",value:110},{kind:"terminal",value:114},{kind:"terminal",value:116},
          {kind:"sequence",of:[{kind:"terminal",value:117},{kind:"rule",name:"HEXDIG"},{kind:"rule",name:"HEXDIG"},{kind:"rule",name:"HEXDIG"},{kind:"rule",name:"HEXDIG"}]}
        ]}]}
      ]},
      escape:{kind:"terminal",value:92},
      "quotation-mark":{kind:"terminal",value:34},
      unescaped:{kind:"alternative",of:[{kind:"range",from:32,to:33},{kind:"range",from:35,to:91},{kind:"range",from:93,to:1114111}]},
      array:{kind:"sequence",of:[
        {kind:"rule",name:"begin-array"},
        {kind:"optional",expr:{kind:"sequence",of:[{kind:"rule",name:"value"},{kind:"star",expr:{kind:"sequence",of:[{kind:"rule",name:"value-separator"},{kind:"rule",name:"value"}]}}]}},
        {kind:"rule",name:"end-array"}
      ]},
      "begin-array":{kind:"sequence",of:[{kind:"rule",name:"ws"},{kind:"terminal",value:91},{kind:"rule",name:"ws"}]},
      "value-separator":{kind:"sequence",of:[{kind:"rule",name:"ws"},{kind:"terminal",value:44},{kind:"rule",name:"ws"}]},
      "end-array":{kind:"sequence",of:[{kind:"rule",name:"ws"},{kind:"terminal",value:93},{kind:"rule",name:"ws"}]},
      object:{kind:"sequence",of:[
        {kind:"rule",name:"begin-object"},
        {kind:"optional",expr:{kind:"sequence",of:[{kind:"rule",name:"member"},{kind:"star",expr:{kind:"sequence",of:[{kind:"rule",name:"value-separator"},{kind:"rule",name:"member"}]}}]}},
        {kind:"rule",name:"end-object"}
      ]},
      "begin-object":{kind:"sequence",of:[{kind:"rule",name:"ws"},{kind:"terminal",value:123},{kind:"rule",name:"ws"}]},
      member:{kind:"sequence",of:[{kind:"rule",name:"string"},{kind:"rule",name:"name-separator"},{kind:"rule",name:"value"}]},
      "name-separator":{kind:"sequence",of:[{kind:"rule",name:"ws"},{kind:"terminal",value:58},{kind:"rule",name:"ws"}]},
      "end-object":{kind:"sequence",of:[{kind:"rule",name:"ws"},{kind:"terminal",value:125},{kind:"rule",name:"ws"}]},
      DIGIT:{kind:"range",from:48,to:57},
      HEXDIG:{kind:"alternative",of:[
        {kind:"rule",name:"DIGIT"},
        {kind:"terminal",value:65},{kind:"terminal",value:66},{kind:"terminal",value:67},{kind:"terminal",value:68},{kind:"terminal",value:69},{kind:"terminal",value:70},
        {kind:"terminal",value:97},{kind:"terminal",value:98},{kind:"terminal",value:99},{kind:"terminal",value:100},{kind:"terminal",value:101},{kind:"terminal",value:102}
      ]}
    }
  }
}, null, 2);

const CORE_CRLF = JSON.stringify({
  lang:"PEG",
  ast:{kind:"grammar",rules:{
    ALPHA:{kind:"alternative",of:[{kind:"range",from:65,to:90},{kind:"range",from:97,to:122}]},
    BIT:{kind:"alternative",of:[{kind:"terminal",value:48},{kind:"terminal",value:49}]},
    CHAR:{kind:"range",from:1,to:127},
    CR:{kind:"terminal",value:13},
    CRLF:{kind:"sequence",of:[{kind:"rule",name:"CR"},{kind:"rule",name:"LF"}]},
    CTL:{kind:"alternative",of:[{kind:"range",from:0,to:31},{kind:"terminal",value:127}]},
    DIGIT:{kind:"range",from:48,to:57},
    DQUOTE:{kind:"terminal",value:34},
    HEXDIG:{kind:"alternative",of:[
      {kind:"rule",name:"DIGIT"},
      {kind:"terminal",value:65},{kind:"terminal",value:97},
      {kind:"terminal",value:66},{kind:"terminal",value:98},
      {kind:"terminal",value:67},{kind:"terminal",value:99},
      {kind:"terminal",value:68},{kind:"terminal",value:100},
      {kind:"terminal",value:69},{kind:"terminal",value:101},
      {kind:"terminal",value:70},{kind:"terminal",value:102}
    ]},
    HTAB:{kind:"terminal",value:9},
    LF:{kind:"terminal",value:10},
    LWSP:{kind:"star",expr:{kind:"alternative",of:[{kind:"rule",name:"WSP"},{kind:"sequence",of:[{kind:"rule",name:"CRLF"},{kind:"rule",name:"WSP"}]}]}},
    OCTET:{kind:"range",from:0,to:255},
    SP:{kind:"terminal",value:32},
    VCHAR:{kind:"range",from:33,to:126},
    WSP:{kind:"alternative",of:[{kind:"rule",name:"SP"},{kind:"rule",name:"HTAB"}]}
  }}
}, null, 2);

const ABNF_AST_ONLY = JSON.stringify(JSON.parse(`{
  "lang":"PEG",
  "ast":{"kind":"grammar","rules":{
    "rulelist":{"kind":"plus","expr":{"kind":"alternative","of":[
      {"kind":"rule","name":"rule"},
      {"kind":"sequence","of":[{"kind":"star","expr":{"kind":"rule","name":"c-wsp"}},{"kind":"rule","name":"c-nl"}]}
    ]}}},
    "rule":{"kind":"sequence","of":[
      {"kind":"rule","name":"rulename"},
      {"kind":"rule","name":"defined-as"},
      {"kind":"rule","name":"elements"},
      {"kind":"rule","name":"c-nl"}
    ]}},
    "rulename":{"kind":"sequence","of":[
      {"kind":"rule","name":"ALPHA"},
      {"kind":"star","expr":{"kind":"alternative","of":[{"kind":"rule","name":"ALPHA"},{"kind":"rule","name":"DIGIT"},{"kind":"terminal","value":45}]}}
    ]}},
    "defined-as":{"kind":"sequence","of":[
      {"kind":"star","expr":{"kind":"rule","name":"c-wsp"}},
      {"kind":"terminal","value":61},
      {"kind":"optional","expr":{"kind":"terminal","value":47}},
      {"kind":"star","expr":{"kind":"rule","name":"c-wsp"}}
    ]}},
    "elements":{"kind":"sequence","of":[
      {"kind":"rule","name":"alternation"},
      {"kind":"star","expr":{"kind":"rule","name":"c-wsp"}}
    ]}},
    "c-wsp":{"kind":"alternative","of":[
      {"kind":"rule","name":"WSP"},
      {"kind":"sequence","of":[{"kind":"rule","name":"c-nl"},{"kind":"rule","name":"WSP"}]}
    ]}},
    "c-nl":{"kind":"alternative","of":[{"kind":"rule","name":"comment"},{"kind":"rule","name":"CRLF"}]},
    "comment":{"kind":"sequence","of":[
      {"kind":"terminal","value":59},
      {"kind":"star","expr":{"kind":"alternative","of":[{"kind":"rule","name":"WSP"},{"kind":"rule","name":"VCHAR"}]}},
      {"kind":"rule","name":"CRLF"}
    ]}},
    "alternation":{"kind":"sequence","of":[
      {"kind":"rule","name":"concatenation"},
      {"kind":"star","expr":{"kind":"sequence","of":[
        {"kind":"star","expr":{"kind":"rule","name":"c-wsp"}},
        {"kind":"terminal","value":47},
        {"kind":"star","expr":{"kind":"rule","name":"c-wsp"}},
        {"kind":"rule","name":"concatenation"}
      ]}}
    ]}},
    "concatenation":{"kind":"sequence","of":[
      {"kind":"rule","name":"repetition"},
      {"kind":"star","expr":{"kind":"sequence","of":[
        {"kind":"plus","expr":{"kind":"rule","name":"c-wsp"}},
        {"kind":"rule","name":"repetition"}
      ]}}
    ]}},
    "repetition":{"kind":"sequence","of":[
      {"kind":"optional","expr":{"kind":"rule","name":"repeat"}},
      {"kind":"rule","name":"element"}
    ]}},
    "repeat":{"kind":"alternative","of":[
      {"kind":"plus","expr":{"kind":"rule","name":"DIGIT"}},
      {"kind":"sequence","of":[
        {"kind":"star","expr":{"kind":"rule","name":"DIGIT"}},
        {"kind":"terminal","value":42},
        {"kind":"star","expr":{"kind":"rule","name":"DIGIT"}}
      ]}
    ]}},
    "element":{"kind":"alternative","of":[
      {"kind":"rule","name":"rulename"},
      {"kind":"rule","name":"group"},
      {"kind":"rule","name":"option"},
      {"kind":"rule","name":"char-val"},
      {"kind":"rule","name":"num-val"},
      {"kind":"rule","name":"prose-val"}
    ]}},
    "group":{"kind":"sequence","of":[
      {"kind":"terminal","value":40},
      {"kind":"star","expr":{"kind":"rule","name":"c-wsp"}},
      {"kind":"rule","name":"alternation"},
      {"kind":"star","expr":{"kind":"rule","name":"c-wsp"}},
      {"kind":"terminal","value":41}
    ]}},
    "option":{"kind":"sequence","of":[
      {"kind":"terminal","value":91},
      {"kind":"star","expr":{"kind":"rule","name":"c-wsp"}},
      {"kind":"rule","name":"alternation"},
      {"kind":"star","expr":{"kind":"rule","name":"c-wsp"}},
      {"kind":"terminal","value":93}
    ]}},
    "char-val":{"kind":"sequence","of":[
      {"kind":"rule","name":"DQUOTE"},
      {"kind":"star","expr":{"kind":"alternative","of":[{"kind":"range","from":32,"to":33},{"kind":"range","from":35,"to":126}]}},
      {"kind":"rule","name":"DQUOTE"}
    ]}},
    "num-val":{"kind":"sequence","of":[
      {"kind":"terminal","value":37},
      {"kind":"alternative","of":[{"kind":"rule","name":"bin-val"},{"kind":"rule","name":"dec-val"},{"kind":"rule","name":"hex-val"}]}
    ]}},
    "bin-val":{"kind":"sequence","of":[
      {"kind":"alternative","of":[{"kind":"terminal","value":98},{"kind":"terminal","value":66}]},
      {"kind":"plus","expr":{"kind":"rule","name":"BIT"}},
      {"kind":"optional","expr":{"kind":"alternative","of":[
        {"kind":"plus","expr":{"kind":"sequence","of":[{"kind":"terminal","value":46},{"kind":"plus","expr":{"kind":"rule","name":"BIT"}}]}},
        {"kind":"sequence","of":[{"kind":"terminal","value":45},{"kind":"plus","expr":{"kind":"rule","name":"BIT"}}]}
      ]}}
    ]}},
    "dec-val":{"kind":"sequence","of":[
      {"kind":"alternative","of":[{"kind":"terminal","value":100},{"kind":"terminal","value":68}]},
      {"kind":"plus","expr":{"kind":"rule","name":"DIGIT"}},
      {"kind":"optional","expr":{"kind":"alternative","of":[
        {"kind":"plus","expr":{"kind":"sequence","of":[{"kind":"terminal","value":46},{"kind":"plus","expr":{"kind":"rule","name":"DIGIT"}}]}},
        {"kind":"sequence","of":[{"kind":"terminal","value":45},{"kind":"plus","expr":{"kind":"rule","name":"DIGIT"}}]}
      ]}}
    ]}},
    "hex-val":{"kind":"sequence","of":[
      {"kind":"alternative","of":[{"kind":"terminal","value":120},{"kind":"terminal","value":88}]},
      {"kind":"plus","expr":{"kind":"rule","name":"HEXDIG"}},
      {"kind":"optional","expr":{"kind":"alternative","of":[
        {"kind":"plus","expr":{"kind":"sequence","of":[{"kind":"terminal","value":46},{"kind":"plus","expr":{"kind":"rule","name":"HEXDIG"}}]}},
        {"kind":"sequence","of":[{"kind":"terminal","value":45},{"kind":"plus","expr":{"kind":"rule","name":"HEXDIG"}}]}
      ]}}
    ]}},
    "prose-val":{"kind":"sequence","of":[
      {"kind":"terminal","value":60},
      {"kind":"star","expr":{"kind":"alternative","of":[{"kind":"range","from":32,"to":61},{"kind":"range","from":63,"to":126}]}},
      {"kind":"terminal","value":62}
    ]}}
  }}
}`).ast, null, 2);

// Merge ABNF with CORE so rule references resolve
function mergeGrammarAsts(astA, astB){
  return { kind:"grammar", rules: Object.assign({}, astA.rules||{}, astB.rules||{}) };
}

// Registry of examples
const EXAMPLES = {
  "JSON.peg": {
    grammar: () => JSON_CRLF,
    input: () => JSON_CRLF,          // parse the CRLF JSON text itself
    goldenText: () => JSON_CRLF,     // expect identical text (structure may differ)
    normalizeParsed(v){ return Array.isArray(v)&&v.length===3 ? v[1] : v; } // JSON-text -> take middle (value)
  },
  "ABNF.peg": {
    grammar: () => {
      const abnfAst = JSON.parse(ABNF_AST_ONLY);
      const coreObj = JSON.parse(CORE_CRLF);
      const merged = mergeGrammarAsts(abnfAst, coreObj.ast);
      return JSON.stringify({lang:"PEG", ast: merged}, null, 2);
    },
    input: () => `rulelist       =  1*( rule / (*c-wsp c-nl) )
rule           =  rulename defined-as elements c-nl
rulename       =  ALPHA *(ALPHA / DIGIT / "-")
defined-as     =  *c-wsp ("=" / "=/") *c-wsp
elements       =  alternation *c-wsp
c-wsp          =  WSP / (c-nl WSP)
c-nl           =  comment / CRLF
comment        =  ";" *(WSP / VCHAR) CRLF
alternation    =  concatenation
               *(*c-wsp "/" *c-wsp concatenation)
concatenation  =  repetition *(1*c-wsp repetition)
repetition     =  [repeat] element
repeat         =  1*DIGIT / (*DIGIT "*" *DIGIT)
element        =  rulename / group / option /
               char-val / num-val / prose-val
group          =  "(" *c-wsp alternation *c-wsp ")"
option         =  "[" *c-wsp alternation *c-wsp "]"
char-val       =  DQUOTE *(%x20-21 / %x23-7E) DQUOTE
num-val        =  "%" (bin-val / dec-val / hex-val)
bin-val        =  "b" 1*BIT
               [ 1*("." 1*BIT) / ("-" 1*BIT) ]
dec-val        =  "d" 1*DIGIT
               [ 1*("." 1*DIGIT) / ("-" 1*DIGIT) ]
hex-val        =  "x" 1*HEXDIG
               [ 1*("." 1*HEXDIG) / ("-" 1*HEXDIG) ]
prose-val      =  "<" *(%x20-3D / %x3F-7E) ">"`,
    goldenText: () => ABNF_AST_ONLY, // canonical AST (without core merged)
    normalizeParsed(v){ return v; }
  },
  "core.peg": {
    grammar: () => CORE_CRLF,
    input: () => "A",
    goldenText: () => "65",
    normalizeParsed(v){ return typeof v==='number'? v : v; }
  }
};

// Populate selector
const sel = document.getElementById('examples');
for (const k of Object.keys(EXAMPLES)) {
  const o=document.createElement('option'); o.value=k; o.textContent=k; sel.appendChild(o);
}
function loadExample(name){
  const ex = EXAMPLES[name];
  document.getElementById('taGrammar').value = ex.grammar();
  document.getElementById('taInput').value = ex.input();
  document.getElementById('goldenDiff').textContent = '';
  switchTab('input');
}
sel.onchange = ()=>loadExample(sel.value);
sel.value = "JSON.peg"; sel.onchange();

// Parse + compare
document.getElementById('btnParse').onclick = () => {
  const grammarTxt = document.getElementById('taGrammar').value;
  let ast;
  try {
    const root = JSON.parse(grammarTxt);
    ast = (root.lang==='PEG' && root.ast) ? root.ast : root;
  } catch (e) {
    switchTab('parsed');
    document.getElementById('status').innerHTML = '<span class="status fail">Bad Grammar JSON</span> <span class="chip">'+e.message+'</span>';
    return;
  }

  let comp;
  try { comp = compileCRLF(ast); }
  catch(e){
    switchTab('parsed');
    document.getElementById('status').innerHTML = '<span class="status fail">Compile error</span> <span class="chip">'+e.message+'</span>';
    return;
  }

  const startRule = comp.rules[0];
  const res = comp.parse(startRule, document.getElementById('taInput').value);

  switchTab('parsed');
  const st=document.getElementById('status');
  if (res.ok && res.pos===res.length) st.innerHTML = '<span class="status ok">✔ Full match</span> <span class="chip">start: '+safe(startRule)+'</span>';
  else if (res.ok) st.innerHTML = '<span class="status fail">Partial match</span> <span class="chip">pos '+res.pos+' / '+res.length+'</span>';
  else st.innerHTML = '<span class="status fail">No match</span>';

  highlight(document.getElementById('highlight'), res.input, res.ok?res.pos:0);

  const ex = EXAMPLES[sel.value];
  const normalized = ex.normalizeParsed(res.ok?res.value:'(no value)');
  renderTree(document.getElementById('tree'), normalized);
  document.getElementById('raw').textContent = JSON.stringify(res, null, 2);

  // Golden diff (Golden vs Parsed)
  const parsedText = (typeof normalized === 'string' || typeof normalized === 'number')
    ? String(normalized)
    : JSON.stringify(normalized, null, 2);
  const goldenText = ex.goldenText();
  switchTab('golden');
  diffGoldenInto(goldenText, parsedText, document.getElementById('goldenDiff'));
};