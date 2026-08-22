const BLOCK_ID = '44132';

let controller = null;

function getController() {
  if (controller) return controller;
  if (!window.Adsgram) return null;
  try {
    controller = window.Adsgram.init({ blockId: BLOCK_ID });
    return controller;
  } catch {
    return null;
  }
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
