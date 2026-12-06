(() => {
  const header = document.querySelector(".site-header");
  const menu = document.querySelector(".site-nav");
  const toggle = document.querySelector(".menu-toggle");
  const wide = matchMedia("(min-width: 61rem)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  function supportBackdropDismiss(dialog) {
    if ("closedBy" in dialog) return;
    let backdropPress = false;
    const outside = (event) => {
      const bounds = dialog.getBoundingClientRect();
      return event.clientX < bounds.left || event.clientX > bounds.right
        || event.clientY < bounds.top || event.clientY > bounds.bottom;
    };
    dialog.addEventListener("pointerdown", (event) => { backdropPress = outside(event); });
    dialog.addEventListener("pointerup", (event) => {
      if (backdropPress && outside(event)) dialog.close();
      backdropPress = false;
    });
  }

  function setMenu(open) {
    menu.hidden = !wide.matches && !open;
    toggle.setAttribute("aria-expanded", String(!wide.matches && open));
  }

  function syncMenu() {
    toggle.hidden = wide.matches;
    setMenu(menu.contains(document.activeElement));
    if (wide.matches && document.activeElement === toggle) menu.querySelector("a").focus();
  }

  toggle.addEventListener("click", () => setMenu(menu.hidden));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || wide.matches || menu.hidden) return;
    if (menu.contains(document.activeElement)) toggle.focus();
    setMenu(false);
  });
  document.addEventListener("click", (event) => {
    if (!header.contains(event.target)) setMenu(false);
  });
  header.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !header.contains(event.relatedTarget)) setMenu(false);
  });
  menu.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link || wide.matches) return;
    const section = document.querySelector(link.hash);
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
    setMenu(false);
  });
  wide.addEventListener("change", syncMenu);
  syncMenu();
  header.classList.add("is-enhanced");

  const navSections = [...menu.querySelectorAll("a[href^='#']")].map((link) => ({
    link,
    section: document.getElementById(link.hash.slice(1)),
  }));
  let activeLink;
  let headerFrame = 0;
  function syncHeader() {
    headerFrame = 0;
    header.classList.toggle("is-scrolled", window.scrollY > 24);
    const readingLine = Math.max(100, window.innerHeight * 0.30);
    const current = navSections.findLast(({ section }) => section.getBoundingClientRect().top <= readingLine)?.link;
    if (activeLink === current) return;
    activeLink?.removeAttribute("aria-current");
    current?.setAttribute("aria-current", "location");
    activeLink = current;
  }
  const queueHeader = () => { if (!headerFrame) headerFrame = requestAnimationFrame(syncHeader); };
  window.addEventListener("scroll", queueHeader, { passive: true });
  window.addEventListener("resize", queueHeader, { passive: true });
  syncHeader();

  const track = document.querySelector(".review-track");
  const cards = [...track.children];
  const controls = document.querySelector(".review-controls");
  const previous = controls.querySelector(".review-prev");
  const next = controls.querySelector(".review-next");
  const position = controls.querySelector(".review-position");
  let reviewScrollTimer;
  let requestedIndex;

  function cardOffset(card) {
    return card.offsetLeft - cards[0].offsetLeft;
  }

  function firstVisible() {
    return cards.findLastIndex((card) => cardOffset(card) <= track.scrollLeft + 2);
  }

  function syncReviews() {
    requestedIndex = undefined;
    const first = Math.max(0, firstVisible());
    const last = cards.findLastIndex((card) =>
      cardOffset(card) + card.offsetWidth <= track.scrollLeft + track.clientWidth + 2);
    const start = first + 1;
    const end = Math.max(start, last + 1);
    position.textContent = start === end ? `${start} / ${cards.length}` : `${start}–${end} / ${cards.length}`;
    previous.setAttribute("aria-disabled", String(track.scrollLeft <= 2));
    next.setAttribute("aria-disabled", String(track.scrollLeft >= track.scrollWidth - track.clientWidth - 2));
  }

  function moveReview(direction) {
    const control = direction < 0 ? previous : next;
    if (control.getAttribute("aria-disabled") === "true" && requestedIndex === undefined) return;
    const from = requestedIndex ?? Math.max(0, firstVisible());
    requestedIndex = Math.max(0, Math.min(cards.length - 1, from + direction));
    track.scrollTo({ left: cardOffset(cards[requestedIndex]), behavior: reduced.matches ? "instant" : "smooth" });
  }

  previous.addEventListener("click", () => moveReview(-1));
  next.addEventListener("click", () => moveReview(1));
  track.addEventListener("keydown", (event) => {
    if (event.target !== track || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    moveReview(event.key === "ArrowLeft" ? -1 : 1);
  });
  track.addEventListener("scroll", () => {
    clearTimeout(reviewScrollTimer);
    reviewScrollTimer = setTimeout(syncReviews, 130);
  }, { passive: true });
  window.addEventListener("resize", syncReviews, { passive: true });
  controls.hidden = false;
  syncReviews();

  const dialog = document.querySelector(".review-dialog");
  if (typeof dialog.showModal === "function") {
    const title = dialog.querySelector("h3");
    const photoArea = dialog.querySelector(".review-dialog__image");
    const file = dialog.querySelector(".review-file");
    const zoom = dialog.querySelector(".review-zoom");
    track.addEventListener("click", (event) => {
      const link = event.target.closest(".review-scan");
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || dialog.open) return;
      event.preventDefault();
      const name = link.closest(".review-card").querySelector(".review-name").textContent;
      const photo = document.createElement("img");
      photo.alt = `Скриншот отзыва с Авито, ${name}. Текст отзыва доступен в карточке.`;
      photo.decoding = "async";
      photo.src = link.href;
      photoArea.replaceChildren(photo);
      file.href = link.href;
      title.textContent = `Скриншот отзыва · ${name}`;
      zoom.setAttribute("aria-pressed", "false");
      link.focus({ preventScroll: true });
      dialog.showModal();
      photoArea.scrollTo(0, 0);
    });
    zoom.addEventListener("click", () => {
      const zoomed = zoom.getAttribute("aria-pressed") !== "true";
      zoom.setAttribute("aria-pressed", String(zoomed));
      photoArea.classList.toggle("is-zoomed", zoomed);
      if (!zoomed) photoArea.scrollTo(0, 0);
    });
    dialog.addEventListener("close", () => {
      photoArea.classList.remove("is-zoomed");
      photoArea.replaceChildren();
    });
    supportBackdropDismiss(dialog);
  }

  const videoDialog = document.querySelector(".film-dialog");
  const playerTemplate = videoDialog.querySelector(".film-player-template");
  let player;
  let syncPreview = () => {};
  if (typeof videoDialog.showModal === "function") {
    supportBackdropDismiss(videoDialog);
    for (const link of document.querySelectorAll("[data-open-video]")) {
      link.addEventListener("click", (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (player || videoDialog.open) return;
        link.focus({ preventScroll: true });
        videoDialog.showModal();
        document.body.classList.add("is-video-open");
        document.querySelectorAll("[data-reveal]").forEach((el) => {
          el.getAnimations?.().forEach((animation) => animation.cancel());
        });
        syncPreview();
        videoDialog.dispatchEvent(new Event("film-state-change"));
        player = playerTemplate.content.querySelector("video").cloneNode();
        player.src = link.href;
        player.muted = false;
        playerTemplate.after(player);
        // The link activation is the playback gesture. Native controls remain
        // available when a browser requires a second, direct play gesture.
        player.play().catch(() => {});
      });
    }
    videoDialog.addEventListener("close", () => {
      player.pause();
      player.remove();
      player.removeAttribute("src");
      player.load();
      player = undefined;
      document.body.classList.remove("is-video-open");
      syncPreview();
      videoDialog.dispatchEvent(new Event("film-state-change"));
    });
  }

  if (!("IntersectionObserver" in window)) return;

  const filmFrame = document.querySelector(".film-frame");
  const preview = filmFrame.querySelector(".film-preview");
  const previewToggle = document.querySelector(".film-toggle");
  let previewInView = false;
  let previewPaused = false;
  let previewUnavailable = false;
  preview.muted = true;

  syncPreview = () => {
    const enabled = !reduced.matches && !previewUnavailable;
    const shouldPlay = enabled && previewInView && !document.hidden && !videoDialog.open && !previewPaused;
    previewToggle.hidden = !enabled;
    previewToggle.textContent = previewPaused ? "Включить превью" : "Пауза превью";
    if (!shouldPlay) {
      preview.pause();
      filmFrame.classList.remove("is-playing");
      return;
    }
    if (!preview.hasAttribute("src")) preview.src = preview.dataset.src;
    preview.play().catch((error) => {
      if (error.name === "AbortError") return;
      previewPaused = true;
      previewUnavailable = error.name !== "NotAllowedError";
      syncPreview();
    });
  };
  preview.addEventListener("playing", () => {
    filmFrame.classList.add("is-playing");
  });
  preview.addEventListener("pause", () => filmFrame.classList.remove("is-playing"));
  previewToggle.addEventListener("click", () => {
    previewPaused = !previewPaused;
    syncPreview();
  });
  reduced.addEventListener("change", syncPreview);
  document.addEventListener("visibilitychange", syncPreview);
  new IntersectionObserver(([entry]) => {
    previewInView = entry.isIntersecting && entry.intersectionRatio >= 0.18;
    syncPreview();
  }, { threshold: 0.18 }).observe(filmFrame);
  syncPreview();

  if (typeof Element.prototype.animate === "function") {
    const reveal = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        reveal.unobserve(target);
        if (reduced.matches || videoDialog.open || target.getBoundingClientRect().top < 80) return;
        const siblings = target.closest(".price-list");
        const delay = siblings ? [...siblings.children].indexOf(target) * 70 : 0;
        target.animate(
          [{ opacity: 0.6, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }],
          { duration: 680, delay, easing: "cubic-bezier(.22,.62,.35,1)" },
        );
      });
    }, { threshold: 0.12 });
    document.querySelectorAll("[data-reveal]").forEach((el) => reveal.observe(el));
    const contact = document.querySelector(".contact");
    const glowObserver = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      contact.classList.add("is-lit");
      glowObserver.disconnect();
    }, { threshold: 0.2 });
    glowObserver.observe(contact);
    reduced.addEventListener("change", () => {
      if (!reduced.matches) return;
      document.querySelectorAll("[data-reveal]").forEach((el) => {
        el.getAnimations().forEach((animation) => animation.cancel());
      });
    });
  }

  const hero = document.querySelector(".hero");
  const canvas = document.querySelector(".steam");
  const pause = document.querySelector(".steam-toggle");
  const context = canvas.getContext("2d");
  if (!context) return;

  const compact = matchMedia("(max-width: 640px)");
  const textureSize = 128;
  const mask = textureSize - 1;
  let texture;
  let frame;
  let tick = 0;
  let time = 0;
  let lastFrame;
  let inView = false;
  let paused = false;

  // A tileable noise texture lets the air move indefinitely in one direction.
  // Three differently scaled samples add detail without per-pixel random draws.
  function makeTexture() {
    let seed = 16919;
    const cells = Float32Array.from({ length: 64 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    });
    const data = new Float32Array(textureSize ** 2);
    for (let y = 0; y < textureSize; y++) {
      const row = y >> 4;
      const fy = (y % 16) / 16;
      const sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < textureSize; x++) {
        const col = x >> 4;
        const fx = (x % 16) / 16;
        const sx = fx * fx * (3 - 2 * fx);
        const next = (col + 1) & 7;
        const upper = row * 8;
        const lower = ((row + 1) & 7) * 8;
        const a = cells[upper + col] * (1 - sx) + cells[upper + next] * sx;
        const b = cells[lower + col] * (1 - sx) + cells[lower + next] * sx;
        data[y * textureSize + x] = a * (1 - sy) + b * sy;
      }
    }
    return data;
  }

  function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const a = (iy & mask) * textureSize;
    const b = ((iy + 1) & mask) * textureSize;
    const left = ix & mask;
    const right = (ix + 1) & mask;
    return (texture[a + left] * (1 - fx) + texture[a + right] * fx) * (1 - fy)
      + (texture[b + left] * (1 - fx) + texture[b + right] * fx) * fy;
  }

  function sizeSteam() {
    // The soft field intentionally has a fixed low resolution, independent of DPR.
    canvas.width = compact.matches ? 104 : 224;
    canvas.height = compact.matches ? 144 : 132;
    frame = context.createImageData(canvas.width, canvas.height);
    for (let index = 0; index < frame.data.length; index += 4) {
      frame.data[index] = 238;
      frame.data[index + 1] = 190;
      frame.data[index + 2] = 149;
    }
  }

  function drawSteam() {
    const { width, height, data } = frame;
    const mobile = compact.matches;
    for (let y = 0; y < height; y++) {
      const rise = 0.70 - y / height;
      const fade = Math.max(0, Math.min(1, rise * 13, (0.65 - rise) * 3.6));
      if (!fade) continue;
      const drift = rise * (mobile ? 0.19 : 0.21);
      const bend = Math.sin(rise * 14 - time * 0.27) * rise * 0.23;
      const fineBend = Math.sin(rise * 28 + time * 0.35) * rise * 0.052;
      const near = (mobile ? 0.80 : 0.73) + drift + bend + fineBend;
      const far = (mobile ? 0.58 : 0.61) + drift * 0.8 - bend * 0.7;
      const spread = 0.038 + rise * (mobile ? 0.21 : 0.16);
      const lift = y / height * 162 + time * 12;
      for (let x = 0; x < width; x++) {
        const u = x / width;
        const offset = (y * width + x) * 4 + 3;
        const a = Math.max(0, 1 - Math.abs(u - near) / spread);
        const b = Math.max(0, 1 - Math.abs(u - far) / (spread * 1.24));
        if (!a && !b) {
          data[offset] = 0;
          continue;
        }
        const nx = u * (mobile ? 152 : 242);
        const curl = noise(nx * 0.45, lift * 0.65 + 34) * 31;
        const front = noise(nx + curl, lift);
        const filament = noise(nx * 2.35 + curl, lift * 1.67);
        const back = noise(nx * 0.78 - curl, lift * 0.73 + 81);
        const ribbon = Math.max(0, front * 0.68 + filament * 0.32 - 0.36);
        const strand = Math.max(0, filament - 0.54);
        data[offset] = fade * (a * a * (ribbon * 218 + strand * 59) + b * b * back * 62);
      }
    }
    context.putImageData(frame, 0, 0);
  }

  function animate(now) {
    const interval = compact.matches ? 1000 / 22 : 1000 / 30;
    if (lastFrame === undefined || now - lastFrame >= interval - 1) {
      time += lastFrame === undefined ? 0 : Math.min(now - lastFrame, 66) / 1000;
      lastFrame = now;
      drawSteam();
    }
    tick = requestAnimationFrame(animate);
  }

  function syncSteam() {
    const enabled = !reduced.matches;
    const running = enabled && inView && !document.hidden && !paused && !videoDialog.open;
    hero.classList.toggle("is-still", !running);
    hero.classList.toggle("has-steam", enabled);
    canvas.hidden = !enabled;
    pause.hidden = !enabled;
    if (!running && tick) {
      cancelAnimationFrame(tick);
      tick = 0;
      lastFrame = undefined;
    }
    if (running && !tick) {
      texture ??= makeTexture();
      if (!frame) sizeSteam();
      tick = requestAnimationFrame(animate);
    }
  }

  pause.addEventListener("click", () => {
    paused = !paused;
    pause.textContent = paused ? "Включить анимацию" : "Остановить анимацию";
    syncSteam();
  });
  compact.addEventListener("change", () => {
    if (!frame) return;
    sizeSteam();
    drawSteam();
  });
  reduced.addEventListener("change", syncSteam);
  document.addEventListener("visibilitychange", syncSteam);
  videoDialog.addEventListener("film-state-change", syncSteam);
  const visibility = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncSteam();
  });
  visibility.observe(hero);
})();
