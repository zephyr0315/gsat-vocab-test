// ==========================================================================
// core/db-loader.js — 精簡雙庫核心（僅載入 Level 1–6 詞庫與歷屆詞彙題庫）
// 支援：雙庫跨表自動關聯、瀏覽器即時匯入 CSV、一鍵匯出新版 .js 永久更新
// ==========================================================================
window.AppCore = window.AppCore || {};

window.AppCore.LEVEL_META = {
  '1':   { key: '1',   label: 'L1',  full: 'Level 1', cls: 'lv-1', hexBg: 'E2E8F0', hexTx: '334155', cssBg: '#E2E8F0', cssTx: '#334155', order: 1 },
  '2':   { key: '2',   label: 'L2',  full: 'Level 2', cls: 'lv-2', hexBg: 'DCFCE7', hexTx: '166534', cssBg: '#DCFCE7', cssTx: '#166534', order: 2 },
  '3':   { key: '3',   label: 'L3',  full: 'Level 3', cls: 'lv-3', hexBg: 'DBEAFE', hexTx: '1E40AF', cssBg: '#DBEAFE', cssTx: '#1E40AF', order: 3 },
  '4':   { key: '4',   label: 'L4',  full: 'Level 4', cls: 'lv-4', hexBg: 'FEF08A', hexTx: '854D0E', cssBg: '#FEF08A', cssTx: '#854D0E', order: 4 },
  '5':   { key: '5',   label: 'L5',  full: 'Level 5', cls: 'lv-5', hexBg: 'FED7AA', hexTx: '9A3412', cssBg: '#FED7AA', cssTx: '#9A3412', order: 5 },
  '6':   { key: '6',   label: 'L6',  full: 'Level 6', cls: 'lv-6', hexBg: 'F5D0FE', hexTx: '86198F', cssBg: '#F5D0FE', cssTx: '#86198F', order: 6 },
  '附錄': { key: '附錄', label: '附錄', full: '附錄詞彙', cls: 'lv-A', hexBg: 'E0E7FF', hexTx: '3730A3', cssBg: '#E0E7FF', cssTx: '#3730A3', order: 7 }
};

