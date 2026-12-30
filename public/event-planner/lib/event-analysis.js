import {catalogResourceForLabel} from "./classify.js";
import * as msfEventLibrary from './index.js';

const DAY_SECONDS = 24 * 3600;
const MAX_LEVERS = 3;
const MAX_PLAYER_LEVEL = 110;   // niveau de joueur maximal du jeu : plafond du niveau des personnages
const TRAIT_SQUAD_SIZE = 5;     // Taille maximale d'une équipe de combat.
// ISO-8 class levels are cumulative 1–20, with five levels per tier. This matches the shared MSF ISO display contract: tier = ceil(level / 5), within-tier level = ((level - 1) % 5) + 1.
const ISO_LEVELS_PER_TIER = 5;
const isoThreshold = (isoTier, isoLevel) => (isoTier - 1) * ISO_LEVELS_PER_TIER + isoLevel;
const isoTierLevel = (value) => {
    const isoTier = Math.max(1, Math.ceil(value / ISO_LEVELS_PER_TIER));
    return { isoTier, isoLevel: value - (isoTier - 1) * ISO_LEVELS_PER_TIER };
};

const partsInZone = (formatter, epochMs) => Object.fromEntries(formatter.formatToParts(new Date(epochMs))
    .filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]));

function localMidnightEpoch(year, month, day, formatter) {
    const target = Date.UTC(year, month - 1, day);
    let guess = target;
    for (let attempt = 0; attempt < 4; attempt += 1) {
        const parts = partsInZone(formatter, guess);
        const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
        const correction = target - represented;
        if (correction === 0) return guess;
        guess += correction;
    }
    const check = partsInZone(formatter, guess);
    return check.year === year && check.month === month && check.day === day && check.hour === 0 && check.minute === 0 ? guess : null;
}

// Estimate boundaries at midnight in the browser's local zone. The upstream response
// does not establish Scopely's reset hour; the UI labels this as an uncertain estimate.
// The current day's login is excluded because its completion state is not in this response.
export function countDailyResetWindows(nowSeconds, endSeconds, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', limit = 366) {
    if (!Number.isFinite(nowSeconds) || !Number.isFinite(endSeconds) || endSeconds <= nowSeconds) return 0;
    let formatter;
    try {
        formatter = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
    } catch {
        return null;
    }
    const nowMs = nowSeconds * 1000;
    const endMs = endSeconds * 1000;
    const current = partsInZone(formatter, nowMs);
    const nextDate = new Date(Date.UTC(current.year, current.month - 1, current.day + 1));
    let next = localMidnightEpoch(nextDate.getUTCFullYear(), nextDate.getUTCMonth() + 1, nextDate.getUTCDate(), formatter);
    if (next == null) return null;
    let count = 0;
    const maximum = Math.min(366, Math.max(0, Math.ceil(Number(limit) || 0)));
    while (next < endMs && count < maximum) {
        count += 1;
        const afterBoundary = partsInZone(formatter, next + 1000);
        const followingDate = new Date(Date.UTC(afterBoundary.year, afterBoundary.month - 1, afterBoundary.day + 1));
        next = localMidnightEpoch(followingDate.getUTCFullYear(), followingDate.getUTCMonth() + 1, followingDate.getUTCDate(), formatter);
        if (next == null) return null;
    }
    return count;
}

const cleanText = (value = '') => String(value).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

// Niveau ISO continu d'un personnage du roster : niveau de sa classe active (0 sans classe)
function isoValue(rosterEntry) {
    const iso8 = rosterEntry?.iso8;
    if (!iso8 || typeof iso8 !== 'object' || Array.isArray(iso8)) return null;
    const active = typeof iso8.active === 'string' ? iso8.active.trim() : '';
    if (!active) return null;
    const raw = iso8[active];
    if (raw === 0 || raw === '0') return 0;
    const value = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : NaN);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

const ROSTER_FIELDS = { yellowStars: 'activeYellow', redStars: 'activeRed', gearTier: 'gearTier', level: 'level', iso: 'iso8' };
const rosterValue = (kind, rosterEntry, abilityType = null) => {
    if (kind === 'iso') return isoValue(rosterEntry);
    const field = kind === 'ability' ? abilityType : ROSTER_FIELDS[kind];
    const value = field ? rosterEntry?.[field] : null;
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
};

// Keep character requirements independent from the event counter and cost data.
export function requirementFacts(rosterEntry, requirements={}, rosterKnown=true){
    return Object.entries(ROSTER_FIELDS).filter(([code])=>Number.isSafeInteger(requirements[code])&&requirements[code]>=0)
      .map(([code,field])=>{
        const have=rosterKnown?rosterValue(code,rosterEntry):null,need=requirements[code];
        return {code,have,need,missing:have===null?null:Math.max(0,need-have),
          status:have===null?'unknown':have>=need?'met':'unmet'};
      });
}

// Première exigence non remplie (ordre : possession, étoiles, équipement, niveau), ou null
function unmetRequirement(rosterEntry, requirements) {
    if (!rosterEntry) return { code: 'notOwned' };
    for (const [code, field] of Object.entries(ROSTER_FIELDS)) {
        if (requirements[code] == null) continue;
        const have = rosterValue(code, rosterEntry);
        if (have === null) return { code: 'statUnavailable', field, need: requirements[code] };
        if (have < requirements[code]) return { code, have, need: requirements[code] };
    }
    return null;
}

