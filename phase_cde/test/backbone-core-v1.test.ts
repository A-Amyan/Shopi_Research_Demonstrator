import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import {VERSION,decodeProposal,canonical,decimal,type Action,type Op,type Span,type StoreProfile} from '../src/backbone-core-v1/contracts.ts';
import {Registry,COMMON} from '../src/backbone-core-v1/outdoor.ts';
import {SessionCore,type Bound,type State,type TurnContext} from '../src/backbone-core-v1/core.ts';
import {prove,rankTestCandidates,explainTestProofs,sourceHash,type Candidate,type Source} from '../src/backbone-core-v1/evidence.ts';
import {prepareLuna,decodeLuna,OfflineLunaFixture,LUNA} from '../src/backbone-core-v1/luna.ts';

const profile:StoreProfile={tenantId:'synthetic-tenant-a',generation:2,packIds:['outdoor'],currency:'EUR'};
const registry=new Registry(),now=1000000;
let unexpectedEgress=0,expectedProbe=false;
const deny=()=>{if(!expectedProbe)unexpectedEgress++;throw Error('EGRESS_FORBIDDEN_IN_CORE_TESTS');};
const originals={fetch:globalThis.fetch,httpRequest:http.request,httpGet:http.get,httpsRequest:https.request,httpsGet:https.get,socketConnect:net.Socket.prototype.connect,tlsConnect:tls.connect};
globalThis.fetch=async()=>deny();http.request=deny as typeof http.request;http.get=deny as typeof http.get;
https.request=deny as typeof https.request;https.get=deny as typeof https.get;net.Socket.prototype.connect=deny as typeof net.Socket.prototype.connect;tls.connect=deny as typeof tls.connect;
after(()=>{
  globalThis.fetch=originals.fetch;http.request=originals.httpRequest;http.get=originals.httpGet;https.request=originals.httpsRequest;https.get=originals.httpsGet;net.Socket.prototype.connect=originals.socketConnect;tls.connect=originals.tlsConnect;
  assert.equal(unexpectedEgress,0,'A test attempted network access');
});
const quoted=(text:string,quote:string,last=false):Span=>{const start=last?text.lastIndexOf(quote):text.indexOf(quote);assert(start>=0,quote);return {start,end:start+quote.length,quote};};
function action(text:string,kind:Action['kind'],field:string|null=null,parts:{op?:Op;opQuote?:string;value?:string;unit?:string;fieldQuote?:string;evidence?:string}={}):Action{
  const evidence=quoted(text,parts.evidence??text);
  const child=(quote:string,last=false)=>{const s=quoted(evidence.quote,quote,last);return {...s,start:s.start+evidence.start,end:s.end+evidence.start};};
  return {kind,field,operator:parts.op??null,fieldSpan:field?child(parts.fieldQuote??registry.resolve(profile,field).labelDe):null,
    operatorSpan:parts.op?child(parts.opQuote!):null,valueSpan:parts.value?child(parts.value,true):null,unitSpan:parts.unit?child(parts.unit,true):null,evidence};
}
const packet=(actions:Action[],unresolved:string[]=[])=>JSON.stringify({version:VERSION,actions,unresolved});
const core=()=>new SessionCore(profile,'session-a');
const ctx=(s:SessionCore,id:string):TurnContext=>({tenantId:profile.tenantId,generation:profile.generation,sessionId:'session-a',expectedRevision:s.snapshot().revision,messageId:id});
const turn=(s:SessionCore,id:string,text:string,a:Action[],unresolved:string[]=[])=>s.apply(text,packet(a,unresolved),ctx(s,id));
const weight=(s:SessionCore,id='weight')=>{const t='Produktgewicht unter 900 g';return turn(s,id,t,[action(t,'ADD_CONSTRAINT','product_weight',{op:'lt',opQuote:'unter',value:'900',unit:'g'})]);};
const price=(s:SessionCore)=>{const t='Preis höchstens 20 EUR';return turn(s,'price',t,[action(t,'ADD_CONSTRAINT','price',{op:'lte',opQuote:'höchstens',value:'20',unit:'EUR'})]);};
function candidate(id='v1',value='800',unit='g'):Candidate {
  const values={product_weight:{value,unit},price:{value:'10',unit:'EUR'}};
  const source:Source={id:'source-'+id,tenantId:profile.tenantId,generation:2,productId:'p1',variantId:id,revision:'r1',active:true,observedAt:now-1,expiresAt:now+100,market:'DE',currency:'EUR',kind:'SYNTHETIC_TEST_ONLY',values,hash:sourceHash(values)};
  return {tenantId:profile.tenantId,generation:2,productId:'p1',variantId:id,category:'tents',market:'DE',currency:'EUR',buyerEligible:true,available:true,contextExpiresAt:now+100,sourceHeads:{[source.id]:'r1'},sources:[source]};
}
function bound(field:string,op:Op,value:string,unit:string):Bound{return {field,operator:op,value,unit,canonical:canonical(registry.resolve(profile,field),value,unit,profile).toString(),origins:[]};}

