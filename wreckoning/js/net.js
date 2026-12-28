// Multiplayer. Everyone meets on Brandon's existing Dead Reckoning relay (2 people per room), so a crew of 4 is
// three rooms: CODE1, CODE2, CODE3, with the host sitting in all of them. Once two players can see each other the
// traffic moves to a direct connection, and falls back to the relay if that is not possible.
export const RELAY = new URLSearchParams(location.search).get('relay') || 'wss://dead-reckoning-mp.toxieon.workers.dev';
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
export const newCode = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };

class Link {
  constructor(ws, host) { this.ws = ws; this.host = host; this.direct = false; this.on = () => { }; this.gone = () => { }; this.cand = []; this.seen = performance.now(); }
  raw(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  send(o, fast) {
    const s = JSON.stringify(o), ch = fast ? this.fast : this.sure;
    if (ch && ch.readyState === 'open') { if (fast && ch.bufferedAmount > 60000) return; ch.send(s); } else if (this.ws && this.ws.readyState === 1) this.ws.send(s);
  }
  got(m) { this.seen = performance.now(); if (m.t === 'rtc') this.signal(m); else this.on(m); }
  peer() {
    if (this.pc || !window.RTCPeerConnection || /[?&]norTC/i.test(location.search)) return; const pc = this.pc = new RTCPeerConnection(ICE);
    pc.onicecandidate = e => { if (e.candidate) this.raw({ t: 'rtc', c: e.candidate }); };
    pc.onconnectionstatechange = () => { this.direct = pc.connectionState === 'connected'; if (pc.connectionState === 'failed') { this.fast = this.sure = null; } };
    const ch = c => { c.onmessage = e => { try { this.got(JSON.parse(e.data)); } catch (_) { } }; c.onclose = () => { if (this[c.label] === c) this[c.label] = null; }; this[c.label] = c; };
    if (this.host) { ch(pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 })); ch(pc.createDataChannel('sure')); pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => this.raw({ t: 'rtc', s: pc.localDescription })).catch(() => { }); }
    else pc.ondatachannel = e => ch(e.channel);
  }
  async signal(m) {
    if (!this.pc) this.peer(); const pc = this.pc; if (!pc) return;
    try {
      if (m.s) { await pc.setRemoteDescription(m.s); if (m.s.type === 'offer') { await pc.setLocalDescription(await pc.createAnswer()); this.raw({ t: 'rtc', s: pc.localDescription }); } for (const c of this.cand.splice(0)) await pc.addIceCandidate(c); }
      else if (m.c) { if (pc.remoteDescription) await pc.addIceCandidate(m.c); else this.cand.push(m.c); }
    } catch (e) { }
  }
  close() { this.gone = () => { }; try { if (this.pc) this.pc.close(); } catch (_) { } try { if (this.ws) { this.ws.onclose = null; this.ws.close(); } } catch (_) { } }
}

export class HostNet {
  constructor(code, slots, onLink, onState) { this.code = code; this.onLink = onLink; this.onState = onState; this.links = []; this.dead = false; for (let i = 1; i <= slots; i++) this.slot(i); }
  slot(i, wait = 0) {
    if (this.dead) return; setTimeout(() => {
      if (this.dead) return; let ws; try { ws = new WebSocket(`${RELAY}/room/${this.code}${i}`); } catch (e) { return this.onState('down'); }
      let link = null, again = false; const redo = () => { if (again) return; again = true; if (link) { const g = link.gone; link.close(); this.links = this.links.filter(l => l !== link); g(); } else { ws.onclose = null; try { ws.close(); } catch (_) { } } this.slot(i, link ? 700 : 3500); };
      ws.onopen = () => this.onState('up'); ws.onerror = () => this.onState('down');
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (_) { return; } if (m.type === 'start') { link = new Link(ws, true); this.links.push(link); this.onLink(link); link.peer(); } else if (m.type === 'left') redo(); else if (link && m.t) link.got(m); };
      ws.onclose = redo;
    }, wait);
  }
  close() { this.dead = true; this.links.forEach(l => l.close()); }
}
export function join(code, slots) {
  return new Promise((ok, no) => {
    let i = 0; const next = why => { if (++i > slots) return no(new Error(why)); let ws, done = false; try { ws = new WebSocket(`${RELAY}/room/${code}${i}`); } catch (e) { return no(new Error('server')); }
      const fail = w => { if (done) return; done = true; ws.onclose = null; try { ws.close(); } catch (_) { } clearTimeout(tm); next(w); }; const tm = setTimeout(() => fail('server'), 7000);
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (_) { return; } if (done) return;
        if (m.type === 'full') fail('full'); else if (m.type === 'waiting') fail(i === 1 || why !== 'full' ? 'nobody' : 'full'); else if (m.type === 'start') { if (m.side === 'a') return fail('nobody'); done = true; clearTimeout(tm); const l = new Link(ws, false); ws.onmessage = ev => { let q; try { q = JSON.parse(ev.data); } catch (_) { return; } if (q.type === 'left') { const g = l.gone; l.close(); g(); } else if (q.t) l.got(q); }; ws.onclose = () => { if (!l.direct) { const g = l.gone; l.close(); g(); } }; ok(l); } };
      ws.onclose = () => fail('server'); };
    next('server');
  });
}

