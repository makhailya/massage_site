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

  let activeIndex = 0;
  let reviewFrame = 0;
  const smoothReviews = () => !reduced.matches && !document.body.classList.contains('motion-paused');
  const cardOffset = card => card.offsetLeft + card.offsetWidth / 2 - track.clientWidth / 2;
  const nearest = () => cards.reduce((best,card,i) =>
    Math.abs(cardOffset(card)-track.scrollLeft)<Math.abs(cardOffset(cards[best])-track.scrollLeft)?i:best,0);

  function syncReviews(settled = true) {
    if(settled)requestedIndex=undefined;
    activeIndex=nearest();
    cards.forEach((card,i)=>{
      const distance=String(i-activeIndex);
      if(card.dataset.distance!==distance)card.dataset.distance=distance;
    });
    if(settled){
      position.textContent=`${activeIndex+1} / ${cards.length}`;
      previous.setAttribute('aria-disabled',String(activeIndex===0));
      next.setAttribute('aria-disabled',String(activeIndex===cards.length-1));
    }
  }
  function selectReview(index, instant=false){
    requestedIndex=Math.max(0,Math.min(cards.length-1,index));
    track.scrollTo({left:cardOffset(cards[requestedIndex]),behavior:!instant&&smoothReviews()?'smooth':'instant'});
    if(instant)syncReviews();
  }
  function moveReview(direction) {
    selectReview((requestedIndex??activeIndex)+direction);
  }

  previous.addEventListener("click", () => moveReview(-1));
  next.addEventListener("click", () => moveReview(1));
  track.addEventListener("keydown", (event) => {
    if(event.target!==track)return;
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    if(event.key==='Home'||event.key==='End')selectReview(event.key==='Home'?0:cards.length-1);
    else moveReview(event.key==='ArrowLeft'?-1:1);
  });
  track.addEventListener('click',event=>{
    const card=event.target.closest('.review-card');
    if(card&&!event.target.closest('a,button')&&!String(getSelection()))selectReview(cards.indexOf(card));
  });
  track.addEventListener('focusin',event=>{
    const card=event.target.closest('.review-card');
    if(card&&cards.indexOf(card)!==activeIndex)selectReview(cards.indexOf(card),true);
  });
  track.addEventListener("scroll", () => {
    if(!reviewFrame)reviewFrame=requestAnimationFrame(()=>{reviewFrame=0;syncReviews(false);});
    clearTimeout(reviewScrollTimer);
    reviewScrollTimer=setTimeout(syncReviews,170);
  }, { passive: true });
  track.addEventListener('scrollend',()=>{clearTimeout(reviewScrollTimer);syncReviews();});
  function recenterReviews(){selectReview(requestedIndex??activeIndex,true);}
  window.addEventListener("resize", recenterReviews, { passive: true });
  window.addEventListener('pageshow', event=>{if(event.persisted)recenterReviews();});
  controls.hidden = false;
  recenterReviews();

  const dialog = document.querySelector(".review-dialog");
  if (typeof dialog.showModal === "function") {
    const title = dialog.querySelector("h3");
    const photoArea = dialog.querySelector(".review-dialog__image");
    const file = dialog.querySelector(".review-file");
    const zoom = dialog.querySelector(".review-zoom");
    let opener;
    track.addEventListener("click", (event) => {
      const link = event.target.closest(".review-scan");
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || dialog.open) return;
      event.preventDefault();
      const card=link.closest('.review-card');
      selectReview(cards.indexOf(card),true);
      opener=link;
      const name = card.querySelector(".review-name").textContent;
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
      containModalScroll(dialog);
      modalChanged();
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
      releaseModalScroll();
      // Native dialog restores the opener; don't steal focus from a later action.
      if(document.activeElement===document.body||!document.activeElement)opener?.focus({preventScroll:true});
      modalChanged();
    });
    supportBackdropDismiss(dialog);
  }

  const gift=document.querySelector('.gift__visual');
  const giftDialog=document.querySelector('.gift-dialog');
  const flip=gift?.querySelector('.gift-flip');
  if(flip){
    flip.hidden=false;
    flip.addEventListener('click',()=>{
      const flipped=gift.classList.toggle('is-flipped');
      flip.setAttribute('aria-pressed',String(flipped));
      gift.querySelector('.gift__face').inert=flipped;
    });
  }
  if(giftDialog&&typeof giftDialog.showModal==='function'){
    const area=giftDialog.querySelector('.gift-dialog__image');
    const zoom=giftDialog.querySelector('.gift-zoom');
    let opener;
    zoom?.addEventListener('click',()=>{
      const zoomed=area.classList.toggle('is-zoomed');
      zoom.setAttribute('aria-pressed',String(zoomed));
      if(!zoomed)area.scrollTo(0,0);
    });
    gift.addEventListener('click',event=>{
      const link=event.target.closest('.gift-open');
      if(!link||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||giftDialog.open)return;
      event.preventDefault();
      opener=link;
      const img=document.createElement('img');
      img.alt='Оригинал подарочного сертификата на массаж с QR-кодом';
      img.width=1240;img.height=1654;img.decoding='async';img.src=link.href;
      area.replaceChildren(img);
      area.classList.remove('is-zoomed');
      zoom?.setAttribute('aria-pressed','false');
      link.focus({preventScroll:true});
      giftDialog.showModal();
      area.scrollTo(0,0);
      containModalScroll(giftDialog);
      modalChanged();
    });
    giftDialog.addEventListener('close',()=>{
      area.replaceChildren();
      area.classList.remove('is-zoomed');
      releaseModalScroll();
      // Native dialog restores the opener; don't steal focus from a later action.
      if(document.activeElement===document.body||!document.activeElement)opener?.focus({preventScroll:true});
      modalChanged();
    });
    supportBackdropDismiss(giftDialog);
  }
  const videoDialog = document.querySelector(".film-dialog");
  const playerTemplate = videoDialog.querySelector(".film-player-template");
  let player;
  let syncPreview = () => {};
  let modalScroll;
  function releaseModalScroll(){modalScroll?.abort();modalScroll=undefined;}
  function modalChanged(){
    document.body.classList.toggle('is-modal-open',Boolean(document.querySelector('dialog[open]')));
    syncPreview();
    document.dispatchEvent(new Event('warm-modal-change'));
  }
  function containModalScroll(modal) {
    // Older WebKit ignores overscroll containment on a non-scrollable backdrop.
    // These listeners exist only while the native modal is open; never lock the page root.
    modalScroll?.abort();
    modalScroll = new AbortController();
    const signal = modalScroll.signal;
    // WebKit can queue a smooth focus scroll just before showModal(). Abort it
    // without changing root overflow/position, then contain any late root scroll.
    const left = window.scrollX;
    let top = window.scrollY;
    const stopRootScroll = () => {
      top = Math.min(top, Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
      if (Math.abs(window.scrollY - top) > 1 || Math.abs(window.scrollX - left) > 1) {
        window.scrollTo({left, top, behavior:'instant'});
      }
    };
    window.scrollTo({left, top, behavior:'instant'});
    window.addEventListener('scroll', stopRootScroll, {passive:true,signal});
    let touch = null;
    const canScroll = (target, delta, x, y) => {
      const r = modal.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
      for (let el = target instanceof Element ? target : modal; el && modal.contains(el); el = el.parentElement) {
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
        containModalScroll(videoDialog);
        modalChanged();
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
      releaseModalScroll();
      if (player) {
        player.pause();
        player.remove();
        player.removeAttribute("src");
        player.load();
        player = undefined;
      }
      document.body.classList.remove("is-video-open");
      modalChanged();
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
    const shouldPlay = enabled && previewInView && !document.hidden && !document.querySelector("dialog[open]") && !previewPaused && !siteMotionPaused;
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
      if (!el.closest("#services,#session,#about,#reviews,#gift,#contact")) reveal.observe(el);
    });
    reduced.addEventListener("change", () => {
      if (!reduced.matches) return;
      document.querySelectorAll("[data-reveal]").forEach((el) => {
        el.getAnimations().forEach((animation) => animation.cancel());
      });
    });
  }

})();
