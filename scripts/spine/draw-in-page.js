/**
 * Runs inside a browser page (build-foe-art.mjs hands it over): draws a posed
 * skeleton's triangles with WebGL, large, and hands back the picture trimmed
 * to its ink. Plain page code, no imports.
 */
globalThis.drawFoe = async ({ parts, pages, box, oversample }) => {
  const load = async (src) => { const img = new Image(); img.src = src; await img.decode(); return img; };
  const images = new Map(await Promise.all(Object.entries(pages).map(async ([name, src]) => [name, await load(src)])));
  const xs = parts.flatMap((p) => p.xy.filter((_, i) => i % 2 === 0));
  const ys = parts.flatMap((p) => p.xy.filter((_, i) => i % 2 === 1));
  const bound = (list, pick) => list.reduce((a, b) => pick(a, b), list[0]);
  const [x1, x2, y1, y2] = [bound(xs, Math.min), bound(xs, Math.max), bound(ys, Math.min), bound(ys, Math.max)];
  const scale = Math.min((box * oversample) / Math.max(x2 - x1, y2 - y1), 4096 / Math.max(x2 - x1, y2 - y1));
  const canvas = new OffscreenCanvas(Math.ceil((x2 - x1) * scale) + 4, Math.ceil((y2 - y1) * scale) + 4);
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true, preserveDrawingBuffer: true });
  const shader = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, "attribute vec2 p;attribute vec2 t;varying vec2 v;uniform vec4 m;void main(){v=t;gl_Position=vec4(p.x*m.x+m.z,p.y*m.y+m.w,0.,1.);}"));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, "precision highp float;varying vec2 v;uniform sampler2D s;uniform vec4 c;void main(){vec4 x=texture2D(s,v);gl_FragColor=vec4(x.rgb*c.rgb*c.a,x.a*c.a);}"));
  gl.linkProgram(program);
  gl.useProgram(program);
  const sx = (2 * scale) / canvas.width;
  const sy = (2 * scale) / canvas.height;
  gl.uniform4f(gl.getUniformLocation(program, "m"), sx, sy, -1 - x1 * sx + 4 / canvas.width, -1 - y1 * sy + 4 / canvas.height);
  const textures = new Map([...images].map(([name, img]) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    return [name, texture];
  }));
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.enable(gl.BLEND);
  // normal, additive, multiply, screen
  const BLENDS = [[gl.ONE, gl.ONE_MINUS_SRC_ALPHA], [gl.ONE, gl.ONE], [gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA], [gl.ONE, gl.ONE_MINUS_SRC_COLOR]];
  const attribute = (name, data) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  };
  for (const part of parts) {
    gl.bindTexture(gl.TEXTURE_2D, textures.get(part.page));
    const [src, dst] = BLENDS[part.blend] ?? BLENDS[0];
    // Light adds to what is there, never to what is not: the picture has no backdrop.
    gl.blendFuncSeparate(src, dst, part.blend === 0 ? gl.ONE : gl.ZERO, part.blend === 0 ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
    gl.uniform4f(gl.getUniformLocation(program, "c"), ...part.color);
    attribute("p", part.xy);
    attribute("t", part.uv);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(part.tri), gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, part.tri.length, gl.UNSIGNED_SHORT, 0);
  }
  return trimmed(canvas, box);
};

/** The picture without its empty edges, its longer side `box` pixels, made smaller by halves so nothing shimmers. */
async function trimmed(canvas, box) {
  const flat = new OffscreenCanvas(canvas.width, canvas.height);
  const ctx = flat.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  const { data } = ctx.getImageData(0, 0, flat.width, flat.height);
  let [l, t, r, b] = [flat.width, flat.height, 0, 0];
  for (let y = 0; y < flat.height; y++) for (let x = 0; x < flat.width; x++) if (data[(y * flat.width + x) * 4 + 3] > 24) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  let [w, h] = [r - l + 1, b - t + 1];
  let from = new OffscreenCanvas(w, h);
  from.getContext("2d").drawImage(flat, -l, -t);
  const fit = Math.min(1, box / Math.max(w, h));
  const [endW, endH] = [Math.max(1, Math.round(w * fit)), Math.max(1, Math.round(h * fit))];
  while (w > endW) {
    [w, h] = w / 2 >= endW ? [Math.round(w / 2), Math.round(h / 2)] : [endW, endH];
    const next = new OffscreenCanvas(w, h);
    const c = next.getContext("2d");
    c.imageSmoothingQuality = "high";
    c.drawImage(from, 0, 0, w, h);
    from = next;
  }
  const blob = await from.convertToBlob({ type: "image/webp", quality: 0.9 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { width: from.width, height: from.height, webp: btoa(text) };
}
