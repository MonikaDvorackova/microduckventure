import { BIOME_GLSL } from '../land/biome.js';

export const ATMO_GLSL = /* glsl */`
${BIOME_GLSL}
const vec3 SKY_ZEN = vec3(.050, .185, .62);
const vec3 SKY_MID = vec3(.20, .46, .92);
const vec3 SKY_HOR = vec3(.62, .80, .98);
const vec3 SUN_WARM = vec3(1., .78, .50);
// the scattered light of the sky along rd, without the sun disc and the cirrus (cheap: used by the haze too).
// bw = the biome weights at the camera: the mountains have a harder, deeper blue, the snow country a pale milky
// sky, the desert a tan horizon under a deep zenith.
vec3 skyAirB(vec3 rd, vec4 bw) {
  float y = max(rd.y, 0.);
  float mu = max(dot(rd, uSun), 0.);
  // out of the air (uSpace -> 1) the gradient squeezes down onto the horizon and the zenith goes black
  float k = mix(1., 9., uSpace);
  float t = 1. - exp(-y * 3.2 * k);                       // 0 on the horizon, 1 overhead
  vec3 hor = SKY_HOR, mid = SKY_MID, zen = SKY_ZEN;
  if (bw.x < .999) {
    hor = hor * bw.x + vec3(.56, .78, 1.) * bw.y + vec3(.86, .90, .95) * bw.z + vec3(.95, .82, .60) * bw.w;
    mid = mid * bw.x + vec3(.15, .40, .95) * bw.y + vec3(.46, .62, .86) * bw.z + vec3(.30, .50, .84) * bw.w;
    zen = zen * bw.x + vec3(.032, .14, .60) * bw.y + vec3(.13, .26, .55) * bw.z + vec3(.045, .16, .58) * bw.w;
  }
  vec3 c = mix(hor, mid, ss(0., .42, t));
  c = mix(c, zen, ss(.30, 1., t));
  // a warm wash around the sun and along the horizon under it
  c += SUN_WARM * (pow(mu, 5.) * .16 + pow(mu, 40.) * .30) * (1. - .5 * t);
  c = mix(c, c * vec3(1.06, 1.0, .90) + vec3(.05, .03, 0.), (1. - t) * pow(mu, 3.) * .6);
  float fade = (1. - uSpace) * mix(1., exp(-y * 14.), uSpace);
  return c * 2.2 * fade;
}
vec3 skyAir(vec3 rd) { return skyAirB(rd, biomeW(uCam.xz)); }
// high cirrus: streaks on a ceiling far above, so they drift past with the camera's own speed
// (whole numbers of repeats over the world's period, 65,536 m: no jump when the duck goes round the world)
float cirrus(vec3 rd) {
  if (rd.y < .035 || uCam.y > 9500.) return 0.;
  vec2 q = (rd.xz / rd.y) * (9500. - uCam.y) + uCam.xz;
  float a = texture(uDetailTex, q * vec2(3., 1.) / 65536. + vec2(uTime * .0004, 0.)).a;
  float b = texture(uDetailTex, q.yx * vec2(7., 2.) / 65536. + .31).a;
  float m = ss(.50, .80, a * .72 + b * .42);
  return m * ss(.035, .16, rd.y) * (1. - ss(6500., 9500., uCam.y)) * .55;
}
// the colour of the sky along a direction (HDR, linear; the sun disc is in it)
vec3 skyCol(vec3 rd) {
  vec3 c = skyAir(rd);
  float mu = max(dot(rd, uSun), 0.);
  float ci = cirrus(rd);
  c = mix(c, (vec3(.95, .97, 1.) * 2.5 + SUN_WARM * pow(mu, 8.) * 2.) * (1. - uSpace), ci);
  c += SUN_WARM * (pow(mu, 400.) * .9 + pow(mu, 3000.) * 36.) * (1. - uSpace) * (1. - ci * .6);
  c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(.30, .33, .38), uGloom * (1. - uSpace)); // FROM LAB: the storm's grey sky
  return c;
}
// the air between the camera and a lit point wp: c is the point's colour, rd the view ray, da the length of
// the ray's part that runs through air (metres). The air is densest at sea level and thins with height
// (scale height 1.6 km), so islands sink into a blue distance while the view from high up stays clear.
vec3 airHaze(vec3 c, vec3 wp, vec3 rd, float da) {
  float y0 = max(uCam.y, 0.) / 1600., y1 = max(wp.y, 0.) / 1600.;
  float dy = y1 - y0;
  float dens = abs(dy) > .002 ? (exp(-y0) - exp(-y1)) / dy : exp(-y0);     // mean density along the ray
  vec4 bw = biomeW(uCam.xz);
  float od = da * dens * dot(bw, vec4(1., .7, 2.4, 1.7));        // clear mountain air, snow mist, desert dust
  vec3 T = exp(-od * vec3(.000030, .000042, .000062));                    // blue goes first: far things turn blue
  float hz = 1. - exp(-od * .000036);
  // what the air itself sends back: the horizon's colour towards that side, a little deeper than the sky
  vec3 hd = normalize(vec3(rd.x, .045, rd.z));
  vec3 air = skyAirB(hd, bw) * (vec3(.80, .90, 1.02) * (1. - bw.w) + vec3(.98, .90, .78) * bw.w);
  air = mix(air, vec3(dot(air, vec3(.3, .5, .2))) * vec3(.36, .39, .44), uGloom); // FROM LAB: grey distance in the storm
  float keep = 1. - uSpace;
  return mix(c, c * T + air * hz, keep);
}
`;