window.AppCore.escapeHtml = function(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

window.AppCore.showToast = function(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
};


window.AppCore.renderLevelBadge = function(levelStr, extraStyle) {
  const raw = String(levelStr || '').trim();
  if (!raw) return '';
  const esc = window.AppCore.escapeHtml;
  const nums = raw.match(/[1-6]/g);
  let cls = 'lv-A';
  if (raw.includes('6+')) cls = 'lv-6';
  else if (nums && nums.length) cls = 'lv-' + Math.max(...nums.map(Number));
  const label = raw === '附錄' ? '附錄' : ('L' + raw.replace(/\|/g, '/'));
  const st = extraStyle || 'font-size:0.7rem;padding:1px 6px;margin-left:4px;';
  return `<span class="lv-badge ${cls}" style="${st}">${esc(label)}</span>`;
};

window.AppCore.cambridgeUrl = function(word) {
  const raw = String(word || '').replace(/[’‘]/g, "'").trim();
  const base = raw.split(/[/(（]/)[0].trim().toLowerCase();
  if (!base) return 'https://dictionary.cambridge.org/zht/';
  // 片語／多字搭配詞改用劍橋繁中官方直接查詢端點，自動精準跳轉至對應片語或母字詞條
  if (/\s+/.test(base)) {
    return 'https://dictionary.cambridge.org/zht/search/english-chinese-traditional/direct/?q=' + encodeURIComponent(base);
  }
  return 'https://dictionary.cambridge.org/zht/%E8%A9%9E%E5%85%B8/%E8%8B%B1%E8%AA%9E-%E6%BC%A2%E8%AA%9E-%E7%B9%81%E9%AB%94/' + encodeURIComponent(base);
};

// 智慧解析單字、片語、被動片語與多字搭配詞（如 personal|bias、passed on to、depend on）
window.AppCore.resolveCambridgeLinks = function(rawText, lemmaRaw) {
  const STOP = new Set(['a','an','the','their','his','her','its','our','your','my','get','make','be','do','have','keep','word']);
  const cleanEng = s => String(s || '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\+\s*(p\.p\.|V-ing|to V|V|N|O|Adj\.|Adv\.|sb\.|sth\.|[^\s]+)/gi, '')
    .replace(/[’‘]/g, "'")
    .replace(/([A-Za-z]+)\/[A-Za-z]+/g, '$1')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/[^A-Za-z0-9\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const mk = (q, isPhraseOverride) => {
    const query = String(q || '').trim();
    const isPhrase = isPhraseOverride !== undefined ? isPhraseOverride : /\s+/.test(query);
    return { label: query, query, isPhrase, url: window.AppCore.cambridgeUrl(query) };
  };

  const raw = String(rawText || '').trim();
  const lem = String(lemmaRaw || raw).trim();
  const rawL = raw.toLowerCase().replace(/[’‘]/g, "'");

  // 1. 多字搭配詞（以 | 分隔，如 preventive|measures、conform to|new|mode）
  if (lem.includes('|')) {
    const parts = lem.split('|').map(cleanEng).filter(p => p && p.length >= 2);
    const filtered = parts.filter(p => !STOP.has(p.toLowerCase()));
    const chosen = filtered.length ? filtered : parts;
    const seen = new Set(), out = [];
    for (const p of chosen) {
      const k = p.toLowerCase();
      if (!seen.has(k)) { seen.add(k); out.push(mk(p)); }
    }
    return out.slice(0, 3);
  }

  // 2. 常見文法結構與特殊片語精準對照
  const specialExact = {
    'would hardly develop': [['develop', false]],
    'had yet to develop': [['have yet to', true], ['develop', false]],
    'was fast developing': [['develop', false]],
    'had almost developed': [['develop', false]],
    'hardly surprising': [['hardly', false], ['surprising', false]],
    'more acceptable': [['acceptable', false]],
    'truly important': [['truly', false], ['important', false]],
    'less likely': [['likely', false]],
    'can hardly move': [['hardly', false]],
    'do not match': [['match', false]],
    'are not regular': [['regular', false]],
    'are rarely cued': [['cue', false]],
    'but not quite': [['not quite', true]],
    'and pretty much': [['pretty much', true]],
    'were to be': [['be to', true]],
    'used to be': [['used to', true]],
    'would have been': [['would', false]],
    'must have been': [['must', false]],
    'would be': [['would', false]],
    'had been': [['be', false]],
    'was': [['be', false]],
    'have': [['have', false]],
    'had': [['have', false]],
    'having': [['have', false]],
    'having been': [['have', false]],
    'covers of': [['cover', false]],
    'roofs over': [['roof', false]],
    'kept balanced': [['balanced', false]],
    'made released': [['release', false]],
    'seen dismissed': [['dismiss', false]],
    'left unchecked': [['unchecked', false], ['leave', false]],
    'with which': [['which', false]],
    'for that': [['that', false]],
    'to which': [['assign', false]],
    'was being': [['be', false]],
    'was to be': [['be to', true]],
    'be approaching': [['approach', false]],
    'have brought': [['bring', false]],
    'were brought': [['bring', false]],
    'have been brought': [['bring', false]],
    'to gather': [['gather', false]],
    'gathering': [['gather', false]],
    'it': [['it', false]],
    'with': [['with', false]],
    'known as': [['be known as', true]],
    'twisted into': [['twist', false]],
    'associated with': [['associate', false]]
  };
  if (specialExact[rawL]) {
    return specialExact[rawL].map(([q, isP]) => mk(q, isP));
  }

  if (rawL.includes('redistribut')) return [mk('redistribute', false)];
  if (rawL.includes('install')) return [mk('install', false)];
  if (rawL.includes('spread')) return [mk('spread', false)];
  if (/\b(spring|sprang|sprung|springing)\b/.test(rawL)) return [mk('spring up', true)];
  if (/\b(using|used)\b/.test(rawL) && !rawL.includes('used to')) return [mk('use', false)];

  // 3. 清理核心原形；被動片語自動還原為原形片語或母字
  let c = cleanEng(lem);
  if (/^be\s+/i.test(c)) {
    const rest = c.slice(3).trim();
    const passiveMap = {
      'passed on to': ['pass on', true],
      'brought up as': ['bring up', true],
      'brought about': ['bring about', true],
      'transferred from': ['transfer', false],
      'accompanied by': ['accompany', false],
      'aimed at': ['aim at', true],
      'trained for': ['train', false],
      'equipped with': ['equip', false],
      'exhausted by': ['exhausted', false],
      'meant to be': ['be meant to', true],
      'thought to have': ['think', false],
      'responsive to': ['responsive', false],
      'annoyed at': ['annoyed', false],
      'considerate of': ['considerate', false],
      'tolerant of': ['tolerant', false],
      'fearful of': ['fearful', false],
      'critical of': ['critical', false],
      'doubtful about': ['doubtful', false],
      'positive about': ['positive', false],
      'home to': ['home to', true]
    };
    const hit = passiveMap[rest.toLowerCase()];
    if (hit) return [mk(hit[0], hit[1])];
    c = rest;
  }

  if (!c) c = cleanEng(raw);
  return c ? [mk(c)] : [];
};

window.AppCore.renderCambridgeLinksHtml = function(rawText, lemmaRaw, linkClass, extraStyle) {
  const links = window.AppCore.resolveCambridgeLinks(rawText, lemmaRaw);
  if (!links.length) return '';
  const esc = window.AppCore.escapeHtml;
  const cls = linkClass || 'cambridge-link';
  const st = extraStyle ? ` style="${extraStyle}"` : '';
  return links.map(lk => {
    const txt = links.length > 1
      ? `🔗 ${lk.label}`
      : (lk.isPhrase ? `🔗 劍橋片語：${lk.label}` : '🔗 劍橋');
    return `<a class="${cls}"${st} href="${lk.url}" target="_blank" rel="noopener" title="於劍橋繁體中文詞典查詢 ${esc(lk.query)}">${esc(txt)}</a>`;
  }).join(' ');
};

window.AppCore.extractHeadwordCandidates = function(term) {
  const raw = String(term || '').replace(/[’‘]/g, "'").trim().toLowerCase();
  if (!raw) return [];

  const candidates = [];
  const seen = new Set();
  const push = (w) => {
    const clean = String(w || '').replace(/[^a-z'-]/g, '').trim();
    if (!clean || clean.length < 2) return;
    if (!seen.has(clean)) {
      seen.add(clean);
      candidates.push(clean);
    }
  };

  const normalized = raw.replace(/\s+/g, ' ');
  if (normalized && !seen.has(normalized)) {
    seen.add(normalized);
    candidates.push(normalized);
  }

  const parts = normalized.split(/[\s|/]+/).filter(Boolean);
  const leadingAux = new Set(['be', 'am', 'is', 'are', 'was', 'were', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'to']);
  if (parts.length > 1) {
    const firstNonAux = parts.find(p => !leadingAux.has(p));
    push(firstNonAux || parts[0]);
    const last = parts[parts.length - 1];
    if (last && !['to', 'for', 'of', 'in', 'on', 'at', 'with', 'as', 'by', 'from', 'up', 'out', 'off', 'down'].includes(last)) {
      push(last);
    }
  }

  const vMap = window.AppCore.VocabDB ? window.AppCore.VocabDB.wordMap : null;
  const lem = window.AppCore.Lemmatizer;
  if (vMap && lem && typeof lem.resolveDerivedBases === 'function') {
    for (const base of [...candidates]) {
      const derived = lem.resolveDerivedBases(base, vMap) || [];
      for (const d of derived) push(d);
    }
  }

  return candidates;
};

window.AppCore._mergeExamRecordsDedup = function(recordLists) {
  const merged = [];
  const seen = new Set();
  for (const list of recordLists) {
    if (!Array.isArray(list)) continue;
    for (const r of list) {
      if (!r) continue;
      const key = r.id || `${r.sourceType || ''}_${r.year || ''}_${r.qno || ''}_${r.origOpt || ''}_${r.origWord || ''}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(r);
      }
    }
  }
  merged.sort((a, b) => (b.yearSortKey || 0) - (a.yearSortKey || 0) || (Number(a.qno) || 0) - (Number(b.qno) || 0));
  return merged;
};

// 安全詞界比對工具（避免 pose 誤抓 propose / expose / impose）
window.AppCore._escapeRegExp = function(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};
window.AppCore._hasWholeTerm = function(haystack, needle) {
  const h = String(haystack || '').toLowerCase().replace(/[’‘]/g, "'");
  const n = String(needle || '').toLowerCase().replace(/[’‘]/g, "'").trim();
  if (!h || !n) return false;
  if (h === n) return true;
  const rx = new RegExp('(?:^|[^a-z0-9])' + window.AppCore._escapeRegExp(n) + '(?:$|[^a-z0-9])', 'i');
  return rx.test(h);
};

window.AppCore.parseExamMeta = function(yearStr) {
  const raw = String(yearStr || '').trim();
  const m = raw.match(/^(\d+)\s*(.*)$/);
  const num = m ? Number(m[1]) : 0;
  const suffix = m ? m[2].trim() : raw;
  const isAST = /指考|分科/.test(suffix);
  return {
    raw,
    num,
    suffix,
    isAST,
    examType: isAST ? '指考' : (suffix || '學測'),
    sortKey: num * 10 + (isAST ? 0 : 5),
    chipLabel: suffix ? `${num}${suffix}` : `${num}學測`,
    shortLabel: suffix ? `${num}${suffix}` : `${num}年`,
    fullLabel: suffix ? `${num} 學年度${suffix}` : `${num} 學年度學測`
  };
};

window.AppCore.compareYearStringsDesc = function(a, b) {
  return window.AppCore.parseExamMeta(b).sortKey - window.AppCore.parseExamMeta(a).sortKey;
};

window.AppCore.parseCSV = function(text) {
  const cleaned = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.trim());
  const records = [];
  for (let r = 1; r < rows.length; r++) {
    if (rows[r].length === 1 && rows[r][0].trim() === '') continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (rows[r][c] || '').trim();
    }
    records.push(obj);
  }
  return records;
};

// Simple Pub/Sub so updating either DB refreshes linked UI across tabs
const _dbListeners = [];
window.AppCore.onDbUpdated = function(fn) {
  if (typeof fn === 'function') _dbListeners.push(fn);
};
window.AppCore.notifyDbUpdated = function(which) {
  window.AppCore.updateGlobalBadge();
  for (const fn of _dbListeners) {
    try { fn(which); } catch (e) { console.error(e); }
  }
};


window.AppCore.updateGlobalBadge = function() {
  const el = document.getElementById('dbStatusBadge');
  if (!el) return;
  const vdb = window.AppCore.VocabDB;
  const edb = window.AppCore.ExamVocabDB;
  const parts = [];
  if (vdb && vdb.uniqueWordCount) parts.push(`L1–6 ${vdb.uniqueWordCount.toLocaleString()}字`);
  if (edb && edb.questions.length) parts.push(`詞彙題 ${edb.questions.length}題`);
  el.textContent = parts.length ? parts.join('｜') : '詞庫載入中...';
};

// ==========================================================================
// 1. Level 1-6 + 附錄 Master Vocabulary Database
// ==========================================================================
window.AppCore.VocabDB = {
  senses: [],
  senseById: new Map(),
  wordMap: new Map(),
  multiWords: [],
  uniqueWordCount: 0,
  sourceLabel: '內建 8,576 筆終極總資料庫',

  loadFromCompactArray(arr, sourceLabel) {
    const senses = arr.map(r => ({
      id: r[0] || '',
      level: String(r[1] || '').trim(),
      origEntry: r[2] || '',
      word: (r[3] || '').trim(),
      senseNo: Number(r[4]) || 1,
      pos: r[5] || '',
      zh: r[6] || '',
      exEn: r[7] || '',
      exZh: r[8] || '',
      note: r[9] || '',
      confusable: r[10] || '',
      examHist: r[11] || ''
    })).filter(s => s.word);
    this._buildIndex(senses, sourceLabel || '內建 8,576 筆終極總資料庫');
  },

  loadFromCSVText(csvText, fileName) {
    const raw = window.AppCore.parseCSV(csvText);
    const senses = raw.map(row => ({
      id: row['詞條ID'] || '',
      level: String(row['級數'] || '').trim(),
      origEntry: row['原大考詞條'] || '',
      word: (row['單字'] || '').trim(),
      senseNo: parseInt(row['義項序'], 10) || 1,
      pos: row['詞性'] || '',
      zh: row['中文解釋'] || '',
      exEn: row['英文例句'] || '',
      exZh: row['例句中譯'] || '',
      note: row['單字重點用法補充'] || '',
      confusable: row['易混淆字_干擾詞庫'] || '',
      examHist: row['歷屆大考出現紀錄'] || ''
    })).filter(s => s.word);
    if (senses.length === 0) {
      throw new Error('CSV 中找不到有效的「單字」欄位資料');
    }
    this._buildIndex(senses, `自訂匯入：${fileName || 'CSV'}`);
  },

  _buildIndex(senses, sourceLabel) {
    this.senses = senses;
    this.senseById = new Map();
    this.sourceLabel = sourceLabel;
    this.wordMap = new Map();
    const groupByKey = new Map();

    for (const s of senses) {
      if (s.id) this.senseById.set(s.id, s);
      const lw = s.word.toLowerCase();
      const gKey = lw + '|' + s.level;
      let grp = groupByKey.get(gKey);
      if (!grp) {
        grp = {
          key: gKey,
          word: s.word,
          lower: lw,
          level: s.level,
          levelMeta: window.AppCore.LEVEL_META[s.level] || window.AppCore.LEVEL_META['附錄'],
          origEntry: s.origEntry,
          senses: [],
          examHistSet: new Set()
        };
        groupByKey.set(gKey, grp);
        if (!this.wordMap.has(lw)) this.wordMap.set(lw, []);
        this.wordMap.get(lw).push(grp);
      }
      grp.senses.push(s);
      if (s.examHist) grp.examHistSet.add(s.examHist);
    }

    const multi = [];
    for (const [lw, groups] of this.wordMap.entries()) {
      groups.sort((a, b) => a.levelMeta.order - b.levelMeta.order);
      for (const g of groups) {
        g.senses.sort((a, b) => a.senseNo - b.senseNo);
        g.examHistList = [...g.examHistSet];
      }
      if (lw.includes(' ')) {
        multi.push({ lower: lw, word: groups[0].word, groups });
      }
    }
    multi.sort((a, b) => b.lower.length - a.lower.length);
    this.multiWords = multi;
    this.uniqueWordCount = this.wordMap.size;

    // Rebuild cross-reference index if ExamVocabDB is already loaded
    if (window.AppCore.ExamVocabDB && window.AppCore.ExamVocabDB.vocab.length > 0) window.AppCore.ExamVocabDB.rebuildCrossIndex();
    window.AppCore.notifyDbUpdated('vocab');
  },

  // Self-service export: generates a ready-to-drop data/vocab-level1-6.js directly in the browser!
  exportAsJsFile() {
    const compact = this.senses.map(s => [
      s.id, s.level, s.origEntry, s.word, s.senseNo, s.pos, s.zh, s.exEn, s.exZh, s.note, s.confusable, s.examHist
    ]);
    const jsText =
      '// 由系統內建匯出器自動產生 — 直接覆蓋 data/vocab-level1-6.js 即可永久生效\n' +
      'window.BUILTIN_VOCAB_LEVELS = ' + JSON.stringify(compact) + ';\n';
    const blob = new Blob([jsText], { type: 'application/javascript;charset=utf-8' });
    window.AppCore.FileSaver.downloadBlob(blob, 'vocab-level1-6.js');
    window.AppCore.showToast(`已匯出新版 vocab-level1-6.js（共 ${compact.length} 筆），直接覆蓋至 data/ 資料夾即可永久更新！`);
  }
};

// ==========================================================================
// 2. Past Exam Vocabulary Question & Option Database (115-106 GSAT + 110 AST)
// ==========================================================================
window.AppCore.ExamVocabDB = {
  questions: [],
  vocab: [],
  years: [],
  rawQuestionsCsv: '',
  rawVocabCsv: '',
  vocabWordMap: new Map(),
  vocabLemmaMap: new Map(),
  byBaseWord: new Map(), // L1-6 lower headword -> Array<EnrichedExamOccurrence>
  sourceLabel: '內建 115–100 學測＋110/103/102 指考（245題／980選項）',

  loadFromCsvTexts(qCsvText, vCsvText, sourceLabel) {
    this.rawQuestionsCsv = qCsvText || this.rawQuestionsCsv;
    this.rawVocabCsv = vCsvText || this.rawVocabCsv;
    const qRaw = window.AppCore.parseCSV(this.rawQuestionsCsv);
    const vRaw = window.AppCore.parseCSV(this.rawVocabCsv);
    if (!qRaw.length) throw new Error('題目與答案 CSV 內沒有有效資料');
    if (!vRaw.length) throw new Error('歷屆選項單字庫 CSV 內沒有有效資料');

    this.vocab = vRaw.map((row, idx) => {
      const word = row['原題選項單字'] || row['單字'] || '';
      const lemma = (row['單字原形'] || word).toLowerCase();
      return {
        id: idx,
        year: String(row['學年度'] || ''),
        qno: String(row['題號'] || ''),
        origOpt: String(row['選項'] || ''),
        word,
        lemma,
        pos: row['詞性'] || '',
        meaning: row['中文解釋'] || '',
        freq: Number(row['歷屆選項共出現次數'] || row['10屆選項共出現次數'] || row['歷屆共出現次數'] || row['選項共出現次數'] || 1),
        isOrigAns: row['是否為正解'] === '是',
        history: row['歷屆出現紀錄'] || `${row['學年度']}第${row['題號']}題(${row['選項']})`,
        exampleEn: row['英文例句'] || '',
        exampleZh: row['例句中譯'] || '',
        extraNote: row['單字重點用法補充'] || row['重點補充'] || '',
        confusable: row['易混淆字與辨析'] || '',
        synonymNote: row['類義字與細微語感比較'] || '',
        antonym: row['反義字'] || ''
      };
    }).filter(v => v.word);

    const vocabKeyMap = new Map();
    const vocabWordMap = new Map();
    for (const v of this.vocab) {
      vocabKeyMap.set(`${v.year}_${v.qno}_${v.origOpt}`, v);
      const wl = v.word.toLowerCase();
      if (!vocabWordMap.has(wl)) vocabWordMap.set(wl, v);
    }

    this.questions = qRaw.map((row, idx) => {
      const year = String(row['學年度'] || '');
      const qno = String(row['題號'] || '');
      const ansLetter = String(row['正確答案代號'] || '').toUpperCase();
      const ansWord = row['正確答案單字'] || '';
      let ansEntry = vocabKeyMap.get(`${year}_${qno}_${ansLetter}`) || vocabWordMap.get(ansWord.toLowerCase());
      if (!ansEntry) {
        const posMeaning = (row['正確答案詞性與中譯'] || '').trim();
        const m = posMeaning.match(/^([a-z./]+)\s+(.*)$/i);
        ansEntry = {
          id: -1 - idx,
          year, qno, origOpt: ansLetter, word: ansWord, lemma: ansWord.toLowerCase(),
          pos: m ? m[1] : '', meaning: m ? m[2] : posMeaning,
          freq: 1, isOrigAns: true, history: `${year}第${qno}題(${ansLetter})`,
          exampleEn: '', exampleZh: '', extraNote: ''
        };
      }
      const origOptions = ['A', 'B', 'C', 'D'].map(letter => {
        const optWord = row[`選項(${letter})`] || '';
        let entry = vocabKeyMap.get(`${year}_${qno}_${letter}`);
        if (!entry && optWord) entry = vocabWordMap.get(optWord.toLowerCase());
        if (!entry) {
          entry = {
            id: -10000 - idx * 4 - ['A', 'B', 'C', 'D'].indexOf(letter),
            year, qno, origOpt: letter, word: optWord, lemma: optWord.toLowerCase(),
            pos: '', meaning: '', freq: 1, isOrigAns: letter === ansLetter,
            history: `${year}第${qno}題(${letter})`,
            exampleEn: '', exampleZh: '', extraNote: ''
          };
        }
        return { letter, word: optWord || entry.word, entry };
      });

      const ym = window.AppCore.parseExamMeta(year);
      return {
        id: idx,
        year,
        yearNum: ym.num,
        yearSortKey: ym.sortKey,
        yearMeta: ym,
        qno,
        qnoNum: Number(qno) || (idx + 1),
        stem: row['題目'] || '',
        zh: row['題目中譯'] || '',
        grammarNote: (row['題幹文法與句構解析'] || '').trim(),
        origAnsLetter: ansLetter,
        ansEntry,
        origOptions
      };
    }).filter(q => q.stem);

    this.years = [...new Set(this.questions.map(q => q.year))].sort(window.AppCore.compareYearStringsDesc);
    this.sourceLabel = sourceLabel || `歷屆單字題庫（${this.questions.length}題／${this.vocab.length}選項）`;
    this.rebuildCrossIndex();
    window.AppCore.notifyDbUpdated('exam');
  },

  rebuildCrossIndex() {
    this.vocabWordMap = new Map();
    this.vocabLemmaMap = new Map();
    this.byBaseWord = new Map();

    // Map question by year_qno
    const qByKey = new Map();
    for (const q of this.questions) {
      qByKey.set(`${q.year}_${q.qno}`, q);
    }

    const vMap = window.AppCore.VocabDB ? window.AppCore.VocabDB.wordMap : null;
    const lem = window.AppCore.Lemmatizer;

    const addToBase = (baseKey, occ) => {
      if (!baseKey) return;
      if (!this.byBaseWord.has(baseKey)) this.byBaseWord.set(baseKey, []);
      const arr = this.byBaseWord.get(baseKey);
      if (!arr.some(x => x.year === occ.year && x.qno === occ.qno && x.origOpt === occ.origOpt)) {
        arr.push(occ);
      }
    };

    for (const v of this.vocab) {
      const wl = v.word.toLowerCase();
      const ll = v.lemma.toLowerCase();
      if (!this.vocabWordMap.has(wl)) this.vocabWordMap.set(wl, v);
      if (!this.vocabLemmaMap.has(ll)) this.vocabLemmaMap.set(ll, v);

      const qObj = qByKey.get(`${v.year}_${v.qno}`) || null;
      const ym = window.AppCore.parseExamMeta(v.year);
      const occ = {
        id: `EV_${v.year}_${v.qno}_${v.origOpt}`,
        sourceType: '單字題',
        year: v.year,
        yearSortKey: ym.sortKey,
        yearChip: ym.chipLabel,
        yearFull: ym.fullLabel,
        qno: v.qno,
        origOpt: v.origOpt,
        origWord: v.word,
        lemma: v.lemma,
        isOrigAns: v.isOrigAns,
        pos: v.pos,
        meaning: v.meaning,
        freq: v.freq,
        history: v.history,
        exampleEn: v.exampleEn,
        exampleZh: v.exampleZh,
        extraNote: v.extraNote,
        confusable: v.confusable || '',
        synonymNote: v.synonymNote || '',
        antonym: v.antonym || '',
        questionStem: qObj ? qObj.stem : '',
        questionZh: qObj ? qObj.zh : '',
        questionGrammarNote: qObj ? (qObj.grammarNote || '') : ''
      };

      // Always register under exact lemma & word
      addToBase(ll, occ);
      if (wl !== ll) addToBase(wl, occ);

      // Also resolve derived forms (e.g., initially->initial, verbally->verbal, seasonal->season, causal->cause)
      if (vMap && lem) {
        const bases = lem.resolveDerivedBases ? lem.resolveDerivedBases(ll, vMap) : [];
        for (const b of bases) addToBase(b, occ);
      }
    }

    // Sort occurrences per word: newest exam first, answers first
    for (const arr of this.byBaseWord.values()) {
      arr.sort((a, b) => {
        if (b.yearSortKey !== a.yearSortKey) return b.yearSortKey - a.yearSortKey;
        return Number(a.qno) - Number(b.qno);
      });
    }
  },

  // Used by Tab 2 & Tab 1 to pull integrated exam intel across 單字題 + 綜合測驗 + 文意選填（含片語拆詞頭）!
  getExamSummaryForWord(word) {
    const rawKey = String(word || '').trim().toLowerCase();
    if (!rawKey) return null;

    const candidates = window.AppCore.extractHeadwordCandidates(rawKey);
    const directLists = [];
    const fallbackLists = [];

    const collectFromDbs = (key, targetLists) => {
      const vHit = this.byBaseWord.get(key);
      if (vHit && vHit.length) targetLists.push(vHit);
    };

    collectFromDbs(rawKey, directLists);
    for (const cand of candidates) {
      if (cand !== rawKey) collectFromDbs(cand, fallbackLists);
    }

    const directRecords = window.AppCore._mergeExamRecordsDedup(directLists).map(r => ({ ...r, isHeadwordFallback: false }));
    const directIds = new Set(directRecords.map(r => r.id));
    const fallbackRecords = window.AppCore._mergeExamRecordsDedup(fallbackLists)
      .filter(r => !directIds.has(r.id))
      .map(r => ({ ...r, isHeadwordFallback: true }));

    const records = [...directRecords, ...fallbackRecords];
    if (records.length === 0) return null;

    const isEverAnswer = records.some(r => r.isOrigAns);
    const primary = records.find(r => r.isOrigAns && (r.extraNote || r.exampleEn)) || records[0];
    const tags = records.map(r => {
      const fb = r.isHeadwordFallback ? '·詞頭關聯' : '';
      if (r.sourceType === '篇章結構') {
        const label = r.isOrigAns ? `第${r.qno}題(${r.origOpt})★正解` : `干擾句(${r.origOpt})`;
        return `${r.yearChip} ${label}${fb}`;
      }
      if (r.sourceType === '中譯英') {
        return `${r.yearChip} 第${r.qno}句★必考${fb}`;
      }
      return `${r.yearChip} 第${r.qno}題(${r.origOpt})${r.isOrigAns ? '★正解' : ''}${fb}`;
    });

    return {
      records,
      directCount: directRecords.length,
      fallbackCount: fallbackRecords.length,
      matchedCandidates: candidates,
      isEverAnswer,
      totalAppearances: records.length,
      tags,
      primaryNote: primary.extraNote || '',
      primaryExampleEn: primary.exampleEn || '',
      primaryExampleZh: primary.exampleZh || '',
      primaryWord: primary.origWord,
      primaryMeaning: primary.meaning
    };
  },

  // Used by Tab 3 (Exam Quiz) to enrich exam options with L1-6 Level & Confusable words!
  getLevelInfoForWord(word, lemma) {
    const vdb = window.AppCore.VocabDB;
    if (!vdb || !vdb.wordMap) return null;
    const candidates = [String(lemma || '').toLowerCase(), String(word || '').toLowerCase()];
    for (const c of candidates) {
      if (!c) continue;
      const groups = vdb.wordMap.get(c);
      if (groups && groups.length > 0) {
        const g = groups[0];
        const confList = [...new Set(g.senses.map(s => s.confusable).filter(Boolean))];
        return {
          level: g.level,
          levelMeta: g.levelMeta,
          matchedWord: g.word,
          confusable: confList[0] || ''
        };
      }
    }
    // Try lemmatizer / derived base fallback
    const lem = window.AppCore.Lemmatizer;
    if (lem) {
      for (const c of candidates) {
        if (!c) continue;
        const grps = lem.lookup(vdb.wordMap, c);
        if (grps && grps.length > 0) {
          const g = grps[0];
          const confList = [...new Set(g.senses.map(s => s.confusable).filter(Boolean))];
          return {
            level: g.level,
            levelMeta: g.levelMeta,
            matchedWord: g.word,
            confusable: confList[0] || ''
          };
        }
        if (lem.resolveDerivedBases) {
          const bases = lem.resolveDerivedBases(c, vdb.wordMap);
          for (const b of bases) {
            const groups = vdb.wordMap.get(b);
            if (groups && groups.length > 0) {
              const g = groups[0];
              const confList = [...new Set(g.senses.map(s => s.confusable).filter(Boolean))];
              return {
                level: g.level,
                levelMeta: g.levelMeta,
                matchedWord: g.word,
                confusable: confList[0] || ''
              };
            }
          }
        }
      }
    }
    return null;
  },

  // Self-service export: generates a ready-to-drop data/exam-vocab.js directly in the browser!
  exportAsJsFile() {
    const jsText =
      '// 由系統內建匯出器自動產生 — 直接覆蓋 data/exam-vocab.js 即可永久生效\n' +
      'window.BUILTIN_EXAM_QUESTIONS_CSV = ' + JSON.stringify(this.rawQuestionsCsv) + ';\n' +
      'window.BUILTIN_EXAM_VOCAB_CSV = ' + JSON.stringify(this.rawVocabCsv) + ';\n';
    const blob = new Blob([jsText], { type: 'application/javascript;charset=utf-8' });
    window.AppCore.FileSaver.downloadBlob(blob, 'exam-vocab.js');
    window.AppCore.showToast(`已匯出新版 exam-vocab.js（${this.questions.length} 題／${this.vocab.length} 選項），覆蓋至 data/ 資料夾即可永久更新！`);
  }
};

// ==========================================================================
// 3. Unified Search Engine (僅檢索 Level 1–6 詞庫與歷屆詞彙題庫)
// ==========================================================================
window.AppCore.queryAllDatabases = function(term, filters = {}) {
  const rawTerm = String(term || '').trim();
  const q = rawTerm.toLowerCase().replace(/[’‘]/g, "'");
  const filterLevel = String((filters && filters.level) || '').trim();
  const filterPos = String((filters && filters.pos) || '').trim().toLowerCase();

  const vdb = window.AppCore.VocabDB;
  const edb = window.AppCore.ExamVocabDB;

  if (!q && !filterLevel && !filterPos) {
    return {
      query: '', candidates: [], vocabSenses: [], totalVocabMatched: 0,
      examVocab: [], examCloze: [], examFill: [], examDiscourse: [], examTranslation: [],
      examSummary: null
    };
  }

  // Case A: Browse by Level / POS without a text keyword
  if (!q) {
    const matched = [];
    if (vdb && Array.isArray(vdb.senses)) {
      for (const s of vdb.senses) {
        if (filterLevel && String(s.level) !== filterLevel) continue;
        if (filterPos && !String(s.pos || '').toLowerCase().includes(filterPos)) continue;
        matched.push(s);
      }
    }
    return {
      query: '',
      candidates: [],
      vocabSenses: matched.slice(0, 80),
      totalVocabMatched: matched.length,
      examVocab: [],
      examCloze: [],
      examFill: [],
      examDiscourse: [],
      examTranslation: [],
      examSummary: null
    };
  }

  // Case B: Keyword / Phrase / Chinese search (Level 1-6 + ExamVocab ONLY)
  const extractFn = window.AppCore.extractHeadwordCandidates;
  const candidates = typeof extractFn === 'function' ? extractFn(q) : [q];
  if (!candidates.includes(q)) candidates.unshift(q);
  const candSet = new Set(candidates);
  const hasWhole = window.AppCore._hasWholeTerm;
  const isAsciiQuery = /^[a-z0-9\s'-]+$/i.test(q);

  const exactBucket = [];
  const prefixBucket = [];
  const subBucket = [];
  const seenSense = new Set();

  const pushSenseTo = (bucket, s) => {
    if (!s) return;
    if (filterLevel && String(s.level) !== filterLevel) return;
    if (filterPos && !String(s.pos || '').toLowerCase().includes(filterPos)) return;
    const key = s.id || `${String(s.word || '').toLowerCase()}_${s.pos || ''}_${String(s.zh || '').slice(0, 24)}`;
    if (!seenSense.has(key)) {
      seenSense.add(key);
      bucket.push(s);
    }
  };

  if (vdb) {
    if (vdb.wordMap && typeof vdb.wordMap.get === 'function') {
      for (const c of candidates) {
        const grps = vdb.wordMap.get(c);
        if (Array.isArray(grps)) {
          for (const g of grps) {
            if (g && Array.isArray(g.senses)) g.senses.forEach(s => pushSenseTo(exactBucket, s));
          }
        }
      }
    }
    if (Array.isArray(vdb.senses)) {
      for (const s of vdb.senses) {
        const w = String(s.word || '').toLowerCase();
        const zh = String(s.zh || '');
        if (candSet.has(w)) {
          pushSenseTo(exactBucket, s);
        } else if (isAsciiQuery && w.startsWith(q)) {
          if (prefixBucket.length < 60) pushSenseTo(prefixBucket, s);
        } else if ((isAsciiQuery && w.includes(q)) || (!isAsciiQuery && zh.includes(rawTerm))) {
          if (subBucket.length < 60) pushSenseTo(subBucket, s);
        }
      }
    }
  }

  const allVocabMatched = [...exactBucket, ...prefixBucket, ...subBucket];
  const vocabSenses = allVocabMatched.slice(0, 60);

  // Word-boundary matching ONLY in ExamVocabDB (詞彙選擇題庫)
  const examVocab = [];
  if (edb && Array.isArray(edb.vocab)) {
    for (const v of edb.vocab) {
      const w = String(v.word || '').toLowerCase();
      const l = String(v.lemma || '').toLowerCase();
      const zh = String(v.meaning || '');
      const hit = isAsciiQuery
        ? (candSet.has(w) || candSet.has(l) || candidates.some(c => hasWhole(w, c) || hasWhole(l, c)))
        : zh.includes(rawTerm);
      if (hit) examVocab.push(v);
    }
  }

  let examSummary = null;
  if (edb && typeof edb.getExamSummaryForWord === 'function') {
    if (isAsciiQuery) {
      examSummary = edb.getExamSummaryForWord(q);
    } else if (vocabSenses.length > 0) {
      const lists = [];
      const topWords = [...new Set(vocabSenses.slice(0, 6).map(s => s.word))];
      for (const tw of topWords) {
        const subSum = edb.getExamSummaryForWord(tw);
        if (subSum && subSum.records) lists.push(subSum.records);
      }
      const mergedRecs = window.AppCore._mergeExamRecordsDedup(lists);
      if (mergedRecs.length) {
        examSummary = {
          records: mergedRecs,
          isEverAnswer: mergedRecs.some(r => r.isOrigAns),
          totalAppearances: mergedRecs.length,
          tags: mergedRecs.map(r => `${r.yearChip} 第${r.qno}題(${r.origOpt})${r.isOrigAns ? '★正解' : ''}`)
        };
      }
    }
  }

  return {
    query: rawTerm,
    candidates,
    vocabSenses,
    totalVocabMatched: allVocabMatched.length,
    examVocab,
    examCloze: [],
    examFill: [],
    examDiscourse: [],
    examTranslation: [],
    examSummary
  };
};

// ==========================================================================
// 4. Cross-Tab Navigation Router (精簡版：僅導向單字檢索與單字出題)
// ==========================================================================
window.AppCore.Router = {
  switchMainTab(tabPanelId) {
    document.querySelectorAll('.main-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabPanelId));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === tabPanelId));
  },

  openInTab3(payload) {
    if (!payload) return;
    const { sourceType, year, qno, view } = payload;
    if (sourceType && sourceType !== '單字題') return;
    const targetView = view || 'teacher';
    this.switchMainTab('tabPanelQuiz');
    window.AppTabs?.ExamQuiz?.switchSubTab?.('vocab');
    window.AppTabs?.ExamQuiz?.openArchiveYearAndQuestion?.(year, qno, targetView);
  }
};
