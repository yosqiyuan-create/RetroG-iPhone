/* EmulatorJS 版 RetroArch コアを動かす小さな土台。親画面(app.js)から使う。 */
'use strict';
(() => {
  const canvas = document.getElementById('canvas');
  const logs = [];
  const log = m => {
    m = String(m); logs.push(m); if (logs.length > 1500) logs.splice(300, 600);
    const f = m.match(/Geometry:.*FPS: ([\d.]+)|Timing set to ([\d.]+) Hz/);
    if (f) { const v = +(f[1] || f[2]); if (v > 20 && v < 130) period = 1000 / (Math.abs(v - 60) < 1.2 ? 60 : v); }
  };
  /* 画面の更新が30回/秒（省電力）でも120回/秒でも、ゲームは正しい速さで進める */
  let period = 1000 / 60, acc = 0, last = 0, queue = [];
  const nativeRAF = window.requestAnimationFrame.bind(window);
  const pump = now => {
    nativeRAF(pump);
    acc += Math.min(now - last, 100); last = now;
    if (acc > 60) acc = 60;
    let n = 0;
    while (acc >= period - 4 && n < 3) {
      acc -= period; n++;
      const q = queue; queue = [];
      for (const f of q) if (f) f(now);
    }
  };
  nativeRAF(t => { last = t; pump(t); });
  window.requestAnimationFrame = f => queue.push(f);
  window.cancelAnimationFrame = () => { queue = []; };
  let M = null, fn = null, paused = false, dead = false, onCrash = () => {};
  const crash = e => {
    if (dead) return;
    dead = true;
    log('CRASH: ' + (e && (e.stack || e.message) || e));
    onCrash(e instanceof Error ? e : new Error(String(e && e.message || e)));
  };
  addEventListener('error', e => crash(e.error || e.message));
  addEventListener('unhandledrejection', e => { log('(情報) ' + e.reason); e.preventDefault(); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); crash(new Error('画面の描画機能（WebGL）が止まりました。iPhoneのメモリ不足の可能性があります。')); });

  function mkdirs(path) {
    let cur = '';
    for (const p of path.split('/').slice(1, -1)) { cur += '/' + p; try { M.FS.mkdir(cur); } catch (e) {} }
  }
  function write(path, data) { mkdirs(path); M.FS.writeFile(path, data); }
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function boot(o) {
    onCrash = o.onCrash;
    /* 親画面で指のタップにより許可された音声を共用する（パッドだけで始めても音が出るように） */
    if (o.audio) { window.AudioContext = window.webkitAudioContext = function () { return o.audio; }; }
    /* パッドは親画面だけが読む（二重入力を防ぐ） */
    try { Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true }); } catch (e) {}

    await new Promise((ok, ng) => {
      const s = document.createElement('script');
      s.src = URL.createObjectURL(new Blob([o.js], { type: 'application/javascript' }));
      s.onload = ok; s.onerror = () => ng(new Error('エミュレータ部品のスクリプトを読み込めませんでした。'));
      document.body.appendChild(s);
    });
    log('土台: 部品のスクリプト読み込み済み');
    const wasm = o.wasm; o.wasm = null;
    M = await new Promise((ok, ng) => {
      window.EJS_Runtime({
        noInitialRun: true, arguments: [], preRun: [], postRun: [], canvas, callbacks: {
          setupCoreSettingFile: p => write(p, Object.entries(o.options || {}).map(([k, v]) => `${k} = "${v}"\n`).join(''))
        }, parent: document.body, print: log, printErr: log, totalDependencies: 0,
        onAbort: e => crash(new Error('エミュレータ部品が異常終了しました: ' + e)),
        getSavExt: () => '.srm',
        instantiateWasm: (imports, done) => {
          log('土台: 組み立て開始'); (wasm instanceof WebAssembly.Module || o.ready ? WebAssembly.instantiate(wasm, imports).then(i => ({ instance: i, module: wasm })) : WebAssembly.instantiate(wasm, imports)).then(r => { log('土台: 組み立て完了'); o.onModule && o.onModule(r.module); done(r.instance, r.module); }, e => ng(new Error('エミュレータ部品を準備できませんでした（メモリ不足の可能性）: ' + e)));
          return {};
        },
        locateFile: f => f
      }).then(ok, ng);
    });
    const w = (n, r, a) => M.cwrap(n, r, a);
    fn = {
      input: w('simulate_input', null, ['number', 'number', 'number']), loop: w('toggleMainLoop', null, ['number']),
      stateInfo: w('save_state_info', 'string', []), loadState: w('load_state', 'number', ['string', 'number']),
      frames: w('get_current_frame_count', 'number', []), dim: w('get_video_dimensions', 'number', ['string']),
      savePath: w('save_file_path', 'string', []), flush: w('cmd_savefiles', null, []), reload: w('refresh_save_files', null, []),
      restart: w('system_restart', null, []), kbd: w('ejs_set_keyboard_enabled', null, ['number']), ff: w('toggle_fastforward', null, ['number'])
    };
    write('/home/web_user/.config/retroarch/retroarch.cfg', [
      'autosave_interval = 0', 'block_sram_overwrite = false', 'audio_latency = 64', 'audio_sync = false', 'video_vsync = true', 'video_smooth = true',
      'video_gpu_screenshot = false', 'video_force_aspect = false', 'video_scale_integer = false', 'aspect_ratio_index = 24',
      'video_allow_rotate = true', 'menu_enable_widgets = false', 'video_font_enable = false', 'fastforward_ratio = 3.0',
      'savefile_directory = "/data/saves"', 'system_directory = "/system"', 'log_verbosity = true'].join('\n') + '\n');
    mkdirs('/data/saves/x'); mkdirs('/system/x');
    for (const f of o.files) write(f.path, f.data);
    if (o.sram) write('/data/saves/' + o.rom.split('/').pop().replace(/\.[^.]*$/, '') + '.srm', o.sram);
    o.files = null;
    try { M.callMain(['-v', o.rom]); }
    catch (e) { if (e !== 'unwind' && !(e && e.name === 'ExitStatus')) throw e; if (e && e.name === 'ExitStatus') throw new Error('エミュレータ部品がゲームを受け付けませんでした（終了コード ' + e.status + '）。'); }
    M.resumeMainLoop && M.resumeMainLoop();
    /* 実際にコマが進むまで確認する */
    const t0 = performance.now(); let f0 = 0;
    while (performance.now() - t0 < (o.timeout || 25000)) {
      if (dead) throw new Error('起動の途中で止まりました。');
      const f = fn.frames();
      if (f > f0 + 2) break;
      await sleep(50);
    }
    if (fn.frames() <= 2) throw new Error('ゲームの画面が始まりませんでした。ファイルがこのゲーム機用でないか、壊れているか、必要なファイルが足りません。');
    const all = logs.join('\n');
    if (/Failed to load content/.test(all) || (o.core === 'fbneo' && !/was successfully started/.test(all)))
      throw new Error('エミュレータ部品がこのゲームを読み込めませんでした。');
    try { fn.kbd(0); } catch (e) {}
    return true;
  }

  window.P = {
    boot, logs: () => logs.join('\n'),
    input: (i, v) => { if (fn && !dead) fn.input(0, i, v); },
    pause: p => { if (!fn || dead || paused === p) return; paused = p; fn.loop(p ? 0 : 1); },
    frames: () => fn ? fn.frames() : 0,
    aspect: () => { try { return fn.dim('aspect'); } catch (e) { return 0; } },
    dims: () => ['width', 'height', 'aspect'].map(k => fn.dim(k)),
    save: () => {
      const s = fn.stateInfo().split('|');
      if (s[2] !== '1') throw new Error('このゲームは途中保存に対応していません。' + (s[0] || ''));
      const n = +s[0], at = +s[1];
      return M.HEAPU8.slice(at, at + n);
    },
    load: d => { M.FS.writeFile('/game.state', d); fn.loadState('/game.state', 0); },
    sram: () => { try { fn.flush(); const p = fn.savePath(); return p && M.FS.analyzePath(p).exists ? M.FS.readFile(p) : null; } catch (e) { return null; } },
    restart: () => fn.restart(), started: () => !!fn && !dead,
    stop: () => {
      dead = true;
      try { fn && fn.loop(0); } catch (e) {}
      try { const c = M && M.AL && M.AL.currentCtx; if (c) { c.gain.disconnect(); clearInterval(c.interval); } } catch (e) {}
      try { M && M.pauseMainLoop(); } catch (e) {}
      queue = []; window.requestAnimationFrame = () => 0;
      try { const x = canvas.getContext('webgl') || canvas.getContext('webgl2'); x && x.getExtension('WEBGL_lose_context').loseContext(); } catch (e) {}
      /* 使ったメモリを早く返せるように、つながりを全部切る */
      try { for (const k of Object.keys(M)) { try { M[k] = null; } catch (e) {} } } catch (e) {}
      canvas.width = canvas.height = 1; canvas.remove(); window.EJS_Runtime = null; onCrash = () => {};
      M = null; fn = null;
    },
    canvas, get M() { return M; }
  };
})();
