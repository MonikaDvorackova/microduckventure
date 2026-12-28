const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

// a canonical Huffman code from its code lengths: how many codes of each length, and the symbols in code order
function code(lengths) {
  const count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(lengths.length);
  for (const l of lengths) count[l]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  for (let i = 0; i < lengths.length; i++) if (lengths[i]) sym[offs[lengths[i]]++] = i;
  return [count, sym];
}

export function gunzip(src) {
  if (src[0] !== 0x1f || src[1] !== 0x8b || src[2] !== 8) throw new Error('not gzip');
  const flg = src[3], n = src.length;
  let pos = 10, bitbuf = 0, bitcnt = 0, op = 0;
  if (flg & 4) pos += 2 + (src[pos] | (src[pos + 1] << 8)); // FEXTRA
  if (flg & 8) while (src[pos++]); // FNAME
  if (flg & 16) while (src[pos++]); // FCOMMENT
  if (flg & 2) pos += 2; // FHCRC
  const out = new Uint8Array((src[n - 4] | (src[n - 3] << 8) | (src[n - 2] << 16) | (src[n - 1] << 24)) >>> 0); // ISIZE
  const bits = (k) => {
    while (bitcnt < k) { bitbuf |= src[pos++] << bitcnt; bitcnt += 8; }
    const v = bitbuf & ((1 << k) - 1);
    bitbuf >>>= k; bitcnt -= k;
    return v;
  };
  const decode = ([count, sym]) => {
    let c = 0, first = 0, index = 0;
    for (let len = 1; len < 16; len++) {
      if (!bitcnt) { bitbuf = src[pos++]; bitcnt = 8; }
      c |= bitbuf & 1; bitbuf >>>= 1; bitcnt--;
      const k = count[len];
      if (c - k < first) return sym[index + c - first];
      index += k; first = (first + k) << 1; c <<= 1;
    }
    throw new Error('bad deflate code');
  };
  let fixed = null, last;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) { // stored: to the next byte, then LEN, NLEN and the bytes
      bitbuf = bitcnt = 0;
      const len = src[pos] | (src[pos + 1] << 8);
      out.set(src.subarray(pos + 4, pos + 4 + len), op);
      pos += 4 + len; op += len;
      continue;
    }
    let lit, dst;
    if (type === 1) {
      if (!fixed) {
        const l = new Uint8Array(288).fill(8, 0, 144).fill(9, 144, 256).fill(7, 256, 280).fill(8, 280, 288);
        fixed = [code(l), code(new Uint8Array(30).fill(5))];
      }
      [lit, dst] = fixed;
    } else if (type === 2) {
      const hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4, cl = new Uint8Array(19), L = new Uint8Array(hlit + hdist);
      for (let i = 0; i < hclen; i++) cl[ORD[i]] = bits(3);
      const ch = code(cl);
      for (let i = 0; i < hlit + hdist;) {
        const s = decode(ch);
        if (s < 16) { L[i++] = s; continue; }
        let r, v = 0;
        if (s === 16) { v = L[i - 1]; r = 3 + bits(2); } else if (s === 17) r = 3 + bits(3); else r = 11 + bits(7);
        while (r--) L[i++] = v;
      }
      lit = code(L.subarray(0, hlit)); dst = code(L.subarray(hlit));
    } else throw new Error('bad deflate block');
    for (;;) {
      const s = decode(lit);
      if (s < 256) out[op++] = s;
      else if (s === 256) break;
      else {
        const len = LB[s - 257] + bits(LE[s - 257]), d = decode(dst), dist = DB[d] + bits(DE[d]);
        for (let e = op + len; op < e; op++) out[op] = out[op - dist];
      }
    }
  } while (!last);
  return op === out.length ? out : out.slice(0, op);
}