test('test harness blocks fetch, HTTP, HTTPS, TCP and TLS before any network operation',async()=>{
  expectedProbe=true;
  try{
    await assert.rejects(fetch('https://example.invalid'),/EGRESS_FORBIDDEN/);
    assert.throws(()=>http.request('http://example.invalid'),/EGRESS_FORBIDDEN/);
    assert.throws(()=>https.get('https://example.invalid'),/EGRESS_FORBIDDEN/);
    assert.throws(()=>new net.Socket().connect(80,'example.invalid'),/EGRESS_FORBIDDEN/);
    assert.throws(()=>tls.connect(443,'example.invalid'),/EGRESS_FORBIDDEN/);
  }finally{expectedProbe=false;}
});

test('registry can extend a new domain without changing common or outdoor semantics',()=>{
  const custom={id:'electronics',version:'1.0.0',categories:['chargers'],fields:[{id:'wattage',dimension:'scalar' as const,labelDe:'Leistung',aliases:['Leistung'],units:{W:1n},categories:['chargers']}]};
  const r=new Registry([COMMON,custom]);assert.equal(r.resolve({...profile,packIds:['electronics']},'wattage').units.W,1n);
  assert.throws(()=>r.resolve({...profile,packIds:['electronics']},'product_weight'),/FIELD_NOT_SUPPORTED/);
  const exposed=registry.resolve(profile,'product_weight');(exposed.aliases as string[]).push('fake');
  assert.throws(()=>registry.resolve(profile,'product_weight','fake'),/FIELD_SOURCE_MISMATCH/);
});
test('pack collisions, uninstalled packs, duplicate profiles and invalid generations fail closed',()=>{
  assert.throws(()=>new Registry([COMMON,COMMON]),/DUPLICATE/);
  assert.throws(()=>registry.fields({...profile,packIds:['unknown']}),/PACK_NOT_INSTALLED/);
  assert.throws(()=>registry.fields({...profile,packIds:['outdoor','outdoor']}),/PROFILE_INVALID/);
  assert.throws(()=>registry.fields({...profile,generation:0}),/PROFILE_INVALID/);
  const collision={...COMMON,id:'collision'};assert.throws(()=>new Registry([COMMON,collision]).fields({...profile,packIds:['collision']}),/FIELD_COLLISION/);
});
test('read is not a hard constraint and MORE preserves state',()=>{
  const s=core();weight(s);const before=s.snapshot().accepted;
  const t='Lies das Produktgewicht';assert.equal(turn(s,'read',t,[action(t,'READ','product_weight')]).decision,'READY_FOR_EVIDENCE_CHECK');
  assert.deepEqual(s.snapshot().accepted,before);
  turn(s,'more','Weitere Optionen',[action('Weitere Optionen','MORE')]);assert.deepEqual(s.snapshot().accepted,before);
});
test('incomplete replacement survives a price question and completes atomically',()=>{
  const s=core();weight(s);price(s);
  const t='Ersetze die Grenzen für Produktgewicht durch höchstens';
  const r=turn(s,'replace',t,[action(t,'REPLACE_CONSTRAINT','product_weight',{op:'lte',opQuote:'höchstens'})]);
  assert.equal(r.decision,'NEEDS_CLARIFICATION');assert.equal(s.snapshot().accepted[0].value,'900');
  assert.equal(s.snapshot().pending[0].mode,'replace');assert.equal(rankTestCandidates(s.snapshot(),[candidate()],profile,'DE',now).length,0);
  turn(s,'side','Lies den Preis',[action('Lies den Preis','READ','price')]);assert.equal(s.snapshot().pending.length,1);
  const answer='1100 g';assert.equal(turn(s,'complete',answer,[action(answer,'COMPLETE_PENDING',null,{value:'1100',unit:'g'})]).decision,'READY_FOR_EVIDENCE_CHECK');
  assert.equal(s.snapshot().pending.length,0);assert.equal(s.snapshot().accepted.find(b=>b.field==='product_weight')!.value,'1100');assert.equal(s.snapshot().accepted.find(b=>b.field==='price')!.value,'20');
  assert.equal(s.snapshot().accepted.find(b=>b.field==='product_weight')!.origins.length,2);
});
test('multiple unresolved numeric references do not guess a field or mutate state',()=>{
  const s=core();
  for(const [id,t,field] of [['a','Produktgewicht höchstens','product_weight'],['b','Volumen mindestens','volume']] as const){turn(s,id,t,[action(t,'ADD_CONSTRAINT',field,{op:id==='a'?'lte':'gte',opQuote:id==='a'?'höchstens':'mindestens'})]);}
  const before=s.snapshot(),t='900 g';const result=turn(s,'c',t,[action(t,'COMPLETE_PENDING',null,{value:'900',unit:'g'})]);
  assert.equal(result.reason,'PENDING_REFERENCE_NOT_UNIQUE');assert.deepEqual(s.snapshot(),before);
});
test('conflict is retained, side reads cannot clear it, explicit replacement resolves only its field',()=>{
  const s=core();weight(s);price(s);const t='Produktgewicht mindestens 950 g';
  assert.equal(turn(s,'conflict',t,[action(t,'ADD_CONSTRAINT','product_weight',{op:'gte',opQuote:'mindestens',value:'950',unit:'g'})]).decision,'NEEDS_CLARIFICATION');
  assert.equal(s.snapshot().accepted[0].value,'900');assert.equal(s.snapshot().conflicts[0].proposed.value,'950');
  turn(s,'read','Preis',[action('Preis','READ','price')]);assert.equal(s.snapshot().conflicts.length,1);
  const replacement='Ersetze Produktgewicht durch höchstens 1200 g';turn(s,'replace',replacement,[action(replacement,'REPLACE_CONSTRAINT','product_weight',{op:'lte',opQuote:'höchstens',value:'1200',unit:'g'})]);
  assert.equal(s.snapshot().conflicts.length,0);assert.equal(s.snapshot().accepted.length,2);
});
test('a missing unit remains pending and later source unit completes it',()=>{
  const s=core(),t='Produktgewicht höchstens 900';turn(s,'a',t,[action(t,'ADD_CONSTRAINT','product_weight',{op:'lte',opQuote:'höchstens',value:'900'})]);
  assert.equal(s.snapshot().accepted.length,0);assert.equal(s.snapshot().pending[0].unit,null);
  turn(s,'b','g',[action('g','COMPLETE_PENDING',null,{unit:'g'})]);assert.equal(s.snapshot().accepted[0].canonical,'900000000');
});
test('completion cannot silently change an already specified direction',()=>{
  const s=core(),t='Produktgewicht höchstens';turn(s,'a',t,[action(t,'ADD_CONSTRAINT','product_weight',{op:'lte',opQuote:'höchstens'})]);
  const before=s.snapshot(),answer='mindestens 900 g';assert.equal(turn(s,'b',answer,[action(answer,'COMPLETE_PENDING',null,{op:'gte',opQuote:'mindestens',value:'900',unit:'g'})]).reason,'PENDING_PART_CONFLICT');assert.deepEqual(s.snapshot(),before);
});
test('all actions roll back if a later action fails; candidate-stage traces remain visible',()=>{
  const s=core(),t='Produktgewicht unter 900 g; Preis höchstens 2 kg';
  const result=turn(s,'a',t,[action(t,'ADD_CONSTRAINT','product_weight',{op:'lt',opQuote:'unter',value:'900',unit:'g',evidence:'Produktgewicht unter 900 g'}),action(t,'ADD_CONSTRAINT','price',{op:'lte',opQuote:'höchstens',value:'2',unit:'kg',evidence:'Preis höchstens 2 kg'})]);
  assert.equal(result.reason,'UNIT_UNSUPPORTED');assert.equal(s.snapshot().revision,0);assert.equal(s.snapshot().accepted.length,0);
  assert(result.trace.some(e=>e.after.accepted.length===1));assert.equal(result.trace.at(-1)!.stage,'rollback');assert.equal(result.trace.at(-1)!.after.accepted.length,0);
});
for(const mutate of [
  (a:Action)=>{a.evidence.quote='invented';},
  (a:Action)=>{a.valueSpan!.start=-1;},
  (a:Action)=>{a.field='packed_weight';},
  (a:Action)=>{a.operator='gte';},
  (a:Action)=>{a.unitSpan={start:0,end:1,quote:'P'};},
])test('source-bound proposal rejects a tampered component '+mutate.toString(),()=>{
  const s=core(),t='Produktgewicht unter 900 g',a=action(t,'ADD_CONSTRAINT','product_weight',{op:'lt',opQuote:'unter',value:'900',unit:'g'});mutate(a);assert.equal(turn(s,'bad',t,[a]).status,'REJECTED');assert.equal(s.snapshot().accepted.length,0);
});
test('unknown schema fields, duplicate actions, empty packets and injected numeric READ are rejected',()=>{
  const t='Produktgewicht',a=action(t,'READ','product_weight');
  for(const raw of ['{}',JSON.stringify({version:VERSION,actions:[a],unresolved:[],extra:1}),packet([a,a]),packet([])])assert.throws(()=>decodeProposal(raw,t));
  const text='Produktgewicht unter 1 kg';const read=action(text,'READ','product_weight',{op:'lt',opQuote:'unter',value:'1',unit:'kg'});assert.throws(()=>decodeProposal(packet([read]),text),/NON_CONSTRAINT_PARTS/);
});
test('reset is explicit, separate, generation-preserving and cannot erase from a negated command',()=>{
  const s=core();weight(s);const before=s.snapshot();
  for(const t of ['Produktgewicht','Nicht zurücksetzen'])assert.equal(turn(s,'bad-'+t,t,[action(t,'RESET')]).status,'REJECTED');
  assert.deepEqual(s.snapshot(),before);
  const t='Vergiss die Suche';assert.equal(turn(s,'reset',t,[action(t,'RESET')]).status,'APPLIED');assert.equal(s.snapshot().accepted.length,0);assert.equal(s.snapshot().searchEpoch,1);
  assert.throws(()=>decodeProposal(packet([action(t,'RESET'),action(t,'MORE')]),t),/RESET_MUST_BE_SEPARATE/);
});
test('tenant, install generation and session mismatches expose no state; stale update cannot overwrite',()=>{
  const s=core();weight(s);const t='Preis',raw=packet([action(t,'READ','price')]);
  for(const patch of [{tenantId:'other'},{generation:1},{sessionId:'other'}]){const r=s.apply(t,raw,{...ctx(s,'read'),...patch});assert.equal(r.reason,'CONTEXT_MISMATCH');assert.equal(r.state,null);assert.deepEqual(r.trace,[]);}
  assert.equal(s.apply(t,raw,{...ctx(s,'old'),expectedRevision:0}).reason,'STALE_REVISION');assert.equal(s.snapshot().accepted.length,1);
});
test('idempotent message replay does not mutate revision; changed content under same ID is rejected',()=>{
  const s=core(),t='Preis',raw=packet([action(t,'READ','price')]),c=ctx(s,'id');s.apply(t,raw,c);
  assert.equal(s.apply(t,raw,c).status,'REPLAYED');assert.equal(s.snapshot().revision,1);
  assert.equal(s.apply('Preis ',raw,c).reason,'MESSAGE_ID_REUSED');
  const copy=s.snapshot();copy.accepted.push(bound('price','lte','999','EUR'));assert.equal(s.snapshot().accepted.length,0);
});
test('replay after a newer turn returns current revision rather than an obsolete state',()=>{
  const s=core(),t='Preis',raw=packet([action(t,'READ','price')]),c=ctx(s,'old');s.apply(t,raw,c);weight(s);
  const replay=s.apply(t,raw,c);assert.equal(replay.state!.revision,2);assert.equal(replay.state!.accepted.length,1);assert.equal(replay.trace[0].stage,'replay');
});
test('state ownership is checked before ranking or preparing another tenant context',()=>{
  const s=core();price(s);const other={...profile,tenantId:'synthetic-tenant-b'},state=s.snapshot(),c=candidate();c.tenantId=other.tenantId;c.sources[0].tenantId=other.tenantId;
  assert.deepEqual(rankTestCandidates(state,[c],other,'DE',now),[]);
  assert.throws(()=>prepareLuna('Preis',{...ctx(s,'x'),tenantId:other.tenantId},state,other,'development'),/CONTEXT_MISMATCH/);
  assert.deepEqual(rankTestCandidates({...state,generation:1},[candidate()],profile,'DE',now),[]);
});
test('state and idempotency storage have hard bounds without silent truncation',()=>{
  const s=core();for(let i=1;i<=48;i++){const value=String(i),t=`Preis höchstens ${value} EUR`;assert.equal(turn(s,'b'+i,t,[action(t,'ADD_CONSTRAINT','price',{op:'lte',opQuote:'höchstens',value,unit:'EUR'})]).status,'APPLIED');}
  const before=s.snapshot(),t='Preis höchstens 49 EUR';assert.equal(turn(s,'over',t,[action(t,'ADD_CONSTRAINT','price',{op:'lte',opQuote:'höchstens',value:'49',unit:'EUR'})]).reason,'STATE_BOUND');assert.deepEqual(s.snapshot(),before);
  const reads=core();for(let i=0;i<512;i++)assert.equal(turn(reads,'r'+i,'Preis',[action('Preis','READ','price')]).status,'APPLIED');
  assert.equal(turn(reads,'over','Preis',[action('Preis','READ','price')]).reason,'SESSION_CAPACITY');assert.equal(reads.snapshot().revision,512);
});
test('unresolved coverage remains blocked across unrelated reads',()=>{
  const s=core();turn(s,'a','Vielleicht',[],['Bedeutung unklar']);turn(s,'b','Preis',[action('Preis','READ','price')]);
  assert.equal(s.snapshot().unresolved.length,1);assert.equal(rankTestCandidates(s.snapshot(),[candidate()],profile,'DE',now).length,0);
});

