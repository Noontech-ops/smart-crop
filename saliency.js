(function () {
  'use strict';

  const SOBEL_X = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
  const SOBEL_Y = [-1, -2, -1, 0, 0, 0, 1, 2, 1];

  function rgbToLab(r, g, b) {
    let lr = r / 255, lg = g / 255, lb = b / 255;
    lr = lr > 0.04045 ? Math.pow((lr + 0.055) / 1.055, 2.4) : lr / 12.92;
    lg = lg > 0.04045 ? Math.pow((lg + 0.055) / 1.055, 2.4) : lg / 12.92;
    lb = lb > 0.04045 ? Math.pow((lb + 0.055) / 1.055, 2.4) : lb / 12.92;
    let x = (lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375) / 0.95047;
    let y = lr * 0.2126729 + lg * 0.7151522 + lb * 0.0721750;
    let z = (lr * 0.0193339 + lg * 0.1191920 + lb * 0.9503041) / 1.08883;
    const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    x = f(x); y = f(y); z = f(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }

  function isSkinHSV(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const d = max - min;
    const v = max / 255;
    const s = max === 0 ? 0 : d / max;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return h >= 0 && h <= 50 && s >= 0.15 && s <= 0.75 && v >= 0.2 && v <= 0.95;
  }

  function computeSaliency(imageData, width, height) {
    const pixels = imageData.data;
    const len = width * height;
    const gray = new Float32Array(len);
    const labL = new Float32Array(len);
    const labA = new Float32Array(len);
    const labB = new Float32Array(len);
    const skin = new Uint8Array(len);

    let meanL = 0, meanA = 0, meanB = 0;

    for (let i = 0; i < len; i++) {
      const off = i * 4;
      const r = pixels[off], g = pixels[off + 1], b = pixels[off + 2];
      gray[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const lab = rgbToLab(r, g, b);
      labL[i] = lab[0]; labA[i] = lab[1]; labB[i] = lab[2];
      meanL += lab[0]; meanA += lab[1]; meanB += lab[2];
      skin[i] = isSkinHSV(r, g, b) ? 1 : 0;
    }

    meanL /= len; meanA /= len; meanB /= len;

    const edgeMap = new Float32Array(len);
    const colorMap = new Float32Array(len);
    const skinMap = new Float32Array(len);

    let maxEdge = 0, maxColor = 0;

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        let gx = 0, gy = 0, ki = 0;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            const val = gray[(y + ky) * width + (x + kx)];
            gx += val * SOBEL_X[ki];
            gy += val * SOBEL_Y[ki];
            ki++;
          }
        }
        const mag = Math.sqrt(gx * gx + gy * gy);
        const idx = y * width + x;
        edgeMap[idx] = mag;
        if (mag > maxEdge) maxEdge = mag;

        const dL = labL[idx] - meanL;
        const dA = labA[idx] - meanA;
        const dB = labB[idx] - meanB;
        const cd = Math.sqrt(dL * dL + dA * dA + dB * dB);
        colorMap[idx] = cd;
        if (cd > maxColor) maxColor = cd;
      }
    }

    // Skin region dilation (5x5 box)
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        let count = 0;
        for (let ky = -2; ky <= 2; ky++) {
          for (let kx = -2; kx <= 2; kx++) {
            count += skin[(y + ky) * width + (x + kx)];
          }
        }
        skinMap[y * width + x] = count >= 8 ? 1.0 : 0.0;
      }
    }

    const saliency = new Float32Array(len);
    const cx = width / 2, cy = height / 2;
    const sigmaX = width * 0.4, sigmaY = height * 0.4;
    let maxSal = 0;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const edge = maxEdge > 0 ? edgeMap[idx] / maxEdge : 0;
        const color = maxColor > 0 ? colorMap[idx] / maxColor : 0;
        const dx = (x - cx) / sigmaX, dy = (y - cy) / sigmaY;
        const center = Math.exp(-0.5 * (dx * dx + dy * dy));
        const skinBoost = skinMap[idx] * 0.3;

        const val = 0.35 * edge + 0.30 * color + 0.20 * center + 0.15 * skinBoost;
        saliency[idx] = val;
        if (val > maxSal) maxSal = val;
      }
    }

    if (maxSal > 0) {
      for (let i = 0; i < len; i++) saliency[i] /= maxSal;
    }

    return saliency;
  }

  function buildIntegralImage(saliency, width, height) {
    const integral = new Float64Array((width + 1) * (height + 1));
    const stride = width + 1;
    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      for (let x = 0; x < width; x++) {
        rowSum += saliency[y * width + x];
        integral[(y + 1) * stride + (x + 1)] = rowSum + integral[y * stride + (x + 1)];
      }
    }
    return integral;
  }

  function rectSum(integral, stride, x1, y1, x2, y2) {
    return integral[(y2 + 1) * stride + (x2 + 1)]
      - integral[y1 * stride + (x2 + 1)]
      - integral[(y2 + 1) * stride + x1]
      + integral[y1 * stride + x1];
  }

  function saliencyCentroid(saliency, width, height) {
    let totalW = 0, wx = 0, wy = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const w = saliency[y * width + x];
        wx += x * w;
        wy += y * w;
        totalW += w;
      }
    }
    if (totalW === 0) return { x: width / 2, y: height / 2 };
    return { x: wx / totalW, y: wy / totalW };
  }

  function renderHeatmap(saliency, width, height) {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const v = saliency[i];
      let r, g, b;
      if (v < 0.25) { r = 0; g = 0; b = Math.round(v * 4 * 200); }
      else if (v < 0.5) { const t = (v - 0.25) * 4; r = 0; g = Math.round(t * 255); b = Math.round((1 - t) * 200); }
      else if (v < 0.75) { const t = (v - 0.5) * 4; r = Math.round(t * 255); g = 255; b = 0; }
      else { const t = (v - 0.75) * 4; r = 255; g = Math.round((1 - t) * 255); b = 0; }
      out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = 160;
    }
    return new ImageData(out, width, height);
  }

  if (typeof window !== 'undefined') {
    window.Saliency = { computeSaliency, buildIntegralImage, rectSum, saliencyCentroid, renderHeatmap, rgbToLab, isSkinHSV };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { computeSaliency, buildIntegralImage, rectSum, saliencyCentroid, renderHeatmap, rgbToLab, isSkinHSV };
  }
})();
