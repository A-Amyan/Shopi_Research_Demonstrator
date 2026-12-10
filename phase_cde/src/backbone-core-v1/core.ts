import {createHash} from 'node:crypto';
import {VERSION,CoreError,fail,decodeProposal,canonical,decimal,anchoredOperator,type Action,type Op,type StoreProfile} from './contracts.ts';
import {Registry} from './outdoor.ts';
export interface Origin {messageId:string;action:Action}
export interface Bound {field:string;operator:Op;value:string;unit:string;canonical:string;origins:Origin[]}
export interface Pending {id:string;mode:'add'|'replace';field:string|null;operator:Op|null;value:string|null;unit:string|null;origins:Origin[]}
export interface Conflict {proposed:Bound;against:Bound[]}
export interface State {
  version:typeof VERSION;tenantId:string;generation:number;sessionId:string;revision:number;searchEpoch:number;
  accepted:Bound[];pending:Pending[];conflicts:Conflict[];unresolved:string[];
}
export interface TurnContext {tenantId:string;generation:number;sessionId:string;expectedRevision:number;messageId:string}
export interface Trace {stage:string;before:State;after:State;reason:string}
export interface TurnResult {status:'APPLIED'|'REPLAYED'|'REJECTED';reason:string;decision:'READY_FOR_EVIDENCE_CHECK'|'NEEDS_CLARIFICATION'|'WITHHOLD_INVALID';state:State|null;readFields:string[];trace:Trace[]}
const clone=<T>(value:T):T=>structuredClone(value);
export function contradictory(bounds:readonly Bound[]):boolean {
  let low:bigint|undefined,high:bigint|undefined,lowOpen=false,highOpen=false;
  for(const b of bounds){const n=BigInt(b.canonical);
    if(['gt','gte','eq'].includes(b.operator)){
      const open=b.operator==='gt';if(low===undefined||n>low){low=n;lowOpen=open;}else if(n===low)lowOpen ||= open;
    }
    if(['lt','lte','eq'].includes(b.operator)){
      const open=b.operator==='lt';if(high===undefined||n<high){high=n;highOpen=open;}else if(n===high)highOpen ||= open;
    }
  }
  return low!==undefined&&high!==undefined&&(low>high||(low===high&&(lowOpen||highOpen)));
}
export class SessionCore {
  private readonly profile:StoreProfile;
  private current:State;
  private readonly seen=new Map<string,{digest:string;readFields:string[]}>();
  constructor(profile:StoreProfile,sessionId:string,private readonly registry=new Registry()){
    registry.fields(profile);if(!sessionId||sessionId.length>120)fail('SESSION_ID');
    this.profile=clone(profile);
    this.current={version:VERSION,tenantId:profile.tenantId,generation:profile.generation,sessionId,revision:0,searchEpoch:0,accepted:[],pending:[],conflicts:[],unresolved:[]};
  }
  snapshot(){return clone(this.current);}
  private reject(reason:string,expose=true,trace:Trace[]=[]):TurnResult{
    return {status:'REJECTED',reason,decision:'WITHHOLD_INVALID',state:expose?this.snapshot():null,readFields:[],trace};
  }
  apply(text:string,raw:string,context:TurnContext):TurnResult {
    if(context.tenantId!==this.profile.tenantId||context.generation!==this.profile.generation||context.sessionId!==this.current.sessionId)return this.reject('CONTEXT_MISMATCH',false);
    if(typeof context.messageId!=='string'||!context.messageId||context.messageId.length>120)return this.reject('MESSAGE_ID');
    const digest=createHash('sha256').update(text).update('\0').update(raw).digest('hex');
    const old=this.seen.get(context.messageId);
    if(old){
      if(old.digest!==digest)return this.reject('MESSAGE_ID_REUSED');
      const state=this.snapshot(),decision=state.pending.length||state.conflicts.length||state.unresolved.length?'NEEDS_CLARIFICATION':'READY_FOR_EVIDENCE_CHECK';
      return {readFields:[...old.readFields],status:'REPLAYED',reason:'MESSAGE_ALREADY_APPLIED',state,decision,
        trace:[{stage:'replay',before:clone(state),after:clone(state),reason:'NO_REEXECUTION'}]};
    }
    if(context.expectedRevision!==this.current.revision)return this.reject('STALE_REVISION');
    // Bounded in-memory development session; persistence/eviction needs a durable design.
    if(this.seen.size>=512)return this.reject('SESSION_CAPACITY');
    const working=this.snapshot(),trace:Trace[]=[],reads:string[]=[];
    try{
      const proposal=decodeProposal(raw,text);
      for(let index=0;index<proposal.actions.length;index++){
        const a=proposal.actions[index],before=clone(working);
        if(a.field!==null)this.registry.resolve(this.profile,a.field,a.fieldSpan!.quote);
        anchoredOperator(a,text);
        const origin:Origin={messageId:context.messageId,action:clone(a)};
        if(a.kind==='RESET'){
          working.accepted=[];working.pending=[];working.conflicts=[];working.unresolved=[];working.searchEpoch++;
        }else if(a.kind==='READ')reads.push(a.field!);
        else if(a.kind==='MORE'){} // No scope, bounds, pending or evidence reset.
        else {
          let pending:Pending={id:`${context.messageId}:${index}`,mode:a.kind==='REPLACE_CONSTRAINT'?'replace':'add',field:a.field,operator:a.operator,value:a.valueSpan?.quote??null,unit:a.unitSpan?.quote??null,origins:[origin]};
          let completedId:string|undefined;
          if(a.kind==='COMPLETE_PENDING'){
            if([pending.field,pending.operator,pending.value,pending.unit].every(x=>x===null))fail('EMPTY_COMPLETION');
            const choices=working.pending.filter(p=>a.field===null||p.field===null||p.field===a.field);
            if(choices.length!==1)fail('PENDING_REFERENCE_NOT_UNIQUE');
            const p=choices[0];completedId=p.id;
            for(const key of ['field','operator','value','unit'] as const){
              if(p[key]!==null&&pending[key]!==null&&p[key]!==pending[key])fail('PENDING_PART_CONFLICT');
            }
            pending={...p,field:pending.field??p.field,operator:pending.operator??p.operator,value:pending.value??p.value,unit:pending.unit??p.unit,origins:[...p.origins,origin]};
          }
          // Validate present numbers/units even if the condition is still partial.
          if(pending.value!==null)decimal(pending.value);
          if(pending.field!==null){
            const f=this.registry.resolve(this.profile,pending.field);
            if(pending.unit===null&&pending.value!==null&&pending.operator!==null&&f.implicitUnit!==undefined){
              pending.unit=f.implicitUnit;
              trace.push({stage:`action:${index}:domain-unit`,before:clone(working),after:clone(working),reason:`DOMAIN_IMPLICIT_UNIT:${f.id}:${f.implicitUnit}`});
            }
            if(pending.unit!==null&&!Object.hasOwn(f.units,pending.unit))fail('UNIT_UNSUPPORTED');
            if(f.dimension==='money'&&pending.unit!==null&&pending.unit!==this.profile.currency)fail('CURRENCY_MISMATCH');
          }
          if(pending.field===null||pending.operator===null||pending.value===null||pending.unit===null){
            if(completedId)working.pending=working.pending.filter(p=>p.id!==completedId);
            working.pending.push(pending);
          }else{
            const field=this.registry.resolve(this.profile,pending.field);
            const bound:Bound={field:pending.field,operator:pending.operator,value:pending.value,unit:pending.unit,
              canonical:canonical(field,pending.value,pending.unit,this.profile).toString(),origins:pending.origins};
            const against=working.accepted.filter(b=>b.field===bound.field);
            if(pending.mode==='replace'){
              working.accepted=working.accepted.filter(b=>b.field!==bound.field);
              working.conflicts=working.conflicts.filter(c=>c.proposed.field!==bound.field);
              // Current explicit replacement supersedes all old requests on that field.
              working.pending=working.pending.filter(p=>p.field!==bound.field&&p.id!==completedId);
              working.accepted.push(bound);
            }else{
              if(completedId)working.pending=working.pending.filter(p=>p.id!==completedId);
              if(contradictory([...against,bound]))working.conflicts.push({proposed:bound,against:clone(against)});
              else if(!against.some(b=>b.operator===bound.operator&&b.canonical===bound.canonical))working.accepted.push(bound);
            }
          }
        }
        if(working.accepted.length>48||working.pending.length>16||working.conflicts.length>16)fail('STATE_BOUND');
        trace.push({stage:`action:${index}:${a.kind}`,before,after:clone(working),reason:'VALIDATED_ATOMIC_ACTION'});
      }
      const before=clone(working);
      working.unresolved=[...new Set([...working.unresolved,...proposal.unresolved])];
      if(working.unresolved.length>24)fail('UNRESOLVED_BOUND');
      working.revision++;
      trace.push({stage:'commit',before,after:clone(working),reason:'WHOLE_TURN_COMMITTED'});
      this.current=working;
      const decision=working.pending.length||working.conflicts.length||working.unresolved.length?'NEEDS_CLARIFICATION':'READY_FOR_EVIDENCE_CHECK';
      const result:TurnResult={status:'APPLIED',reason:'ACCEPTED_PROPOSAL_NOT_PRODUCT_PROOF',decision,state:this.snapshot(),readFields:[...new Set(reads)],trace};
      this.seen.set(context.messageId,{digest,readFields:[...result.readFields]});return result;
    }catch(error){
      // Candidate stages remain observable, but none of them were committed.
      trace.push({stage:'rollback',before:clone(working),after:this.snapshot(),reason:'WHOLE_TURN_REJECTED'});
      return this.reject(error instanceof CoreError?error.code:'INTERNAL_VALIDATION_ERROR',true,trace);
    }
  }
}
