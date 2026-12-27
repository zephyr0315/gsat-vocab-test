// ==========================================================================
// core/export-image.js — 100% 離線 HTML5 Canvas 2D 高畫質圖片匯出＋三棲存檔引擎
// 支援：Android APK (window.Android.save)、iOS Safari/PWA (Web Share／長按存照片)、電腦瀏覽器
// 精簡版：僅保留「單字詞彙題」與「單字檢索」圖片輸出，徹底獨立不依賴 Word/PDF 模組
// ==========================================================================
window.AppCore = window.AppCore || {};

(function() {
  const IMG_FONT_FAMILY = '"Segoe UI", "PingFang TC", "Microsoft JhengHei", "Noto Sans TC", -apple-system, BlinkMacSystemFont, sans-serif';
  let lastGeneratedImages = [];
  let lastZipName = '';

  const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function createZipBlob(filesMap, mimeType) {
    const encoder = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;
    let fileCount = 0;

    const now = new Date();
    const dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | ((now.getSeconds() >> 1) & 0x1F);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F);

    for (const [name, content] of Object.entries(filesMap)) {
      const nameBytes = encoder.encode(name);
      const dataBytes = typeof content === 'string' ? encoder.encode(content) : content;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const lh = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034B50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(lh, 30).set(nameBytes);
      localChunks.push(new Uint8Array(lh), dataBytes);

      const ch = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014B50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(ch, 46).set(nameBytes);
      centralChunks.push(new Uint8Array(ch));

      offset += 30 + nameBytes.length + size;
      fileCount++;
    }

    const centralSize = centralChunks.reduce((sum, arr) => sum + arr.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, fileCount, true);
    ev.setUint16(10, fileCount, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localChunks, ...centralChunks, new Uint8Array(eocd)], {
      type: mimeType || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    });
  }


  // =========================================================================
  // 三棲獨立檔案與圖片存檔引擎 (Android APK / iOS Safari & PWA / 電腦瀏覽器)
  // 徹底獨立運作，完全不依賴 export-docx.js
  // =========================================================================
  function isAndroidApp() {
    return Boolean(window.Android && typeof window.Android.save === 'function');
  }

  function isIOSDevice() {
    const ua = navigator.userAgent || '';
    const isClassicIOS = /iPad|iPhone|iPod/.test(ua);
    const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    return isClassicIOS || isIPadOS;
  }

  function isStandalonePWA() {
    return Boolean(
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true
    );
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => {
        const res = String(r.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      r.onerror = () => reject(r.error || new Error('FileReader 轉換失敗'));
      r.readAsDataURL(blob);
    });
  }

  function triggerDesktopDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 350);
  }

  async function saveSingleBlob(blob, filename, opts = {}) {
    const mime = blob.type || opts.mime || (filename.endsWith('.png') ? 'image/png' : 'application/octet-stream');

    // (a) Android APK 原生 WebView Bridge
    if (isAndroidApp()) {
      try {
        const b64 = await blobToBase64(blob);
        window.Android.save(filename, mime, b64);
        return 'android';
      } catch (err) {
        console.error('Android save bridge error:', err);
        window.AppCore.showToast('⚠️ Android 存檔失敗，請改用預覽畫面長按存圖');
        return 'error';
      }
    }

    // (b) iOS (iPhone / iPad Safari 與主畫面 PWA)：優先使用 Web Share API 存入「照片」
    if (isIOSDevice() && mime.startsWith('image/') && !opts.forceDesktopDownload) {
      try {
        if (typeof File === 'function' && navigator.share) {
          const file = new File([blob], filename, { type: mime });
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: filename });
            return 'ios_share';
          }
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
        console.warn('iOS Web Share fallback:', err);
      }
      // 系統不支援 Web Share Files 時，明確引導長按預覽圖存至照片
      if (!opts.suppressFallbackToast) {
        window.AppCore.showToast('📱 請在下方預覽畫面「長按圖片」並選「儲存到照片」即可存圖！');
      }
      return 'ios_longpress_fallback';
    }

    // (c) 電腦瀏覽器 / 一般行動瀏覽器：標準 Blob 下載
    triggerDesktopDownload(blob, filename);
    return 'desktop';
  }

  async function saveMultipleImages(images, modalTitle) {
    if (!images || !images.length) return;

    if (images.length === 1) {
      const status = await saveSingleBlob(images[0].blob, images[0].filename);
      if (status === 'android' || status === 'desktop') {
        window.AppCore.showToast(`✅ 已儲存高清圖片：${images[0].filename}`);
      } else if (status === 'ios_share') {
        window.AppCore.showToast('✅ 已開啟系統分享選單，點「儲存影像」即可存入相簿！');
      }
      return;
    }

    // iOS 支援一次分享多張圖片到「照片」
    if (isIOSDevice() && typeof File === 'function' && navigator.share) {
      try {
        const files = images.map(it => new File([it.blob], it.filename, { type: 'image/png' }));
        if (!navigator.canShare || navigator.canShare({ files })) {
          await navigator.share({ files, title: modalTitle || '學測英文單字題庫圖片' });
          window.AppCore.showToast(`✅ 已開啟分享選單，可一次儲存全部 ${images.length} 張圖片到照片！`);
          return;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        console.warn('iOS multi-share fallback:', err);
      }
      window.AppCore.showToast('📱 此裝置不支援批次分享，請在預覽視窗逐張「長按圖片」儲存到照片！');
      openImageModal(modalTitle || '圖片預覽');
      return;
    }

    // Android APK 連續寫入 Download
    if (isAndroidApp()) {
      window.AppCore.showToast(`開始連續儲存共 ${images.length} 張高清圖片至裝置...`);
      for (let i = 0; i < images.length; i++) {
        await saveSingleBlob(images[i].blob, images[i].filename);
        if (i < images.length - 1) await new Promise(resolve => setTimeout(resolve, 260));
      }
      window.AppCore.showToast(`✅ 已完成儲存全部 ${images.length} 張高清圖片 (.png)！`);
      return;
    }

    // 電腦瀏覽器連續下載
    window.AppCore.showToast(`開始連續下載共 ${images.length} 張高清圖片（若瀏覽器詢問「下載多個檔案」請按允許）...`);
    for (let i = 0; i < images.length; i++) {
      await saveSingleBlob(images[i].blob, images[i].filename);
      if (i < images.length - 1) await new Promise(resolve => setTimeout(resolve, 340));
    }
    window.AppCore.showToast(`✅ 已完成連續下載全部 ${images.length} 張高清圖片 (.png)！`);
  }

  window.AppCore.FileSaver = {
    isAndroidApp,
    isIOSDevice,
    isStandalonePWA,
    createZipBlob,
    downloadBlob: saveSingleBlob,
    saveMultipleImages
  };

  async function downloadImagesSequentially(images, modalTitle) {
    return saveMultipleImages(images, modalTitle);
  }

  async function deliverGeneratedImages(modalTitle, showPreviewModal, autoSplitForSafety) {
    const totalPages = lastGeneratedImages.length;
    if (!totalPages) return;

    // iOS 裝置自動優先開啟預覽視窗，讓使用者可一鍵分享存相簿或直接長按存圖，永不失靈
    const shouldShowModal = Boolean(showPreviewModal) || isIOSDevice();
    if (shouldShowModal) {
      openImageModal(modalTitle);
      if (autoSplitForSafety) {
        window.AppCore.showToast(`內容超過單張畫布上限，已自動切分為 ${totalPages} 張高清圖！`);
      } else if (isIOSDevice() && !showPreviewModal) {
        window.AppCore.showToast('📱 請點上方「儲存到照片」或直接長按圖片儲存至相簿！');
      }
    } else {
      await downloadImagesSequentially(lastGeneratedImages, modalTitle);
    }
  }

  function openImageModal(title) {
    const backdrop = document.getElementById('imgModalBackdrop');
    const titleEl = document.getElementById('imgModalTitle');
    const bulkEl = document.getElementById('imgModalBulkBtns');
    const bodyEl = document.getElementById('imgModalBody');
    if (!backdrop || !bodyEl) return;

    const ios = isIOSDevice();
    titleEl.textContent = `🖼️ ${title}（共 ${lastGeneratedImages.length} 張高清圖片）`;
    bulkEl.innerHTML = '';

    if (lastGeneratedImages.length === 1) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-primary';
      b.textContent = ios ? '📤 儲存到照片／分享 (.png)' : '⬇️ 下載這張圖片 (.png)';
      b.onclick = async () => {
        const res = await saveSingleBlob(lastGeneratedImages[0].blob, lastGeneratedImages[0].filename);
        if (res === 'android' || res === 'desktop') {
          window.AppCore.showToast(`✅ 已儲存：${lastGeneratedImages[0].filename}`);
        }
      };
      bulkEl.appendChild(b);
    } else {
      const bSeq = document.createElement('button');
      bSeq.type = 'button';
      bSeq.className = 'btn btn-primary';
      bSeq.textContent = ios
        ? `📤 一次儲存全部 ${lastGeneratedImages.length} 頁到照片`
        : `⬇️ 連續逐張下載全部 ${lastGeneratedImages.length} 頁 (.png)`;
      bSeq.onclick = () => downloadImagesSequentially(lastGeneratedImages, title);
      bulkEl.appendChild(bSeq);

      if (!ios) {
        const bZip = document.createElement('button');
        bZip.type = 'button';
        bZip.className = 'btn btn-ghost';
        bZip.textContent = '📦 改用打包下載 (.zip)';
        bZip.onclick = async () => {
          const filesMap = {};
          for (const item of lastGeneratedImages) {
            filesMap[item.filename] = new Uint8Array(await item.blob.arrayBuffer());
          }
          const zipBlob = createZipBlob(filesMap, 'application/zip');
          await saveSingleBlob(zipBlob, lastZipName, { mime: 'application/zip' });
          window.AppCore.showToast(`✅ 已打包下載：${lastZipName}`);
        };
        bulkEl.appendChild(bZip);
      }
    }

    bodyEl.innerHTML = '';
    if (ios) {
      const tip = document.createElement('div');
      tip.className = 'status-banner show';
      tip.style.width = '100%';
      tip.style.maxWidth = '780px';
      tip.style.marginTop = '0';
      tip.textContent = '📱 iPhone / iPad 存圖提示：點按鈕可透過系統分享「儲存影像」進相簿；若未跳出選單，直接「長按下方圖片」即可儲存到照片！';
      bodyEl.appendChild(tip);
    }

    lastGeneratedImages.forEach(item => {
      const card = document.createElement('div');
      card.className = 'img-page-card';
      card.innerHTML = `
        <div class="img-page-card-head">
          <span>第 ${item.pageNo} / ${item.totalPages} 頁 — ${window.AppCore.escapeHtml(item.filename)}</span>
          <button type="button" class="btn btn-ghost">${ios ? '📤 存這頁到照片' : '⬇️ 下載本頁'}</button>
        </div>
        <img src="${item.previewSrc || item.url}" alt="題庫圖片第 ${item.pageNo} 頁" />
      `;
      card.querySelector('button').onclick = async () => {
        const res = await saveSingleBlob(item.blob, item.filename);
        if (res === 'android' || res === 'desktop') {
          window.AppCore.showToast(`✅ 已儲存：${item.filename}`);
        }
      };
      bodyEl.appendChild(card);
    });

    backdrop.classList.add('open');
  }




  function makeFont(sizePx, weight = 'normal', style = 'normal') {
    return `${style} ${weight} ${sizePx}px ${IMG_FONT_FAMILY}`;
  }

  function tokenizeMixedText(str) {
    const text = String(str || '');
    const rawTokens = text.match(/[A-Za-z0-9_'’\-/.]+|\s+|./g) || [];
    const noLineStart = /^[，。；：！？、）」』】.,;:!?)％%]+$/;
    const merged = [];
    for (const tk of rawTokens) {
      if (merged.length > 0 && noLineStart.test(tk) && !/^\s+$/.test(merged[merged.length - 1])) {
        merged[merged.length - 1] += tk;
      } else {
        merged.push(tk);
      }
    }
    return merged;
  }

  function wrapMixedText(ctx, text, maxWidth, fontStr) {
    if (fontStr) ctx.font = fontStr;
    const str = String(text || '');
    if (!str) return [''];
    const paragraphs = str.split(/\r?\n/);
    const lines = [];
    for (const para of paragraphs) {
      if (!para) { lines.push(''); continue; }
      const tokens = tokenizeMixedText(para);
      let line = '';
      for (const tk of tokens) {
        if (!line && /^\s+$/.test(tk)) continue;
        const candidate = line + tk;
        if (ctx.measureText(candidate).width <= maxWidth) {
          line = candidate;
        } else {
          if (line.trim().length > 0) {
            lines.push(line.trimEnd());
            line = /^\s+$/.test(tk) ? '' : tk;
          } else {
            let chunk = '';
            for (const ch of tk) {
              if (ctx.measureText(chunk + ch).width > maxWidth && chunk.length > 0) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            line = chunk;
          }
        }
      }
      if (line.length > 0) lines.push(line.trimEnd());
    }
    return lines.length > 0 ? lines : [''];
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawWrappedLines(ctx, lines, x, y, lineHeight, fontStr, color) {
    ctx.font = fontStr;
    ctx.fillStyle = color;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], x, y + i * lineHeight);
    }
  }

  function drawPillBadge(ctx, text, x, y, fontStr, bgColor, textColor, borderColor = null, padX = 10, height = 26) {
    ctx.font = fontStr;
    const tw = ctx.measureText(text).width;
    const bw = Math.ceil(tw + padX * 2);
    drawRoundedRect(ctx, x, y, bw, height, height / 2);
    ctx.fillStyle = bgColor;
    ctx.fill();
    if (borderColor) {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = textColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, x + padX, y + height / 2 + 0.5);
    ctx.textBaseline = 'top';
    return bw;
  }


  const MAX_SAFE_CANVAS_PX = 12000; // 嚴格低於 Windows Chrome/Edge GPU 16,384px 紋理上限，根治長圖斜線破圖

  function computeSafeScale(totalH) {
    if (totalH * 2 <= MAX_SAFE_CANVAS_PX) return 2;
    if (totalH * 1.5 <= MAX_SAFE_CANVAS_PX) return 1.5;
    if (totalH <= MAX_SAFE_CANVAS_PX) return 1;
    return Math.max(0.75, MAX_SAFE_CANVAS_PX / totalH);
  }

  function partitionBlocksSafely(blocks, layoutMode) {
    const MAX_PAGED_H = 1950;
    const MAX_SINGLE_SAFE_LOGICAL_H = 10800; // 超過此高度即使 1x 亦過長，自動安全分段避免破圖
    const pages = [];

    if (layoutMode === 'single') {
      const totalLogical = 180 + blocks.reduce((s, b) => s + Math.ceil(b.height) + Math.ceil(b.gapAfter || 0), 0);
      if (totalLogical <= MAX_SINGLE_SAFE_LOGICAL_H) {
        return { pages: [blocks], autoSplitForSafety: false };
      }
      // Auto-split ultra-long content cleanly at block boundaries (each part <= 5800 logical px so SCALE=2 stays crystal sharp!)
      const SAFE_PART_H = 5800;
      let curPage = [], curH = 0;
      for (const blk of blocks) {
        const bh = Math.ceil(blk.height) + Math.ceil(blk.gapAfter || 0);
        if (curPage.length > 0 && curH + bh > SAFE_PART_H) {
          pages.push(curPage); curPage = []; curH = 0;
        }
        curPage.push(blk); curH += bh;
      }
      if (curPage.length > 0) pages.push(curPage);
      return { pages, autoSplitForSafety: pages.length > 1 };
    }

    let curPage = [], curH = 0;
    for (const blk of blocks) {
      const bh = Math.ceil(blk.height) + Math.ceil(blk.gapAfter || 0);
      if (curPage.length > 0 && (blk.forcePageBreak || curH + Math.ceil(blk.height) > MAX_PAGED_H)) {
        pages.push(curPage); curPage = []; curH = 0;
      }
      curPage.push(blk); curH += bh;
    }
    if (curPage.length > 0) pages.push(curPage);
    return { pages, autoSplitForSafety: false };
  }

  function renderPageCanvas(layout, pageBlocks, pageNo, totalPages) {
    const { PAGE_W, PAD_X, CONTENT_W, title, metaSummary } = layout;
    const BANNER_H = pageNo === 1 ? 116 : 66;
    const FOOTER_H = 42;
    const TOP_GAP = 22;
    const contentH = pageBlocks.reduce((s, b) => s + Math.ceil(b.height) + Math.ceil(b.gapAfter || 0), 0);
    const totalH = Math.ceil(BANNER_H + TOP_GAP + contentH + FOOTER_H);
    const SCALE = computeSafeScale(totalH);

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(PAGE_W * SCALE);
    canvas.height = Math.round(totalH * SCALE);
    // willReadFrequently: true 強制採用穩定 CPU 軟體光柵化，避開 Windows ANGLE/D3D11 長畫布紋理斜線問題
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);

    // Background
    ctx.fillStyle = '#F4F5F7';
    ctx.fillRect(0, 0, PAGE_W, totalH);

    // Navy Header Banner
    const grad = ctx.createLinearGradient(0, 0, PAGE_W, BANNER_H);
    grad.addColorStop(0, '#1B365D');
    grad.addColorStop(1, '#24477A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, PAGE_W, BANNER_H);
    ctx.fillStyle = '#D69E2E';
    ctx.fillRect(0, BANNER_H - 5, PAGE_W, 5);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (pageNo === 1) {
      ctx.font = makeFont(28, 'bold');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(title || '高中學測英文考古題 單字題庫', PAGE_W / 2, 44, PAGE_W - 80);
      ctx.font = makeFont(16, '600');
      ctx.fillStyle = '#FDE68A';
      const sub = metaSummary + (totalPages > 1 ? `｜第 ${pageNo} / ${totalPages} 頁` : '');
      ctx.fillText(sub, PAGE_W / 2, 84, PAGE_W - 80);
    } else {
      ctx.font = makeFont(20, 'bold');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${title || '高中學測英文考古題 單字題庫'}（續・第 ${pageNo} / ${totalPages} 頁）`, PAGE_W / 2, 32, PAGE_W - 80);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    // Draw blocks with full state isolation
    let curY = BANNER_H + TOP_GAP;
    for (const blk of pageBlocks) {
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      blk.draw(ctx, Math.round(curY));
      ctx.restore();
      curY += Math.ceil(blk.height) + Math.ceil(blk.gapAfter || 0);
    }

    // Footer
    ctx.font = makeFont(13, '600');
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const footerTxt = totalPages > 1
      ? `高中學測英文考古題 單字題庫・高清圖片輸出｜Page ${pageNo} / ${totalPages}`
      : `高中學測英文考古題 單字題庫・高清圖片輸出｜${new Date().toLocaleDateString('zh-TW')}`;
    ctx.fillText(footerTxt, PAGE_W / 2, totalH - FOOTER_H / 2);
    ctx.textAlign = 'left';

    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/png'));
  }

  // =========================================================================
  // Tab 3 Exam Quiz Canvas Image Exporter (Student / Teacher / TeacherAdv)
  // =========================================================================
  function buildExamQuizCanvasBlocks(payload) {
    const { variant, title, quiz, isArchive, archiveHeaderSummary, archiveYearSubLabel, yearCounts, dist, showGrammarNote } = payload;
    const showGrammar = showGrammarNote !== false;
    const parseExamMeta = window.AppCore.parseExamMeta;
    const edb = window.AppCore.ExamVocabDB;
    const mCanvas = document.createElement('canvas');
    const ctx = mCanvas.getContext('2d');
    const PAGE_W = 1080;
    const PAD_X = 44;
    const CONTENT_W = PAGE_W - PAD_X * 2;
    const blocks = [];

    function fmtOptYr(entry) {
      const ym = parseExamMeta(entry.year);
      return {
        base: `${ym.fullLabel}（第 ${entry.qno} 題）`,
        extra: entry.freq > 1 ? `歷屆共出現 ${entry.freq} 次：${entry.history}` : ''
      };
    }

    function makeYearBanner(yearStr, cnt, isFirst, subLabel) {
      return {
        type: 'yearBanner', height: 48, gapAfter: 14, forcePageBreak: !isFirst,
        draw(c, y) {
          drawRoundedRect(c, PAD_X, y, CONTENT_W, 44, 8);
          c.fillStyle = '#1B365D'; c.fill();
          c.fillStyle = '#D69E2E'; c.fillRect(PAD_X, y + 4, 6, 36);
          c.font = makeFont(17.5, 'bold'); c.fillStyle = '#FFFFFF'; c.textBaseline = 'middle'; c.textAlign = 'left';
          c.fillText(`📘 ${parseExamMeta(yearStr).fullLabel} 英文詞彙題`, PAD_X + 18, y + 22);
          c.font = makeFont(14, '600'); c.fillStyle = '#FDE68A'; c.textAlign = 'right';
          c.fillText(`共 ${cnt} 題・${subLabel}`, PAD_X + CONTENT_W - 16, y + 22);
          c.textAlign = 'left'; c.textBaseline = 'top';
        }
      };
    }

    if (variant === 'student') {
      blocks.push({
        type: 'studentInfo', height: 54, gapAfter: 16,
        draw(c, y) {
          drawRoundedRect(c, PAD_X, y, CONTENT_W, 48, 8);
          c.fillStyle = '#F0F4F9'; c.fill();
          c.strokeStyle = '#D5DFEB'; c.lineWidth = 1; c.stroke();
          c.font = makeFont(17, 'bold'); c.fillStyle = '#1F2937'; c.textBaseline = 'middle'; c.textAlign = 'center';
          c.fillText('班級：____________　　姓名：____________　　座號：______　　得分：________', PAGE_W / 2, y + 25);
          c.textAlign = 'left'; c.textBaseline = 'top';
        }
      });

      let lastY = null, seenY = 0;
      quiz.forEach((item, idx) => {
        if (isArchive && item.question.year !== lastY) {
          lastY = item.question.year;
          blocks.push(makeYearBanner(lastY, yearCounts[lastY], seenY === 0, archiveYearSubLabel));
          seenY++;
        }
        const qNo = isArchive ? (item.question.qnoNum || (idx + 1)) : (idx + 1);
        const stemFont = makeFont(19, '600');
        const optFont = makeFont(18, '500');
        const stemLines = wrapMixedText(ctx, `${qNo}. ${item.question.stem}`, CONTENT_W - 44, stemFont);
        const stemH = stemLines.length * 29;
        const optColW = (CONTENT_W - 64) / 2;
        const cardH = 18 + stemH + 14 + 74 + 16;

        blocks.push({
          type: 'studentQ', height: cardH, gapAfter: 14,
          draw(c, y) {
            drawRoundedRect(c, PAD_X, y, CONTENT_W, cardH, 10);
            c.fillStyle = '#FFFFFF'; c.fill();
            c.strokeStyle = '#D6DFE8'; c.lineWidth = 1.2; c.stroke();
            c.fillStyle = '#1B365D'; c.fillRect(PAD_X, y + 10, 4, cardH - 20);
            drawWrappedLines(c, stemLines, PAD_X + 22, y + 18, 29, stemFont, '#111827');

            const optStartY = y + 18 + stemH + 14;
            item.options.forEach((o, oi) => {
              const col = oi % 2, row = Math.floor(oi / 2);
              const ox = PAD_X + 34 + col * (optColW + 16), oy = optStartY + row * 37;
              drawRoundedRect(c, ox - 8, oy - 4, optColW - 4, 31, 6);
              c.fillStyle = '#F8FAFC'; c.fill();
              c.strokeStyle = '#E2E8F0'; c.lineWidth = 1; c.stroke();
              c.font = makeFont(18, 'bold'); c.fillStyle = '#1B365D'; c.textBaseline = 'top';
              const lStr = `(${o.letter}) `;
              c.fillText(lStr, ox + 2, oy + 2);
              const lw = c.measureText(lStr).width;
              c.font = optFont; c.fillStyle = '#1F2937';
              c.fillText(o.displayWord, ox + 2 + lw, oy + 2, optColW - lw - 18);
            });
          }
        });
      });

      const metaSummary = isArchive ? `${archiveHeaderSummary}（單選題）` : `詞彙選擇題・共 ${quiz.length} 題（單選題）`;
      return { PAGE_W, PAD_X, CONTENT_W, blocks, title: `${title}（學生版）`, metaSummary };
    }

    // Teacher Standard / Advanced
    const isAdv = (variant === 'teacherAdv');
    const qkCols = [95, 105, 210, 210, CONTENT_W - 620];
    const qkFont = makeFont(15, 'normal');
    const qkBoldFont = makeFont(15, 'bold');
    const qkRowsLayout = quiz.map((item, idx) => {
      const ansOpt = item.options[item.correctSlot];
      const meanLines = wrapMixedText(ctx, `${ansOpt.entry.pos} ${ansOpt.entry.meaning}`, qkCols[4] - 20, qkFont);
      return {
        idx, letter: item.correctLetter, word: ansOpt.displayWord,
        yearStr: `${parseExamMeta(item.question.year).chipLabel} (第${item.question.qno}題)`,
        meanLines, rh: Math.max(36, meanLines.length * 22 + 14)
      };
    });
    const qkTotalH = 34 + 38 + qkRowsLayout.reduce((s, r) => s + r.rh, 0);
    blocks.push({
      type: 'quickKey', height: qkTotalH, gapAfter: 20,
      draw(c, y) {
        c.font = makeFont(18, 'bold'); c.fillStyle = '#1B365D'; c.textBaseline = 'top';
        c.fillText('■ 速查解答總表', PAD_X, y + 4);
        let ty = y + 34;
        c.fillStyle = '#1B365D'; c.fillRect(PAD_X, ty, CONTENT_W, 38);
        const hdrs = ['題號', '答案', '正解單字', '題目出處年份', '正解詞性與中文解釋'];
        let cx = PAD_X;
        hdrs.forEach((h, i) => {
          c.font = makeFont(15, 'bold'); c.fillStyle = '#FFFFFF'; c.textBaseline = 'middle';
          c.textAlign = i < 4 ? 'center' : 'left';
          c.fillText(h, i < 4 ? cx + qkCols[i] / 2 : cx + 10, ty + 19);
          cx += qkCols[i];
        });
        c.textAlign = 'left'; c.textBaseline = 'top'; ty += 38;
        qkRowsLayout.forEach((r, ri) => {
          c.fillStyle = ri % 2 === 1 ? '#F8FAFC' : '#FFFFFF'; c.fillRect(PAD_X, ty, CONTENT_W, r.rh);
          let rx = PAD_X; c.textBaseline = 'middle'; c.textAlign = 'center';
          c.font = qkBoldFont; c.fillStyle = '#1B365D';
          c.fillText(isArchive ? `${quiz[r.idx].question.year}-${quiz[r.idx].question.qno}` : `第 ${r.idx + 1} 題`, rx + qkCols[0] / 2, ty + r.rh / 2, qkCols[0] - 8);
          rx += qkCols[0];
          c.font = qkBoldFont; c.fillStyle = '#1B5E20'; c.fillText(`(${r.letter})`, rx + qkCols[1] / 2, ty + r.rh / 2);
          rx += qkCols[1];
          c.font = qkBoldFont; c.fillStyle = '#111827'; c.fillText(r.word, rx + qkCols[2] / 2, ty + r.rh / 2, qkCols[2] - 12);
          rx += qkCols[2];
          c.font = qkFont; c.fillStyle = '#475569'; c.fillText(r.yearStr, rx + qkCols[3] / 2, ty + r.rh / 2, qkCols[3] - 12);
          rx += qkCols[3];
          c.textAlign = 'left'; c.textBaseline = 'top';
          drawWrappedLines(c, r.meanLines, rx + 10, ty + 8, 22, qkFont, '#1F2937');
          c.strokeStyle = '#CBD5E1'; c.lineWidth = 1;
          c.beginPath(); c.moveTo(PAD_X, ty + r.rh); c.lineTo(PAD_X + CONTENT_W, ty + r.rh); c.stroke();
          ty += r.rh;
        });
        c.strokeStyle = '#CBD5E1'; c.lineWidth = 1;
        c.strokeRect(PAD_X, y + 34, CONTENT_W, qkTotalH - 34);
      }
    });

    let lastTY = null, seenTY = 0;
    quiz.forEach((item, idx) => {
      if (isArchive && item.question.year !== lastTY) {
        lastTY = item.question.year;
        blocks.push(makeYearBanner(lastTY, yearCounts[lastTY], seenTY === 0, `${isAdv ? '教師進階詳解' : '教師標準詳解'}・${archiveYearSubLabel}`));
        seenTY++;
      }
      const qNo = isArchive ? (item.question.qnoNum || (idx + 1)) : (idx + 1);
      const ansOpt = item.options[item.correctSlot];
      const stemFont = makeFont(17.5, 'bold');
      const zhFont = makeFont(15, 'normal');
      const grFont = makeFont(14, 'normal');
      const stemLines = wrapMixedText(ctx, item.question.stem, CONTENT_W - 36, stemFont);
      const zhLines = item.question.zh ? wrapMixedText(ctx, `題目中譯：${item.question.zh}`, CONTENT_W - 36, zhFont) : [];
      const grLines = (showGrammar && item.question.grammarNote) ? wrapMixedText(ctx, `📐 題幹句構：${item.question.grammarNote}`, CONTENT_W - 50, grFont) : [];
      const grBoxH = grLines.length ? (grLines.length * 20 + 10) : 0;
      const headH = 16 + 32 + 8 + stemLines.length * 25 + (zhLines.length ? 6 + zhLines.length * 22 : 0) + (grBoxH ? 6 + grBoxH : 0) + 14;
      const tblHeaderH = 34;

      if (!isAdv) {
        const cols = [235, 260, 105, CONTENT_W - 600];
        const fWord = makeFont(15.5, 'normal'), fWordB = makeFont(15.5, 'bold'), fSub = makeFont(13, 'normal'), fPos = makeFont(14.5, 'bold', 'italic'), fMean = makeFont(15, 'normal'), fMeanB = makeFont(15, 'bold');
        const rowsData = item.options.map(o => {
          const yrInfo = fmtOptYr(o.entry);
          const lvInfo = edb ? edb.getLevelInfoForWord(o.entry.word, o.entry.lemma) : null;
          const lvTag = lvInfo ? ` [${lvInfo.levelMeta.label}]` : '';
          const showLemma = o.displayWord.toLowerCase() !== o.entry.lemma.toLowerCase();
          const wordLines = wrapMixedText(ctx, `(${o.letter}) ${o.displayWord}${o.isCorrect ? ' ★' : ''}${lvTag}`, cols[0] - 20, o.isCorrect ? fWordB : fWord);
          const lemmaLines = showLemma ? wrapMixedText(ctx, `[原形: ${o.entry.lemma}]`, cols[0] - 20, fSub) : [];
          const yrMain = wrapMixedText(ctx, yrInfo.base, cols[1] - 20, fMean);
          const yrExtra = yrInfo.extra ? wrapMixedText(ctx, yrInfo.extra, cols[1] - 20, fSub) : [];
          const meanLines = wrapMixedText(ctx, o.entry.meaning, cols[3] - 20, o.isCorrect ? fMeanB : fMean);
          const c0H = wordLines.length * 22 + (lemmaLines.length ? 3 + lemmaLines.length * 18 : 0);
          const c1H = yrMain.length * 21 + (yrExtra.length ? 4 + yrExtra.length * 18 : 0);
          const rh = Math.max(40, Math.max(c0H, c1H, meanLines.length * 22) + 18);
          return { o, wordLines, lemmaLines, yrMain, yrExtra, meanLines, rh };
        });
        const totalH = headH + tblHeaderH + rowsData.reduce((s, r) => s + r.rh, 0);
        blocks.push({
          type: 'teacherQ', height: totalH, gapAfter: 18,
          draw(c, y) {
            drawRoundedRect(c, PAD_X, y, CONTENT_W, totalH, 10); c.fillStyle = '#FFFFFF'; c.fill();
            c.save(); drawRoundedRect(c, PAD_X, y, CONTENT_W, totalH, 10); c.clip();
            c.fillStyle = '#F0F4F9'; c.fillRect(PAD_X, y, CONTENT_W, headH);
            c.fillStyle = '#1B365D'; c.fillRect(PAD_X, y, 6, headH);
            let bx = PAD_X + 18, by = y + 14;
            c.font = makeFont(17, 'bold'); c.fillStyle = '#1B365D'; c.textBaseline = 'middle';
            const qTxt = isArchive ? `${parseExamMeta(item.question.year).shortLabel} 第 ${qNo} 題` : `第 ${qNo} 題`;
            c.fillText(qTxt, bx, by + 13); bx += c.measureText(qTxt).width + 12;
            bx += drawPillBadge(c, `正確答案：(${item.correctLetter}) ${ansOpt.displayWord}`, bx, by, makeFont(14.5, 'bold'), '#1B6B46', '#FFFFFF') + 10;
            drawPillBadge(c, `題目出處：${parseExamMeta(item.question.year).fullLabel} 第 ${item.question.qno} 題`, bx, by, makeFont(14, 'bold'), '#FEF9E7', '#975A16', '#F6E05E');
            let sy = y + 54;
            drawWrappedLines(c, stemLines, PAD_X + 18, sy, 25, stemFont, '#111827');
            let curY = sy + stemLines.length * 25;
            if (zhLines.length) {
              curY += 6;
              drawWrappedLines(c, zhLines, PAD_X + 18, curY, 22, zhFont, '#475569');
              curY += zhLines.length * 22;
            }
            if (grLines.length) {
              curY += 6;
              c.fillStyle = '#F0FDFA'; c.fillRect(PAD_X + 18, curY, CONTENT_W - 36, grBoxH);
              c.fillStyle = '#0D9488'; c.fillRect(PAD_X + 18, curY, 4, grBoxH);
              drawWrappedLines(c, grLines, PAD_X + 28, curY + 5, 20, grFont, '#115E59');
            }

            let ty = y + headH;
            c.fillStyle = '#E4ECF5'; c.fillRect(PAD_X, ty, CONTENT_W, tblHeaderH);
            let tx = PAD_X;
            ['選項與單字', '選項出處年份', '詞性', '中文解釋'].forEach((h, i) => {
              c.font = makeFont(14, 'bold'); c.fillStyle = '#1B365D'; c.textBaseline = 'middle';
              c.fillText(h, tx + 10, ty + 17); tx += cols[i];
            });
            c.textBaseline = 'top'; ty += tblHeaderH;
            rowsData.forEach((r, ri) => {
              const isAns = r.o.isCorrect;
              c.fillStyle = isAns ? '#E8F5E9' : '#FFFFFF'; c.fillRect(PAD_X, ty, CONTENT_W, r.rh);
              const tc = isAns ? '#14532D' : '#1F2937';
              let rx = PAD_X;
              drawWrappedLines(c, r.wordLines, rx + 10, ty + 9, 22, isAns ? fWordB : fWord, tc);
              if (r.lemmaLines.length) drawWrappedLines(c, r.lemmaLines, rx + 10, ty + 9 + r.wordLines.length * 22 + 3, 18, fSub, '#64748B');
              rx += cols[0];
              drawWrappedLines(c, r.yrMain, rx + 10, ty + 9, 21, isAns ? fMeanB : fMean, tc);
              if (r.yrExtra.length) drawWrappedLines(c, r.yrExtra, rx + 10, ty + 9 + r.yrMain.length * 21 + 4, 18, fSub, '#64748B');
              rx += cols[1];
              drawWrappedLines(c, [r.o.entry.pos], rx + 10, ty + 9, 21, fPos, isAns ? '#166534' : '#2563EB');
              rx += cols[2];
              drawWrappedLines(c, r.meanLines, rx + 10, ty + 9, 22, isAns ? fMeanB : fMean, tc);
              if (ri < rowsData.length - 1) {
                c.strokeStyle = '#E2E8F0'; c.beginPath(); c.moveTo(PAD_X, ty + r.rh); c.lineTo(PAD_X + CONTENT_W, ty + r.rh); c.stroke();
              }
              ty += r.rh;
            });
            c.restore();
            drawRoundedRect(c, PAD_X, y, CONTENT_W, totalH, 10); c.strokeStyle = '#CBD5E1'; c.lineWidth = 1.2; c.stroke();
          }
        });
      } else {
        const cols = [245, 225, CONTENT_W - 470];
        const fWord = makeFont(15.5, 'bold'), fSub = makeFont(13, 'normal'), fYr = makeFont(13.5, '600'), fPos = makeFont(14, 'bold', 'italic'), fMean = makeFont(14.5, 'normal'), fMeanB = makeFont(14.5, 'bold'), fExEn = makeFont(14.5, 'normal'), fExZh = makeFont(13.5, 'normal'), fNote = makeFont(13.5, 'normal');
        const rowsData = item.options.map(o => {
          const yrInfo = fmtOptYr(o.entry);
          const lvInfo = edb ? edb.getLevelInfoForWord(o.entry.word, o.entry.lemma) : null;
          const lvTag = lvInfo ? ` [${lvInfo.levelMeta.label}]` : '';
          const showLemma = o.displayWord.toLowerCase() !== o.entry.lemma.toLowerCase();
          const wordLines = wrapMixedText(ctx, `(${o.letter}) ${o.displayWord}${o.isCorrect ? ' ★' : ''}${lvTag}`, cols[0] - 20, fWord);
          const lemmaLines = showLemma ? wrapMixedText(ctx, `[原形: ${o.entry.lemma}]`, cols[0] - 20, fSub) : [];
          const yrBase = wrapMixedText(ctx, yrInfo.base, cols[0] - 20, fYr);
          const yrExtra = yrInfo.extra ? wrapMixedText(ctx, yrInfo.extra, cols[0] - 20, fSub) : [];
          const meanLines = wrapMixedText(ctx, o.entry.meaning, cols[1] - 20, o.isCorrect ? fMeanB : fMean);
          const exEnLines = o.entry.exampleEn ? wrapMixedText(ctx, o.entry.exampleEn, cols[2] - 24, fExEn) : [];
          const exZhLines = o.entry.exampleZh ? wrapMixedText(ctx, o.entry.exampleZh, cols[2] - 24, fExZh) : [];
          const noteLines = o.entry.extraNote ? wrapMixedText(ctx, `★ 重點補充：${o.entry.extraNote}`, cols[2] - 42, fNote) : [];
          const confMerged = [
            (o.entry.confusable || (lvInfo && lvInfo.confusable)) ? `⚡ 易混淆：${o.entry.confusable || lvInfo.confusable}` : '',
            o.entry.synonymNote ? `🔍 類義：${o.entry.synonymNote}` : '',
            o.entry.antonym ? `↔ 反義：${o.entry.antonym}` : ''
          ].filter(Boolean).join('\n');
          const confLines = confMerged ? wrapMixedText(ctx, confMerged, cols[2] - 24, fSub) : [];

          const c0H = wordLines.length * 22 + (lemmaLines.length ? 3 + lemmaLines.length * 18 : 0) + 5 + yrBase.length * 19 + (yrExtra.length ? 3 + yrExtra.length * 18 : 0);
          const c1H = 22 + 4 + meanLines.length * 21;
          let c2H = 0;
          if (exEnLines.length) c2H += exEnLines.length * 21;
          if (exZhLines.length) c2H += (c2H ? 3 : 0) + exZhLines.length * 20;
          if (noteLines.length) c2H += (c2H ? 8 : 0) + noteLines.length * 20 + 12;
          if (confLines.length) c2H += (c2H ? 6 : 0) + confLines.length * 18;
          if (!c2H) c2H = 22;
          return { o, wordLines, lemmaLines, yrBase, yrExtra, meanLines, exEnLines, exZhLines, noteLines, confLines, rh: Math.max(54, Math.max(c0H, c1H, c2H) + 20) };
        });
        const totalH = headH + tblHeaderH + rowsData.reduce((s, r) => s + r.rh, 0);
        blocks.push({
          type: 'teacherAdvQ', height: totalH, gapAfter: 18,
          draw(c, y) {
            drawRoundedRect(c, PAD_X, y, CONTENT_W, totalH, 10); c.fillStyle = '#FFFFFF'; c.fill();
            c.save(); drawRoundedRect(c, PAD_X, y, CONTENT_W, totalH, 10); c.clip();
            c.fillStyle = '#F0F4F9'; c.fillRect(PAD_X, y, CONTENT_W, headH);
            c.fillStyle = '#6D28D9'; c.fillRect(PAD_X, y, 6, headH);
            let bx = PAD_X + 18, by = y + 14;
            c.font = makeFont(17, 'bold'); c.fillStyle = '#1B365D'; c.textBaseline = 'middle';
            const qTxt = isArchive ? `${parseExamMeta(item.question.year).shortLabel} 第 ${qNo} 題` : `第 ${qNo} 題`;
            c.fillText(qTxt, bx, by + 13); bx += c.measureText(qTxt).width + 12;
            bx += drawPillBadge(c, `正確答案：(${item.correctLetter}) ${ansOpt.displayWord}`, bx, by, makeFont(14.5, 'bold'), '#1B6B46', '#FFFFFF') + 10;
            drawPillBadge(c, `題目出處：${parseExamMeta(item.question.year).fullLabel} 第 ${item.question.qno} 題`, bx, by, makeFont(14, 'bold'), '#FEF9E7', '#975A16', '#F6E05E');
            let sy = y + 54;
            drawWrappedLines(c, stemLines, PAD_X + 18, sy, 25, stemFont, '#111827');
            let curY = sy + stemLines.length * 25;
            if (zhLines.length) {
              curY += 6;
              drawWrappedLines(c, zhLines, PAD_X + 18, curY, 22, zhFont, '#475569');
              curY += zhLines.length * 22;
            }
            if (grLines.length) {
              curY += 6;
              c.fillStyle = '#F0FDFA'; c.fillRect(PAD_X + 18, curY, CONTENT_W - 36, grBoxH);
              c.fillStyle = '#0D9488'; c.fillRect(PAD_X + 18, curY, 4, grBoxH);
              drawWrappedLines(c, grLines, PAD_X + 28, curY + 5, 20, grFont, '#115E59');
            }

            let ty = y + headH;
            c.fillStyle = '#E4ECF5'; c.fillRect(PAD_X, ty, CONTENT_W, tblHeaderH);
            let tx = PAD_X;
            ['選項、級數與出處年份', '詞性與中文解釋', '選項例句、重點用法與易混淆對照'].forEach((h, i) => {
              c.font = makeFont(14, 'bold'); c.fillStyle = '#1B365D'; c.textBaseline = 'middle';
              c.fillText(h, tx + 10, ty + 17); tx += cols[i];
            });
            c.textBaseline = 'top'; ty += tblHeaderH;

            rowsData.forEach((r, ri) => {
              const isAns = r.o.isCorrect;
              c.fillStyle = isAns ? '#E8F5E9' : '#FFFFFF'; c.fillRect(PAD_X, ty, CONTENT_W, r.rh);
              const tc = isAns ? '#14532D' : '#1F2937';
              let rx = PAD_X, cy0 = ty + 10;
              drawWrappedLines(c, r.wordLines, rx + 10, cy0, 22, fWord, tc); cy0 += r.wordLines.length * 22;
              if (r.lemmaLines.length) { cy0 += 3; drawWrappedLines(c, r.lemmaLines, rx + 10, cy0, 18, fSub, '#64748B'); cy0 += r.lemmaLines.length * 18; }
              cy0 += 5; drawWrappedLines(c, r.yrBase, rx + 10, cy0, 19, fYr, isAns ? '#166534' : '#475569'); cy0 += r.yrBase.length * 19;
              if (r.yrExtra.length) { cy0 += 3; drawWrappedLines(c, r.yrExtra, rx + 10, cy0, 18, fSub, '#64748B'); }
              rx += cols[0];
              drawWrappedLines(c, [r.o.entry.pos], rx + 10, ty + 10, 22, fPos, isAns ? '#166534' : '#2563EB');
              drawWrappedLines(c, r.meanLines, rx + 10, ty + 36, 21, isAns ? fMeanB : fMean, tc);
              rx += cols[1];
              let cy2 = ty + 10;
              if (r.exEnLines.length) { drawWrappedLines(c, r.exEnLines, rx + 12, cy2, 21, fExEn, '#111827'); cy2 += r.exEnLines.length * 21; }
              if (r.exZhLines.length) { if (r.exEnLines.length) cy2 += 3; drawWrappedLines(c, r.exZhLines, rx + 12, cy2, 20, fExZh, '#475569'); cy2 += r.exZhLines.length * 20; }
              if (r.noteLines.length) {
                if (cy2 > ty + 10) cy2 += 6;
                const nh = r.noteLines.length * 20 + 10;
                c.fillStyle = '#FFFBEB'; c.fillRect(rx + 12, cy2, cols[2] - 24, nh);
                c.fillStyle = '#D69E2E'; c.fillRect(rx + 12, cy2, 4, nh);
                drawWrappedLines(c, r.noteLines, rx + 22, cy2 + 5, 20, fNote, '#451A03');
                cy2 += nh + 4;
              }
              if (r.confLines.length) {
                if (cy2 > ty + 10) cy2 += 4;
                drawWrappedLines(c, r.confLines, rx + 12, cy2, 18, fSub, '#6B21A8');
              }
              if (ri < rowsData.length - 1) {
                c.strokeStyle = '#E2E8F0'; c.beginPath(); c.moveTo(PAD_X, ty + r.rh); c.lineTo(PAD_X + CONTENT_W, ty + r.rh); c.stroke();
              }
              ty += r.rh;
            });
            c.restore();
            drawRoundedRect(c, PAD_X, y, CONTENT_W, totalH, 10); c.strokeStyle = '#CBD5E1'; c.lineWidth = 1.2; c.stroke();
          }
        });
      }
    });

    const vLabel = isAdv ? '教師進階詳解版' : '教師解析版';
    const metaSummary = `${isArchive ? archiveHeaderSummary : `共 ${quiz.length} 題`}｜正解分布：(A)${dist.A} (B)${dist.B} (C)${dist.C} (D)${dist.D}`;
    return { PAGE_W, PAD_X, CONTENT_W, blocks, title: `${title}（${vLabel}）`, metaSummary };
  }

  async function exportExamQuizImages(payload, layoutMode, showPreviewModal) {
    const layout = buildExamQuizCanvasBlocks(payload);
    const { pages, autoSplitForSafety } = partitionBlocksSafely(layout.blocks, layoutMode);

    lastGeneratedImages.forEach(img => URL.revokeObjectURL(img.url));
    lastGeneratedImages = [];
    const safeTitle = (layout.title || '高中學測英文考古題 單字題庫').replace(/[\\/:*?"<>|]/g, '_');
    const totalPages = pages.length;

    for (let i = 0; i < totalPages; i++) {
      const canvas = renderPageCanvas(layout, pages[i], i + 1, totalPages);
      const blob = await canvasToBlob(canvas);
      const url = URL.createObjectURL(blob);
      const previewSrc = isIOSDevice() ? canvas.toDataURL('image/png') : url;
      const suffix = totalPages > 1 ? `_P${String(i + 1).padStart(2, '0')}` : '';
      lastGeneratedImages.push({ filename: `${safeTitle}${suffix}.png`, blob, url, previewSrc, pageNo: i + 1, totalPages });
    }
    lastZipName = `${safeTitle}_共${totalPages}頁.zip`;

    await deliverGeneratedImages(layout.title, showPreviewModal, typeof autoSplitForSafety !== 'undefined' && autoSplitForSafety);
  }

  async function renderBlocksAndDownload(layout, layoutMode, showPreviewModal, fileBase) {
    const { pages, autoSplitForSafety } = partitionBlocksSafely(layout.blocks, layoutMode);

    lastGeneratedImages.forEach(img => URL.revokeObjectURL(img.url));
    lastGeneratedImages = [];
    const safeTitle = (fileBase || layout.title || '高中學測英文考古題 單字題庫').replace(/[\\/:*?"<>|]/g, '_');
    const totalPages = pages.length;

    for (let i = 0; i < totalPages; i++) {
      const canvas = renderPageCanvas(layout, pages[i], i + 1, totalPages);
      const blob = await canvasToBlob(canvas);
      const url = URL.createObjectURL(blob);
      const previewSrc = isIOSDevice() ? canvas.toDataURL('image/png') : url;
      const suffix = totalPages > 1 ? `_P${String(i + 1).padStart(2, '0')}` : '';
      lastGeneratedImages.push({ filename: `${safeTitle}${suffix}.png`, blob, url, previewSrc, pageNo: i + 1, totalPages });
    }
    lastZipName = `${safeTitle}_共${totalPages}頁.zip`;

    await deliverGeneratedImages(layout.title, showPreviewModal, typeof autoSplitForSafety !== 'undefined' && autoSplitForSafety);
  }

  function makeTextBoxBlock(ctx, PAD_X, CONTENT_W, titleTxt, bodyLines, opts = {}) {
    const fTitle = makeFont(16.5, 'bold');
    const fBody = opts.bodyFont || makeFont(15.5, 'normal');
    const lh = opts.lineHeight || 24;
    const titleH = titleTxt ? 30 : 0;
    const boxH = Math.ceil(16 + titleH + bodyLines.length * lh + 14);
    return {
      type: opts.type || 'box',
      height: boxH,
      gapAfter: opts.gapAfter !== undefined ? opts.gapAfter : 14,
      forcePageBreak: !!opts.forcePageBreak,
      draw(c, y) {
        drawRoundedRect(c, PAD_X, y, CONTENT_W, boxH, 10);
        c.fillStyle = opts.bg || '#FFFFFF';
        c.fill();
        c.strokeStyle = opts.border || '#CBD5E1';
        c.lineWidth = 1.2;
        c.stroke();
        if (opts.leftAccent) {
          c.fillStyle = opts.leftAccent;
          c.fillRect(PAD_X, y + 6, 5, boxH - 12);
        }
        let cy = y + 14;
        if (titleTxt) {
          c.font = fTitle; c.fillStyle = opts.titleColor || '#1B365D'; c.textBaseline = 'top';
          c.fillText(titleTxt, PAD_X + 20, cy, CONTENT_W - 40);
          cy += titleH;
        }
        drawWrappedLines(c, bodyLines, PAD_X + 20, cy, lh, fBody, opts.bodyColor || '#1F2937');
      }
    };
  }

  // =========================================================================
  // Tab 1: 單字查詢筆記籃 & 歷屆詞彙題練習籃 高清圖片匯出器（僅限詞彙題）
  // =========================================================================
  async function exportTab1Images(payload, layoutMode, showPreviewModal) {
    const { title, mode, items, questions, opts } = payload;
    const mCanvas = document.createElement('canvas');
    const ctx = mCanvas.getContext('2d');
    const PAGE_W = 1080, PAD_X = 44, CONTENT_W = PAGE_W - PAD_X * 2;
    const blocks = [];

    if (mode === 'wordlist') {
      (items || []).forEach((it, idx) => {
        const lines = [];
        if (it.zh) lines.push(...wrapMixedText(ctx, it.zh, CONTENT_W - 44, makeFont(16, 'bold')));
        if (opts && opts.showExample && it.exEn) {
          lines.push(...wrapMixedText(ctx, `例句：${it.exEn}${it.exZh ? '  ' + it.exZh : ''}`, CONTENT_W - 44, makeFont(14.5, 'normal')));
        }
        if (opts && opts.showNote && it.note) {
          lines.push(...wrapMixedText(ctx, `★ 用法補充：${it.note}`, CONTENT_W - 44, makeFont(14, 'normal')));
        }
        if (opts && opts.showExamHist && it.examTags && it.examTags.length) {
          lines.push(...wrapMixedText(ctx, `🔥 歷屆詞彙題考情：${it.examTags.join('；')}`, CONTENT_W - 44, makeFont(14, '600')));
        }
        const head = `${idx + 1}. ${it.word}${it.level ? ' [L' + it.level + ']' : ''}${it.pos ? '  ' + it.pos : ''}`;
        blocks.push(makeTextBoxBlock(ctx, PAD_X, CONTENT_W, head, lines, { leftAccent: '#1B365D', bodyFont: makeFont(14.5, 'normal'), lineHeight: 22 }));
      });
    } else {
      const isTeacher = mode === 'practiceTeacher';
      if (!isTeacher) {
        blocks.push({
          type: 'info', height: 50, gapAfter: 16,
          draw(c, y) {
            drawRoundedRect(c, PAD_X, y, CONTENT_W, 46, 8);
            c.fillStyle = '#F0F4F9'; c.fill(); c.strokeStyle = '#D5DFEB'; c.stroke();
            c.font = makeFont(16.5, 'bold'); c.fillStyle = '#1F2937'; c.textBaseline = 'middle'; c.textAlign = 'center';
            c.fillText('班級：____________　　姓名：____________　　座號：______　　得分：________', PAGE_W / 2, y + 23);
            c.textAlign = 'left'; c.textBaseline = 'top';
          }
        });
      }
      (questions || []).forEach((q, idx) => {
        const lines = [];
        const stemText = q.stem || q.questionStem || '';
        lines.push(...wrapMixedText(ctx, stemText, CONTENT_W - 44, makeFont(15.2, 'normal')));

        if (q.optionsLine) {
          lines.push(' ');
          for (const ol of String(q.optionsLine).split(/\n+/).filter(Boolean)) {
            lines.push(...wrapMixedText(ctx, ol, CONTENT_W - 44, makeFont(14.5, '600')));
          }
        }
        if (isTeacher) {
          lines.push(' ');
          const ansHdr = `正解：(${q.origOpt || '?'}) ${q.origWord || ''} ${q.meaning ? '— ' + q.meaning : ''}`;
          lines.push(...wrapMixedText(ctx, ansHdr, CONTENT_W - 44, makeFont(14.5, 'bold')));
          if (q.questionZh) lines.push(...wrapMixedText(ctx, `題目中譯：${q.questionZh}`, CONTENT_W - 44, makeFont(13.8, 'normal')));
          if (q.questionGrammarNote) lines.push(...wrapMixedText(ctx, `📐 題幹句構：${q.questionGrammarNote}`, CONTENT_W - 44, makeFont(13.6, 'normal')));
          if (q.extraNote) lines.push(...wrapMixedText(ctx, `★ 重點：${q.extraNote}`, CONTENT_W - 44, makeFont(13.6, 'normal')));
        }
        const head = `第 ${idx + 1} 題｜[${q.yearChip || ''} 第${q.qno || ''}題・詞彙題]`;
        blocks.push(makeTextBoxBlock(ctx, PAD_X, CONTENT_W, head, lines, { leftAccent: isTeacher ? '#1B6B46' : '#1B365D', bodyFont: makeFont(14.5, 'normal'), lineHeight: 22 }));
      });
    }

    const finalTitle = title || '高中學測英文考古題 單字題庫';
    const meta = mode === 'wordlist'
      ? `Level 1–6 單字筆記・共 ${(items || []).length} 字詞`
      : `歷屆單字選擇題練習・共 ${(questions || []).length} 題`;
    const layout = { PAGE_W, PAD_X, CONTENT_W, blocks, title: finalTitle, metaSummary: meta };
    await renderBlocksAndDownload(layout, layoutMode, showPreviewModal, finalTitle);
  }

  window.AppCore.ImageExporter = {
    exportTab1Images,
    exportExamQuizImages,
    closeModal() {
      const backdrop = document.getElementById('imgModalBackdrop');
      if (backdrop) backdrop.classList.remove('open');
    }
  };
})();
