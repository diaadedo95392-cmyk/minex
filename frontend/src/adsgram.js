const BLOCK_ID = '44132';
// Test ads in browser console — remove or set false before production release
const DEBUG = new URLSearchParams(window.location.search).has('adsgram_debug');

let controller = null;

function getController() {
  if (controller) return controller;
  if (!window.Adsgram) return null;
  try {
    controller = window.Adsgram.init({
      blockId: BLOCK_ID,
      debug: DEBUG,
      debugBannerType: 'RewardedVideo'
    });
    return controller;
  } catch {
    return null;
  }
}

export function isAdBlockInactiveError(result) {
  const text = String(result?.description || result?.message || '');
  return /not active/i.test(text);
}

/**
 * Show rewarded ad. Resolves when the user watches till the end.
 * Rejects on skip, error, or missing SDK.
 */
export function showRewardAd() {
  const ad = getController();
  if (!ad) {
    return Promise.reject({
      error: true,
      done: false,
      state: 'load',
      description: 'Adsgram script not loaded'
    });
  }
  return ad.show();
}
