(function () {
  'use strict';

  const PHI = (1 + Math.sqrt(5)) / 2;
  const PHI_INV = 1 / PHI;

  const PLATFORMS = [
    { name: 'Instagram Square', ratio: 1 / 1, icon: '◻' },
    { name: 'Instagram Portrait', ratio: 4 / 5, icon: '▯' },
    { name: 'Instagram Story', ratio: 9 / 16, icon: '📱' },
    { name: 'YouTube Thumbnail', ratio: 16 / 9, icon: '▶' },
    { name: 'Twitter Header', ratio: 3 / 1, icon: '🐦' },
    { name: 'LinkedIn Banner', ratio: 4 / 1, icon: '💼' },
    { name: 'Facebook Cover', ratio: 205 / 78, icon: 'f' },
    { name: 'Open Graph', ratio: 1.91 / 1, icon: '🔗' },
  ];

  function thirdsPoints(w, h) {
    const pts = [];
    for (let i = 1; i <= 2; i++) {
      for (let j = 1; j <= 2; j++) {
        pts.push({ x: (i / 3) * w, y: (j / 3) * h });
      }
    }
    return pts;
  }

  function goldenPoints(w, h) {
    return [
      { x: w * PHI_INV, y: h * PHI_INV },
      { x: w * (1 - PHI_INV), y: h * PHI_INV },
      { x: w * PHI_INV, y: h * (1 - PHI_INV) },
      { x: w * (1 - PHI_INV), y: h * (1 - PHI_INV) },
    ];
  }

  function diagonalPoints(w, h) {
    return [
      { x: w * 0.333, y: h * 0.333 },
      { x: w * 0.667, y: h * 0.333 },
      { x: w * 0.333, y: h * 0.667 },
      { x: w * 0.667, y: h * 0.667 },
      { x: w * 0.5, y: h * 0.5 },
    ];
  }

  function minDistToPoints(px, py, points) {
    let min = Infinity;
    for (const p of points) {
      const dx = px - p.x, dy = py - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < min) min = d;
    }
    return min;
  }

  function scoreComposition(centroidX, centroidY, cropW, cropH) {
    const maxDist = Math.sqrt(cropW * cropW + cropH * cropH) / 2;

    const thirds = thirdsPoints(cropW, cropH);
    const golden = goldenPoints(cropW, cropH);
    const diag = diagonalPoints(cropW, cropH);

    const dThirds = minDistToPoints(centroidX, centroidY, thirds);
    const dGolden = minDistToPoints(centroidX, centroidY, golden);
    const dDiag = minDistToPoints(centroidX, centroidY, diag);

    const sThirds = Math.max(0, 1 - dThirds / maxDist);
    const sGolden = Math.max(0, 1 - dGolden / maxDist);
    const sDiag = Math.max(0, 1 - dDiag / maxDist);

    const raw = 0.45 * sThirds + 0.35 * sGolden + 0.20 * sDiag;
    return Math.round(Math.min(100, raw * 100));
  }

  function optimizeCrop(saliency, imgW, imgH, aspectRatio, integral, centroid) {
    const { rectSum } = typeof window !== 'undefined' ? window.Saliency : require('./saliency');
    const stride = imgW + 1;

    let cropW, cropH;
    if (aspectRatio >= 1) {
      cropW = imgW;
      cropH = Math.round(imgW / aspectRatio);
      if (cropH > imgH) { cropH = imgH; cropW = Math.round(imgH * aspectRatio); }
    } else {
      cropH = imgH;
      cropW = Math.round(imgH * aspectRatio);
      if (cropW > imgW) { cropW = imgW; cropH = Math.round(imgW / aspectRatio); }
    }

    cropW = Math.min(cropW, imgW);
    cropH = Math.min(cropH, imgH);

    const rangeX = imgW - cropW;
    const rangeY = imgH - cropH;

    // Coarse pass: 12x12 grid
    const coarseN = 12;
    let bestX = 0, bestY = 0, bestScore = -1;

    for (let gy = 0; gy <= coarseN; gy++) {
      for (let gx = 0; gx <= coarseN; gx++) {
        const x = Math.round((gx / coarseN) * rangeX);
        const y = Math.round((gy / coarseN) * rangeY);
        const s = rectSum(integral, stride, x, y, x + cropW - 1, y + cropH - 1);
        if (s > bestScore) { bestScore = s; bestX = x; bestY = y; }
      }
    }

    // Fine pass: refine around best coarse position
    const stepX = Math.max(1, Math.round(rangeX / coarseN / 2));
    const stepY = Math.max(1, Math.round(rangeY / coarseN / 2));

    for (let dy = -stepY * 3; dy <= stepY * 3; dy += Math.max(1, Math.round(stepY / 3))) {
      for (let dx = -stepX * 3; dx <= stepX * 3; dx += Math.max(1, Math.round(stepX / 3))) {
        const x = Math.max(0, Math.min(rangeX, bestX + dx));
        const y = Math.max(0, Math.min(rangeY, bestY + dy));
        const s = rectSum(integral, stride, x, y, x + cropW - 1, y + cropH - 1);
        if (s > bestScore) { bestScore = s; bestX = x; bestY = y; }
      }
    }

    // Centroid bias: blend toward centering the crop on the saliency centroid
    if (centroid) {
      const centroidX = Math.max(0, Math.min(rangeX, Math.round(centroid.x - cropW / 2)));
      const centroidY = Math.max(0, Math.min(rangeY, Math.round(centroid.y - cropH / 2)));
      const blendW = 0.6;
      const blendedX = Math.max(0, Math.min(rangeX, Math.round(bestX * (1 - blendW) + centroidX * blendW)));
      const blendedY = Math.max(0, Math.min(rangeY, Math.round(bestY * (1 - blendW) + centroidY * blendW)));

      // Final fine search around blended position
      bestX = blendedX;
      bestY = blendedY;
      bestScore = rectSum(integral, stride, bestX, bestY, bestX + cropW - 1, bestY + cropH - 1);
      const fineStep = Math.max(1, Math.round(Math.max(rangeX, rangeY) / 24));
      for (let dy = -fineStep * 3; dy <= fineStep * 3; dy += Math.max(1, Math.round(fineStep / 2))) {
        for (let dx = -fineStep * 3; dx <= fineStep * 3; dx += Math.max(1, Math.round(fineStep / 2))) {
          const x = Math.max(0, Math.min(rangeX, blendedX + dx));
          const y = Math.max(0, Math.min(rangeY, blendedY + dy));
          const s = rectSum(integral, stride, x, y, x + cropW - 1, y + cropH - 1);
          if (s > bestScore) { bestScore = s; bestX = x; bestY = y; }
        }
      }
    }

    return { x: bestX, y: bestY, w: cropW, h: cropH, saliencySum: bestScore };
  }

  function optimizeAllCrops(saliency, imgW, imgH) {
    const { buildIntegralImage, saliencyCentroid } = typeof window !== 'undefined' ? window.Saliency : require('./saliency');
    const integral = buildIntegralImage(saliency, imgW, imgH);
    const centroid = saliencyCentroid(saliency, imgW, imgH);

    return PLATFORMS.map(platform => {
      const crop = optimizeCrop(saliency, imgW, imgH, platform.ratio, integral, centroid);
      const relCx = centroid.x - crop.x;
      const relCy = centroid.y - crop.y;
      const clampedCx = Math.max(0, Math.min(crop.w, relCx));
      const clampedCy = Math.max(0, Math.min(crop.h, relCy));
      const score = scoreComposition(clampedCx, clampedCy, crop.w, crop.h);
      return { ...platform, crop, score };
    });
  }

  function drawThirdsGrid(ctx, w, h) {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 4]);
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(w * i / 3, 0); ctx.lineTo(w * i / 3, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, h * i / 3); ctx.lineTo(w, h * i / 3); ctx.stroke();
    }
    ctx.setLineDash([]);
    const pts = thirdsPoints(w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const p of pts) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawGoldenSpiral(ctx, w, h) {
    ctx.strokeStyle = 'rgba(255, 215, 0, 0.6)';
    ctx.lineWidth = 1.5;
    let x = 0, y = 0, bw = w, bh = h;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const dir = i % 4;
      let cx, cy, startAngle;
      if (dir === 0) {
        const nw = bw * PHI_INV;
        cx = x + nw; cy = y + bh;
        startAngle = -Math.PI / 2;
        ctx.arc(cx, cy, bh, startAngle, startAngle - Math.PI / 2, true);
        x += nw; bw -= nw;
      } else if (dir === 1) {
        const nh = bh * PHI_INV;
        cx = x; cy = y + nh;
        startAngle = 0;
        ctx.arc(cx, cy, bw, startAngle, startAngle - Math.PI / 2, true);
        y += nh; bh -= nh;
      } else if (dir === 2) {
        const nw = bw * PHI_INV;
        cx = x + bw - nw; cy = y;
        startAngle = Math.PI / 2;
        ctx.arc(cx, cy, bh, startAngle, startAngle - Math.PI / 2, true);
        bw -= nw;
      } else {
        const nh = bh * PHI_INV;
        cx = x + bw; cy = y + bh - nh;
        startAngle = Math.PI;
        ctx.arc(cx, cy, bw, startAngle, startAngle - Math.PI / 2, true);
        bh -= nh;
      }
    }
    ctx.stroke();
  }

  if (typeof window !== 'undefined') {
    window.Composition = { PLATFORMS, scoreComposition, optimizeCrop, optimizeAllCrops, drawThirdsGrid, drawGoldenSpiral, thirdsPoints, goldenPoints, PHI };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { PLATFORMS, scoreComposition, optimizeCrop, optimizeAllCrops, drawThirdsGrid, drawGoldenSpiral, thirdsPoints, goldenPoints, PHI };
  }
})();
