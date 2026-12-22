// The app's mascot: a deep-sea umbrella octopus, drawn as one soft shape in a WebGL shader.
// No library and no image files, so every pose keeps exactly the same body.

const MOODS = {
  //        openness, happy eyes, fin lift, tilt, sway speed, glow, look x/y
  idle:  { open: 1.0, happy: 0, fin: 0.0, tilt: -0.20, speed: 1.0, glow: 0.35, look: [0, 0] },
  dive:  { open: 1.0, happy: 0, fin: 0.55, tilt: -0.42, speed: 1.9, glow: 0.8, look: [0.02, -0.05] },
  stuck: { open: 0.55, happy: 0, fin: -0.5, tilt: 0.14, speed: 0.6, glow: 0.12, look: [-0.05, -0.03] },
  happy: { open: 1.0, happy: 1, fin: 0.75, tilt: -0.08, speed: 1.7, glow: 0.7, look: [0, 0.03] },
  rest:  { open: 1.0, happy: -1, fin: -0.35, tilt: -0.10, speed: 0.45, glow: 0.2, look: [0, -0.02] },
};

const VERT = 'attribute vec2 a; varying vec2 v; void main(){ v = a; gl_Position = vec4(a, 0., 1.); }';

const FRAG = `
precision highp float;
varying vec2 v;
uniform float uT, uOpen, uHappy, uFin, uTilt, uGlow, uPx;
uniform vec2 uLook;

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float ell(vec3 p, vec3 r){ float k = length(p / r); return k * (k - 1.) / length(p / (r * r)); }

// Worked out once per pixel in pose(), not on every step of the ray.
vec3 bump[6];
mat2 finL, finR;

void pose(){
  // skirt: four bumps in front and two behind, rippling one after another
  for (int i = 0; i < 6; i++) {
    float a = i < 4 ? -1.27 + .85 * float(i) : (i == 4 ? 2.5 : -2.5);
    bump[i] = vec3(sin(a) * .62, -.47 + sin(uT * 1.6 + float(i) * 1.7) * .035, cos(a) * .36);
  }
  finL = rot(-.26 + uFin * .55 + sin(uT * 1.6 - .4) * .10);
  finR = rot(-.26 + uFin * .55 + sin(uT * 1.6 + .4) * .10);
}

float map(vec3 p){
  float d = ell(p - vec3(0., .12, 0.), vec3(.68, .68, .60));
  d = smin(d, ell(p - vec3(0., -.33, 0.), vec3(.68, .20, .54)), .28);
  for (int i = 0; i < 6; i++) d = smin(d, ell(p - bump[i], vec3(.19, .185, .18)), .20);
  // ear-like fins, mirrored
  vec3 q = vec3(abs(p.x), p.yz) - vec3(.68, .14, -.18);
  q.xy = (p.x < 0. ? finL : finR) * q.xy;
  return smin(d, ell(q - vec3(.14, 0., 0.), vec3(.33, .235, .17)), .14);
}

vec3 normal(vec3 p){
  vec2 e = vec2(.002, 0.);
  return normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
}

// 1 inside the eye, 0 outside. Painted on the surface so it always follows the body.
// uHappy: +1 smiling arc, -1 sleeping arc
float eye(vec2 p, float s, out float spark){
  vec2 q = p - vec2(s * .40, -.13) - uLook;
  float aa = uPx * 1.4;
  spark = (1. - smoothstep(.012 - aa * .5, .012 + aa, length((q - vec2(-.010, .042 * uOpen)) * vec2(1., .9)))) * step(.4, uOpen) * (1. - abs(uHappy));
  float dotEye = length(q / vec2(.058, max(.082 * uOpen, .014))) - 1.;
  float e = 1. - smoothstep(-.02, aa / .058, dotEye);
  q.y *= uHappy < 0. ? -1. : 1.;
  // an arc with round ends
  vec2 c = vec2(abs(q.x), q.y * 1.1 + .040), end = vec2(.93, .37);
  float arc = (end.y * c.x > end.x * c.y ? length(c - end * .068) : abs(length(c) - .068)) - .014;
  float hy = 1. - smoothstep(0., aa, arc);
  return mix(e, hy, abs(uHappy));
}

void main(){
  pose();
  vec2 uv = v * 1.32;
  uv.y += sin(uT * 1.1) * .045 - .02;
  vec3 ro = vec3(0., 0., 4.2), rd = normalize(vec3(uv, -4.2));
  mat2 tz = rot(uTilt + sin(uT * .8) * .045), ty = rot(sin(uT * .6) * .13), tx = rot(-.10 + sin(uT * .9) * .04);
  ro.xy = tz * ro.xy; rd.xy = tz * rd.xy;
  ro.xz = ty * ro.xz; rd.xz = ty * rd.xz;
  ro.yz = tx * ro.yz; rd.yz = tx * rd.yz;

  float t = 2.6, near = 1e3, d = 0.; bool hit = false;
  for (int i = 0; i < 72; i++) {
    d = map(ro + rd * t);
    near = min(near, d);
    if (d < .0012) { hit = true; break; }
    t += d * .92;
    if (t > 6.) break;
  }

  if (!hit && t < 6. && d < .04) hit = true; // rays that graze an edge run out of steps just short of it

  vec3 warm = vec3(1., .42, .30);
  if (!hit) {
    // nothing around the body, only a soft one-pixel edge, so it sits cleanly on any background
    float edge = 1. - smoothstep(0., uPx * 1.6, near);
    gl_FragColor = vec4(vec3(1., .56, .44) * edge, edge);
    return;
  }

  vec3 p = ro + rd * t, n = normal(p);
  // shade the skirt as part of the dome, so its bumps read as one soft sheet
  vec3 dome = normalize(p * vec3(1., .75, 1.));
  float skirt = smoothstep(.0, -.45, p.y) * step(0., n.z);
  float facing = clamp(dot(normalize(mix(n, dome, skirt * .55)), -rd), 0., 1.);
  float rim = pow(1. - facing, 1.7);
  // fins are thin and let more light through, like jelly
  float thick = 1. - smoothstep(.66, .96, abs(p.x)) * .8;
  // directions as seen on screen, so light stays above while the body tilts
  vec3 w = n; w.xy = w.xy * tz;

  vec3 core = vec3(.925, .300, .270), mid = vec3(1., .430, .345);
  vec3 peach = vec3(1., .690, .480), pink = vec3(.985, .540, .530);
  vec3 col = mix(mid, core, smoothstep(.25, 1., facing) * thick);
  vec3 edgeCol = mix(peach, pink, smoothstep(-.35, .65, w.y + w.x * .35));
  col = mix(col, edgeCol, clamp(rim * .95 + (1. - thick) * .26, 0., 1.));
  col = mix(col, peach, smoothstep(.10, -.80, p.y) * .36);
  col += vec3(.10, .055, .05) * smoothstep(.2, 1., w.y);
  col += vec3(1., .80, .72) * pow(max(dot(w, normalize(vec3(-.35, .85, .55))), 0.), 22.) * .10;
  col += warm * uGlow * .07;

  if (n.z > 0.) {
    float s1, s2;
    float e = max(eye(p.xy, -1., s1), eye(p.xy, 1., s2));
    col = mix(col, vec3(.085, .035, .055) + vec3(.10, .04, .05) * rim, e);
    col = mix(col, vec3(1., .95, .92), max(s1, s2) * .95);
  }
  gl_FragColor = vec4(col, 1.);
}`;

