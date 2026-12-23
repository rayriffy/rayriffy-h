# @riffyh/server

## 1.3.6

### Patch Changes

- 3bdf1c5: Allow browsers and shared caches to reuse image responses for the same origin. Serve consistent cache lifetimes of one day for browsers and 30 days for CDNs on both fresh and cached images.

## 1.3.5

### Patch Changes

- 2c3a0e1: Add Koakuma API v1 browsing, search, tags and gallery metadata. Support external reader links and inline reading from original image URLs on Koakuma's download page with three browser cookie values and a user agent.
- Updated dependencies [2c3a0e1]
  - @riffyh/commons@3.1.0

## 1.3.4

### Patch Changes

- 3346f2a: transition plugins from swagger to openapi
- 7997ebd: Update dependencies and build tooling to their latest stable versions, including Mongoose 9, and migrate storage query types to preserve compatibility.
- Updated dependencies [7997ebd]
  - @riffyh/commons@3.0.1

## 1.3.3

### Patch Changes

- b7fe77d: Detect RIFF/WEBP sources with Sharp before Bun image processing to prevent animated WebP decode failures.

## 1.3.2

### Patch Changes

- efd75a3: logging for error during image optimization

## 1.3.1

### Patch Changes

- 66f0410: Fall back to Sharp for source images Bun cannot decode, including animated WebP.

## 1.3.0

### Minor Changes

- a89ba05: Add metadata-first, paginated gallery loading while preserving complete-gallery compatibility through the server and shared aggregation helper. E-Hentai now resolves image pages progressively instead of blocking its initial gallery response.

### Patch Changes

- Updated dependencies [a89ba05]
  - @riffyh/commons@3.0.0

## 1.2.6

### Patch Changes

- f32c149: fix publishing issue regarding to version resolution
- Updated dependencies [f32c149]
  - @riffyh/commons@2.2.2

## 1.2.5

### Patch Changes

- eff7500: initial publish from ci
- Updated dependencies [eff7500]
  - @riffyh/commons@2.2.1