const measured=[['0,9','kg',900000000n],['900','g',900000000n],['1.001','kg',1001000000n],['1000','g',1000000000n],['1.000001','kg',1000001000n]] as const;
for(const [value,unit,micrograms] of measured)for(const op of ['lt','lte','eq','gte','gt'] as const)test(`exact cross-unit comparison ${value}${unit} ${op} 1000g`,()=>{
  const expected={lt:micrograms<1000000000n,lte:micrograms<=1000000000n,eq:micrograms===1000000000n,gte:micrograms>=1000000000n,gt:micrograms>1000000000n}[op];
  assert.equal(prove(candidate('v1',value,unit),[bound('product_weight',op,'1000','g')],profile,'DE',now)[0].state,expected?'SATISFIED':'VIOLATED');
});
test('signed temperature, litres, decimal comma and exact money stay separate from weight and count',()=>{
  assert.equal(canonical(registry.resolve(profile,'comfort_temperature'),'-5,2','°C',profile),-5200000n);
  assert.equal(canonical(registry.resolve(profile,'volume'),'1,25','l',profile),1250000000n);
  assert.equal(canonical(registry.resolve(profile,'price'),'12.34','EUR',profile),12340000n);
  assert.throws(()=>canonical(registry.resolve(profile,'price'),'12.34','USD',profile),/CURRENCY_MISMATCH/);
  assert.throws(()=>canonical(registry.resolve(profile,'capacity'),'2.5','person',profile),/INTEGER_REQUIRED/);
  assert.throws(()=>canonical(registry.resolve(profile,'product_weight'),'-1','g',profile),/NEGATIVE_VALUE/);
  for(const n of ['NaN','1e3','1.0000001','2 000','Infinity'])assert.throws(()=>decimal(n),/DECIMAL_UNSUPPORTED/);
});
test('strict versus inclusive bounds conflict at equality',()=>{
  for(const [first,second,conflict] of [['lt','gte',true],['lte','gte',false],['eq','gt',true]] as const){
    const s=core(),firstQuote=first==='lt'?'unter':first==='lte'?'höchstens':'genau',secondQuote=second==='gte'?'mindestens':'über';
    const a=`Produktgewicht ${firstQuote} 900 g`,b=`Produktgewicht ${secondQuote} 900 g`;
    turn(s,'a',a,[action(a,'ADD_CONSTRAINT','product_weight',{op:first,opQuote:firstQuote,value:'900',unit:'g'})]);
    const r=turn(s,'b',b,[action(b,'ADD_CONSTRAINT','product_weight',{op:second,opQuote:secondQuote,value:'900',unit:'g'})]);assert.equal(r.decision,conflict?'NEEDS_CLARIFICATION':'READY_FOR_EVIDENCE_CHECK');
  }
});
for(const [name,mutate] of [
  ['wrong tenant',(c:Candidate)=>{c.tenantId='other';}],['old generation',(c:Candidate)=>{c.generation=1;}],
  ['wrong market',(c:Candidate)=>{c.market='CA';}],['wrong currency',(c:Candidate)=>{c.currency='USD';}],
  ['unpublished',(c:Candidate)=>{c.buyerEligible=false;}],['unavailable',(c:Candidate)=>{c.available=false;}],
  ['expired context',(c:Candidate)=>{c.contextExpiresAt=now;}],['other variant source',(c:Candidate)=>{c.sources[0].variantId='other';}],
  ['other product source',(c:Candidate)=>{c.sources[0].productId='other';}],['other tenant source',(c:Candidate)=>{c.sources[0].tenantId='other';}],
  ['expired source',(c:Candidate)=>{c.sources[0].expiresAt=now;}],['future source',(c:Candidate)=>{c.sources[0].observedAt=now+1;}],
  ['inactive source',(c:Candidate)=>{c.sources[0].active=false;}],['source old generation',(c:Candidate)=>{c.sources[0].generation=1;}],
  ['source other market',(c:Candidate)=>{c.sources[0].market='CA';}],['source other currency',(c:Candidate)=>{c.sources[0].currency='USD';}],
  ['non-boolean publication',(c:Candidate)=>{c.buyerEligible='false' as unknown as boolean;}],['non-boolean source activity',(c:Candidate)=>{c.sources[0].active='false' as unknown as boolean;}],
  ['old source revision',(c:Candidate)=>{c.sources[0].revision='old';}],['hash tamper',(c:Candidate)=>{c.sources[0].values.product_weight.value='1';}],
  ['missing fact',(c:Candidate)=>{delete c.sources[0].values.product_weight;c.sources[0].hash=sourceHash(c.sources[0].values);}],
] as const)test('cannot prove a match: '+name,()=>{
  const c=candidate();mutate(c);assert.equal(prove(c,[bound('product_weight','lte','900','g')],profile,'DE',now)[0].state,'UNKNOWN');
});
test('conflicting direct sources are UNKNOWN; one variant cannot borrow another variant facts',()=>{
  const c=candidate(),other=structuredClone(c.sources[0]);other.id='source-other';other.values.product_weight.value='2000';other.hash=sourceHash(other.values);c.sourceHeads[other.id]='r1';c.sources.push(other);
  assert.equal(prove(c,[bound('product_weight','lte','900','g')],profile,'DE',now)[0].reason,'CONTRADICTORY_EVIDENCE');
  other.variantId='v2';assert.equal(prove(c,[bound('product_weight','lte','900','g')],profile,'DE',now)[0].state,'SATISFIED');
});
test('same-variant conjunction requires all mandatory facts on one exact candidate',()=>{
  const s=core();weight(s);price(s);const a=candidate('a'),b=candidate('b');delete a.sources[0].values.price;delete b.sources[0].values.product_weight;
  a.sources[0].hash=sourceHash(a.sources[0].values);b.sources[0].hash=sourceHash(b.sources[0].values);
  assert.deepEqual(rankTestCandidates(s.snapshot(),[a,b],profile,'DE',now),[]);
});
test('wrong category, price currency or tampered bound cannot become a proof',()=>{
  const c=candidate();c.sources[0].values.comfort_temperature={value:'-5',unit:'°C'};c.sources[0].hash=sourceHash(c.sources[0].values);
  assert.equal(prove(c,[bound('comfort_temperature','lte','0','°C')],profile,'DE',now)[0].state,'UNKNOWN');
  c.sources[0].values.price.unit='USD';c.sources[0].hash=sourceHash(c.sources[0].values);assert.equal(prove(c,[bound('price','lte','20','EUR')],profile,'DE',now)[0].state,'UNKNOWN');
  const b=bound('product_weight','lt','900','g');b.canonical='1';assert.equal(prove(c,[b],profile,'DE',now)[0].reason,'BOUND_TAMPERED');
});
test('unknown preference weight ranks last in either direction; hard missing weight never qualifies',()=>{
  const s=core();price(s);const light=candidate('light','500'),heavy=candidate('heavy','900'),unknown=candidate('unknown');delete unknown.sources[0].values.product_weight;unknown.sources[0].hash=sourceHash(unknown.sources[0].values);
  for(const direction of ['asc','desc'] as const){const rows=rankTestCandidates(s.snapshot(),[unknown,heavy,light],profile,'DE',now,{field:'product_weight',direction});assert.deepEqual(rows.map(r=>r.candidate.variantId),direction==='asc'?['light','heavy','unknown']:['heavy','light','unknown']);}
  weight(s);assert.equal(rankTestCandidates(s.snapshot(),[unknown],profile,'DE',now).length,0);
});
test('test explanations render only successful evidence and cannot fill absent facts',()=>{
  const proofs=prove(candidate(),[bound('product_weight','lt','900','g')],profile,'DE',now);
  assert.deepEqual(explainTestProofs(proofs,profile),['Produktgewicht: 800 g (Testquelle: source-v1@r1).']);
  assert.deepEqual(explainTestProofs([{...proofs[0],state:'UNKNOWN',actual:null}],profile),[]);assert.deepEqual(explainTestProofs([],profile),[]);
});