export function normalizeTierRewards(tier, fallbackTier = null) {
    const preferred=tier?.rewards||{},fallback=fallbackTier?.rewards||{};
    const select=(primary,secondary)=>{
        if(Array.isArray(primary)&&primary.length)return primary;
        if(Array.isArray(secondary)&&secondary.length)return secondary;
        if(Array.isArray(primary))return primary;
        return Array.isArray(secondary)?secondary:[];
    };
    const allOf=select(preferred.allOf,fallback.allOf);
    const anyOf=select(preferred.anyOf,fallback.anyOf);
    const semanticFields=["type","starLevel","yellowStars","redStars","diamondLevel","diamonds",
        "promotion","rank","isoTier","isoLevel","phase","tier","rarity","classId","starColor","promotionType",
        "rewardType","characterRewardType","isUnlock","unlock","fragments"];
    const normalize=(items,choice)=>items.map((reward) => {
        const item = reward.item || reward;
        const normalized={ id:item.id||null,name: cleanText(item.name || ''), characterId: item.characterId || null,
            quantity: reward.quantity ?? null, icon: item.icon || null, premium:Boolean(reward.isPremium||item.isPremium),
            choice };
        for(const field of semanticFields){
            const value=item[field]??reward[field];
            if(typeof value==="string"||typeof value==="number"||typeof value==="boolean")normalized[field]=value;
        }
        return normalized;
    });
    return [...normalize(allOf,false),...normalize(anyOf,true)];
}

export function mapObjectiveDirectRewards(entry,index,objective,frObjective,eventId,scoringRows){
    const value=Number(entry?.rewardTier),rewardTier=Number.isSafeInteger(value)&&value>0?value:null;
    if(!rewardTier)return {};
    const owners=(scoringRows||[]).filter(row=>Number(row?.rewardTier)===rewardTier);
    const stable=entry?.id??entry?.scoringId??entry?.objectiveId??entry?.key??index;
    const common={objectiveRewardId:String(eventId)+":"+String(stable)+":"+rewardTier,directRewardTier:rewardTier-1};
    if(owners.length!==1)return {...common,directRewards:[],directRewardDataKnown:false,directRewardMapping:"ambiguous"};
    const tierKey=String(rewardTier-1),enTier=objective?.tiers?.[tierKey],frTier=frObjective?.tiers?.[tierKey];
    const hasStructure=tier=>Array.isArray(tier?.rewards?.allOf)||Array.isArray(tier?.rewards?.anyOf);
    const known=hasStructure(enTier)||hasStructure(frTier);
    const rewards=known?normalizeTierRewards(frTier,enTier).filter(reward=>
        typeof reward.id==="string"&&!reward.id.startsWith("EVTA_META_")):[];
    const progress=objective?.progress||{};
    const claimed=Array.isArray(progress.claimedTiers)?progress.claimedTiers.includes(rewardTier-1):null;
    const claimable=Array.isArray(progress.claimableTiers)?progress.claimableTiers.includes(rewardTier-1):null;
    return {...common,directRewards:rewards,directRewardDataKnown:known,
        directRewardClaimState:{claimed,claimable}};
}

// Plusieurs méthodes sous un même plafond : acceptées seulement si aucune n'est liée au roster
function mergeClassified(list) {
    if (list.length === 1) return list[0];
    if (list.length > 1 && list.every((item) => item.kind === 'spend' &&
      item.resource === list[0].resource && (item.resource || item.resourceLabel === list[0].resourceLabel))) return list[0];
    if (list.length > 1 && list.every((item) => ['free', 'login'].includes(item.kind))) return { kind: 'free' };
    return { kind: 'unknown', reasonCode: list.length > 1 ? 'multiMethod' : 'noText' };
}

function uniqueScoringRows(rows) {
    const seen = new Set();
    return rows.map((entry, index) => ({ entry, index })).filter(({ entry, index }) => {
        const identity = entry?.id ?? entry?.scoringId ?? entry?.key ?? entry?.objectiveId;
        // A shared scoring ID can contain distinct counters. Only collapse
        // identical records, including their methods and progress.
        const signature = JSON.stringify([identity, entry?.rewardTier, entry?.soFar, entry?.cap, entry?.target, entry?.method,
            entry?.methods?.map((method) => [method?.description, method?.points])]);
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
    });
}
function objectiveIdentity(value) {
    return value?.id ?? value?.objectiveId ?? value?.scoringId ?? value?.key ?? null;
}
function correspondingRow(sourceRows, translatedRows, sourceIndex) {
    const source=sourceRows?.[sourceIndex];
    if(!source)return null;
    const identity=objectiveIdentity(source);
    if(identity!==null&&identity!==undefined){
        const matches=(translatedRows||[]).filter(row=>String(objectiveIdentity(row))===String(identity));
        if(matches.length===1)return matches[0];
        const occurrence=sourceRows.slice(0,sourceIndex).filter(row=>String(objectiveIdentity(row))===String(identity)).length;
        return matches[occurrence]||null;
    }
    return translatedRows?.[sourceIndex]||null;
}

