(function () {
  "use strict";

  const key = "__ALECAFRAME_ZH_CN_OCR_CAPTURE__";
  if (window[key]) return;
  const base = "http://127.0.0.1:38147";
  let game = null;
  let started = false;
  // Native crop parameters are immutable per handle. Keep at most one
  // handle per purpose instead of reopening it on every planner/riven switch.
  const handles = new Map();
  const probes = new Map([[base + "/process-riven", "riven"], [base + "/process-refinement", "refinement"]]);
  const hints = { riven: 0, refinement: 0 };
  let hintCounter = 0;
  let stopped = false;
  let canvas = null;
  let captureInProgress = false;
  let retryAt = 0;
  let generation = 0;
  let releaseTimer = null;

  function releaseBuffer() {
    generation++;
    clearTimeout(releaseTimer);
    releaseTimer = null;
    for (const handle of handles.values()) {
      try { handle.close(); } catch { /* Native window already closed. */ }
    }
    handles.clear();
    if (canvas) canvas.width = 0;
    canvas = null;
  }

  function isWarframe(info) {
    return info?.isRunning && (Number(info.classId) === 8954 ||
      Math.floor(Number(info.id) / 10) === 8954 || info.title === "Warframe");
  }

  function setGame(info) {
    if (stopped) return;
    // Snapshot just the fields used here. Some hosts reuse an object for
    // game updates, which otherwise hides a change of resolution.
    const next = isWarframe(info) ? {
      processId: info.processId, gameIsInFocus: info.gameIsInFocus,
      width: Number(info.width), height: Number(info.height)
    } : null;
    if (game && (!next || next.processId !== game.processId ||
        next.width !== game.width || next.height !== game.height)) releaseBuffer();
    game = next;
    if (next?.gameIsInFocus) {
      clearTimeout(releaseTimer);
      releaseTimer = null;
    } else if (next && releaseTimer === null) {
      releaseTimer = setTimeout(releaseBuffer, 15000);
    }
  }

  // AlecaFrame already subscribes to match_info. Use only the current item
  // type as a hint; never store event payloads or change requested features.
  function onItem(info) {
    const highlighted = info?.info?.match_info?.highlighted;
    if (!highlighted || !isFocused()) return;
    try {
      const item = typeof highlighted === "string" ? JSON.parse(highlighted) : highlighted;
      if (!item || typeof item !== "object") return;
      const name = String(item.name || "");
      if (item.riven_details?.length || /RandomMod|Riven|VeiledMod/i.test(name)) hints.riven = ++hintCounter;
      if (/Projections\/|Relic/i.test(name)) hints.refinement = ++hintCounter;
    } catch { /* An unsupported event still leaves timed detection available. */ }
  }

  function start() {
    if (started) return true;
    const games = window.overwolf?.games;
    if (!games || typeof games.getRunningGameInfo !== "function") return false;
    started = true;
    let revision = 0;
    let querying = false;
    function refresh() {
      if (querying) return;
      querying = true;
      const before = revision;
      try {
        games.getRunningGameInfo(info => {
          querying = false;
          if (before === revision) setGame(info?.success ? info : null);
        });
      } catch {
        querying = false;
      }
    }
    function onUpdate(event) {
      revision++;
      setGame(event?.gameInfo);
    }
    const updates = games.onGameInfoUpdated;
    const canSubscribe = typeof updates?.addListener === "function";
    if (canSubscribe) updates.addListener(onUpdate);
    const timer = canSubscribe ? null : setInterval(refresh, 5000);
    const highlights = games.events?.onInfoUpdates2;
    try { highlights?.addListener?.(onItem); } catch { /* No game events on older clients. */ }
    window.addEventListener("unload", () => {
      stopped = true;
      game = null;
      releaseBuffer();
      try { highlights?.removeListener?.(onItem); } catch { }
      updates?.removeListener?.(onUpdate);
      if (timer !== null) clearInterval(timer);
    }, { once: true });
    refresh();
    return true;
  }

  function nativeResult(call, disposeLate = () => {}) {
    return new Promise((resolve, reject) => {
      let expired = false;
      const timer = setTimeout(() => {
        expired = true;
        reject(new Error("Overwolf capture callback timed out."));
      }, 4000);
      try {
        call(result => {
          clearTimeout(timer);
          if (expired) disposeLate(result);
          else resolve(result);
        });
      } catch (error) {
        clearTimeout(timer);
        reject(error);
      }
    });
  }

  async function grab(media, currentGeneration, kind, region) {
    const params = { format: region ? "gray8" : "rgba" };
    if (region) {
      params.crop = { x: region.x, y: region.y, width: region.cropWidth, height: region.cropHeight };
      if (region.width !== region.cropWidth || region.height !== region.cropHeight) {
        params.rescale = { width: region.width, height: region.height };
      }
    } else {
      // Only event-triggered rewards need all columns. Bound the RGBA canvas
      // to the full-frame resolution that the worker can actually consume.
      const scale = Math.min(1, 2560 / game.width, 1440 / game.height);
      if (scale > 0 && scale < 1) {
        params.rescale = { width: Math.round(game.width * scale), height: Math.round(game.height * scale) };
      }
    }
    let handle = handles.get(kind);
    if (!handle) {
      const result = await nativeResult(callback => media.createScreenshotBuffer(params, callback),
        late => { try { late?.screenshotBuffer?.close(); } catch { } });
      if (!result?.success || !result.screenshotBuffer) throw new Error(result?.error || "Unable to create capture buffer.");
      handle = result.screenshotBuffer;
      if (generation !== currentGeneration) {
        handle.close();
        throw new Error("Game changed while opening capture buffer.");
      }
      handles.set(kind, handle);
    }
    const frame = await nativeResult(callback => handle.capture(callback));
    if (!frame?.success) throw new Error(frame?.error || "Unable to capture game frame.");
    const { width, height, stride, format, buffer } = frame;
    if (format !== params.format || !Number.isInteger(width) || !Number.isInteger(height) ||
        width <= 0 || height <= 0 || width * height > 2560 * 1440 ||
        (region && (width !== region.width || height !== region.height)) ||
        stride !== width * (region ? 1 : 4) || buffer?.byteLength !== stride * height) {
      throw new Error("Unexpected Overwolf frame layout.");
    }
    if (generation !== currentGeneration) throw new Error("Game changed while capturing.");
    if (region) return buffer;

    canvas ||= document.createElement("canvas");
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const pixels = new Uint8ClampedArray(buffer);
    canvas.getContext("2d", { alpha: false }).putImageData(new ImageData(pixels, width, height), 0, 0);
    try {
      const blob = await nativeResult(callback => canvas.toBlob(callback, "image/jpeg", 0.95));
      if (!blob) throw new Error("Unable to encode reward frame.");
      return blob;
    } finally {
      if (canvas) canvas.width = 0;
      canvas = null;
    }
  }

  function isFocused() { return game?.gameIsInFocus === true; }

  async function capture(endpoint, requireFocus = true) {
    const kind = probes.get(endpoint);
    if (!kind && endpoint !== base + "/process-reward") return { success: false };
    if (captureInProgress) return { success: false, busy: true };
    if (!game || (requireFocus && !isFocused())) return { success: false };
    if (Date.now() < retryAt) return { success: false, resourceLimited: true };
    captureInProgress = true;
    const currentGeneration = generation;
    try {
      const media = window.overwolf?.media;
      const buffered = typeof media?.createScreenshotBuffer === "function" &&
        (!kind || (Number.isInteger(game.width) && Number.isInteger(game.height) && game.width > 0 && game.height > 0));
      const query = buffered && kind ? "?kind=" + kind + "&width=" + game.width + "&height=" + game.height : "";
      const permitQuery = !buffered && kind ? "?kind=" + kind + "&foreground=1" : query;
      const permit = await fetch(base + "/capture-permit" + permitQuery, { cache: "no-store", signal: AbortSignal.timeout(2000) });
      if (!permit.ok) {
        await permit.body?.cancel?.();
        if (permit.status === 409) return { success: false, busy: true };
        releaseBuffer();
        retryAt = Date.now() + 5000;
        return { success: false, resourceLimited: true };
      }
      const { region } = await permit.json();
      if (query && (!region || region.screenWidth !== game?.width || region.screenHeight !== game?.height)) {
        throw new Error("Capture dimensions changed.");
      }
      if (generation !== currentGeneration || !game || (requireFocus && !isFocused())) return { success: false };
      const body = buffered ? await grab(media, currentGeneration, kind || "reward", region) : JSON.stringify({ foreground: true });
      if (generation !== currentGeneration || (requireFocus && !isFocused())) return { success: false };
      const response = await fetch(query ? base + "/probe" + query : endpoint, {
        method: "POST",
        headers: { "Content-Type": region ? "application/octet-stream" : buffered ? "image/jpeg" : "application/json" },
        body,
        signal: AbortSignal.timeout(60000)
      });
      if (!response.ok) {
        await response.body?.cancel?.();
        if (response.status === 409) return { success: false, busy: true };
        if (response.status === 503) releaseBuffer();
        retryAt = Date.now() + 5000;
        return { success: false, resourceLimited: true };
      }
      const result = await response.json();
      return generation === currentGeneration && game && (!requireFocus || isFocused()) ? result : { success: false };
    } catch (error) {
      releaseBuffer();
      retryAt = Date.now() + 5000;
      return { success: false, resourceLimited: true, reason: String(error?.message || error) };
    } finally {
      captureInProgress = false;
    }
  }

  window[key] = { start, isFocused, capture, hint: kind => hints[kind] || 0 };
})();
