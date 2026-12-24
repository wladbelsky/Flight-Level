"""FLAC, mono 16 bit, in plain Python (tools/build_voices.py): `read(path)` → (rate, samples), held against the sum in the file"""
import hashlib, struct

FIXED = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]]


def read(path):
    raw = open(path, 'rb').read()
    assert raw[:4] == b'fLaC', path
    at, last = 4, False
    while not last:
        last, kind, n = raw[at] >> 7, raw[at] & 127, int.from_bytes(raw[at + 1:at + 4], 'big')
        if kind == 0:
            v = int.from_bytes(raw[at + 14:at + 22], 'big')
            rate, ch, depth, total, md5 = v >> 44, (v >> 41 & 7) + 1, (v >> 36 & 31) + 1, v & (1 << 36) - 1, raw[at + 22:at + 38]
        at += 4 + n
    assert (ch, depth) == (1, 16), path
    # the bits as a string: slow machines read it quickly enough
    b = bin(int.from_bytes(b'\x01' + raw[at:], 'big'))[3:]
    p, out = 0, []

    def u(n):
        nonlocal p
        p += n
        return int(b[p - n:p], 2) if n else 0

    def s(n):
        v = u(n)
        return v - (1 << n) if n and v >> (n - 1) else v

    def residual(size, order):
        nonlocal p
        wide, esc = ((4, 15), (5, 31))[u(2)]
        parts, res = u(4), []
        for i in range(1 << parts):
            n, k = (size >> parts) - (0 if i else order), u(wide)
            if k == esc:
                k = u(5)
                res += [s(k) for _ in range(n)]
                continue
            for _ in range(n):
                one = b.index('1', p)
                v = one - p
                p = one + 1
                if k:
                    v = v << k | int(b[p:p + k], 2)
                    p += k
                res.append(v >> 1 ^ -(v & 1))
        return res

    while len(out) < total:
        assert u(14) == 0x3ffe, path
        u(2)
        size, r = u(4), u(4)
        u(8)
        lead = b.index('0', p) - p  # the frame's number, as UTF-8 writes one
        p += 8 * max(1, lead)
        size = 192 if size == 1 else 576 << size - 2 if size < 6 else u(8) + 1 if size == 6 else u(16) + 1 if size == 7 else 256 << size - 8
        u({12: 8, 13: 16, 14: 16}.get(r, 0))
        u(8)
        u(1)
        kind, waste = u(6), 0
        if u(1):
            waste = b.index('1', p) - p + 1
            p += waste
        w = 16 - waste
        if kind == 0:
            d = [s(w)] * size
        elif kind == 1:
            d = [s(w) for _ in range(size)]
        else:
            order = kind - 31 if kind >= 32 else kind - 8
            d = [s(w) for _ in range(order)]
            if kind >= 32:
                bits, shift = u(4) + 1, s(5)
                c = [s(bits) for _ in range(order)]
            else:
                shift, c = 0, FIXED[order]
            c = c[::-1]
            for e in residual(size, order):
                d.append(e + (sum(map(int.__mul__, c, d[-order:])) >> shift if order else 0))
        out += [x << waste for x in d] if waste else d
        p += -p % 8 + 16
    assert hashlib.md5(struct.pack('<%dh' % total, *out)).digest() == md5, path
    return rate, out
