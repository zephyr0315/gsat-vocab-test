// ==========================================================================
// tabs/tab0-daily-home.js — 首頁：每日隨機一題互動練習
// 功能：每次打開 App 或切回首頁自動隨機抽 1 題歷屆單字題，立即互動答題與檢視詳解
// 詳解渲染共用 ExamQuiz.renderOptionsDetailTable，確保手機／平板排版一致
// ==========================================================================
window.AppTabs = window.AppTabs || {};

window.AppTabs.DailyHome = (function() {
  const state = {
    deck: [],
    deckCursor: 0,
    currentItem: null,
    chosenLetter: null,
    peeked: false,
    detailMode: 'advanced',
    practicedCount: 0,
    correctCount: 0,
    streakCount: 0
  };

  function getDB() { return window.AppCore.ExamVocabDB; }
  function esc(s) { return window.AppCore.escapeHtml(s); }
  function parseExamMeta(y) { return window.AppCore.parseExamMeta(y); }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function refillDeck(avoidQId) {
    const db = getDB();
    const qs = (db && Array.isArray(db.questions)) ? db.questions : [];
    if (!qs.length) {
      state.deck = [];
      state.deckCursor = 0;
      return;
    }
    let list = shuffleArray(qs);
    if (avoidQId !== undefined && list.length > 1 && list[0].id === avoidQId) {
      const swapIdx = 1 + Math.floor(Math.random() * (list.length - 1));
      [list[0], list[swapIdx]] = [list[swapIdx], list[0]];
    }
    state.deck = list;
    state.deckCursor = 0;
  }

  function drawNextQuestion(scrollTop = false) {
    const db = getDB();
    const qs = (db && Array.isArray(db.questions)) ? db.questions : [];
    if (!qs.length) {
      state.currentItem = null;
      render();
      return;
    }

    const prevId = state.currentItem ? state.currentItem.question.id : undefined;
    if (!state.deck.length || state.deckCursor >= state.deck.length) {
      refillDeck(prevId);
    }

    const qObj = state.deck[state.deckCursor++];
    const randSlot = Math.floor(Math.random() * 4);
    if (window.AppTabs.ExamQuiz && typeof window.AppTabs.ExamQuiz.buildArchiveQuestionItem === 'function') {
      state.currentItem = window.AppTabs.ExamQuiz.buildArchiveQuestionItem(qObj, randSlot);
    } else {
      const letters = ['A', 'B', 'C', 'D'];
      const correctSlot = Math.max(0, letters.indexOf(qObj.origAnsLetter));
      state.currentItem = {
        question: qObj,
        correctSlot,
        correctLetter: qObj.origAnsLetter,
        options: qObj.origOptions.map(o => ({
          letter: o.letter,
          displayWord: o.word,
          isCorrect: o.letter === qObj.origAnsLetter,
          entry: o.entry
        }))
      };
    }

    state.chosenLetter = null;
    state.peeked = false;
    render();

    if (scrollTop) {
      const root = document.getElementById('tabPanelHome');
      if (root && typeof root.scrollIntoView === 'function') {
        root.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  function selectOption(letter) {
    if (!state.currentItem || state.chosenLetter !== null) return;
    state.chosenLetter = letter;
    state.practicedCount++;
    if (letter === state.currentItem.correctLetter) {
      state.correctCount++;
      state.streakCount++;
    } else {
      state.streakCount = 0;
    }
    render();
  }

  function togglePeek() {
    if (!state.currentItem || state.chosenLetter !== null) return;
    state.peeked = !state.peeked;
    render();
  }

  function setDetailMode(mode) {
    state.detailMode = mode === 'standard' ? 'standard' : 'advanced';
    render();
  }

  function render() {
    const root = document.getElementById('tabPanelHome');
    if (!root) return;

    const db = getDB();
    const totalPool = (db && Array.isArray(db.questions)) ? db.questions.length : 0;
    const item = state.currentItem;

    if (!item) {
      root.innerHTML = `<section class="card"><div class="empty-state-box">題庫載入中或尚無歷屆詞彙題資料。</div></section>`;
      return;
    }

    const chosen = state.chosenLetter;
    const isAnswered = chosen !== null;
    const isCorrect = isAnswered && chosen === item.correctLetter;
    const showExplain = isAnswered || state.peeked;
    const ansOpt = item.options[item.correctSlot];
    const ym = parseExamMeta(item.question.year);
    const accPct = state.practicedCount > 0 ? Math.round((state.correctCount / state.practicedCount) * 100) : 0;

    let cardStateCls = '';
    if (isAnswered) cardStateCls = isCorrect ? 'state-correct' : 'state-wrong';

    let feedbackBannerHtml = '';
    if (isAnswered) {
      if (isCorrect) {
        feedbackBannerHtml = `
          <div class="daily-feedback is-correct">
            <div class="daily-feedback-title">🎉 太棒了！答對了！${state.streakCount >= 2 ? `（🔥 連續答對 ${state.streakCount} 題）` : ''}</div>
            <div class="daily-feedback-sub">正解：(${item.correctLetter}) <strong>${esc(ansOpt.displayWord)}</strong>${ansOpt.entry.meaning ? ` — ${esc(ansOpt.entry.meaning)}` : ''}</div>
          </div>
        `;
      } else {
        feedbackBannerHtml = `
          <div class="daily-feedback is-wrong">
            <div class="daily-feedback-title">💡 再接再厲！這題正確答案是 (${item.correctLetter}) ${esc(ansOpt.displayWord)}</div>
            <div class="daily-feedback-sub">你選了 (${esc(chosen)})；看看下方的例句與易混淆辨析，下次一定秒答！</div>
          </div>
        `;
      }
    }

    const detailTableHtml = (showExplain && window.AppTabs.ExamQuiz && typeof window.AppTabs.ExamQuiz.renderOptionsDetailTable === 'function')
      ? window.AppTabs.ExamQuiz.renderOptionsDetailTable(item.options, state.detailMode)
      : '';

    root.innerHTML = `
      <section class="card daily-home-card">
        <div class="daily-home-top">
          <div class="daily-home-heading">
            <span class="daily-home-kicker">🐾 每日隨機一題・互動練習</span>
            <span class="daily-home-pool">題庫共 ${totalPool} 題歷屆單字</span>
          </div>
          <div class="daily-stats-chip" aria-live="polite">
            📊 今日已練 <strong>${state.practicedCount}</strong> 題・答對 <strong>${state.correctCount}</strong> 題${state.practicedCount > 0 ? `（${accPct}%）` : ''}
          </div>
        </div>

        <div class="iq-card daily-iq-card ${cardStateCls}">
          <div class="daily-q-meta-row">
            <span class="badge-year">📘 ${esc(ym.fullLabel)} 第 ${esc(item.question.qno)} 題</span>
            ${!isAnswered ? `
              <button type="button" class="reroll-mini daily-peek-btn" onclick="window.AppTabs.DailyHome.togglePeek()">
                ${state.peeked ? '🙈 隱藏詳解' : '👁 直接看詳解'}
              </button>
            ` : `
              <span class="iq-status-badge ${isCorrect ? 'iq-status-correct' : 'iq-status-wrong'}">
                ${isCorrect ? '✓ 答對' : `✗ 正解：(${item.correctLetter})`}
              </span>
            `}
          </div>

          <p class="q-stem daily-q-stem">${esc(item.question.stem)}</p>

          <div class="iq-options-grid daily-options-grid">
            ${item.options.map(o => {
              const isChosen = chosen === o.letter;
              let cls = 'iq-opt-btn daily-opt-btn', rightTag = '';
              if (isAnswered) {
                if (o.isCorrect) { cls += ' opt-correct'; rightTag = isChosen ? '✓ 你的選擇' : '★ 正解'; }
                else if (isChosen) { cls += ' opt-wrong'; rightTag = '✗ 你的選擇'; }
              }
              return `
                <button type="button" class="${cls}" ${isAnswered ? 'disabled' : ''} onclick="window.AppTabs.DailyHome.selectOption('${o.letter}')">
                  <span class="iq-opt-main">
                    <span class="iq-opt-letter">${o.letter}</span>
                    <span class="iq-opt-word">${esc(o.displayWord)}</span>
                  </span>
                  ${rightTag ? `<span class="iq-opt-tag">${rightTag}</span>` : ''}
                </button>
              `;
            }).join('')}
          </div>

          ${feedbackBannerHtml}

          ${showExplain ? `
            <div class="iq-reveal-box">
              <div class="iq-reveal-head">
                <div class="reveal-top-row">
                  <div class="reveal-badges-wrap">
                    <span class="badge-ans">正確答案：(${item.correctLetter}) ${esc(ansOpt.displayWord)}</span>
                    <span class="badge-year">出處：${esc(ym.fullLabel)} 第 ${esc(item.question.qno)} 題</span>
                  </div>
                  <div class="quiz-mode-switch daily-detail-switch">
                    <button type="button" class="mode-pill ${state.detailMode === 'standard' ? 'active' : ''}" onclick="window.AppTabs.DailyHome.setDetailMode('standard')">📄 標準</button>
                    <button type="button" class="mode-pill ${state.detailMode === 'advanced' ? 'active' : ''}" onclick="window.AppTabs.DailyHome.setDetailMode('advanced')">📚 進階</button>
                  </div>
                </div>
                ${item.question.zh ? `<div class="q-zh-line" style="color:#1E293B;margin-top:6px;"><strong>題目中譯：</strong>${esc(item.question.zh)}</div>` : ''}
                ${item.question.grammarNote ? `<div class="q-grammar-line"><span class="q-grammar-badge">📐 題幹句構</span>${esc(item.question.grammarNote)}</div>` : ''}
              </div>
              ${detailTableHtml}
            </div>
          ` : ''}
        </div>

        <div class="daily-bottom-actions">
          <button type="button" class="btn btn-primary daily-next-btn" onclick="window.AppTabs.DailyHome.nextQuestion()">
            🎲 再練一題
          </button>
          <button type="button" class="btn btn-ghost daily-goto-quiz-btn" onclick="window.AppCore.Router.switchMainTab('tabPanelQuiz')">
            📝 去自訂多題練習（1–20 題）
          </button>
        </div>
      </section>
    `;
  }

  return {
    init() {
      drawNextQuestion(false);
      window.AppCore.onDbUpdated(which => {
        if (which === 'exam' || which === 'vocab') {
          refillDeck();
          drawNextQuestion(false);
        }
      });
    },
    onEnterTab() {
      drawNextQuestion(false);
    },
    nextQuestion() {
      drawNextQuestion(true);
    },
    selectOption,
    togglePeek,
    setDetailMode
  };
})();
