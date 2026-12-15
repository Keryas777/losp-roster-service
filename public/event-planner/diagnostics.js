
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=String(text);return node;};
const date=value=>{const parsed=Date.parse(value||"");return Number.isFinite(parsed)?new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Paris"}).format(parsed):"indisponible";};

function renderRoster(roster){
  const target=$("roster");target.replaceChildren();
  const rows=[["Lecture du roster",roster.stage||roster.status],
    ["Dernière récupération",date(roster.retrievedAt)],
    ["Fin du cache en mémoire",date(roster.expiresAt)],
    ["Personnages reçus",roster.characterCount]];
  for(const [label,value] of rows){const row=el("div","diag-row");row.append(el("span","",label),el("strong","",value));target.append(row);}
}
function renderOAuthObservation(observation){
  const target=$("oauth-observation");target.replaceChildren();
  if(!observation){target.append(el("p","muted","Aucune réponse OAuth récente n’a été observée dans cette session."));return;}
  const source=observation.source==="refresh-response"?"Renouvellement OAuth":"Autorisation OAuth";
  const received=observation.idTokenReceived==="yes"?"oui":
    observation.idTokenReceived==="no"?"non":"non observé";
  const identity=observation.identityAvailable==="claims-present-unverified"
    ?"claim sub présent, non vérifié":"non disponible";
  const alg=typeof observation.algorithm==="string"?observation.algorithm:"indisponible";
  const reason={
    "id-token-not-returned":"Scopely n’a pas renvoyé d’ID token dans cet échange.",
    "id-token-format-invalid":"Le format compact JWT est absent ou invalide.",
    "id-token-json-invalid":"L’en-tête ou le payload JWT n’est pas un JSON valide.",
    "algorithm-not-acceptable":"L’algorithme est absent ou vaut none.",
    "algorithm-not-in-candidate-allowlist":"L’algorithme n’est pas dans la liste candidate RS256/PS256/ES256.",
    "issuer-or-subject-claim-missing":"Le champ iss ou sub manque dans le payload non vérifié.",
    "trusted-issuer-and-key-source-not-configured":"Aucune source d’émetteur et de clés de confiance n’est configurée.",
    "observation-invalid":"L’indicateur reçu est invalide."
  }[observation.reason]||"Échec technique non classé.";
  const rows=[["Échange",source],["ID token reçu",received],
    ["Identité disponible",identity],["iss présent",observation.issuerPresent===true?"oui":"non"],
    ["sub présent",observation.subjectPresent===true?"oui":"non"],["Algorithme annoncé",alg],
    ["Clés de signature","non vérifiées"],["Signature cryptographiquement vérifiée","non"],
    ["Émetteur, audience et temps validés","non"],["Stabilité entre échanges","non vérifiable"],
    ["Motif technique",reason]];
  for(const [label,value] of rows){const row=el("div","diag-row");row.append(el("span","",label),el("strong","",value));target.append(row);}
  target.append(el("p","muted","Les valeurs iss, sub, nonce, aud, exp, kid et le jeton lui-même ne sont ni affichés ni conservés. La vérification cryptographique reste désactivée tant qu’une configuration OIDC de confiance n’a pas été confirmée."));
}
function renderInventories(inventories){
  const target=$("inventory");target.replaceChildren();
  for(const snapshot of inventories||[]){
    const section=el("section","admin-diag-inventory");
    section.append(el("h3","",`${snapshot.itemType} · ${snapshot.status}`));
    section.append(el("p","muted",snapshot.retrievedAt?
      `Reçu en cache le ${date(snapshot.retrievedAt)} · ${snapshot.rowCount} lignes · ${snapshot.pages??"pagination inconnue"} page(s) · ${snapshot.calls} appel(s).`:
      snapshot.itemType==="SHARD"?"Fragments lus uniquement en mémoire pendant la session; le diagnostic cache seul ne les relit pas.":
      "Aucune réponse récente en cache privé."));
    section.append(el("p","row-detail",snapshot.totalVerified?
      `${snapshot.rowCount} lignes reçues sur ${snapshot.total} annoncées; pagination vérifiée.`:
      `Total annoncé : ${snapshot.total??"inconnu"}; pagination non confirmée.`));
    if(snapshot.itemType==="CONSUMABLE"&&snapshot.coverage){
      const coverage=snapshot.coverage,modules=coverage.trainingModules||{};
      section.append(el("p","row-detail",`Or : ${coverage.goldPresent?"identifiée":"absente"} · Noyaux : ${coverage.coresPresent?"identifiés":"absents"} · Modules présents N1–N4 : ${Object.values(modules).filter(Boolean).length}/4 · autres composants : ${coverage.otherRows}.`));
    }else if(snapshot.itemType==="ISOITEM"&&snapshot.coverage){
      const coverage=snapshot.coverage;
      section.append(el("p","row-detail",`Ions identifiés par format : ${coverage.ionCurrencyRows} · cristaux reconnus par format : ${coverage.crystalRows} · lignes non classées : ${coverage.unclassifiedRows}.`));
    }
    if(snapshot.reason)section.append(el("p","warning",`Motif technique : ${snapshot.reason}.`));
    target.append(section);
  }
}
function renderTrainingCosts(source){
  const target=$("inventory"),section=el("section","admin-diag-inventory");
  section.append(el("h3","","Vérification des coûts officiels d’entraînement"));
  for(const item of source?.checks||[]){
    const row=el("div","diag-row");
    row.append(el("span","",`Niveau ${item.from} → ${item.to}`),el("strong","",item.status||"indisponible"));
    section.append(row);
    section.append(el("p","muted",item.status==="known"?
      `${item.costQuality||"coût vérifié"} · ${item.materialCount} matériaux · objet stocké ${date(item.storedAt)} · vérifié ${date(item.checkedAt)}.`:
      `Motif technique : ${item.reason||"inconnu"}.`));
  }
  if(!(source?.checks||[]).length)section.append(el("p","muted","Les sources XP n’ont pas pu être vérifiées."));
  target.append(section);
}
async function renderCatalog(){
  const target=$("catalog");target.replaceChildren();
  try{
    const response=await fetch("/admin/events-planner/data/msf-resource-catalog.json",{cache:"no-store"});
    if(!response.ok)throw Error("catalog-unavailable");
    const data=await response.json(),items=Array.isArray(data.items)?data.items:[];
    const ids=new Set(items.map(item=>item?.id).filter(Boolean));
    target.append(el("p","",`${ids.size} identifiants dans le catalogue statique. Traductions françaises : LoSP, sauf mention explicite dans la source.`));
  }catch{target.append(el("p","muted","Catalogue statique indisponible."));}
}
async function load(){
  $("status").textContent="Lecture des données personnelles déjà en mémoire…";
  try{
    const response=await fetch("/admin/api/event-planner?resource=diagnostics",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
    const body=await response.json();
    if(!response.ok||body.status!=="ok")throw Error("diagnostics-unavailable");
    renderRoster(body.roster);renderOAuthObservation(body.oauthObservation);
    renderInventories(body.inventories);renderTrainingCosts(body.trainingCosts);await renderCatalog();
    $("status").textContent="Diagnostic terminé. Cette page ne relit pas le roster auprès de Scopely.";
  }catch{$("status").textContent="Les diagnostics ne sont pas disponibles. Vérifie la session administrateur et le compte MSF connecté.";}
}
$("reload").addEventListener("click",load);
load();