// Proximity voice: one-way calls from whoever has their mic on to everyone else, quieter the further away they are.
export class Voice {
  constructor(send, ctx) { this.send = send; this.ctx = ctx; this.out = {}; this.in = {}; this.stream = null; }
  async start(ids) { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); ids.forEach(i => this.call(i)); }
  stop() { if (this.stream) this.stream.getTracks().forEach(t => t.stop()); this.stream = null; for (const k in this.out) this.out[k].close(); this.out = {}; }
  call(id) { if (!this.stream) return; if (this.out[id]) this.out[id].close(); const pc = this.out[id] = new RTCPeerConnection(ICE); this.stream.getTracks().forEach(t => pc.addTrack(t, this.stream)); pc.onicecandidate = e => { if (e.candidate) this.send({ t: 'v', to: id, k: 'oc', d: e.candidate }); }; pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => this.send({ t: 'v', to: id, k: 'o', d: pc.localDescription })).catch(() => { }); }
  async got(m) {
    const f = m.from; try {
      if (m.k === 'o') { this.drop(f); const pc = new RTCPeerConnection(ICE), s = this.in[f] = { pc, q: [] }; pc.onicecandidate = e => { if (e.candidate) this.send({ t: 'v', to: f, k: 'ic', d: e.candidate }); };
        pc.ontrack = e => { const el = new Audio(); el.srcObject = e.streams[0]; el.muted = true; el.play().catch(() => { }); s.el = el; const c = this.ctx(); s.g = c.createGain(); s.g.gain.value = 0; c.createMediaStreamSource(e.streams[0]).connect(s.g); s.g.connect(c.destination); };
        await pc.setRemoteDescription(m.d); await pc.setLocalDescription(await pc.createAnswer()); this.send({ t: 'v', to: f, k: 'a', d: pc.localDescription }); for (const c of s.q.splice(0)) await pc.addIceCandidate(c); }
      else if (m.k === 'a' && this.out[f]) { await this.out[f].setRemoteDescription(m.d); for (const c of (this.out[f].q || []).splice(0)) await this.out[f].addIceCandidate(c); }
      else if (m.k === 'oc' && this.in[f]) { const s = this.in[f]; if (s.pc.remoteDescription) await s.pc.addIceCandidate(m.d); else s.q.push(m.d); }
      else if (m.k === 'ic' && this.out[f]) { const p = this.out[f]; if (p.remoteDescription) await p.addIceCandidate(m.d); else (p.q = p.q || []).push(m.d); }
    } catch (e) { }
  }
  vol(id, v) { const s = this.in[id]; if (s && s.g) s.g.gain.value = v; }
  drop(id) { if (this.in[id]) { this.in[id].pc.close(); delete this.in[id]; } if (this.out[id]) { this.out[id].close(); delete this.out[id]; } }
  close() { this.stop(); for (const k in this.in) this.drop(k); }
}
