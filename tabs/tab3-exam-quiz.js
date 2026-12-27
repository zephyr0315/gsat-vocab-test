// ==========================================================================
// tabs/tab3-exam-quiz.js — 單字出題分頁（學生每日練習精簡版）
// 特色：僅保留「單字詞彙題」、隨機出題 1–20 題（最低 1 題）、
//       預設可改表頭「高中學測英文考古題 單字題庫」、僅保留圖片 (.png) 匯出
//       已移除其他題型子分頁、考題上傳 OCR/PDF 查答案、Word 與 PDF 匯出
// ==========================================================================
window.AppTabs = window.AppTabs || {};

window.AppTabs.ExamQuiz = (function() {
  const LETTERS = ['A', 'B', 'C', 'D'];
  const DEFAULT_EXAM_TITLE = '高中學測英文考古題 單字題庫';

  const state = {
    selectedQuestionYears: new Set(),
    selectedVocabYears: new Set(),
    currentQuiz: [],
    currentView: 'interactive',     // 'interactive' | 'student' | 'teacher'
    quizMode: 'instant',            // 'instant' | 'exam'
    userAnswers: {},
    quizSubmitted: false,
    showWrongOnly: false,
    peekedQuestions: new Set(),
    quizSeconds: 0,
    quizTimerHandle: null,
    interactiveDetailMode: 'advanced',
    teacherDetailMode: 'advanced',
    showGrammarNote: true,
    isFullArchiveMode: false,
    archiveSortOrder: 'desc',
    archiveShuffleOptions: false,
    currentQuizIsArchive: false,
    currentQuizArchiveShuffled: false,
    imgLayoutMode: 'single'
  };

  function getDB() { return window.AppCore.ExamVocabDB; }
  function esc(s) { return window.AppCore.escapeHtml(s); }
  function parseExamMeta(y) { return window.AppCore.parseExamMeta(y); }
  function toast(m) { window.AppCore.showToast(m); }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function generateBalancedAnswerSlots(n) {
    const base = Math.floor(n / 4);
    const rem = n % 4;
    const slots = [];
    for (let k = 0; k < 4; k++) {
      for (let c = 0; c < base; c++) slots.push(k);
    }
    slots.push(...shuffleArray([0, 1, 2, 3]).slice(0, rem));
    return shuffleArray(slots);
  }

  function primaryPOS(posStr) {
    if (!posStr) return '';
    return posStr.split('/')[0].trim().toLowerCase();
  }

  function inflectionTag(entry) {
    const w = entry.word.toLowerCase();
    const l = entry.lemma.toLowerCase();
    const p = primaryPOS(entry.pos);
    if (p === 'v.') {
      if (w !== l && w.endsWith('ing')) return 'v_ing';
      if (w !== l && w.endsWith('ed')) return 'v_ed';
      if (w !== l && w.endsWith('s')) return 'v_3sg';
      return 'v_base';
    }
    if (p === 'n.') {
      if (w !== l && w.endsWith('s')) return 'n_pl';
      return 'n_sg';
    }
    return p;
  }

  function formatDisplayWord(word, startsWithBlank) {
    if (!word) return '';
    if (startsWithBlank) return word.charAt(0).toUpperCase() + word.slice(1);
    if (word[0] === word[0].toUpperCase() && word[0] !== word[0].toLowerCase()) {
      return word.charAt(0).toLowerCase() + word.slice(1);
    }
    return word;
  }

  function pickDistractors(ansEntry, mode) {
    const db = getDB();
    const vocabPool = db.vocab.filter(v => state.selectedVocabYears.has(v.year));
    const effectivePool = vocabPool.length >= 4 ? vocabPool : db.vocab;
    let fellBackToAll = false;

    const usedLemmas = new Set([ansEntry.lemma.toLowerCase()]);
    const usedWords = new Set([ansEntry.word.toLowerCase()]);
    const picked = [];

    function trySampleFrom(pool) {
      for (const item of shuffleArray(pool)) {
        if (picked.length >= 3) break;
        const lem = item.lemma.toLowerCase();
        const wrd = item.word.toLowerCase();
        if (usedLemmas.has(lem) || usedWords.has(wrd)) continue;
        usedLemmas.add(lem);
        usedWords.add(wrd);
        picked.push(item);
      }
    }

    if (mode === 'pos') {
      const targetTag = inflectionTag(ansEntry);
      const targetPos = primaryPOS(ansEntry.pos);
      trySampleFrom(effectivePool.filter(v => inflectionTag(v) === targetTag));
      if (picked.length < 3) trySampleFrom(effectivePool.filter(v => primaryPOS(v.pos) === targetPos));
      if (picked.length < 3 && targetPos) trySampleFrom(effectivePool.filter(v => v.pos.toLowerCase().includes(targetPos)));
    }
    if (picked.length < 3) trySampleFrom(effectivePool);
    if (picked.length < 3) {
      fellBackToAll = true;
      trySampleFrom(db.vocab);
    }
    return { picked, fellBackToAll };
  }

  function buildQuestionItem(qObj, targetSlotIndex, mode) {
    const startsWithBlank = qObj.stem.trim().startsWith('______');
    const { picked: distractors, fellBackToAll } = pickDistractors(qObj.ansEntry, mode);
    const options = new Array(4);
    options[targetSlotIndex] = {
      letter: LETTERS[targetSlotIndex],
      displayWord: formatDisplayWord(qObj.ansEntry.word, startsWithBlank),
      isCorrect: true,
      entry: qObj.ansEntry
    };
    let dIdx = 0;
    for (let i = 0; i < 4; i++) {
      if (i === targetSlotIndex) continue;
      const d = distractors[dIdx++];
      options[i] = {
        letter: LETTERS[i],
        displayWord: formatDisplayWord(d.word, startsWithBlank),
        isCorrect: false,
        entry: d
      };
    }
    return {
      question: qObj,
      correctSlot: targetSlotIndex,
      correctLetter: LETTERS[targetSlotIndex],
      options,
      fellBackToAll
    };
  }

  function buildArchiveQuestionItem(qObj, targetSlotIndex = null) {
    const origCorrectLetter = qObj.origAnsLetter;
    if (targetSlotIndex === null) {
      const correctSlot = Math.max(0, LETTERS.indexOf(origCorrectLetter));
      const options = qObj.origOptions.map(o => ({
        letter: o.letter, displayWord: o.word, isCorrect: o.letter === origCorrectLetter, entry: o.entry
      }));
      return { question: qObj, correctSlot, correctLetter: origCorrectLetter, options, isArchiveItem: true, isShuffledArchive: false };
    }
    const correctOrig = qObj.origOptions.find(o => o.letter === origCorrectLetter) || qObj.origOptions[0];
    const otherOrigs = shuffleArray(qObj.origOptions.filter(o => o !== correctOrig));
    const options = new Array(4);
    options[targetSlotIndex] = { letter: LETTERS[targetSlotIndex], displayWord: correctOrig.word, isCorrect: true, entry: correctOrig.entry };
    let oIdx = 0;
    for (let i = 0; i < 4; i++) {
      if (i === targetSlotIndex) continue;
      const it = otherOrigs[oIdx++];
      options[i] = { letter: LETTERS[i], displayWord: it.word, isCorrect: false, entry: it.entry };
    }
    return { question: qObj, correctSlot: targetSlotIndex, correctLetter: LETTERS[targetSlotIndex], options, isArchiveItem: true, isShuffledArchive: true };
  }

  function getDisplayQNo(item, idx) {
    return state.currentQuizIsArchive ? (item.question.qnoNum || (idx + 1)) : (idx + 1);
  }

  function getArchiveYearCounts() {
    const map = {};
    for (const item of state.currentQuiz) {
      const y = item.question.year;
      map[y] = (map[y] || 0) + 1;
    }
    return map;
  }

  function getArchiveHeaderSummary() {
    const seen = [];
    for (const it of state.currentQuiz) if (!seen.includes(it.question.year)) seen.push(it.question.year);
    const yrs = seen.map(y => parseExamMeta(y).chipLabel);
    const yrsText = yrs.length <= 4 ? yrs.join('、') : `${yrs[0]}–${yrs[yrs.length - 1]} 等共 ${yrs.length} 份試卷`;
    return `${yrsText}完整考古題（${state.currentQuizArchiveShuffled ? '原題順序・選項隨機' : '原題原序'}）・共 ${state.currentQuiz.length} 題`;
  }

  function getArchiveYearSubLabel() {
    return state.currentQuizArchiveShuffled ? '原卷題號・每題 4 選項隨機打亂' : '原卷題號與 A–D 選項順序';
  }

  function computeDistribution() {
    const counts = { A: 0, B: 0, C: 0, D: 0 };
    for (const it of state.currentQuiz) counts[it.correctLetter]++;
    return counts;
  }

  function buildExportCtx(overrideItems, overrideTitle) {
    const quiz = overrideItems || state.currentQuiz;
    const isArchive = overrideItems ? false : state.currentQuizIsArchive;
    const titleEl = document.getElementById('q3_examTitleInput');
    const title = overrideTitle || (titleEl ? titleEl.value.trim() : '') || DEFAULT_EXAM_TITLE;
    const dist = { A: 0, B: 0, C: 0, D: 0 };
    for (const it of quiz) dist[it.correctLetter]++;
    return {
      title,
      quiz,
      isArchive,
      archiveHeaderSummary: getArchiveHeaderSummary(),
      archiveYearSubLabel: getArchiveYearSubLabel(),
      yearCounts: getArchiveYearCounts(),
      dist,
      showGrammarNote: state.showGrammarNote
    };
  }

  function renderShell() {
    const root = document.getElementById('tabPanelQuiz');
    if (!root) return;

    root.innerHTML = `
      <div id="q3_sub_vocab" class="q3-subpanel active">
        <section class="card no-print">
          <h2 class="section-title">⚙️ 單字出題設定（隨機 1–20 題・歷屆詞彙題庫）</h2>

          <!-- Full Archive Mode Toggle -->
          <div class="archive-mode-banner" id="q3_archiveModeBanner">
            <label class="archive-check-label" for="q3_chkFullArchive">
              <input type="checkbox" id="q3_chkFullArchive" />
              <span>
                <span class="archive-check-title">📚 完整考古題模式（調取指定年份完整歷屆單字題）</span>
                <span class="archive-check-desc">勾選後直接調取下方「題目年份」的完整歷屆詞彙題，保留原題號與原卷 4 選項，可切換「原卷順序」或「隨機打亂選項」</span>
              </span>
            </label>
            <div class="archive-sort-wrap">
              <div class="switch-pair">
                <span class="switch-label">選項順序：</span>
                <div class="quiz-mode-switch">
                  <button type="button" class="mode-pill active" id="q3_btnArchiveOptOrig" onclick="window.AppTabs.ExamQuiz.setArchiveShuffleOptions(false)">📌 原卷順序 (A–D)</button>
                  <button type="button" class="mode-pill" id="q3_btnArchiveOptShuffle" onclick="window.AppTabs.ExamQuiz.setArchiveShuffleOptions(true)">🔀 隨機打亂選項</button>
                </div>
              </div>
              <div class="switch-pair">
                <span class="switch-label">多屆排序：</span>
                <div class="quiz-mode-switch">
                  <button type="button" class="mode-pill active" id="q3_btnArchiveDesc" onclick="window.AppTabs.ExamQuiz.setArchiveSortOrder('desc')">新→舊</button>
                  <button type="button" class="mode-pill" id="q3_btnArchiveAsc" onclick="window.AppTabs.ExamQuiz.setArchiveSortOrder('asc')">舊→新</button>
                </div>
              </div>
            </div>
          </div>

          <div class="controls-grid">
            <!-- 1. Question Count (1-20) -->
            <div class="control-group" id="q3_countControlGroup">
              <label class="control-label" for="q3_qCountInput">1. 隨機出題數量（1–20 題）</label>
              <div class="count-row">
                <input type="range" id="q3_qCountRange" min="1" max="20" value="5" />
                <input type="number" id="q3_qCountInput" min="1" max="20" value="5" />
                <span style="font-size:0.88rem;color:var(--muted);font-weight:600;">題</span>
              </div>
              <div class="preset-chips">
                <button type="button" class="chip-btn" data-q3-count="1">1 題</button>
                <button type="button" class="chip-btn active" data-q3-count="5">5 題（每日練）</button>
                <button type="button" class="chip-btn" data-q3-count="10">10 題（新制）</button>
                <button type="button" class="chip-btn" data-q3-count="15">15 題（舊制）</button>
                <button type="button" class="chip-btn" data-q3-count="20">20 題（加量）</button>
              </div>
              <div class="disabled-note-pill">完整考古題模式中會自動調取所選題目年份的全數題目</div>
            </div>

            <!-- 2. Question Years Picker -->
            <div class="control-group" id="q3_qYearControlGroup">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                <span class="control-label" style="margin:0;">2. 抽「題目」年份範圍（逐屆勾選）</span>
                <div style="display:flex;gap:4px;flex-wrap:wrap;">
                  <button type="button" class="chip-btn" id="q3_btnQAll" style="padding:2px 8px;font-size:0.74rem;">全選</button>
                  <button type="button" class="chip-btn" id="q3_btnQClear" style="padding:2px 8px;font-size:0.74rem;">全不選</button>
                  <button type="button" class="chip-btn" id="q3_btnQGsat" style="padding:2px 8px;font-size:0.74rem;">學測</button>
                  <button type="button" class="chip-btn" id="q3_btnQRecent" style="padding:2px 8px;font-size:0.74rem;">115–111</button>
                  <button type="button" class="chip-btn" id="q3_btnQOld" style="padding:2px 8px;font-size:0.74rem;">110–106</button>
                  <button type="button" class="chip-btn" id="q3_btnQOlder" style="padding:2px 8px;font-size:0.74rem;">105–100</button>
                  <button type="button" class="chip-btn" id="q3_btnQAst" style="padding:2px 8px;font-size:0.74rem;border-color:#C084FC;color:#6B21A8;">指考</button>
                </div>
              </div>
              <div class="year-grid" id="q3_qYearGrid"></div>
              <div id="q3_qYearHint" style="margin-top:8px;font-size:0.79rem;color:var(--muted);font-weight:600;"></div>
            </div>

            <!-- 3. Distractor Vocab Years Picker -->
            <div class="control-group" id="q3_vYearControlGroup">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                <span class="control-label" style="margin:0;">3. 抽「干擾單字」年份範圍</span>
                <div style="display:flex;gap:4px;flex-wrap:wrap;">
                  <button type="button" class="chip-btn" id="q3_btnVSyncQ" style="padding:2px 8px;font-size:0.74rem;border-color:var(--emerald);color:var(--emerald);">同題目年份</button>
                  <button type="button" class="chip-btn" id="q3_btnVAll" style="padding:2px 8px;font-size:0.74rem;">全選</button>
                  <button type="button" class="chip-btn" id="q3_btnVGsat" style="padding:2px 8px;font-size:0.74rem;">學測</button>
                  <button type="button" class="chip-btn" id="q3_btnVRecent" style="padding:2px 8px;font-size:0.74rem;">115–111</button>
                  <button type="button" class="chip-btn" id="q3_btnVAst" style="padding:2px 8px;font-size:0.74rem;border-color:#C084FC;color:#6B21A8;">指考</button>
                </div>
              </div>
              <div class="year-grid" id="q3_vYearGrid"></div>
              <div id="q3_vYearHint" style="margin-top:8px;font-size:0.79rem;color:var(--emerald);font-weight:600;"></div>
              <div class="disabled-note-pill">完整考古題模式中保留大考原卷 4 個單字，不使用跨屆干擾詞庫</div>
            </div>

            <!-- 4. Distractor Mode & Editable Header Title -->
            <div class="control-group">
              <div id="q3_distractorModeSection">
                <span class="control-label">4. 選項干擾項抽取模式</span>
                <div class="radio-stack">
                  <label class="radio-card">
                    <input type="radio" name="q3_distractorMode" value="pure" checked />
                    <div>
                      <strong>所有單字完全隨機抽取</strong>
                      <span>1 正解 + 從上方「干擾單字年份」詞庫中隨機挑 3 個不同原形單字</span>
                    </div>
                  </label>
                  <label class="radio-card">
                    <input type="radio" name="q3_distractorMode" value="pos" />
                    <div>
                      <strong>僅挑選同詞性單字出題（擬真測驗）</strong>
                      <span>優先挑選與正解同詞性／相近詞尾變化的單字，避免詞性秒殺</span>
                    </div>
                  </label>
                </div>
              </div>
              <div class="disabled-note-pill sub-disabled-note" id="q3_distractorDisabledNote">完整考古題模式中保留大考原卷 (A)–(D) 選項</div>
              <label class="control-label" for="q3_examTitleInput" style="margin-top:10px;">5. 考卷表頭標題（可自由修改）</label>
              <input type="text" id="q3_examTitleInput" class="text-input" value="${DEFAULT_EXAM_TITLE}" />
            </div>
          </div>

          <!-- Optional CSV Database Update (Collapsed for Teachers) -->
          <details class="csv-details">
            <summary>📂 題庫更新區（老師專用：可匯入新版單字題庫 CSV 並匯出 exam-vocab.js）</summary>
            <div class="csv-upload-grid">
              <div>
                <label class="file-label" for="q3_fileQuestionsCsv">匯入新版「題目與答案 CSV」</label>
                <input type="file" id="q3_fileQuestionsCsv" accept=".csv,text/csv" />
              </div>
              <div>
                <label class="file-label" for="q3_fileVocabCsv">匯入新版「歷屆選項單字庫 CSV」</label>
                <input type="file" id="q3_fileVocabCsv" accept=".csv,text/csv" />
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="btn btn-ghost" id="q3_btnExportExamJs">💾 匯出為新版 exam-vocab.js</button>
                <button type="button" class="btn btn-ghost" id="q3_btnResetDb">↺ 恢復內建資料庫</button>
              </div>
            </div>
          </details>

          <!-- Main Generate Action -->
          <div class="action-bar" style="justify-content:flex-start;">
            <button type="button" class="btn btn-primary" id="q3_btnGenerate">🎲 隨機生成單字題</button>
            <label class="inline-check q-grammar-toggle" title="勾選後將於教師預覽、互動解答與詳解圖片中顯示題幹句構解析">
              <input type="checkbox" id="q3_chkShowGrammar" checked />
              <span>📐 顯示題幹文法句構解析</span>
            </label>
          </div>

          <!-- Image Export Actions ONLY (No Word / No PDF) -->
          <div class="img-export-bar">
            <div class="img-btn-group">
              <span class="img-bar-label">🖼️ 輸出高清圖片 (.png)：</span>
              <button type="button" class="btn btn-img-student" id="q3_btnImgStudent">🖼️ 學生練習卷圖片</button>
              <button type="button" class="btn btn-img-teacher" id="q3_btnImgTeacher">🖼️ 教師標準詳解圖片</button>
              <button type="button" class="btn btn-img-adv" id="q3_btnImgTeacherAdv">🖼️ 教師進階詳解圖片</button>
            </div>
            <div class="img-options-group">
              <div class="quiz-mode-switch">
                <button type="button" class="mode-pill active" id="q3_btnImgModeSingle" onclick="window.AppTabs.ExamQuiz.setImageLayoutMode('single')">📜 單張長圖</button>
                <button type="button" class="mode-pill" id="q3_btnImgModePaged" onclick="window.AppTabs.ExamQuiz.setImageLayoutMode('paged')">📱 LINE 清晰分頁</button>
              </div>
              <label class="inline-check">
                <input type="checkbox" id="q3_chkImgPreview" checked />
                <span>先預覽再存圖</span>
              </label>
            </div>
          </div>
        </section>

        <!-- Interactive & Preview Section -->
        <section class="card">
          <div class="toolbar-row no-print">
            <div class="tabs" role="tablist">
              <button type="button" class="tab-btn active" data-q3-view="interactive">✍️ 互動答題</button>
              <button type="button" class="tab-btn" data-q3-view="student">👨‍🎓 學生版預覽</button>
              <button type="button" class="tab-btn" data-q3-view="teacher">👩‍🏫 教師詳解預覽</button>
            </div>
            <div class="dist-bar" id="q3_answerDistBar"></div>
          </div>

          <div id="q3_previewContainer"></div>
        </section>
      </div>
    `;
  }

  function updateYearHints() {
    const db = getDB();
    const qEl = document.getElementById('q3_qYearHint');
    const vEl = document.getElementById('q3_vYearHint');
    const qEligible = db.questions.filter(q => state.selectedQuestionYears.has(q.year)).length;
    const vEligible = db.vocab.filter(v => state.selectedVocabYears.has(v.year)).length;

    if (qEl) {
      if (state.selectedQuestionYears.size === 0) {
        qEl.style.color = '#DC2626';
        qEl.textContent = '尚未勾選任何題目年份（請至少勾選 1 屆）';
      } else if (state.isFullArchiveMode) {
        qEl.style.color = '#975A16';
        qEl.textContent = `已勾選 ${state.selectedQuestionYears.size} 屆｜完整考古題共 ${qEligible} 題（${state.archiveShuffleOptions ? '原卷 4 選項隨機打亂' : '原卷 A–D 原序'}）`;
      } else {
        qEl.style.color = 'var(--muted)';
        qEl.textContent = `已勾選 ${state.selectedQuestionYears.size} 屆｜可抽題目共 ${qEligible} 題`;
      }
    }

    if (vEl) {
      if (state.selectedVocabYears.size === 0) {
        vEl.style.color = '#DC2626';
        vEl.textContent = '尚未勾選干擾單字年份（出題時將自動改用全部詞庫）';
      } else {
        vEl.style.color = 'var(--emerald)';
        vEl.textContent = `已勾選 ${state.selectedVocabYears.size} 屆｜可抽干擾單字共 ${vEligible} 筆`;
      }
    }
  }

  function renderYearFilters() {
    const years = getDB().years;
    const qGrid = document.getElementById('q3_qYearGrid');
    const vGrid = document.getElementById('q3_vYearGrid');
    if (!qGrid || !vGrid) return;

    qGrid.innerHTML = '';
    vGrid.innerHTML = '';

    for (const y of years) {
      const ym = parseExamMeta(y);

      const qLbl = document.createElement('label');
      qLbl.className = 'year-pill' + (ym.isAST ? ' is-ast' : '') + (state.selectedQuestionYears.has(y) ? ' checked' : '');
      const qCb = document.createElement('input');
      qCb.type = 'checkbox'; qCb.value = y; qCb.checked = state.selectedQuestionYears.has(y);
      qCb.addEventListener('change', () => {
        if (qCb.checked) state.selectedQuestionYears.add(y);
        else state.selectedQuestionYears.delete(y);
        qLbl.classList.toggle('checked', qCb.checked);
        updateYearHints();
        if (state.isFullArchiveMode && state.selectedQuestionYears.size > 0) generateQuiz();
      });
      qLbl.appendChild(qCb);
      qLbl.appendChild(document.createTextNode(ym.chipLabel));
      qGrid.appendChild(qLbl);

      const vLbl = document.createElement('label');
      vLbl.className = 'year-pill is-vocab-pill' + (ym.isAST ? ' is-ast' : '') + (state.selectedVocabYears.has(y) ? ' checked' : '');
      const vCb = document.createElement('input');
      vCb.type = 'checkbox'; vCb.value = y; vCb.checked = state.selectedVocabYears.has(y);
      vCb.addEventListener('change', () => {
        if (vCb.checked) state.selectedVocabYears.add(y);
        else state.selectedVocabYears.delete(y);
        vLbl.classList.toggle('checked', vCb.checked);
        updateYearHints();
      });
      vLbl.appendChild(vCb);
      vLbl.appendChild(document.createTextNode(ym.chipLabel));
      vGrid.appendChild(vLbl);
    }
    updateYearHints();
  }

  function syncArchiveModeUI() {
    const banner = document.getElementById('q3_archiveModeBanner');
    const countGroup = document.getElementById('q3_countControlGroup');
    const qYearGroup = document.getElementById('q3_qYearControlGroup');
    const vYearGroup = document.getElementById('q3_vYearControlGroup');
    const distSec = document.getElementById('q3_distractorModeSection');
    const distNote = document.getElementById('q3_distractorDisabledNote');
    const genBtn = document.getElementById('q3_btnGenerate');

    if (banner) banner.classList.toggle('active', state.isFullArchiveMode);
    if (countGroup) countGroup.classList.toggle('is-disabled', state.isFullArchiveMode);
    if (qYearGroup) qYearGroup.classList.toggle('year-highlight', state.isFullArchiveMode);
    if (vYearGroup) vYearGroup.classList.toggle('is-disabled', state.isFullArchiveMode);
    if (distSec) distSec.classList.toggle('sub-disabled', state.isFullArchiveMode);
    if (distNote) {
      distNote.classList.toggle('show', state.isFullArchiveMode);
      distNote.textContent = state.archiveShuffleOptions
        ? '完整考古題模式中保留每題原本 4 個選項，僅隨機打亂 (A)–(D) 順序'
        : '完整考古題模式中保留大考原卷 (A)–(D) 選項順序';
    }
    if (genBtn) {
      if (!state.isFullArchiveMode) genBtn.textContent = '🎲 隨機生成單字題';
      else genBtn.textContent = state.archiveShuffleOptions ? '🔀 重新打亂考古題選項' : '📚 調取完整考古題';
    }
    updateYearHints();
  }

  function stopQuizTimer() {
    if (state.quizTimerHandle) { clearInterval(state.quizTimerHandle); state.quizTimerHandle = null; }
  }

  function formatDuration(sec) {
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  }

  function startQuizTimerIfNeeded() {
    if (state.quizTimerHandle || state.quizSubmitted) return;
    state.quizTimerHandle = setInterval(() => {
      const tabPanel = document.getElementById('tabPanelQuiz');
      const isTabActive = tabPanel && tabPanel.classList.contains('active');
      if (isTabActive && state.currentView === 'interactive' && !state.quizSubmitted) {
        state.quizSeconds++;
        const el = document.getElementById('q3_quizTimerText');
        if (el) el.textContent = formatDuration(state.quizSeconds);
      }
    }, 1000);
  }

  function resetInteractiveState() {
    state.userAnswers = {};
    state.quizSubmitted = false;
    state.showWrongOnly = false;
    state.peekedQuestions = new Set();
    state.quizSeconds = 0;
    stopQuizTimer();
    if (state.currentView === 'interactive') startQuizTimerIfNeeded();
  }

  function computeQuizScore() {
    const total = state.currentQuiz.length;
    let correct = 0, answered = 0;
    state.currentQuiz.forEach((it, idx) => {
      const chosen = state.userAnswers[idx];
      if (chosen) { answered++; if (chosen === it.correctLetter) correct++; }
    });
    return { total, correct, answered, wrong: total - correct, pct: total > 0 ? Math.round((correct / total) * 100) : 0 };
  }

  function generateQuiz(silent) {
    const db = getDB();
    const eligible = db.questions.filter(q => state.selectedQuestionYears.has(q.year));
    if (eligible.length === 0) {
      if (!silent) toast('請至少勾選一個「題目」學年度！');
      return;
    }

    if (state.isFullArchiveMode) {
      const sorted = eligible.slice().sort((a, b) => {
        if (a.yearSortKey !== b.yearSortKey) return state.archiveSortOrder === 'desc' ? (b.yearSortKey - a.yearSortKey) : (a.yearSortKey - b.yearSortKey);
        return a.qnoNum - b.qnoNum;
      });
      state.currentQuizIsArchive = true;
      state.currentQuizArchiveShuffled = state.archiveShuffleOptions;
      if (state.archiveShuffleOptions) {
        const slots = generateBalancedAnswerSlots(sorted.length);
        state.currentQuiz = sorted.map((qObj, idx) => buildArchiveQuestionItem(qObj, slots[idx]));
      } else {
        state.currentQuiz = sorted.map(qObj => buildArchiveQuestionItem(qObj, null));
      }
      resetInteractiveState();
      renderPreview();
      return;
    }

    const countInput = document.getElementById('q3_qCountInput');
    let count = parseInt(countInput ? countInput.value : '5', 10);
    if (isNaN(count) || count < 1) count = 1;
    if (count > 20) count = 20;
    if (countInput) countInput.value = count;
    const rangeEl = document.getElementById('q3_qCountRange');
    if (rangeEl) rangeEl.value = count;
    document.querySelectorAll('[data-q3-count]').forEach(b => b.classList.toggle('active', Number(b.dataset.q3Count) === count));

    if (eligible.length < count) {
      count = eligible.length;
      if (!silent) toast(`所選題目年份共有 ${count} 題，已自動調整為 ${count} 題。`);
    }

    const modeRadio = document.querySelector('input[name="q3_distractorMode"]:checked');
    const mode = modeRadio ? modeRadio.value : 'pure';
    const chosenQs = shuffleArray(eligible).slice(0, count);
    const balancedSlots = generateBalancedAnswerSlots(count);

    state.currentQuizIsArchive = false;
    state.currentQuizArchiveShuffled = false;
    state.currentQuiz = chosenQs.map((qObj, idx) => buildQuestionItem(qObj, balancedSlots[idx], mode));

    const hadFallback = state.currentQuiz.some(it => it.fellBackToAll);
    if (hadFallback && !silent) {
      toast('提醒：所選干擾單字年份字數較少，部分題目已自動從全歷屆詞庫補足 3 個不重複選項。');
    }

    resetInteractiveState();
    renderPreview();
  }

  function rerollSingleQuestion(qIndex) {
    const item = state.currentQuiz[qIndex];
    if (!item) return;
    if (state.currentQuizIsArchive && state.currentQuizArchiveShuffled) {
      const prevSig = item.options.map(o => o.displayWord).join('|');
      let nextItem = null;
      for (let a = 0; a < 12; a++) {
        const cand = buildArchiveQuestionItem(item.question, Math.floor(Math.random() * 4));
        if (cand.options.map(o => o.displayWord).join('|') !== prevSig) { nextItem = cand; break; }
      }
      state.currentQuiz[qIndex] = nextItem || buildArchiveQuestionItem(item.question, (item.correctSlot + 1) % 4);
      delete state.userAnswers[qIndex];
      state.peekedQuestions.delete(qIndex);
      renderPreview();
      toast(`已重新洗牌 ${parseExamMeta(item.question.year).shortLabel} 第 ${getDisplayQNo(item, qIndex)} 題的選項！`);
      return;
    }
    const modeRadio = document.querySelector('input[name="q3_distractorMode"]:checked');
    const mode = modeRadio ? modeRadio.value : 'pure';
    state.currentQuiz[qIndex] = buildQuestionItem(item.question, item.correctSlot, mode);
    delete state.userAnswers[qIndex];
    state.peekedQuestions.delete(qIndex);
    renderPreview();
    toast(`已重新抽取第 ${qIndex + 1} 題的干擾選項（維持正解 ${item.correctLetter}）`);
  }

  function formatOptionYearText(entry) {
    const ym = parseExamMeta(entry.year);
    const base = `${ym.fullLabel}（第 ${entry.qno} 題）`;
    return { base, extra: entry.freq > 1 ? `歷屆共出現 ${entry.freq} 次：${entry.history}` : '' };
  }

  function renderDistBar() {
    const bar = document.getElementById('q3_answerDistBar');
    if (!bar) return;
    if (state.currentView === 'interactive' && !state.quizSubmitted) {
      const s = computeQuizScore();
      bar.innerHTML = `<span class="dist-pill">📝 已作答 ${s.answered} / ${s.total} 題</span><span class="dist-pill dist-ok">🔒 作答中隱藏解答分布</span>`;
      return;
    }
    const dist = computeDistribution();
    const modeTag = state.currentQuizIsArchive
      ? (state.currentQuizArchiveShuffled ? '<span class="dist-pill dist-ok">🔀 完整考古題（選項隨機）</span>' : '<span class="dist-pill dist-archive">📚 完整考古題原序</span>')
      : '<span class="dist-pill dist-ok">✓ 隨機均勻分配</span>';
    bar.innerHTML = `
      <span style="color:var(--muted);font-weight:600;">正解分布：</span>
      <span class="dist-pill">(A) ${dist.A}</span>
      <span class="dist-pill">(B) ${dist.B}</span>
      <span class="dist-pill">(C) ${dist.C}</span>
      <span class="dist-pill">(D) ${dist.D}</span>
      ${modeTag}
    `;
  }

  function renderOptionsDetailTable(options, detailMode) {
    const db = getDB();
    if (detailMode === 'advanced') {
      return `
        <table class="opt-detail-table opt-detail-adv">
          <thead>
            <tr>
              <th style="width:27%;">選項、級數與出處年份</th>
              <th style="width:21%;">詞性與中文解釋</th>
              <th style="width:52%;">選項例句、重點用法與 L1–6 易混淆對照</th>
            </tr>
          </thead>
          <tbody>
            ${options.map(o => {
              const yrInfo = formatOptionYearText(o.entry);
              const showLemma = o.displayWord.toLowerCase() !== o.entry.lemma.toLowerCase();
              const lvInfo = db.getLevelInfoForWord(o.entry.word, o.entry.lemma);
              const lvBadge = lvInfo ? `<span class="lv-badge ${lvInfo.levelMeta.cls} opt-lv-badge">${lvInfo.levelMeta.label}</span>` : '';
              const hasEx = Boolean(o.entry.exampleEn || o.entry.exampleZh);
              const hasNote = Boolean(o.entry.extraNote);
              const confText = o.entry.confusable || (lvInfo && lvInfo.confusable) || '';
              const hasDeep = Boolean(hasNote || confText || o.entry.synonymNote || o.entry.antonym);
              const camUrl = window.AppCore.cambridgeUrl(o.entry.lemma || o.displayWord);
              return `
                <tr class="opt-card-row ${o.isCorrect ? 'is-correct' : ''}">
                  <td class="opt-td-head">
                    <div class="opt-head-primary">
                      <span class="opt-head-word">(${o.letter}) <strong>${esc(o.displayWord)}</strong>${o.isCorrect ? ' <span class="opt-ans-star">★正解</span>' : ''}</span>
                      ${lvBadge}
                      ${o.entry.pos ? `<span class="pos-tag opt-mob-pos">${esc(o.entry.pos)}</span>` : ''}
                      ${showLemma ? `<span class="lemma-tag">[原形: ${esc(o.entry.lemma)}]</span>` : ''}
                    </div>
                    <div class="opt-head-sub">
                      <span class="hist-note opt-yr-main ${o.isCorrect ? 'is-ans-yr' : ''}">${esc(yrInfo.base)}</span>
                      <a class="cambridge-link opt-cam-btn" href="${camUrl}" target="_blank" rel="noopener">🔗 劍橋</a>
                    </div>
                    ${yrInfo.extra ? `<span class="hist-note opt-yr-extra">${esc(yrInfo.extra)}</span>` : ''}
                  </td>
                  <td class="opt-td-meaning">
                    ${o.entry.pos ? `<span class="pos-tag opt-desk-pos">${esc(o.entry.pos)}</span>` : ''}
                    <div class="opt-meaning-text">${esc(o.entry.meaning)}</div>
                  </td>
                  <td class="opt-td-extra">
                    ${hasEx ? `
                      <div class="opt-ex-block">
                        ${o.entry.exampleEn ? `<p class="opt-example-en">${esc(o.entry.exampleEn)}</p>` : ''}
                        ${o.entry.exampleZh ? `<p class="opt-example-zh">${esc(o.entry.exampleZh)}</p>` : ''}
                      </div>
                    ` : ''}
                    ${hasDeep ? `
                      <div class="opt-note-wrap">
                        ${hasNote ? `<div class="opt-note-item"><strong>★ 重點補充：</strong>${esc(o.entry.extraNote)}</div>` : ''}
                        ${confText ? `<div class="cf-deep-note"><span class="lbl-conf">⚡ 易混淆辨析：</span>${esc(confText)}</div>` : ''}
                        ${o.entry.synonymNote ? `<div class="cf-deep-note"><span class="lbl-syn">🔍 類義語感比較：</span>${esc(o.entry.synonymNote)}</div>` : ''}
                        ${o.entry.antonym ? `<div class="cf-deep-note"><span class="lbl-ant">↔ 反義字：</span>${esc(o.entry.antonym)}</div>` : ''}
                      </div>
                    ` : ''}
                    ${(!hasEx && !hasDeep) ? '<span class="opt-empty-hint">（此選項未提供例句或重點補充）</span>' : ''}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table></div>
      `;
    }

    return `
      <table class="opt-detail-table opt-detail-std">
        <thead>
          <tr>
            <th style="width:27%;">選項與單字（含級數）</th>
            <th style="width:27%;">選項出處年份</th>
            <th style="width:12%;">詞性</th>
            <th style="width:34%;">中文解釋</th>
          </tr>
        </thead>
        <tbody>
          ${options.map(o => {
            const yrInfo = formatOptionYearText(o.entry);
            const showLemma = o.displayWord.toLowerCase() !== o.entry.lemma.toLowerCase();
            const lvInfo = db.getLevelInfoForWord(o.entry.word, o.entry.lemma);
            const lvBadge = lvInfo ? `<span class="lv-badge ${lvInfo.levelMeta.cls} opt-lv-badge">${lvInfo.levelMeta.label}</span>` : '';
            const camUrl = window.AppCore.cambridgeUrl(o.entry.lemma || o.displayWord);
            return `
              <tr class="opt-card-row ${o.isCorrect ? 'is-correct' : ''}">
                <td class="opt-td-head">
                  <div class="opt-head-primary">
                    <span class="opt-head-word">(${o.letter}) <strong>${esc(o.displayWord)}</strong>${o.isCorrect ? ' <span class="opt-ans-star">★正解</span>' : ''}</span>
                    ${lvBadge}
                    ${o.entry.pos ? `<span class="pos-tag opt-mob-pos">${esc(o.entry.pos)}</span>` : ''}
                    ${showLemma ? `<span class="lemma-tag">[原形: ${esc(o.entry.lemma)}]</span>` : ''}
                    <a class="cambridge-link opt-cam-btn opt-mob-cam" href="${camUrl}" target="_blank" rel="noopener">🔗 劍橋</a>
                  </div>
                </td>
                <td class="opt-td-year">
                  <span class="opt-yr-main">${esc(yrInfo.base)}</span>
                  ${yrInfo.extra ? `<span class="hist-note opt-yr-extra">${esc(yrInfo.extra)}</span>` : ''}
                </td>
                <td class="opt-td-pos"><span class="pos-tag opt-desk-pos">${esc(o.entry.pos)}</span></td>
                <td class="opt-td-meaning"><div class="opt-meaning-text">${esc(o.entry.meaning)}</div></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  function renderPreview() {
    renderDistBar();
    const container = document.getElementById('q3_previewContainer');
    if (!container) return;
    const titleEl = document.getElementById('q3_examTitleInput');
    const title = (titleEl ? titleEl.value.trim() : '') || DEFAULT_EXAM_TITLE;
    const n = state.currentQuiz.length;

    if (n === 0) {
      container.innerHTML = '<div class="empty-state-box">尚未產生考題，請勾選題目年份並點擊「🎲 隨機生成單字題」。</div>';
      return;
    }

    if (state.currentView === 'student') {
      const subMeta = state.currentQuizIsArchive ? `${getArchiveHeaderSummary()}（單選題，請選出最適當的選項）` : `詞彙選擇題・共 ${n} 題（單選題，請選出最適當的選項）`;
      const yrCounts = getArchiveYearCounts();
      let lastYear = null;
      let html = `
        <div class="paper-header">
          <h2>${esc(title)}（學生版）</h2>
          <div class="paper-meta">${esc(subMeta)}</div>
          <div class="student-info-line">班級：____________　　姓名：____________　　座號：______　　得分：________</div>
        </div>
      `;
      state.currentQuiz.forEach((item, idx) => {
        if (state.currentQuizIsArchive && item.question.year !== lastYear) {
          lastYear = item.question.year;
          html += `<div class="archive-year-divider"><span class="ay-title">📘 ${esc(parseExamMeta(lastYear).fullLabel)} 英文詞彙題</span><span class="ay-meta">共 ${yrCounts[lastYear]} 題・${esc(getArchiveYearSubLabel())}</span></div>`;
        }
        const qNo = getDisplayQNo(item, idx);
        const rerollBtn = state.currentQuizIsArchive
          ? (state.currentQuizArchiveShuffled ? `<button type="button" class="reroll-mini" onclick="window.AppTabs.ExamQuiz.rerollSingle(${idx})">🔀 洗牌選項</button>` : '')
          : `<button type="button" class="reroll-mini" onclick="window.AppTabs.ExamQuiz.rerollSingle(${idx})">🔄 重抽選項</button>`;
        html += `
          <div class="q-student-item">
            <div class="q-student-top">
              <p class="q-stem"><span class="q-num-badge">${qNo}.</span> ${esc(item.question.stem)}</p>
              ${rerollBtn}
            </div>
            <div class="student-opts-grid">
              ${item.options.map(o => `<div><strong>(${o.letter})</strong> ${esc(o.displayWord)}</div>`).join('')}
            </div>
          </div>
        `;
      });
      container.innerHTML = html;
    } else if (state.currentView === 'teacher') {
      const dist = computeDistribution();
      const modeLabel = state.teacherDetailMode === 'advanced' ? '教師進階詳解版（含例句、補充與 L1–6 整合）' : '教師解析版（標準）';
      const teacherSub = state.currentQuizIsArchive
        ? `${getArchiveHeaderSummary()}｜正解分布：(A) ${dist.A}、(B) ${dist.B}、(C) ${dist.C}、(D) ${dist.D}`
        : `共 ${n} 題｜正解分布：(A) ${dist.A}、(B) ${dist.B}、(C) ${dist.C}、(D) ${dist.D}`;
      const yrCounts = getArchiveYearCounts();
      let html = `
        <div class="paper-header">
          <h2>${esc(title)}（${modeLabel}）</h2>
          <div class="paper-meta">${esc(teacherSub)}</div>
        </div>
        <div class="teacher-mode-bar no-print">
          <div class="switch-pair">
            <span class="switch-label">預覽詳解版本：</span>
            <div class="quiz-mode-switch">
              <button type="button" class="mode-pill ${state.teacherDetailMode === 'standard' ? 'active' : ''}" onclick="window.AppTabs.ExamQuiz.setTeacherDetailMode('standard')">📄 標準版（級數＋年份＋中譯）</button>
              <button type="button" class="mode-pill ${state.teacherDetailMode === 'advanced' ? 'active' : ''}" onclick="window.AppTabs.ExamQuiz.setTeacherDetailMode('advanced')">📚 進階版（加附例句＋補充＋易混淆）</button>
            </div>
          </div>
          <label class="inline-check q-grammar-toggle-mini"><input type="checkbox" ${state.showGrammarNote ? 'checked' : ''} onchange="window.AppTabs.ExamQuiz.setShowGrammarNote(this.checked)" /><span>📐 顯示題幹文法句構解析</span></label>
        </div>
        <div class="table-scroll-wrap"><table class="quick-key-table">
          <thead>
            <tr><th style="width:12%;">題號</th><th style="width:14%;">答案</th><th style="width:24%;">正解單字</th><th style="width:22%;">題目出處年份</th><th style="width:28%;">正解詞性與中文</th></tr>
          </thead>
          <tbody>
            ${state.currentQuiz.map((item, idx) => {
              const ansOpt = item.options[item.correctSlot];
              const qLabel = state.currentQuizIsArchive ? `${parseExamMeta(item.question.year).shortLabel} 第${item.question.qno}題` : `第 ${idx + 1} 題`;
              return `
                <tr>
                  <td><strong>${esc(qLabel)}</strong></td>
                  <td><strong style="color:var(--emerald);">(${item.correctLetter})</strong></td>
                  <td><strong>${esc(ansOpt.displayWord)}</strong></td>
                  <td>${esc(parseExamMeta(item.question.year).fullLabel)}（第 ${esc(item.question.qno)} 題）</td>
                  <td style="text-align:left;"><span class="pos-tag">${esc(ansOpt.entry.pos)}</span> ${esc(ansOpt.entry.meaning)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table></div>
      `;

      let lastTY = null;
      state.currentQuiz.forEach((item, idx) => {
        if (state.currentQuizIsArchive && item.question.year !== lastTY) {
          lastTY = item.question.year;
          html += `<div class="archive-year-divider"><span class="ay-title">📘 ${esc(parseExamMeta(lastTY).fullLabel)} 英文詞彙題詳解</span><span class="ay-meta">共 ${yrCounts[lastTY]} 題・${esc(getArchiveYearSubLabel())}</span></div>`;
        }
        const ansOpt = item.options[item.correctSlot];
        const qNo = getDisplayQNo(item, idx);
        const rerollBtn = state.currentQuizIsArchive
          ? (state.currentQuizArchiveShuffled ? `<button type="button" class="reroll-mini" onclick="window.AppTabs.ExamQuiz.rerollSingle(${idx})">🔀 洗牌選項</button>` : '')
          : `<button type="button" class="reroll-mini" onclick="window.AppTabs.ExamQuiz.rerollSingle(${idx})">🔄 重抽干擾項</button>`;
        html += `
          <div class="q-teacher-card" data-q3-yr="${esc(item.question.year)}" data-q3-qno="${esc(item.question.qno)}">
            <div class="q-teacher-head">
              <div class="q-teacher-meta">
                <div class="meta-left">
                  <strong style="color:var(--navy);font-size:1rem;">${state.currentQuizIsArchive ? `${esc(parseExamMeta(item.question.year).shortLabel)} 第 ${qNo} 題` : `第 ${qNo} 題`}</strong>
                  <span class="badge-ans">正確答案：(${item.correctLetter}) ${esc(ansOpt.displayWord)}</span>
                  <span class="badge-year">題目出處：${esc(parseExamMeta(item.question.year).fullLabel)} 第 ${esc(item.question.qno)} 題</span>
                </div>
                ${rerollBtn}
              </div>
              <p class="q-stem" style="margin:4px 0 2px;">${esc(item.question.stem)}</p>
              ${item.question.zh ? `<p class="q-zh-line"><strong>題目中譯：</strong>${esc(item.question.zh)}</p>` : ''}
              ${(state.showGrammarNote && item.question.grammarNote) ? `<p class="q-grammar-line"><span class="q-grammar-badge">📐 題幹句構</span>${esc(item.question.grammarNote)}</p>` : ''}
            </div>
            ${renderOptionsDetailTable(item.options, state.teacherDetailMode)}
          </div>
        `;
      });
      container.innerHTML = html;
    } else if (state.currentView === 'interactive') {
      startQuizTimerIfNeeded();
      const s = computeQuizScore();
      const progressPct = s.total > 0 ? Math.round((s.answered / s.total) * 100) : 0;
      const iqYrCounts = getArchiveYearCounts();
      let html = `
        <div class="paper-header">
          <h2>${esc(title)}（互動答題）</h2>
          <div class="paper-meta">${esc(state.currentQuizIsArchive ? `${getArchiveHeaderSummary()}・點選選項即可作答` : `共 ${n} 題・點選選項立即練習與檢視詳解`)}</div>
        </div>
        <div class="quiz-control-bar">
          <div class="quiz-switches-wrap">
            <div class="switch-pair">
              <span class="switch-label">作答模式：</span>
              <div class="quiz-mode-switch">
                <button type="button" class="mode-pill ${state.quizMode === 'instant' ? 'active' : ''}" onclick="window.AppTabs.ExamQuiz.setQuizMode('instant')">⚡ 逐題即時回饋</button>
                <button type="button" class="mode-pill ${state.quizMode === 'exam' ? 'active' : ''}" onclick="window.AppTabs.ExamQuiz.setQuizMode('exam')">📋 整卷作答</button>
              </div>
            </div>
            <div class="switch-pair">
              <span class="switch-label">詳解參考：</span>
              <div class="quiz-mode-switch">
                <button type="button" class="mode-pill ${state.interactiveDetailMode === 'standard' ? 'active' : ''}" onclick="window.AppTabs.ExamQuiz.setInteractiveDetailMode('standard')">📄 標準詳解</button>
                <button type="button" class="mode-pill ${state.interactiveDetailMode === 'advanced' ? 'active' : ''}" onclick="window.AppTabs.ExamQuiz.setInteractiveDetailMode('advanced')">📚 進階詳解（例句＋L1–6）</button>
              </div>
            </div>
          </div>
          <div class="quiz-stats-inline">
            <span>進度：${s.answered} / ${s.total} 題</span>
            <span class="timer-badge">⏱ <span id="q3_quizTimerText">${formatDuration(state.quizSeconds)}</span></span>
            <button type="button" class="btn btn-ghost" style="padding:5px 10px;font-size:0.8rem;" onclick="window.AppTabs.ExamQuiz.retryQuiz()">↺ 重做本卷</button>
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${progressPct}%;"></div></div>
      `;

      if (state.quizSubmitted) {
        html += `
          <div class="score-banner">
            <div class="score-main">
              <span class="score-big">${s.pct} 分</span>
              <div class="score-meta">
                <div><strong>答對 ${s.correct} 題 ／ 共 ${s.total} 題</strong>（答錯或未答：${s.wrong} 題）</div>
                <div>作答用時：${formatDuration(state.quizSeconds)}｜下方已展開完整教師詳解</div>
              </div>
            </div>
            <div class="score-actions">
              <button type="button" class="btn-score-light ${state.showWrongOnly ? 'active' : ''}" onclick="window.AppTabs.ExamQuiz.toggleWrongOnly()">${state.showWrongOnly ? '📋 顯示全部題目' : `🔍 只看錯題 (${s.wrong})`}</button>
              <button type="button" class="btn-score-light" onclick="window.AppTabs.ExamQuiz.retryQuiz()">↺ 重做本卷</button>
              ${!state.currentQuizIsArchive ? '<button type="button" class="btn-score-light" onclick="window.AppTabs.ExamQuiz.generate()">🎲 換一組新題</button>' : ''}
            </div>
          </div>
        `;
      }

      let visibleCount = 0, lastIqYear = null;
      state.currentQuiz.forEach((item, idx) => {
        const chosen = state.userAnswers[idx] || null;
        const isEval = state.quizSubmitted || (state.quizMode === 'instant' && chosen !== null);
        const isCorrect = chosen !== null && chosen === item.correctLetter;
        if (state.quizSubmitted && state.showWrongOnly && isCorrect) return;
        visibleCount++;

        if (state.currentQuizIsArchive && item.question.year !== lastIqYear) {
          lastIqYear = item.question.year;
          html += `<div class="archive-year-divider"><span class="ay-title">📘 ${esc(parseExamMeta(lastIqYear).fullLabel)} 英文詞彙題</span><span class="ay-meta">共 ${iqYrCounts[lastIqYear]} 題</span></div>`;
        }

        const showReveal = isEval || state.peekedQuestions.has(idx);
        let cardStateCls = '', statusBadge = '';
        if (isEval) {
          if (isCorrect) { cardStateCls = 'state-correct'; statusBadge = '<span class="iq-status-badge iq-status-correct">✓ 答對</span>'; }
          else if (chosen !== null) { cardStateCls = 'state-wrong'; statusBadge = `<span class="iq-status-badge iq-status-wrong">✗ 答錯（正解：${item.correctLetter}）</span>`; }
          else { cardStateCls = 'state-unanswered'; statusBadge = `<span class="iq-status-badge iq-status-missed">未作答（正解：${item.correctLetter}）</span>`; }
        } else {
          statusBadge = `<button type="button" class="reroll-mini" onclick="window.AppTabs.ExamQuiz.togglePeek(${idx})">${state.peekedQuestions.has(idx) ? '🙈 隱藏解答' : '👁 看本題解答'}</button>`;
        }
        const ansOpt = item.options[item.correctSlot];
        html += `
          <div class="iq-card ${cardStateCls}">
            <div class="iq-head">
              <p class="q-stem" style="margin:0;"><span class="q-num-badge">${getDisplayQNo(item, idx)}.</span> ${esc(item.question.stem)}</p>
              ${statusBadge}
            </div>
            <div class="iq-options-grid">
              ${item.options.map(o => {
                const isChosen = chosen === o.letter;
                let cls = 'iq-opt-btn', rightTag = '';
                if (isEval) {
                  if (o.isCorrect) { cls += ' opt-correct'; rightTag = isChosen ? '✓ 你的選擇（正解）' : '★ 正確答案'; }
                  else if (isChosen) { cls += ' opt-wrong'; rightTag = '✗ 你的選擇'; }
                } else if (isChosen) { cls += ' selected'; rightTag = '已選擇'; }
                return `
                  <button type="button" class="${cls}" ${isEval ? 'disabled' : ''} onclick="window.AppTabs.ExamQuiz.selectOption(${idx}, '${o.letter}')">
                    <span style="display:flex;align-items:center;"><span class="iq-opt-letter">${o.letter}</span><span>${esc(o.displayWord)}</span></span>
                    ${rightTag ? `<span class="iq-opt-tag">${rightTag}</span>` : ''}
                  </button>
                `;
              }).join('')}
            </div>
            ${showReveal ? `
              <div class="iq-reveal-box">
                <div class="iq-reveal-head">
                  <div class="reveal-top-row">
                    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                      <span class="badge-ans">正確答案：(${item.correctLetter}) ${esc(ansOpt.displayWord)}</span>
                      <span class="badge-year">題目出處：${esc(parseExamMeta(item.question.year).fullLabel)} 第 ${esc(item.question.qno)} 題</span>
                    </div>
                  </div>
                  ${item.question.zh ? `<div style="color:#334155;"><strong>題目中譯：</strong>${esc(item.question.zh)}</div>` : ''}
                  ${(state.showGrammarNote && item.question.grammarNote) ? `<div class="q-grammar-line"><span class="q-grammar-badge">📐 題幹句構</span>${esc(item.question.grammarNote)}</div>` : ''}
                </div>
                ${renderOptionsDetailTable(item.options, state.interactiveDetailMode)}
              </div>
            ` : ''}
          </div>
        `;
      });

      if (state.quizSubmitted && state.showWrongOnly && visibleCount === 0) {
        html += '<div class="empty-filter-box">🎉 太棒了！本卷全部答對，沒有錯題！</div>';
      }
      if (!state.quizSubmitted) {
        html += `<div class="iq-footer-actions"><button type="button" class="btn btn-submit-quiz" onclick="window.AppTabs.ExamQuiz.submitQuiz()">✅ 交卷並檢視全部解答（已答 ${s.answered} / ${s.total} 題）</button><button type="button" class="btn btn-ghost" onclick="window.AppTabs.ExamQuiz.retryQuiz()">↺ 清除作答</button></div>`;
      } else {
        html += `<div class="iq-footer-actions">${!state.currentQuizIsArchive ? '<button type="button" class="btn btn-primary" onclick="window.AppTabs.ExamQuiz.generate()">🎲 再抽一組新題練習</button>' : ''}<button type="button" class="btn btn-ghost" onclick="window.AppTabs.ExamQuiz.retryQuiz()">↺ 重做同一份題目</button></div>`;
      }
      container.innerHTML = html;
    }
  }

  function switchView(viewName) {
    state.currentView = viewName;
    document.querySelectorAll('#q3_sub_vocab [data-q3-view]').forEach(b => b.classList.toggle('active', b.dataset.q3View === viewName));
    renderPreview();
  }

  function bindEvents() {
    document.getElementById('q3_chkFullArchive').addEventListener('change', e => {
      state.isFullArchiveMode = e.target.checked;
      syncArchiveModeUI();
      if (state.selectedQuestionYears.size > 0) generateQuiz();
    });

    function syncCount(val) {
      let n = parseInt(val, 10);
      if (isNaN(n)) n = 5;
      n = Math.max(1, Math.min(20, n));
      document.getElementById('q3_qCountRange').value = n;
      document.getElementById('q3_qCountInput').value = n;
      document.querySelectorAll('[data-q3-count]').forEach(b => b.classList.toggle('active', Number(b.dataset.q3Count) === n));
    }
    document.getElementById('q3_qCountRange').addEventListener('input', e => syncCount(e.target.value));
    document.getElementById('q3_qCountInput').addEventListener('change', e => syncCount(e.target.value));
    document.querySelectorAll('[data-q3-count]').forEach(btn => {
      btn.addEventListener('click', () => { syncCount(btn.dataset.q3Count); generateQuiz(); });
    });

    const setQYears = pred => {
      state.selectedQuestionYears = new Set(getDB().years.filter(pred));
      renderYearFilters();
      if (state.isFullArchiveMode && state.selectedQuestionYears.size > 0) generateQuiz();
    };
    document.getElementById('q3_btnQAll').onclick = () => setQYears(() => true);
    document.getElementById('q3_btnQClear').onclick = () => setQYears(() => false);
    document.getElementById('q3_btnQGsat').onclick = () => setQYears(y => !parseExamMeta(y).isAST);
    document.getElementById('q3_btnQRecent').onclick = () => setQYears(y => !parseExamMeta(y).isAST && parseExamMeta(y).num >= 111);
    document.getElementById('q3_btnQOld').onclick = () => setQYears(y => !parseExamMeta(y).isAST && parseExamMeta(y).num <= 110 && parseExamMeta(y).num >= 106);
    document.getElementById('q3_btnQOlder').onclick = () => setQYears(y => !parseExamMeta(y).isAST && parseExamMeta(y).num <= 105);
    document.getElementById('q3_btnQAst').onclick = () => setQYears(y => parseExamMeta(y).isAST);

    const setVYears = pred => {
      state.selectedVocabYears = new Set(getDB().years.filter(pred));
      renderYearFilters();
    };
    document.getElementById('q3_btnVSyncQ').onclick = () => {
      state.selectedVocabYears = new Set(state.selectedQuestionYears);
      renderYearFilters();
      toast('已同步「干擾單字年份」與「題目年份」一致！');
    };
    document.getElementById('q3_btnVAll').onclick = () => setVYears(() => true);
    document.getElementById('q3_btnVGsat').onclick = () => setVYears(y => !parseExamMeta(y).isAST);
    document.getElementById('q3_btnVRecent').onclick = () => setVYears(y => !parseExamMeta(y).isAST && parseExamMeta(y).num >= 111);
    document.getElementById('q3_btnVAst').onclick = () => setVYears(y => parseExamMeta(y).isAST);

    document.querySelectorAll('#q3_sub_vocab [data-q3-view]').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.q3View));
    });

    document.getElementById('q3_btnGenerate').onclick = () => generateQuiz();
    document.getElementById('q3_examTitleInput').addEventListener('input', () => renderPreview());

    const chkGr = document.getElementById('q3_chkShowGrammar');
    if (chkGr) chkGr.addEventListener('change', e => window.AppTabs.ExamQuiz.setShowGrammarNote(e.target.checked));

    const doImgExport = async variant => {
      const ctx = buildExportCtx();
      const previewFirst = document.getElementById('q3_chkImgPreview').checked;
      await window.AppCore.ImageExporter.exportExamQuizImages({ ...ctx, variant }, state.imgLayoutMode, previewFirst);
    };
    document.getElementById('q3_btnImgStudent').onclick = () => doImgExport('student');
    document.getElementById('q3_btnImgTeacher').onclick = () => doImgExport('teacher');
    document.getElementById('q3_btnImgTeacherAdv').onclick = () => doImgExport('teacherAdv');

    document.getElementById('q3_fileQuestionsCsv').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        getDB().loadFromCsvTexts(text, null, `自訂匯入：${f.name}`);
        resetYearsAndRebuild();
        toast(`已匯入新版題目庫：${f.name}（目前共 ${getDB().questions.length} 題）！`);
      } catch (err) { toast('題目 CSV 匯入失敗：' + err.message); }
      e.target.value = '';
    });
    document.getElementById('q3_fileVocabCsv').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        getDB().loadFromCsvTexts(null, text, `自訂匯入：${f.name}`);
        resetYearsAndRebuild();
        toast(`已匯入新版歷屆選項詞庫：${f.name}（目前共 ${getDB().vocab.length} 筆）！`);
      } catch (err) { toast('詞庫 CSV 匯入失敗：' + err.message); }
      e.target.value = '';
    });
    document.getElementById('q3_btnExportExamJs').onclick = () => getDB().exportAsJsFile();
    document.getElementById('q3_btnResetDb').onclick = () => {
      if (window.BUILTIN_EXAM_QUESTIONS_CSV && window.BUILTIN_EXAM_VOCAB_CSV) {
        getDB().loadFromCsvTexts(window.BUILTIN_EXAM_QUESTIONS_CSV, window.BUILTIN_EXAM_VOCAB_CSV);
        resetYearsAndRebuild();
        toast(`已恢復內建歷屆單字題庫（${getDB().questions.length} 題／${getDB().vocab.length} 筆）！`);
      }
    };
  }

  function resetYearsAndRebuild() {
    const years = getDB().years;
    state.selectedQuestionYears = new Set(years);
    state.selectedVocabYears = new Set(years);
    renderYearFilters();
    syncArchiveModeUI();
    generateQuiz(true);
  }

  return {
    DEFAULT_EXAM_TITLE,
    buildArchiveQuestionItem,
    renderOptionsDetailTable,
    init() {
      renderShell();
      bindEvents();
      resetYearsAndRebuild();
      window.AppCore.onDbUpdated(which => {
        if (which === 'vocab' && state.currentQuiz.length) renderPreview();
      });
    },
    generate: () => generateQuiz(),
    rerollSingle: idx => rerollSingleQuestion(idx),
    setArchiveShuffleOptions(val) {
      state.archiveShuffleOptions = val;
      document.getElementById('q3_btnArchiveOptOrig').classList.toggle('active', !val);
      document.getElementById('q3_btnArchiveOptShuffle').classList.toggle('active', val);
      syncArchiveModeUI();
      if (state.isFullArchiveMode && state.selectedQuestionYears.size > 0) generateQuiz();
    },
    setArchiveSortOrder(order) {
      state.archiveSortOrder = order;
      document.getElementById('q3_btnArchiveDesc').classList.toggle('active', order === 'desc');
      document.getElementById('q3_btnArchiveAsc').classList.toggle('active', order === 'asc');
      if (state.isFullArchiveMode && state.selectedQuestionYears.size > 0) generateQuiz();
    },
    setImageLayoutMode(mode) {
      state.imgLayoutMode = mode;
      document.getElementById('q3_btnImgModeSingle').classList.toggle('active', mode === 'single');
      document.getElementById('q3_btnImgModePaged').classList.toggle('active', mode === 'paged');
    },
    setTeacherDetailMode(mode) { state.teacherDetailMode = mode; renderPreview(); },
    setShowGrammarNote(val) {
      state.showGrammarNote = !!val;
      const chk = document.getElementById('q3_chkShowGrammar');
      if (chk) chk.checked = state.showGrammarNote;
      renderPreview();
    },
    setInteractiveDetailMode(mode) { state.interactiveDetailMode = mode; renderPreview(); },
    setQuizMode(mode) { state.quizMode = mode; renderPreview(); },
    selectOption(idx, letter) {
      if (state.quizSubmitted) return;
      if (state.quizMode === 'instant' && state.userAnswers[idx]) return;
      startQuizTimerIfNeeded();
      state.userAnswers[idx] = letter;
      if (state.quizMode === 'instant' && Object.keys(state.userAnswers).length === state.currentQuiz.length) {
        state.quizSubmitted = true; stopQuizTimer();
      }
      renderPreview();
    },
    togglePeek(idx) {
      if (state.peekedQuestions.has(idx)) state.peekedQuestions.delete(idx);
      else state.peekedQuestions.add(idx);
      renderPreview();
    },
    submitQuiz() {
      const s = computeQuizScore();
      if (s.answered < s.total && !confirm(`還有 ${s.total - s.answered} 題尚未作答，確定要直接交卷嗎？`)) return;
      state.quizSubmitted = true; stopQuizTimer(); renderPreview();
      toast(`交卷完成！答對 ${s.correct} / ${s.total} 題（${s.pct} 分）`);
    },
    retryQuiz() { resetInteractiveState(); renderPreview(); toast('已清空作答紀錄！'); },
    toggleWrongOnly() { state.showWrongOnly = !state.showWrongOnly; renderPreview(); }
  };
})();
