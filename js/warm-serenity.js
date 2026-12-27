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
  let modalScroll;
  function containFilmScroll() {
    // Older WebKit ignores overscroll containment on a non-scrollable backdrop.
    // These listeners exist only while the native modal is open; never lock the page root.
    modalScroll?.abort();
    modalScroll = new AbortController();
    const signal = modalScroll.signal;
    let touch = null;
    const canScroll = (target, delta, x, y) => {
      const r = videoDialog.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
      for (let el = target instanceof Element ? target : videoDialog; el && videoDialog.contains(el); el = el.parentElement) {
        const max = el.scrollHeight - el.clientHeight;
        if (max > 1 && /^(auto|scroll)$/.test(getComputedStyle(el).overflowY)
            && (delta < 0 ? el.scrollTop > 1 : el.scrollTop < max - 1)) return true;
      }
      return false;
    };
    document.addEventListener('wheel', event => {
      if (!event.ctrlKey && event.deltaY && !canScroll(event.target,event.deltaY,event.clientX,event.clientY)) event.preventDefault();
    }, {capture:true,passive:false,signal});
    document.addEventListener('touchstart', event => {
      touch = event.touches.length === 1 ? {x:event.touches[0].clientX,y:event.touches[0].clientY} : null;
    }, {capture:true,passive:true,signal});
    document.addEventListener('touchmove', event => {
      if (!touch || event.touches.length !== 1) return;
      const t=event.touches[0], dx=touch.x-t.clientX, dy=touch.y-t.clientY;
      touch={x:t.clientX,y:t.clientY};
      if (Math.abs(dy)>Math.abs(dx) && !canScroll(event.target,dy,t.clientX,t.clientY)) event.preventDefault();
    }, {capture:true,passive:false,signal});
  }
  if (typeof videoDialog.showModal === "function") {
    supportBackdropDismiss(videoDialog);
    for (const link of document.querySelectorAll("[data-open-video]")) {
      link.addEventListener("click", (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (player || videoDialog.open) return;
        link.focus({ preventScroll: true });
        videoDialog.showModal();
        containFilmScroll();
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
      modalScroll?.abort();
      modalScroll = undefined;
      if (player) {
        player.pause();
        player.remove();
        player.removeAttribute("src");
        player.load();
        player = undefined;
      }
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
  let siteMotionPaused = document.body.classList.contains("motion-paused");
  let previewUnavailable = false;
  preview.muted = true;

  syncPreview = () => {
    const enabled = !reduced.matches && !previewUnavailable && !siteMotionPaused;
    const shouldPlay = enabled && previewInView && !document.hidden && !videoDialog.open && !previewPaused && !siteMotionPaused;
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
  window.addEventListener("warm-motion-change", (event) => {
    siteMotionPaused = Boolean(event.detail?.paused);
    if (siteMotionPaused) document.querySelectorAll("[data-reveal]").forEach(el => el.getAnimations?.().forEach(animation => animation.cancel()));
    syncPreview();
  });
  document.addEventListener("visibilitychange", syncPreview);
  window.addEventListener("pagehide", () => preview.pause());
  window.addEventListener("pageshow", syncPreview);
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
        if (reduced.matches || siteMotionPaused || videoDialog.open || target.getBoundingClientRect().top < 80) return;
        const siblings = target.closest(".price-list");
        const delay = siblings ? [...siblings.children].indexOf(target) * 70 : 0;
        target.animate(
          [{ opacity: 0.6, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }],
          { duration: 680, delay, easing: "cubic-bezier(.22,.62,.35,1)" },
        );
      });
    }, { threshold: 0.12 });
    // The three cinematic sections use reversible scroll state, not one-shot WAAPI.
    document.querySelectorAll("[data-reveal]").forEach((el) => {
      if (!el.closest("#services,#session,#about")) reveal.observe(el);
    });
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

})();
