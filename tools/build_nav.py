#!/usr/bin/env python3
"""Bake the navigation data into js/data/nav.js. Standard library only:  python -I tools/build_nav.py

Sources, downloaded once into data_src/ (git-ignored):
  - OurAirports (public domain): airports, runways, navaids, frequencies — as they are today
  - FlightGear's Navaids/awy.dat, nav.dat (Robin A. Peel, GPL v2 or later, cycle 2013.10): the airways and their points
  - NOAA's World Magnetic Model 2025 (public domain): the magnetic variation, as a grid of 5 degrees

The airways are taken whole, with their own points; the airports with today's runways. The two meet by position."""
import base64, csv, datetime, gzip, io, json, math, os, re, struct, sys, urllib.request, zipfile
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data_src')
OUT = os.path.join(ROOT, 'js', 'data', 'nav.js')
OA = 'https://davidmegginson.github.io/ourairports-data/'
FG = 'https://gitlab.com/flightgear/fgdata/-/raw/next/Navaids/'
WMM = 'https://www.ncei.noaa.gov/sites/default/files/2024-12/WMM2025COF.zip'
FILES = [(OA + f + '.csv', 'oa/' + f + '.csv') for f in ('airports', 'runways', 'navaids', 'airport-frequencies', 'countries')]
FILES += [(FG + f, 'fg/' + f) for f in ('awy.dat.gz', 'nav.dat.gz')] + [(WMM, 'wmm/WMM2025COF.zip')]

MIN_RUNWAY = 5900  # ft (1800 m): what our aeroplane needs
HARD = re.compile(r'ASP|CON|BIT|PEM|TAR|PAV|SEAL|MAC|HARD|COM|COP', re.I)
SOFT = re.compile(r'GRAVEL|GRASS|TURF|DIRT|SAND|GRVL|GRE|EARTH|WATER|CLAY|SOIL|SNOW|ICE|CORAL', re.I)


def fetch():
    for url, name in FILES:
        path = os.path.join(SRC, name)
        if os.path.exists(path):
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        print('fetch', url, flush=True)
        req = urllib.request.Request(url, headers={'User-Agent': 'python-urllib'})
        with urllib.request.urlopen(req, timeout=120) as r:
            data = r.read()
        with open(path, 'wb') as f:
            f.write(data)


def table(name):
    with open(os.path.join(SRC, 'oa', name + '.csv'), encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def num(s, d=None):
    try:
        return float(s)
    except (TypeError, ValueError):
        return d


def km(a, b, c, d):
    p, q = math.radians(a), math.radians(c)
    h = math.sin((q - p) / 2) ** 2 + math.cos(p) * math.cos(q) * math.sin(math.radians(d - b) / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(h)))


def bearing(a, b, c, d):
    p, q, l = math.radians(a), math.radians(c), math.radians(d - b)
    return math.degrees(math.atan2(math.sin(l) * math.cos(q), math.cos(p) * math.sin(q) - math.sin(p) * math.cos(q) * math.cos(l))) % 360


def onward(lat, lon, brg, dist):
    """the point `dist` km away"""
    p, l, b, d = math.radians(lat), math.radians(lon), math.radians(brg), dist / 6371
    q = math.asin(math.sin(p) * math.cos(d) + math.cos(p) * math.sin(d) * math.cos(b))
    m = l + math.atan2(math.sin(b) * math.sin(d) * math.cos(p), math.cos(d) - math.sin(p) * math.sin(q))
    return math.degrees(q), (math.degrees(m) + 540) % 360 - 180


