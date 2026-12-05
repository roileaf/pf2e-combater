// socketlib transport for player↔GM round-trips (Retch adjudication) and player→GM broadcasts
// (shared draft plans). The socketlib instance is created and its handlers registered in main.js on
// the "socketlib.ready" hook; this module holds the instance and exposes the typed callers so other
// modules don't reach for the global. Every caller degrades gracefully (returns null / false) when
// socketlib is unavailable, so the panel can fall back to a local prompt.

let socket = null;

export function setSocket(instance) {
  socket = instance;
}

export function isSocketReady() {
  return socket != null;
}

export async function requestTurnControl(args) {
  const gm = globalThis.game?.users?.activeGM;
  if (!socket || !gm) return null;
  return socket.executeAsUser("turnControl", gm.id, args);
}

// PLAYER → active GM: ask for the Retch save DC. Resolves to a DC number, or null when no GM is
// connected / socketlib is unavailable (the caller then falls back to a local prompt).
export async function requestRetchDc(args = {}) {
  if (!socket) return null;
  try {
    return await socket.executeAsGM("promptRetchDc", args);
  } catch (_error) {
    return null;
  }
}

// PLAYER → active GM: ask the GM to rule on the rolled save. Resolves to { succeeded, critical }
// or null when no GM is connected / socketlib is unavailable.
export async function requestRetchResult(args = {}) {
  if (!socket) return null;
  try {
    return await socket.executeAsGM("promptRetchResult", args);
  } catch (_error) {
    return null;
  }
}

// PLAYER → all GMs: hand off a shared draft plan (fire-and-forget). Returns false when socketlib
// isn't available so the caller can warn.
export async function requestRecallKnowledgeResolution(args = {}) {
  if (!socket) return null;
  try {
    return await socket.executeAsGM("resolveRecallKnowledge", args);
  } catch (_error) {
    return null;
  }
}

// PLAYER → active GM: ask for the Aid DC once the player has picked the check. Resolves to
// { dc } or { cancelled: true }, or null when no GM is connected / socketlib is unavailable.
export async function requestAidDc(args = {}) {
  if (!socket || !globalThis.game?.users?.activeGM) return null;
  try {
    return await socket.executeAsGM("promptAidDc", args);
  } catch (_error) {
    return null;
  }
}

// PLAYER → active GM: put Effect: Aid on an ally the player doesn't own. Resolves to true/false,
// or null when no GM is connected / socketlib is unavailable.
export async function requestApplyAidEffect(args = {}) {
  if (!socket) return null;
  try {
    return await socket.executeAsGM("applyAidEffect", args);
  } catch (_error) {
    return null;
  }
}

// PLAYER → active GM: set the assisted recovery flat check DC. Resolves to { dc } or
// { cancelled: true }, or null when no GM is connected / socketlib is unavailable.
export async function requestRecoveryDc(args = {}) {
  if (!socket || !globalThis.game?.users?.activeGM) return null;
  try {
    return await socket.executeAsGM("promptRecoveryDc", args);
  } catch (_error) {
    return null;
  }
}

// PLAYER → active GM: end an ally's persistent damage after a successful assisted recovery.
export async function requestEndPersistentDamage(args = {}) {
  if (!socket) return null;
  try {
    return await socket.executeAsGM("endPersistentDamage", args);
  } catch (_error) {
    return null;
  }
}

export async function requestLiveEngineMatrixPing(args = {}) {
  if (!socket) return null;
  try {
    return await socket.executeAsGM("liveEngineMatrixPing", args);
  } catch (_error) {
    return null;
  }
}

// GM → the player who rolled: show what a knowledge check revealed (fire-and-forget).
export async function requestShowKnowledgeReveal(userId, args = {}) {
  if (!socket || !userId) return false;
  try {
    await socket.executeAsUser("showKnowledgeReveal", userId, args);
    return true;
  } catch (_error) {
    return false;
  }
}

// PLAYER → active GM: record a reaction prompt row as used or skipped (players can't edit the
// GM's chat card). Resolves to true/false, or null when no GM is connected.
export async function requestReactionPromptResolve(args = {}) {
  const gm = globalThis.game?.users?.activeGM;
  if (!socket || !gm) return null;
  try {
    // executeAsGM runs on any GM's own client; only the active GM may record it.
    return await socket.executeAsUser("reactionPromptResolve", gm.id, args);
  } catch (_error) {
    return null;
  }
}

export function shareDraftPlan(payload) {
  if (!socket) return false;
  try {
    socket.executeForAllGMs("receiveSharedDraft", payload);
    return true;
  } catch (_error) {
    return false;
  }
}
