(() => {
  "use strict";

const DEFAULT_JUTSUS = [
    { id: "iwakai", name: "Iwakai", alias: "", keys: ["Q", "D", "Q"], doton: true },
    { id: "dorojigoku", name: "Dorojigoku", alias: "Lama", keys: ["Q", "D", "Q", "D"], doton: true },
    { id: "doryuudan", name: "Doryuudan", alias: "Dragão", keys: ["D", "Q", "D", "Q"], doton: true },
    { id: "dochuubaku", name: "Dochuubaku", alias: "Pisão", keys: ["D", "Q", "D", "Q", "D"], doton: true },
    { id: "iryou", name: "Iryou", alias: "Cura", keys: ["F", "Q"], doton: false },
    { id: "kawarimi", name: "Kawarimi", alias: "", keys: ["D"], doton: false },
    { id: "kinobori", name: "Kinobori", alias: "", keys: ["F"], doton: false },
    { id: "nunoshibari", name: "Fuuinjutsu Nunoshibari", alias: "", keys: ["Q", "D"], doton: false }
  ];
  const DEFAULT_COMBO = { id: "combo-doton", name: "Combo de Doton", steps: ["dorojigoku", "doryuudan", "dochuubaku"] };
  const STORE = "treino-selos-v1";
  const OLD_STORE = "treino-selos-nwe-v1";
  const $ = (id) => document.getElementById(id);
  const copy = (value) => JSON.parse(JSON.stringify(value));
  let JUTSUS = copy(DEFAULT_JUTSUS);
  const byId = (id) => JUTSUS.find((j) => j.id === id);
  const defaults = () => JUTSUS.filter((j) => j.doton).map((j) => j.id);

  function validId(id) {
    return typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id) &&
      !["__proto__", "constructor", "prototype"].includes(id);
  }
  function normalizeKey(event) {
    if (typeof event.key !== "string") return null;
    const key = event.key.toUpperCase();
    return /^[A-Z0-9]$/.test(key) ? key : null;
  }
  function activeCombo() {
    return data.combos.find(c => c.id === data.activeCombo) || null;
  }
  function comboStepsList() {
    const c = activeCombo();
    return c ? c.steps : [];
  }
  function emptyRecord() {
    return { best: null, recent: [], count: 0 };
  }
  function comboStats() {
    const c = activeCombo();
    return c && data.stats.combos[c.id] ? data.stats.combos[c.id] : emptyRecord();
  }

  function emptyJutsu() {
    return { best: null, recent: [], count: 0, correct: 0, wrong: 0, early: 0 };
  }
  function emptyStats() {
    const jutsus = {};
    JUTSUS.forEach((j) => { jutsus[j.id] = emptyJutsu(); });
    const combos = {};
    const list = typeof data !== "undefined" && data ? data.combos : [DEFAULT_COMBO];
    list.forEach(c => { combos[c.id] = emptyRecord(); });
    return { jutsus, streak: 0, bestStreak: 0, combos };
  }

  let data = null;
  function load() {
    const base = {
      version: 2,
      stats: emptyStats(),
      selected: defaults(),
      muted: false,
      memory: false,
      mouseMode: false,
      mouseButton: "left",
      jutsus: copy(DEFAULT_JUTSUS),
      combos: [copy(DEFAULT_COMBO)],
      activeCombo: DEFAULT_COMBO.id
    };
    try {
      const saved = JSON.parse((localStorage.getItem(STORE) ?? localStorage.getItem(OLD_STORE)) || "null");
      if (!saved || typeof saved !== "object") return base;
      if (saved.version === 2) {
        const setup = validateSetup({
          app: "treino-selos", version: 1,
          jutsus: saved.jutsus, combos: saved.combos,
          selected: saved.selected, activeCombo: saved.activeCombo
        });
        Object.assign(base, setup);
      }
      if (!Array.isArray(saved.selected)) base.selected = defaults().filter(id => base.jutsus.some(j => j.id === id));

      const num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
      const readRecord = (src, target) => {
        if (!src || typeof src !== "object") return;
        target.best = num(src.best) ? src.best : null;
        target.recent = Array.isArray(src.recent) ? src.recent.filter(num).slice(-10) : [];
        target.count = num(src.count) ? src.count : 0;
      };
      base.stats.jutsus = {};
      base.stats.combos = {};
      const old = saved.stats && typeof saved.stats === "object" ? saved.stats : {};
      base.jutsus.forEach((j) => {
        const src = old.jutsus && Object.prototype.hasOwnProperty.call(old.jutsus, j.id) ? old.jutsus[j.id] : null;
        const target = base.stats.jutsus[j.id] = emptyJutsu();
        readRecord(src, target);
        if (src) {
          target.correct = num(src.correct) ? src.correct : 0;
          target.wrong = num(src.wrong) ? src.wrong : 0;
          target.early = num(src.early) ? src.early : 0;
        }
      });
      base.combos.forEach(c => {
        const target = base.stats.combos[c.id] = emptyRecord();
        const src = saved.version === 2
          ? (old.combos && Object.prototype.hasOwnProperty.call(old.combos, c.id) ? old.combos[c.id] : null)
          : (c.id === DEFAULT_COMBO.id ? old.combo : null);
        readRecord(src, target);
      });
      base.stats.streak = num(old.streak) ? old.streak : 0;
      base.stats.bestStreak = num(old.bestStreak) ? old.bestStreak : 0;
      if (Array.isArray(saved.selected)) {
        base.selected = [...new Set(saved.selected.filter((id) => base.jutsus.some((j) => j.id === id)))];
      }
      base.muted = saved.muted === true;
      base.memory = saved.memory === true;
      base.mouseMode = saved.mouseMode === true;
      base.mouseButton = saved.mouseButton === "right" ? "right" : "left";
    } catch (_) {
    }
    return base;
  }

  data = load();
  JUTSUS = data.jutsus;
  let view = "train";

  let mode = "free";
  let current = null;
  let position = 0;
  let startedAt = null;
  let shownTime = 0;
  let phase = "typing";
  let transition = null;
  let comboIndex = 0;
  let comboStart = null;
  let comboTime = 0;
  let comboErrors = 0;
  let comboSteps = [];
  let errorKey = null;
  let holding = false;
  let holdFailed = false;
  let holdStart = null;
  let sealsDone = false;
  let releaseTime = null;
  let audio = null;

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify(data));
      localStorage.removeItem(OLD_STORE);
    } catch (_) {
      $("save-note").textContent = "Não deu pra salvar aqui. Fecha a página e perde os resultados.";
    }
  }

  function clearTransition() {
    if (transition !== null) clearTimeout(transition);
    transition = null;
  }

  function beep(success) {
    if (data.muted) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!audio && AudioCtx) audio = new AudioCtx();
      if (!audio) return;
      if (audio.state === "suspended") audio.resume().catch(() => {});
      const now = audio.currentTime;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = success ? "sine" : "triangle";
      osc.frequency.setValueAtTime(success ? 660 : 180, now);
      if (success) osc.frequency.setValueAtTime(880, now + 0.07);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch (_) {
    }
  }

  const ms = (v) => v === null || v === undefined ? "--" : Math.round(v).toLocaleString("pt-BR") + " ms";
  const avg = (list) => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
  const pct = (correct, wrong) => correct + wrong ? (Math.round(correct / (correct + wrong) * 1000) / 10).toLocaleString("pt-BR") + "%" : "--";

  function setTimer(id, value) {
    const el = $(id);
    el.textContent = Math.round(value).toLocaleString("pt-BR") + " ";
    const unit = document.createElement("small");
    unit.textContent = "ms";
    el.appendChild(unit);
  }

  function feedback(text, kind = "") {
    $("feedback").textContent = text;
    $("feedback").className = "feedback" + (kind ? " " + kind : "");
  }

  function record(rec, time) {
    rec.best = rec.best === null ? time : Math.min(rec.best, time);
    rec.recent.push(time);
    rec.recent = rec.recent.slice(-10);
    rec.count += 1;
  }

  function resetCombo() {
    comboIndex = 0;
    comboStart = null;
    comboTime = 0;
    comboErrors = 0;
    comboSteps = [];
  }

  function begin(jutsu) {
    clearTransition();
    current = jutsu;
    position = 0;
    startedAt = null;
    shownTime = 0;
    errorKey = null;
    holding = false;
    holdFailed = false;
    holdStart = null;
    sealsDone = false;
    releaseTime = null;
    phase = jutsu ? "typing" : "empty";
    if (!jutsu) feedback(mode === "combo" ? "Monta um combo em Meus combos." : "Marca um jutsu pra começar.");
    else feedback(mode === "combo" && comboIndex > 0 ? "Próximo." : "Bora.");
    render();
  }

  function pickFree(avoidCurrent = true) {
    const pool = JUTSUS.filter((j) => data.selected.includes(j.id));
    if (!pool.length) return null;
    const candidates = avoidCurrent && current && pool.length > 1
      ? pool.filter((j) => j.id !== current.id)
      : pool;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  function restart() {
    clearTransition();
    if (mode === "combo") {
      resetCombo();
      begin(byId(comboStepsList()[0]));
    } else {
      begin(pickFree(true));
    }
  }

  function advance() {
    if (phase === "success") {
      if (mode === "combo") {
        comboIndex += 1;
        begin(byId(comboStepsList()[comboIndex]));
      } else {
        begin(pickFree(true));
      }
    } else if (phase === "error") {
      clearTransition();
      position = 0;
      startedAt = null;
      shownTime = 0;
      errorKey = null;
      sealsDone = false;
      holdStart = null;
      releaseTime = null;
      phase = "typing";
      feedback("Vai de novo.", "bad");
      render();
    }
  }

  function handleKey(key) {
    if (phase === "empty" || phase === "combo-done") return;
    if (data.mouseMode && (!holding || holdFailed)) {
      showMouseWarning();
      return;
    }
    if (phase === "success" || phase === "error") advance();
    if (!current || phase !== "typing") return;

    const now = performance.now();
    if (startedAt === null) startedAt = now;
    if (mode === "combo" && comboStart === null) comboStart = now;

    const stats = data.stats.jutsus[current.id];
    if (key === current.keys[position]) {
      stats.correct += 1;
      position += 1;
      if (position === current.keys.length && data.mouseMode) {
        shownTime = Math.round(now - startedAt);
        sealsDone = true;
        feedback("Pronto, solta o botão.", "good");
      } else if (position === current.keys.length) {
        shownTime = Math.round(now - startedAt);
        const newBest = stats.best === null || shownTime < stats.best;
        record(stats, shownTime);
        data.stats.streak += 1;
        data.stats.bestStreak = Math.max(data.stats.bestStreak, data.stats.streak);
        $("last-time").textContent = ms(shownTime);
        beep(true);

        if (mode === "combo") {
          comboSteps[comboIndex] = shownTime;
          if (comboIndex === comboStepsList().length - 1) {
            comboTime = Math.round(now - comboStart);
            record(data.stats.combos[data.activeCombo], comboTime);
            phase = "combo-done";
            submitRank(activeCombo().name, "combo", comboTime, comboSequence(activeCombo()));
            feedback("Fechou em " + ms(comboTime) + ". Enter pra repetir.", "good");
          } else {
            phase = "success";
            feedback("Certo, " + ms(shownTime) + ". Agora: " + byId(comboStepsList()[comboIndex + 1]).name + ".", "good");
            transition = setTimeout(advance, 350);
          }
        } else {
          phase = "success";
          feedback((newBest ? "Novo recorde: " : "Certo: ") + ms(shownTime) + ".", "good");
          submitRank(current.name, "livre", shownTime, jutsuSequence(current));
          transition = setTimeout(advance, 700);
        }
      } else {
        feedback("Continua.", "good");
      }
    } else {
      stats.wrong += 1;
      if (data.mouseMode) holdFailed = true;
      data.stats.streak = 0;
      if (mode === "combo") comboErrors += 1;
      errorKey = key;
      phase = "error";
      shownTime = Math.round(now - startedAt);
      feedback("Errou: " + key + ". Vai de novo.", "bad");
      beep(false);
      position = 0;
      transition = setTimeout(advance, 550);
    }
    save();
    render();
  }

  let visualErrorIndex = 0;

  function renderKeys() {
    const box = $("keys");
    box.replaceChildren();
    if (!current) {
      box.style.minHeight = "";
      return;
    }
    current.keys.forEach((key, i) => {
      const el = document.createElement("div");
      el.className = "key";
      const done = phase === "success" || phase === "combo-done";
      if (done || i < position) el.classList.add("correct");
      else if (phase === "error" && i === visualErrorIndex) el.classList.add("wrong");
      else if (i === position && (phase === "typing" || phase === "error")) el.classList.add("next");

      const hidden = data.memory && !done && i >= position && !(phase === "error" && i === visualErrorIndex);
      if (phase === "error" && i === visualErrorIndex) {
        el.textContent = errorKey === " " ? "Espaço" : errorKey;
        if (errorKey === " ") el.style.fontSize = "18px";
        el.setAttribute("aria-label", "Tecla errada: " + errorKey);
      } else {
        el.textContent = hidden ? "?" : key;
      }
      box.appendChild(el);
    });
  }

  function render() {
    const tabs = {
      "mode-free": view === "train" && mode === "free",
      "mode-combo": view === "train" && mode === "combo",
      "nav-ranking": view === "ranking",
      "nav-jutsus": view === "jutsus",
      "nav-combos": view === "combos"
    };
    Object.entries(tabs).forEach(([id, active]) => {
      $(id).classList.toggle("active", active);
      $(id).setAttribute("aria-pressed", String(active));
    });
    $("training-layout").hidden = view !== "train";
    $("manage-area").hidden = view !== "jutsus" && view !== "combos";
    $("ranking-area").hidden = view !== "ranking";
    $("manage-jutsus").hidden = view !== "jutsus";
    $("manage-combos").hidden = view !== "combos";
    $("selection").hidden = mode !== "free";
    $("combo-info").hidden = mode !== "combo";
    $("combo-timer-box").hidden = mode !== "combo";
    $("again").hidden = phase !== "combo-done";
    $("skip").textContent = mode === "combo" ? "Recomeçar combo" : "Outro jutsu";
    $("skip").disabled = phase === "empty";

    if (current) {
      $("jutsu-name").textContent = current.name;
      $("jutsu-name").style.fontSize = current.name.length > 32 ? "clamp(24px, 2.7vw, 40px)" : current.name.length > 16 ? "clamp(28px, 3.5vw, 52px)" : "";
      $("jutsu-alias").textContent = current.alias;
      $("context").textContent = mode === "combo"
        ? "Combo " + (comboIndex + 1) + " de " + comboStepsList().length
        : (current.custom ? "Meus jutsus" : current.doton ? "Doton" : "Outros jutsus");
    } else {
      $("jutsu-name").textContent = mode === "combo" ? "Nenhum combo disponível" : "Nenhum jutsu marcado";
      $("jutsu-name").style.fontSize = "";
      $("jutsu-alias").textContent = "";
      $("context").textContent = mode === "combo" ? "Modo Combo" : "Treino Livre";
    }
    $("prompt-label").textContent = phase === "combo-done" ? "Fechou" : "Jutsu";

    renderKeys();
    renderCombo();
    renderStats();
    renderMouse();
    renderTimers();
  }

  let lastCastSeals = null;
  let lastCastRelease = null;


  function buttonName() {
    return data.mouseButton === "right" ? "direito" : "esquerdo";
  }
  function chosenButton() {
    return data.mouseButton === "right" ? 2 : 0;
  }
  function clearLastCast() {
    lastCastSeals = null;
    lastCastRelease = null;
    $("mouse-seals").textContent = "--";
    $("mouse-release").textContent = "--";
  }
  function showMouseWarning() {
    if (holdFailed) {
      feedback("Solta e segura de novo pra repetir.", "bad");
    } else {
      feedback("Segure o mouse.", "bad");
    }
  }
  function renderMouse() {
    const on = data.mouseMode;
    $("trainer").classList.toggle("mouse-mode", on);
    $("mouse-mode").checked = on;
    $("mouse-button").value = data.mouseButton;
    $("mouse-choice").hidden = !on;
    $("mouse-status").hidden = !on;
    $("timer-label").textContent = on ? "Tempo dos selos" : "Tempo";
    $("mouse-status").classList.toggle("holding", on && holding && !holdFailed);
    if (!on) return;
    let message;
    if (phase === "empty") message = mode === "combo" ? "Nenhum combo" : "Marca um jutsu";
    else if (phase === "combo-done") message = "Combo fechado";
    else if (holdFailed) message = "Solta o botão e tenta de novo";
    else if (holding && sealsDone) message = "Agora solta o botão";
    else if (holding) message = "Segurando o botão " + buttonName() + ". Digita os selos";
    else message = "Segure o botão " + buttonName() + " aqui no treino";
    $("mouse-message").textContent = message;

    if (holding || (phase === "error" && holdStart !== null)) {
      $("mouse-seals").textContent = sealsDone ? ms(shownTime) : "--";
    } else if (phase === "success" || phase === "combo-done" || holdStart === null) {
      $("mouse-seals").textContent = lastCastSeals === null ? "--" : ms(lastCastSeals);
    }
  }

  function castMouse(now) {
    holding = false;
    releaseTime = Math.round(now - holdStart);
    const stats = data.stats.jutsus[current.id];
    const newBest = stats.best === null || shownTime < stats.best;
    record(stats, shownTime);
    data.stats.streak += 1;
    data.stats.bestStreak = Math.max(data.stats.bestStreak, data.stats.streak);
    $("last-time").textContent = ms(releaseTime);
    beep(true);

    if (mode === "combo") {
      comboSteps[comboIndex] = releaseTime;
      if (comboIndex === comboStepsList().length - 1) {
        comboTime = Math.round(now - comboStart);
        record(data.stats.combos[data.activeCombo], comboTime);
        phase = "combo-done";
        submitRank(activeCombo().name, "combo", comboTime, comboSequence(activeCombo()));
        feedback("Fechou em " + ms(comboTime) + ". Enter pra repetir.", "good");
      } else {
        phase = "success";
        feedback("Lançou. Agora: " + byId(comboStepsList()[comboIndex + 1]).name + ".", "good");
        transition = setTimeout(advance, 550);
      }
    } else {
      phase = "success";
      feedback((newBest ? "Novo recorde: " : "Lançou: ") + ms(releaseTime) + ".", "good");
      submitRank(current.name, "mouse", releaseTime, jutsuSequence(current));
      transition = setTimeout(advance, 1000);
    }
    $("mouse-seals").textContent = ms(shownTime);
    lastCastSeals = shownTime;
    lastCastRelease = releaseTime;
    save();
    render();
  }


  function cancelHold() {
    if (!holding) return;
    holding = false;
    holdFailed = false;
    if (phase === "typing") {
      clearTransition();
      position = 0;
      startedAt = null;
      shownTime = 0;
      holdStart = null;
      sealsDone = false;
      releaseTime = null;
      feedback("Tentativa cancelada. Segura de novo.");
    }
    render();
  }

  $("trainer").addEventListener("contextmenu", event => {
    if (data.mouseMode) event.preventDefault();
  });
  $("trainer").addEventListener("dragstart", event => {
    if (data.mouseMode) event.preventDefault();
  });
  $("trainer").addEventListener("mousedown", event => {
    if (!data.mouseMode || view !== "train" || $("share-dialog").open || $("ninja-dialog").open) return;
    const target = event.target;
    if (target instanceof Element && target.closest("button, input, select, label")) return;
    event.preventDefault();
    releaseFocus();
    const selection = window.getSelection();
    if (selection) selection.removeAllRanges();

    if (event.button !== chosenButton()) return;
    if (phase === "empty" || phase === "combo-done") return;
    if (holding) return;
    if (phase === "success" || phase === "error") advance();
    if (!current || phase !== "typing") return;

    holding = true;
    holdFailed = false;
    sealsDone = false;
    holdStart = performance.now();
    startedAt = null;
    shownTime = 0;
    releaseTime = null;
    position = 0;
    if (mode === "combo" && comboStart === null) comboStart = holdStart;
    feedback("Continua segurando e digita os selos.");
    render();
  });

  window.addEventListener("mouseup", event => {
    if (!holding || !data.mouseMode || event.button !== chosenButton()) return;
    if (holdFailed) {
      holding = false;
      holdFailed = false;
      render();
      return;
    }
    const now = performance.now();
    if (phase === "typing" && sealsDone) {
      castMouse(now);
      return;
    }
    holding = false;
    if (phase !== "typing" || !current) {
      render();
      return;
    }
    const stats = data.stats.jutsus[current.id];
    stats.early += 1;
    data.stats.streak = 0;
    if (mode === "combo") comboErrors += 1;
    releaseTime = Math.round(now - holdStart);
    shownTime = startedAt === null ? 0 : Math.round(now - startedAt);
    visualErrorIndex = position;
    errorKey = current.keys[position];
    if (data.memory) errorKey = "?";
    phase = "error";
    position = 0;
    feedback("Soltou antes de terminar.", "bad");
    beep(false);
    clearTransition();
    transition = setTimeout(advance, 900);
    save();
    render();
  });

  window.addEventListener("blur", cancelHold);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelHold();
  });
  window.addEventListener("mousemove", event => {
    if (!holding) return;
    const mask = chosenButton() === 2 ? 2 : 1;
    if ((event.buttons & mask) === 0) cancelHold();
  });
  document.addEventListener("selectstart", event => {
    if (!data.mouseMode) return;
    if (holding || (event.target instanceof Element && event.target.closest("#trainer .prompt"))) {
      event.preventDefault();
    }
  });

  $("mouse-mode").addEventListener("change", () => {
    data.mouseMode = $("mouse-mode").checked;
    lastCastSeals = null;
    lastCastRelease = null;
    clearLastCast();
    save();
    restart();
    $("mouse-mode").blur();
  });
  $("mouse-button").addEventListener("change", () => {
    data.mouseButton = $("mouse-button").value === "right" ? "right" : "left";
    save();
    restart();
    $("mouse-button").blur();
  });


  function renderTimers() {
    const now = performance.now();
    if (data.mouseMode) {
      const liveRelease = holding && !holdFailed && holdStart !== null && phase === "typing"
        ? now - holdStart
        : releaseTime !== null ? releaseTime
        : holding ? null : lastCastRelease;
      $("mouse-release").textContent = liveRelease === null ? "--" : ms(liveRelease);
    }
    const running = phase === "typing" && startedAt !== null;
    setTimer("timer", running ? now - startedAt : shownTime);
    if (mode === "combo") {
      const active = comboStart !== null && phase !== "combo-done";
      setTimer("combo-timer", active ? now - comboStart : comboTime);
    }
  }

  function renderCombo() {
    const list = $("combo-list");
    const combo = activeCombo();
    $("combo-title").textContent = combo ? combo.name : "Combos";
    fillSelect($("combo-select"), data.combos.map(c => ({ id: c.id, label: c.name })), data.activeCombo);
    list.replaceChildren();
    comboStepsList().forEach((id, i) => {
      const j = byId(id);
      const li = document.createElement("li");
      const done = comboSteps[i] !== undefined;
      if (done) li.className = "done";
      else if (i === comboIndex) li.className = "active";
      const name = document.createElement("span");
      name.className = "choice-name";
      name.textContent = j.name + (j.alias ? " (" + j.alias.toLowerCase() + ")" : "");
      const seq = document.createElement("span");
      seq.className = "choice-seq";
      seq.textContent = data.memory && !done ? j.keys.map(() => "?").join(" ") : j.keys.join(" ");
      const time = document.createElement("span");
      time.className = "step-time";
      time.textContent = done ? "Concluído: " + ms(comboSteps[i]) : (i === comboIndex ? "Agora" : "Próximo");
      li.append(name, seq, time);
      list.appendChild(li);
    });
    $("combo-best").textContent = ms(comboStats().best);
    $("combo-avg").textContent = ms(avg(comboStats().recent));
  }

  function renderStats() {
    let correct = 0, wrong = 0, completed = 0, early = 0;
    let showEarly = data.mouseMode || JUTSUS.some(j => data.stats.jutsus[j.id].early > 0);
    $("early-heading").hidden = !showEarly;
    const body = $("stats-body");
    body.replaceChildren();
    JUTSUS.forEach((j) => {
      const s = data.stats.jutsus[j.id];
      correct += s.correct;
      wrong += s.wrong;
      completed += s.count;
      early += s.early;
      const tr = document.createElement("tr");
      if (current && current.id === j.id) tr.className = "current";
      [j.name, ms(s.best), ms(avg(s.recent)), pct(s.correct, s.wrong + s.early), ...(showEarly ? [String(s.early)] : [])].forEach((value) => {
        const td = document.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    $("accuracy").textContent = pct(correct, wrong + early);
    $("streak").textContent = String(data.stats.streak);
    $("best-streak").textContent = String(data.stats.bestStreak);
    $("completed").textContent = String(completed);
  }

  function renderChoices() {
    ["list-doton", "list-other", "list-custom"].forEach((id) => $(id).replaceChildren());
    JUTSUS.forEach((j) => {
      const label = document.createElement("label");
      label.className = "choice";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = j.id;
      input.checked = data.selected.includes(j.id);
      input.addEventListener("change", () => {
        if (input.checked) {
          if (!data.selected.includes(j.id)) data.selected.push(j.id);
        } else {
          data.selected = data.selected.filter((id) => id !== j.id);
        }
        selectionChanged();
      });
      const text = document.createElement("span");
      const name = document.createElement("span");
      name.className = "choice-name";
      name.textContent = j.name + (j.alias ? " (" + j.alias.toLowerCase() + ")" : "");
      const seq = document.createElement("span");
      seq.className = "choice-seq";
      seq.dataset.seq = j.id;
      seq.textContent = data.memory ? j.keys.map(() => "?").join(" ") : j.keys.join(" ");
      text.append(name, seq);
      label.append(input, text);
      $(j.custom ? "list-custom" : j.doton ? "list-doton" : "list-other").appendChild(label);
    });
    [["list-doton","group-doton"],["list-other","group-other"],["list-custom","group-custom"]].forEach(([list, group]) => { $(group).hidden = !$(list).children.length; });
  }

  function selectionChanged() {
    save();
    if (mode !== "free") return;
    if (!current || !data.selected.includes(current.id) || phase === "success") {
      if (phase === "success") clearTransition();
      begin(pickFree(true));
    }
  }

  function renderSound() {
    $("mute").textContent = data.muted ? "Som: desligado" : "Som: ligado";
    $("mute").setAttribute("aria-pressed", String(data.muted));
    $("mute").setAttribute("aria-label", data.muted ? "Ligar o som" : "Desligar o som");
  }

  function releaseFocus() {
    if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
  }

  document.addEventListener("keydown", (event) => {
    if (view !== "train" || $("share-dialog").open || $("ninja-dialog").open) return;
    const focused = event.target;
    if (focused instanceof HTMLElement && (focused.isContentEditable || ["TEXTAREA", "SELECT"].includes(focused.tagName) ||
        (focused.tagName === "INPUT" && !["checkbox", "radio", "button"].includes(focused.type)))) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (event.repeat) {
      if (typeof event.key === "string" && event.key.length === 1) event.preventDefault();
      return;
    }

    const target = event.target;
    const control = target instanceof HTMLElement && (target.tagName === "BUTTON" || target.tagName === "INPUT");

    if (event.key === "Enter") {
      if (control) return;
      if (phase === "combo-done") {
        event.preventDefault();
        restart();
      }
      return;
    }
    if (control && event.key === " " || event.key === "Tab") return;
    if (typeof event.key !== "string" || event.key.length !== 1) return;

    if (phase === "empty" || phase === "combo-done") return;

    if (data.mouseMode) {
      event.preventDefault();
      if (!holding || holdFailed) {
        showMouseWarning();
        return;
      }
      if (sealsDone) {
        feedback("Solta o botão pra lançar.", "good");
        return;
      }
    }
    if (phase === "success" || phase === "error") advance();
    const key = normalizeKey(event) || event.key.toUpperCase();
    if (current && key !== current.keys[position]) visualErrorIndex = position;
    event.preventDefault();
    handleKey(key);
  });

  function setMode(next) {
    if (mode === next && view === "train") return;
    mode = next;
    view = "train";
    closeAsk();
    resetCombo();
    restart();
  }

  $("mode-free").addEventListener("click", () => setMode("free"));
  $("mode-combo").addEventListener("click", () => setMode("combo"));
  $("skip").addEventListener("click", restart);
  $("again").addEventListener("click", restart);

  $("select-doton").addEventListener("click", () => {
    data.selected = defaults();
    renderChoices();
    selectionChanged();
  });
  $("select-all").addEventListener("click", () => {
    data.selected = JUTSUS.map((j) => j.id);
    renderChoices();
    selectionChanged();
  });
  $("mute").addEventListener("click", () => {
    data.muted = !data.muted;
    save();
    renderSound();
  });
  $("memory").addEventListener("change", () => {
    data.memory = $("memory").checked;
    save();
    renderChoices();
    render();
  });

  $("reset").addEventListener("click", () => { $("reset-confirm").hidden = false; });
  $("reset-no").addEventListener("click", () => { $("reset-confirm").hidden = true; });
  $("reset-yes").addEventListener("click", () => {
    data.stats = emptyStats();
    save();
    $("reset-confirm").hidden = true;
    $("last-time").textContent = "--";
    clearLastCast();
    restart();
  });

  document.addEventListener("click", (event) => {
    if (event.detail === 0 || view !== "train" || $("share-dialog").open || $("ninja-dialog").open) return;
    const target = event.target;
    if (target instanceof Element && target.closest("button, input, label")) {
      setTimeout(releaseFocus, 0);
    }
  });

  function loop() {
    if ((phase === "typing" && (startedAt !== null || holding)) || (mode === "combo" && comboStart !== null && phase !== "combo-done")) {
      renderTimers();
    }
    requestAnimationFrame(loop);
  }


  let editingJutsu = null;
  let editingCombo = null;
  let comboDraft = [];

  function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== "") node.textContent = text;
    return node;
  }
  function action(text, fn, className = "") {
    const b = el("button", "button small-button " + className, text);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  function newId(prefix) {
    let id;
    do {
      id = prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
    } while (JUTSUS.some(j => j.id === id) || data.combos.some(c => c.id === id) || data.stats.jutsus[id] || data.stats.combos[id]);
    return id;
  }
  function status(id, text, bad = false) {
    $(id).textContent = text;
    $(id).className = "form-status " + (bad ? "bad" : "good");
  }
  function cleanName(value) {
    return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  }
  function validName(value) {
    return value.length > 0 && value.length <= 60 &&
      !/[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u200D\u20E3\u0000-\u001F\u007F]/u.test(value);
  }
  function parseKeys(text) {
    const upper = text.toUpperCase().trim();
    if (!upper) return { error: "Informe pelo menos uma tecla." };
    if (!/^[A-Z0-9\s,+-]+$/.test(upper)) return { error: "Use somente letras ou números." };
    const keys = upper.replace(/[\s,+-]/g, "").split("").filter(Boolean);
    if (!keys.length) return { error: "Informe pelo menos uma tecla." };
    if (keys.length > 30) return { error: "Máximo de 30 teclas." };
    return { keys };
  }
  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  let confirmation = null;
  function ask(text, yesText, fn) {
    $("manage-confirm-text").textContent = text;
    $("manage-confirm-yes").textContent = yesText;
    confirmation = fn;
    ($("share-dialog").open ? $("share-dialog") : $("manage-main-slot")).appendChild($("manage-confirm"));
    $("manage-confirm").hidden = false;
    $("manage-confirm").scrollIntoView({ block: "nearest" });
    $("manage-confirm-no").focus({ preventScroll: true });
  }
  function closeAsk() {
    confirmation = null;
    $("manage-confirm").hidden = true;
  }
  $("manage-confirm-yes").addEventListener("click", () => {
    const fn = confirmation;
    closeAsk();
    if (fn) fn();
  });
  $("manage-confirm-no").addEventListener("click", closeAsk);

  function changed(messageId, message) {
    JUTSUS.forEach(j => {
      if (!data.stats.jutsus[j.id]) data.stats.jutsus[j.id] = emptyJutsu();
    });
    data.combos.forEach(c => {
      if (!data.stats.combos[c.id]) data.stats.combos[c.id] = emptyRecord();
    });
    if (!data.combos.some(c => c.id === data.activeCombo)) {
      data.activeCombo = data.combos.length ? data.combos[0].id : null;
    }
    data.selected = data.selected.filter(id => byId(id));
    save();
    renderChoices();
    renderManage();
    restart();
    if (messageId) status(messageId, message);
  }

  function comboAffected(jutsuIds) {
    data.combos.forEach(c => {
      if (c.steps.some(id => jutsuIds.includes(id))) data.stats.combos[c.id] = emptyRecord();
    });
  }

  function renderCapture() {
    const parsed = parseKeys($("jutsu-keys").value);
    const keys = parsed.keys || [];
    $("capture-keys").textContent = keys.length ? keys.join(" ") : "Clica aqui e aperta";
  }

  function resetJutsuForm() {
    editingJutsu = null;
    $("jutsu-form").reset();
    $("jutsu-form-title").textContent = "Novo jutsu";
    $("jutsu-save").textContent = "Adicionar jutsu";
    $("jutsu-cancel").hidden = true;
    renderCapture();
  }

  function editJutsu(j) {
    editingJutsu = j.id;
    $("jutsu-name-input").value = j.name;
    $("jutsu-keys").value = j.keys.join(" ");
    $("jutsu-form-title").textContent = "Editar jutsu";
    $("jutsu-save").textContent = "Salvar";
    $("jutsu-cancel").hidden = false;
    status("jutsu-status", "");
    renderCapture();
    renderManage();
    $("jutsu-name-input").focus();
  }

  $("jutsu-keys").addEventListener("input", renderCapture);
  $("capture").addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (event.key === "Tab" || event.key === "Escape") {
      if (event.key === "Escape") $("capture").blur();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      $("jutsu-form").requestSubmit();
      return;
    }
    if (event.key === "Backspace") {
      event.preventDefault();
      const parsed = parseKeys($("jutsu-keys").value);
      const keys = parsed.keys || [];
      keys.pop();
      $("jutsu-keys").value = keys.join(" ");
      renderCapture();
      return;
    }
    const key = normalizeKey(event);
    if (key || (typeof event.key === "string" && event.key.length === 1)) event.preventDefault();
    if (event.repeat) return;
    if (!key) {
      if (typeof event.key === "string" && event.key.length === 1) status("jutsu-status", "Use somente letras ou números.", true);
      return;
    }
    const existing = $("jutsu-keys").value.trim();
    const parsed = existing ? parseKeys(existing) : { keys: [] };
    if (parsed.error) {
      status("jutsu-status", parsed.error, true);
      return;
    }
    if (parsed.keys.length >= 30) {
      status("jutsu-status", "Máximo de 30 teclas.", true);
      return;
    }
    $("jutsu-keys").value = [...parsed.keys, key].join(" ");
    status("jutsu-status", "");
    renderCapture();
  });
  $("capture-clear").addEventListener("click", () => {
    $("jutsu-keys").value = "";
    renderCapture();
  });
  $("jutsu-cancel").addEventListener("click", () => {
    resetJutsuForm();
    status("jutsu-status", "");
    renderManage();
  });

  $("jutsu-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = cleanName($("jutsu-name-input").value);
    const parsed = parseKeys($("jutsu-keys").value);
    if (!validName(name)) {
      status("jutsu-status", "Coloca um nome de até 60 letras, sem emoji.", true);
      return;
    }
    if (parsed.error) {
      status("jutsu-status", parsed.error, true);
      return;
    }
    let message;
    if (editingJutsu && byId(editingJutsu)) {
      const j = byId(editingJutsu);
      if (j.name !== name) j.alias = "";
      if (!same(j.keys, parsed.keys)) {
        comboAffected([j.id]);
      }
      j.name = name;
      j.keys = parsed.keys;
      message = "Jutsu salvo.";
    } else {
      if (JUTSUS.length >= 200) {
        status("jutsu-status", "Limite de 200 jutsus atingido.", true);
        return;
      }
      const id = newId("jutsu");
      JUTSUS.push({ id, name, alias: "", keys: parsed.keys, doton: false, custom: true });
      data.selected.push(id);
      message = "Jutsu adicionado.";
    }
    resetJutsuForm();
    changed("jutsu-status", message);
  });

  function deleteJutsu(j) {
    const used = data.combos.filter(c => c.steps.includes(j.id));
    let text = 'Apagar o jutsu "' + j.name + '" e os tempos dele?';
    if (used.length) text += " Sai também dos combos: " + used.map(c => c.name).join(", ") + ".";
    ask(text, "Apagar jutsu", () => {
      comboAffected([j.id]);
      data.combos.forEach(c => { c.steps = c.steps.filter(id => id !== j.id); });
      const index = JUTSUS.findIndex(x => x.id === j.id);
      if (index >= 0) JUTSUS.splice(index, 1);
      delete data.stats.jutsus[j.id];
      comboDraft = comboDraft.filter(id => id !== j.id);
      if (editingJutsu === j.id) resetJutsuForm();
      changed("jutsu-status", "Jutsu apagado.");
    });
  }

  function removeMissingFromCombos(clearIds) {
    comboAffected(clearIds);
    data.combos.forEach(c => { c.steps = c.steps.filter(id => byId(id)); });
    comboDraft = comboDraft.filter(id => byId(id));
  }

  $("restore-jutsus").addEventListener("click", () => {
    ask("Voltar pros 8 jutsus padrão? Os que você criou vão sumir da lista e dos combos.", "Restaurar padrão", () => {
      const original = copy(DEFAULT_JUTSUS);
      const changedIds = [];
      const union = new Set([...JUTSUS.map(j => j.id), ...original.map(j => j.id)]);
      union.forEach(id => {
        const before = byId(id);
        const after = original.find(j => j.id === id);
        if (!before || !after || !same(before.keys, after.keys)) changedIds.push(id);
      });
      JUTSUS.splice(0, JUTSUS.length, ...original);
      removeMissingFromCombos(changedIds);
      Object.keys(data.stats.jutsus).forEach(id => {
        if (!byId(id)) delete data.stats.jutsus[id];
      });
      data.selected = defaults();
      resetJutsuForm();
      changed("jutsu-status", "Jutsus padrão de volta.");
    });
  });

  function resetComboForm() {
    editingCombo = null;
    comboDraft = [];
    $("combo-form").reset();
    $("combo-form-title").textContent = "Novo combo";
    $("combo-save").textContent = "Adicionar combo";
    $("combo-cancel").hidden = true;
    renderComboDraft();
  }

  function renderComboDraft() {
    const list = $("combo-draft");
    list.replaceChildren();
    $("combo-draft-empty").hidden = comboDraft.length > 0;
    comboDraft.forEach((id, i) => {
      const j = byId(id);
      if (!j) return;
      const li = el("li", "draft-item");
      const info = el("div", "manage-info");
      info.append(el("strong", "", (i + 1) + ". " + j.name), el("span", "choice-seq", j.keys.join(" ")));
      const buttons = el("div", "manage-actions");
      const up = action("Subir", () => {
        [comboDraft[i - 1], comboDraft[i]] = [comboDraft[i], comboDraft[i - 1]];
        renderComboDraft();
      });
      up.disabled = i === 0;
      up.setAttribute("aria-label", "Subir jutsu " + (i + 1));
      const down = action("Descer", () => {
        [comboDraft[i + 1], comboDraft[i]] = [comboDraft[i], comboDraft[i + 1]];
        renderComboDraft();
      });
      down.disabled = i === comboDraft.length - 1;
      down.setAttribute("aria-label", "Descer jutsu " + (i + 1));
      const remove = action("Remover", () => {
        comboDraft.splice(i, 1);
        renderComboDraft();
      }, "danger");
      remove.setAttribute("aria-label", "Remover jutsu " + (i + 1));
      buttons.append(up, down, remove);
      li.append(info, buttons);
      list.appendChild(li);
    });
  }

  $("combo-add").addEventListener("click", () => {
    const id = $("combo-jutsu").value;
    if (!byId(id)) {
      status("combo-status", "Crie um jutsu antes de montar o combo.", true);
      return;
    }
    if (comboDraft.length >= 50) {
      status("combo-status", "Máximo de 50 jutsus.", true);
      return;
    }
    comboDraft.push(id);
    status("combo-status", "");
    renderComboDraft();
  });
  $("combo-cancel").addEventListener("click", () => {
    resetComboForm();
    status("combo-status", "");
    renderManage();
  });
  $("combo-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = cleanName($("combo-name-input").value);
    if (!validName(name)) {
      status("combo-status", "Coloca um nome de até 60 letras, sem emoji.", true);
      return;
    }
    if (!comboDraft.length || comboDraft.some(id => !byId(id))) {
      status("combo-status", "Coloca pelo menos um jutsu.", true);
      return;
    }
    const existing = data.combos.find(c => c.id === editingCombo);
    if (existing) {
      if (!same(existing.steps, comboDraft)) data.stats.combos[existing.id] = emptyRecord();
      existing.name = name;
      existing.steps = [...comboDraft];
    } else {
      if (data.combos.length >= 100) {
        status("combo-status", "Limite de 100 combos atingido.", true);
        return;
      }
      const id = newId("combo");
      data.combos.push({ id, name, steps: [...comboDraft] });
      if (!data.activeCombo) data.activeCombo = id;
    }
    resetComboForm();
    changed("combo-status", existing ? "Combo atualizado." : "Combo adicionado.");
  });

  $("restore-combo").addEventListener("click", () => {
    ask("Voltar o combo de Doton e os 3 jutsus dele pro padrão?", "Restaurar combo", () => {
      const def = copy(DEFAULT_COMBO);
      def.steps.forEach(id => {
        const original = copy(DEFAULT_JUTSUS.find(j => j.id === id));
        const index = JUTSUS.findIndex(j => j.id === id);
        if (index < 0 || !same(JUTSUS[index].keys, original.keys)) comboAffected([id]);
        if (index < 0) {
          JUTSUS.push(original);
          data.selected.push(id);
        } else {
          JUTSUS[index] = original;
        }
      });
      const index = data.combos.findIndex(c => c.id === def.id);
      if (index < 0) data.combos.unshift(def);
      else {
        if (!same(data.combos[index].steps, def.steps)) data.stats.combos[def.id] = emptyRecord();
        data.combos[index] = def;
      }
      data.activeCombo = def.id;
      resetComboForm();
      resetJutsuForm();
      changed("combo-status", "Combo padrão restaurado.");
    });
  });

  function fillSelect(select, items, value) {
    select.replaceChildren();
    items.forEach(item => {
      const option = el("option", "", item.label);
      option.value = item.id;
      select.appendChild(option);
    });
    if (items.some(i => i.id === value)) select.value = value;
    select.disabled = items.length === 0;
  }

  function renderManage() {
    const list = $("manage-jutsus-list");
    list.replaceChildren();
    if (!JUTSUS.length) list.appendChild(el("p", "muted", "Nenhum jutsu aqui."));
    JUTSUS.forEach(j => {
      const item = el("div", "manage-item" + (editingJutsu === j.id ? " editing" : ""));
      item.dataset.id = j.id;
      const info = el("div", "manage-info");
      info.append(el("strong", "", j.name + (j.alias ? " (" + j.alias.toLowerCase() + ")" : "")), el("span", "choice-seq", j.keys.join(" ")));
      const buttons = el("div", "manage-actions");
      const edit = action("Editar", () => editJutsu(j));
      edit.dataset.action = "edit";
      const del = action("Apagar", () => deleteJutsu(j), "danger");
      del.dataset.action = "delete";
      edit.setAttribute("aria-label", "Editar " + j.name);
      del.setAttribute("aria-label", "Apagar " + j.name);
      buttons.append(edit, del);
      item.append(info, buttons);
      list.appendChild(item);
    });

    const combos = $("manage-combos-list");
    combos.replaceChildren();
    if (!data.combos.length) combos.appendChild(el("p", "muted", "Nenhum combo aqui."));
    data.combos.forEach(c => {
      const item = el("div", "manage-item combo-manage" + (editingCombo === c.id ? " editing" : ""));
      item.dataset.id = c.id;
      const info = el("div", "manage-info");
      info.append(
        el("strong", "", c.name),
        el("span", "combo-description", c.steps.length ? c.steps.map(id => byId(id).name).join(" > ") : "Combo vazio.")
      );
      const buttons = el("div", "manage-actions");
      const train = action("Treinar", () => {
        data.activeCombo = c.id;
        save();
        mode = "combo";
        view = "train";
        restart();
        window.scrollTo(0, 0);
      });
      train.disabled = !c.steps.length;
      const edit = action("Editar", () => {
        editingCombo = c.id;
        comboDraft = [...c.steps];
        $("combo-name-input").value = c.name;
        $("combo-form-title").textContent = "Editar combo";
        $("combo-save").textContent = "Salvar";
        $("combo-cancel").hidden = false;
        status("combo-status", "");
        renderManage();
        $("combo-name-input").focus();
      });
      edit.dataset.action = "edit";
      const del = action("Apagar", () => {
        ask('Apagar o combo "' + c.name + '"?', "Apagar combo", () => {
          data.combos = data.combos.filter(x => x.id !== c.id);
          delete data.stats.combos[c.id];
          if (editingCombo === c.id) resetComboForm();
          changed("combo-status", "Combo apagado.");
        });
      }, "danger");
      del.dataset.action = "delete";
      buttons.append(train, edit, del);
      item.append(info, buttons);
      combos.appendChild(item);
    });

    fillSelect($("combo-jutsu"), JUTSUS.map(j => ({ id: j.id, label: j.name + " (" + j.keys.join(" ") + ")" })), $("combo-jutsu").value);
    $("combo-add").disabled = !JUTSUS.length;
    renderComboDraft();
  }

  $("combo-select").addEventListener("change", () => {
    data.activeCombo = $("combo-select").value;
    save();
    restart();
    $("combo-select").blur();
  });

  function exportObject() {
    return {
      app: "treino-selos",
      version: 1,
      jutsus: copy(JUTSUS),
      combos: copy(data.combos),
      selected: [...data.selected],
      activeCombo: data.activeCombo
    };
  }
  function encode(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return "SELOS1:" + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decode(text) {
    if (text.length > 1000000) throw new Error("Texto grande demais.");
    const value = text.trim();
    if (!value) throw new Error("Cola um código ou escolhe um arquivo.");
    let obj;
    try {
      if (value.startsWith("{")) obj = JSON.parse(value);
      else if (value.startsWith("SELOS1:")) {
        const encoded = value.slice(7).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
        const binary = atob(encoded);
        const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
        obj = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      } else throw new Error("Formato inválido.");
    } catch (_) {
      throw new Error("Não foi possível ler. Confere o código ou o arquivo.");
    }
    return validateSetup(obj);
  }

  function validateSetup(obj) {
    const fail = () => { throw new Error("Esses dados não servem pra este treino."); };
    if (!obj || typeof obj !== "object" || !["treino-selos", "treino-selos-nwe"].includes(obj.app) || obj.version !== 1) fail();
    if (!Array.isArray(obj.jutsus) || obj.jutsus.length > 200 || !Array.isArray(obj.combos) || obj.combos.length > 100) fail();
    const jutsuIds = new Set();
    const jutsus = obj.jutsus.map(j => {
      if (!j || !validId(j.id) || jutsuIds.has(j.id)) fail();
      jutsuIds.add(j.id);
      const name = cleanName(j.name);
      if (!validName(name) || !Array.isArray(j.keys) || !j.keys.length || j.keys.length > 30) fail();
      const keys = j.keys.map(k => typeof k === "string" ? k.toUpperCase() : "");
      if (keys.some(k => !/^[A-Z0-9]$/.test(k))) fail();
      const alias = j.alias === undefined ? "" : cleanName(j.alias);
      if (alias && !validName(alias)) fail();
      const result = { id: j.id, name, alias, keys, doton: j.doton === true };
      if (j.custom === true) result.custom = true;
      return result;
    });
    const comboIds = new Set();
    const combos = obj.combos.map(c => {
      if (!c || !validId(c.id) || comboIds.has(c.id)) fail();
      comboIds.add(c.id);
      const name = cleanName(c.name);
      if (!validName(name) || !Array.isArray(c.steps) || c.steps.length > 50 || c.steps.some(id => !jutsuIds.has(id))) fail();
      return { id: c.id, name, steps: [...c.steps] };
    });
    const selected = Array.isArray(obj.selected)
      ? [...new Set(obj.selected.filter(id => jutsuIds.has(id)))]
      : jutsus.map(j => j.id);
    const activeCombo = comboIds.has(obj.activeCombo) ? obj.activeCombo : (combos.length ? combos[0].id : null);
    return { jutsus, combos, selected, activeCombo };
  }

  function applySetup(setup) {
    const oldJutsus = new Map(JUTSUS.map(j => [j.id, j]));
    const oldCombos = new Map(data.combos.map(c => [c.id, c]));
    const nextJutsuStats = {};
    const nextComboStats = {};
    const changedKeys = new Set();

    setup.jutsus.forEach(j => {
      const old = oldJutsus.get(j.id);
      if (old && same(old.keys, j.keys) && data.stats.jutsus[j.id]) nextJutsuStats[j.id] = data.stats.jutsus[j.id];
      else {
        nextJutsuStats[j.id] = emptyJutsu();
        changedKeys.add(j.id);
      }
    });
    setup.combos.forEach(c => {
      const old = oldCombos.get(c.id);
      nextComboStats[c.id] = old && same(old.steps, c.steps) && !c.steps.some(id => changedKeys.has(id)) && data.stats.combos[c.id]
        ? data.stats.combos[c.id] : emptyRecord();
    });
    data.jutsus = copy(setup.jutsus);
    JUTSUS = data.jutsus;
    data.combos = copy(setup.combos);
    data.selected = [...setup.selected];
    data.activeCombo = setup.activeCombo;
    data.stats.jutsus = nextJutsuStats;
    data.stats.combos = nextComboStats;
    data.stats.streak = 0;
    resetJutsuForm();
    resetComboForm();
    $("last-time").textContent = "--";
    changed("share-status", "Importado: " + setup.jutsus.length + " jutsus e " + setup.combos.length + " combos.");
    $("import-text").value = "";
    $("import-file").value = "";
    updateShare();
  }

  function importText(text) {
    try {
      const setup = decode(text);
      status("share-status", "");
      ask("Importar " + setup.jutsus.length + " jutsus e " + setup.combos.length + " combos? Vai trocar suas listas.", "Trocar", () => applySetup(setup));
    } catch (error) {
      closeAsk();
      status("share-status", error.message || "Não deu pra importar.", true);
    }
  }

  function updateShare() {
    $("export-text").value = encode(exportObject());
  }
  function openShare() {
    cancelHold();
    updateShare();
    status("share-status", "");
    $("import-text").value = "";
    $("import-file").value = "";
    closeAsk();
    $("share-dialog").showModal();
  }
  $("share-open").addEventListener("click", openShare);
  $("share-close").addEventListener("click", () => $("share-dialog").close());

  $("export-copy").addEventListener("click", async () => {
    updateShare();
    try {
      await navigator.clipboard.writeText($("export-text").value);
      status("share-status", "Código copiado.");
    } catch (_) {
      $("export-text").focus();
      $("export-text").select();
      status("share-status", "Código selecionado. Use Ctrl + C para copiar.");
    }
  });
  $("export-text").addEventListener("click", () => $("export-text").select());

  $("export-file").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(exportObject(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "treino-selos.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status("share-status", "Arquivo baixado.");
  });
  $("import-button").addEventListener("click", () => importText($("import-text").value));
  $("import-file").addEventListener("change", async () => {
    const file = $("import-file").files[0];
    if (!file) return;
    try {
      if (file.size > 1000000) throw new Error("O arquivo é grande demais.");
      importText(await file.text());
    } catch (error) {
      status("share-status", error.message || "Não foi possível ler o arquivo.", true);
    } finally {
      $("import-file").value = "";
    }
  });

  $("nav-jutsus").addEventListener("click", () => openView("jutsus"));
  $("nav-combos").addEventListener("click", () => openView("combos"));
  $("goto-jutsus").addEventListener("click", () => openView("jutsus"));
  $("goto-combos").addEventListener("click", () => openView("combos"));

  function openView(next) {
    view = next;
    closeAsk();
    restart();
    renderManage();
    window.scrollTo(0, 0);
  }
$("share-dialog").addEventListener("close", () => {
  closeAsk();
  $("manage-main-slot").appendChild($("manage-confirm"));
});
$("manage-main-slot").appendChild($("manage-confirm"));

  const RANK_URL = "https://faahtkdniowczjtwvsha.supabase.co/rest/v1/ranking";
  const RANK_KEY = "sb_publishable_QPXRm-BPMPJ8dpdoI7SkDQ_ssfGoQOR";
  const NINJA_STORE = "treino-selos-ninja";
  const PB_STORE = "treino-selos-ranking-v1";

  function ninjaLength(value) { return Array.from(value).length; }
  function validNinja(value) { return typeof value === "string" && ninjaLength(value) >= 2 && ninjaLength(value) <= 24; }
  function sameNinja(a, b) { return a.normalize("NFC").toLocaleLowerCase("pt-BR") === b.normalize("NFC").toLocaleLowerCase("pt-BR"); }

  let ninja = "";
  try {
    const stored = localStorage.getItem(NINJA_STORE);
    if (validNinja(stored)) ninja = stored;
  } catch (_) {}

  let rankBests = new Map();
  function readRankBests() {
    try {
      const raw = localStorage.getItem(PB_STORE);
      if (raw === null) return;
      const stored = JSON.parse(raw);
      if (!Array.isArray(stored)) return;
      const next = new Map();
      stored.forEach(item => {
        if (Array.isArray(item) && typeof item[0] === "string" && item[1] &&
            typeof item[1].time === "number" && Number.isFinite(item[1].time)) {
          next.set(item[0], { time: item[1].time, pending: item[1].pending === true });
        }
      });
      rankBests.forEach((value, key) => {
        const other = next.get(key);
        if (!other || value.time < other.time) next.set(key, value);
        else if (value.time === other.time && !value.pending) other.pending = false;
      });
      rankBests = next;
    } catch (_) {}
  }
  function saveRankBests() {
    try { localStorage.setItem(PB_STORE, JSON.stringify(Array.from(rankBests.entries()))); } catch (_) {}
  }
  readRankBests();

  async function rankRequest(query = "", body = null) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const headers = { apikey: RANK_KEY, Authorization: "Bearer " + RANK_KEY };
      const options = { method: "GET", headers, signal: controller.signal, cache: "no-store" };
      if (body) {
        headers["Content-Type"] = "application/json";
        headers.Prefer = "return=minimal";
        options.method = "POST";
        options.body = JSON.stringify(body);
      }
      const response = await fetch(RANK_URL + (query ? "?" + query : ""), options);
      if (!response.ok) throw new Error("Ranking " + response.status);
      return body ? null : await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  function rankNotice(text) {
    $("rank-notice").textContent = text;
    $("rank-notice").hidden = !text;
  }

  let sendingRanks = null;
  function flushRanks() {
    if (sendingRanks) return sendingRanks;
    sendingRanks = (async () => {
      readRankBests();
      let sent = false;
      try {
        for (const [id, value] of Array.from(rankBests.entries())) {
          if (!value.pending) continue;
          const [name, jutsu, modo, sequencia] = JSON.parse(id);
          const body = { ninja: name, jutsu, modo, tempo_ms: value.time };
          if (typeof sequencia === "string" && sequencia) body.sequencia = sequencia;
          await rankRequest("", body);
          sent = true;
          const latest = rankBests.get(id);
          if (latest && latest.time === value.time) {
            latest.pending = false;
            saveRankBests();
          } else if (latest && latest.time < value.time) {
            latest.pending = true;
            saveRankBests();
          }
        }
        rankNotice("");
      } catch (_) {
        rankNotice(navigator.onLine
          ? "Não deu pra mandar seu recorde pro ranking. Ele ficou salvo aqui e vai de novo depois."
          : "Sem internet. Seu recorde ficou salvo aqui e vai pro ranking depois.");
      } finally {
        sendingRanks = null;
      }
      const pending = Array.from(rankBests.values()).some(v => v.pending);
      if (sent && pending && !$("rank-notice").textContent) flushRanks();
      if (sent && view === "ranking") loadRanking(false);
    })();
    return sendingRanks;
  }

  function submitRank(name, modo, time, sequencia) {
    time = Math.round(time);
    if (!ninja || !Number.isFinite(time) || time < 150) return;
    if (time > 60000) {
      rankNotice("O ranking aceita tempos de até 60 segundos.");
      return;
    }
    if (!name || ninjaLength(name) > 40) {
      rankNotice("O ranking aceita nomes de jutsus e combos com até 40 letras.");
      return;
    }
    if ($("rank-notice").textContent && /O ranking aceita/.test($("rank-notice").textContent)) rankNotice("");
    readRankBests();
    const existingPlayer = Array.from(rankBests.keys()).map(k => JSON.parse(k)[0]).find(n => sameNinja(n, ninja));
    const id = JSON.stringify([existingPlayer || ninja, name, modo, sequencia || ""]);
    const previous = rankBests.get(id);
    if (previous && time >= previous.time) {
      if (Array.from(rankBests.values()).some(v => v.pending)) flushRanks();
      return;
    }
    rankBests.set(id, { time, pending: true });
    saveRankBests();
    const wasSending = sendingRanks;
    if (wasSending) {
      wasSending.then(() => {
        if (Array.from(rankBests.values()).some(v => v.pending)) flushRanks();
      });
    } else flushRanks();
  }

  let rankMode = "livre";
  let rankName = "";
  let rankVersion = null;
  let rankRequestId = 0;
  let rankRows = [];
  const remoteRankNames = { livre: new Set(), combo: new Set(), mouse: new Set() };
  const UNKNOWN_VERSION = "?";

  const keyText = (keys) => Array.isArray(keys) ? keys.map(k => String(k).toUpperCase()).join("") : "";
  function jutsuSequence(j) { return j ? keyText(j.keys) : ""; }
  function comboSequence(c) {
    if (!c || !Array.isArray(c.steps)) return "";
    const parts = c.steps.map(id => jutsuSequence(byId(id)));
    return parts.some(p => !p) ? "" : parts.join("/");
  }
  function rowVersion(row) {
    return typeof row.sequencia === "string" && row.sequencia ? row.sequencia : UNKNOWN_VERSION;
  }
  function showSequence(seq, modo) {
    if (seq === UNKNOWN_VERSION) return "Versão desconhecida";
    const spaced = part => Array.from(part).join(" ");
    return modo === "combo" ? seq.split("/").map(spaced).join("  /  ") : spaced(seq);
  }
  // Versão padrão de um nome: a sequência original, se o nome é de um jutsu ou combo padrão.
  // Pra nomes criados pelos jogadores, a sequência que você usa com esse nome; se não tiver, null.
  function standardSequence(modo, name) {
    if (!name) return null;
    if (modo === "combo") {
      if (name === DEFAULT_COMBO.name) {
        return DEFAULT_COMBO.steps.map(id => keyText((DEFAULT_JUTSUS.find(j => j.id === id) || {}).keys)).join("/");
      }
      const mine = data.combos.find(c => c.name === name);
      return mine ? comboSequence(mine) || null : null;
    }
    const def = DEFAULT_JUTSUS.find(j => j.name === name);
    if (def) return keyText(def.keys);
    const mine = JUTSUS.find(j => j.name === name);
    return mine ? jutsuSequence(mine) || null : null;
  }

  function localRankNames(modo) {
    const items = modo === "combo" ? data.combos : JUTSUS;
    const names = items.map(i => i.name);
    const defaultsNames = modo === "combo" ? [DEFAULT_COMBO.name] : DEFAULT_JUTSUS.map(j => j.name);
    return Array.from(new Set(names.concat(defaultsNames)));
  }

  function fillRankChoices() {
    const local = localRankNames(rankMode);
    const all = Array.from(new Set(local.concat(Array.from(remoteRankNames[rankMode]))));
    if (!all.includes(rankName)) rankName = all[0] || "";
    $("rank-jutsu-label").textContent = rankMode === "combo" ? "Combo" : "Jutsu";
    fillSelect($("rank-jutsu"), all.map(n => ({ id: n, label: n })), rankName);
    $("rank-mode").value = rankMode;
  }

  function versionChoices() {
    const counts = new Map();
    rankRows.forEach(row => {
      const v = rowVersion(row);
      counts.set(v, (counts.get(v) || 0) + 1);
    });
    const standard = standardSequence(rankMode, rankName);
    const known = Array.from(counts.keys()).filter(v => v !== UNKNOWN_VERSION)
      .sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b));
    let fallback = standard;
    if (!fallback) fallback = known[0] || (counts.has(UNKNOWN_VERSION) ? UNKNOWN_VERSION : null);
    const list = [];
    if (standard) list.push(standard);
    known.forEach(v => { if (!list.includes(v)) list.push(v); });
    if (counts.has(UNKNOWN_VERSION)) list.push(UNKNOWN_VERSION);
    if (!list.length && fallback) list.push(fallback);
    return { list, standard, fallback, counts };
  }

  function fillRankVersions() {
    const info = versionChoices();
    if (rankVersion === null || !info.list.includes(rankVersion)) rankVersion = info.fallback;
    const items = info.list.map(v => {
      let label;
      if (v === UNKNOWN_VERSION) label = "Versão desconhecida (tempos antigos)";
      else if (v === info.standard) label = "Padrão: " + showSequence(v, rankMode);
      else label = "Versão diferente: " + showSequence(v, rankMode);
      return { id: v, label };
    });
    fillSelect($("rank-version"), items, rankVersion);
    $("rank-version-field").hidden = !rankName || items.length === 0;
    const note = $("rank-version-note");
    let text = "";
    if (rankName && rankVersion === UNKNOWN_VERSION) {
      text = "Esses tempos foram marcados antes do ranking guardar as teclas, então não dá pra saber qual sequência foi usada. Eles ficam separados das outras versões.";
    } else if (rankName && rankVersion && info.standard && rankVersion !== info.standard) {
      text = "Essa versão usa teclas diferentes da padrão.";
    } else if (rankName && info.counts.has(UNKNOWN_VERSION)) {
      text = "Tempos antigos, de antes do ranking guardar as teclas, ficam em Versão desconhecida.";
    }
    note.textContent = text;
    note.hidden = !text;
  }

  function renderRanking() {
    const body = $("rank-body");
    body.replaceChildren();
    const best = new Map();
    const sorted = rankRows.filter(row => rowVersion(row) === rankVersion).sort((a, b) =>
      a.tempo_ms - b.tempo_ms || new Date(a.created_at) - new Date(b.created_at));
    sorted.forEach(row => {
      const key = row.ninja.normalize("NFC").toLocaleLowerCase("pt-BR");
      if (!best.has(key)) best.set(key, row);
    });
    const all = Array.from(best.values());
    all.slice(0, 20).forEach((row, index) => {
      const tr = document.createElement("tr");
      const mine = !!ninja && sameNinja(row.ninja, ninja);
      if (mine) tr.className = "rank-me";
      const pos = el("td", "rank-pos", String(index + 1));
      const name = el("td", "rank-name", row.ninja);
      if (mine) name.appendChild(el("span", "rank-you", "você"));
      const time = el("td", "rank-time", (row.tempo_ms / 1000).toFixed(3).replace(".", ",") + "s");
      const date = new Date(row.created_at);
      const dt = el("td", "rank-date", Number.isNaN(date.getTime()) ? "--" :
        date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }));
      tr.append(pos, name, time, dt);
      body.appendChild(tr);
    });
    $("rank-table").hidden = all.length === 0;
    const mineIndex = all.findIndex(row => ninja && sameNinja(row.ninja, ninja));
    $("rank-own").hidden = mineIndex < 20;
    if (mineIndex >= 20) {
      $("rank-own").textContent = "Você tá em " + (mineIndex + 1) + "º com " +
        (all[mineIndex].tempo_ms / 1000).toFixed(3).replace(".", ",") + "s.";
    }
    return all.length;
  }

  async function loadRanking(retry = true) {
    const requestId = ++rankRequestId;
    const modo = rankMode;
    const name = rankName;
    rankRows = [];
    renderRanking();
    if (!name) {
      $("rank-status").textContent = "Nenhum combo pra mostrar.";
      $("rank-status").hidden = false;
      $("rank-refresh").disabled = false;
      return;
    }
    $("rank-status").textContent = "Carregando...";
    $("rank-status").hidden = false;
    $("rank-refresh").disabled = true;
    try {
      if (retry && Array.from(rankBests.values()).some(v => v.pending)) flushRanks();
      const rows = [];
      let offset = 0;
      while (true) {
        const params = new URLSearchParams({
          select: "id,ninja,jutsu,modo,tempo_ms,created_at,sequencia",
          jutsu: "eq." + name,
          modo: "eq." + modo,
          order: "tempo_ms.asc,created_at.asc,id.asc",
          limit: "1000",
          offset: String(offset)
        });
        const page = await rankRequest(params.toString());
        if (requestId !== rankRequestId) return;
        if (!Array.isArray(page)) throw new Error("Resposta inválida");
        page.forEach(row => {
          if (row && typeof row.ninja === "string" && typeof row.tempo_ms === "number") rows.push(row);
        });
        if (page.length < 1000 || offset >= 20000) break;
        offset += page.length;
      }
      rankRows = rows;
      fillRankVersions();
      const shown = renderRanking();
      $("rank-status").textContent = shown ? "" : (rows.length
        ? "Ninguém marcou tempo nessa versão ainda. Olha as outras versões acima."
        : "Ninguém marcou tempo aqui ainda.");
      $("rank-status").hidden = shown > 0;
    } catch (_) {
      if (requestId !== rankRequestId) return;
      rankRows = [];
      fillRankVersions();
      renderRanking();
      $("rank-status").textContent = navigator.onLine
        ? "Não deu pra carregar o ranking. Tenta atualizar daqui a pouco."
        : "Sem internet. O treino funciona normal.";
      $("rank-status").hidden = false;
    } finally {
      if (requestId === rankRequestId) $("rank-refresh").disabled = false;
    }
  }

  async function loadOtherRankNames() {
    const modo = rankMode;
    try {
      const names = new Set();
      let offset = 0;
      while (true) {
        const params = new URLSearchParams({
          select: "jutsu", modo: "eq." + modo, order: "id.asc",
          limit: "1000", offset: String(offset)
        });
        const page = await rankRequest(params.toString());
        if (!Array.isArray(page)) return;
        page.forEach(row => { if (row && typeof row.jutsu === "string") names.add(row.jutsu); });
        if (page.length < 1000 || offset >= 9000) break;
        offset += page.length;
      }
      remoteRankNames[modo] = names;
      if (view === "ranking" && rankMode === modo) fillRankChoices();
    } catch (_) {}
  }

  function openRanking() {
    if (view !== "ranking") {
      rankMode = mode === "combo" ? "combo" : data.mouseMode ? "mouse" : "livre";
      const selected = mode === "combo" ? activeCombo() : current;
      rankName = selected ? selected.name : "";
      rankVersion = null;
    }
    view = "ranking";
    closeAsk();
    cancelHold();
    restart();
    render();
    window.scrollTo(0, 0);
    fillRankChoices();
    loadRanking();
    loadOtherRankNames();
  }

  $("nav-ranking").addEventListener("click", openRanking);
  $("rank-mode").addEventListener("change", () => {
    const previous = rankMode;
    rankMode = ["livre", "combo", "mouse"].includes($("rank-mode").value) ? $("rank-mode").value : "livre";
    if ((previous === "combo") !== (rankMode === "combo")) rankName = "";
    rankVersion = null;
    fillRankChoices();
    loadRanking(false);
    loadOtherRankNames();
  });
  $("rank-jutsu").addEventListener("change", () => {
    rankName = $("rank-jutsu").value;
    rankVersion = null;
    loadRanking(false);
  });
  $("rank-version").addEventListener("change", () => {
    rankVersion = $("rank-version").value || null;
    fillRankVersions();
    const shown = renderRanking();
    if (rankRows.length) {
      $("rank-status").textContent = shown ? "" : "Ninguém marcou tempo nessa versão ainda. Olha as outras versões acima.";
      $("rank-status").hidden = shown > 0;
    }
  });
  $("rank-refresh").addEventListener("click", () => {
    fillRankChoices();
    loadRanking();
    loadOtherRankNames();
  });
  window.addEventListener("online", () => {
    if (Array.from(rankBests.values()).some(v => v.pending)) flushRanks();
    if (view === "ranking") loadRanking(false);
  });

  function renderNinja() {
    $("ninja-display").textContent = ninja;
  }

  function openNinjaDialog() {
    cancelHold();
    const changing = !!ninja;
    $("ninja-input").value = ninja;
    $("ninja-error").textContent = "";
    $("ninja-cancel").hidden = !changing;
    $("ninja-submit").textContent = changing ? "Salvar" : "Entrar";
    $("ninja-title").textContent = changing ? "Trocar nome" : "Entrar";
    if (!$("ninja-dialog").open) $("ninja-dialog").showModal();
    $("ninja-input").focus();
    if (changing) $("ninja-input").select();
  }

  $("change-ninja").addEventListener("click", openNinjaDialog);
  $("ninja-cancel").addEventListener("click", () => {
    if (ninja) $("ninja-dialog").close();
  });
  $("ninja-dialog").addEventListener("cancel", event => {
    if (!ninja) event.preventDefault();
  });
  $("ninja-form").addEventListener("submit", event => {
    event.preventDefault();
    const value = $("ninja-input").value.trim();
    if (!validNinja(value)) {
      $("ninja-error").textContent = "Escreve um nome de 2 a 24 letras.";
      $("ninja-input").focus();
      return;
    }
    ninja = value;
    try { localStorage.setItem(NINJA_STORE, ninja); } catch (_) {}
    renderNinja();
    if (view === "ranking") renderRanking();
    $("ninja-dialog").close();
  });
  $("ninja-dialog").addEventListener("close", () => {
    if (!ninja) {
      openNinjaDialog();
      return;
    }
    releaseFocus();
  });

  function startRanking() {
    renderNinja();
    if (!ninja) openNinjaDialog();
    if (Array.from(rankBests.values()).some(v => v.pending)) setTimeout(() => flushRanks(), 0);
  }

  $("memory").checked = data.memory;
  renderChoices();
  renderManage();
  renderSound();
  begin(pickFree(false));
  try {
    if (localStorage.getItem(OLD_STORE) !== null) save();
  } catch (_) {}
  startRanking();
  requestAnimationFrame(loop);
})();