# ---------- the magnetic field ----------
def wmm(year):
    """the declination (degrees, east positive) as a function of (lat, lon) at sea level, from the model's coefficients"""
    z = zipfile.ZipFile(os.path.join(SRC, 'wmm', 'WMM2025COF.zip'))
    text = z.read([n for n in z.namelist() if n.upper().endswith('WMM.COF')][0]).decode()
    lines = text.split('\n')
    epoch = float(lines[0].split()[0])
    g, h, N = {}, {}, 12
    for l in lines[1:]:
        p = l.split()
        if len(p) != 6:
            continue
        n, m = int(p[0]), int(p[1])
        g[n, m] = float(p[2]) + (year - epoch) * float(p[4])
        h[n, m] = float(p[3]) + (year - epoch) * float(p[5])
    A, F, RE = 6378.137, 1 / 298.257223563, 6371.2

    def at(lat, lon):
        la, lo = math.radians(max(-89.99, min(89.99, lat))), math.radians(lon)
        e2 = F * (2 - F)
        rc = A / math.sqrt(1 - e2 * math.sin(la) ** 2)
        x, zz = rc * math.cos(la), rc * (1 - e2) * math.sin(la)
        r = math.hypot(x, zz)
        gc = math.asin(zz / r)  # the geocentric latitude
        s, c = math.sin(gc), math.cos(gc)
        # Schmidt half-normalised Legendre functions and their derivatives by the latitude
        P, D = {(0, 0): 1.0}, {(0, 0): 0.0}
        for n in range(1, N + 1):
            for m in range(n + 1):
                if n == m:
                    k = math.sqrt(1 - 1 / (2 * n)) if n > 1 else 1.0
                    P[n, m] = k * c * P[n - 1, m - 1]
                    D[n, m] = k * (c * D[n - 1, m - 1] - s * P[n - 1, m - 1])
                else:
                    k = 1 / math.sqrt(n * n - m * m)
                    q = math.sqrt((n - 1) ** 2 - m * m) if n - 1 > m else 0
                    P2, D2 = (P[n - 2, m], D[n - 2, m]) if q else (0, 0)
                    P[n, m] = k * ((2 * n - 1) * s * P[n - 1, m] - q * P2)
                    D[n, m] = k * ((2 * n - 1) * (s * D[n - 1, m] + c * P[n - 1, m]) - q * D2)
        X = Y = Z = 0.0
        for n in range(1, N + 1):
            f = (RE / r) ** (n + 2)
            for m in range(n + 1):
                cm, sm = math.cos(m * lo), math.sin(m * lo)
                a = g[n, m] * cm + h[n, m] * sm
                X -= f * a * D[n, m]
                Y += f * m * (g[n, m] * sm - h[n, m] * cm) * P[n, m] / c
                Z -= (n + 1) * f * a * P[n, m]
        t = gc - la
        return math.degrees(math.atan2(Y, X * math.cos(t) - Z * math.sin(t)))

    return at


# ---------- airports ----------
def ident_heading(s):
    m = re.match(r'(\d{1,2})', s or '')
    return int(m.group(1)) * 10 % 360 if m and 1 <= int(m.group(1)) <= 36 else None


