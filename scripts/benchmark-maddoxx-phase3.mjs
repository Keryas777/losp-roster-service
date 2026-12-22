import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

// Run against the current engine or a checked-out copy of the previous engine.
const modulePath=process.argv[2]||"public/event-planner/lib/strategy-model.js";
const {buildStrategicOptimization}=await import(pathToFileURL(resolve(modulePath)));
const now=1_800_000_000;
const characters=Array.from({length:24},(_,i)=>({id:"Character"+i,name:"Personnage "+i}));
const analyses=Array.from({length:3},(_,i)=>{
  const id="event"+i;
  return {id,supported:true,event:{id,name:id,points:0,currentTier:0,progressState:"available",endTime:now+3600},
    tiers:[{tier:1,goal:30,rewards:[]}],actions:[],groups:[],uncappedResources:[],
    levers:characters.map((character,j)=>({kind:"gearTier",character,from:20,to:21,
      uncappedPoints:(j+i)%7+1,unlockedActions:[]}))};
});
const args={analyses,targets:{event0:1,event1:1,event2:1},now,criterion:"priority",priorityEventId:"event0",
  getCost:()=>({status:"known",costQuality:"exact",costs:[{itemId:"MAT",quantity:1}],prerequisite:{status:"met"}}),
  stockFor:()=>({quantity:30})};
buildStrategicOptimization(args);
const times=[];
for(let i=0;i<5;i++){
  const start=performance.now();buildStrategicOptimization(args);times.push(Math.round((performance.now()-start)*10)/10);
}
console.log(JSON.stringify({fixture:"3 events, 24 shared upgrades",milliseconds:times}));
