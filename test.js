const { computeSaliency, buildIntegralImage, rectSum, saliencyCentroid, rgbToLab, isSkinHSV } = require('./saliency');
const { PLATFORMS, scoreComposition, optimizeCrop, optimizeAllCrops, thirdsPoints, goldenPoints, PHI } = require('./composition');

let passed = 0, failed = 0;

function assert(cond, msg) {
  if (cond) { passed++; }
  else { failed++; console.error('FAIL:', msg); }
}

function approx(a, b, tol) { return Math.abs(a - b) <= (tol || 0.01); }

function makeImageData(w, h, fillFn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fillFn(x, y);
      const i = (y * w + x) * 4;
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
    }
  }
  return { data, width: w, height: h };
}

// --- Sobel / sRGB ---

assert(
  [-1, 0, 1, -2, 0, 2, -1, 0, 1].reduce((a, b) => a + b, 0) === 0,
  'Sobel X kernel sums to zero'
);

assert(
  [-1, -2, -1, 0, 0, 0, 1, 2, 1].reduce((a, b) => a + b, 0) === 0,
  'Sobel Y kernel sums to zero'
);

// --- Lab conversion ---

const labWhite = rgbToLab(255, 255, 255);
assert(approx(labWhite[0], 100, 1), 'White L* ≈ 100, got ' + labWhite[0]);

const labBlack = rgbToLab(0, 0, 0);
assert(approx(labBlack[0], 0, 1), 'Black L* ≈ 0, got ' + labBlack[0]);

const labMidGray = rgbToLab(119, 119, 119);
assert(labMidGray[0] > 40 && labMidGray[0] < 60, 'Mid-gray L* between 40-60, got ' + labMidGray[0]);

const labRed = rgbToLab(255, 0, 0);
assert(labRed[1] > 50, 'Red has positive a*, got ' + labRed[1]);

// --- Skin detection ---

assert(isSkinHSV(200, 150, 120) === true, 'Light skin tone detected');
assert(isSkinHSV(140, 90, 60) === true, 'Medium skin tone detected');
assert(isSkinHSV(0, 0, 255) === false, 'Blue is not skin');
assert(isSkinHSV(0, 255, 0) === false, 'Green is not skin');
assert(isSkinHSV(255, 255, 255) === false, 'White is not skin');

// --- Saliency map basic properties ---

const uniformImg = makeImageData(50, 50, () => [128, 128, 128]);
const uniformSal = computeSaliency(uniformImg, 50, 50);
assert(uniformSal.length === 2500, 'Saliency map has correct length');
let uniformMax = 0;
for (let i = 0; i < uniformSal.length; i++) uniformMax = Math.max(uniformMax, uniformSal[i]);
assert(uniformMax <= 1.0, 'Saliency values normalized to [0,1]');

// Bright spot in center should have higher saliency than edges
const spotImg = makeImageData(100, 100, (x, y) => {
  const dx = x - 50, dy = y - 50;
  return dx * dx + dy * dy < 100 ? [255, 0, 0] : [30, 30, 30];
});
const spotSal = computeSaliency(spotImg, 100, 100);
const centerVal = spotSal[50 * 100 + 50];
const cornerVal = spotSal[0];
assert(centerVal > cornerVal, 'Center bright spot more salient than dark corner');

// --- Saliency centroid ---

const centroid = saliencyCentroid(spotSal, 100, 100);
assert(centroid.x > 35 && centroid.x < 65, 'Centroid X near center for center-spot image, got ' + centroid.x);
assert(centroid.y > 35 && centroid.y < 65, 'Centroid Y near center for center-spot image, got ' + centroid.y);

// Asymmetric: bright region in top-left
const tlImg = makeImageData(100, 100, (x, y) => x < 30 && y < 30 ? [255, 255, 0] : [20, 20, 20]);
const tlSal = computeSaliency(tlImg, 100, 100);
const tlCentroid = saliencyCentroid(tlSal, 100, 100);
assert(tlCentroid.x < 50, 'Centroid X shifts left for top-left bright region, got ' + tlCentroid.x);
assert(tlCentroid.y < 50, 'Centroid Y shifts up for top-left bright region, got ' + tlCentroid.y);

// --- Integral image ---

