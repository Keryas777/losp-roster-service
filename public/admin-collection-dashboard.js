// A single read-only request shows what has actually been archived.
// This script NEVER calls Scopely, sessions, roster preflight or any start action.
(()=>{
  "use strict";
  const button=document.getElementById("collection-dashboard-refresh");
  const output=document.getElementById("collection-dashboard-content");
  const status=document.getElementById("collection-dashboard-status");
  if(!button||!output||!status)return;
  const node=(tag,text,parent,cls)=>{
    const x=document.createElement(tag);
    if(text!==undefined&&text!==null)x.textContent=String(text);
    if(cls)x.className=cls;
    if(parent)parent.appendChild(x);
    return x;
  };
  const time=v=>{
    if(typeof v!=="string"||!Number.isFinite(Date.parse(v)))return "—";
    return new Date(v).toLocaleString("fr-FR");
  };
  const count=x=>Number.isSafeInteger(x)?String(x):"—";
  const elapsed=value=>{
    if(!Number.isFinite(value)||value<0)return "—";
    const sec=Math.round(value/1000);
    if(sec<60)return sec+" s";
    if(sec<3600)return Math.floor(sec/60)+" min "+sec%60+" s";
    return Math.floor(sec/3600)+" h "+Math.floor(sec%3600/60)+" min";
  };
  const beforeArenaArchive=checkedAt=>{
    const at=Date.parse(checkedAt||"");
    if(!Number.isFinite(at))return false;
    const local=new Intl.DateTimeFormat("en-GB",{
      timeZone:"Europe/Paris",hour:"2-digit",minute:"2-digit",hourCycle:"h23"
    }).format(new Date(at)).split(":").map(Number);
    return local.length===2&&local.every(Number.isFinite)&&
      local[0]*60+local[1]<20*60+17;
  };
  const arenaHistoryLabel=(value,checkedAt)=>
    ["missing","missing-day"].includes(value)&&beforeArenaArchive(checkedAt)?
      "Archivage prévu à 20h17":label(value);
  function tile(parent,title,headline,detail,kind="neutral"){
    const card=node("article",null,parent,"collection-tile collection-"+kind);
    node("strong",title,card);
    node("div",headline,card,"collection-metric");
    node("p",detail,card);
  }
  const label=v=>({
    running:"En cours",complete:"Terminée",partial:"Partielle",
    completed:"Terminée", "completed-with-gaps":"Terminée avec lacunes",
    scanning:"Indexation R2",checking:"Vérification des données",
    "up-to-date":"À jour",cooldown:"En pause",
    "not-started":"Non démarrée",ready:"Programmée",disabled:"Désactivée",
    "not-configured":"Non configurée",archived:"Archivé",
    missing:"Absent",expired:"Expiré",valid:"Manifeste présent",
    "in-progress":"En cours","missing-pages":"Pages manquantes",
    "partial-consent":"Terminée · partages limités",
    "awaiting-connection":"En attente de connexion",
    "connection-unavailable":"Connexion à rétablir",
    connected:"Connectée",
    "complete-co-members":"Roster personnel en attente",
    "on-demand":"À la demande","not-verified":"Non vérifié",
    "archived-unindexed":"Archive brute, non indexée",
    "awaiting-initial-archive":"En attente de l'archive initiale",
    "awaiting-initial-completion":"Archive initiale en cours",
    "awaiting-phase2":"En attente de la phase 2",
    "not-yet-observed":"Pas encore observé",
    unavailable:"État indisponible"
  })[v]||v||"Inconnu";

  // MSF alliance names may contain <#RRGGBB> or <color=...> markup.
  // Render the color on the name only; never interpret source text as HTML.
  function allianceNameParts(value){
    const raw=String(value??"");
    const colors={red:"#ff0000",orange:"#ff8800",yellow:"#ffff00",
      green:"#008000",blue:"#0000ff",purple:"#800080",white:"#ffffff",
      black:"#000000"};
    let color=null;
    const cleaned=raw.replace(/<#[0-9a-f]{6}>|<color\s*=\s*[^>]*>|<\/color>/gi,marker=>{
      const hex=/^<#([0-9a-f]{6})>$/i.exec(marker);
      const tag=/^<color\s*=\s*([^>]*)>$/i.exec(marker);
      if(hex)color="#"+hex[1];
      if(tag){
        const value=tag[1].trim().replace(/^["']|["']$/g,"").toLowerCase();
        if(/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(value))
          color=value;
        else if(Object.hasOwn(colors,value))color=colors[value];
      }
      return "";
    }).replace(/\s+/g," ").trim().replace(/^(LoSP\s+){2,}/i,"LoSP ");
    const match=/^(LoSP\s+)(.+)$/i.exec(cleaned);
    return {prefix:match?.[1]||"",name:match?.[2]||cleaned,color};
  }
  function allianceTitle(parent,value){
    const parts=allianceNameParts(value);
    const title=node("strong",null,parent,"collection-alliance-name");
    if(parts.prefix)node("span",parts.prefix,title);
    const name=node("span",parts.name,title);
    if(parts.color)name.style.color=parts.color;
  }
  function renderProgress(parent,metric,description){
    if(!metric||!Number.isSafeInteger(metric.done)||
       !Number.isSafeInteger(metric.total)||metric.total<=0||
       metric.done<0||metric.done>metric.total)return;
    const text=metric.done+" / "+metric.total;
    const track=node("progress",null,parent,"collection-progress");
    track.max=metric.total;track.value=metric.done;
    track.setAttribute("aria-label",description+" : "+text);
    node("small",description+" : "+text+" ("+
      Math.round(metric.done*100/metric.total)+" %)",parent,"collection-progress-label");
  }
  function renderFileCatalog(parent,catalog){
    node("h3","Inventaire des fichiers et horaires de collecte",parent);
    if(catalog?.status!=="ok"||!Array.isArray(catalog.rows)){
      node("p","Inventaire indisponible ; aucune collecte n'est supposée réussie.",parent);
      return;
    }
    node("h4","Progression des campagnes enregistrées dans R2",parent);
    const monitors=node("div",null,parent,"collection-grid");
    for(const monitor of catalog.monitors||[]){
      const card=node("article",null,monitors,"collection-alliance");
      node("strong",monitor.title,card);
      node("p",label(monitor.status),card,"collection-monitor-status");
      renderProgress(card,monitor.progress,
        monitor.id==="game"?"URLs vérifiées":
        monitor.id==="player"?"Comptes OAuth traités":"Membres traités");
      node("p",(monitor.lastAtLabel||"Dernière activité")+
        " : "+time(monitor.lastAt),card);
      if(monitor.nextAt)node("p","Prochaine passe : "+time(monitor.nextAt),card);
      node("p",monitor.detail,card,"collection-caveat");
    }
    node("p","Les barres représentent des compteurs réels de la campagne, pas "+
      "la totalité des données accessibles sur MSF. Le dénominateur /game "+
      "peut évoluer quand de nouvelles URLs sont découvertes. "+
      "Actualiser la vue après un passage Cron pour lire le nouveau checkpoint.",
      parent,"collection-caveat");
    node("p","« Automatique ? » décrit les collectes programmées en fonctionnement courant. "+
      "Pour /game, l’archive initiale manuelle est historique : le différentiel est automatique le lundi à 01:00 et le jeudi à 13:00 (Europe/Paris). "+
      "Chemins entre {accolades} = modèles de fichiers ; autres horaires UTC.",parent,"collection-caveat");
    const controls=node("div",null,parent,"controls");
    const searchLabel=node("label","Recherche",controls);
    const search=node("input",null,searchLabel);
    search.type="search";search.placeholder="Route, fichier ou contenu…";
    const groupLabel=node("label","Source",controls);
    const group=node("select",null,groupLabel);
    for(const g of ["Toutes",...new Set(catalog.rows.map(x=>x.group))]){
      const option=node("option",g,group);option.value=g;
    }
    const counter=node("p",null,parent,"collection-caveat");
    const scroll=node("div",null,parent,"scroll");
    const table=node("table",null,scroll,"collection-file-table");
    const head=node("tr",null,node("thead",null,table));
    for(const col of ["Famille","Route API / source","Fichier(s) R2","Contenu",
      "Collecte automatique ?","Quand ? (UTC)","État observé",
      "Preuve disponible","Dernière capture"])
      node("th",col,head);
    const body=node("tbody",null,table);
    function redraw(){
      const q=search.value.trim().toLocaleLowerCase("fr-FR");
      const filtered=catalog.rows.filter(r=>
        (group.value==="Toutes"||r.group===group.value)&&
        (!q||[r.group,r.source,r.file,r.contains,r.when,r.evidence,r.note]
          .some(x=>String(x||"").toLocaleLowerCase("fr-FR").includes(q))));
      body.replaceChildren();
      for(const info of filtered){
        const tr=node("tr",null,body);
        node("td",info.group,tr);
        node("td",info.source,tr);
        node("td",info.file,tr);
        const desc=node("td",info.contains,tr);
        if(info.note)node("small",info.note,desc);
        node("td",info.automatic?(info.enabled?"Oui":"Non · désactivé"):
          "Non · manuel",tr);
        node("td",info.when,tr);
        const activity=node("td",null,tr);
        node("strong",label(info.activity?.status),activity);
        if(info.activity?.lastAt)node("small","Dernier signal : "+
          time(info.activity.lastAt),activity);
        if(info.activity?.scope==="global")
          node("small","État global du collecteur, pas de cette route",activity);
        renderProgress(activity,info.activity?.progress,"Couverture R2");
        node("td",info.evidence,tr);
        node("td",time(info.lastAt),tr);
      }
      counter.textContent=filtered.length+" ligne(s) sur "+catalog.rows.length;
      if(!filtered.length)node("tr","Aucun résultat",body);
    }
    search.addEventListener("input",redraw);
    group.addEventListener("change",redraw);
    redraw();
    node("p",catalog.note,parent,"collection-caveat");
  }
  function render(data){
    output.replaceChildren();
    const r=data.rosters||{},sched=data.rosterScheduler||{},
      timing=data.rosterTiming||{};
    const alliances=Array.isArray(r.alliances)?r.alliances:[];
    const validManifests=alliances.filter(x=>x.snapshot==="valid").length;
    const fullManifests=alliances.filter(x=>
      x.snapshot==="valid"&&x.manifestCoverage==="all-members").length;
    // Completion means ALL authorized rosters plus the OAuth owner's roster.
    // A member's opt-out does not make an otherwise complete campaign fail.
    const authorizedDone=alliances.filter(a=>
      ["complete","partial-consent"].includes(a.progress)&&
      Number.isSafeInteger(a.completed)&&Number.isSafeInteger(a.eligible)&&
      a.completed===a.eligible&&a.personalFilePresent===true).length;
    const progress=alliances.filter(x=>x.progress==="in-progress").length;
    const player=data.player||{},pers=data.personal||{};
    const f=Array.isArray(pers.families)?pers.families:[];
    const g=data.game||{},o=data.oauth||{};
    const diff=data.gameDifferential||{};
    const arena=data.arena||{},arenaSummary=arena.summary||{};
    const cards=node("div",null,output,"collection-grid");
    tile(cards,"Rosters des alliances",
      authorizedDone+"/"+count(r.approvedCount)+" collectes accessibles terminées",
      "Collecte automatique : "+label(sched.status)+
        " · "+progress+" alliance(s) en progression"+
        " · "+validManifests+" manifeste(s) valide(s) ("+
        fullManifests+" couvrant tous les membres) sur "+
        count(r.approvedCount)+
        " · dernière collecte attestée par manifeste R2 : "+
        time(timing.lastConfirmedCaptureAt)+
        " · dernier passage enregistré au compteur Cron : "+
        time(timing.lastRecordedCronAt||sched.lastTick)+
        (timing.cronCheckpointBehindCapture?
          " (attention : ce compteur est plus ancien que la dernière collecte attestée).":
          ".")+
        " Un membre sans partage n'empêche pas la réussite des rosters autorisés.",
      authorizedDone&&authorizedDone===r.approvedCount?"ok":"warn");
    const archives=f.reduce((n,x)=>n+(x.archived||0),0);
    const eligible=f.reduce((n,x)=>n+(x.eligible||0),0);
    tile(cards,"Arène après récompenses (LoSP + invitées)",
      arena.status==="ok"?
        !arena.due?"Collecte non commencée (prévue à 17h01)":
          count(arenaSummary.receipts)+"/"+count(arenaSummary.total)+" reçus vérifiés":
        "Diagnostic indisponible",
      "Alliances approuvées : "+count(arenaSummary.losp)+" LoSP et "+
        count(arenaSummary.guests)+" invitée(s)."+
        " Historique LoSP : "+arenaHistoryLabel(arena.history?.losp,arena.checkedAt)+
        " · invitées : "+arenaHistoryLabel(arena.history?.guests,arena.checkedAt)+
        ". Diagnostic détaillé dans l’onglet Rosters. Aucun nouvel appel Scopely.",
      arena.status==="ok"&&!arena.due?"neutral":
        arena.status==="ok"&&arenaSummary.total>0&&
        arenaSummary.receipts===arenaSummary.total?"ok":"warn");
        tile(cards,"Données /player personnelles",
      archives+"/"+(pers.status==="ok"?eligible:"—")+" familles vérifiées",
      "Campagne complémentaire : "+label(player.status)+
        " · comptes OAuth actifs en R2 : "+count(pers.accountsActive),
      eligible&&archives===eligible?"ok":"warn");
    const playerPerf=player.performance||{};
    const playerMeasured=playerPerf.status==="recorded";
    tile(cards,"Performances de la campagne /player",
      playerMeasured?count(playerPerf.provider?.gets)+" GET mesurés":
        "En attente d'une campagne instrumentée",
      playerMeasured?
        "Depuis "+time(playerPerf.measuredFrom)+
        (playerPerf.coverage==="partial"?" (mesures partielles). ":
          " (mesures complètes). ")+
        "Durée de campagne : "+elapsed(playerPerf.elapsedMs)+
        " · latence des en-têtes GET : "+elapsed(playerPerf.provider?.fetchMs)+
        " au total · moyenne : "+count(playerPerf.provider?.meanFetchMs)+
        " ms/GET. Traitement/archivage des familles : "+
        elapsed(playerPerf.archive?.workMs)+" ("+
        count(playerPerf.archive?.calls)+" opérations). "+
        "429 : "+count(playerPerf.provider?.http429)+
        " · pauses cumulées : "+elapsed(playerPerf.rateLimit?.waitMs)+
        " · débit 15 min : "+
        (Number.isFinite(playerPerf.last15Minutes?.getsPerMinute)?
          playerPerf.last15Minutes.getsPerMinute.toFixed(2):"—")+" GET/min. "+
        "Mesures limitées aux familles personnelles /player ; les rosters "+
        "des alliances sont collectés séparément.":
        "Le prochain passage actif commencera les statistiques. "+
        "Le compteur requestsToday réserve jusqu'à 10 GET par tick, "+
        "ce n'est pas une limite journalière Scopely.",
      "neutral");
    tile(cards,"Archives /game",
      count(g.archivedResponses)+" réponses",
      "Collecte : "+label(g.status)+
        " · "+count(g.cursor)+"/"+count(g.totalTasks)+
        " tâches · "+count(g.gapCount)+" lacune(s). "+
        "Compteur du checkpoint, objets non vérifiés ici. "+
        "Différentiel lundi/jeudi : "+label(diff.status)+
        " · changements : "+count(diff.changed)+
        " · inchangés : "+count(diff.unchanged)+
        " · échecs : "+count(diff.failed)+
        " · dernière vérification : "+time(diff.lastCheckedAt)+
        " · dernier changement : "+time(diff.lastChangedAt)+
        " · prochaine passe : "+time(diff.nextRunAt),
      g.status==="complete"?"ok":"neutral");
    const perf=diff.performance||{};
    const measured=perf.status==="recorded";
    tile(cards,"Performances du différentiel /game",
      measured?count(perf.provider?.gets)+" GET mesurés":
        "En attente d'une collecte instrumentée",
      measured?
        "Mesures depuis "+time(perf.measuredFrom)+
        (perf.coverage==="partial"?" (campagne déjà entamée). ":
          " (campagne intégrale). ")+
        "Indexation R2 : "+elapsed(perf.scan?.wallMs)+
        " écoulées, "+elapsed(perf.scan?.activeMs)+" actives, "+
        count(perf.scan?.entries)+" entrées parcourues. "+
        "Vérifications : "+elapsed(perf.checking?.wallMs)+" écoulées. "+
        "GET Scopely : "+elapsed(perf.provider?.fetchMs)+" de latence totale, "+
        elapsed(perf.provider?.bodyMs)+" de lecture des réponses, "+
        count(perf.provider?.meanFetchMs)+" ms/GET en moyenne. "+
        "Débit sur 15 minutes : "+
        (Number.isFinite(perf.last15Minutes?.getsPerMinute)?
          perf.last15Minutes.getsPerMinute.toFixed(2):"—")+" GET/min. "+
        "429 : "+count(perf.provider?.http429)+" · pause cumulée : "+
        elapsed(perf.rateLimit?.waitMs)+". "+
        "Quota : "+count(perf.dailyBudget?.lastUsed)+"/"+
        count(perf.dailyBudget?.lastLimit)+
        " (dernier relevé) · attente cumulée : "+
        elapsed(perf.dailyBudget?.waitMs)+". "+
        "Temps écoulé des phases = passages Cron inclus, pas CPU.":
        "Les mesures débutent à la prochaine activité du collecteur. "+
        "Lecture R2 uniquement, aucun GET Scopely à l'affichage.",
      "neutral");
    tile(cards,"Sessions OAuth",
      count(o.checked)+" contrôlées",
      "Dernier contrôle : "+time(o.checkedAt)+
        " · "+count(o.rotated)+" renouvellement(s) confirmés",
      o.status==="ok"?"ok":"neutral");
    const note=node("p",null,output,"collection-caveat");
    note.textContent="Lecture R2 uniquement (aucun appel Scopely). "+
      "Un manifeste de roster ou le compteur /game ne prouve pas à lui seul "+
      "que tous les fichiers sources sont physiquement présents.";

    renderFileCatalog(output,data.catalog);
    const heading=node("h3","Données /player : preuves d'archivage par famille",output);
    if(pers.status!=="ok"){
      node("p","Inventaire des familles indisponible ; il serait trompeur d'afficher zéro.",output);
    }else{
      const scroll=node("div",null,output,"scroll");
      const table=node("table",null,scroll);
      const tr=node("tr",null,node("thead",null,table));
      for(const col of ["Famille","Archivées","Manquantes","Incomplètes","Sans permission","Origine","Dernière archive"])
        node("th",col,tr);
      const tbody=node("tbody",null,table);
      for(const family of f){
        const row=node("tr",null,tbody);
        const cells=[family.label||family.id,count(family.archived)+"/"+
          count(family.eligible),count(family.missing),count(family.broken),
          count(family.notGranted),
          count(family.automatic)+" auto · "+count(family.manual)+" manuel"+
            (family.provenanceUnknown?" · "+count(family.provenanceUnknown)+" inconnu":""),
          time(family.lastCapture)];
        cells.forEach(v=>node("td",v,row));
      }
      node("p", "Une archive /player n'est comptée que si son manifeste et "+
        "chacune de ses pages sont présents dans R2. Les membres qui ne "+
        "sont pas connectés n'ont pas d'inventaire personnel autorisé.",
        output,"collection-caveat");
    }

    node("h3","Rosters : suivi par alliance approuvée",output);
    if(r.status!=="ok")node("p","Lecture des états des alliances indisponible.",output);
    else if(!alliances.length)node("p","Aucune alliance approuvée trouvée dans R2.",output);
    else{
      const grid=node("div",null,output,"collection-grid");
      for(const a of alliances){
        const article=node("article",null,grid,"collection-alliance");
        allianceTitle(article,a.name);
        node("p","Dernier snapshot : "+label(a.snapshot)+
          " · "+time(a.capturedAt),article);
        node("p","Collecte : "+label(a.progress)+
          " · coéquipiers partageant leur roster : "+
          count(a.completed)+"/"+count(a.eligible)+
          " · roster OAuth : "+(a.personalRosterCollected?
            a.personalFilePresent===true?"fichier présent":
            a.personalFilePresent===false?"fichier introuvable":
            "signalé comme collecté":"non confirmé"),article);
        if(["in-progress","complete","complete-co-members","partial-consent"].includes(a.progress))
          renderProgress(article,{done:a.completed,total:a.eligible},
            "Rosters autorisés traités");
        if(Number.isSafeInteger(a.noShareCount)&&a.noShareCount>0){
          node("p",a.noShareCount+" membre(s) sans partage de roster autorisé "+
            "selon la dernière réponse Scopely, sur "+count(a.observedMembers)+
            " membres observés. "+
            (a.eligible===0?"ATTENTION : aucun roster de coéquipier "+
              "n'est accessible ; seule la fiche personnelle OAuth "+
              "peut être collectée. Vérifier les paramètres de partage "+
              "des membres dans MSF. ":"")+
            (a.progress==="partial-consent"?
              a.snapshot==="valid"&&a.manifestCoverage==="authorized-only"?
                "Manifeste des rosters autorisés présent.":
                "Collecte autorisée terminée ; manifeste de cette campagne "+
                  "encore absent.":""),
            article,"collection-coverage-info");
        }else if(a.snapshot==="missing"&&a.progress==="complete"){
          node("p","Anomalie : campagne indiquée complète, mais manifeste absent. "+
            "Vérifier le diagnostic R2 détaillé.",article,"collection-coverage-warning");
        }else if(a.snapshot==="missing"&&a.progress==="partial-consent"){
          node("p","Collecte autorisée terminée, mais le manifeste de "+
            "cette campagne est absent ; nombre de refus inconnu.",
            article,"collection-coverage-info");
        }else if(a.snapshot==="missing"&&a.progress==="complete-co-members"){
          node("p","Les coéquipiers sont traités, mais le roster personnel "+
            "reste à collecter avant la création du manifeste.",article,
            "collection-coverage-warning");
        }
        node("p","Campagne : "+(a.lastCampaign||"—")+
          " · expire : "+time(a.expiresAt),article);
      }
    }
    node("p","Rosters : la vérification exhaustive des fichiers de chaque "+
      "alliance reste dans l'onglet Rosters. Les équipes partagées "+
      "sont traitées dans la campagne /player, mais ses compteurs "+
      "ne prouvent pas individuellement la présence de tous les fichiers.",
      output,"collection-caveat");
    node("p","Dernière lecture : "+time(data.checkedAt),output,"collection-timestamp");
  }
  async function load(){
    button.disabled=true;
    status.textContent="Vérification des preuves enregistrées dans R2…";
    try{
      const r=await fetch("/admin/api/collection-overview",{
        credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}
      });
      const data=await r.json();
      if(!r.ok)throw Error(data.error||"HTTP "+r.status);
      render(data);
      status.textContent="État réel des archives R2 · "+time(data.checkedAt)+
        " · sans nouvelle collecte";
    }catch(error){
      output.replaceChildren();
      status.textContent="Lecture indisponible : "+error.message+
        ". Aucun état n'est présenté comme collecté sans preuve.";
    }finally{button.disabled=false;}
  }
  button.addEventListener("click",load);
  void load();
})();
