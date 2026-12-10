import {CoreError,normalized,type DomainPack,type Field,type StoreProfile} from './contracts.ts';
const mass={g:1n,kg:1000n},volume={ml:1n,l:1000n},length={mm:1n,cm:10n,m:1000n};
const field=(id:string,labelDe:string,dimension:Field['dimension'],units:Field['units'],categories:string[],extra:Partial<Field>={}):Field=>
  ({id,labelDe,aliases:[labelDe],dimension,units,categories,...extra});
/** Shared numeric semantics are independent of an Outdoor store's field mappings. */
export const COMMON:DomainPack={id:'common',version:'1.0.0',categories:[],fields:[
  field('price','Preis','money',{EUR:1n,USD:1n},[]),
]};
export const OUTDOOR:DomainPack={id:'outdoor',version:'1.2.0',categories:['tents','sleeping_bags','sleeping_mats','cookware','packs'],fields:[
  field('product_weight','Produktgewicht','mass',mass,[],{aliases:['Produktgewicht','Gewicht']}),
  field('packed_weight','Packgewicht','mass',mass,[]),
  field('trail_weight','Trailgewicht','mass',mass,['tents']),
  field('fill_weight','Füllgewicht','mass',mass,['sleeping_bags']),
  field('set_weight','Set-Gewicht','mass',mass,[]),
  field('body_height','Benutzergröße','length',length,[]),
  field('volume','Volumen','volume',volume,['cookware','packs']),
  field('compressed_volume','komprimiertes Volumen','volume',volume,['sleeping_bags','sleeping_mats']),
  field('comfort_temperature','Komforttemperatur','temperature',{'°C':1n},['sleeping_bags'],{signed:true}),
  field('limit_temperature','Grenztemperatur','temperature',{'°C':1n},['sleeping_bags'],{signed:true}),
  field('r_value','R-Wert','scalar',{'1':1n,dimensionslos:1n},['sleeping_mats'],{implicitUnit:'1'}),
  field('capacity','Personenzahl','count',{person:1n,'Pers.':1n},['tents'],{integer:true,implicitUnit:'person'}),
  field('length','Länge','length',length,[]),
]};
export class Registry {
  private readonly packs:ReadonlyMap<string,DomainPack>;
  constructor(packs:readonly DomainPack[]=[COMMON,OUTDOOR]){
    const m=new Map<string,DomainPack>();
    for(const pack of packs){
      if(m.has(pack.id)||!pack.id||!pack.version)throw new CoreError('DUPLICATE_OR_INVALID_PACK');
      m.set(pack.id,structuredClone(pack));
    }
    this.packs=m;
  }
  fields(profile:StoreProfile):ReadonlyMap<string,Field>{
    if(!profile.tenantId||!Number.isSafeInteger(profile.generation)||profile.generation<1||!['EUR','USD'].includes(profile.currency)||new Set(profile.packIds).size!==profile.packIds.length)throw new CoreError('PROFILE_INVALID');
    const result=new Map<string,Field>();
    for(const id of ['common',...profile.packIds]){
      const p=this.packs.get(id);if(!p)throw new CoreError('PACK_NOT_INSTALLED');
      for(const f of p.fields){if(result.has(f.id))throw new CoreError('FIELD_COLLISION');
        if(f.implicitUnit!==undefined&&(!['scalar','count'].includes(f.dimension)||f.units[f.implicitUnit]!==1n))throw new CoreError('INVALID_IMPLICIT_UNIT');
        result.set(f.id,structuredClone(f));}
    }
    return result;
  }
  resolve(profile:StoreProfile,id:string,quote?:string):Field{
    const f=this.fields(profile).get(id);if(!f)throw new CoreError('FIELD_NOT_SUPPORTED');
    if(quote!==undefined&&!f.aliases.some(alias=>normalized(alias)===normalized(quote)))throw new CoreError('FIELD_SOURCE_MISMATCH');
    return f;
  }
  versions(profile:StoreProfile){this.fields(profile);return ['common',...profile.packIds].map(id=>({id,version:this.packs.get(id)!.version}));}
}
