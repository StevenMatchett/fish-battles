// Ray-marches a layer of broken cumulus plus thin cirrus over the upper hemisphere, lit from one direction.
// Writes three greyscale tiles stacked vertically (raw 8-bit, W x 3H): sqrt of sun-lit scattering, ambient
// scattering, opacity. x = azimuth atan2(z,x), y = (elevation/90)^(1/1.7) from the horizon at the bottom.
//   clouds out.raw W sunx suny sunz coverage seed
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <stdint.h>
#include <omp.h>
#define N 128
static float base[N * N * N], det[N * N * N];
static uint32_t hs(int x, int y, int z, int s) { uint32_t h = x * 374761393u + y * 668265263u + z * 2147483647u + s * 1274126177u; h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; h *= 2246822519u; return h ^ (h >> 13); }
static float r01(int x, int y, int z, int s) { return (hs(x, y, z, s) & 0xffffff) / 16777216.0f; }
static int m(int a, int p) { a %= p; return a < 0 ? a + p : a; }
static float vnoise(float x, float y, float z, int p, int s) { // tiling gradient noise, 0..1
  int X = floorf(x), Y = floorf(y), Z = floorf(z); float fx = x - X, fy = y - Y, fz = z - Z, v = 0;
  float ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10), uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  for (int i = 0; i < 8; i++) { int a = i & 1, b = i >> 1 & 1, c = i >> 2, q = m(X + a, p), w = m(Y + b, p), e = m(Z + c, p);
    float gx = r01(q, w, e, s) * 2 - 1, gy = r01(q, w, e, s + 7) * 2 - 1, gz = r01(q, w, e, s + 13) * 2 - 1;
    v += (a ? ux : 1 - ux) * (b ? uy : 1 - uy) * (c ? uz : 1 - uz) * (gx * (fx - a) + gy * (fy - b) + gz * (fz - c)); }
  return v * 0.8f + 0.5f;
}
static float worley(float x, float y, float z, int p, int s) {
  int X = floorf(x), Y = floorf(y), Z = floorf(z); float d = 9;
  for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) for (int k = -1; k < 2; k++) { int q = m(X + i, p), w = m(Y + j, p), e = m(Z + k, p);
    float dx = X + i + r01(q, w, e, s) - x, dy = Y + j + r01(q, w, e, s + 1) - y, dz = Z + k + r01(q, w, e, s + 2) - z; d = fminf(d, dx * dx + dy * dy + dz * dz); }
  return 1 - fminf(1, sqrtf(d));
}
static float samp(const float *t, float x, float y, float z) { // x,y,z in tiles
  x = (x - floorf(x)) * N; y = (y - floorf(y)) * N; z = (z - floorf(z)) * N;
  int X = x, Y = y, Z = z; float fx = x - X, fy = y - Y, fz = z - Z; X &= N - 1; Y &= N - 1; Z &= N - 1; int X1 = (X + 1) & (N - 1), Y1 = (Y + 1) & (N - 1), Z1 = (Z + 1) & (N - 1);
  #define T(a, b, c) t[((c) * N + (b)) * N + (a)]
  float a = T(X, Y, Z) * (1 - fx) + T(X1, Y, Z) * fx, b = T(X, Y1, Z) * (1 - fx) + T(X1, Y1, Z) * fx, c = T(X, Y, Z1) * (1 - fx) + T(X1, Y, Z1) * fx, d = T(X, Y1, Z1) * (1 - fx) + T(X1, Y1, Z1) * fx;
  return (a * (1 - fy) + b * fy) * (1 - fz) + (c * (1 - fy) + d * fy) * fz;
}
static float ss(float a, float b, float x) { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
static float remap(float v, float a, float b) { return (v - a) / (b - a); }
static const float R = 6360, LO = 1.15f, HI = 2.75f; static float cover, off; // km
static float dens(float x, float h, float z, int fine) {
  float k = (h - LO) / (HI - LO); if (k <= 0 || k >= 1) return 0;
  float big = samp(base, x / 34 + off, 0.31f, z / 34 + off * 1.7f), c = cover + (big - 0.5f) * 1.5f; // clearings and banks
  float top = 0.35f + 0.65f * ss(0.35f, 0.75f, samp(base, x / 21, 0.77f + off, z / 21));
  float grad = ss(0, 0.07f, k) * (1 - ss(top * 0.35f, top, k));
  float b = samp(base, x / 7.3f + off, h / 7.3f, z / 7.3f) * grad, d = b - (1 - c);
  if (d <= 0) return 0;
  if (fine) { float e = samp(det, x / 1.55f, h / 1.55f, z / 1.55f) * 0.62f + samp(det, x / 0.47f, h / 0.47f, z / 0.47f) * 0.38f; e = k < 0.12f ? 1 - e * 0.5f : e; d -= (1 - e) * 0.34f * (1 - ss(0.1f, 0.5f, d)); if (d <= 0) return 0; }
  return fminf(1, d * 3.2f) * (0.55f + 0.75f * k);
}
static float hg(float c, float g) { return (1 - g * g) / (4 * 3.14159f * powf(1 + g * g - 2 * g * c, 1.5f)); }
int main(int c, char **v) {
  int W = atoi(v[2]), H = W / 4; float s[3] = { atof(v[3]), atof(v[4]), atof(v[5]) }; cover = atof(v[6]); off = atof(v[7]);
  #pragma omp parallel for
  for (int z = 0; z < N; z++) for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) {
    float X = x / (float)N, Y = y / (float)N, Z = z / (float)N, p = 0, a = 0.5f;
    for (int o = 0, f = 4; o < 4; o++, f *= 2, a *= 0.5f) p += a * vnoise(X * f, Y * f, Z * f, f, o * 31 + 5);
    float w = worley(X * 5, Y * 5, Z * 5, 5, 91) * 0.6f + worley(X * 11, Y * 11, Z * 11, 11, 92) * 0.27f + worley(X * 23, Y * 23, Z * 23, 23, 93) * 0.13f;
    base[(z * N + y) * N + x] = fminf(1, fmaxf(0, remap(p / 0.9375f, (1 - w) * 0.62f - 0.12f, 1.0f) * 1.25f));
    det[(z * N + y) * N + x] = worley(X * 6, Y * 6, Z * 6, 6, 71) * 0.55f + worley(X * 13, Y * 13, Z * 13, 13, 72) * 0.3f + worley(X * 27, Y * 27, Z * 27, 27, 73) * 0.15f;
  }
  unsigned char *o = calloc(W * H * 3, 1);
  const float EXT = 24; // per km at density 1
  #pragma omp parallel for schedule(dynamic, 4)
  for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) {
    float S = 0, A = 0, T = 1;
    float el = powf((j + 0.5f) / H, 1.7f) * 1.5707963f, az = (i + 0.5f) / W * 6.2831853f - 3.14159265f;
    float d[3] = { cosf(el) * cosf(az), sinf(el), cosf(el) * sinf(az) }, mu = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
    float ph = hg(mu, 0.8f) * 0.45f + hg(mu, 0.25f) * 0.45f + hg(mu, -0.2f) * 0.25f;
    float ph2 = hg(mu, 0.35f) * 0.6f + hg(mu, 0) * 0.4f;
    #define TO(h) (sqrtf(R * d[1] * R * d[1] + 2 * R * (h) + (h) * (h)) - R * d[1])
    float t0 = TO(LO), t1 = TO(HI), st = fminf((t1 - t0) / 90, 0.12f + t0 * 0.004f); int n = (t1 - t0) / st; if (n > 260) { n = 260; st = (t1 - t0) / n; }
    if (t0 < 130) for (int q = 0; q < n && T > 0.01f; q++) {
      float t = t0 + (q + r01(i, j, q, 3)) * st, x = d[0] * t, z = d[2] * t, h = sqrtf(R * R + 2 * R * d[1] * t + t * t) - R;
      float D = dens(x, h, z, 1); if (D <= 0) continue;
      float od = 0, l = 0.045f, at = 0; for (int u = 0; u < 6; u++) { at += l; od += dens(x + s[0] * at, h + s[1] * at, z + s[2] * at, u < 3) * l * 1.6f; at += l * 0.6f; l *= 1.75f; }
      od *= EXT; float ex = expf(-D * EXT * st), k = (h - LO) / (HI - LO), powder = 1 - 0.55f * expf(-D * 9);
      float sl = (expf(-od) * ph + 0.32f * expf(-od * 0.28f) * ph2 + 0.14f * expf(-od * 0.07f) * 0.08f) * powder;
      S += T * (1 - ex) * sl; A += T * (1 - ex) * (0.42f + 0.58f * k); T *= ex;
    }
    // cirrus: fibrous, high, mostly forward-scattering
    float tc = TO(8.5f), x = d[0] * tc, z = d[2] * tc, wx = samp(base, x / 60, 0.1f, z / 60) * 9, f = samp(base, (x + wx) / 38 + 0.3f, 0.6f, (z * 3.2f + wx) / 38), g = samp(det, (x + wx) / 16, 0.4f, (z * 4 + x * 0.6f) / 16);
    float ci = ss(0.42f, 0.95f, f) * (0.35f + 0.65f * g) * 0.17f * ss(0.02f, 0.2f, d[1]);
    S += T * ci * (ph * 0.8f + 0.05f); A += T * ci * 0.9f; T *= 1 - ci;
    int y = H - 1 - j;
    #define P(k, q) o[((k) * H + y) * W + i] = (unsigned char)(fminf(1, fmaxf(0, (q))) * 254 + r01(i, j, k, 9))
    P(0, sqrtf(S / 0.9f)); P(1, A); P(2, 1 - T);
  }
  FILE *f = fopen(v[1], "wb"); fwrite(o, 1, W * H * 3, f); fclose(f); return 0;
}
