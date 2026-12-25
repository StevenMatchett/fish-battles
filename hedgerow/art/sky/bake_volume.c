// Bakes the light grid: per half-metre cell, how much sky it sees, how much light bounces into it and from
// which side (RGBA = sky, bounce, dir.x, dir.z), then the light of every street lamp with real occlusion
// (RGBA = dir.xyz, sqrt irradiance). See build.sh.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <omp.h>
typedef struct { float a[3], b[3], alb; } Box;
static Box *B; static int nb, nx, ny, nz, nl; static float ox, oy, oz, cs, sun[3], moon[3], (*L)[3];
static float trace(const float *o, const float *d, float max, int *hb, int *ax) {
  float ix = 1 / (fabsf(d[0]) < 1e-9f ? 1e-9f : d[0]), iy = 1 / (fabsf(d[1]) < 1e-9f ? 1e-9f : d[1]), iz = 1 / (fabsf(d[2]) < 1e-9f ? 1e-9f : d[2]);
  float best = max; *hb = -1;
  for (int i = 0; i < nb; i++) {
    float x1 = (B[i].a[0] - o[0]) * ix, x2 = (B[i].b[0] - o[0]) * ix, y1 = (B[i].a[1] - o[1]) * iy, y2 = (B[i].b[1] - o[1]) * iy, z1 = (B[i].a[2] - o[2]) * iz, z2 = (B[i].b[2] - o[2]) * iz;
    float lx = fminf(x1, x2), hx = fmaxf(x1, x2), ly = fminf(y1, y2), hy = fmaxf(y1, y2), lz = fminf(z1, z2), hz = fmaxf(z1, z2);
    float lo = fmaxf(lx, fmaxf(ly, lz)), hi = fminf(hx, fminf(hy, hz));
    if (hi < 0 || lo > hi || lo >= best || lo < 0) continue;
    best = lo; *hb = i; *ax = lo == lx ? 0 : lo == ly ? 1 : 2;
  }
  return best;
}
static int blocked(const float *o, const float *d, float max) {
  float ix = 1 / (fabsf(d[0]) < 1e-9f ? 1e-9f : d[0]), iy = 1 / (fabsf(d[1]) < 1e-9f ? 1e-9f : d[1]), iz = 1 / (fabsf(d[2]) < 1e-9f ? 1e-9f : d[2]);
  for (int i = 0; i < nb; i++) {
    float x1 = (B[i].a[0] - o[0]) * ix, x2 = (B[i].b[0] - o[0]) * ix, y1 = (B[i].a[1] - o[1]) * iy, y2 = (B[i].b[1] - o[1]) * iy, z1 = (B[i].a[2] - o[2]) * iz, z2 = (B[i].b[2] - o[2]) * iz;
    float lo = fmaxf(fminf(x1, x2), fmaxf(fminf(y1, y2), fminf(z1, z2))), hi = fminf(fmaxf(x1, x2), fminf(fmaxf(y1, y2), fmaxf(z1, z2)));
    if (hi > 1e-4f && lo <= hi && lo < max) return 1;
  }
  return 0;
}
static int inside(const float *p) { for (int i = 0; i < nb; i++) if (p[0] > B[i].a[0] && p[0] < B[i].b[0] && p[1] > B[i].a[1] && p[1] < B[i].b[1] && p[2] > B[i].a[2] && p[2] < B[i].b[2]) return 1; return 0; }
#define ID(x, y, z) (((size_t)(z) * ny + (y)) * nx + (x))
/* light of all lamps at p: vector sum in v, returns scalar sum */
static float lampsAt(const float *p, float *v) {
  float E = 0; v[0] = v[1] = v[2] = 0;
  for (int i = 0; i < nl; i++) {
    float d[3] = { L[i][0] - p[0], L[i][1] - p[1], L[i][2] - p[2] }, r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    if (r2 > 18 * 18) continue;
    float r = sqrtf(r2) + 1e-4f; for (int k = 0; k < 3; k++) d[k] /= r;
    if (blocked(p, d, r - 0.03f)) continue;
    float w = 1 - powf(r / 18, 4), down = d[1] * 0.5f + 0.5f; // the lantern's cap keeps most light below it
    float e = w * w / fmaxf(r2, 0.5f) * (0.3f + 0.7f * fminf(1, down * 1.8f));
    E += e; for (int k = 0; k < 3; k++) v[k] += d[k] * e;
  }
  return E;
}
int main(int argc, char **argv) {
  FILE *f = fopen(argv[1], "r"); if (!f) return 1;
  if (fscanf(f, "%d %d %d %f %f %f %f %f %f %f %f %f %f %d", &nx, &ny, &nz, &ox, &oy, &oz, &cs, sun, sun + 1, sun + 2, moon, moon + 1, moon + 2, &nb) != 14) return 2;
  B = malloc(nb * sizeof *B);
  for (int i = 0; i < nb; i++) if (fscanf(f, "%f %f %f %f %f %f %f", B[i].a, B[i].a + 1, B[i].a + 2, B[i].b, B[i].b + 1, B[i].b + 2, &B[i].alb) != 7) return 3;
  if (fscanf(f, "%d", &nl) != 1) return 4;
  L = malloc(nl * sizeof *L); for (int i = 0; i < nl; i++) if (fscanf(f, "%f %f %f", L[i], L[i] + 1, L[i] + 2) != 3) return 5;
  const int D = 144; float dir[144][3];
  for (int i = 0; i < D; i++) { float y = 1 - (i + 0.5f) * 2 / D, r = sqrtf(1 - y * y), a = i * 2.39996323f; dir[i][0] = cosf(a) * r; dir[i][1] = y; dir[i][2] = sinf(a) * r; }
  size_t N = (size_t)nx * ny * nz;
  float *day = calloc(N * 4, 4), *lam = calloc(N * 4, 4); unsigned char *ok = calloc(N, 1);
  const float SUN = 5.0f; // sun : full-sky irradiance
  #pragma omp parallel for schedule(dynamic)
  for (int z = 0; z < nz; z++) for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) {
    float p[3] = { ox + (x + 0.5f) * cs, oy + (y + 0.5f) * cs, oz + (z + 0.5f) * cs }; size_t id = ID(x, y, z);
    if (inside(p)) continue;
    ok[id] = 1;
    float up = 0, sky = 0, bn = 0, dx = 0, dz = 0, lb = 0, lbv[3] = {0};
    for (int i = 0; i < D; i++) {
      int h, a; float t = trace(p, dir[i], 200, &h, &a), w = dir[i][1] > 0 ? 0.35f + 0.65f * dir[i][1] : 0; up += w;
      if (h < 0) { if (dir[i][1] > 0) { sky += w; dx += dir[i][0] * w; dz += dir[i][2] * w; } continue; }
      float n[3] = {0}; n[a] = dir[i][a] > 0 ? -1 : 1;
      float q[3]; for (int k = 0; k < 3; k++) q[k] = p[k] + dir[i][k] * t + n[k] * 0.02f;
      float nl_ = n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2], e = 0.0f;
      if (nl_ > 0 && !blocked(q, sun, 200)) e = nl_ * SUN;
      e += 0.0f; e *= B[h].alb; bn += e; dx += dir[i][0] * e * 0.4f; dz += dir[i][2] * e * 0.4f;
      if (t < 12) { float v[3]; float E = lampsAt(q, v); float g = fmaxf(0, v[0] * n[0] + v[1] * n[1] + v[2] * n[2]); (void)E; g *= B[h].alb; lb += g; for (int k = 0; k < 3; k++) lbv[k] += dir[i][k] * g; }
    }
    sky /= up; bn /= D; 
    float m = up * (sky + 0.12f); day[id * 4] = sky; day[id * 4 + 1] = bn; day[id * 4 + 2] = dx / m; day[id * 4 + 3] = dz / m;
    float V[3] = {0}, E = 0;
    for (int s = 0; s < 8; s++) {
      float q[3] = { p[0] + ((s & 1) - 0.5f) * 0.25f, p[1] + ((s >> 1 & 1) - 0.5f) * 0.25f, p[2] + ((s >> 2) - 0.5f) * 0.25f }, v[3];
      E += lampsAt(q, v) / 8; for (int k = 0; k < 3; k++) V[k] += v[k] / 8;
    }
    E += lb / D * 2; for (int k = 0; k < 3; k++) V[k] += lbv[k] / D * 2;
    for (int k = 0; k < 3; k++) lam[id * 4 + k] = E > 1e-6f ? V[k] / E : 0;
    lam[id * 4 + 3] = E;
  }
  /* a second and third bounce: light arriving from cells a ray can reach */
  for (int it = 0; it < 2; it++) {
    float *nw = malloc(N * 4);
    #pragma omp parallel for schedule(dynamic)
    for (int z = 0; z < nz; z++) for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) {
      size_t id = ID(x, y, z); nw[id] = 0; if (!ok[id]) continue;
      float p[3] = { ox + (x + 0.5f) * cs, oy + (y + 0.5f) * cs, oz + (z + 0.5f) * cs }, s = 0;
      for (int i = it; i < D; i += 3) {
        int h, a; float t = trace(p, dir[i], 60, &h, &a); if (h < 0) continue;
        int c[3]; float o[3] = { ox, oy, oz }; int m[3] = { nx, ny, nz };
        for (int k = 0; k < 3; k++) { c[k] = (int)((p[k] + dir[i][k] * fmaxf(0, t - 0.3f) - o[k]) / cs); c[k] = c[k] < 0 ? 0 : c[k] >= m[k] ? m[k] - 1 : c[k]; }
        size_t j = ID(c[0], c[1], c[2]); if (ok[j]) s += B[h].alb * (it ? day[j * 4 + 1] * 0.6f : day[j * 4] * 0.5f + day[j * 4 + 1] * 0.6f);
      }
      nw[id] = s / (D / 3);
    }
    for (size_t i = 0; i < N; i++) day[i * 4 + 1] += nw[i];
    free(nw);
  }
  /* bleed values into solid cells so filtering near walls stays sane */
  for (int it = 0; it < 3; it++) {
    unsigned char *k2 = malloc(N); memcpy(k2, ok, N);
    for (int z = 0; z < nz; z++) for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) {
      size_t id = ID(x, y, z); if (ok[id]) continue;
      float s[8] = {0}; int c = 0;
      for (int q = 0; q < 6; q++) { int X = x + (q == 0) - (q == 1), Y = y + (q == 2) - (q == 3), Z = z + (q == 4) - (q == 5); if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; size_t j = ID(X, Y, Z); if (!ok[j]) continue; c++; for (int k = 0; k < 4; k++) { s[k] += day[j * 4 + k]; s[4 + k] += lam[j * 4 + k]; } }
      if (c) { for (int k = 0; k < 4; k++) { day[id * 4 + k] = s[k] / c; lam[id * 4 + k] = s[4 + k] / c; } k2[id] = 1; }
    }
    memcpy(ok, k2, N); free(k2);
  }
  unsigned char *out = malloc(N * 8);
  #define U(v) (unsigned char)(fminf(1, fmaxf(0, (v))) * 255 + 0.5f)
  double as = 0, ab = 0;
  for (int z = 0; z < nz; z++) for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) {
    size_t id = ID(x, y, z) * 4, o1 = (((size_t)z * ny * 2 + y) * nx + x) * 4, o2 = (((size_t)z * ny * 2 + y + ny) * nx + x) * 4;
    as += day[id]; ab += day[id + 1];
    out[o1] = U(day[id]); out[o1 + 1] = U(sqrtf(day[id + 1] / 1.5f)); out[o1 + 2] = U(day[id + 2] * 0.5f + 0.5f); out[o1 + 3] = U(day[id + 3] * 0.5f + 0.5f);
    for (int k = 0; k < 3; k++) out[o2 + k] = U(lam[id + k] * 0.5f + 0.5f);
    out[o2 + 3] = U(sqrtf(lam[id + 3]));
  }
  printf("mean sky %.3f bounce %.3f\n", as / N, ab / N);
  f = fopen(argv[2], "wb"); fwrite(out, 1, N * 8, f); fclose(f); return 0;
}
