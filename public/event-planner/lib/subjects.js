// Résolution du sujet d'un combat avec le catalogue : nom anglais d'un personnage, ou trait (id compact des kits).
import { cleanText } from './classify.js';
import {combatNameKey} from './combat-language.js';

const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
// Official localized team names can differ by punctuation and number from objective text.
// Singularize each word only for validated aliases produced from exact team membership.
const teamAliasKey = (name) => combatNameKey(name).replace(/\./g, "").replace(/[^a-z0-9]+/g, " ").trim()
    .split(/\s+/).map((word) => word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word).join(" ");

// « A.I. Avenger » → AIAvenger · « Tower Challenger IV » → TowerChallenger4 · « Daring Warriors » → DaringWarrior
function traitCandidates(name) {
    const words = cleanText(name).replace(/\./g, '').split(/[\s-]+/).filter(Boolean);
    const last = words[words.length - 1] || '';
    const withNumber = ROMAN[last.toUpperCase()] ? [...words.slice(0, -1), String(ROMAN[last.toUpperCase()])] : words;
    const compact = (list) => list.join('').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
    const singular = withNumber.length ? [...withNumber.slice(0, -1), withNumber[withNumber.length - 1].replace(/s$/i, '')] : withNumber;
    return [...new Set([compact(withNumber), compact(singular)])];
}

/**
 * Index de résolution : characters [{ id, nameEn }] (jouables), traitIds (ids des kits).
 * resolveSubject(subject) → { type: 'any' } | { type: 'character', id } | { type: 'trait', traitId, team }
 *                         | { type: 'unknown', reasonCode: 'ambiguousName' | 'unknownName' }
 */
export function createSubjectResolver({ characters = [], traitIds = [], traits = [], aliases = [] }) {
    const byName = new Map();
    characters.forEach((character) => {
        const key = cleanText(character.nameEn).toLowerCase();
        if (key) byName.set(key, [...(byName.get(key) || []), character.id]);
    });
    const traitByCompact = new Map();
    const addTrait=(name,id)=>{
        if(typeof name!=='string')return;
        const key=traitCandidates(name)[0];
        if(!key)return;
        const previous=traitByCompact.get(key);
        traitByCompact.set(key,previous&&previous!==id?null:previous===null?null:id);
    };
    for(const id of traitIds)if(typeof id==='string')addTrait(id,id);
    for (const trait of traits) {
        if(typeof trait?.id!=='string') continue;
        for(const name of [trait.id,trait.name,trait.nameEn,trait.nameFr])addTrait(name,trait.id);
    }
    const findTrait = (name) => traitCandidates(name).map((key) => traitByCompact.get(key)).find(Boolean) || null;

    const aliasIndex=new Map();
    for(const alias of aliases){
      const key=teamAliasKey(alias.name);
      if(!aliasIndex.has(key))aliasIndex.set(key,alias);
      else if(aliasIndex.get(key)?.traitId!==alias.traitId)aliasIndex.set(key,null);
    }
    const normalizedNames=new Map();
    for(const c of characters)for(const name of [c.nameEn,c.nameFr,c.name]){
      if(!name)continue;const key=combatNameKey(name);
      if(!normalizedNames.has(key))normalizedNames.set(key,new Set());
      normalizedNames.get(key).add(c.id);
    }
    return function resolveSubject(subject) {
        const alias=aliasIndex.get(teamAliasKey(subject.name));
        if(alias)return {type:'team',name:alias.name,traitId:alias.traitId,characters:alias.characters,all:subject.type==='team'||subject.all===true};
        if (subject.type === 'any') return { type: 'any' };
        if (subject.type === 'team' || subject.type === 'trait') {
            const traitId = findTrait(subject.name);
            const team=aliases.find(a=>a.traitId===traitId);
            if(team&&subject.type==='team')return {type:'team',name:team.name,traitId,characters:team.characters,all:true};
            return traitId ? { type: 'trait', traitId, team: subject.type === 'team' } : { type: 'unknown', reasonCode: 'unknownTrait' };
        }
        const localized=normalizedNames.get(combatNameKey(subject.name));
        if(localized?.size===1)return {type:'character',id:[...localized][0]};
        if(localized?.size>1)return {type:'unknown',reasonCode:'ambiguousName'};
        const ids = byName.get(cleanText(subject.name).toLowerCase()) || [];
        if (ids.length > 1) return { type: 'unknown', reasonCode: 'ambiguousName' };
        if (ids.length === 1) return { type: 'character', id: ids[0] };
        // Resolve a list only when every named character is independently known.
        const names=subject.name.split(/,\s*|\s+and\s+/i).filter(Boolean);
        if(names.length>1){
            const matches=names.map(name=>byName.get(cleanText(name).toLowerCase())||[]);
            if(matches.every(match=>match.length===1))return {type:'characters',ids:[...new Set(matches.flat())]};
        }
        const traitId = findTrait(subject.name);
        const team=aliases.find(a=>a.traitId===traitId);
        if(team)return {type:'team',name:team.name,traitId,characters:team.characters,all:subject.all===true};
        return traitId ? { type: 'trait', traitId, team: false } : { type: 'unknown', reasonCode: 'unknownName' };
    };
}
