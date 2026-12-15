const $=selector=>document.querySelector(selector);
const status=$("#status"),result=$("#result"),grant=$("#grant"),revoke=$("#revoke");
function scopeText(scopes={}){
  return Object.entries(scopes).map(([name,allowed])=>`${name}: ${allowed?"accordé":"absent"}`).join(" · ");
}
async function request(method="GET",body){
  const response=await fetch("/scopely-explorer/api/consent",{method,credentials:"same-origin",cache:"no-store",
    headers:body?{"Content-Type":"application/json"}:{},...(body?{body:JSON.stringify(body)}:{})});
  let data={};try{data=await response.json();}catch{}
  if(!response.ok)throw Error(data.reason||"Accès indisponible");return data;
}
async function refresh(){
  grant.disabled=true;revoke.disabled=true;
  try{
    const data=await request();
    if(data.status==="not-connected"){
      status.textContent="Aucune session personnelle Scopely active dans ce navigateur. Connectez le compte que vous souhaitez autoriser.";
      return;
    }
    const scopes=scopeText(data.scopeAvailable);
    $("#account").textContent=`Statut: ${data.status}. Scopes actuellement accordés: ${scopes||"non disponibles"}.`;
    if(data.status==="authorized"){
      status.textContent=`Votre consentement est actif jusqu’au ${new Date(data.consentExpiresAt).toLocaleString("fr-FR")}.`;
      revoke.disabled=false;
    }else{
      status.textContent="Votre compte est connecté. Votre autorisation spécifique à l’explorateur n’est pas encore active.";
      grant.disabled=!data.scopeAvailable?.profile;
    }
  }catch(error){status.textContent=`Statut indisponible: ${error.message}. Vous pouvez actualiser la page ou vous reconnecter.`;}
}
grant.addEventListener("click",async()=>{
  grant.disabled=true;result.textContent="Enregistrement de votre choix…";
  try{const data=await request("POST",{accept:true});
    result.textContent=`Autorisation enregistrée pour ${data.player?.name||"votre compte"}; expiration ${new Date(data.expiresAt).toLocaleString("fr-FR")}.`;
    await refresh();
  }catch(error){result.textContent=`Autorisation impossible: ${error.message}.`;grant.disabled=false;}
});
revoke.addEventListener("click",async()=>{
  revoke.disabled=true;result.textContent="Révocation en cours…";
  try{const data=await request("POST",{accept:false});result.textContent="Autorisation révoquée.";await refresh();}
  catch(error){result.textContent=`Révocation impossible: ${error.message}.`;revoke.disabled=false;}
});
refresh();
