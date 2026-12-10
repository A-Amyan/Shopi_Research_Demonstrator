/** Opt-in, in-memory development core. No merchant/database/network authority. */
export const VERSION = 'backbone-core-v1' as const;
export type Op = 'lt'|'lte'|'eq'|'gte'|'gt';
export type Kind = 'READ'|'ADD_CONSTRAINT'|'REPLACE_CONSTRAINT'|'COMPLETE_PENDING'|'MORE'|'RESET';
export interface Span {start:number;end:number;quote:string}
export interface Action {
  kind:Kind; field:string|null; operator:Op|null;
  fieldSpan:Span|null; operatorSpan:Span|null; valueSpan:Span|null; unitSpan:Span|null;
  evidence:Span;
}
export interface Proposal {version:typeof VERSION;actions:Action[];unresolved:string[]}
export interface Field {
  id:string; dimension:'mass'|'volume'|'length'|'temperature'|'scalar'|'count'|'money';
  labelDe:string; aliases:readonly string[]; units:Readonly<Record<string,bigint>>;
  signed?:boolean; integer?:boolean; implicitUnit?:string; categories:readonly string[];
}
export interface DomainPack {id:string;version:string;fields:readonly Field[];categories:readonly string[]}
export interface StoreProfile {tenantId:string;generation:number;packIds:readonly string[];currency:string}
export class CoreError extends Error {constructor(public readonly code:string){super(code);this.name='CoreError';}}
export const fail=(code:string):never=>{throw new CoreError(code);};
export const normalized=(text:string)=>text.normalize('NFKC').toLocaleLowerCase('de-DE').trim().replace(/\s+/g,' ');
export function exactKeys(value:unknown,keys:readonly string[]):asserts value is Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join('|')!==[...keys].sort().join('|'))fail('SCHEMA_KEYS');
}
export function span(value:unknown,text:string):Span {
  exactKeys(value,['start','end','quote']);
  const {start,end,quote}=value;
  if(typeof start!=='number'||typeof end!=='number'||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>text.length||typeof quote!=='string'||quote!==text.slice(start,end))fail('SOURCE_SPAN');
  return {start:start as number,end:end as number,quote:quote as string};
}
const inside=(child:Span,parent:Span)=>child.start>=parent.start&&child.end<=parent.end;
const kinds:Kind[]=['READ','ADD_CONSTRAINT','REPLACE_CONSTRAINT','COMPLETE_PENDING','MORE','RESET'];
const ops:Op[]=['lt','lte','eq','gte','gt'];
export function decodeProposal(raw:string,text:string):Proposal {
  if(!text.trim()||text.length>8000||raw.length>64000)fail('INPUT_BOUND');
  let value:unknown;try{value=JSON.parse(raw);}catch{fail('JSON_INVALID');}
  exactKeys(value,['version','actions','unresolved']);
  if(value.version!==VERSION||!Array.isArray(value.actions)||value.actions.length>16||!Array.isArray(value.unresolved)||value.unresolved.length>12||value.unresolved.some(x=>typeof x!=='string'||!x.trim()||x.length>300))fail('PROPOSAL_SCHEMA');
  const seen=new Set<string>(),inputActions=value.actions as unknown[],unresolved=value.unresolved as string[];
  const actions=inputActions.map((a:unknown)=>{
    exactKeys(a,['kind','field','operator','fieldSpan','operatorSpan','valueSpan','unitSpan','evidence']);
    if(!kinds.includes(a.kind as Kind)||(a.field!==null&&(typeof a.field!=='string'||!a.field.length||a.field.length>80))||(a.operator!==null&&!ops.includes(a.operator as Op)))fail('ACTION_SCHEMA');
    const evidence=span(a.evidence,text);
    const child=(key:string)=>a[key]===null?null:span(a[key],text);
    const action:Action={kind:a.kind as Kind,field:a.field as string|null,operator:a.operator as Op|null,evidence,
      fieldSpan:child('fieldSpan'),operatorSpan:child('operatorSpan'),valueSpan:child('valueSpan'),unitSpan:child('unitSpan')};
    if([action.fieldSpan,action.operatorSpan,action.valueSpan,action.unitSpan].some(s=>s&&!inside(s,evidence)))fail('SPAN_OUTSIDE_ACTION');
    const components=[action.fieldSpan,action.operatorSpan,action.valueSpan,action.unitSpan].filter((s):s is Span=>s!==null);
    if(components.some((s,i)=>components.some((other,j)=>i!==j&&s.start<other.end&&other.start<s.end)))fail('OVERLAPPING_COMPONENTS');
    for(const part of [action.fieldSpan,action.operatorSpan,action.unitSpan])if(part&&(/[\p{L}\p{N}_]/u.test(text[part.start-1]??'')||/[\p{L}\p{N}_]/u.test(text[part.end]??'')))fail('PARTIAL_LEXEME');
    if(action.valueSpan){
      const s=action.valueSpan,before=text[s.start-1]??'',after=text[s.end]??'';
      const cutBefore=/[\p{L}\p{N}_+\-]/u.test(before)||(/[.,]/.test(before)&&/\d/.test(text[s.start-2]??''));
      const cutAfter=/[\p{L}\p{N}_]/u.test(after)||(/[.,]/.test(after)&&/\d/.test(text[s.end+1]??''));
      if(cutBefore||cutAfter)fail('PARTIAL_NUMBER');
    }
    if((action.field===null)!==(action.fieldSpan===null))fail('FIELD_ANCHOR_REQUIRED');
    if((action.operator===null)!==(action.operatorSpan===null))fail('OPERATOR_ANCHOR_REQUIRED');
    if(['READ','MORE','RESET'].includes(action.kind)&&[action.operator,action.operatorSpan,action.valueSpan,action.unitSpan].some(x=>x!==null))fail('NON_CONSTRAINT_PARTS');
    if(['MORE','RESET'].includes(action.kind)&&action.field!==null)fail('CONTROL_HAS_FIELD');
    if(action.kind==='READ'&&action.field===null)fail('READ_FIELD_REQUIRED');
    // Destructive reset is a separate bounded command, never a byproduct of FIND.
    if(action.kind==='RESET'&&(!/\b(vergiss|verwerfen|zurücksetzen)\b/iu.test(evidence.quote)||/\b(nicht|kein\w*)\b/iu.test(evidence.quote)))fail('RESET_NOT_EXPLICIT');
    if(action.kind==='REPLACE_CONSTRAINT'&&(!/\b(ersetze|ersetzen|ändere|ändern|statt)\b/iu.test(evidence.quote)||/\b(nicht|kein\w*)\b/iu.test(evidence.quote)))fail('REPLACEMENT_NOT_EXPLICIT');
    if(['RESET','REPLACE_CONSTRAINT'].includes(action.kind)){
      const verb=/\b(vergiss|verwerfen|zurücksetzen|ersetze|ersetzen|ändere|ändern|statt)\b/iu.exec(evidence.quote);
      const prefix=text.slice(0,evidence.start+(verb?.index??0));
      const start=Math.max(prefix.lastIndexOf('.'),prefix.lastIndexOf(';'),prefix.lastIndexOf('!'),prefix.lastIndexOf('?'),prefix.lastIndexOf('\n'))+1;
      if(/\b(nicht|kein\w*)\b/iu.test(text.slice(start,evidence.end)))fail('DESTRUCTIVE_NEGATION_OUTSIDE_SELECTED_SPAN');
    }
    const id=JSON.stringify(action);if(seen.has(id))fail('DUPLICATE_ACTION');seen.add(id);return action;
  });
  if(actions.some(a=>a.kind==='RESET')&&actions.length!==1)fail('RESET_MUST_BE_SEPARATE');
  if(!actions.length&&!unresolved.length)fail('EMPTY_INTERPRETATION');
  return {version:VERSION,actions,unresolved:[...unresolved]};
}

