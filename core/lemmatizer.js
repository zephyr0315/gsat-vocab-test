// ==========================================================================
// core/lemmatizer.js — 不規則變化、詞尾還原、英美拼法與文章單字比對引擎
// ==========================================================================
window.AppCore = window.AppCore || {};

(function() {
  const IRR = {
    was: ['be'], were: ['be'], been: ['be'], being: ['be'], is: ['be'], are: ['be'], am: ['be']
  };

  const IRR_LIST = [
    'arise arose arisen', 'awake awoke awoken', 'be was were been being is are am',
    'bear bore borne born', 'beat beat beaten', 'become became', 'begin began begun',
    'bend bent', 'bet bet', 'bid bid', 'bind bound', 'bite bit bitten',
    'bleed bled', 'blow blew blown', 'break broke broken', 'breed bred',
    'bring brought', 'broadcast broadcast', 'build built', 'burn burnt', 'burst burst',
    'buy bought', 'cast cast', 'catch caught', 'choose chose chosen', 'cling clung',
    'come came', 'cost cost', 'creep crept', 'cut cut', 'deal dealt', 'dig dug',
    'do does did done', 'draw drew drawn', 'dream dreamt', 'drink drank drunk',
    'drive drove driven', 'dwell dwelt', 'eat ate eaten', 'fall fell fallen',
    'feed fed', 'feel felt', 'fight fought', 'find found', 'flee fled',
    'fling flung', 'fly flew flown', 'forbid forbade forbidden', 'forecast forecast',
    'forget forgot forgotten', 'forgive forgave forgiven', 'forsake forsook forsaken',
    'freeze froze frozen', 'get got gotten', 'give gave given', 'go went gone',
    'grind ground', 'grow grew grown', 'hang hung', 'have has had', 'hear heard',
    'hide hid hidden', 'hit hit', 'hold held', 'hurt hurt', 'keep kept',
    'kneel knelt', 'knit knit', 'know knew known', 'lay laid', 'lead led',
    'lean leant', 'leap leapt', 'learn learnt', 'leave left', 'lend lent',
    'let let', 'lie lay lain', 'light lit', 'lose lost', 'make made',
    'mean meant', 'meet met', 'mislead misled', 'mistake mistook mistaken',
    'misunderstand misunderstood', 'mow mown', 'overcome overcame', 'overdo overdid overdone',
    'overhear overheard', 'overtake overtook overtaken', 'overthrow overthrew overthrown',
    'pay paid', 'prove proven', 'put put', 'quit quit', 'read read',
    'ride rode ridden', 'ring rang rung', 'rise rose risen', 'run ran',
    'saw sawn', 'say said', 'see saw seen', 'seek sought', 'sell sold',
    'send sent', 'set set', 'sew sewn', 'shake shook shaken', 'shave shaven',
    'shed shed', 'shine shone', 'shoot shot', 'show shown', 'shrink shrank shrunk',
    'shut shut', 'sing sang sung', 'sink sank sunk', 'sit sat', 'slay slew slain',
    'sleep slept', 'slide slid', 'sling slung', 'slit slit', 'smell smelt',
    'sow sown', 'speak spoke spoken', 'speed sped', 'spell spelt', 'spend spent',
    'spill spilt', 'spin spun', 'spit spat', 'split split', 'spoil spoilt',
    'spread spread', 'spring sprang sprung', 'stand stood', 'steal stole stolen',
    'stick stuck', 'sting stung', 'stink stank stunk', 'stride strode stridden',
    'strike struck stricken', 'string strung', 'strive strove striven',
    'swear swore sworn', 'sweep swept', 'swell swollen', 'swim swam swum',
    'swing swung', 'take took taken', 'teach taught', 'tear tore torn',
    'tell told', 'think thought', 'throw threw thrown', 'thrust thrust',
    'tread trod trodden', 'undergo underwent undergone', 'understand understood',
    'undertake undertook undertaken', 'undo undid undone', 'upset upset',
    'wake woke woken', 'wear wore worn', 'weave wove woven', 'weep wept',
    'win won', 'wind wound', 'withdraw withdrew withdrawn', 'withhold withheld',
    'withstand withstood', 'wring wrung', 'write wrote written',
    // Irregular plurals & comparatives & pronouns
    'child children', 'man men', 'woman women', 'foot feet', 'tooth teeth',
    'goose geese', 'mouse mice', 'ox oxen', 'person people',
    'life lives', 'knife knives', 'wife wives', 'leaf leaves', 'wolf wolves',
    'thief thieves', 'shelf shelves', 'half halves', 'calf calves', 'loaf loaves',
    'self selves', 'scarf scarves', 'phenomenon phenomena', 'criterion criteria',
    'analysis analyses', 'crisis crises', 'basis bases', 'thesis theses',
    'hypothesis hypotheses', 'oasis oases', 'medium media', 'datum data',
    'bacterium bacteria', 'stimulus stimuli', 'curriculum curricula',
    'good better best', 'bad worse worst', 'far farther farthest further furthest',
    'little less least', 'much more most', 'many more most',
    'he him his himself', 'she her hers herself', 'i me my mine myself',
    'we us our ours ourselves', 'they them their theirs themselves',
    'it its itself', 'you your yours yourself yourselves'
  ];

  for (const line of IRR_LIST) {
    const parts = line.split(/\s+/);
    const base = parts[0];
    for (let i = 1; i < parts.length; i++) {
      const f = parts[i];
      if (!IRR[f]) IRR[f] = [];
      if (!IRR[f].includes(base)) IRR[f].push(base);
    }
  }

  // Common British -> American spelling pairs
  const UK_TO_US = [
    [/our$/, 'or'],      // colour -> color, favour -> favor
    [/ours$/, 'ors'],
    [/ise$/, 'ize'],     // organise -> organize
    [/ised$/, 'ized'],
    [/ising$/, 'izing'],
    [/ises$/, 'izes'],
    [/isation$/, 'ization'],
    [/re$/, 'er'],       // centre -> center, theatre -> theater
    [/lled$/, 'led'],    // cancelled -> canceled, travelled -> traveled
    [/lling$/, 'ling'],  // cancelling -> canceling
    [/ller$/, 'ler'],    // traveller -> traveler
    [/ence$/, 'ense'],   // defence -> defense, licence -> license
    [/ogue$/, 'og'],     // dialogue -> dialog, catalogue -> catalog
    [/mme$/, 'm']        // programme -> program
  ];

  function hasPos(group, posRegex) {
    if (!posRegex) return true;
    return group.senses.some(s => posRegex.test(s.pos));
  }

  function lookupRaw(wordMap, raw) {
    const w = raw
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/(n't|'(s|ve|re|ll|d|m)|')$/, '');
    if (!w) return [];

    const out = [];
    const seen = new Set();
    const addCandidate = (base, posRegex) => {
      const groups = wordMap.get(base);
      if (!groups) return;
      for (const g of groups) {
        if (posRegex && !hasPos(g, posRegex)) continue;
        if (!seen.has(g.key)) {
          seen.add(g.key);
          out.push(g);
        }
      }
    };

    // 1. Exact match
    addCandidate(w, null);
    if (out.length) return out;

    // 2. Irregular forms
    if (IRR[w]) {
      for (const b of IRR[w]) addCandidate(b, null);
      if (out.length) return out;
    }

    // 3. British -> American exact fallback
    for (const [re, rep] of UK_TO_US) {
      if (re.test(w)) {
        const us = w.replace(re, rep);
        addCandidate(us, null);
        if (out.length) return out;
      }
    }

    // 4. Inflectional / derivational rules (checked in strict order)
    const tryRule = (re, reps, posRegex) => {
      if (out.length) return;
      if (!re.test(w)) return;
      for (const rep of reps) {
        const cand = w.replace(re, rep);
        if (cand.length < 2) continue;
        addCandidate(cand, posRegex);
        if (!out.length) {
          // Try UK->US on stem too (e.g., organised -> organise -> organize)
          for (const [ure, urep] of UK_TO_US) {
            if (ure.test(cand)) addCandidate(cand.replace(ure, urep), posRegex);
          }
        }
      }
    };

    // Nouns & Verbs -s/-es/-ies
    tryRule(/ies$/, ['y'], /\b(n|v)\./i);
    tryRule(/ves$/, ['f', 'fe'], /\bn\./i);
    tryRule(/es$/, ['', 'e'], /\b(n|v)\./i);
    tryRule(/s$/, [''], /\b(n|v)\./i);

    // Verbs -ed / -ing
    tryRule(/ied$/, ['y'], /\bv\./i);
    tryRule(/icked$/, ['ic'], /\bv\./i);
    tryRule(/icking$/, ['ic'], /\bv\./i);
    tryRule(/([b-df-hj-np-tv-z])\1(ed|ing)$/, ['$1'], /\bv\./i);
    tryRule(/ed$/, ['', 'e'], /\bv\./i);
    tryRule(/ying$/, ['ie'], /\bv\./i);
    tryRule(/ing$/, ['', 'e'], /\bv\./i);

    // Adjectives -er / -est
    tryRule(/ier$/, ['y'], /\badj\./i);
    tryRule(/iest$/, ['y'], /\badj\./i);
    tryRule(/([b-df-hj-np-tv-z])\1(er|est)$/, ['$1'], /\badj\./i);
    tryRule(/(er|est)$/, ['', 'e'], /\badj\./i);

    // Adverbs -ly -> base adj (only if adverb itself isn't in DB)
    tryRule(/ily$/, ['y'], /\badj\./i);
    tryRule(/ally$/, ['', 'al'], /\badj\./i);
    tryRule(/ly$/, ['', 'le'], /\badj\./i);

    return out;
  }

  window.AppCore.Lemmatizer = {
    lookup(wordMap, raw) {
      return lookupRaw(wordMap, raw);
    },

    // Resolve derived exam option words (e.g. initially->initial, seasonal->season, disputable->dispute, causal->cause)
    // back to their Level 1-6 headword so exam intel links cleanly onto L1-6 entries!
    resolveDerivedBases(rawWord, wordMap) {
      const w = String(rawWord || '').trim().toLowerCase();
      if (!w || !wordMap) return [];
      const found = [];
      const pushIfIn = (cand) => {
        if (cand && cand.length >= 2 && wordMap.has(cand) && !found.includes(cand)) {
          found.push(cand);
        }
      };

      // Direct & standard lemmatizer first
      pushIfIn(w);
      const std = lookupRaw(wordMap, w);
      for (const g of std) pushIfIn(g.lower);
      if (found.length) return found;

      // Derivational suffix rules covering CEEC L1-6 base-word conventions
      const rules = [
        [/ily$/, ['y']],
        [/ally$/, ['', 'al']],
        [/ly$/, ['', 'le', 'e']],
        [/able$/, ['', 'e']],
        [/ible$/, ['', 'e']],
        [/ful$/, ['', 'e']],
        [/less$/, ['', 'e']],
        [/ious$/, ['y', 'e', '']],
        [/ous$/, ['', 'e']],
        [/al$/, ['', 'e']],
        [/ation$/, ['ate', 'e', '']],
        [/tion$/, ['te', 't', '']],
        [/ment$/, ['', 'e']],
        [/ness$/, ['', 'y']],
        [/ing$/, ['', 'e']],
        [/ed$/, ['', 'e']],
        [/er$/, ['', 'e']],
        [/$/, ['y']] // crisp -> crispy
      ];

      for (const [re, reps] of rules) {
        if (!re.test(w)) continue;
        for (const rep of reps) {
          const c = w.replace(re, rep);
          pushIfIn(c);
        }
        if (found.length) break;
      }
      return found;
    },


    // Analyze full article text against VocabDB
    // activeLevelSet: Set of levels currently enabled for highlight OR notes
    analyzeArticle(text, vocabDB, activeLevelSet) {
      const wordMap = vocabDB.wordMap;
      const foundMap = new Map(); // group.key -> record
      const missSet = new Set();
      const tokenSpans = [];      // [{ start, end, text, type: 'hit'|'miss', groupKey?, level? }]
      const levelUniqueSets = { '1': new Set(), '2': new Set(), '3': new Set(), '4': new Set(), '5': new Set(), '6': new Set(), '附錄': new Set() };

      // Split into sentences for context lookup
      const sentenceSpans = [];
      const sentRe = /[^.!?\n。！？]+[.!?。！？]*["”’']?/g;
      let sm;
      while ((sm = sentRe.exec(text)) !== null) {
        sentenceSpans.push({ start: sm.index, end: sm.index + sm[0].length, text: sm[0].trim() });
      }

      const getSentenceAt = (pos) => {
        for (const s of sentenceSpans) {
          if (pos >= s.start && pos <= s.end) return s.text;
        }
        return '';
      };

      // Scan tokens in text
      const wordRe = /[A-Za-zÀ-ÿ]+(?:['’\-][A-Za-zÀ-ÿ]+)*/g;
      let m;
      while ((m = wordRe.exec(text)) !== null) {
        const rawTok = m[0];
        const baseOffset = m.index;
        const directCands = lookupRaw(wordMap, rawTok);

        // If hyphenated and full form not found, split by hyphen
        const pieces = [];
        if (rawTok.includes('-') && directCands.length === 0) {
          let cursor = baseOffset;
          for (const part of rawTok.split('-')) {
            if (part) pieces.push({ tok: part, start: cursor, end: cursor + part.length });
            cursor += part.length + 1;
          }
        } else {
          pieces.push({ tok: rawTok, start: baseOffset, end: baseOffset + rawTok.length });
        }

        for (const p of pieces) {
          const cands = (pieces.length === 1) ? directCands : lookupRaw(wordMap, p.tok);
          if (cands.length === 0) {
            const cleanLower = p.tok.toLowerCase().replace(/[’‘]/g, "'").replace(/(n't|'(s|ve|re|ll|d|m)|')$/, '');
            if (cleanLower.length > 2 && !/^[A-Z]/.test(p.tok) && !/^\d+$/.test(cleanLower)) {
              missSet.add(cleanLower);
              tokenSpans.push({
                start: p.start,
                end: p.end,
                text: p.tok,
                type: 'miss',
                missWord: cleanLower
              });
            }
            continue;
          }

          // Count across all levels (using primary/lowest level of word, plus any matched level)
          const primaryGrp = cands[0];
          if (primaryGrp && levelUniqueSets[primaryGrp.level]) {
            levelUniqueSets[primaryGrp.level].add(primaryGrp.lower);
          }

          // Pick the best candidate matching activeLevelSet (if any)
          const matchedGrp = cands.find(g => activeLevelSet.has(g.level));
          if (!matchedGrp) continue;

          if (!foundMap.has(matchedGrp.key)) {
            foundMap.set(matchedGrp.key, {
              group: matchedGrp,
              firstForm: p.tok,
              forms: new Set([p.tok]),
              firstPos: p.start,
              contextSent: getSentenceAt(p.start),
              included: true,
              selectedSenseIds: new Set(matchedGrp.senses.map(s => s.id))
            });
          } else {
            foundMap.get(matchedGrp.key).forms.add(p.tok);
          }

          tokenSpans.push({
            start: p.start,
            end: p.end,
            text: p.tok,
            type: 'hit',
            groupKey: matchedGrp.key,
            level: matchedGrp.level
          });
        }
      }

      const allLevelCounts = {};
      for (const [lv, set] of Object.entries(levelUniqueSets)) {
        allLevelCounts[lv] = set.size;
      }

      return {
        items: [...foundMap.values()],
        miss: [...missSet].sort(),
        tokenSpans,
        allLevelCounts
      };
    }
  };
})();
