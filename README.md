# Smart Crop

Drop a photo, get optimally-framed crops for 8 social platforms — Instagram, YouTube, Twitter, LinkedIn, Facebook, Open Graph. Finds where the eye goes, then positions every crop to maximize visual impact.

## How it works

A multi-layer saliency pipeline determines what matters in the image:

1. **Edge detection** — Sobel 3×3 convolution extracts gradient magnitude (structural interest)
2. **Color distinctness** — CIE Lab distance from the image mean highlights regions that stand out perceptually
3. **Center prior** — Gaussian weighting biases toward the frame center (where people naturally look)
4. **Skin detection** — HSV-range skin mask with 5×5 dilation boosts face regions

Weights: 35% edge, 30% color, 20% center, 15% skin. Output is a normalized saliency map.

## Crop optimization

For each of the 8 aspect ratios, a coarse-to-fine window search over the integral image of the saliency map finds the crop rectangle that maximizes enclosed saliency. A 12×12 coarse grid narrows the search space, then a fine pass refines around the best candidate.

## Composition scoring

Each crop's quality is scored 0–100 by measuring how well the saliency centroid aligns with classical composition guides:

- **Rule of thirds** (45%) — distance to nearest thirds intersection
- **Golden ratio** (35%) — distance to φ-derived focal points
- **Diagonal intersections** (20%) — distance to diagonal third crossings

Drag any crop to reposition it and watch the score update live.

## Platforms

| Format | Ratio | Use |
|--------|-------|-----|
| Instagram Square | 1:1 | Feed posts |
| Instagram Portrait | 4:5 | Feed (tall) |
| Instagram Story | 9:16 | Stories, Reels |
| YouTube Thumbnail | 16:9 | Video previews |
| Twitter Header | 3:1 | Profile banner |
| LinkedIn Banner | 4:1 | Profile cover |
| Facebook Cover | 2.63:1 | Page banner |
| Open Graph | 1.91:1 | Link previews |

## Live

[Try it here](https://noontech-ops.github.io/smart-crop/)

## Run locally

Open `index.html` in a browser. No build step, no dependencies.

## Run tests

```bash
node test.js
```

## License

MIT
