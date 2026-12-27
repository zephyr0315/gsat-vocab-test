// ==========================================================================
// tabs/tab1-vocab-search.js — 分頁 1：單字查詢工作台（學生每日練習精簡版）
// 範圍：僅查詢「Level 1–6＋附錄單字庫」與「歷屆詞彙選擇題庫 (exam-vocab)」
// 匯出：僅支援高清圖片 (.png) 預覽與下載（移除 Word / PDF 與非詞彙題串接）
// ==========================================================================
window.AppTabs = window.AppTabs || {};

window.AppTabs.VocabSearch = (function() {
  const DEFAULT_QUIZ_TITLE = '高中學測英文考古題 單字題庫';
  const DEFAULT_WORDLIST_TITLE = '高中學測英文考古題 單字筆記';

  const state = {
    query: '',
    level: '',
    pos: '',
    savedWords: new Map(),
    savedQuestions: new Map(),
    searchHistory: [],
    currentResult: null,
    imgLayoutMode: 'single',
    _lastFilteredVocab: [],
    _lastExamRecords: []
  };

  function esc(s) {
    return window.AppCore && window.AppCore.escapeHtml
      ? window.AppCore.escapeHtml(s)
      : String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function toast(m) {
    if (window.AppCore && window.AppCore.showToast) window.AppCore.showToast(m);
  }

  function oxfordUrl(word) {
    const clean = encodeURIComponent(String(word || '').trim().toLowerCase().replace(/\s+/g, '-'));
    return `https://www.oxfordlearnersdictionaries.com/definition/english/${clean}`;
  }

  function makeSenseKey(s) {
    return s.id || `${String(s.word || '').toLowerCase()}_${s.pos || ''}_${String(s.zh || '').slice(0, 20)}`;
  }

  // Enrich ONLY ExamVocabDB (詞彙選擇題) records
  function enrichVocabQuestionRecord(rec) {
    const edb = window.AppCore.ExamVocabDB;
    let stem = rec.questionStem || '';
    let optionsLine = '';
    let optionsList = [];

    const qObj = edb && Array.isArray(edb.questions)
      ? edb.questions.find(q => String(q.year) === String(rec.year) && String(q.qno) === String(rec.qno))
      : null;

    if (qObj) {
      stem = qObj.stem || stem;
      if (Array.isArray(qObj.origOptions) && qObj.origOptions.length) {
        optionsList = qObj.origOptions.map(o => `(${o.letter}) ${o.word || (o.entry && o.entry.word) || ''}`);
        optionsLine = optionsList.join('　');
      }
    }

    return {
      key: rec.id || `EV_${rec.year}_${rec.qno}_${rec.origOpt}_${rec.origWord}`,
      checked: true,
      sourceType: '單字題',
      year: rec.year || '',
      yearChip: rec.yearChip || `${rec.year || ''}學測`,
      qno: String(rec.qno || ''),
      origOpt: rec.origOpt || '',
      origWord: rec.origWord || '',
      meaning: rec.meaning || '',
      isOrigAns: !!rec.isOrigAns,
      isHeadwordFallback: !!rec.isHeadwordFallback,
      stem,
      optionsLine,
      optionsList,
      questionZh: rec.questionZh || (qObj ? qObj.zh : '') || '',
      questionGrammarNote: rec.questionGrammarNote || (qObj ? qObj.grammarNote : '') || '',
      extraNote: rec.extraNote || ''
    };
  }

  function renderShell() {
    const root = document.getElementById('tabPanelSearch');
    if (!root) return;

    root.innerHTML = `
      <!-- Search Bar Card -->
      <section class="card">
        <h2 class="section-title">🔍 單字查詢（Level 1–6 單字庫 ＋ 歷屆詞彙題）</h2>
        <div class="controls-grid" style="grid-template-columns: 2fr 1fr 1fr auto; align-items: end;">
          <div class="control-group">
            <label class="control-label" for="t1SearchInput">搜尋英文單字、片語或中文釋義</label>
            <input type="text" id="t1SearchInput" class="text-input" placeholder="例如：tight、vacant、passion、pose、minimal、緊湊..." />
          </div>
          <div class="control-group">
            <label class="control-label" for="t1LevelSelect">級數篩選</label>
            <select id="t1LevelSelect" class="text-input">
              <option value="">全部級數</option>
              <option value="1">Level 1</option>
              <option value="2">Level 2</option>
              <option value="3">Level 3</option>
              <option value="4">Level 4</option>
              <option value="5">Level 5</option>
              <option value="6">Level 6</option>
              <option value="附錄">附錄</option>
            </select>
          </div>
          <div class="control-group">
            <label class="control-label" for="t1PosSelect">詞性篩選</label>
            <select id="t1PosSelect" class="text-input">
              <option value="">全部詞性</option>
              <option value="n.">n.</option>
              <option value="v.">v.</option>
              <option value="adj.">adj.</option>
              <option value="adv.">adv.</option>
              <option value="prep.">prep.</option>
              <option value="phr.">phr.</option>
            </select>
          </div>
          <div class="control-group">
            <button type="button" class="btn btn-primary" id="t1BtnSearch">🔍 搜尋</button>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px;">
          <span style="font-size:0.8rem;font-weight:700;color:var(--muted);">快速試查：</span>
          <button type="button" class="chip-btn" data-t1-q="tight">tight</button>
          <button type="button" class="chip-btn" data-t1-q="vacant">vacant</button>
          <button type="button" class="chip-btn" data-t1-q="passion">passion</button>
          <button type="button" class="chip-btn" data-t1-q="pose">pose</button>
          <button type="button" class="chip-btn" data-t1-q="minimal">minimal</button>
          <button type="button" class="chip-btn" data-t1-q="appeal">appeal</button>
          <button type="button" class="chip-btn" data-t1-q="compulsory">compulsory</button>
          <span id="t1HistoryWrap" style="margin-left:auto;display:flex;flex-wrap:wrap;gap:5px;align-items:center;"></span>
        </div>
      </section>

      <!-- Current Search Results -->
      <section class="card">
        <div id="t1SummaryBar" style="margin-bottom:12px;font-size:0.9rem;color:var(--muted);">輸入英文單字或中文意思，即可同時查詢 Level 1–6 單字釋義與歷屆學測／指考詞彙題。</div>
        <div id="t1ResultsArea"></div>
      </section>

      <!-- Persistent Multi-Word Basket (Image Export ONLY) -->
      <section class="card" id="t1WordBasketCard">
        <div class="section-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <span>🧺 已收集的單字筆記籃（<span id="t1WordBasketCount">0 / 0</span> 筆）</span>
          <div class="btn-group">
            <button type="button" class="chip-btn" id="t1WbAll">全選</button>
            <button type="button" class="chip-btn" id="t1WbNone">全不選</button>
            <button type="button" class="chip-btn" id="t1WbClear">🗑️ 清空籃子</button>
          </div>
        </div>
        <div style="margin-bottom:10px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
          <input type="text" id="t1WbTitle" class="text-input" value="${DEFAULT_WORDLIST_TITLE}" style="max-width:340px;" />
          <label class="inline-check"><input type="checkbox" id="t1OptEx" checked /><span>含例句</span></label>
          <label class="inline-check"><input type="checkbox" id="t1OptNote" checked /><span>含用法補充</span></label>
          <label class="inline-check"><input type="checkbox" id="t1OptHist" checked /><span>含歷屆詞彙題紀錄</span></label>
        </div>
        <div class="img-export-bar" style="margin-top:0;margin-bottom:12px;">
          <div class="img-btn-group">
            <button type="button" class="btn btn-img-student" id="t1BtnWbImg">🖼️ 匯出單字筆記圖片 (.png)</button>
          </div>
          <div class="img-options-group">
            <div class="quiz-mode-switch">
              <button type="button" class="mode-pill active" id="t1BtnImgSingle">📜 單張長圖</button>
              <button type="button" class="mode-pill" id="t1BtnImgPaged">📱 LINE 分頁</button>
            </div>
            <label class="inline-check"><input type="checkbox" id="t1ChkImgPrev" checked /><span>先預覽再存圖</span></label>
          </div>
        </div>
        <div id="t1WordBasketList" style="color:var(--muted);font-size:0.88rem;">尚未加入字詞。在上方搜尋結果點擊「＋ 加入字詞籃」即可跨多次查詢累積整理並輸出成圖片。</div>
      </section>

      <!-- Persistent Past Vocab Exam Questions Basket (Image Export ONLY) -->
      <section class="card" id="t1QuizBasketCard">
        <div class="section-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <span>📝 已收集的歷屆詞彙題練習籃（<span id="t1QuizBasketCount">0 / 0</span> 題）</span>
          <div class="btn-group">
            <button type="button" class="chip-btn" id="t1QbAll">全選</button>
            <button type="button" class="chip-btn" id="t1QbNone">全不選</button>
            <button type="button" class="chip-btn" id="t1QbClear">🗑️ 清空題籃</button>
          </div>
        </div>
        <div style="margin-bottom:10px;">
          <input type="text" id="t1QbTitle" class="text-input" value="${DEFAULT_QUIZ_TITLE}" style="max-width:380px;" />
        </div>
        <div class="img-export-bar" style="margin-top:0;margin-bottom:12px;">
          <div class="img-btn-group">
            <span class="img-bar-label">🖼️ 圖片輸出：</span>
            <button type="button" class="btn btn-img-student" id="t1BtnQbImgS">🖼️ 學生練習卷圖片 (.png)</button>
            <button type="button" class="btn btn-img-teacher" id="t1BtnQbImgT">🖼️ 教師詳解圖片 (.png)</button>
          </div>
        </div>
        <div id="t1QuizBasketList" style="color:var(--muted);font-size:0.88rem;">尚未加入歷屆詞彙題。在上方搜尋結果點「＋ 加入練習籃」，即可將查到的單字題彙整輸出成練習圖片。</div>
      </section>
    `;
  }

  function renderHistory() {
    const el = document.getElementById('t1HistoryWrap');
    if (!el) return;
    if (!state.searchHistory.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<span style="font-size:0.76rem;color:var(--muted);">最近查過：</span>` +
      state.searchHistory.slice(0, 8).map(h => `<button type="button" class="chip-btn" style="font-size:0.74rem;padding:2px 8px;" data-t1-hist="${esc(h)}">${esc(h)}</button>`).join('');
  }

  function renderBaskets() {
    const wbCnt = document.getElementById('t1WordBasketCount');
    const wbList = document.getElementById('t1WordBasketList');
    const wArr = Array.from(state.savedWords.values());
    const wChecked = wArr.filter(x => x.checked).length;
    if (wbCnt) wbCnt.textContent = `${wChecked} / ${wArr.length}`;
    if (wbList) {
      if (!wArr.length) {
        wbList.innerHTML = '尚未加入字詞。在上方搜尋結果點擊「＋ 加入字詞籃」即可跨多次查詢累積整理並輸出成圖片。';
      } else {
        wbList.innerHTML = wArr.map(item => `
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid #CBD5E1;border-radius:8px;background:${item.checked ? '#F8FAFC' : '#FFFFFF'};margin-bottom:7px;">
            <label style="display:flex;align-items:flex-start;gap:8px;flex:1;cursor:pointer;">
              <input type="checkbox" ${item.checked ? 'checked' : ''} data-t1-wb-toggle="${esc(item.key)}" style="margin-top:4px;accent-color:var(--navy);" />
              <div>
                <strong>${esc(item.word)}</strong>
                ${item.level ? `<span class="badge-year" style="font-size:0.7rem;padding:1px 6px;margin-left:5px;">L${esc(item.level)}</span>` : ''}
                ${item.pos ? `<span class="pos-tag" style="margin-left:5px;">${esc(item.pos)}</span>` : ''}
                <span style="margin-left:6px;color:#1F2937;">${esc(item.zh)}</span>
                ${item.examTags && item.examTags.length ? `<div style="font-size:0.76rem;color:#166534;margin-top:2px;">🔥 ${esc(item.examTags.slice(0, 4).join('；'))}${item.examTags.length > 4 ? '…' : ''}</div>` : ''}
              </div>
            </label>
            <button type="button" class="chip-btn" data-t1-wb-rm="${esc(item.key)}" title="移除">✕</button>
          </div>
        `).join('');
      }
    }

    const qbCnt = document.getElementById('t1QuizBasketCount');
    const qbList = document.getElementById('t1QuizBasketList');
    const qArr = Array.from(state.savedQuestions.values());
    const qChecked = qArr.filter(x => x.checked).length;
    if (qbCnt) qbCnt.textContent = `${qChecked} / ${qArr.length}`;
    if (qbList) {
      if (!qArr.length) {
        qbList.innerHTML = '尚未加入歷屆詞彙題。在上方搜尋結果點「＋ 加入練習籃」，即可將查到的單字題彙整輸出成練習圖片。';
      } else {
        qbList.innerHTML = qArr.map((q, i) => `
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:9px 11px;border:1px solid #CBD5E1;border-left:4px solid #1B365D;border-radius:8px;background:${q.checked ? '#F8FAFC' : '#FFFFFF'};margin-bottom:8px;">
            <label style="display:flex;align-items:flex-start;gap:8px;flex:1;cursor:pointer;min-width:0;">
              <input type="checkbox" ${q.checked ? 'checked' : ''} data-t1-qb-toggle="${esc(q.key)}" style="margin-top:4px;accent-color:var(--navy);" />
              <div style="font-size:0.86rem;min-width:0;flex:1;">
                <div>
                  <strong>${i + 1}. [${esc(q.yearChip)} 第${esc(q.qno)}題・詞彙題]</strong>
                  <span class="badge-ans" style="margin-left:5px;">(${esc(q.origOpt)}) ${esc(q.origWord)}</span>
                </div>
                <div style="color:#334155;margin-top:4px;line-height:1.5;">${esc(q.stem)}</div>
                ${q.optionsLine ? `<div style="color:#64748B;font-size:0.8rem;margin-top:3px;">${esc(q.optionsLine)}</div>` : ''}
              </div>
            </label>
            <button type="button" class="chip-btn" data-t1-qb-rm="${esc(q.key)}" title="移除">✕</button>
          </div>
        `).join('');
      }
    }
  }

  function runSearch() {
    const q = (document.getElementById('t1SearchInput')?.value || '').trim();
    const lv = document.getElementById('t1LevelSelect')?.value || '';
    const pos = document.getElementById('t1PosSelect')?.value || '';
    state.query = q;
    state.level = lv;
    state.pos = pos;

    if (q) {
      state.searchHistory = [q, ...state.searchHistory.filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 12);
      renderHistory();
    }

    const sumEl = document.getElementById('t1SummaryBar');
    const resEl = document.getElementById('t1ResultsArea');
    if (!sumEl || !resEl) return;

    if (!q && !lv && !pos) {
      sumEl.textContent = '輸入關鍵字或選擇級數／詞性即可查詢。';
      resEl.innerHTML = '';
      return;
    }

    let all;
    try {
      all = window.AppCore && typeof window.AppCore.queryAllDatabases === 'function'
        ? window.AppCore.queryAllDatabases(q, { level: lv, pos })
        : { candidates: [], vocabSenses: [], totalVocabMatched: 0, examVocab: [], examSummary: null };
    } catch (err) {
      console.error('Tab 1 search error:', err);
      sumEl.innerHTML = `<span style="color:#B91C1C;font-weight:700;">⚠️ 查詢發生錯誤：${esc(err && err.message ? err.message : String(err))}</span>`;
      resEl.innerHTML = '';
      return;
    }
    state.currentResult = all;

    const filteredVocab = (all.vocabSenses || []).slice(0, 50);
    const totalVocabMatched = all.totalVocabMatched || filteredVocab.length;
    state._lastFilteredVocab = filteredVocab;

    // Strictly retain ONLY 單字題 (ExamVocabDB)
    const rawExamRecords = (all.examSummary && Array.isArray(all.examSummary.records))
      ? all.examSummary.records
      : [];
    const examRecords = rawExamRecords.filter(r => !r.sourceType || r.sourceType === '單字題');
    state._lastExamRecords = examRecords;

    if (!q) {
      const conds = [];
      if (lv) conds.push(`Level ${lv}`);
      if (pos) conds.push(`詞性 ${pos}`);
      sumEl.innerHTML = `
        <strong>依條件瀏覽：</strong>${esc(conds.join('・'))}｜
        <strong>符合字條：</strong>共 ${totalVocabMatched} 筆（目前顯示前 ${filteredVocab.length} 筆，可輸入關鍵字進一步縮小範圍）
      `;
    } else {
      const candText = all.candidates && all.candidates.length ? all.candidates.join('、') : q;
      sumEl.innerHTML = `
        <strong>查詢詞頭：</strong>${esc(candText)}｜
        <strong>Level 1–6 單字命中：</strong>${totalVocabMatched > filteredVocab.length ? `顯示 ${filteredVocab.length} / 共 ${totalVocabMatched}` : filteredVocab.length} 筆｜
        <strong>歷屆詞彙題命中：</strong>${examRecords.length} 題
      `;
    }

    const linkWord = (all.candidates && all.candidates[0]) || q || '';
    const camHtml = linkWord
      ? (window.AppCore.renderCambridgeLinksHtml
          ? window.AppCore.renderCambridgeLinksHtml(linkWord, linkWord, 'btn btn-ghost', '')
          : `<a class="btn btn-ghost" href="${window.AppCore.cambridgeUrl(linkWord)}" target="_blank" rel="noopener">🔗 劍橋繁中（${esc(linkWord)}）</a>`)
      : '';

    const vocabHeaderBar = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin:0 0 10px;">
        <h3 style="margin:0;color:var(--navy);">a. Level 1–6 單字／附錄結果</h3>
        ${filteredVocab.length ? `<button type="button" class="chip-btn" onclick="window.AppTabs.VocabSearch.addAllVisibleWords()">＋ 將目前 ${filteredVocab.length} 筆全部加入字詞籃</button>` : ''}
      </div>
    `;

    const vocabCards = filteredVocab.map((s, idx) => {
      const sKey = makeSenseKey(s);
      const inBasket = state.savedWords.has(sKey);
      const lvMeta = (window.AppCore.LEVEL_META && window.AppCore.LEVEL_META[s.level]) || null;
      const lvCls = lvMeta ? lvMeta.cls : 'lv-A';
      const lvLbl = lvMeta ? lvMeta.label : `L${s.level}`;
      return `
        <div class="vocab-card" style="margin-bottom:10px;">
          <div class="vocab-card-head" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
              <strong>${esc(s.word)}</strong>
              <span class="lv-badge ${lvCls}">${esc(lvLbl)}</span>
              <span class="pos-tag">${esc(s.pos)}</span>
              ${window.AppCore.renderCambridgeLinksHtml ? window.AppCore.renderCambridgeLinksHtml(s.word, s.word, 'cambridge-link', 'font-size:0.72rem;padding:1px 7px;') : ''}
            </div>
            <button type="button" class="chip-btn" onclick="window.AppTabs.VocabSearch.addWordByIndex(${idx})">${inBasket ? '✓ 已在字詞籃' : '＋ 加入字詞籃'}</button>
          </div>
          <div class="vocab-card-body">
            <div><strong>${esc(s.zh)}</strong></div>
            ${s.exEn ? `<div style="margin-top:4px;color:#334155;">${esc(s.exEn)}</div>` : ''}
            ${s.exZh ? `<div style="color:#64748B;font-size:0.86rem;">${esc(s.exZh)}</div>` : ''}
            ${s.note ? `<div style="margin-top:4px;font-size:0.83rem;color:#92400E;">★ ${esc(s.note)}</div>` : ''}
            ${s.confusable ? `<div style="margin-top:4px;font-size:0.81rem;color:#6B21A8;">⚡ 易混淆字：${esc(s.confusable)}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');

    const examHeaderBar = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin:18px 0 8px;">
        <h3 style="margin:0;color:var(--navy);">b. 歷屆詞彙題（單字選擇題）考情彙整</h3>
        ${examRecords.length ? `<button type="button" class="chip-btn" onclick="window.AppTabs.VocabSearch.addAllVisibleQuestions()">＋ 將目前 ${examRecords.length} 題全部加入練習籃</button>` : ''}
      </div>
    `;

    const examListHtml = examRecords.length
      ? examRecords.map((r, idx) => {
          const enriched = enrichVocabQuestionRecord(r);
          const inQ = state.savedQuestions.has(enriched.key);
          const leftColor = r.isOrigAns ? '#16A34A' : '#2563EB';
          return `
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;padding:10px 12px;border:1px solid #CBD5E1;border-left:4px solid ${leftColor};border-radius:8px;background:#fff;margin-bottom:8px;">
              <div style="flex:1;font-size:0.88rem;min-width:0;">
                <div>
                  <strong>${esc(r.yearChip)} 第${esc(r.qno)}題 (${esc(r.origOpt)})</strong> — <strong>${esc(r.origWord || '')}</strong>
                  ${r.isOrigAns ? '<span class="badge-ans" style="margin-left:5px;">★正解</span>' : ''}
                  ${r.isHeadwordFallback ? '<span class="badge-year" style="margin-left:5px;">詞頭關聯</span>' : ''}
                  ${r.meaning ? `<span style="color:#475569;">：${esc(r.meaning)}</span>` : ''}
                </div>
                ${enriched.stem ? `<div style="color:#1F2937;margin-top:5px;line-height:1.55;">${esc(enriched.stem)}</div>` : ''}
                ${enriched.optionsLine ? `<div style="color:#475569;font-size:0.83rem;margin-top:3px;">${esc(enriched.optionsLine)}</div>` : ''}
                ${enriched.questionZh ? `<div style="color:#64748B;font-size:0.82rem;margin-top:3px;">中譯：${esc(enriched.questionZh)}</div>` : ''}
                ${enriched.questionGrammarNote ? `<div class="q-grammar-line" style="margin-top:5px;padding:4px 8px;font-size:0.8rem;"><span class="q-grammar-badge">📐 題幹句構</span>${esc(enriched.questionGrammarNote)}</div>` : ''}
              </div>
              <div style="flex-shrink:0;">
                <button type="button" class="chip-btn" style="white-space:nowrap;" onclick="window.AppTabs.VocabSearch.addQuestionByIndex(${idx})">${inQ ? '✓ 已在練習籃' : '＋ 加入練習籃'}</button>
              </div>
            </div>
          `;
        }).join('')
      : '<div style="color:#64748B;font-size:0.88rem;">尚無歷屆詞彙題命中紀錄。</div>';

    resEl.innerHTML = `
      ${linkWord ? `<div class="btn-group" style="margin-bottom:14px;display:flex;flex-wrap:wrap;gap:8px;">
        ${camHtml}
        <a class="btn btn-ghost" href="${oxfordUrl(linkWord)}" target="_blank" rel="noopener">📖 Oxford（${esc(linkWord)}）</a>
      </div>` : ''}
      ${vocabHeaderBar}
      ${vocabCards || '<div style="color:#64748B;margin-bottom:14px;">無符合篩選條件的單字詞條。</div>'}
      ${examHeaderBar}
      ${examListHtml}
    `;
  }

  function getSelectedWords() {
    const arr = Array.from(state.savedWords.values()).filter(x => x.checked);
    if (!arr.length) { toast('請先勾選至少 1 個字詞！'); return null; }
    return arr;
  }

  function getSelectedQuestions() {
    const arr = Array.from(state.savedQuestions.values()).filter(x => x.checked);
    if (!arr.length) { toast('請先勾選至少 1 題歷屆詞彙題！'); return null; }
    return arr;
  }

  function getWordOpts() {
    return {
      showExample: document.getElementById('t1OptEx')?.checked !== false,
      showNote: document.getElementById('t1OptNote')?.checked !== false,
      showExamHist: document.getElementById('t1OptHist')?.checked !== false
    };
  }

  function bindEvents() {
    document.getElementById('t1BtnSearch')?.addEventListener('click', runSearch);
    document.getElementById('t1SearchInput')?.addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(); });
    document.getElementById('t1LevelSelect')?.addEventListener('change', runSearch);
    document.getElementById('t1PosSelect')?.addEventListener('change', runSearch);

    document.querySelectorAll('[data-t1-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        const inp = document.getElementById('t1SearchInput');
        if (inp) inp.value = btn.dataset.t1Q || '';
        runSearch();
      });
    });

    document.getElementById('t1HistoryWrap')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-t1-hist]');
      if (!btn) return;
      const inp = document.getElementById('t1SearchInput');
      if (inp) inp.value = btn.dataset.t1Hist || '';
      runSearch();
    });

    document.getElementById('t1WordBasketList')?.addEventListener('change', e => {
      const cb = e.target.closest('[data-t1-wb-toggle]');
      if (!cb) return;
      const it = state.savedWords.get(cb.dataset.t1WbToggle);
      if (it) { it.checked = cb.checked; renderBaskets(); }
    });
    document.getElementById('t1WordBasketList')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-t1-wb-rm]');
      if (!btn) return;
      state.savedWords.delete(btn.dataset.t1WbRm);
      renderBaskets();
    });
    document.getElementById('t1QuizBasketList')?.addEventListener('change', e => {
      const cb = e.target.closest('[data-t1-qb-toggle]');
      if (!cb) return;
      const it = state.savedQuestions.get(cb.dataset.t1QbToggle);
      if (it) { it.checked = cb.checked; renderBaskets(); }
    });
    document.getElementById('t1QuizBasketList')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-t1-qb-rm]');
      if (!btn) return;
      state.savedQuestions.delete(btn.dataset.t1QbRm);
      renderBaskets();
    });

    document.getElementById('t1WbAll')?.addEventListener('click', () => { state.savedWords.forEach(x => x.checked = true); renderBaskets(); });
    document.getElementById('t1WbNone')?.addEventListener('click', () => { state.savedWords.forEach(x => x.checked = false); renderBaskets(); });
    document.getElementById('t1WbClear')?.addEventListener('click', () => { state.savedWords.clear(); renderBaskets(); toast('已清空單字筆記籃'); });

    document.getElementById('t1QbAll')?.addEventListener('click', () => { state.savedQuestions.forEach(x => x.checked = true); renderBaskets(); });
    document.getElementById('t1QbNone')?.addEventListener('click', () => { state.savedQuestions.forEach(x => x.checked = false); renderBaskets(); });
    document.getElementById('t1QbClear')?.addEventListener('click', () => { state.savedQuestions.clear(); renderBaskets(); toast('已清空詞彙題練習籃'); });

    const bS = document.getElementById('t1BtnImgSingle');
    const bP = document.getElementById('t1BtnImgPaged');
    bS?.addEventListener('click', () => { state.imgLayoutMode = 'single'; bS.classList.add('active'); bP.classList.remove('active'); });
    bP?.addEventListener('click', () => { state.imgLayoutMode = 'paged'; bP.classList.add('active'); bS.classList.remove('active'); });

    document.getElementById('t1BtnWbImg')?.addEventListener('click', async () => {
      const items = getSelectedWords(); if (!items) return;
      const title = (document.getElementById('t1WbTitle')?.value || '').trim() || DEFAULT_WORDLIST_TITLE;
      await window.AppCore.ImageExporter.exportTab1Images(
        { title, mode: 'wordlist', items, opts: getWordOpts() },
        state.imgLayoutMode,
        document.getElementById('t1ChkImgPrev')?.checked
      );
    });

    const getQbTitle = () => (document.getElementById('t1QbTitle')?.value || '').trim() || DEFAULT_QUIZ_TITLE;
    document.getElementById('t1BtnQbImgS')?.addEventListener('click', async () => {
      const questions = getSelectedQuestions(); if (!questions) return;
      await window.AppCore.ImageExporter.exportTab1Images(
        { title: `${getQbTitle()}（學生練習卷）`, mode: 'practiceStudent', questions },
        state.imgLayoutMode,
        document.getElementById('t1ChkImgPrev')?.checked
      );
    });
    document.getElementById('t1BtnQbImgT')?.addEventListener('click', async () => {
      const questions = getSelectedQuestions(); if (!questions) return;
      await window.AppCore.ImageExporter.exportTab1Images(
        { title: `${getQbTitle()}（教師詳解版）`, mode: 'practiceTeacher', questions },
        state.imgLayoutMode,
        document.getElementById('t1ChkImgPrev')?.checked
      );
    });
  }

  return {
    init() {
      renderShell();
      bindEvents();
      renderBaskets();
      window.AppCore.onDbUpdated(which => {
        if ((which === 'vocab' || which === 'exam') && (state.query || state.level || state.pos)) {
          runSearch();
        }
      });
    },
    searchTerm(t) {
      const inp = document.getElementById('t1SearchInput');
      if (inp) inp.value = t;
      runSearch();
    },
    addWordByIndex(idx) {
      const s = (state._lastFilteredVocab || [])[idx];
      if (!s) return;
      const key = makeSenseKey(s);
      const ex = window.AppCore.ExamVocabDB ? window.AppCore.ExamVocabDB.getExamSummaryForWord(s.word) : null;
      state.savedWords.set(key, {
        key, checked: true, word: s.word, level: s.level, pos: s.pos, zh: s.zh,
        exEn: s.exEn || '', exZh: s.exZh || '', note: s.note || '',
        examTags: ex ? ex.tags : []
      });
      renderBaskets(); runSearch(); toast(`已加入單字筆記籃：${s.word}`);
    },
    addAllVisibleWords() {
      const list = state._lastFilteredVocab || [];
      list.forEach(s => {
        const key = makeSenseKey(s);
        const ex = window.AppCore.ExamVocabDB ? window.AppCore.ExamVocabDB.getExamSummaryForWord(s.word) : null;
        state.savedWords.set(key, {
          key, checked: true, word: s.word, level: s.level, pos: s.pos, zh: s.zh,
          exEn: s.exEn || '', exZh: s.exZh || '', note: s.note || '',
          examTags: ex ? ex.tags : []
        });
      });
      renderBaskets(); runSearch(); toast(`已加入 ${list.length} 筆字詞至單字筆記籃！`);
    },
    addQuestionByIndex(idx) {
      const r = (state._lastExamRecords || [])[idx];
      if (!r) return;
      const q = enrichVocabQuestionRecord(r);
      state.savedQuestions.set(q.key, q);
      renderBaskets(); runSearch(); toast(`已加入練習籃：${q.yearChip} 第${q.qno}題`);
    },
    addAllVisibleQuestions() {
      const list = state._lastExamRecords || [];
      list.forEach(r => { const q = enrichVocabQuestionRecord(r); state.savedQuestions.set(q.key, q); });
      renderBaskets(); runSearch(); toast(`已加入 ${list.length} 題歷屆詞彙題至練習籃！`);
    }
  };
})();
