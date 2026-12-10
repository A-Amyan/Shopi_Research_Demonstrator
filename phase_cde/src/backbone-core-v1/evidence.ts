import {createHash} from 'node:crypto';
import {canonical,compare,type Field,type Op,type StoreProfile} from './contracts.ts';
import {Registry} from './outdoor.ts';
import type {Bound,State} from './core.ts';
export type ProofState='SATISFIED'|'VIOLATED'|'UNKNOWN';
export interface DirectValue {value:string;unit:string}
/** Explicitly test-only: a future authenticated B bridge must define live authority. */
export interface Source {
  id:string;tenantId:string;generation:number;productId:string;variantId:string;
  revision:string;active:boolean;observedAt:number;expiresAt:number;
  market:string;currency:string;
  kind:'SYNTHETIC_TEST_ONLY';values:Record<string,DirectValue>;hash:string;
}
export interface Candidate {
  tenantId:string;generation:number;productId:string;variantId:string;category:string;
  market:string;currency:string;buyerEligible:boolean;available:boolean;contextExpiresAt:number;
  sourceHeads:Record<string,string>;sources:Source[];
}
export interface Proof {field:string;state:ProofState;reason:string;sources:string[];actual:DirectValue|null}
export function sourceHash(values:Record<string,DirectValue>){
  return createHash('sha256').update(JSON.stringify(Object.keys(values).sort().map(k=>[k,values[k].value,values[k].unit]))).digest('hex');
}
function contextValid(candidate:Candidate,profile:StoreProfile,market:string,now:number){
  return Number.isSafeInteger(now)&&!!candidate.productId&&!!candidate.variantId&&/^[A-Z]{2}$/.test(market)&&candidate.tenantId===profile.tenantId&&candidate.generation===profile.generation&&candidate.market===market&&candidate.currency===profile.currency&&candidate.buyerEligible===true&&candidate.available===true&&Number.isSafeInteger(candidate.contextExpiresAt)&&candidate.contextExpiresAt>now;
}
function values(candidate:Candidate,field:Field,profile:StoreProfile,now:number){
  if(field.categories.length&&!field.categories.includes(candidate.category))return [];
  return candidate.sources.flatMap(s=>{
    if(!s.id||!s.revision||s.kind!=='SYNTHETIC_TEST_ONLY'||s.active!==true||s.market!==candidate.market||s.currency!==candidate.currency||s.tenantId!==profile.tenantId||s.generation!==profile.generation||s.productId!==candidate.productId||s.variantId!==candidate.variantId||candidate.sourceHeads[s.id]!==s.revision||!Number.isSafeInteger(s.observedAt)||!Number.isSafeInteger(s.expiresAt)||s.observedAt>now||s.expiresAt<=now)return [];
    try{
      if(sourceHash(s.values)!==s.hash||!Object.hasOwn(s.values,field.id))return [];
      const actual=s.values[field.id],n=canonical(field,actual.value,actual.unit,profile);
      return [{n,actual:{...actual},id:s.id,revision:s.revision}];
    }catch{return [];}
  });
}
export function prove(candidate:Candidate,bounds:readonly Bound[],profile:StoreProfile,market:string,now:number,registry=new Registry()):Proof[]{
  return bounds.map(b=>{
    const base={field:b.field,sources:[] as string[],actual:null};
    if(!contextValid(candidate,profile,market,now))return {...base,state:'UNKNOWN',reason:'CONTEXT_NOT_CURRENT'};
    try{
      const field=registry.resolve(profile,b.field);
      if(!['lt','lte','eq','gte','gt'].includes(b.operator))return {...base,state:'UNKNOWN',reason:'UNSUPPORTED_OPERATOR'};
      const target=canonical(field,b.value,b.unit,profile);
      if(target.toString()!==b.canonical)return {...base,state:'UNKNOWN',reason:'BOUND_TAMPERED'};
      const supported=values(candidate,field,profile,now);
      if(!supported.length)return {...base,state:'UNKNOWN',reason:'MISSING_CURRENT_VARIANT_EVIDENCE'};
      if(new Set(supported.map(v=>v.n.toString())).size!==1)return {...base,state:'UNKNOWN',reason:'CONTRADICTORY_EVIDENCE'};
      const item=supported[0];
      return {field:b.field,state:compare(item.n,b.operator,target)?'SATISFIED':'VIOLATED',reason:'TEST_ONLY_EXACT_VARIANT',sources:supported.map(s=>`${s.id}@${s.revision}`),actual:item.actual};
    }catch{return {...base,state:'UNKNOWN',reason:'UNSUPPORTED_BOUND'};}
  });
}
export interface Ranked {candidate:Candidate;proofs:Proof[];preferenceKnown:boolean;preferenceValue:string|null}
export function rankTestCandidates(state:State,candidates:readonly Candidate[],profile:StoreProfile,market:string,now:number,preference?:{field:string;direction:'asc'|'desc'},registry=new Registry()):Ranked[]{
  if(state.tenantId!==profile.tenantId||state.generation!==profile.generation||state.pending.length||state.conflicts.length||state.unresolved.length||!state.accepted.length)return [];
  const field=preference?registry.resolve(profile,preference.field):undefined;
  const result=candidates.flatMap(candidate=>{
    const proofs=prove(candidate,state.accepted,profile,market,now,registry);
    if(!proofs.every(p=>p.state==='SATISFIED'))return [];
    const pref=field?values(candidate,field,profile,now):[];
    const known=pref.length>0&&new Set(pref.map(v=>v.n.toString())).size===1;
    return [{candidate:structuredClone(candidate),proofs,preferenceKnown:known,preferenceValue:known?pref[0].n.toString():null}];
  });
  return result.sort((a,b)=>{
    if(a.preferenceKnown!==b.preferenceKnown)return a.preferenceKnown?-1:1;
    if(a.preferenceValue!==null&&b.preferenceValue!==null&&a.preferenceValue!==b.preferenceValue){
      const n=BigInt(a.preferenceValue)<BigInt(b.preferenceValue)?-1:1;return preference?.direction==='desc'?-n:n;
    }
    return a.candidate.variantId.localeCompare(b.candidate.variantId);
  });
}
/** Fixed template, test evidence only. No generated buyer recommendation. */
export function explainTestProofs(proofs:readonly Proof[],profile:StoreProfile,registry=new Registry()):string[]{
  if(!proofs.length||proofs.some(p=>p.state!=='SATISFIED'||!p.actual||!p.sources.length))return [];
  return proofs.map(p=>`${registry.resolve(profile,p.field).labelDe}: ${p.actual!.value} ${p.actual!.unit} (Testquelle: ${p.sources.join(', ')}).`);
}