def airports(var):
    runs, freqs = defaultdict(list), defaultdict(dict)
    for r in table('runways'):
        L = num(r['length_ft'], 0)
        s = r['surface'] or ''
        if L < MIN_RUNWAY or r['closed'] == '1' or (SOFT.search(s) and not HARD.search(s)):
            continue
        runs[r['airport_ident']].append(r)
    KIND = {'TWR': 'T', 'GND': 'G', 'APP': 'A', 'ATIS': 'I', 'DEP': 'D', 'CLD': 'C', 'DEL': 'C', 'DIR': 'A', 'RDR': 'A', 'A/D': 'A', 'RAD': 'A'}
    for f in table('airport-frequencies'):
        k, v = KIND.get(f['type'].strip().upper()), num(f['frequency_mhz'])
        if k and v and 118 <= v <= 137 and k not in freqs[f['airport_ident']]:
            freqs[f['airport_ident']][k] = round(v, 3)
    out, guessed = [], 0
    for a in table('airports'):
        code = a['icao_code'] or a['ident']
        if a['type'] not in ('large_airport', 'medium_airport') or not re.fullmatch('[A-Z]{4}', code):
            continue
        la, lo = float(a['latitude_deg']), float(a['longitude_deg'])
        R = []
        for r in runs.get(a['ident'], []):
            le, he, L = r['le_ident'].strip().upper(), r['he_ident'].strip().upper(), num(r['length_ft'])
            p = [num(r[k]) for k in ('le_latitude_deg', 'le_longitude_deg', 'he_latitude_deg', 'he_longitude_deg')]
            hdg = num(r['le_heading_degT'])
            if None not in p and (p[0], p[1]) != (p[2], p[3]) and max(km(la, lo, p[0], p[1]), km(la, lo, p[2], p[3])) < 12:
                # (its ends as given, if they are about as far apart as it is long)
                if not 0.6 < km(*p) / (L * 0.0003048) < 1.5:
                    p[0] = None
            else:
                p[0] = None
            if p[0] is None:
                if hdg is None:
                    hdg = ident_heading(le)
                    if hdg is None:
                        continue
                    hdg += var(la, lo)
                half = L * 0.0003048 / 2
                # two that lie side by side are kept apart
                side = {'L': -0.6, 'R': 0.6}.get(le[-1:], 0)
                c = onward(la, lo, hdg + 90, side)
                p = [*onward(*c, hdg + 180, half), *onward(*c, hdg, half)]
                guessed += 1
            el = num(a['elevation_ft'], 0)
            if not re.fullmatch(r'\d{1,2}[LCRTWG]?', le) or not re.fullmatch(r'\d{1,2}[LCRTWG]?', he):
                continue
            le, he = (x if len(re.match(r'\d+', x).group()) == 2 else '0' + x for x in (le, he))
            R.append([le, he, int(L), *(round(x, 5) for x in p), int(num(r['le_elevation_ft'], el)), int(num(r['he_elevation_ft'], el))])
        if not R:
            continue
        R.sort(key=lambda r: (-r[2], r[0]))
        out.append({
            'i': code, 'a': a['iata_code'] if re.fullmatch('[A-Z]{3}', a['iata_code'] or '') else '',
            'n': a['name'], 'c': a['municipality'], 'k': a['iso_country'], 'p': [round(la, 4), round(lo, 4)],
            'e': int(num(a['elevation_ft'], 0)), 's': (2 if a['type'][0] == 'l' else 1) if a['scheduled_service'] == 'yes' else 0,
            'r': R, 'f': freqs.get(a['ident'], {}),
        })
    seen, res = set(), []
    for a in sorted(out, key=lambda a: (a['i'], -a['s'])):
        if a['i'] not in seen:
            seen.add(a['i'])
            res.append(a)
    print(f"airports {len(res)}, runways {sum(len(a['r']) for a in res)} ({guessed} laid from their names), with a tower's frequency {sum('T' in a['f'] for a in res)}")
    return res


# ---------- radio beacons as they are today ----------
def beacons():
    KIND = {'VOR': 'V', 'VOR-DME': 'V', 'VORTAC': 'V', 'NDB': 'N', 'NDB-DME': 'N', 'DME': 'D', 'TACAN': 'D'}
    out = []
    for n in table('navaids'):
        k, f = KIND.get(n['type']), num(n['frequency_khz'])
        la, lo = num(n['latitude_deg']), num(n['longitude_deg'])
        if not k or la is None or not n['ident'].strip():
            continue
        dme = n['type'] in ('VOR-DME', 'VORTAC', 'NDB-DME', 'DME', 'TACAN')
        if k == 'D':
            f = num(n['dme_frequency_khz'], f)
        mhz = round(f / 1000, 2) if k != 'N' and f else int(f or 0)
        out.append([n['ident'].strip().upper(), n['name'].strip(), k + ('+' if dme and k != 'D' else ''), mhz, round(la, 4), round(lo, 4), num(n['magnetic_variation_deg'])])
    out.sort(key=lambda b: (b[0], b[4], b[5]))
    return out


# ---------- airways ----------
def lines(name):
    with gzip.open(os.path.join(SRC, 'fg', name), 'rt', encoding='latin-1') as f:
        L = f.read().replace('\r', '').split('\n')
    return L


