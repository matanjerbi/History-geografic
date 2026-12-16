export const globeVert = /* glsl */`
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
void main() {
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const globeFrag = /* glsl */`
uniform sampler2D uDay;
uniform sampler2D uNight;
uniform sampler2D uTopo;
uniform sampler2D uWater;
uniform sampler2D uPolA;
uniform sampler2D uPolB;
uniform sampler2D uSel;
uniform float uMix;
uniform float uLights;
uniform float uPolAlpha;
uniform float uSelOn;
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uCam;
uniform vec3 uSelColor;
uniform vec2 uTopoTexel;
uniform float uRevOn;
uniform vec3 uRevCenter;
uniform float uRevAngle;
uniform sampler2D uZone;
uniform float uZoneOn;
uniform vec3 uZoneCenter;
uniform float uZoneAngle;
uniform float uDimBase;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;

void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCam - vW);

  // relief: perturb the normal with the topography gradient
  float h0 = texture2D(uTopo, vUv).r;
  float hx = texture2D(uTopo, vUv + vec2(uTopoTexel.x, 0.0)).r;
  float hy = texture2D(uTopo, vUv + vec2(0.0, uTopoTexel.y)).r;
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + 1e-5);
  vec3 north = normalize(cross(n, east));
  vec3 nb = normalize(n - (east * (hx - h0) + north * (hy - h0)) * 2.2);

  float water = texture2D(uWater, vUv).r;
  vec3 day = texture2D(uDay, vUv).rgb;
  float lum = dot(day, vec3(0.299, 0.587, 0.114));
  // atlas-at-dusk look: muted land, deep oceans
  vec3 land = mix(vec3(lum) * vec3(1.05, 0.98, 0.86), day, 0.45) * 0.62;
  vec3 ocean = vec3(0.012, 0.04, 0.085) + day * vec3(0.10, 0.18, 0.28);
  vec3 base = mix(land, ocean, water);

  float diff = max(dot(nb, uSun), 0.0);
  float light = 0.32 + 0.85 * diff;
  vec3 col = base * light;

  // political layer (crossfade between two historical snapshots)
  vec4 pa = texture2D(uPolA, vUv);
  vec4 pb = texture2D(uPolB, vUv);
  vec3 sp = normalize(vW);
  float m = uMix;
  float front = 0.0;
  if (uRevOn > 0.0) {
    // conquest spreading outward from a point: snapshot B is revealed inside the growing circle
    float ang = acos(clamp(dot(sp, uRevCenter), -1.0, 1.0));
    m = 1.0 - smoothstep(uRevAngle - 0.035, uRevAngle, ang);
    front = (smoothstep(uRevAngle - 0.05, uRevAngle - 0.01, ang) - smoothstep(uRevAngle - 0.01, uRevAngle + 0.02, ang)) * uRevOn;
  }
  vec4 pol = mix(pa, pb, m);
  col *= uDimBase;
  col = mix(col, pol.rgb * (0.38 + 0.75 * diff), pol.a * uPolAlpha);
  col += vec3(1.0, 0.85, 0.55) * front * pb.a * 1.6;

  // hand-drawn zones of control, also revealed from a centre outward
  if (uZoneOn > 0.0) {
    vec4 z = texture2D(uZone, vUv);
    float zang = acos(clamp(dot(sp, uZoneCenter), -1.0, 1.0));
    float zr = 1.0 - smoothstep(uZoneAngle - 0.04, uZoneAngle, zang);
    float zedge = (smoothstep(uZoneAngle - 0.06, uZoneAngle - 0.01, zang) - smoothstep(uZoneAngle - 0.01, uZoneAngle + 0.02, zang));
    col = mix(col, z.rgb * (0.5 + 0.7 * diff), z.a * zr * uZoneOn);
    col += z.rgb * zedge * step(0.05, z.a) * uZoneOn * 1.4;
  }

  // selected region glow
  if (uSelOn > 0.0) {
    float s = texture2D(uSel, vUv).a;
    float pulse = 0.55 + 0.45 * sin(uTime * 3.0);
    col += uSelColor * s * uSelOn * (0.18 + 0.16 * pulse);
  }

  // sun glint on water
  vec3 hl = normalize(uSun + v);
  float spec = pow(max(dot(n, hl), 0.0), 160.0) * water;
  col += vec3(1.0, 0.92, 0.75) * spec * 0.22;

  // modern city lights fade in with time, strongest on the dark side
  vec3 night = texture2D(uNight, vUv).rgb;
  col += night * vec3(1.0, 0.78, 0.45) * uLights * (0.35 + 0.9 * (1.0 - smoothstep(0.0, 0.35, diff)));

  // atmospheric rim
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.2);
  col += vec3(0.32, 0.58, 1.0) * fres * 0.42;

  gl_FragColor = vec4(col, 1.0);
}
`;

export const atmoVert = /* glsl */`
varying vec3 vN;
varying vec3 vW;
void main() {
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
export const atmoFrag = /* glsl */`
uniform vec3 uCam;
uniform vec3 uSun;
varying vec3 vN;
varying vec3 vW;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCam - vW);
  float rim = pow(1.0 - abs(dot(n, v)), 2.6);
  float sun = 0.55 + 0.45 * max(dot(n, uSun), 0.0);
  vec3 c = mix(vec3(0.25, 0.5, 1.0), vec3(0.65, 0.85, 1.0), rim);
  gl_FragColor = vec4(c * rim * sun * 1.0, rim * sun * 0.8);
}
`;

export const starVert = /* glsl */`
uniform float uTime;
uniform float uPR;
attribute float aSize;
attribute float aSeed;
attribute vec3 aColor;
varying vec3 vC;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPR;
  vC = aColor;
  vA = 0.55 + 0.45 * sin(uTime * (0.5 + aSeed * 2.0) + aSeed * 60.0);
}
`;
export const starFrag = /* glsl */`
varying vec3 vC;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  gl_FragColor = vec4(vC, exp(-d * d * 5.0) * (1.0 - d) * vA);
}
`;

export const cityVert = /* glsl */`
uniform float uYear;
uniform float uPR;
uniform float uTime;
uniform vec3 uCam;
attribute float aFound;
attribute float aSeed;
varying float vA;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * w;
  gl_Position = projectionMatrix * mv;
  float age = uYear - aFound;
  float appear = smoothstep(0.0, 40.0, age);
  float birth = exp(-max(age, 0.0) / 25.0) * step(0.0, age) * 0.7; // flash when founded
  vec3 n = normalize(w.xyz);
  float facing = smoothstep(0.0, 0.25, dot(n, normalize(uCam - w.xyz)));
  float tw = 0.85 + 0.15 * sin(uTime * 2.0 + aSeed * 40.0);
  gl_PointSize = (5.5 + birth * 9.0) * uPR * tw * clamp(3.2 / length(uCam), 0.7, 1.6);
  vA = appear * facing;
}
`;
export const cityFrag = /* glsl */`
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = exp(-d * d * 14.0);
  float glow = exp(-d * 4.0) * 0.5;
  vec3 c = mix(vec3(1.0, 0.78, 0.4), vec3(1.0), core);
  gl_FragColor = vec4(c, (core + glow) * vA);
}
`;

export const finalShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse;
uniform float uTime;
varying vec2 vUv;
float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  vec2 off = c * 0.0016 * (0.5 + r2 * 4.0);
  vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
  col *= mix(0.6, 1.0, smoothstep(0.62, 0.12, r2 * 1.6));
  col += (rand(vUv * 911.0 + fract(uTime)) - 0.5) * 0.012;
  gl_FragColor = vec4(col, 1.0);
}
`
};

export const arrowVert = /* glsl */`
varying vec2 vUv;
varying float vFres;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  vFres = abs(dot(n, normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}
`;
export const arrowFrag = /* glsl */`
uniform float uProgress;
uniform float uTime;
uniform float uFade;
uniform float uLen;
uniform vec3 uColor;
varying vec2 vUv;
varying float vFres;
void main() {
  if (vUv.x > uProgress) discard;
  // moving chevron stripes along the direction of travel
  float stripe = smoothstep(0.35, 0.5, fract(vUv.x * uLen * 9.0 - uTime * 1.6));
  float tail = smoothstep(0.0, 0.06, vUv.x);
  float head = smoothstep(uProgress - 0.12, uProgress, vUv.x);
  vec3 c = mix(uColor * 0.85, vec3(1.0), 0.25 * stripe + 0.45 * head * step(uProgress, 0.995));
  float a = (0.55 + 0.45 * vFres) * tail * uFade;
  gl_FragColor = vec4(c * (0.9 + 0.5 * stripe), a);
}
`;
export const fxVert = /* glsl */`
uniform float uT;
uniform float uPR;
uniform float uScale;
attribute vec3 aVel;
attribute float aSize;
attribute float aLife;
varying float vA;
varying float vK;
void main() {
  float k = clamp(uT / aLife, 0.0, 1.0);
  vec3 p = position + aVel * (1.0 - pow(1.0 - k, 2.5));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale * uPR * (1.0 + k * 1.5) / max(-mv.z, 0.05);
  vA = (1.0 - k) * step(0.0, uT);
  vK = k;
}
`;
export const fxFrag = /* glsl */`
uniform vec3 uColor;
uniform float uSmoke;
varying float vA;
varying float vK;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0 || vA <= 0.0) discard;
  if (uSmoke > 0.5) {
    float a = smoothstep(1.0, 0.0, d) * vA * 0.55;
    gl_FragColor = vec4(vec3(0.16, 0.15, 0.14) + 0.08 * (1.0 - vK), a);
  } else {
    float core = exp(-d * d * 10.0);
    vec3 c = mix(uColor, vec3(1.0, 0.95, 0.8), core);
    gl_FragColor = vec4(c, (core * 0.8 + exp(-d * 3.0) * 0.25) * vA);
  }
}
`;
export const ringFrag = /* glsl */`
uniform float uT;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  if (uT <= 0.0 || uT >= 1.0) discard;
  float r = length(vUv - 0.5) * 2.0;
  float k = clamp(uT, 0.02, 1.0);
  float w = 0.08 + 0.1 * k;
  float ring = smoothstep(k - w, k, r) - smoothstep(k, k + 0.02, r);
  float fill = (1.0 - smoothstep(0.0, k, r)) * 0.08 * (1.0 - k);
  gl_FragColor = vec4(uColor, (ring + fill) * (1.0 - k) * step(0.0, uT));
}
`;
export const ringVert = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export const sanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  // a single NaN/Inf pixel would be smeared by the bloom into a flickering black square
  if (!(c.r >= 0.0 && c.r < 1e4) || !(c.g >= 0.0 && c.g < 1e4) || !(c.b >= 0.0 && c.b < 1e4)) c = vec4(0.0, 0.0, 0.0, 1.0);
  gl_FragColor = vec4(min(c.rgb, vec3(6.0)), 1.0);
}
`
};
