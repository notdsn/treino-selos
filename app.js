(() => {
  "use strict";

  const JUTSUS = [
    { id: "iwakai", name: "Iwakai", alias: "", keys: ["Q", "D", "Q"], doton: true },
    { id: "dorojigoku", name: "Dorojigoku", alias: "Lama", keys: ["Q", "D", "Q", "D"], doton: true },
    { id: "doryuudan", name: "Doryuudan", alias: "Dragão", keys: ["D", "Q", "D", "Q"], doton: true },
    { id: "dochuubaku", name: "Dochuubaku", alias: "Pisão", keys: ["D", "Q", "D", "Q", "D"], doton: true },
    { id: "iryou", name: "Iryou", alias: "Cura", keys: ["F", "Q"], doton: false },
    { id: "kawarimi", name: "Kawarimi", alias: "", keys: ["D"], doton: false },
    { id: "kinobori", name: "Kinobori", alias: "", keys: ["F"], doton: false },
    { id: "nunoshibari", name: "Fuuinjutsu Nunoshibari", alias: "", keys: ["Q", "D"], doton: false }
  ];
  const COMBO = ["dorojigoku", "doryuudan", "dochuubaku"];
  const STORE = "treino-selos-nwe-v1";
  const $ = (id) => document.getElementById(id);
  const byId = (id) => JUTSUS.find((j) => j.id === id);
  const defaults = () => JUTSUS.filter((j) => j.doton).map((j) => j.id);

  function emptyJutsu() {
    return { best: null, recent: [], count: 0, correct: 0, wrong: 0 };
  }
  function emptyStats() {
    const jutsus = {};
    JUTSUS.forEach((j) => { jutsus[j.id] = emptyJutsu(); });
    return { jutsus, streak: 0, bestStreak: 0, combo: { best: null, recent: [], count: 0 } };
  }
  function load() {
    const base = { stats: emptyStats(), selected: defaults(), muted: false, memory: false };
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "null");
      if (!saved || typeof saved !== "object") return base;
      const num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
      const readRecord = (src, target) => {
        if (!src || typeof src !== "object") return;
        target.best = num(src.best) ? src.best : null;
        target.recent = Array.isArray(src.recent) ? src.recent.filter(num).slice(-10) : [];
        target.count = num(src.count) ? src.count : 0;
      };
      if (saved.stats) {
        JUTSUS.forEach((j) => {
          const src = saved.stats.jutsus && saved.stats.jutsus[j.id];
          const target = base.stats.jutsus[j.id];
          readRecord(src, target);
          if (src) {
            target.correct = num(src.correct) ? src.correct : 0;
            target.wrong = num(src.wrong) ? src.wrong : 0;
          }
        });
        readRecord(saved.stats.combo, base.stats.combo);
        base.stats.streak = num(saved.stats.streak) ? saved.stats.streak : 0;
        base.stats.bestStreak = num(saved.stats.bestStreak) ? saved.stats.bestStreak : 0;
      }
      if (Array.isArray(saved.selected)) {
        base.selected = [...new Set(saved.selected.filter((id) => JUTSUS.some((j) => j.id === id)))];
      }
      base.muted = saved.muted === true;
      base.memory = saved.memory === true;
    } catch (_) {
      // Sem acesso ao armazenamento: o treino continua funcionando.
    }
    return base;
  }

  let data = load();
  let mode = "free";
  let current = null;
  let position = 0;
  let startedAt = null;
  let shownTime = 0;
  let phase = "typing"; // typing, error, success, combo-done, empty
  let transition = null;
  let comboIndex = 0;
  let comboStart = null;
  let comboTime = 0;
  let comboErrors = 0;
  let comboSteps = [];
  let errorKey = null;
  let audio = null;

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify(data));
    } catch (_) {
      $("save-note").textContent = "Este navegador não deixou salvar. Os resultados valem só enquanto a página estiver aberta.";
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
      // O som é opcional.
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
    phase = jutsu ? "typing" : "empty";
    if (!jutsu) feedback("Marque pelo menos um jutsu para começar.");
    else feedback(mode === "combo" && comboIndex > 0 ? "Próximo. Continue com a primeira tecla." : "Comece pela primeira tecla.");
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
      begin(byId(COMBO[0]));
    } else {
      begin(pickFree(true));
    }
  }

  function advance() {
    if (phase === "success") {
      if (mode === "combo") {
        comboIndex += 1;
        begin(byId(COMBO[comboIndex]));
      } else {
        begin(pickFree(true));
      }
    } else if (phase === "error") {
      clearTransition();
      position = 0;
      startedAt = null;
      shownTime = 0;
      errorKey = null;
      phase = "typing";
      feedback("Tente de novo, começando pela primeira tecla.", "bad");
      render();
    }
  }

  function handleKey(key) {
    if (phase === "empty" || phase === "combo-done") return;
    // Uma tecla rápida durante o destaque já vale para a próxima tentativa.
    if (phase === "success" || phase === "error") advance();
    if (!current || phase !== "typing") return;

    const now = performance.now();
    if (startedAt === null) startedAt = now;
    if (mode === "combo" && comboStart === null) comboStart = now;

    const stats = data.stats.jutsus[current.id];
    if (key === current.keys[position]) {
      stats.correct += 1;
      position += 1;
      if (position === current.keys.length) {
        shownTime = Math.round(now - startedAt);
        const newBest = stats.best === null || shownTime < stats.best;
        record(stats, shownTime);
        data.stats.streak += 1;
        data.stats.bestStreak = Math.max(data.stats.bestStreak, data.stats.streak);
        $("last-time").textContent = ms(shownTime);
        beep(true);

        if (mode === "combo") {
          comboSteps[comboIndex] = shownTime;
          if (comboIndex === COMBO.length - 1) {
            comboTime = Math.round(now - comboStart);
            record(data.stats.combo, comboTime);
            phase = "combo-done";
            feedback("Combo concluído em " + ms(comboTime) + ". Aperte Enter para treinar de novo.", "good");
          } else {
            phase = "success";
            feedback("Certo, " + ms(shownTime) + ". Próximo: " + byId(COMBO[comboIndex + 1]).name + ".", "good");
            transition = setTimeout(advance, 350);
          }
        } else {
          phase = "success";
          feedback((newBest ? "Novo melhor tempo: " : "Certo: ") + ms(shownTime) + ".", "good");
          transition = setTimeout(advance, 700);
        }
      } else {
        feedback("Certo, continue.", "good");
      }
    } else {
      stats.wrong += 1;
      data.stats.streak = 0;
      if (mode === "combo") comboErrors += 1;
      errorKey = key;
      phase = "error";
      shownTime = Math.round(now - startedAt);
      feedback("Você apertou " + key + ". Recomece este jutsu pela primeira tecla.", "bad");
      beep(false);
      position = 0;
      transition = setTimeout(advance, 550);
    }
    save();
    render();
  }

  // Guarda a posição do erro apenas para mostrar a tecla vermelha.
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
    $("mode-free").classList.toggle("active", mode === "free");
    $("mode-combo").classList.toggle("active", mode === "combo");
    $("mode-free").setAttribute("aria-pressed", String(mode === "free"));
    $("mode-combo").setAttribute("aria-pressed", String(mode === "combo"));
    $("selection").hidden = mode !== "free";
    $("combo-info").hidden = mode !== "combo";
    $("combo-timer-box").hidden = mode !== "combo";
    $("again").hidden = phase !== "combo-done";
    $("skip").textContent = mode === "combo" ? "Recomeçar combo" : "Outro jutsu";
    $("skip").disabled = phase === "empty";

    if (current) {
      $("jutsu-name").textContent = current.name;
      $("jutsu-name").style.fontSize = current.name.length > 16 ? "clamp(28px, 3.5vw, 52px)" : "";
      $("jutsu-alias").textContent = current.alias;
      $("context").textContent = mode === "combo"
        ? "Combo " + (comboIndex + 1) + " de " + COMBO.length
        : (current.doton ? "Doton" : "Outros jutsus");
    } else {
      $("jutsu-name").textContent = "Nenhum jutsu marcado";
      $("jutsu-name").style.fontSize = "";
      $("jutsu-alias").textContent = "";
      $("context").textContent = "Treino Livre";
    }
    $("prompt-label").textContent = phase === "combo-done" ? "Combo concluído" : "Digite os selos de";

    // O destaque do erro usa a posição guardada antes de zerar.
    renderKeys();
    renderCombo();
    renderStats();
    renderTimers();
  }

  function renderTimers() {
    const now = performance.now();
    const running = phase === "typing" && startedAt !== null;
    setTimer("timer", running ? now - startedAt : shownTime);
    if (mode === "combo") {
      const active = comboStart !== null && phase !== "combo-done";
      setTimer("combo-timer", active ? now - comboStart : comboTime);
    }
  }

  function renderCombo() {
    const list = $("combo-list");
    list.replaceChildren();
    COMBO.forEach((id, i) => {
      const j = byId(id);
      const li = document.createElement("li");
      const done = comboSteps[i] !== undefined;
      if (done) li.className = "done";
      else if (i === comboIndex) li.className = "active";
      const name = document.createElement("span");
      name.className = "choice-name";
      name.textContent = j.name + " (" + j.alias.toLowerCase() + ")";
      const seq = document.createElement("span");
      seq.className = "choice-seq";
      seq.textContent = data.memory && !done ? j.keys.map(() => "?").join(" ") : j.keys.join(" ");
      const time = document.createElement("span");
      time.className = "step-time";
      time.textContent = done ? "Concluído: " + ms(comboSteps[i]) : (i === comboIndex ? "Agora" : "Próximo");
      li.append(name, seq, time);
      list.appendChild(li);
    });
    $("combo-best").textContent = ms(data.stats.combo.best);
    $("combo-avg").textContent = ms(avg(data.stats.combo.recent));
  }

  function renderStats() {
    let correct = 0, wrong = 0, completed = 0;
    const body = $("stats-body");
    body.replaceChildren();
    JUTSUS.forEach((j) => {
      const s = data.stats.jutsus[j.id];
      correct += s.correct;
      wrong += s.wrong;
      completed += s.count;
      const tr = document.createElement("tr");
      if (current && current.id === j.id) tr.className = "current";
      [j.name, ms(s.best), ms(avg(s.recent)), pct(s.correct, s.wrong)].forEach((value) => {
        const td = document.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    $("accuracy").textContent = pct(correct, wrong);
    $("streak").textContent = String(data.stats.streak);
    $("best-streak").textContent = String(data.stats.bestStreak);
    $("completed").textContent = String(completed);
  }

  function renderChoices() {
    ["list-doton", "list-other"].forEach((id) => $(id).replaceChildren());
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
      $(j.doton ? "list-doton" : "list-other").appendChild(label);
    });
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

    // Antes de qualquer avanço, e depois dele, guarda onde aconteceu um possível erro.
    if (phase === "success" || phase === "error") advance();
    const key = event.key.toUpperCase();
    if (current && key !== current.keys[position]) visualErrorIndex = position;
    event.preventDefault();
    handleKey(key);
  });

  function setMode(next) {
    if (mode === next) return;
    mode = next;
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
    restart();
  });

  // Depois de clicar, o teclado volta direto para o treino.
  document.addEventListener("click", (event) => {
    if (event.detail === 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest("button, input, label")) {
      setTimeout(releaseFocus, 0);
    }
  });

  function loop() {
    if ((phase === "typing" && startedAt !== null) || (mode === "combo" && comboStart !== null && phase !== "combo-done")) {
      renderTimers();
    }
    requestAnimationFrame(loop);
  }

  $("memory").checked = data.memory;
  renderChoices();
  renderSound();
  begin(pickFree(false));
  requestAnimationFrame(loop);
})();
