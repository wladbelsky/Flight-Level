"""IMA ADPCM as js/sound.js `unpack` reads it (tools/build_calls.py, tools/build_voices.py)"""
import base64

STEP = [min(32767, int(7 * 1.1**i)) for i in range(89)]
TURN = [-1, -1, -1, -1, 2, 4, 6, 8]


def pack(d):
    """IMA ADPCM, four bits a sample, the lower half of a byte first"""
    p = q = 0
    out = bytearray((len(d) + 1) // 2)
    for i, x in enumerate(d):
        step, diff = STEP[q], x - p
        c = min(7, abs(diff) * 4 // step)
        m = (step * (2 * c + 1)) >> 3
        p = max(-32768, min(32767, p - m if diff < 0 else p + m))
        q = max(0, min(88, q + TURN[c]))
        out[i >> 1] |= (c | (8 if diff < 0 else 0)) << (4 * (i & 1))
    return base64.b64encode(bytes(out)).decode()
