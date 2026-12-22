(() => {
  "use strict";

  const pages = window.BOOK_PAGES || [];
  if (!pages.length) return;

  const $ = (id) => document.getElementById(id);
  const viewer = $("viewer");
  const frame = $("pageFrame");
  const image = $("pageImage");
  const loader = $("pageLoader");
  const hotspots = $("hotspots");
  const prevBtn = $("prevBtn");
  const nextBtn = $("nextBtn");
  const pageNo = $("pageNo");
  const pageTitle = $("pageTitle");
  const progressFill = $("progressFill");
  const hint = $("hint");
  const toc = $("toc");
  const tocGrid = $("tocGrid");
  const tocScroll = $("tocScroll");
  const contentsBtn = $("contentsBtn");
  const tocClose = $("tocClose");
  const fullscreenBtn = $("fullscreenBtn");
  const zoomBtn = $("zoomBtn");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const phonePortrait = window.matchMedia("(orientation: portrait) and (max-width: 480px)");
  const phoneLandscape = window.matchMedia("(orientation: landscape) and (max-width: 950px) and (max-height: 520px)");
  const SPINNER = '<span class="spinner"></span>';

  let index = 0;
  let loadSeq = 0;
  let swipe = null;
  let hintTimer = 0;
  let player = null;
  let playingButton = null;
  let readingZoom = false;
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  /* The page normally fits the whole free area. In portrait reading mode it
     becomes larger, and in phone landscape it always fills the screen width. */
  function fitPage() {
    const cs = getComputedStyle(viewer);
    const byWidth = viewer.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const byHeight = (viewer.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) * (1240 / 1754);
    let w;
    if (phoneLandscape.matches) w = byWidth;
    else if (readingZoom && phonePortrait.matches) w = Math.min(780, byWidth * 1.7);
    else w = Math.max(150, Math.min(860, byWidth, byHeight));
    frame.style.width = `${Math.floor(w)}px`;
  }
  if ("ResizeObserver" in window) new ResizeObserver(fitPage).observe(viewer);

  function syncZoomUi() {
    const on = readingZoom && phonePortrait.matches;
    document.body.classList.toggle("is-zoomed", on);
    if (zoomBtn) {
      zoomBtn.setAttribute("aria-pressed", on ? "true" : "false");
      const label = on ? "Показать страницу целиком" : "Увеличить страницу для чтения";
      zoomBtn.setAttribute("aria-label", label);
      zoomBtn.title = label;
    }
  }

  function toggleReadingZoom() {
    if (!phonePortrait.matches) return;
    readingZoom = !readingZoom;
    syncZoomUi();
    viewer.scrollTop = 0;
    viewer.scrollLeft = 0;
    fitPage();
    requestAnimationFrame(() => {
      viewer.scrollTop = 0;
      viewer.scrollLeft = 0;
    });
  }

  function onViewportModeChange() {
    if (readingZoom && !phonePortrait.matches) readingZoom = false;
    syncZoomUi();
    viewer.scrollTop = 0;
    viewer.scrollLeft = 0;
    fitPage();
  }
  window.addEventListener("resize", onViewportModeChange, { passive: true });
  window.addEventListener("orientationchange", () => setTimeout(onViewportModeChange, 120), { passive: true });
  if (phonePortrait.addEventListener) {
    phonePortrait.addEventListener("change", onViewportModeChange);
    phoneLandscape.addEventListener("change", onViewportModeChange);
  } else if (phonePortrait.addListener) {
    phonePortrait.addListener(onViewportModeChange);
    phoneLandscape.addListener(onViewportModeChange);
  }

  function clampPage(n) {
    return Math.max(0, Math.min(pages.length - 1, n));
  }

  function indexFromHash() {
    const m = location.hash.match(/^#p=(\d+)$/);
    if (!m) return 0;
    return clampPage(Number(m[1]) - 1);
  }

  function hideHint() {
    hint.classList.add("is-hidden");
    clearTimeout(hintTimer);
  }

  function preload(i) {
    if (i < 0 || i >= pages.length) return;
    const img = new Image();
    img.src = pages[i].src;
  }

  function updateTocCurrent() {
    [...tocGrid.children].forEach((card, i) => {
      if (i === index) card.setAttribute("aria-current", "page");
      else card.removeAttribute("aria-current");
    });
  }

  /* Replaces the printed QR block on selected pages with real audio buttons. */
  function resetListenButton(btn) {
    if (!btn) return;
    btn.classList.remove("is-playing");
    btn.setAttribute("aria-pressed", "false");
    const word = btn.querySelector(".listen-word");
    if (word) word.textContent = "Слушать";
  }

  function stopListening() {
    if (player) {
      player.onended = null;
      player.pause();
      player.currentTime = 0;
    }
    resetListenButton(playingButton);
    playingButton = null;
  }

  function toggleListening(btn) {
    if (playingButton === btn && player && !player.paused) {
      player.pause();
      player.currentTime = 0;
      resetListenButton(btn);
      playingButton = null;
      return;
    }
    stopListening();
    if (!player) player = new Audio();
    playingButton = btn;
    btn.classList.add("is-playing");
    btn.setAttribute("aria-pressed", "true");
    const word = btn.querySelector(".listen-word");
    if (word) word.textContent = "Стоп";
    player.src = btn.dataset.audio;
    player.currentTime = 0;
    player.onended = () => {
      resetListenButton(btn);
      if (playingButton === btn) playingButton = null;
    };
    const attempt = player.play();
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(() => {
        resetListenButton(btn);
        if (playingButton === btn) playingButton = null;
      });
    }
  }

  function buildListeners(page) {
    hotspots.replaceChildren();
    hotspots.hidden = !page.listen || !page.listen.length;
    if (hotspots.hidden) return;
    page.listen.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "listen-btn";
      btn.dataset.audio = item.audio;
      btn.dataset.name = item.name;
      btn.setAttribute("aria-label", `Прослушать букву ${item.name}`);
      btn.setAttribute("aria-pressed", "false");
      btn.style.left = `${item.rect[0]}%`;
      btn.style.top = `${item.rect[1]}%`;
      btn.style.width = `${item.rect[2]}%`;
      btn.style.height = `${item.rect[3]}%`;
      btn.innerHTML = '<span class="listen-icon" aria-hidden="true"><svg class="ic-play" viewBox="0 0 24 24"><path d="M6 3.8v16.4L20 12Z"/></svg><svg class="ic-stop" viewBox="0 0 24 24"><rect x="5.5" y="5.5" width="13" height="13" rx="1.5"/></svg></span><span class="listen-word">Слушать</span><span class="listen-name"></span>';
      btn.querySelector(".listen-name").textContent = item.name;
      btn.addEventListener("click", () => toggleListening(btn));
      hotspots.append(btn);
    });
  }

  function animatePage(direction) {
    if (!direction || reducedMotion.matches) return;
    const fromX = direction > 0 ? 22 : -22;
    frame.animate(
      [
        { opacity: 0.35, transform: `translateX(${fromX}px)` },
        { opacity: 1, transform: "translateX(0)" }
      ],
      { duration: 190, easing: "cubic-bezier(.2,.7,.2,1)" }
    );
  }

  function show(n, options = {}) {
    const { animate = true } = options;
    const target = clampPage(n);
    const direction = target > index ? 1 : target < index ? -1 : 0;
    index = target;
    const p = pages[index];
    const seq = ++loadSeq;
    stopListening();
    buildListeners(p);

    frame.classList.add("is-loading");
    loader.innerHTML = SPINNER;
    pageNo.textContent = String(p.n);
    pageTitle.textContent = p.title;
    document.title = `${p.title} · Свет аятов`;
    progressFill.style.width = `${((index + 1) / pages.length) * 100}%`;
    prevBtn.disabled = index === 0;
    nextBtn.disabled = index === pages.length - 1;
    prevBtn.setAttribute("aria-label", index > 0 ? `Предыдущая: ${pages[index - 1].title}` : "Предыдущая страница");
    nextBtn.setAttribute("aria-label", index < pages.length - 1 ? `Следующая: ${pages[index + 1].title}` : "Следующая страница");
    updateTocCurrent();

    if (animate && direction) hideHint();
    viewer.scrollTop = 0;
    viewer.scrollLeft = 0;
    lastTapTime = 0;
    if (history.replaceState) history.replaceState(null, "", `#p=${p.n}`);
    else location.hash = `p=${p.n}`;
    document.body.dataset.page = String(p.n);
    requestAnimationFrame(fitPage);

    image.onload = () => {
      if (seq !== loadSeq) return;
      frame.classList.remove("is-loading");
      if (animate) animatePage(direction);
      preload(index + 1);
      preload(index - 1);
    };
    image.onerror = () => {
      if (seq !== loadSeq) return;
      loader.innerHTML = '<span class="load-error">Не удалось открыть страницу. Обновите страницу или скачайте PDF.</span>';
    };
    image.alt = p.alt;
    image.src = p.src;
  }

  function go(step) {
    const target = clampPage(index + step);
    if (target !== index) show(target);
  }

  /* Contents drawer */
  pages.forEach((p, i) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "toc-card";
    card.dataset.index = String(i);
    card.setAttribute("aria-label", `Страница ${p.n}: ${p.title}`);

    const img = document.createElement("img");
    img.src = p.thumb;
    img.alt = "";
    img.width = 280;
    img.height = 396;
    img.loading = "lazy";
    img.decoding = "async";

    const info = document.createElement("span");
    info.className = "toc-info";
    const num = document.createElement("span");
    num.className = "toc-num";
    num.textContent = String(p.n).padStart(2, "0");
    const label = document.createElement("span");
    label.className = "toc-label";
    label.textContent = p.toc;
    info.append(num, label);
    card.append(img, info);
    tocGrid.append(card);
  });
  tocGrid.addEventListener("click", (event) => {
    const card = event.target.closest(".toc-card");
    if (!card) return;
    toc.close();
    show(Number(card.dataset.index));
  });
  contentsBtn.addEventListener("click", () => {
    if (typeof toc.showModal === "function") toc.showModal();
    else toc.setAttribute("open", "");
    requestAnimationFrame(() => {
      const cur = tocGrid.children[index];
      if (cur) cur.scrollIntoView({ block: "center" });
    });
  });
  tocClose.addEventListener("click", () => toc.close());
  toc.addEventListener("click", (event) => {
    if (event.target === toc) toc.close();
  });

  prevBtn.addEventListener("click", () => go(-1));
  nextBtn.addEventListener("click", () => go(1));

  document.addEventListener("keydown", (event) => {
    if (toc.open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" || event.key === "PageUp") {
      event.preventDefault();
      go(-1);
    } else if (event.key === "ArrowRight" || event.key === "PageDown") {
      event.preventDefault();
      go(1);
    } else if (event.key === "Home") {
      event.preventDefault();
      show(0);
    } else if (event.key === "End") {
      event.preventDefault();
      show(pages.length - 1);
    }
  });

  /* Horizontal swipe / double tap. While magnified, the gesture pans the sheet
     instead of switching pages. */
  viewer.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (event.target.closest && event.target.closest(".listen-btn")) return;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  viewer.addEventListener("pointerup", (event) => {
    if (!swipe || event.pointerId !== swipe.id) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    const distance = Math.hypot(dx, dy);
    swipe = null;
    if (distance <= 12) {
      const now = performance.now();
      if (phonePortrait.matches && now - lastTapTime < 350 && Math.hypot(event.clientX - lastTapX, event.clientY - lastTapY) < 36) {
        lastTapTime = 0;
        toggleReadingZoom();
      } else {
        lastTapTime = now;
        lastTapX = event.clientX;
        lastTapY = event.clientY;
      }
      return;
    }
    if (!document.body.classList.contains("is-zoomed") && Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.25) go(dx < 0 ? 1 : -1);
  });
  viewer.addEventListener("pointercancel", () => { swipe = null; });

  window.addEventListener("hashchange", () => {
    const n = indexFromHash();
    if (n !== index) show(n);
  });

  if (zoomBtn) zoomBtn.addEventListener("click", toggleReadingZoom);

  /* Optional presentation mode, where supported by the browser. */
  if (document.fullscreenEnabled && fullscreenBtn) {
    fullscreenBtn.hidden = false;
    fullscreenBtn.addEventListener("click", async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch (_) { /* browser can deny fullscreen; the reader keeps working */ }
    });
    document.addEventListener("fullscreenchange", () => {
      const on = Boolean(document.fullscreenElement);
      fullscreenBtn.setAttribute("aria-label", on ? "Выйти из полноэкранного режима" : "Во весь экран");
      fullscreenBtn.title = on ? "Выйти из полноэкранного режима" : "Во весь экран";
      fitPage();
    });
  }

  syncZoomUi();
  fitPage();
  show(indexFromHash(), { animate: false });
  hintTimer = setTimeout(hideHint, 6500);
})();