/** Fixed six-decimal scaled integers; no floating-point arithmetic or rounding. */
export function decimal(text:string):bigint {
  if(!/^[+-]?\d{1,10}(?:[.,]\d{1,6})?$/.test(text))fail('DECIMAL_UNSUPPORTED');
  const sign=text.startsWith('-')?-1n:1n;
  const [whole,part='']=text.replace(/^[+-]/,'').replace(',','.').split('.');
  return sign*(BigInt(whole)*1000000n+BigInt(part.padEnd(6,'0')));
}
export function canonical(field:Field,value:string,unit:string,profile:StoreProfile):bigint {
  if(field.dimension==='money'&&unit!==profile.currency)fail('CURRENCY_MISMATCH');
  if(!Object.hasOwn(field.units,unit))fail('UNIT_UNSUPPORTED');
  const n=decimal(value);if(!field.signed&&n<0n)fail('NEGATIVE_VALUE');
  if(field.integer&&n%1000000n!==0n)fail('INTEGER_REQUIRED');
  return n*field.units[unit];
}
export const compare=(actual:bigint,op:Op,target:bigint)=>({lt:actual<target,lte:actual<=target,eq:actual===target,gte:actual>=target,gt:actual>target})[op];
const operators:Record<string,Op>={'unter':'lt','weniger als':'lt','höchstens':'lte','maximal':'lte','nicht mehr als':'lte','nicht über':'lte','mindestens':'gte','nicht weniger als':'gte','nicht unter':'gte','über':'gt','mehr als':'gt','genau':'eq'};
export function anchoredOperator(a:Action,text:string):Op|null {
  if(!a.operatorSpan)return null;
  const before=text.slice(0,a.operatorSpan.start);
  if(/\b(nicht|keinesfalls|niemals)\s+$/iu.test(before))fail('OPERATOR_NEGATION_OMITTED');
  if(operators[normalized(a.operatorSpan.quote)]!==a.operator)fail('OPERATOR_SOURCE_MISMATCH');
  return a.operator;
}
