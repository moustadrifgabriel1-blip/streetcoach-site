/* StreetCoach, le mouvement de l'accueil. Ecrit a la main pour GSAP 3.15
   (ScrollTrigger, SplitText) et Lenis 1.3.

   Trois regles : seulement des transformations et de l'opacite, rien qui
   recalcule la mise en page ; tout reste lisible sans ce fichier ; aucun
   epinglage sur telephone, le defilement natif y reste roi. */
(function () {
  var racine = document.documentElement;
  if (!racine.classList.contains('anime')) return;
  if (!window.gsap || !window.ScrollTrigger || !window.SplitText || !window.Lenis) {
    racine.classList.remove('anime');
    return;
  }
  gsap.registerPlugin(ScrollTrigger, SplitText);
  // Ecran bas : la section epinglee ne tiendrait pas, on garde la piste native.
  var ordinateur = '(min-width: 901px) and (min-height: 700px)';
  // Une erreur au demarrage ne doit jamais laisser la page cachee : on
  // defait tout et on rend la page telle quelle.
  var ctx;
  try {
  ctx = gsap.context(function () {
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return gsap.utils.toArray(s); };

  // ---------------------------------------------------------- defilement
  // Lenis lisse la molette ; le ticker de GSAP le cadence, pour que le
  // defilement et les animations avancent sur la meme image.
  // Les ancres gardent la marge CSS (scroll-margin-top) sous l'en-tete.
  var lenis = new Lenis({ lerp: 0.1, anchors: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
  gsap.ticker.lagSmoothing(0);

  // --------------------------------------------- l'app, piste epinglee
  // Avant le decoupage des titres : la classe change la taille du titre.
  var mm = gsap.matchMedia();
  mm.add(ordinateur, function () {
    var app = $('#app'), piste = $('.piste');
    app.classList.add('epingle');
    var distance = function () { return Math.max(0, piste.scrollWidth - window.innerWidth); };
    // Grand ecran : les captures tiennent toutes, epingler ne montrerait rien.
    if (distance() < 120) { app.classList.remove('epingle'); return; }
    gsap.timeline({
      scrollTrigger: {
        // La course est etiree : la piste glisse moins vite que le doigt.
        trigger: app, start: 'top 64px', end: function () { return '+=' + Math.max(distance() * 1.8, 700); },
        pin: true, scrub: 0.6, invalidateOnRefresh: true
      }
    })
      .to(piste, { x: function () { return -distance(); }, ease: 'none' }, 0)
      .fromTo('.avance i', { scaleX: 0 }, { scaleX: 1, ease: 'none' }, 0);
    return function () { app.classList.remove('epingle'); };
  });

  // ---------------------------------------------------------------- hero
  // Le titre monte ligne par ligne, la barre se tend, le telephone s'y
  // accroche et se balance avant de se poser.
  gsap.timeline({ defaults: { ease: 'expo.out' } })
    .fromTo('.hero h1 .l>span', { y: 0, yPercent: 105 }, { yPercent: 0, duration: 1.3, stagger: 0.1 })
    .fromTo('.hero .barre', { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: 'expo.inOut' }, 0.3)
    .fromTo('.hero .texte>*', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 1, stagger: 0.08 }, 0.9)
    .fromTo('.pendu', { opacity: 0, y: -48, rotation: -11 },
      { opacity: 1, y: 0, rotation: 0, duration: 2.4, ease: 'elastic.out(1, 0.3)' }, 1)
    .add(balancier);

  // Une fois pose, le telephone suit la vitesse du defilement, puis revient.
  function balancier() {
    mm.add(ordinateur, function () {
      var vers = gsap.quickTo('.pendu', 'rotation', { duration: 0.9, ease: 'power3.out' });
      var suivre = function () { vers(gsap.utils.clamp(-7, 7, -lenis.velocity * 0.35)); };
      gsap.ticker.add(suivre);
      return function () { gsap.ticker.remove(suivre); gsap.set('.pendu', { rotation: 0 }); };
    });
  }

  // --------------------------------------------------------------- titres
  $$('.decoupe').forEach(function (titre) {
    SplitText.create(titre, {
      type: 'lines', mask: 'lines', autoSplit: true,
      onSplit: function (self) {
        return gsap.from(self.lines, {
          yPercent: 105, duration: 1.1, ease: 'expo.out', stagger: 0.08,
          scrollTrigger: { trigger: titre, start: 'top 88%', once: true }
        });
      }
    });
  });

  // ------------------------------------------------------------ methode
  // Les lignes de la methode : le filet se trace, puis le texte suit.
  gsap.set('.ligne', { '--t': 0 });
  gsap.set('.ligne>*', { opacity: 0, x: -16 });
  ScrollTrigger.batch('.ligne', {
    start: 'top 88%', once: true,
    onEnter: function (els) {
      gsap.to(els, { '--t': 1, duration: 1.4, ease: 'expo.inOut', stagger: 0.1 });
      els.forEach(function (el, i) {
        gsap.to(el.children, { opacity: 1, x: 0, duration: 0.9, ease: 'expo.out', stagger: 0.06, delay: 0.25 + i * 0.1 });
      });
    }
  });

  // ------------------------------------------ figures, etape par etape
  // La scene colle a l'ecran (CSS sticky) ; le defilement fait monter
  // chaque etape par-dessus la precedente.
  var photos = $$('.photos img'), etapes = $$('.etapes li'), num = $('#num');
  gsap.set(photos.slice(1), { clipPath: 'inset(100% 0% 0% 0%)' });
  var scene = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: '.scene', start: 'top 64px', end: 'bottom bottom', scrub: 0.5,
      snap: { snapTo: 'labelsDirectional', inertia: false, delay: 0.15, duration: { min: 0.2, max: 0.6 }, ease: 'power2.inOut' },
      onUpdate: function (self) {
        var i = Math.min(3, Math.round(self.progress * 3));
        num.textContent = '0' + (i + 1);
        etapes.forEach(function (li, j) { li.classList.toggle('on', j === i); });
      }
    }
  }).addLabel('e0');
  photos.slice(1).forEach(function (img, i) {
    scene
      .to(img, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1 })
      .fromTo(img, { scale: 1.15 }, { scale: 1, duration: 1 }, '<')
      .to(photos[i], { scale: 0.92, opacity: 0.4, duration: 1 }, '<')
      .addLabel('e' + (i + 1));
  });
  scene.fromTo('.photos .barre i', { scaleX: 0.25 }, { scaleX: 1, duration: scene.duration() }, 0);

  // ---------------------------------------------------------------- final
  gsap.fromTo('.final .barre', { scaleX: 0 }, {
    scaleX: 1, ease: 'none',
    scrollTrigger: { trigger: '.final', start: 'top 80%', end: 'top 20%', scrub: 0.6 }
  });

  // Les polices changent la hauteur des titres : on recalcule une fois chargees.
  document.fonts.ready.then(function () { ScrollTrigger.refresh(); });
  });
  window.__sc = 1;
  } catch (e) {
    if (ctx) ctx.revert();
    racine.classList.remove('anime');
  }
})();