export function createCharacter(canvas, { mood = 'idle' } = {}) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null; // caller shows a still image instead
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, 'a');
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'a'), 2, gl.FLOAT, false, 0, 0);
  const u = (name) => gl.getUniformLocation(program, name);
  const loc = Object.fromEntries(['uT', 'uOpen', 'uHappy', 'uFin', 'uTilt', 'uGlow', 'uPx', 'uLook'].map((n) => [n, u(n)]));

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let target = MOODS[mood];
  const now = { ...target, look: [...target.look] };
  let phase = 0;
  let last = 0;
  let nextBlink = 2.5;
  let frame = 0;

  function draw(ms) {
    const dt = Math.min((ms - last) / 1000 || 0, 0.05);
    last = ms;
    const ease = still ? 1 : 1 - Math.exp(-dt * 7);
    for (const k of ['open', 'happy', 'fin', 'tilt', 'speed', 'glow']) now[k] += (target[k] - now[k]) * ease;
    now.look = now.look.map((x, i) => x + (target.look[i] - x) * ease);
    phase += dt * now.speed;
    const time = ms / 1000;
    if (time > nextBlink + 0.16) nextBlink = time + 2.5 + Math.random() * 3;
    const blink = !still && time > nextBlink ? Math.abs(1 - ((time - nextBlink) / 0.16) * 2) : 1;

    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (size && canvas.width !== size) { canvas.width = size; canvas.height = size; }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(loc.uT, still ? 0.6 : phase);
    gl.uniform1f(loc.uOpen, now.open * blink);
    gl.uniform1f(loc.uHappy, now.happy);
    gl.uniform1f(loc.uFin, now.fin);
    gl.uniform1f(loc.uTilt, now.tilt);
    gl.uniform1f(loc.uGlow, now.glow);
    gl.uniform1f(loc.uPx, 2.64 / Math.max(canvas.width, 1));
    gl.uniform2f(loc.uLook, now.look[0], now.look[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!still) frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);

  return {
    lost: () => gl.isContextLost(),
    setMood(name) { target = MOODS[name] ?? MOODS.idle; if (still) requestAnimationFrame(draw); },
    destroy() { cancelAnimationFrame(frame); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
