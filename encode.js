function encode() {
  self.onmessage = ({ data: { samples: x, eight, format, kbps } }) => {
    let buf;
    if (format === "wav") {
      let n = eight ? 1 : 2;
      buf = new ArrayBuffer(44 + x.length * n + ((x.length * n) % 2));
      let d = new DataView(buf);
      function str(i, s) {
        for (let j = 0; j < s.length; j++) d.setUint8(i + j, s.charCodeAt(j));
      }
      function w(i, v) {
        d.setUint16(i, v, true);
      }
      function l(i, v) {
        d.setUint32(i, v, true);
      }
      str(0, "RIFF");
      l(4, buf.byteLength - 8);
      str(8, "WAVEfmt ");
      l(16, 16);
      w(20, 1);
      w(22, 1);
      l(24, 8000);
      l(28, 8000 * n);
      w(32, n);
      w(34, 8 * n);
      str(36, "data");
      l(40, x.length * n);
      for (let i = 0; i < x.length; i++)
        eight
          ? d.setUint8(44 + i, Math.round(128 + 128 * x[i]))
          : d.setInt16(44 + 2 * i, Math.round(x[i] * 32768), true);
      buf = new Blob([buf], { type: "audio/wav" });
    } else {
      importScripts("/vendor/lame.min.js");
      const mp = new lamejs.Mp3Encoder(1, 8000, kbps),
        chunks = [];
      for (let i = 0; i < x.length; i += 1152) {
        const b = mp.encodeBuffer(
          Int16Array.from(x.subarray(i, i + 1152), (v) =>
            Math.round(v * 32768),
          ),
        );
        if (b.length) chunks.push(b);
        if (i % 69120 === 0)
          postMessage({ progress: Math.round((100 * i) / x.length) });
      }
      chunks.push(mp.flush());
      buf = new Blob(chunks, { type: "audio/mpeg" });
    }
    postMessage({ buf });
  };
}

encode();