// Copy only observed personal counters. Match by stable identity, or by a
// unique scoring signature when the provider omits IDs. Never infer zero.
function scoringMatchKey(row){
    const id=row?.id??row?.scoringId??row?.key??row?.objectiveId;
    if(id!==null&&id!==undefined)return "id:"+String(id);
    const methods=(row?.methods||[]).map(m=>[m?.description, m?.points]);
    return methods.length&&Number.isFinite(row?.cap)
      ? JSON.stringify([row.cap,row.rewardTier??null,methods]) : null;
}
export function withPersonalScoring(event, sources=[], {preferSources=false}={}){
    if(!event?.milestone)return event;
    const original=event.milestone.scoring?.cappedScorings;
    if(!Array.isArray(original))return event;
    const valid=n=>Number.isSafeInteger(n)&&n>=0;
    const copyCounter=(row,source)=>{
      const {progressInferred,...rest}=row;
      return {...rest,soFar:source.soFar,...(source.progressInferred?{progressInferred:source.progressInferred}:{})};
    };
    const candidates=sources.filter(source=>source&&String(source.id)===String(event.id)).flatMap(source=>{
      const milestone=source.milestone;
      const objective=milestone?.brackets?.find(b=>b?.objective)?.objective;
      return [milestone?.scoring?.cappedScorings,objective?.cappedScorings].filter(Array.isArray);
    });
    const structural=r=>r?.rewardTier!=null&&Number.isFinite(r?.cap)&&Array.isArray(r?.methods)
      ?JSON.stringify([r.cap,r.rewardTier,r.methods.map(m=>m?.points)]):null;
    const match=(row,rows)=>{
      const key=scoringMatchKey(row);
      if(!key||original.filter(r=>scoringMatchKey(r)===key).length!==1)return null;
      let matches=rows.filter(r=>scoringMatchKey(r)===key);
      if(!matches.length&&!key.startsWith("id:")){
        const shape=structural(row);
        if(shape&&original.filter(r=>structural(r)===shape).length===1)
          matches=rows.filter(r=>!scoringMatchKey(r)?.startsWith("id:")&&structural(r)===shape);
      }
      return matches.length===1&&valid(matches[0].soFar)&&
        (row.cap==null||matches[0].cap==null||row.cap===matches[0].cap)?matches[0]:null;
    };
    const merged=original.map(row=>{
      // The first source may be a newer personal list. Older sources can
      // complete missing values, but cannot overwrite a known detail value.
      if(valid(row?.soFar)){
        const source=sources[0];
        const latest=preferSources&&source&&String(source.id)===String(event.id)?source.milestone:null;
        const latestRows=[latest?.scoring?.cappedScorings,latest?.brackets?.find(b=>b?.objective)?.objective?.cappedScorings].filter(Array.isArray);
        const newer=latestRows.map(rows=>match(row,rows)).find(Boolean);
        return newer?copyCounter(row,newer):row;
      }
      const found=candidates.map(rows=>match(row,rows)).find(Boolean);
      return found?copyCounter(row,found):row;
    });
    let brackets=event.milestone.brackets;
    const latest=preferSources?sources.find(source=>source&&String(source.id)===String(event.id)):null;
    const latestBrackets=latest?.milestone?.brackets;
    if(Array.isArray(brackets)&&Array.isArray(latestBrackets)){
      brackets=brackets.map((bracket,index)=>{
        const id=bracket?.id;
        const matches=id!=null?latestBrackets.filter(b=>b?.id===id):[];
        const other=matches.length===1?matches[0]:null;
        const objective=bracket?.objective,source=other?.objective;
        if(!objective||!source||(objective.id!=null&&source.id!=null&&objective.id!==source.id)||
          !valid(source.progress?.points))return bracket;
        return {...bracket,objective:{...objective,progress:{...objective.progress,...source.progress}}};
      });
    }
    return {...event,milestone:{...event.milestone,brackets,scoring:{...event.milestone.scoring,cappedScorings:merged}}};
}

/**
 * Analyse d'un événement à jalons. Entrées : l'événement en anglais (analyse) et en français (libellés), le roster
 * (/player/v1/roster), le catalogue [{ id, nameEn, nameFr, portrait, traits }], l'heure courante (secondes) et le module
 * lib/msf-events déjà chargé, le stock connu (facultatif). Sortie { supported: false } si l'événement n'a ni progression ni sources de points.
 */