function response(raw:string){return {id:'fixture-response-not-an-api-call',model:LUNA,status:'completed',error:null,incomplete_details:null,output:[{type:'reasoning',summary:[]},{type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:raw}]}],usage:{input_tokens:100,output_tokens:200,total_tokens:300,output_tokens_details:{reasoning_tokens:150}}};}
test('offline Luna wire preparation uses strict schema, no tools, no storage and bounded context hints',()=>{
  const s=core();weight(s);const request=prepareLuna('Preis',ctx(s,'next'),s.snapshot(),profile,'development');
  assert.equal(request.body.model,LUNA);assert.equal(request.body.store,false);assert.deepEqual(request.body.tools,[]);assert.equal(request.body.text.format.strict,true);
  const data=JSON.parse(request.body.input[1].content);assert.deepEqual(data.acceptedFieldHints,['product_weight']);assert(!request.body.input[1].content.includes('900'));assert(!JSON.stringify(request.body).includes(profile.tenantId));
  for(const split of ['final','heldout','holdout','training'])assert.throws(()=>prepareLuna('Preis',ctx(s,'x'),s.snapshot(),profile,split),/DEVELOPMENT_ONLY/);
  assert.throws(()=>prepareLuna('Preis',{...ctx(s,'x'),generation:1},s.snapshot(),profile,'development'),/CONTEXT_MISMATCH/);
});
test('offline request-response-state integration is explicitly scripted and invokes no network',()=>{
  const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('NETWORK_FORBIDDEN');};
  try{const s=core(),t='Produktgewicht unter 900 g',raw=packet([action(t,'ADD_CONSTRAINT','product_weight',{op:'lt',opQuote:'unter',value:'900',unit:'g'})]);
    const request=prepareLuna(t,ctx(s,'wire'),s.snapshot(),profile,'development');
    const result=new OfflineLunaFixture(new Map([['wire',response(raw)]])).run(request,s);
    assert.equal(result.evidence,'SCRIPTED_FIXTURE_NOT_ACTUAL_LUNA');assert.equal(result.paidCalls,0);assert.equal(result.receipt.reasoningTokens,150);assert.equal(result.result.state!.accepted.length,1);assert.equal(calls,0);
  }finally{globalThis.fetch=old;}
});
for(const [name,mutate] of [
  ['truncation',(r:any)=>{r.status='incomplete';}],['refusal',(r:any)=>{r.output[1].content=[{type:'refusal',refusal:'No'}];}],
  ['wrong model',(r:any)=>{r.model='another-model';}],['unreported usage',(r:any)=>{delete r.usage;}],
  ['invalid token sum',(r:any)=>{r.usage.total_tokens=1;}],['output limit',(r:any)=>{r.usage.output_tokens=1201;r.usage.total_tokens=1301;}],
  ['excess reasoning',(r:any)=>{r.usage.output_tokens_details.reasoning_tokens=201;}],['tool call',(r:any)=>{r.output.push({type:'function_call',name:'change_state'});}],
  ['multiple packets',(r:any)=>{r.output.push(structuredClone(r.output[1]));}],['bad JSON',(r:any)=>{r.output[1].content[0].text='{}';}],
] as const)test('Luna boundary rejects '+name+' without changing state',()=>{
  const s=core(),t='Preis',raw=packet([action(t,'READ','price')]),request=prepareLuna(t,ctx(s,'bad'),s.snapshot(),profile,'development'),r=response(raw);mutate(r);
  assert.throws(()=>new OfflineLunaFixture(new Map([['bad',r]])).run(request,s));assert.equal(s.snapshot().revision,0);
});
test('prepared request cannot be altered and missing fixtures never trigger fallback or retries',()=>{
  const s=core(),request=prepareLuna('Preis',ctx(s,'x'),s.snapshot(),profile,'development');
  assert.throws(()=>new OfflineLunaFixture(new Map()).run(request,s),/FIXTURE_RESPONSE_MISSING/);
  request.body.max_output_tokens=5000;assert.throws(()=>new OfflineLunaFixture(new Map()).run(request,s),/PREPARED_REQUEST_CHANGED/);assert.equal(s.snapshot().revision,0);
});
test('partial number, partial unit and a field suffix cannot stand in for the complete source',()=>{
  const a='Produktgewicht unter 1100 g',number=action(a,'ADD_CONSTRAINT','product_weight',{op:'lt',opQuote:'unter',value:'100',unit:'g'});
  assert.throws(()=>decodeProposal(packet([number]),a),/PARTIAL_NUMBER/);
  const b='Produktgewicht unter 1 kg',unit=action(b,'ADD_CONSTRAINT','product_weight',{op:'lt',opQuote:'unter',value:'1',unit:'g'});
  assert.throws(()=>decodeProposal(packet([unit]),b),/PARTIAL_LEXEME/);
  const c='Packgewicht unter 1 kg',field=action(c,'ADD_CONSTRAINT','product_weight',{fieldQuote:'gewicht',op:'lt',opQuote:'unter',value:'1',unit:'kg'});
  assert.throws(()=>decodeProposal(packet([field]),c),/PARTIAL_LEXEME/);
});
test('selected operator cannot omit a preceding negation; a complete negative phrase remains valid',()=>{
  const s=core(),t='Produktgewicht nicht unter 900 g';
  assert.equal(turn(s,'bad',t,[action(t,'ADD_CONSTRAINT','product_weight',{op:'lt',opQuote:'unter',value:'900',unit:'g'})]).reason,'OPERATOR_NEGATION_OMITTED');
  assert.equal(turn(s,'good',t,[action(t,'ADD_CONSTRAINT','product_weight',{op:'gte',opQuote:'nicht unter',value:'900',unit:'g'})]).status,'APPLIED');
});
test('cropping the action evidence cannot hide an immediately preceding negation',()=>{
  const s=core(),t='Produktgewicht';turn(s,'partial',t,[action(t,'ADD_CONSTRAINT','product_weight')]);
  const before=s.snapshot(),answer='nicht unter 900 g',a=action(answer,'COMPLETE_PENDING',null,{op:'lt',opQuote:'unter',value:'900',unit:'g',evidence:'unter 900 g'});
  assert.equal(turn(s,'wrong',answer,[a]).reason,'OPERATOR_NEGATION_OMITTED');assert.deepEqual(s.snapshot(),before);
});
test('UTF-16 offsets bind German text after an astral symbol without changing source text',()=>{
  const s=core(),t='🎒 Produktgewicht unter 900 g';assert.equal(turn(s,'unicode',t,[action(t,'ADD_CONSTRAINT','product_weight',{op:'lt',opQuote:'unter',value:'900',unit:'g'})]).status,'APPLIED');
  assert.equal(s.snapshot().accepted[0].origins[0].action.fieldSpan!.start,3);
});
for(const field of ['message','context'] as const)test('Luna request hash binds '+field+' as well as the wire body',()=>{
  const s=core(),request=prepareLuna('Preis',ctx(s,'x'),s.snapshot(),profile,'development'),raw=packet([action('Preis','READ','price')]);
  if(field==='message')request.message='Produktgewicht';else request.context.messageId='other';
  assert.throws(()=>decodeLuna(response(raw),request),/PREPARED_REQUEST_CHANGED/);assert.equal(s.snapshot().revision,0);
});
