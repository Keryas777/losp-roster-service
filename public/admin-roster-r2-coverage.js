// Read-only administrator view: only private R2 aggregates and HEAD checks.
(()=>{
  const button=document.getElementById("roster-r2-refresh");
  const copy=document.getElementById("roster-r2-copy");
  const status=document.getElementById("roster-r2-status");
  const container=document.getElementById("roster-r2-report");
  if(!button||!copy||!status||!container)return;
  const endpoint="/admin/api/roster-r2-coverage";
  let latest=null,busy=false;
  const label={
    "not-started":"Non commencée","in-progress":"En cours",
    "complete-co-members":"Coéquipiers terminés, roster personnel en attente",
    "complete":"Complète","partial-consent":"Rosters autorisés terminés (partages limités)",
    "expired":"Expiré","invalid":"Données invalides",
    "missing":"Absent","valid":"Valide",
    "rate-limited":"Limite API (429)","network-error":"Erreur réseau",
    "service-unavailable":"Service Scopely indisponible",
    "request-budget":"Budget de micro-lot atteint",
    "batch-unavailable":"Échec technique du micro-lot",
    "membership-changed-restart-required":"Effectif ou partage modifié",
    "membership-restart-scheduled":"Effectif modifié : reprise à zéro prévue au prochain passage",
    "already-processed":"Créneau déjà traité (réessayer la minute suivante)",
    "campaign-not-open":"Campagne non encore ouverte",
    "queued":"Rattrapage programmé","running":"Rattrapage en cours",
    "stopped":"Rattrapage arrêté","failed":"Rattrapage interrompu",
    "outside-recovery-window":"Fenêtre de rattrapage terminée",
    "no-incomplete-current-campaign":"Aucune campagne incomplète récupérable",
    "changed-during-read":"Effectif modifié pendant la lecture",
    "current-membership-unverified":"Compte OAuth non reconnu dans l'alliance",
    "unauthorized":"Session OAuth non autorisée",
    "forbidden":"Accès API refusé","no-access":"Roster non accessible",
    "unavailable":"Diagnostic indisponible",
    "busy":"Verrou occupé","cooldown":"Pause après erreur",
    "complete-co-members":"Coéquipiers terminés, roster personnel en attente"
  };
  const date=value=>{
    const d=new Date(value);
    return Number.isFinite(d.getTime())?
      d.toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"}):"inconnue";
  };
  const line=(card,value)=>{
    const p=document.createElement("p");
    p.textContent=value;card.append(p);
  };
  // Keep MSF color markers out of button labels and status messages.
  const plainAllianceName=value=>String(value??"")
    .replace(/<#[0-9a-f]{6}>/gi,"")
    .replace(/<\/?color(?:=[^>]{1,32})?>/gi,"")
    .replace(/\s+/g," ").trim();
  const displayName=alliance=>plainAllianceName(alliance.name)+
    (alliance.displaySuffix?" — "+alliance.displaySuffix:"");
  const title=(card,value,displayColor,displaySuffix)=>{
    // Official MSF tags are inline colors, not part of the displayed name.
    const raw=String(value??"");
    const markers=raw.match(/<#[0-9a-f]{6}>/gi);
    const color=markers?.length?"#"+markers[markers.length-1].slice(2,-1):
      /<color=red>/i.test(raw)?"#ff6060":null;
    const clean=raw.replace(/<#[0-9a-f]{6}>/gi,"")
      .replace(/<\/?color(?:=[^>]{1,32})?>/gi,"")
      .replace(/\s+/g," ").trim().replace(/^(LoSP\s+){2,}/i,"LoSP ");
    const match=/^(LoSP\s+)(.+)$/i.exec(clean);
    const strong=document.createElement("strong");
    if(match)strong.append(document.createTextNode(match[1]));
    const alliance=document.createElement("span");
    alliance.textContent=(match?.[2]||clean)+(displaySuffix?" — "+displaySuffix:"");
    if(/^#[0-9a-f]{6}$/i.test(displayColor||""))alliance.style.color=displayColor;
    else if(color)alliance.style.color=color;
    strong.append(alliance);card.append(strong);
  };
  function render(report){
    container.replaceChildren();
    if(!report.alliances.length){
      line(container,"Aucune alliance approuvée dans le registre privé R2.");
      return;
    }
    const cards=document.createElement("div");
    cards.className="health-cards";
    for(const alliance of report.alliances){
      const card=document.createElement("article");
      card.className="health-card";
      const p=alliance.progress,m=alliance.manifest;
      title(card,alliance.name,alliance.displayColor,alliance.displaySuffix);
      if(alliance.eligibility)line(card,"Connexion : "+
        ({"connected":"Connectée","awaiting-connection":"En attente de connexion",
          "connection-unavailable":"Connexion à rétablir"}[alliance.eligibility]||"Indisponible")+".");
      if(alliance.publication)line(card,"Publication : "+
        ({verified:"Vérifiée",dispatched:"Déclenchée, vérification en attente",
          triggering:"Déclenchement à confirmer","retry-pending":"Nouvel essai prévu",
          failed:"Échec à examiner","not-observed":"Aucune preuve de reprise"}[alliance.publication.status]||
          "État inconnu")+
        (alliance.publication.nextAt?" · prochain essai "+date(alliance.publication.nextAt):"")+".");
      line(card,"Collecte : "+(label[p.status]||p.status)+
        (p.campaign?" ("+p.campaign+")":""));
      const t=alliance.automation||{};
      if(t.status==="valid"){
        line(card,"Dernier micro-lot réellement tenté : "+
          (label[t.outcome]||t.outcome)+" · "+date(t.at)+
          " · "+t.requests+" appel(s) API · "+t.campaign+".");
        if(t.failureReason)
          line(card,"Dernier échec : "+
            (label[t.failureReason]||t.failureReason)+
            " (HTTP "+t.httpStatus+").");
        if(p.campaign&&p.campaign!==t.campaign)
          line(card,"Ce résultat concerne une campagne précédente.");
      }else{
        line(card,"Historique des micro-lots : "+
          (t.status==="missing"?"pas encore enregistré":
            "indisponible ou invalide")+".");
      }
      if(t.cooldownUntil)
        line(card,"Collecte temporairement suspendue ; prochain essai "+
          "possible à partir du "+date(t.cooldownUntil)+".");
      if(p.completed!==undefined){
        line(card,"Coéquipiers : "+p.completed+"/"+p.eligibleCoMembers+
          " ; restants : "+p.remaining+".");
        line(card,"Sans partage : "+(p.noShareCount??"inconnu")+
          " ; roster personnel : "+(p.personalRosterCollected?
            p.personalFilePresent?"présent":"fichier manquant":
            "non confirmé")+".");
      }
      line(card,"Manifeste des rosters autorisés : "+
        (label[m.status]||m.status)+
        (m.members!==undefined?" ("+m.members+" rosters autorisés)":"")+
        (m.status==="valid"&&m.coverage==="authorized-only"?
          " — "+m.notSharedCount+" membre(s) sans partage, hors périmètre":
          m.status==="valid"?" — tous les membres inclus":"")+".");
      if(p.status==="partial-consent"&&m.status==="missing"&&
         Number.isSafeInteger(p.noShareCount)&&p.noShareCount>0)
        line(card,p.noShareCount+" membre(s) ne partagent pas leur roster : "+
          "les collectes autorisées sont terminées. "+
          "Le prochain cycle réussi publiera un manifeste à périmètre limité.");
      if(m.files){
        line(card,"Fichiers du manifeste : "+m.files.checked+
          " contrôlés, "+m.files.missing+" manquant(s).");
      }else if(m.status==="valid"){
        line(card,"Fichiers du manifeste non vérifiés intégralement.");
      }
      if(m.matchesCurrentProgress===false)
        line(card,"Manifeste d'une autre campagne encore conservée.");
      if(p.files&&(!m.files||m.matchesCurrentProgress===false))
        line(card,"Fichiers de la campagne en cours : "+p.files.checked+
          " contrôlés, "+p.files.missing+" manquant(s).");
      const recovery=alliance.recovery||{status:"not-started"};
      const activeRecovery=["queued","running"].includes(recovery.status);
      if(recovery.status!=="not-started"){
        line(card,"Rattrapage automatique : "+
          (label[recovery.status]||recovery.status)+
          (recovery.campaign?" ("+recovery.campaign+")":"")+
          (recovery.lastOutcome?" · dernier passage : "+
            (label[recovery.lastOutcome]||recovery.lastOutcome):"")+
          (recovery.deadlineAt?" · limite : "+date(recovery.deadlineAt):"")+".");
      }
      const utc=new Date(report.checkedAt);
      const hour=utc.getUTCHours();
      const campaign=Number.isFinite(utc.getTime())?
        utc.toISOString().slice(0,10)+(hour<14?"-am":"-pm"):null;
      const recoveryOpen=hour>=4&&(hour<14||hour>=16);
      const needsRecovery=campaign&&recoveryOpen&&
        (p.campaign!==campaign||["in-progress","complete-co-members","not-started","expired"].includes(p.status));
      if(needsRecovery||activeRecovery){
        const auto=document.createElement("button");
        auto.type="button";
        auto.textContent=(activeRecovery?"Arrêter le rattrapage automatique — ":
          "Lancer le rattrapage automatique — ")+
          displayName(alliance);
        auto.title=activeRecovery?
          "Empêcher les prochains micro-lots ; un appel déjà en cours peut finir.":
          "Un clic programme la reprise sur le Cron existant, même navigateur fermé.";
        auto.addEventListener("click",()=>void recoveryAction(alliance,auto,
          activeRecovery?"stop":"start"));
        card.append(auto);
      }
      const resume=document.createElement("button");
      resume.type="button";
      resume.textContent=(report.fullCollectionEnabled?
        "Reprendre les rosters autorisés — ":
        "Micro-lot manuel (1 roster) — ")+displayName(alliance);
      resume.title=report.fullCollectionEnabled?
        "Relance une collecte complète autant que le budget Cloudflare le "+
        "permet, puis reprend uniquement les rosters manquants.":
        "Secours manuel : un seul roster. Respecte le verrou et le budget API.";
      resume.disabled=activeRecovery;
      // Buttons are rendered while the read is still marked busy.
      // resumeOne() already guards re-entry and disables the clicked button.
      resume.addEventListener("click",()=>void resumeOne(alliance,resume));
      card.append(resume);
      cards.append(card);
    }
    container.append(cards);
  }
  async function fetchJSON(url){
    const result=await fetch(url,{credentials:"same-origin",cache:"no-store",
      headers:{Accept:"application/json"}});
    const payload=await result.json();
    if(!result.ok||payload.status!=="ok")
      throw Error(payload.error||"HTTP "+result.status);
    return payload;
  }
  async function recoveryAction(alliance,control,action){
    if(busy)return;
    busy=true;control.disabled=true;button.disabled=true;copy.disabled=true;
    const name=displayName(alliance);
    status.textContent=(action==="start"?"Programmation":"Arrêt")+
      " du rattrapage automatique de "+name+"…";
    try{
      const response=await fetch("/admin/api/roster-auto-recovery",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json",Accept:"application/json"},
        body:JSON.stringify({fingerprint:alliance.fingerprint,action})
      });
      const result=await response.json();
      if(!response.ok)throw Error(label[result.status]||result.status||
        "HTTP "+response.status);
      const detail=await fetchJSON(endpoint+"?fingerprint="+
        encodeURIComponent(alliance.fingerprint));
      if(latest&&detail.alliances.length===1){
        const index=latest.alliances.findIndex(a=>a.fingerprint===alliance.fingerprint);
        if(index>=0)latest.alliances[index]=detail.alliances[0];
      }
      if(latest)render(latest);
      status.textContent=name+" : "+(label[result.status]||result.status)+
        (action==="start"?
          ". Le Worker continuera les micro-lots automatiquement ; tu peux fermer Safari.":
          ". Aucun nouveau micro-lot ne sera programmé.");
    }catch(error){
      status.textContent="Rattrapage de "+name+" : "+
        (error instanceof Error?error.message:"indisponible")+
        ". Aucune nouvelle collecte déclenchée par ce clic en cas de refus.";
    }finally{
      busy=false;button.disabled=false;copy.disabled=!latest;
      if(control.isConnected)control.disabled=false;
    }
  }
  async function resumeOne(alliance,control){
    if(busy)return;
    busy=true;control.disabled=true;button.disabled=true;copy.disabled=true;
    const name=displayName(alliance);
    status.textContent="Reprise du prochain micro-lot automatique de "+name+"…";
    try{
      const response=await fetch("/admin/api/roster-auto-resume",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json",Accept:"application/json"},
        body:JSON.stringify({fingerprint:alliance.fingerprint})
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.status||"HTTP "+response.status);
      const message=label[result.status]||result.status||"indisponible";
      // Refresh only the requested alliance; the other cards remain untouched.
      const detail=await fetchJSON(endpoint+"?fingerprint="+
        encodeURIComponent(alliance.fingerprint));
      if(latest&&detail.alliances.length===1){
        const index=latest.alliances.findIndex(a=>a.fingerprint===alliance.fingerprint);
        if(index>=0)latest.alliances[index]=detail.alliances[0];
      }
      if(latest)render(latest);
      status.textContent=name+" · "+(result.campaign||"Campagne actuelle")+
        " : "+message+" · "+(result.requestsThisTick??0)+" appel(s) API Scopely."+
        (result.githubDispatch==="dispatched"?
          " Publication GitHub déclenchée.":
          result.githubDispatch==="awaiting-all"?
            " Publication en attente des autres alliances.":"")+
        " Un clic = un micro-lot ; prochain passage possible à la minute suivante.";
    }catch(error){
      status.textContent="Reprise de "+name+" non effectuée : "+
        (error instanceof Error?error.message:"indisponible")+
        ". Vérifier la session administrateur et les états R2.";
    }finally{
      busy=false;button.disabled=false;copy.disabled=!latest;
      // On failure there is no rerender: re-enable the existing button.
      if(control.isConnected)control.disabled=false;
    }
  }
  async function readAll(){
    if(busy)return;
    busy=true;button.disabled=true;copy.disabled=true;latest=null;
    status.textContent="Lecture du registre et des états R2 (zéro appel Scopely)…";
    try{
      const report=await fetchJSON(endpoint);
      const detailed=[];
      for(const [i,item] of report.alliances.entries()){
        status.textContent="Vérification des fichiers R2 : "+(i+1)+
          "/"+report.alliances.length+" alliance(s)…";
        const one=await fetchJSON(endpoint+"?fingerprint="+encodeURIComponent(item.fingerprint));
        detailed.push(one.alliances[0]);
      }
      latest={...report,scope:"full",alliances:detailed};
      render(latest);
      copy.disabled=false;
      status.textContent="Contrôle R2 terminé : "+detailed.length+
        " alliance(s) approuvée(s). Aucun appel Scopely, aucun fichier modifié.";
    }catch(error){
      status.textContent="Diagnostic interrompu : "+(error instanceof Error?
        error.message:"indisponible")+". Aucune collecte déclenchée.";
    }finally{busy=false;button.disabled=false;}
  }
  button.addEventListener("click",()=>void readAll());
  copy.addEventListener("click",async()=>{
    if(!latest)return;
    const data=JSON.stringify(latest,null,2);
    try{
      await navigator.clipboard.writeText(data);
      status.textContent="Diagnostic R2 copié. Tu peux le transmettre pour analyse.";
    }catch{
      const pre=document.createElement("pre");
      pre.textContent=data;
      pre.setAttribute("aria-label","Rapport R2 à copier manuellement");
      container.prepend(pre);
      status.textContent="Copie indisponible : sélectionne le JSON affiché.";
    }
  });
})();
