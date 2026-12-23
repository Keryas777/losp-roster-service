export function secondsRemaining(endTime,now=Date.now()/1000){
  return Number.isFinite(Number(endTime))&&endTime!==null?Number(endTime)-now:null;
}
export function deadlineUrgent(endTime,now=Date.now()/1000){
  const left=secondsRemaining(endTime,now);
  return left!==null&&left>0&&left<86400;
}
export function durationLabel(seconds){
  if(!Number.isFinite(seconds))return "durée inconnue";
  const minutes=Math.floor(Math.max(0,seconds)/60),days=Math.floor(minutes/1440);
  const hours=Math.floor(minutes%1440/60),rest=minutes%60;
  if(days)return days+" j"+(hours?" "+hours+" h":"");
  if(hours)return hours+" h"+(rest?" "+rest+" min":"");
  return minutes?minutes+" min":"moins d’une minute";
}
export function remainingActionsLabel(count,login=false){
  return count+" "+(login?"connexion":"combat")+(count===1?"":"s")+" restant"+(login?"e":"")+(count===1?"":"s");
}
