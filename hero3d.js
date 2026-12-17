/* StreetCoach, la scene 3D du haut de l'accueil. WebGL nu, aucune bibliotheque.

   Un seul nuage de points raconte le titre en trois actes :
   la barre (un athlete suspendu), un plan (deux telephones, vraies captures),
   des progres (le meme athlete en front lever).

   Regles de fluidite :
   - toute la metamorphose se calcule dans le shader, le processeur n'ecrit
     aucun tampon pendant l'animation ;
   - un seul appel de dessin pour les points, deux pour les ecrans ;
   - la boucle s'arrete des que la scene sort de l'ecran ou que l'onglet dort ;
   - la qualite baisse toute seule si une image met trop de temps ;
   - sans WebGL, la page retombe sur le haut de page classique. */
(function () {
  var racine = document.documentElement;
  if (!racine.classList.contains('h3d')) return;
  var hero = document.querySelector('.hero');
  var colle = hero && hero.querySelector('.h3d-colle');
  var toile = hero && hero.querySelector('.h3d-toile');
  function abandon() {
    racine.classList.remove('h3d');
    if (window.ScrollTrigger) window.ScrollTrigger.refresh();
  }
  if (!hero || !colle || !toile) return abandon();

  var tactile = matchMedia('(hover: none), (pointer: coarse)').matches;
  var etroit = matchMedia('(max-width: 900px)');
  var N = tactile ? 13000 : 26000;
  var DIST = 6, FOC = 1 / Math.tan(17.5 * Math.PI / 180), PRES = 1, LOIN = 30;

  // ------------------------------------------------------------- hasard
  // Graine fixe : le nuage est le meme a chaque visite.
  var graine = 20261217;
  function h() {
    graine |= 0; graine = graine + 0x6D2B79F5 | 0;
    var t = Math.imul(graine ^ graine >>> 15, 1 | graine);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  function gauss() { return (h() + h() + h() + h() - 2) * 0.7; }

  // ------------------------------------------------------------ le corps
  // Deux poses du meme squelette. x a droite, y en haut, z vers nous.
  var HAUT = 0.27; // recentre la station autour de zero
  var POSES = [
    { // suspendu, bras tendus
      hL: [-0.34, 1.0, 0], hR: [0.34, 1.0, 0], eL: [-0.33, 0.70, 0.01], eR: [0.33, 0.70, 0.01],
      sL: [-0.25, 0.40, 0], sR: [0.25, 0.40, 0], tete: [0, 0.59, 0.03],
      torse0: [0, 0.37, 0], torse1: [0, -0.17, 0], hanL: [-0.11, -0.22, 0], hanR: [0.11, -0.22, 0],
      gL: [-0.12, -0.67, 0.04], gR: [0.12, -0.67, 0.04], cL: [-0.12, -1.09, 0], cR: [0.12, -1.09, 0],
      pL: [-0.12, -1.15, 0.13], pR: [0.12, -1.15, 0.13]
    },
    { // front lever : le corps a l'horizontale sous la barre
      hL: [-0.31, 1.0, 0], hR: [0.31, 1.0, 0], eL: [-0.28, 0.71, -0.15], eR: [0.28, 0.71, -0.15],
      sL: [-0.25, 0.42, -0.30], sR: [0.25, 0.42, -0.30], tete: [0, 0.45, -0.50],
      torse0: [0, 0.40, -0.27], torse1: [0, 0.40, 0.27], hanL: [-0.11, 0.40, 0.32], hanR: [0.11, 0.40, 0.32],
      gL: [-0.10, 0.40, 0.77], gR: [0.10, 0.40, 0.77], cL: [-0.10, 0.40, 1.19], cR: [0.10, 0.40, 1.19],
      pL: [-0.10, 0.41, 1.34], pR: [0.10, 0.41, 1.34]
    }
  ];
  // [debut, fin, rayon debut, rayon fin, aplatissement]
  var MEMBRES = [
    ['hL', 'eL', 0.042, 0.05, 1], ['eL', 'sL', 0.052, 0.068, 1],
    ['hR', 'eR', 0.042, 0.05, 1], ['eR', 'sR', 0.052, 0.068, 1],
    ['sL', 'sR', 0.08, 0.08, 1], ['torse0', 'torse1', 0.17, 0.125, 0.62],
    ['hanL', 'hanR', 0.1, 0.1, 1],
    ['hanL', 'gL', 0.105, 0.072, 1], ['gL', 'cL', 0.07, 0.044, 1], ['cL', 'pL', 0.046, 0.03, 1],
    ['hanR', 'gR', 0.105, 0.072, 1], ['gR', 'cR', 0.07, 0.044, 1], ['cR', 'pR', 0.046, 0.03, 1],
    ['tete', 'tete', 0.118, 0.118, 1]
  ];
  // La station : une barre, deux poteaux, deux pieds. Fixe dans les deux poses.
  var STATION = [
    [[-1.2, 1, 0], [1.2, 1, 0], 0.034], [[-1.2, 1.07, 0], [-1.2, -1.6, 0], 0.05],
    [[1.2, 1.07, 0], [1.2, -1.6, 0], 0.05], [[-1.2, -1.58, -0.42], [-1.2, -1.58, 0.42], 0.04],
    [[1.2, -1.58, -0.42], [1.2, -1.58, 0.42], 0.04]
  ];

  function long(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
  // Un point sur un tube entre a et b. t le long, ang autour, rr la part du rayon.
  function tube(a, b, r0, r1, plat, t, ang, rr, vers, i) {
    var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz);
    if (l < 1e-6) { // sphere (la tete)
      var z = 2 * t - 1, s = Math.sqrt(1 - z * z);
      vers[i] = a[0] + r0 * rr * s * Math.cos(ang);
      vers[i + 1] = a[1] + r0 * rr * z + HAUT;
      vers[i + 2] = a[2] + r0 * rr * s * Math.sin(ang);
      return;
    }
    dx /= l; dy /= l; dz /= l;
    // Repere : u part de l'axe x (ou y si le tube est couche sur x).
    var rx = Math.abs(dx) > 0.9 ? 0 : 1, ry = 1 - rx;
    var k = rx * dx + ry * dy;
    var ux = rx - k * dx, uy = ry - k * dy, uz = -k * dz, ul = Math.hypot(ux, uy, uz);
    ux /= ul; uy /= ul; uz /= ul;
    var vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    // Bouts arrondis : le rayon se referme aux extremites.
    var r = (r0 + (r1 - r0) * t) * rr * Math.sqrt(1 - Math.pow(2 * t - 1, 8));
    var c = Math.cos(ang) * r, sn = Math.sin(ang) * r * plat;
    vers[i] = a[0] + dx * l * t + ux * c + vx * sn;
    vers[i + 1] = a[1] + dy * l * t + uy * c + vy * sn + HAUT;
    vers[i + 2] = a[2] + dz * l * t + uz * c + vz * sn;
  }

  // -------------------------------------------------------- les telephones
  var TEL = { l: 1.1, h: 2.39, r: 0.19, ep: 0.1 };
  var DEVANT = { c: [-0.42, 0.02, 0.32], e: 1 }, DERRIERE = { c: [0.66, -0.02, -0.42], e: 0.9 };
  // Un point sur le pourtour d'un rectangle arrondi, s de 0 a 1.
  function pourtour(s, l, hh, r, vers) {
    var dl = l - 2 * r, dh = hh - 2 * r, arc = Math.PI * r / 2, tot = 2 * dl + 2 * dh + 4 * arc;
    var d = s * tot, x, y, a;
    if (d < dl) { x = -dl / 2 + d; y = hh / 2; }
    else if ((d -= dl) < arc) { a = Math.PI / 2 - d / r; x = dl / 2 + Math.cos(a) * r; y = dh / 2 + Math.sin(a) * r; }
    else if ((d -= arc) < dh) { x = l / 2; y = dh / 2 - d; }
    else if ((d -= dh) < arc) { a = -d / r; x = dl / 2 + Math.cos(a) * r; y = -dh / 2 + Math.sin(a) * r; }
    else if ((d -= arc) < dl) { x = dl / 2 - d; y = -hh / 2; }
    else if ((d -= dl) < arc) { a = -Math.PI / 2 - d / r; x = -dl / 2 + Math.cos(a) * r; y = -dh / 2 + Math.sin(a) * r; }
    else if ((d -= arc) < dh) { x = -l / 2; y = -dh / 2 + d; }
    else { d -= dh; a = Math.PI - d / r; x = -dl / 2 + Math.cos(a) * r; y = dh / 2 + Math.sin(a) * r; }
    vers[0] = x; vers[1] = y;
  }

  // ----------------------------------------------------------- le nuage
  var A = new Float32Array(N * 3), B = new Float32Array(N * 3), C = new Float32Array(N * 3);
  var R = new Float32Array(N * 4), K = new Float32Array(N);
  (function semer() {
    var nPouss = Math.round(N * 0.07), nSol = Math.round(N * 0.11);
    var nStation = Math.round(N * 0.24), nCorps = N - nPouss - nSol - nStation;
    var i, j, o, tmp = [0, 0];
    // Poids des membres : la surface du tube.
    var poids = MEMBRES.map(function (m) {
      var l = long(POSES[0][m[0]], POSES[0][m[1]]);
      return l < 1e-6 ? 2.4 * m[2] * m[2] : l * (m[2] + m[3]) * (0.5 + m[4] * 0.5);
    });
    var somme = poids.reduce(function (a, b) { return a + b; }, 0);
    var idx = 0;
    MEMBRES.forEach(function (m, n) {
      var q = n === MEMBRES.length - 1 ? nCorps - idx : Math.round(nCorps * poids[n] / somme);
      for (j = 0; j < q && idx < nCorps; j++, idx++) {
        var t = h(), ang = h() * 6.2832, rr = h() < 0.78 ? 1 : Math.sqrt(h());
        tube(POSES[0][m[0]], POSES[0][m[1]], m[2], m[3], m[4], t, ang, rr, A, idx * 3);
        tube(POSES[1][m[0]], POSES[1][m[1]], m[2], m[3], m[4], t, ang, rr, C, idx * 3);
        K[idx] = 1;
      }
    });
    // La station.
    var ps = STATION.map(function (s) { return long(s[0], s[1]) * s[2]; });
    var ss = ps.reduce(function (a, b) { return a + b; }, 0);
    STATION.forEach(function (s, n) {
      var q = n === STATION.length - 1 ? nCorps + nStation - idx : Math.round(nStation * ps[n] / ss);
      for (j = 0; j < q && idx < nCorps + nStation; j++, idx++) {
        tube(s[0], s[1], s[2], s[2], 1, h(), h() * 6.2832, 1, A, idx * 3);
        C[idx * 3] = A[idx * 3]; C[idx * 3 + 1] = A[idx * 3 + 1]; C[idx * 3 + 2] = A[idx * 3 + 2];
        K[idx] = 1;
      }
    });
    // Acte deux : les memes points deviennent deux cadres et un anneau,
    // tires au sort pour que le vol parte dans tous les sens.
    var mob = nCorps + nStation;
    for (i = 0; i < mob; i++) {
      o = i * 3;
      var tir = h();
      if (tir < 0.72) {
        var tel = tir < 0.43 ? DEVANT : DERRIERE;
        // Le cadre deborde d'un cheveu : il ne se bat pas avec l'ecran.
        pourtour(h(), TEL.l + 0.03, TEL.h + 0.03, TEL.r + 0.015, tmp);
        var zz = h() < 0.55 ? (h() < 0.5 ? 0.5 : -0.5) : h() - 0.5;
        B[o] = tel.c[0] + tmp[0] * tel.e; B[o + 1] = tel.c[1] + tmp[1] * tel.e;
        B[o + 2] = tel.c[2] + zz * TEL.ep * tel.e;
      } else {
        // L'anneau, penche, qui passe derriere puis devant les telephones.
        var an = h() * 6.2832, ra = 1.72 + gauss() * 0.035;
        var x = Math.cos(an) * ra, y = gauss() * 0.025, z = Math.sin(an) * ra;
        var ci = Math.cos(0.42), si = Math.sin(0.42), cz = Math.cos(0.3), sz = Math.sin(0.3);
        var y1 = y * ci - z * si, z1 = y * si + z * ci;
        B[o] = x * cz - y1 * sz; B[o + 1] = x * sz + y1 * cz - 0.05; B[o + 2] = z1;
      }
    }
    // Le sol : des cercles, comme une onde. Fixe.
    for (i = mob; i < mob + nSol; i++) {
      o = i * 3;
      var cercle = 0.5 + Math.floor(h() * 9) * 0.26 + gauss() * 0.012, a2 = h() * 6.2832;
      A[o] = B[o] = C[o] = Math.cos(a2) * cercle;
      A[o + 1] = B[o + 1] = C[o + 1] = -1.6 + HAUT - 0.04;
      A[o + 2] = B[o + 2] = C[o + 2] = Math.sin(a2) * cercle;
      K[i] = 0.06;
    }
    // La poussiere, loin derriere. Fixe.
    for (i = mob + nSol; i < N; i++) {
      o = i * 3;
      A[o] = B[o] = C[o] = (h() - 0.5) * 11;
      A[o + 1] = B[o + 1] = C[o + 1] = (h() - 0.5) * 6;
      A[o + 2] = B[o + 2] = C[o + 2] = -3.4 + h() * 4.6;
      K[i] = 0;
    }
    for (i = 0; i < N * 4; i++) R[i] = h();
    // Melange : dessiner la moitie des points garde une image complete.
    for (i = N - 1; i > 0; i--) {
      j = Math.floor(h() * (i + 1));
      echange(A, 3, i, j); echange(B, 3, i, j); echange(C, 3, i, j); echange(K, 1, i, j);
    }
  })();
  function echange(t, pas, i, j) {
    for (var k = 0; k < pas; k++) { var v = t[i * pas + k]; t[i * pas + k] = t[j * pas + k]; t[j * pas + k] = v; }
  }

  // ------------------------------------------------------------- shaders
  var CAMERA = [
    'uniform mat3 uRot;uniform vec4 uCam;uniform vec2 uCentre;uniform float uEch;',
    'vec4 voir(vec3 p){vec3 q=uRot*(p*uEch);q.z-=uCam.w;',
    'vec4 g=vec4(q.x*uCam.x,q.y*uCam.y,q.z*uCam.z+' + (2 * LOIN * PRES / (PRES - LOIN)).toFixed(5) + ',-q.z);',
    'g.xy+=uCentre*g.w;return g;}'
  ].join('\n');
  var V_POINTS = [
    'precision highp float;',
    'attribute vec3 aA,aB,aC;attribute vec4 aR;attribute float aK;',
    'uniform float uP,uT,uIntro,uPx,uAspect,uSouris;uniform vec2 uCurseur;',
    'varying vec3 vCol;varying float vA;',
    CAMERA,
    'float lisse(float x){return x*x*(3.-2.*x);}',
    // Chaque point part a son heure, vole en arc, puis se pose.
    'vec3 vol(vec3 a,vec3 b,float t,out float arc){',
    ' float tt=clamp((t-aR.z*.42)/.58,0.,1.);arc=sin(3.14159*tt)*aK;',
    ' vec3 p=mix(a,b,lisse(lisse(tt)));',
    ' float an=arc*(aR.x-.5)*2.4;float c=cos(an),s=sin(an);',
    ' p.xz=vec2(c*p.x-s*p.z,s*p.x+c*p.z);',
    ' vec3 d=normalize(vec3(aR.x-.5,aR.y-.5,aR.w-.5)+1e-4);',
    ' return p+d*arc*(.3+aR.y*.95);}',
    'void main(){',
    ' float arc;vec3 p=uP<1.?vol(aA,aB,uP,arc):vol(aB,aC,uP-1.,arc);',
    // Respiration : un fremissement leger, jamais immobile.
    ' p+=.011*vec3(sin(uT*1.3+aR.x*40.),cos(uT*1.1+aR.y*40.),sin(uT*.9+aR.w*40.));',
    // Entree : le nuage arrive de loin et se rassemble.
    ' float e=1.-uIntro;vec3 d0=normalize(vec3(aR.y-.5,aR.w-.5,aR.x-.5)+1e-4);',
    ' p+=d0*e*e*(1.5+aR.z*3.)*step(.03,aK);',
    ' vec4 g=voir(p);',
    // Le curseur ecarte les points proches.
    ' vec2 dv=g.xy/g.w-uCurseur;dv.x*=uAspect;float dd=length(dv);',
    ' float f=smoothstep(.2,0.,dd)*uSouris*step(.5,aK);',
    ' g.xy+=normalize(dv+1e-5)/vec2(uAspect,1.)*f*.055*g.w;',
    ' gl_Position=g;',
    ' float ton=fract(aR.w*7.31+aR.x);',
    ' vec3 col=mix(vec3(.02,.3,.36),vec3(.09,.765,.83),smoothstep(0.,.6,ton));',
    ' col=mix(col,vec3(.545,.9,.93),smoothstep(.72,1.,ton));',
    ' col=mix(col,vec3(.93,.95,.945),arc*.45);',
    ' float fixe=1.-step(.03,aK);',
    ' float scint=.55+.45*sin(uT*(.6+aR.y)+aR.x*50.);',
    ' vA=mix(.5,.3*scint,fixe)*mix(1.,.5,step(aK,.5)*step(.03,aK))*uIntro;',
    ' vA*=clamp(1.3-(g.w-uCam.w)*.2,.4,1.15);',
    ' vCol=col;',
    ' gl_PointSize=uPx*(.75+aR.y*.9)*(uCam.w/g.w)*(1.+arc*.5);',
    '}'
  ].join('\n');
  var F_POINTS = [
    'precision mediump float;varying vec3 vCol;varying float vA;',
    'void main(){float d=length(gl_PointCoord-.5);',
    ' gl_FragColor=vec4(vCol,vA*smoothstep(.5,.3,d));}'
  ].join('\n');
  var V_ECRAN = [
    'precision highp float;attribute vec2 aQ;uniform vec3 uPos;uniform vec2 uDemi;varying vec2 vQ;',
    CAMERA,
    'void main(){vQ=aQ*uDemi;gl_Position=voir(uPos+vec3(vQ,0.));}'
  ].join('\n');
  var F_ECRAN = [
    'precision highp float;varying vec2 vQ;uniform vec2 uDemi;uniform float uRayon,uAlpha;uniform sampler2D uImg;',
    'float boite(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}',
    'void main(){',
    ' float ext=boite(vQ,uDemi,uRayon);if(ext>0.)discard;',
    ' float bord=.04;float dedans=boite(vQ,uDemi-bord,uRayon-bord);',
    ' vec2 uv=(vQ/(uDemi-bord))*.5+.5;',
    ' vec3 c=dedans<0.?texture2D(uImg,vec2(uv.x,1.-uv.y)).rgb:vec3(.03,.075,.09);',
    ' c=mix(c,vec3(.09,.765,.83),smoothstep(-.012,0.,ext)*.9);',
    ' gl_FragColor=vec4(c,uAlpha);}'
  ].join('\n');

  // ---------------------------------------------------------------- WebGL
  var gl, progP, progE, uniP, uniE, tampons, images = [null, null], pretes = [false, false];
  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function programme(v, f, attrs) {
    var p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, v)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f));
    attrs.forEach(function (n, i) { gl.bindAttribLocation(p, i, n); });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  function uniformes(p, noms) {
    var o = {};
    noms.forEach(function (n) { o[n] = gl.getUniformLocation(p, n); });
    return o;
  }
  function tampon(donnees) {
    var b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, donnees, gl.STATIC_DRAW);
    return b;
  }
  function texture(n, img) {
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    images[n] = t; pretes[n] = true;
  }
  var sources = [];
  function monter() {
    gl = toile.getContext('webgl', { alpha: false, antialias: false, depth: true, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl');
    progP = programme(V_POINTS, F_POINTS, ['aA', 'aB', 'aC', 'aR', 'aK']);
    progE = programme(V_ECRAN, F_ECRAN, ['aQ']);
    uniP = uniformes(progP, ['uRot', 'uCam', 'uCentre', 'uEch', 'uP', 'uT', 'uIntro', 'uPx', 'uAspect', 'uSouris', 'uCurseur']);
    uniE = uniformes(progE, ['uRot', 'uCam', 'uCentre', 'uEch', 'uPos', 'uDemi', 'uRayon', 'uAlpha', 'uImg']);
    tampons = { a: tampon(A), b: tampon(B), c: tampon(C), r: tampon(R), k: tampon(K),
      q: tampon(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])) };
    gl.clearColor(10 / 255, 26 / 255, 31 / 255, 1);
    gl.depthFunc(gl.LEQUAL);
    pretes = [false, false];
    sources.forEach(function (img, n) { if (img.complete && img.naturalWidth) texture(n, img); });
    taille = '';
  }
  ['img/ecran-01.jpg', 'img/ecran-02.jpg'].forEach(function (src, n) {
    var img = new Image();
    img.decoding = 'async';
    img.onload = function () { if (gl && !gl.isContextLost()) texture(n, img); };
    img.src = src;
    sources[n] = img;
  });

  // ------------------------------------------------------------- mesures
  var taille = '', larg = 1, haut = 1, dpr = 1, plafond = 2, part = 1;
  var centre = [0, 0], echelle = 1, debut = 0, course = 1;
  function mesurer() {
    var w = colle.clientWidth, hh = colle.clientHeight;
    var cle = w + 'x' + hh + '@' + plafond;
    debut = hero.getBoundingClientRect().top + window.scrollY - parseFloat(getComputedStyle(colle).top || 0);
    course = Math.max(1, hero.offsetHeight - hh);
    if (cle === taille) return;
    taille = cle;
    // Jamais plus de cinq millions de pixels : au-dela, on ne voit pas la difference.
    dpr = Math.min(window.devicePixelRatio || 1, plafond, Math.sqrt(5e6 / (w * hh)));
    larg = Math.round(w * dpr); haut = Math.round(hh * dpr);
    toile.width = larg; toile.height = haut;
    gl.viewport(0, 0, larg, haut);
    var aspect = w / hh, demiL, demiH;
    if (etroit.matches) { centre = [0, 0.43]; demiL = 0.9; demiH = 0.47; }
    else { centre = [0.43, 0.1]; demiL = 0.5; demiH = 0.76; }
    echelle = Math.min(demiH * DIST / (FOC * 1.5), demiL * DIST * aspect / (FOC * 1.62), 1.15);
  }

  // --------------------------------------------------------------- etat
  var cible = 0, p = 0, intro = 0, t0 = 0, dernier = 0, actif = false, vu = true, boucle = 0;
  var sx = 0, sy = 0, cx = 0, cy = 0, curseur = [9, 9], surToile = 0, surCible = 0;
  var acte = -1, fil = hero.querySelector('.h3d-fil i'), invite = false;
  // Le defilement fait des pauses : chaque forme reste posee un moment.
  var PALIERS = [0, 0.1, 0.4, 0.58, 0.88, 1], VALEURS = [0, 0, 1, 1, 2, 2];
  function versActe(s) {
    for (var i = 1; i < PALIERS.length; i++) {
      if (s <= PALIERS[i]) {
        return VALEURS[i - 1] + (VALEURS[i] - VALEURS[i - 1]) * (s - PALIERS[i - 1]) / (PALIERS[i] - PALIERS[i - 1]);
      }
    }
    return 2;
  }
  function lisse(x) { return x * x * (3 - 2 * x); }
  var rot = new Float32Array(9);
  // Mesure de fluidite : si les images trainent, on allege.
  var echant = [], palier = 0;
  function jauger(dt) {
    if (intro < 1 || dt > 100) return;
    echant.push(dt);
    if (echant.length < 45) return;
    echant.sort(function (a, b) { return a - b; });
    var med = echant[22], ecart = echant[40] - echant[4];
    echant = [];
    // Un rythme lent mais parfaitement regulier est un plafond voulu (economie
    // d'energie a 30 images par seconde), pas un appareil qui peine.
    var plafonne = ecart < 3 && med > 30 && med < 36;
    if (med > 21 && !plafonne && palier < 3) {
      palier++;
      if (palier === 1) { plafond = Math.min(plafond, 1.25); taille = ''; mesurer(); }
      else part = palier === 2 ? 0.6 : 0.35;
    }
  }

  function image(maintenant) {
    boucle = 0;
    if (!actif) return;
    boucle = requestAnimationFrame(image);
    if (!t0) { t0 = maintenant; dernier = maintenant; }
    var dt = Math.min(64, maintenant - dernier);
    dernier = maintenant;
    jauger(dt);
    var t = (maintenant - t0) / 1000;

    var s = Math.min(1, Math.max(0, (window.scrollY - debut) / course));
    cible = versActe(s);
    var k = 1 - Math.exp(-dt * 0.0075);
    p += (cible - p) * k;
    if (Math.abs(cible - p) < 0.0004) p = cible;
    intro = Math.min(1, intro + dt / 1900);
    var entree = 1 - Math.pow(1 - intro, 3);
    cx += (sx - cx) * (1 - Math.exp(-dt * 0.004));
    cy += (sy - cy) * (1 - Math.exp(-dt * 0.004));
    surToile += (surCible - surToile) * (1 - Math.exp(-dt * 0.006));

    // Le texte suit l'acte, sans ecrire dans la page a chaque image.
    var a = p < 0.5 ? 0 : p < 1.5 ? 1 : 2;
    if (a !== acte) { acte = a; hero.setAttribute('data-acte', a); }
    if (fil) fil.style.transform = 'scaleX(' + s.toFixed(4) + ')';
    if (!invite && s > 0.02) { invite = true; hero.classList.add('parti'); }

    // La camera tourne autour de la scene d'un acte a l'autre.
    var f = p < 1 ? p : p - 1, vrille = Math.sin(Math.PI * f);
    var angles = [-0.5, -0.36, 0.74], n = p < 1 ? 0 : 1;
    var ry = angles[n] + (angles[n + 1] - angles[n]) * lisse(f) + vrille * 0.5
      + Math.sin(t * 0.32) * 0.07 + cx * 0.22 + (1 - entree) * -0.9;
    var rx = 0.13 + cy * 0.09 + Math.sin(t * 0.21) * 0.015;
    var cyy = Math.cos(ry), syy = Math.sin(ry), cxx = Math.cos(rx), sxx = Math.sin(rx);
    // Rx * Ry, rangee par colonnes.
    rot[0] = cyy; rot[1] = sxx * syy; rot[2] = -cxx * syy;
    rot[3] = 0; rot[4] = cxx; rot[5] = sxx;
    rot[6] = syy; rot[7] = -sxx * cyy; rot[8] = cxx * cyy;
    var aspect = larg / haut;

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Les deux ecrans, seulement autour de l'acte deux.
    var alpha = lisse(Math.min(1, Math.max(0, (p - 0.74) / 0.22))) * (1 - lisse(Math.min(1, Math.max(0, (p - 1.04) / 0.2))));
    gl.enable(gl.DEPTH_TEST);
    if (alpha > 0.01 && pretes[0] && pretes[1]) {
      gl.useProgram(progE);
      gl.depthMask(true);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      camera(uniE, aspect);
      gl.bindBuffer(gl.ARRAY_BUFFER, tampons.q);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      for (var i = 1; i < 5; i++) gl.disableVertexAttribArray(i);
      gl.activeTexture(gl.TEXTURE0); gl.uniform1i(uniE.uImg, 0);
      gl.uniform1f(uniE.uAlpha, alpha);
      [[DERRIERE, 1], [DEVANT, 0]].forEach(function (d) {
        var tel = d[0];
        gl.bindTexture(gl.TEXTURE_2D, images[d[1]]);
        gl.uniform3f(uniE.uPos, tel.c[0], tel.c[1], tel.c[2] + TEL.ep * tel.e * 0.5 + 0.004);
        gl.uniform2f(uniE.uDemi, TEL.l * tel.e * 0.5, TEL.h * tel.e * 0.5);
        gl.uniform1f(uniE.uRayon, TEL.r * tel.e);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
    }

    // Le nuage : additif, sans ecrire la profondeur.
    gl.useProgram(progP);
    gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    camera(uniP, aspect);
    [['a', 3], ['b', 3], ['c', 3], ['r', 4], ['k', 1]].forEach(function (d, j) {
      gl.bindBuffer(gl.ARRAY_BUFFER, tampons[d[0]]);
      gl.enableVertexAttribArray(j); gl.vertexAttribPointer(j, d[1], gl.FLOAT, false, 0, 0);
    });
    gl.uniform1f(uniP.uP, Math.min(1.9999, Math.max(0, p)));
    gl.uniform1f(uniP.uT, t);
    gl.uniform1f(uniP.uIntro, entree);
    gl.uniform1f(uniP.uPx, Math.max(1.4, haut / 430) * (part < 1 ? 1.25 : 1));
    gl.uniform1f(uniP.uAspect, aspect);
    gl.uniform1f(uniP.uSouris, surToile);
    gl.uniform2f(uniP.uCurseur, curseur[0], curseur[1]);
    gl.drawArrays(gl.POINTS, 0, Math.floor(N * part));
    gl.depthMask(true);

    if (!hero.classList.contains('pret')) { hero.classList.add('pret'); window.__h3d = 1; }
  }
  function camera(u, aspect) {
    gl.uniformMatrix3fv(u.uRot, false, rot);
    gl.uniform4f(u.uCam, FOC / aspect, FOC, (LOIN + PRES) / (PRES - LOIN), DIST);
    gl.uniform2f(u.uCentre, centre[0], centre[1]);
    gl.uniform1f(u.uEch, echelle);
  }
  function reveil() {
    var doit = vu && !document.hidden;
    if (doit && !actif) { actif = true; dernier = performance.now(); if (!boucle) boucle = requestAnimationFrame(image); }
    else if (!doit) actif = false;
  }

  // ------------------------------------------------------------ demarrage
  try { monter(); mesurer(); } catch (e) { return abandon(); }
  window.__h3d = 1;
  new IntersectionObserver(function (es) { vu = es[0].isIntersecting; reveil(); }).observe(hero);
  document.addEventListener('visibilitychange', reveil);
  var attente = 0;
  function remesurer() {
    if (attente) return;
    attente = requestAnimationFrame(function () { attente = 0; if (gl && !gl.isContextLost()) mesurer(); });
  }
  window.addEventListener('resize', remesurer);
  window.addEventListener('load', remesurer);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remesurer);
  if (!tactile) {
    window.addEventListener('pointermove', function (e) {
      sx = e.clientX / window.innerWidth * 2 - 1; sy = e.clientY / window.innerHeight * 2 - 1;
      var r = toile.getBoundingClientRect();
      var dans = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      surCible = dans ? 1 : 0;
      if (dans) { curseur[0] = (e.clientX - r.left) / r.width * 2 - 1; curseur[1] = 1 - (e.clientY - r.top) / r.height * 2; }
    }, { passive: true });
  }
  toile.addEventListener('webglcontextlost', function (e) { e.preventDefault(); actif = false; });
  toile.addEventListener('webglcontextrestored', function () {
    try { monter(); mesurer(); reveil(); } catch (e) { abandon(); }
  });
  reveil();
})();
