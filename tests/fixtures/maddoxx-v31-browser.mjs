import characters from "./maddoxx-v31-catalog.json" with {type:"json"};
export {characters};
export const daring=["Daredevil","Eclipse","JessicaJones","NightThrasher","Speedball"];
export const shadow=["Executioner","HighEvolutionary","Malekith","Sylvie","Thanos"];
export const teams=[{team:"Guerriers audacieux",characters:daring},{team:"Conclave de l’Ombre",characters:shadow}];
export const traits=[{id:"DaringWarrior",name:"DARING WARRIOR"},{id:"ShadowConclave",name:"SHADOW CONCLAVE"}];
export const characterTraits=Object.fromEntries(characters.map(c=>[c.id,
  daring.includes(c.id)?["DaringWarrior"]:shadow.includes(c.id)?["ShadowConclave"]:[]]));
export const roster=characters.map(c=>({id:c.id,activeYellow:7,gearTier:21,level:110}));
export function events(now){
  const line=(description,cap,soFar,points)=>({cap,soFar,methods:[{description,points}]});
  const event=(id,name,end,lines,type="solo")=>({id,name,type:"milestone",startTime:now-86400,endTime:now+end,
    cardArt:"https://assets.marvelstrikeforce.com/key_art/PlannerTest.webp",popupArt:"https://assets.marvelstrikeforce.com/key_art/PlannerTest.webp",
    details:"Description officielle de qualification.",milestone:{type,scoring:{methods:[],cappedScorings:lines},
      brackets:[{id:"default",objective:{progress:{points:0,completedTier:0,claimableTiers:[]},
        tiers:{1:{goal:15,rewards:{allOf:[]}}}}}]}});
  return [
    event("aaa000000000000000000001","Combats de qualification",360,[
      line("Combattre avec Vision",10,2,2),line("Combattre avec Hawkeye (Robot)",9,3,3)]),
    event("aaa000000000000000000002","Groël : Guerriers audacieux",3600,[
      line("Utiliser TOUS les Guerriers audacieux en attaque dans l’Épreuve cosmique",15,6,3)]),
    event("aaa000000000000000000003","Groël : Conclave de l’ombre",7200,[
      line("Utiliser le Conclave de l’ombre en attaque ou en défense de guerre d'alliances",15,3,3)]),
    event("aaa000000000000000000004","Alliance de qualification",86400,[
      line("Daily Login",15,0,3)],"alliance")
  ];
}
