import {analyzeMilestoneEvent} from "../../public/event-planner/lib/event-analysis.js";
import {buildStrategicOptimization} from "../../public/event-planner/lib/strategy-model.js";

const clock=()=>globalThis.performance?.now?.()??Date.now();
const eventName=(index)=>"Événement synthétique "+(index+1);
const tierGoals=[25,50,100,150,225,300];

export function createEnginePreviewScenario({objectives=[],eventCount=4,rosterCount=24,maxEventCount=6,maxRosterCount=48,now=Math.floor(Date.now()/1000)}={}){
  const eventLimit=Math.max(1,Math.min(8,Number(maxEventCount)||6));
  const rosterLimit=Math.max(1,Math.min(72,Number(maxRosterCount)||48));
  const count=Math.max(1,Math.min(eventLimit,Number(eventCount)||4));
  const size=Math.max(1,Math.min(rosterLimit,Number(rosterCount)||24));
  const sourceRows=Array.isArray(objectives)?objectives.filter(row=>row&&typeof row.en==="string"&&typeof row.fr==="string"):[];
  const capped=sourceRows.filter(row=>row.capped===true);
  const uncapped=sourceRows.filter(row=>row.capped===false&&row.expected?.kind!=="upgrade");
  const upgradeRows=sourceRows.filter(row=>row.expected?.kind==="upgrade");
  const fallbackUpgrades=[
    {en:"Upgrade any character to Gear Tier 19",fr:"Faire monter n'importe quel personnage au palier d’équipement 19"},
    {en:"Upgrade any character Level to 101",fr:"Faire monter n'importe quel personnage au niveau 101"}
  ];
  const upgrades=upgradeRows.length?upgradeRows.map(row=>({en:row.en,fr:row.fr})):fallbackUpgrades;
  const characters=Array.from({length:size},(_,index)=>{
    const id="synthetic-character-"+String(index+1).padStart(2,"0");
    return {id,nameEn:"Synthetic Character "+(index+1),nameFr:"Personnage synthétique "+(index+1),
      traits:["Synthetic"],traitsKnown:true,portrait:null};
  });
  const roster=characters.map((character,index)=>({
    id:character.id,level:98+(index%4),gearTier:16+(index%3),activeYellow:5+(index%3),activeRed:0,
    abilities:{basic:5,special:5,ultimate:5,passive:5},
    iso8:{active:"fortifier",fortifier:8+(index%8)},gearSlots:[null,null,null,null,null,null]
  }));
  const eventSources=Array.from({length:count},(_,eventIndex)=>{
    const id="synthetic-event-"+(eventIndex+1);
    const assignedCapped=capped.filter((_,index)=>index%count===eventIndex);
    const assignedUncapped=uncapped.filter((_,index)=>index%count===eventIndex);
    const cappedEn=assignedCapped.map((row,index)=>({id:id+"-counter-"+index,cap:18+(index%7),soFar:0,
      methods:[{description:row.en,points:2+(index%9)}]}));
    const cappedFr=assignedCapped.map((row,index)=>({id:id+"-counter-"+index,cap:18+(index%7),soFar:0,
      methods:[{description:row.fr,points:2+(index%9)}]}));
    const methodsEn=assignedUncapped.map((row,index)=>({description:row.en,points:1+(index%7)}));
    const methodsFr=assignedUncapped.map((row,index)=>({description:row.fr,points:1+(index%7)}));
    upgrades.forEach((row,index)=>{
      methodsEn.push({description:row.en,points:8+index*4});
      methodsFr.push({description:row.fr,points:8+index*4});
    });
    const tiers=Object.fromEntries(tierGoals.map((goal,index)=>[String(index),{
      goal,rewards:{allOf:[{quantity:1,item:{id:"SYNTH-REWARD-"+eventIndex+"-"+index,name:"Synthetic reward"}}]}
    }]));
    const makeEvent=(language,cappedRows,methods)=>({
      id,name:eventName(eventIndex),startTime:now-3600,endTime:now+3*86400,
      milestone:{type:"solo",scoring:{methods,cappedScorings:cappedRows},
        brackets:[{id:"synthetic-bracket",objective:{progress:{points:0},tiers}}]}
    });
    return {id,name:eventName(eventIndex),eventEn:makeEvent("en",cappedEn,methodsEn),
      eventFr:makeEvent("fr",cappedFr,methodsFr)};
  });
  const targets=Object.fromEntries(eventSources.map(source=>[source.id,tierGoals.length]));
  const priorityEventId=eventSources[0]?.id||null;
  const resourceFor=key=>({itemId:"SYNTH-RESOURCE-"+String(key),label:String(key)});
  const stockFor=resource=>({quantity:1_000_000,source:"synthetic"});
  const getCost=lever=>{
    const itemId="SYNTH-"+String(lever.kind||"upgrade").toUpperCase()+"-"+String(lever.to);
    return {status:"known",costQuality:"exact",costs:[{itemId,quantity:Math.max(1,Math.ceil((Number(lever.to)-Number(lever.from))/5))}],
      prerequisite:{status:"met"}};
  };
  const analyzeBase=(source,roster,dynamicStockFor)=>{
    const next=analyzeMilestoneEvent({eventEn:source.eventEn,eventFr:source.eventFr,roster,
      rosterKnown:Array.isArray(roster),characters,traitCatalog:[],teamAliases:[],now,stock:dynamicStockFor});
    return next.supported?next:null;
  };
  const withDynamicPoints=(source,base,simulated)=>base?{...base,event:{...base.event,
    points:(Number.isSafeInteger(base.event.points)?base.event.points:0)+(simulated.points?.[source.id]||0),
    progressState:"available",name:source.name}}:null;
  const analyze=(source,simulated,dynamicStockFor)=>
    withDynamicPoints(source,analyzeBase(source,simulated.roster,dynamicStockFor),simulated);
  const buildModel=(analyses,simulated,dynamicStockFor,discoverOnly)=>{
    return buildStrategicOptimization({analyses,targets,now,
      getCost:lever=>getCost(lever,simulated?.roster),stockFor:dynamicStockFor||stockFor,resourceFor,resourceMeta:{},
      criterion:"priority",priorityEventId,budgets:{},strategicPolicy:null,discoverOnly:discoverOnly===true});
  };
  const selectedRows=eventSources.map(source=>({
    ...source,analysis:analyze(source,{roster,points:{}},stockFor)
  })).filter(source=>source.analysis?.supported);
  const initialModel=buildModel(selectedRows.map(source=>source.analysis),{roster,points:{}},stockFor,false);
  function createDynamicDiscover({profile=null,yieldBetweenEvents=true,cacheAnalysis=false}={}){
    const analysisCache=new WeakMap();
    return async (simulated,{signal}={})=>{
      const discoverStartedAt=clock();
      const dynamicStockFor=(resource,kind)=>{
        const base=stockFor(resource,kind),rewarded=Number.isSafeInteger(simulated.receipts?.[resource])?simulated.receipts[resource]:0;
        return {...base,quantity:base.quantity+rewarded};
      };
      const receiptKey=Object.entries(simulated.receipts||{}).filter(([,quantity])=>Number.isSafeInteger(quantity)&&quantity>0)
        .sort(([a],[b])=>a.localeCompare(b)).map(([id,quantity])=>id+"="+quantity).join("|");
      let byReceipt=cacheAnalysis&&Array.isArray(simulated.roster)?analysisCache.get(simulated.roster):null;
      if(cacheAnalysis&&Array.isArray(simulated.roster)&&!byReceipt){byReceipt=new Map();analysisCache.set(simulated.roster,byReceipt);}
      let bySource=byReceipt?.get(receiptKey);
      if(cacheAnalysis&&byReceipt&&!bySource){bySource=new Map();byReceipt.set(receiptKey,bySource);}
      const analyses=[];
      for(const source of selectedRows){
        if(yieldBetweenEvents)await new Promise(resolve=>setTimeout(resolve,0));
        if(signal?.aborted)return [];
        const startedAt=profile?clock():0;
        const cacheHit=cacheAnalysis===true&&bySource?.has(source.id)===true;
        let base=cacheHit?bySource.get(source.id):null;
        if(!cacheHit){
          base=analyzeBase(source,simulated.roster,dynamicStockFor);
          if(cacheAnalysis)bySource?.set(source.id,base);
        }
        const next=withDynamicPoints(source,base,simulated);
        if(next)analyses.push(next);
        if(profile){
          const elapsed=clock()-startedAt;
          profile.dynamicEventAnalysisMs=(profile.dynamicEventAnalysisMs||0)+elapsed;
          profile.maxDynamicEventAnalysisMs=Math.max(profile.maxDynamicEventAnalysisMs||0,elapsed);
          if(cacheHit)profile.analysisCacheHits=(profile.analysisCacheHits||0)+1;
          else {profile.analysisCacheMisses=(profile.analysisCacheMisses||0)+1;profile.eventsReanalyzed=(profile.eventsReanalyzed||0)+1;}
        }
      }
      if(signal?.aborted)return [];
      const modelStartedAt=profile?clock():0;
      const model=buildModel(analyses,simulated,dynamicStockFor,true);
      if(profile){
        const modelElapsed=clock()-modelStartedAt,discoverElapsed=clock()-discoverStartedAt;
        profile.modelBuildMs=(profile.modelBuildMs||0)+modelElapsed;
        profile.maxModelBuildMs=Math.max(profile.maxModelBuildMs||0,modelElapsed);
        profile.dynamicDiscoverMs=(profile.dynamicDiscoverMs||0)+discoverElapsed;
        profile.maxDynamicDiscoverMs=Math.max(profile.maxDynamicDiscoverMs||0,discoverElapsed);
        profile.dynamicDiscoverCalls=(profile.dynamicDiscoverCalls||0)+1;
        profile.optionsReturned=(profile.optionsReturned||0)+(model.options||[]).length;
      }
      return (model.options||[]).map(option=>{
        if(option.kind==="action"&&Array.isArray(option.presentation?.sourceKeys)&&option.presentation.sourceKeys.length)
          return {...option,transitionKey:"action:"+option.presentation.sourceKeys.join("&")};
        return option;
      });
    };
  }
  return {now,count,size,sourceObjectiveCount:sourceRows.length,characters,roster,eventSources,selectedRows,
    targets,priorityEventId,resourceFor,stockFor,getCost,initialModel,createDynamicDiscover};
}