export function analyzeMilestoneEvent({ eventEn, eventFr, roster = [], rosterKnown = true, characters = [], traitCatalog = [], teamAliases = [], resourceCatalog = null, now = Math.floor(Date.now() / 1000), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', msfEvents = msfEventLibrary, stock = null, combatAvailability = null }) {
    const milestone = eventEn?.milestone;
    const scoring = milestone?.scoring || {};
    const bracketIndex = (milestone?.brackets || []).findIndex((bracket) => bracket?.objective && typeof bracket.objective === 'object');
    const objective = milestone?.brackets?.[bracketIndex]?.objective;
    const capped = uniqueScoringRows(scoring.cappedScorings || []);
    const scoringRows=capped.map(({entry})=>entry);
    const methods = scoring.methods || [];
    if (!objective || (capped.length === 0 && methods.length === 0)) return { supported: false, reason: 'no-scoring-data' };

    const { classifyObjective, createSubjectResolver, RESOURCES, HYPOTHESES } = msfEvents;
    const frScoring = eventFr?.milestone?.scoring || {};
    const enBrackets=milestone?.brackets||[],frBrackets=eventFr?.milestone?.brackets||[];
    const frBracket=correspondingRow(enBrackets,frBrackets,bracketIndex);
    const frObjective = frBracket?.objective || {};
    const charactersById = new Map(characters.map((character) => [character.id, character]));
    const resolveSubject = createSubjectResolver({ characters, traitIds: [...new Set(characters.flatMap((character) => character.traits || []))], traits: traitCatalog, aliases:teamAliases });
    const rosterById = new Map((Array.isArray(roster) ? roster : []).filter((entry) => entry?.id).map((entry) => [entry.id, entry]));
    const progress = objective.progress && typeof objective.progress === 'object' ? objective.progress : {};
    const offset = Number.isFinite(Number(progress.completionOffset)) ? Number(progress.completionOffset) : 0;
    // An alliance milestone's personal counters do not establish collective progress.
    const collective=milestone.type==='alliance';
    const progressKnown = !collective && typeof progress.points === 'number' && Number.isFinite(progress.points);
    const knownScoringRows = capped.map((row) => row.entry).filter((entry) => Number.isSafeInteger(entry?.soFar) && entry.soFar >= 0);
    const unknownScoringRows = capped.length - knownScoringRows.length;
    // Maddoxx's event view sums capped scoring counters when the aggregate objective score is absent.
    // Use that fallback only when every capped row is numeric; a partial sum is never treated as a total.
    const scoringTotalKnown = !collective && capped.length > 0 && unknownScoringRows === 0;
    const scoringTotal = scoringTotalKnown ? knownScoringRows.reduce((total, entry) => total + entry.soFar, 0) : null;
    const points = progressKnown ? progress.points : scoringTotal;
    const pointTotalKnown = progressKnown || scoringTotalKnown;
    const progressState = collective ? 'unavailable' : progressKnown ? 'available' : scoringTotalKnown ? 'estimated' : knownScoringRows.length ? 'partial' : 'unknown';
    const reportedActionPoints = knownScoringRows.length ? knownScoringRows.reduce((total, entry) => total + entry.soFar, 0) : null;
    const completedTierKnown = !collective && typeof progress.completedTier === 'number' && Number.isFinite(progress.completedTier);
    const claimableTiersKnown = !collective && Array.isArray(progress.claimableTiers);
    const eventEnd = Number(eventEn.endTime);
    const eventLoginActions = capped.some(({ entry }) => (entry.methods || []).some((method) => classifyObjective(method.description).kind === 'login'));
    const daysLeft = Number.isFinite(eventEnd) ? Math.max(0, Math.ceil((eventEnd - now) / DAY_SECONDS)) : 0;
    const unparsed = [];

    const characterRef = (id) => {
        const character = charactersById.get(id);
        return { id, name: character?.nameFr || character?.nameEn || id, portrait: character?.portrait || null };
    };
    const resourceFields = (key) => (key ? { resource: key, resourceLabel: RESOURCES[key]?.label?.fr || key } : { resource: null, resourceLabel: null });

    // --- Actions plafonnées ---
    const actions = [];
    capped.forEach(({ entry, index }) => {
        const entryMethods = entry.methods || [];
        const labelEn = entryMethods.map((method) => cleanText(method.description)).join(' / ');
        const frEntry=correspondingRow(scoring.cappedScorings||[],frScoring.cappedScorings||[],index);
        const label = (frEntry?.methods || []).map((method) =>
          String(method.description||"").replace(/<[^>]*>/g,"").trim()).join(' / ') || labelEn;
        const capKnown = typeof entry.cap === 'number' && Number.isFinite(entry.cap) && entry.cap > 0;
        const progressKnown = !collective && Number.isSafeInteger(entry.soFar) && entry.soFar >= 0;
        const cap = capKnown ? entry.cap : null;
        const progressSoFar = progressKnown ? entry.soFar : null;
        const remaining = capKnown && progressKnown ? Math.max(0, cap - progressSoFar) : null;
        let parsed = mergeClassified(entryMethods.map((method,index) => {
            const primary=classifyObjective(method.description);
            const translated=frEntry?.methods?.[index]?.description;
          if(translated&&(primary.kind==='unknown'||primary.kind==='spend'&&!primary.resource)){
            const localized=classifyObjective(translated);
            if(localized.kind!=='unknown')return localized;
          }
          return primary;
        }));
        if(parsed.kind==='spend'&&!parsed.resource){
          const item=catalogResourceForLabel(parsed.resourceLabel,resourceCatalog,
            /^(?:des|les|le|la|un|une|l')\b/i.test(parsed.resourceLabel||"")?"fr":"en")||
            catalogResourceForLabel(parsed.resourceLabel,resourceCatalog,"fr");
          if(item)parsed={...parsed,resource:item.id,resourceLabel:item.names?.fr||item.nameFr||parsed.resourceLabel};
        }
        const pointsPerAction = Math.max(0, ...entryMethods.map((method) => Number(method.points) || 0));
        const remainingActions = parsed.kind === 'login' && remaining !== null && pointsPerAction > 0 ? Math.ceil(remaining / pointsPerAction) : null;
        // Without a published reset schedule, count at most remaining 24-hour
        // periods. Today's availability is unknown and is not included.
        const calendarWindows = parsed.kind === 'login' && Number.isFinite(eventEnd) ? countDailyResetWindows(now, eventEnd, timeZone, 366) : null;
        const loginResetWindows = calendarWindows === null ? null : Math.min(calendarWindows, Math.max(0, Math.ceil((eventEnd-now)/DAY_SECONDS)));
        // Maddoxx expose isPremium comme indication de la ligne; cela ne décide pas si elle est faisable gratuitement.
        const premium = Boolean(entry.isPremium);
        const skip = (reason) => unparsed.push({ source: 'capped', index, label, labelEn, reason, premium,
            cap, progress:progressSoFar, remaining, progressState:remaining===null?'unknown':'available' });
        // Completion belongs to this counter. It takes precedence over
        // interpretation, roster eligibility, costs and reset availability.
        if (remaining === 0) {
            const resolved=parsed.kind==='fight'?resolveSubject(parsed.subject):null;
            const character=resolved?.type==='character'?characterRef(resolved.id):null;
            const subject=resolved?.type==='trait'?{type:'trait',traitId:resolved.traitId,team:resolved.team}:
                resolved?.type==='character'?{type:'character'}:null;
            actions.push({index,kind:parsed.kind,mode:parsed.mode||null,modes:parsed.modes||[],label,labelEn,premium,character,subject,
                ...(parsed.unlockPrerequisite?{unlockPrerequisite:parsed.unlockPrerequisite}:{}),
                ...mapObjectiveDirectRewards(entry,index,objective,frObjective,eventEn?.id,scoringRows),
                interpretationState:parsed.kind==='unknown'?'unrecognized':'recognized',completionState:'completed',
                eligibilityState:'not-evaluated',progressState:'available',requirements:parsed.requirements||{},resource:null,resourceLabel:null,pointsPerAction,
                cap,progress:progressSoFar,remaining:0,remainingActions:0,loginResetWindows:parsed.kind==='login'?loginResetWindows:null,fightsLeft:0,
                doablePoints:0,status:'done',reason:null,confidence:'sure',assumptions:[]});
            return;
        }
        if (parsed.kind === 'unknown') return skip(parsed.reasonCode);
        if (['earn', 'meta', 'upgrade'].includes(parsed.kind)) return skip(parsed.kind === 'upgrade' ? 'unknownForm' : parsed.kind);

        let character = null;
        let subject = null;
        let unmet = null;
        const assumptions = [];
        let requirementDetails=[];
        const requirements={...(parsed.requirements||{})};
        if(Number.isSafeInteger(requirements.isoTier)&&Number.isSafeInteger(requirements.isoLevel)&&
          requirements.isoTier>=1&&requirements.isoTier<=4&&requirements.isoLevel>=1&&requirements.isoLevel<=5)
            requirements.iso=isoThreshold(requirements.isoTier,requirements.isoLevel);
        if (parsed.kind === 'fight') {
            const resolved = resolveSubject(parsed.subject);
            if (resolved.type === 'unknown') return skip(resolved.reasonCode);
            if (resolved.type === 'character') {
                character = characterRef(resolved.id);
                subject = { type: 'character' };
                requirementDetails=requirementFacts(rosterById.get(resolved.id),requirements,rosterKnown);
                unmet = rosterKnown ? unmetRequirement(rosterById.get(resolved.id), requirements) : { code: 'rosterUnavailable' };
            } else if (resolved.type === 'team') {
                const members=resolved.characters.map(characterRef);
                subject={type:'team',name:resolved.name,traitId:resolved.traitId,characters:members,all:resolved.all};
                const eligible=resolved.characters.filter(id=>rosterById.has(id)&&!unmetRequirement(rosterById.get(id),requirements));
                if(!rosterKnown)unmet={code:'rosterUnavailable'};
                else if(resolved.all&&eligible.length!==members.length)unmet={code:'traitShort',have:eligible.length,traitId:resolved.traitId};
                else if(!eligible.length)unmet={code:'traitShort',have:0,traitId:resolved.traitId};
                else character=null;
            } else if (resolved.type === 'characters') {
                subject = {type:'characters',characters:resolved.ids.map(characterRef)};
                requirementDetails=resolved.ids.map(id=>({character:characterRef(id),facts:requirementFacts(rosterById.get(id),requirements,rosterKnown)}));
                const missing=resolved.ids.find(id=>!rosterById.has(id));
                if(!rosterKnown)unmet={code:'rosterUnavailable'};
                else if(missing)unmet={code:'notOwned'};
                else unmet=resolved.ids.map(id=>unmetRequirement(rosterById.get(id),requirements)).find(Boolean)||null;
            } else if (resolved.type === 'any') {
                subject = { type: 'any' };
                const fits = [...rosterById.values()].some((rosterEntry) => !unmetRequirement(rosterEntry, requirements));
                if (!rosterKnown) unmet = { code: 'rosterUnavailable' };
                else if (!fits) unmet = { code: 'noCharacter', need: requirements };
            } else {
                subject = { type: 'trait', traitId: resolved.traitId, team: resolved.team };
                assumptions.push(HYPOTHESES.traitFightFullSquad);
                const entries=[...rosterById.values()];
                const have=entries.filter(entry=>(charactersById.get(entry.id)?.traits||[]).includes(resolved.traitId)
                    && !unmetRequirement(entry,requirements)).length;
                const incomplete=entries.some(entry=>{
                    const character=charactersById.get(entry.id);
                    return !character||character.traitsKnown===false||!Array.isArray(character.traits);
                });
                if (!rosterKnown) unmet = { code: 'rosterUnavailable' };
                else if (incomplete || resolved.team || (have>0&&have<TRAIT_SQUAD_SIZE))
                    unmet={code:'traitDataUnavailable',have,traitId:resolved.traitId};
                else if (!have) unmet={code:'traitShort',have,traitId:resolved.traitId};
            }
        } else if (parsed.kind === 'external') {
            unmet = { code: 'external', detail: parsed.reasonCode };
        }

        const isSpend = parsed.kind === 'spend' || parsed.kind === 'spendEnergy';
        // resource : dépense dont la faisabilité dépend des ressources (inconnues ici), hors points faisables
        // A role-specific battle needs evidence of remaining attempts. Without
        // it, keep the official objective visible and exclude it from free gains.
        if(!unmet&&parsed.combatRole&&parsed.kind==='fight'){
            const available=combatAvailability?.[parsed.mode]?.[parsed.combatRole];
            if(!Number.isSafeInteger(available)||available<0)unmet={code:'combatAvailabilityUnknown'};
            else if(available===0)unmet={code:'combatUnavailable'};
        }
        if(!unmet&&parsed.requiresAvailability){
            const available=combatAvailability?.[parsed.mode]?.[parsed.combatRole||"complete"];
            if(!Number.isSafeInteger(available)||available<0)unmet={code:'combatAvailabilityUnknown'};
            else if(available===0)unmet={code:'combatUnavailable'};
        }
        const status = remaining === 0 ? 'done' : remaining === null || ['rosterUnavailable','statUnavailable','traitDataUnavailable','combatAvailabilityUnknown','combatUnavailable'].includes(unmet?.code) || (parsed.kind === 'login' && loginResetWindows === 0) || (parsed.kind === 'login' && loginResetWindows == null) ? 'unknown' : isSpend ? 'resource' : unmet ? 'blocked' : 'doable';
        const availableCombats=parsed.combatRole?combatAvailability?.[parsed.mode]?.[parsed.combatRole]:
            parsed.requiresAvailability?combatAvailability?.[parsed.mode]?.[parsed.combatRole||"complete"]:null;
        const doablePoints = status !== 'doable' ? 0
            : parsed.kind === 'login' ? Math.min(remaining, loginResetWindows * pointsPerAction)
            : Number.isSafeInteger(availableCombats)?Math.min(remaining,availableCombats*pointsPerAction):remaining;
        // Dépenses : progression aussi en unités de la ressource (soFar arrondi en dessous, reste et plafond au-dessus)
        const units = isSpend && pointsPerAction > 0 && remaining !== null ? {
            soFarUnits: Math.floor(progressSoFar / pointsPerAction), capUnits: Math.ceil(cap / pointsPerAction), remainingUnits: Math.ceil(remaining / pointsPerAction)
        } : {};
        actions.push({
            index, kind: parsed.kind, mode: parsed.mode || null, modes: parsed.modes || [], label, labelEn, premium, character, subject,
            ...(parsed.unlockPrerequisite?{unlockPrerequisite:parsed.unlockPrerequisite}:{}),
            ...mapObjectiveDirectRewards(entry,index,objective,frObjective,eventEn?.id,scoringRows),
            progressState: progressKnown && capKnown ? 'available' : 'unknown',
            interpretationState:'recognized',completionState:remaining===null?'unknown':'incomplete',
            eligibilityState:['rosterUnavailable','statUnavailable','traitDataUnavailable','combatAvailabilityUnknown','combatUnavailable'].includes(unmet?.code)?'unknown':unmet?'unmet':'eligible',
            requirements, combatRole:parsed.combatRole||null,winRequired:parsed.winRequired===true,requirementDetails, ...resourceFields(parsed.resource), resourceLabel: RESOURCES[parsed.resource]?.label?.fr || parsed.resourceLabel || null,
            unit: parsed.unit || (isSpend ? 'resource' : parsed.kind === 'login' ? 'login' : 'combat'), pointsPerAction, cap, progress: progressSoFar, remaining, ...units,
            remainingActions, loginResetWindows,
            fightsLeft: parsed.kind !== 'login' && remaining !== null && pointsPerAction > 0 && !isSpend ? Math.ceil((status === 'doable' ? doablePoints : remaining) / pointsPerAction) : null,
            doablePoints, status, reason: ['blocked', 'unknown'].includes(status) ? unmet : null,
            confidence: assumptions.length ? 'estimate' : 'sure', assumptions
        });
    });

    // Groupes : un combat fait avancer toutes les lignes faisables qu'il remplit (même personnage ou trait, même mode)
    const groupsByKey = new Map();
    actions.forEach((action) => {
        const key = action.character ? `${action.character.id}|${action.mode}|${action.combatRole||''}|${Boolean(action.winRequired)}`
            : action.kind==='spend'||action.kind==='spendEnergy' ? `spend|${action.resource||action.resourceLabel||action.index}`
            : action.subject?.type === 'trait' ? `trait:${action.subject.traitId}|${action.mode}`
            : action.kind==='mode' ? `mode|${action.mode}|${action.unit}|${action.combatRole||''}|${Boolean(action.winRequired)}`
            : `${action.kind}|${action.index}`;
        if (!groupsByKey.has(key)) {
            const rosterEntry = action.character && rosterById.get(action.character.id);
            const stats = rosterEntry ? Object.fromEntries(Object.entries(ROSTER_FIELDS).map(([code, field]) => [code, rosterValue(code,rosterEntry)])) : null;
            groupsByKey.set(key, { key, kind: action.kind, mode: action.mode, character: action.character, stats, actions: [] });
        }
        groupsByKey.get(key).actions.push(action.index);
    });
    const actionByIndex = new Map(actions.map((action) => [action.index, action]));
    const groups = [...groupsByKey.values()].map((group) => {
        const members=group.actions.map(index=>actionByIndex.get(index));
        const active=members.filter(action=>action.status!=='done');
        const doable=active.filter(action=>action.status==='doable');
        const status=doable.length?'doable':active.some(action=>action.status==='unknown')?'unknown':
            active.some(action=>action.status==='resource')?'resource':active.length?'blocked':'done';
        return {
            ...group,status,activeActions:active.map(action=>action.index),completedCount:members.length-active.length,
            representativeIndex:(active.find(action=>action.status===status)||active[0]||members[0])?.index,
            nextFightValue: doable.reduce((total, action) => total + action.pointsPerAction, 0),
            fightsLeft: doable.length ? Math.max(...doable.map((action) => action.fightsLeft || 0))
                : status==='unknown'?null:0,
            doablePoints: doable.reduce((total, action) => total + action.doablePoints, 0)
        };
    }).sort((a, b) => (b.nextFightValue - a.nextFightValue) || (b.doablePoints - a.doablePoints));

    // --- Paliers ---
    const frTiers = frObjective.tiers || {};
    const tiers = Object.entries(objective.tiers || {})
        .map(([key, tier]) => {
            const localizedTier=frTiers[key];
            const hasRewardData=value=>Array.isArray(value?.rewards?.allOf)||Array.isArray(value?.rewards?.anyOf);
            return {tier:Number(key)+offset,goal:Number(tier.goal)||0,
                rewards:normalizeTierRewards(localizedTier,tier),
                rewardDataKnown:hasRewardData(localizedTier)||hasRewardData(tier)};
        })
        .sort((a, b) => a.tier - b.tier);
    const tierFor = (total) => tiers.filter((tier) => tier.goal <= total).reduce((best, tier) => Math.max(best, tier.tier), 0);
    const nextTierAfter = (total) => tiers.find((tier) => tier.goal > total) || null;
    const doablePoints = actions.reduce((total, action) => total + action.doablePoints, 0);
    const projected = pointTotalKnown ? points + doablePoints : null;
    const next = pointTotalKnown ? nextTierAfter(points) : null;
    const afterReachable = pointTotalKnown ? nextTierAfter(projected) : null;

    // --- Sources sans plafond : leviers du roster, dépenses sans plafond, sources hors roster ---
    const uncapped = methods.map((method, index) => ({
        index, points: Number(method.points) || 0,
        label: cleanText(correspondingRow(methods,frScoring.methods||[],index)?.description || method.description),
        labelEn: cleanText(method.description),
        parsed: (() => {
            const primary=classifyObjective(method.description);
            const translated=correspondingRow(methods,frScoring.methods||[],index)?.description;
            return primary.kind==='unknown'&&translated?classifyObjective(translated):primary;
        })()
    }));
    uncapped.filter((method) => method.parsed.kind === 'unknown')
        .forEach((method) => unparsed.push({ source: 'uncapped', index: method.index, label: method.label, labelEn: method.labelEn, reason: method.parsed.reasonCode }));
    const thresholdOf = (parsed) => (parsed.target === 'iso' ? isoThreshold(parsed.isoTier, parsed.isoLevel) : parsed.threshold);
    // Niveau des personnages plafonné par le niveau de joueur maximal (110) : les seuils au-delà sont ignorés
    const thresholds = uncapped.filter((method) => method.parsed.kind === 'upgrade'
        && !(method.parsed.target === 'level' && method.parsed.threshold > MAX_PLAYER_LEVEL))
        .map((method) => ({ ...method, kind: method.parsed.target,
            abilityType: method.parsed.abilityType || null, threshold: thresholdOf(method.parsed) }));
    const levers = [];
    const strategyLevers = [];
    thresholds.forEach((method) => {
        const { kind, threshold, abilityType } = method;
        const field = ROSTER_FIELDS[kind];
        let best = null;
        rosterById.forEach((rosterEntry, id) => {
            const current = rosterValue(kind, rosterEntry, abilityType);
            // An absent roster value is unknown, not level 0. Do not
            // turn that missing data into a free upgrade recommendation.
            if (current === null || current >= threshold || !charactersById.has(id)) return;
            // Toutes les sources du même type franchies entre la valeur actuelle et le seuil
            const crossed = thresholds
                .filter((other) => other.kind === kind && (kind !== 'ability' || other.abilityType === abilityType)
                    && other.threshold > current && other.threshold <= threshold)
                .map((other) => ({ kind, ...(abilityType ? { ability: abilityType } : {}),
                    threshold: other.threshold, points: other.points }));
            const uncappedPoints = crossed.reduce((total, other) => total + other.points, 0);
            // Actions plafonnées de ce personnage qui deviennent faisables (aucune action n'exige d'ISO)
            const isoClass=kind==="iso"?rosterEntry?.iso8:null;
            const upgraded = kind==="iso"&&typeof isoClass?.active==="string"&&
                Number.isSafeInteger(isoClass[isoClass.active])
                ?{...rosterEntry,iso8:{...isoClass,[isoClass.active]:threshold}}
                :field?{...rosterEntry,[field]:threshold}:rosterEntry;
            const unlockedActions = !field ? [] : actions
                .filter((action) => action.character?.id === id && action.status === 'blocked' && !unmetRequirement(upgraded, action.requirements))
                .map((action) => ({ index: action.index, points: action.remaining }));
            const unlockedCappedPoints = unlockedActions.reduce((total, action) => total + action.points, 0);
            const candidate = { kind, ...(abilityType ? { ability: abilityType } : {}),
                character: characterRef(id), from: current, to: threshold, steps: threshold - current,
                uncappedPoints, unlockedCappedPoints, gain: uncappedPoints + unlockedCappedPoints, crossed, unlockedActions };
            strategyLevers.push(candidate);
            if (kind === 'iso') Object.assign(candidate, { fromIso: isoTierLevel(current), toIso: isoTierLevel(threshold) });
            if (!best || candidate.steps < best.steps || (candidate.steps === best.steps && candidate.uncappedPoints + candidate.unlockedCappedPoints > best.uncappedPoints + best.unlockedCappedPoints)) best = candidate;
        });
        if (best) {
            const gain = best.uncappedPoints + best.unlockedCappedPoints;
            levers.push({ ...best, gain, reachableTierAfter: tierFor(projected + gain), assumptions: [] });
        }
    });
    // A blocked named-character objective can also be unlocked by a verified
    // roster threshold, even when the event has no uncapped upgrade-scoring
    // line. Keep only upgrades that actually satisfy every requirement on at
    // least one action; a single star or gear change must not imply that a
    // combat is ready when another prerequisite remains unmet.
    const requirementLevers = new Map();
    for (const action of actions) {
        if (action.status !== 'blocked' || !action.character?.id ||
            !['yellowStars', 'gearTier', 'level'].includes(action.reason?.code)) continue;
        const kind = action.reason.code;
        const field = ROSTER_FIELDS[kind];
        const id = action.character.id;
        const rosterEntry = rosterById.get(id);
        const from = rosterValue(kind, rosterEntry);
        const to = action.requirements?.[kind];
        if (from == null || !Number.isSafeInteger(to) || to <= from) continue;
        const upgraded = { ...rosterEntry, [field]: to };
        const unlockedActions = actions
            .filter((candidate) => candidate.status === 'blocked' &&
                candidate.character?.id === id &&
                !unmetRequirement(upgraded, candidate.requirements))
            .map((candidate) => ({ index: candidate.index, points: candidate.remaining }));
        if (!unlockedActions.some((candidate) => candidate.index === action.index)) continue;
        if (levers.some((lever) => lever.kind === kind && lever.character?.id === id &&
            lever.from === from && lever.to === to)) continue;
        const key = `${id}|${kind}|${from}|${to}`;
        const previous = requirementLevers.get(key);
        if (previous) {
            const merged = new Map(previous.unlockedActions.map((item) => [item.index, item]));
            unlockedActions.forEach((item) => merged.set(item.index, item));
            previous.unlockedActions = [...merged.values()];
            previous.unlockedCappedPoints = previous.unlockedActions.reduce((total, item) => total + item.points, 0);
            previous.gain = previous.unlockedCappedPoints;
            previous.reachableTierAfter = tierFor(projected + previous.gain);
        } else {
            const gain = unlockedActions.reduce((total, item) => total + item.points, 0);
            requirementLevers.set(key, { kind, character: characterRef(id), from, to, steps: to - from,
                crossed: [], uncappedPoints: 0, unlockedActions, unlockedCappedPoints: gain,
                gain, reachableTierAfter: tierFor(projected + gain), assumptions: [],
                source: 'blocked-objective-requirement' });
        }
    }
    levers.push(...requirementLevers.values());
    strategyLevers.push(...requirementLevers.values());
    levers.sort((a, b) => (b.gain - a.gain) || (a.steps - b.steps));
    strategyLevers.sort((a, b) => (b.gain - a.gain) || (a.steps - b.steps) ||
        String(a.character?.id || '').localeCompare(String(b.character?.id || '')) || a.kind.localeCompare(b.kind));

    // Dépenses sans plafond : affichées avec les ressources, jamais additionnées (pas de plafond)
    const uncappedResources = uncapped.filter((method) => ['spend', 'spendEnergy'].includes(method.parsed.kind))
        .map(({ index, label, labelEn, points: pointsPerUnit, parsed }) => ({ index, label, labelEn, pointsPerUnit, ...resourceFields(parsed.resource) }));
    const upgradeSources = uncapped.filter(method => method.parsed.kind === 'upgrade')
        .map(({ index, parsed, points:pointsPerAction }) => ({ index, ...parsed, pointsPerAction }));
    // Hors roster : achats, orbes, battle pass, gains, sous-événements, et formes liées au roster sans plafond (rares)
    const offRoster = uncapped.filter((method) => !['unknown', 'upgrade', 'spend', 'spendEnergy'].includes(method.parsed.kind))
        .map(({ index, label, points: methodPoints }) => ({ index, label, points: methodPoints }));

    const result = {
        supported: true,
        event: {
            id: eventEn.id, type: eventEn.type, milestoneType: milestone.type || null, endTime: Number(eventEn.endTime) || null, daysLeft,
            points, reportedActionPoints:collective?null:reportedActionPoints, progressState, collective,
            completedTierKnown, claimableTiersKnown,
            currentTier: completedTierKnown ? progress.completedTier + offset : null,
            nextTier: next?.tier ?? null, toNextTier: next ? next.goal - points : null,
            doablePoints, resourcePoints: actions.filter((action) => action.status === 'resource' && action.remaining != null).reduce((total, action) => total + action.remaining, 0),
            reachableTier: pointTotalKnown ? tierFor(projected) : null, toTierAfterReachable: afterReachable ? afterReachable.goal - projected : null,
            claimableTiers: claimableTiersKnown ? progress.claimableTiers.map((tier) => Number(tier) + offset) : null,
            claimableTiersPremium: Array.isArray(progress.claimableTiersPremium) ? progress.claimableTiersPremium.map((tier) => Number(tier) + offset) : null
        },
        actions,
        groups,
        tiers,
        levers: levers.slice(0, MAX_LEVERS),
        strategyLevers,
        strategyCandidateOverflow: 0,
        uncappedResources,
        uncappedSources:uncapped.map(({index,label,points,parsed})=>({index,label,points,kind:parsed.kind})),
        upgradeSources,
        offRoster,
        unparsed,
        loginResetTimeZone: eventLoginActions ? timeZone : null
    };
    // Plan (étapes 2 et 3) : palier assuré, besoins des paliers suivants, limités par le stock connu ({ [ressource]: { value, source } })
    result.plan = pointTotalKnown ? msfEvents.planEvent(result, { now, stock })
        : { status: 'unavailable', reason: 'progress-unavailable', secure: null, steps: [] };
    return result;
}