def airways(now):
    L = lines('awy.dat.gz')
    credit = next(x for x in L[:3] if 'Copyright' in x)
    radio = defaultdict(list)
    for l in lines('nav.dat.gz')[3:]:
        p = l.split()
        if p and p[0] in ('2', '3') and len(p) > 8:
            radio[p[7]].append((p[0], float(p[1]), float(p[2]), int(p[4])))
    fresh = defaultdict(list)
    for b in now:
        fresh[b[0]].append(b)
    node, names, E, way, ways = {}, [], [], {}, []

    def nid(name, la, lo):
        k = (name, round(float(la), 4), round(float(lo), 4))
        if k not in node:
            node[k] = len(names)
            names.append(k)
        return node[k]

    for l in L[3:]:
        p = l.split()
        if len(p) < 10:
            continue
        a, b = nid(*p[0:3]), nid(*p[3:6])
        if a == b:
            continue
        w = p[9]
        if w not in way:
            way[w] = len(ways)
            ways.append(w)
        E.append((a, b, int(p[6]) - 1, int(p[7]), int(p[8]), way[w]))
    # the points in the order of where they lie: neighbours have near numbers
    order = sorted(range(len(names)), key=lambda i: (round(names[i][1] / 4), names[i][2]))
    new = {o: i for i, o in enumerate(order)}
    names = [names[o] for o in order]
    E = sorted((min(new[a], new[b]), max(new[a], new[b]), lv, lo, hi, w) for a, b, lv, lo, hi, w in E)
    kinds, today = [], 0
    for i, (n, la, lo) in enumerate(names):
        best = [r for r in radio.get(n, []) if km(la, lo, r[1], r[2]) < 3]
        if not best:
            continue
        k, f = ('V', best[0][3] / 100) if best[0][0] == '3' else ('N', best[0][3])
        for r in best:
            if r[0] == '3':
                k, f = 'V', r[3] / 100
        t = [b for b in fresh.get(n, []) if b[2][0] == k and km(la, lo, b[4], b[5]) < 8]
        if t:
            f, today = t[0][3], today + 1
        kinds.append([i, k, f, t[0][1] if t else ''])
    print(f'airway points {len(names)}, of them beacons {len(kinds)} ({today} still there today); segments {len(E)}, airways {len(set(x for w in ways for x in w.split("-")))}')
    assert len(names) < 65536 and max(len(n[0]) for n in names) <= 5
    return credit, names, E, ways, kinds


def b64(fmt, vals):
    return base64.b64encode(struct.pack('<%d%s' % (len(vals), fmt), *vals)).decode()


def main():
    fetch()
    t = datetime.date.today()
    year = t.year + t.timetuple().tm_yday / 365
    var = wmm(year)
    # the model against what the beacons' table says of the field where they stand
    B = beacons()
    off = sorted(abs((var(b[4], b[5]) - b[6] + 180) % 360 - 180) for b in B if b[6] is not None and abs(b[4]) < 65)
    print(f'variation: the model and the table differ by {off[len(off) // 2]:.2f} in the middle, {off[int(len(off) * 0.95)]:.2f} at 95 %')
    A = airports(var)
    credit, P, E, ways, kinds = airways(B)
    grid = [[round(var(la, lo) * 10) for lo in range(-180, 181, 5)] for la in range(-90, 91, 5)]
    names = {c['code']: c['name'] for c in table('countries')}
    used = {a['k'] for a in A}
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        w = lambda name, v: f.write(f'const {name} = ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) + ';\n')
        f.write("'use strict';\n/* Generated by tools/build_nav.py — do not edit by hand.\n"
                f'   Airports, runways, beacons, frequencies: OurAirports (public domain), {t}.\n'
                '   DATA_AWY, the airways: FlightGear Navaids/awy.dat and nav.dat, changed in form only (points numbered, packed):\n   '
                + credit.strip().replace('*/', '* /').replace('\ufffd', '(c)').replace('\xa9', '(c)') + '\n'
                '   DATA_VAR: the World Magnetic Model 2025, NOAA / BGS (public domain). Not for real navigation. */\n')
        w('DATA_COUNTRY', {k: names.get(k, k) for k in sorted(used)})
        w('DATA_APT', [[a['i'], a['a'], a['n'], a['c'], a['k'], *a['p'], a['e'], a['s'], a['r'], a['f']] for a in A])
        w('DATA_NAVAID', [b[:6] for b in B])
        w('DATA_VAR', {'year': round(year, 2), 'step': 5, 'deg10': grid})
        w('DATA_AWY', {
            'names': ' '.join(n[0] for n in P), 'lat': b64('i', [round(n[1] * 1e4) for n in P]), 'lon': b64('i', [round(n[2] * 1e4) for n in P]),
            'a': b64('H', [e[0] for e in E]), 'b': b64('H', [e[1] for e in E]),
            # the lowest and the highest level in fives, the high airways marked in the top bit
            'lo': b64('B', [min(127, e[3] // 5) | (e[2] << 7) for e in E]), 'hi': b64('B', [min(255, e[4] // 5) for e in E]),
            'w': b64('H', [e[5] for e in E]), 'ways': ' '.join(ways), 'radio': kinds,
        })
    print('js/data/nav.js', os.path.getsize(OUT), 'bytes')


if __name__ == '__main__':
    main()