const simple = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
const integral = buildIntegralImage(simple, 3, 3);
const totalSum = rectSum(integral, 4, 0, 0, 2, 2);
assert(totalSum === 45, 'Full 3x3 integral sum = 45, got ' + totalSum);

const topLeft = rectSum(integral, 4, 0, 0, 0, 0);
assert(topLeft === 1, 'Single element integral sum = 1, got ' + topLeft);

const bottomRight = rectSum(integral, 4, 2, 2, 2, 2);
assert(bottomRight === 9, 'Bottom-right element = 9, got ' + bottomRight);

const topRow = rectSum(integral, 4, 0, 0, 2, 0);
assert(topRow === 6, 'Top row sum = 6, got ' + topRow);

// --- Composition scoring ---

const thirdsPts = thirdsPoints(300, 300);
assert(thirdsPts.length === 4, 'Rule of thirds gives 4 intersection points');
assert(thirdsPts[0].x === 100 && thirdsPts[0].y === 100, 'First thirds point at 1/3, 1/3');

const goldenPts = goldenPoints(300, 300);
assert(goldenPts.length === 4, 'Golden ratio gives 4 points');
assert(goldenPts[0].x > 180 && goldenPts[0].x < 190, 'Golden point near 61.8% of width');

const scoreCenter = scoreComposition(150, 150, 300, 300);
const scoreThirds = scoreComposition(100, 100, 300, 300);
assert(scoreThirds > scoreCenter, 'Thirds point scores higher than dead center: ' + scoreThirds + ' vs ' + scoreCenter);

const scoreCorner = scoreComposition(0, 0, 300, 300);
assert(scoreThirds > scoreCorner, 'Thirds point scores higher than corner: ' + scoreThirds + ' vs ' + scoreCorner);

assert(scoreComposition(100, 100, 300, 300) >= 0 && scoreComposition(100, 100, 300, 300) <= 100,
  'Composition score in [0, 100]');

// --- PHI ---
assert(approx(PHI, 1.618, 0.001), 'PHI ≈ 1.618');

// --- Platform definitions ---
assert(PLATFORMS.length === 8, '8 platform definitions');
assert(PLATFORMS[0].name === 'Instagram Square', 'First platform is Instagram Square');
assert(PLATFORMS[0].ratio === 1, 'Instagram Square ratio is 1:1');

const ytPlatform = PLATFORMS.find(p => p.name === 'YouTube Thumbnail');
assert(approx(ytPlatform.ratio, 16 / 9, 0.001), 'YouTube ratio = 16:9');

// --- Crop optimization ---

// Bright spot in top-left: crop should gravitate there
const tlSalForCrop = computeSaliency(tlImg, 100, 100);
const tlIntegral = buildIntegralImage(tlSalForCrop, 100, 100);
const squareCrop = optimizeCrop(tlSalForCrop, 100, 100, 1, tlIntegral);

assert(squareCrop.x < 30, 'Square crop X starts near bright region, got ' + squareCrop.x);
assert(squareCrop.y < 30, 'Square crop Y starts near bright region, got ' + squareCrop.y);
assert(squareCrop.w === squareCrop.h, 'Square crop is actually square');

// Wide crop on tall image
const wideCrop = optimizeCrop(tlSalForCrop, 100, 100, 3, tlIntegral);
assert(approx(wideCrop.w / wideCrop.h, 3, 0.1), 'Wide crop respects 3:1 ratio');

// Tall crop
const tallCrop = optimizeCrop(tlSalForCrop, 100, 100, 9 / 16, tlIntegral);
assert(tallCrop.h > tallCrop.w, 'Tall crop is taller than wide');
assert(approx(tallCrop.w / tallCrop.h, 9 / 16, 0.05), '9:16 crop respects ratio');

// --- Full pipeline ---
const allCrops = optimizeAllCrops(spotSal, 100, 100);
assert(allCrops.length === 8, 'optimizeAllCrops returns 8 results');
assert(allCrops.every(c => c.score >= 0 && c.score <= 100), 'All scores in [0,100]');
assert(allCrops.every(c => c.crop.w > 0 && c.crop.h > 0), 'All crops have positive dimensions');
assert(allCrops.every(c => c.crop.x >= 0 && c.crop.y >= 0), 'All crops have non-negative origin');
assert(allCrops.every(c => c.crop.x + c.crop.w <= 100 && c.crop.y + c.crop.h <= 100), 'All crops within image bounds');

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
