// Bridge to the native Windows game launcher (assets/windows/DungeonForgeLauncher.exe).
// The exported .exe serves the game over a loopback HTTP server and exposes a
// tiny JSON API under /__api for persistent data and for quitting. In the
// browser build there is no launcher, so detection simply fails and callers
// fall back to localStorage.

let nativeInfo = null;

function fetchWithTimeout(url, options = {}, ms = 700) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), ms) : null;
  const opts = { ...options };
  if (controller) opts.signal = controller.signal;
  return fetch(url, opts).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/// Probes the launcher. Resolves to the ping payload when running inside the
/// exported Windows executable, or null in a browser.
export async function initNativeBridge() {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  try {
    const res = await fetchWithTimeout('/__api/ping', { cache: 'no-store' }, 800);
    if (!res || !res.ok) return null;
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch (err) {
      return null;
    }
    if (data && data.native === true) {
      nativeInfo = data;
      return nativeInfo;
    }
  } catch (err) {
    // No launcher: ordinary browser build.
  }
  return null;
}

export function isNativeLauncher() {
  return !!nativeInfo;
}

export function nativeInfoValue() {
  return nativeInfo;
}

function apiKeyPath(key) {
  return encodeURIComponent(String(key));
}

export async function nativeLoad(key) {
  if (!nativeInfo) return null;
  try {
    const res = await fetchWithTimeout(`/__api/load?key=${apiKeyPath(key)}`, { cache: 'no-store' }, 4000);
    if (!res || res.status === 404 || !res.ok) return null;
    return await res.text();
  } catch (err) {
    return null;
  }
}

export async function nativeSet(key, value) {
  if (!nativeInfo) return false;
  try {
    const res = await fetchWithTimeout(
      `/__api/save?key=${apiKeyPath(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: String(value ?? '')
      },
      6000
    );
    return !!(res && res.ok);
  } catch (err) {
    return false;
  }
}

export async function nativeRemove(key) {
  if (!nativeInfo) return false;
  try {
    const res = await fetchWithTimeout(
      `/__api/delete?key=${apiKeyPath(key)}`,
      { method: 'POST' },
      4000
    );
    return !!(res && res.ok);
  } catch (err) {
    return false;
  }
}

/// Asks the launcher to close the game window and exit the executable.
export async function nativeQuit() {
  if (!nativeInfo) return false;
  try {
    await fetchWithTimeout('/__api/quit', { method: 'POST' }, 1500);
  } catch (err) {
    // The window may already be closing.
  }
  try {
    window.close();
  } catch (err) {
    // Browsers only allow scripts to close windows they opened.
  }
  return true;
}
