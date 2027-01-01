/* Records a canvas and the sound of an AudioNode into one MP4, with a single clock: the clock of the sound.
   MediaRecorder starts the picture and the sound on two clocks, so on many computers the picture comes late. Here every picture gets the time of the
   sound that is being made at that moment, and a slow computer only saves fewer pictures. Nothing is uploaded.
   OndelleVideo.supported() gives the settings or null. start({context, source, canvas, config}) gives {frame(), stop()}; stop() gives the MP4 as a Blob. */
window.OndelleVideo = (function () {
  'use strict';
  const W32 = n => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n]), W16 = n => new Uint8Array([n >>> 8, n]), S = s => Uint8Array.from(s, c => c.charCodeAt(0));
  const cat = (...a) => { let n = 0, p = 0; for (const x of a) n += x.length; const o = new Uint8Array(n); for (const x of a) { o.set(x, p); p += x.length } return o };
  const box = (k, ...d) => { const b = cat(...d); return cat(W32(b.length + 8), S(k), b) }, full = (k, f, ...d) => box(k, W32(f), ...d), Z = n => new Uint8Array(n);
  const list = a => { const o = new Uint8Array(a.length * 4), v = new DataView(o.buffer); a.forEach((x, i) => v.setUint32(i * 4, x)); return o };
  const runs = a => { const r = []; for (const x of a) { if (r.length && r[r.length - 1] === x) r[r.length - 2]++; else r.push(1, x) } return r };
  const MATRIX = list([65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824]), VT = 90000;

  function trak(id, t, total) { const v = t.kind === 'v', n = t.size.length, dur = t.dur.reduce((a, b) => a + b, 0), r = runs(t.dur);
    const entry = v ? box('avc1', Z(6), W16(1), Z(16), W16(t.w), W16(t.h), W32(0x480000), W32(0x480000), Z(4), W16(1), Z(32), W16(24), W16(0xffff), box('avcC', t.desc)) :
      box(t.aac ? 'mp4a' : 'Opus', Z(6), W16(1), Z(8), W16(2), W16(16), Z(4), W32(t.rate * 65536), t.aac ? full('esds', 0, esds(t.desc)) : box('dOps', new Uint8Array([0, 2]), W16(t.skip), W32(t.rate), Z(3)));
    const stbl = box('stbl', full('stsd', 0, W32(1), entry), full('stts', 0, W32(r.length / 2), list(r)), full('stsc', 0, W32(1), list([1, 1, 1])), full('stsz', 0, W32(0), W32(n), list(t.size)), full('stco', 0, W32(n), list(t.at)),
      ...(v ? [full('stss', 0, W32(t.key.length), list(t.key))] : []));
    return box('trak', full('tkhd', 3, Z(8), W32(id), Z(4), W32(total), Z(8), W16(0), W16(v ? 0 : 1), W16(v ? 0 : 256), W16(0), MATRIX, W32(v ? t.w * 65536 : 0), W32(v ? t.h * 65536 : 0)),
      ...(t.skip ? [box('edts', full('elst', 0, W32(1), W32(total), W32(t.skip), W32(65536)))] : []),
      box('mdia', full('mdhd', 0, Z(8), W32(t.scale), W32(dur), W16(0x55c4), W16(0)), full('hdlr', 0, Z(4), S(v ? 'vide' : 'soun'), Z(12), S(v ? 'Video\0' : 'Sound\0')),
        box('minf', v ? full('vmhd', 1, Z(8)) : full('smhd', 0, Z(4)), box('dinf', full('dref', 0, W32(1), full('url ', 1))), stbl))) }
  function esds(d) { const t = (k, b) => cat(new Uint8Array([k, 0x80, 0x80, 0x80, b.length]), b); return t(3, cat(W16(2), Z(1), t(4, cat(new Uint8Array([0x40, 0x15, 0, 0, 0]), W32(192000), W32(192000), t(5, d))), t(6, new Uint8Array([2])))) }

  const TAP = 'registerProcessor("ondelle-tap",class extends AudioWorkletProcessor{constructor(){super();this.n=0;this.b=null;this.on=1;this.port.onmessage=()=>{this.send();this.on=0;this.port.postMessage(null)}}send(){if(this.n){this.port.postMessage({f:this.f,l:this.b[0].slice(0,this.n),r:this.b[1].slice(0,this.n)});this.n=0}}process(I){if(!this.on)return false;const i=I[0];if(!this.b)this.b=[new Float32Array(2048),new Float32Array(2048)];if(!this.n)this.f=currentFrame;for(const q of[0,1]){const s=i[q]||i[0];if(s)this.b[q].set(s,this.n);else this.b[q].fill(0,this.n,this.n+128)}this.n+=128;if(this.n>=2048)this.send();return true}})';
  let loaded = null;
  const tap = c => loaded && loaded.c === c ? loaded.p : (loaded = { c, p: (async () => { const u = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })); try { await c.audioWorklet.addModule(u) } finally { URL.revokeObjectURL(u) } })() }).p;

  async function supported() { try { if (!window.VideoEncoder || !window.AudioEncoder || !window.VideoFrame || !window.AudioData || !window.AudioWorkletNode) return null;
      let v = null, a = null; for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) { const q = { codec, width: 1080, height: 1920, bitrate: 7e6, framerate: 30, latencyMode: 'realtime', avc: { format: 'avc' } }, w = { ...q, width: 1920, height: 1080 }; if ((await VideoEncoder.isConfigSupported(q)).supported && (await VideoEncoder.isConfigSupported(w)).supported) { v = q; break } }
      if (!v) return null; for (const codec of ['mp4a.40.2', 'opus']) { let all = 1; for (const sampleRate of [48000, 44100]) { if (codec === 'opus' && sampleRate !== 48000) continue; if (!(await AudioEncoder.isConfigSupported({ codec, sampleRate, numberOfChannels: 2, bitrate: 192000 })).supported) all = 0 } if (all) { a = codec; break } }
      return a ? { video: v, audio: a } : null } catch (e) { return null } }

  async function start({ context: c, source, canvas, config, onerror }) { const rate = c.sampleRate; if ((config.audio === 'opus' && rate !== 48000) || !(await AudioEncoder.isConfigSupported({ codec: config.audio, sampleRate: rate, numberOfChannels: 2, bitrate: 192000 })).supported) throw new Error('sample rate ' + rate); await tap(c);
    const vt = { kind: 'v', w: canvas.width, h: canvas.height, scale: VT, size: [], at: [], ts: [], key: [] }, au = { kind: 'a', aac: config.audio !== 'opus', rate, scale: rate, skip: 0, size: [], at: [], n: 0 };
    let parts = [], part = [], held = 0, pos = 0, bad = null, f0 = -1, next = 0, last = -1, lastKey = -9e9, over = false; const fail = e => { if (!bad) { bad = e; if (onerror) onerror(e) } };
    const put = (t, k) => { const b = new Uint8Array(k.byteLength); k.copyTo(b); t.size.push(b.length); t.at.push(pos); pos += b.length; part.push(b); held += b.length; if (held > 8e6) { parts.push(new Blob(part)); part = []; held = 0 } };
    const V = new VideoEncoder({ error: fail, output(k, m) { const d = m && m.decoderConfig && m.decoderConfig.description; if (d && !vt.desc) vt.desc = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)); if (k.type === 'key') vt.key.push(vt.size.length + 1); vt.ts.push(k.timestamp); put(vt, k) } });
    V.configure({ ...config.video, width: canvas.width, height: canvas.height });
    const A = new AudioEncoder({ error: fail, output(k, m) { const d = m && m.decoderConfig && m.decoderConfig.description; if (d && !au.desc) { au.desc = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)); if (!au.aac && au.desc.length > 11) au.skip = au.desc[10] | au.desc[11] << 8 } au.step = au.step || Math.round((k.duration || (au.aac ? 1024e6 / rate : 20000)) * rate / 1e6); put(au, k) } });
    A.configure({ codec: config.audio, sampleRate: rate, numberOfChannels: 2, bitrate: 192000 });
    const feed = (l, r) => { const n = l.length, d = new Float32Array(n * 2); d.set(l); d.set(r, n); const x = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(next * 1e6 / rate), data: d }); next += n; try { A.encode(x) } catch (e) { fail(e) } x.close() };
    const node = new AudioWorkletNode(c, 'ondelle-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit' }), mute = c.createGain(); mute.gain.value = 0;
    let flushed; const ended = new Promise(r => flushed = r), ready = new Promise((ok, no) => { const w = setTimeout(() => no(new Error('no sound block')), 4000); node.port.onmessage = e => { const q = e.data; if (!q) return flushed(); if (f0 < 0) { f0 = q.f; clearTimeout(w); ok() }
        let gap = q.f - f0 - next; while (gap > 0) { const n = Math.min(gap, 4096); feed(new Float32Array(n), new Float32Array(n)); gap -= n } feed(q.l, q.r) } });
    source.connect(node); node.connect(mute); mute.connect(c.destination);
    const off = () => { try { source.disconnect(node) } catch (e) { } node.disconnect(); mute.disconnect() };
    try { await ready } catch (e) { off(); V.close(); A.close(); throw e }
    const now = () => Math.max(0, Math.round((c.currentTime - f0 / rate) * 1e6));
    return {
      frame() { if (over || bad || V.encodeQueueSize > 3) return; let t = now(); if (!vt.ts.length && last < 0) t = 0; if (t <= last) return; last = t; const f = new VideoFrame(canvas, { timestamp: t }), key = t - lastKey > 2e6; if (key) lastKey = t; try { V.encode(f, { keyFrame: key }) } catch (e) { fail(e) } f.close() },
      async stop() { over = true; node.port.postMessage(0); await Promise.race([ended, new Promise(r => setTimeout(r, 1500))]); off(); if (!bad || V.state !== 'closed') await V.flush().catch(fail); if (A.state !== 'closed') await A.flush().catch(fail); for (const q of [V, A]) if (q.state !== 'closed') q.close();
        if (!vt.size.length || !au.size.length || !vt.desc) throw bad || new Error('nothing recorded'); parts.push(...part);
        const end = Math.max(next * 1e6 / rate, last + 33333), T = vt.ts.concat(end).map(t => Math.round(t * VT / 1e6)); vt.dur = T.slice(1).map((t, i) => Math.max(1, t - T[i])); au.dur = au.size.map(() => au.step);
        const total = Math.round(end / 1000), ftyp = box('ftyp', S('isom'), W32(512), S('isomiso2avc1mp41')), moov = () => box('moov', full('mvhd', 0, Z(8), W32(1000), W32(total), W32(65536), W16(256), Z(10), MATRIX, Z(24), W32(3)), trak(1, vt, total), trak(2, au, total));
        const head = ftyp.length + moov().length + 8; for (const t of [vt, au]) t.at = t.at.map(x => x + head);
        const q = new Blob([ftyp, moov(), W32(pos + 8), S('mdat'), ...parts], { type: 'video/mp4' }); q.seconds = end / 1e6; return q } } }
  return { supported, start };
})();
