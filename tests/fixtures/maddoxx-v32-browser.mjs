// Synthetic progress and schedules. Labels and resource IDs are based on the
// archived command-center examples; no player data is included.
const icons={HC:"https://assets.marvelstrikeforce.com/imgs/ICON_HC_7c59da37.png",
  SC:"https://assets.marvelstrikeforce.com/imgs/ICON_SC_d7dd0bbc.png"};
export const extraCharacters=[{id:"Ultron",nameFr:"Ultron",nameEn:"Ultron",player_Character:true,
  portraitUrl:"https://assets.marvelstrikeforce.com/imgs/Portrait_Ultron_6e1fbd4f.png"}];
const reward=(id,name,quantity)=>({item:{id,name,...(icons[id]?{icon:icons[id]}:{})},quantity});
const phase=n=>reward("EVTA_META_TEST","Points de phase",n);
const line=(description,cap,rewardTier,periodType)=>({cap,soFar:0,rewardTier,periodType,methods:[{description,points:1}]});
export function commandFixture(now,full=false){
  const name="Incursion dimensionnelle";
  const wrapper={id:"cc3200000000000000000001",name,type:"milestone",locationHints:["lohub_wrapper"],
    startTime:now-86400,endTime:now+86400*12,milestone:{type:"solo",scoring:{cappedScorings:[],methods:[]},
    brackets:[{id:"default",objective:{progress:{points:10,completedTier:5,claimableTiers:[]},
      tiers:{6:{goal:12,rewards:{allOf:[reward("HC","Noyaux d’énergie",50),reward("REWARD_REF_TEST",null,1)]}},
        7:{goal:20,rewards:{allOf:[reward("SC","Or",1000000)]}}}}}]}};
  const feeder=(id,end,lines,tiers)=>({id,name,type:"milestone",locationHints:["lohub_feeder"],
    startTime:now-100,endTime:now+end,milestone:{type:"solo",scoring:{cappedScorings:lines,methods:[]},
      brackets:[{id:"default",objective:{progress:{points:0,completedTier:0,claimableTiers:[]},
        tiers:full?tiers:Object.fromEntries(Object.entries(tiers).slice(0,1))}}]}});
  const daily=feeder("cc3200000000000000000002",3600,
    [line("Combattre dans l’arène dimensionnelle",3,1,"daily"),line("Combattre avec Vision",1,2,"daily")],
    {0:{goal:1,rewards:{allOf:[phase(1),reward("HC","Noyaux d’énergie",10),reward("DIMENSIONAL_ARENA_ENERGY","Énergie d’arène dimensionnelle",10)]}},
     1:{goal:2,rewards:{allOf:[phase(1),reward("SC","Or",250000)]}}});
  const weekly=feeder("cc3200000000000000000003",86400*12,
    [line("Dépenser des jetons d’arène dimensionnelle",60,1,"weekly"),
     line("Dépenser des jetons d’arène dimensionnelle",240,2,"weekly"),
     line("Dépenser des jetons d’arène dimensionnelle",500,3,"weekly"),
     line("Terminer une carte d’arène dimensionnelle",1,4,"weekly"),
     line("Terminer une carte d’arène dimensionnelle",2,5,"weekly")],
    {0:{goal:1,rewards:{allOf:[phase(5),reward("SC","Or",1000)]}},
     1:{goal:2,rewards:{allOf:[phase(5),reward("SC","Or",2000)]}},
     2:{goal:3,rewards:{allOf:[phase(5),reward("SC","Or",3000)]}},
     3:{goal:4,rewards:{allOf:[phase(1),reward("HC","Noyaux d’énergie",150)]}},
     4:{goal:5,rewards:{allOf:[phase(1),reward("HC","Noyaux d’énergie",150)]}}});
  const secondName="Briseur de volontés - Plan de bataille du mois 2";
  const second={...wrapper,id:"cc3200000000000000000004",name:secondName};
  const dailySecond={...daily,id:"cc3200000000000000000005",name:secondName,
    milestone:{...daily.milestone,scoring:{...daily.milestone.scoring,
      cappedScorings:[line("Combattre avec Ultron",1,1,"daily")]},
      brackets:[{id:"default",objective:{progress:{points:0,claimableTiers:[]},
        tiers:{0:{goal:1,rewards:{allOf:[phase(1),reward("SC","Or",250000)]}}}}}]}};
  const weeklySecond={...weekly,id:"cc3200000000000000000006",name:secondName,
    milestone:{...weekly.milestone,scoring:{...weekly.milestone.scoring,cappedScorings:[
      line("Éliminer des vagues sur Battleworld",1,1,"weekly"),
      line("Jouer au Compte à rebours de Groël",10,2,"weekly"),
      ...[19,20,21].map((g,i)=>line("Combattre avec Hawkeye (Robot) au palier d’équipement "+g,1,i+3,"weekly"))]},
      brackets:[{id:"default",objective:{progress:{points:0,claimableTiers:[]},
        tiers:full?Object.fromEntries([0,1,2,3,4].map(i=>[i,{goal:i+1,rewards:{allOf:[
          phase(i<2?10:1),...(i<2?[]:[reward("SC","Or",i===4?1000000:500000)])]}}])):
          {0:{goal:1,rewards:{allOf:[phase(10)]}}}}}]}};
  return [wrapper,daily,weekly,second,dailySecond,weeklySecond];
}
