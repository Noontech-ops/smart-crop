(function () {
  'use strict';

  const ANALYSIS_MAX = 800;
  let sourceImage = null;
  let saliencyMap = null;
  let analysisW = 0, analysisH = 0;
  let cropResults = [];
  let showHeatmap = false;
  let showThirds = false;
  let showSpiral = false;

  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');
  const previewSection = document.getElementById('preview-section');
  const cropsSection = document.getElementById('crops-section');
  const previewCanvas = document.getElementById('preview-canvas');
  const overlayCanvas = document.getElementById('overlay-canvas');
  const cropsGrid = document.getElementById('crops-grid');
  const btnHeatmap = document.getElementById('btn-heatmap');
  const btnThirds = document.getElementById('btn-thirds');
  const btnSpiral = document.getElementById('btn-spiral');
  const btnNewImage = document.getElementById('btn-new-image');
  const btnDownloadAll = document.getElementById('btn-download-all');
  const actionsDiv = document.getElementById('actions');

  dropZone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', e => { if (e.target.files[0]) loadImage(e.target.files[0]); });

  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) loadImage(file);
  });

  btnHeatmap.addEventListener('click', () => { showHeatmap = !showHeatmap; btnHeatmap.classList.toggle('active'); renderOverlay(); });
  btnThirds.addEventListener('click', () => { showThirds = !showThirds; btnThirds.classList.toggle('active'); renderOverlay(); });
  btnSpiral.addEventListener('click', () => { showSpiral = !showSpiral; btnSpiral.classList.toggle('active'); renderOverlay(); });
  btnNewImage.addEventListener('click', reset);
  btnDownloadAll.addEventListener('click', downloadAll);

  function loadImage(file) {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        sourceImage = img;
        processImage();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function processImage() {
    const scale = Math.min(1, ANALYSIS_MAX / Math.max(sourceImage.width, sourceImage.height));
    analysisW = Math.round(sourceImage.width * scale);
    analysisH = Math.round(sourceImage.height * scale);

    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = analysisW;
    tmpCanvas.height = analysisH;
    const tmpCtx = tmpCanvas.getContext('2d');
    tmpCtx.drawImage(sourceImage, 0, 0, analysisW, analysisH);
    const imageData = tmpCtx.getImageData(0, 0, analysisW, analysisH);

    saliencyMap = Saliency.computeSaliency(imageData, analysisW, analysisH);
    cropResults = Composition.optimizeAllCrops(saliencyMap, analysisW, analysisH);

    renderPreview();
    renderOverlay();
    renderCrops();

    dropZone.classList.add('hidden');
    previewSection.classList.remove('hidden');
    cropsSection.classList.remove('hidden');
    actionsDiv.classList.remove('hidden');
  }

  function renderPreview() {
    const displayW = Math.min(analysisW, 700);
    const displayScale = displayW / analysisW;
    const displayH = Math.round(analysisH * displayScale);

    previewCanvas.width = displayW;
    previewCanvas.height = displayH;
    overlayCanvas.width = displayW;
    overlayCanvas.height = displayH;
    overlayCanvas.style.width = displayW + 'px';
    overlayCanvas.style.height = displayH + 'px';

    const ctx = previewCanvas.getContext('2d');
    ctx.drawImage(sourceImage, 0, 0, displayW, displayH);
  }

  function renderOverlay() {
    if (!saliencyMap) return;
    const ctx = overlayCanvas.getContext('2d');
    const w = overlayCanvas.width, h = overlayCanvas.height;
    ctx.clearRect(0, 0, w, h);

    if (showHeatmap) {
      const heatData = Saliency.renderHeatmap(saliencyMap, analysisW, analysisH);
      const tmpCanvas = document.createElement('canvas');
      tmpCanvas.width = analysisW;
      tmpCanvas.height = analysisH;
      tmpCanvas.getContext('2d').putImageData(heatData, 0, 0);
      ctx.drawImage(tmpCanvas, 0, 0, w, h);
    }

    if (showThirds) Composition.drawThirdsGrid(ctx, w, h);
    if (showSpiral) Composition.drawGoldenSpiral(ctx, w, h);
  }

  function renderCrops() {
    cropsGrid.innerHTML = '';
    cropResults.forEach((result, index) => {
      const card = document.createElement('div');
      card.className = 'crop-card';

      const canvas = document.createElement('canvas');
      const maxDisplay = 220;
      let dw, dh;
      if (result.crop.w / result.crop.h >= 1) {
        dw = maxDisplay;
        dh = Math.round(maxDisplay / (result.crop.w / result.crop.h));
      } else {
        dh = Math.min(maxDisplay, 160);
        dw = Math.round(dh * (result.crop.w / result.crop.h));
      }
      canvas.width = dw;
      canvas.height = dh;

      const ctx = canvas.getContext('2d');
      const sx = result.crop.x / analysisW * sourceImage.width;
      const sy = result.crop.y / analysisH * sourceImage.height;
      const sw = result.crop.w / analysisW * sourceImage.width;
      const sh = result.crop.h / analysisH * sourceImage.height;
      ctx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, dw, dh);

      const info = document.createElement('div');
      info.className = 'crop-info';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'crop-name';
      nameSpan.textContent = result.name;

      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'crop-score ' + (result.score >= 70 ? 'score-high' : result.score >= 40 ? 'score-mid' : 'score-low');
      scoreSpan.textContent = result.score + '/100';

      info.appendChild(nameSpan);
      info.appendChild(scoreSpan);

      const ratioDiv = document.createElement('div');
      ratioDiv.style.cssText = 'padding: 0 12px 8px; display: flex; justify-content: space-between; align-items: center;';

      const ratioSpan = document.createElement('span');
      ratioSpan.className = 'crop-ratio';
      const r = result.ratio;
      ratioSpan.textContent = r >= 1 ? Math.round(r * 100) / 100 + ':1' : '1:' + Math.round(100 / r) / 100;

      const dlBtn = document.createElement('button');
      dlBtn.className = 'btn-secondary';
      dlBtn.style.cssText = 'padding: 2px 8px; font-size: 0.72rem; border-radius: 4px; cursor: pointer; background: var(--surface-alt); border: 1px solid var(--border); color: var(--muted);';
      dlBtn.textContent = 'Save';
      dlBtn.addEventListener('click', e => { e.stopPropagation(); downloadCrop(index); });

      ratioDiv.appendChild(ratioSpan);
      ratioDiv.appendChild(dlBtn);

      card.appendChild(canvas);
      card.appendChild(info);
      card.appendChild(ratioDiv);

      setupDrag(card, index, canvas);
      cropsGrid.appendChild(card);
    });
  }

  function setupDrag(card, index, canvas) {
    let dragging = false, startX, startY;
    const result = cropResults[index];
    const rangeX = analysisW - result.crop.w;
    const rangeY = analysisH - result.crop.h;

    card.addEventListener('mousedown', e => { dragging = true; startX = e.clientX; startY = e.clientY; card.style.cursor = 'grabbing'; });
    document.addEventListener('mousemove', e => {
      if (!dragging) return;
      const dx = (e.clientX - startX) * (analysisW / canvas.width) * -1;
      const dy = (e.clientY - startY) * (analysisH / canvas.height) * -1;
      result.crop.x = Math.max(0, Math.min(rangeX, result.crop.x + dx));
      result.crop.y = Math.max(0, Math.min(rangeY, result.crop.y + dy));
      startX = e.clientX;
      startY = e.clientY;
      updateCropCard(index, canvas);
    });
    document.addEventListener('mouseup', () => { if (dragging) { dragging = false; card.style.cursor = 'grab'; } });
  }

  function updateCropCard(index, canvas) {
    const result = cropResults[index];
    const ctx = canvas.getContext('2d');
    const sx = result.crop.x / analysisW * sourceImage.width;
    const sy = result.crop.y / analysisH * sourceImage.height;
    const sw = result.crop.w / analysisW * sourceImage.width;
    const sh = result.crop.h / analysisH * sourceImage.height;
    ctx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    const centroid = Saliency.saliencyCentroid(saliencyMap, analysisW, analysisH);
    const relCx = Math.max(0, Math.min(result.crop.w, centroid.x - result.crop.x));
    const relCy = Math.max(0, Math.min(result.crop.h, centroid.y - result.crop.y));
    result.score = Composition.scoreComposition(relCx, relCy, result.crop.w, result.crop.h);

    const scoreEl = canvas.parentElement.querySelector('.crop-score');
    scoreEl.textContent = result.score + '/100';
    scoreEl.className = 'crop-score ' + (result.score >= 70 ? 'score-high' : result.score >= 40 ? 'score-mid' : 'score-low');
  }

  function downloadCrop(index) {
    const result = cropResults[index];
    const c = document.createElement('canvas');
    const sx = result.crop.x / analysisW * sourceImage.width;
    const sy = result.crop.y / analysisH * sourceImage.height;
    const sw = result.crop.w / analysisW * sourceImage.width;
    const sh = result.crop.h / analysisH * sourceImage.height;
    c.width = Math.round(sw);
    c.height = Math.round(sh);
    c.getContext('2d').drawImage(sourceImage, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = result.name.toLowerCase().replace(/\s+/g, '-') + '.png';
    a.click();
  }

  async function downloadAll() {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
    document.head.appendChild(script);
    await new Promise(r => { script.onload = r; });

    const zip = new JSZip();
    cropResults.forEach(result => {
      const c = document.createElement('canvas');
      const sx = result.crop.x / analysisW * sourceImage.width;
      const sy = result.crop.y / analysisH * sourceImage.height;
      const sw = result.crop.w / analysisW * sourceImage.width;
      const sh = result.crop.h / analysisH * sourceImage.height;
      c.width = Math.round(sw);
      c.height = Math.round(sh);
      c.getContext('2d').drawImage(sourceImage, sx, sy, sw, sh, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/png').split(',')[1];
      zip.file(result.name.toLowerCase().replace(/\s+/g, '-') + '.png', data, { base64: true });
    });

    const blob = await zip.generateAsync({ type: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'smart-crop-all.zip';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function reset() {
    sourceImage = null;
    saliencyMap = null;
    cropResults = [];
    showHeatmap = false;
    showThirds = false;
    showSpiral = false;
    btnHeatmap.classList.remove('active');
    btnThirds.classList.remove('active');
    btnSpiral.classList.remove('active');
    fileInput.value = '';
    dropZone.classList.remove('hidden');
    previewSection.classList.add('hidden');
    cropsSection.classList.add('hidden');
    actionsDiv.classList.add('hidden');
    cropsGrid.innerHTML = '';
  }
})();
