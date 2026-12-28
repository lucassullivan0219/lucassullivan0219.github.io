/* Connection to the Smart Controller. One connection shared by every tab (Probe, Fly).
   Desktop Chrome/Edge: native Web Serial. Android Chrome: WebUSB through google/web-serial-polyfill (Apache-2.0,
   js/vendor/serial.js), which only speaks USB CDC-ACM. Needs window.CDPacket. Emits events through on(). */
(function () {
  'use strict';
  var P = window.CDPacket;
  var listeners = {};
  var st = { mode: 'none', port: null, reader: null, writer: null, connected: false, parser: new P.Parser(), rx: 0, tx: 0, bytes: 0, info: '' };

  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }
  function emit(ev, a) { (listeners[ev] || []).forEach(function (f) { try { f(a); } catch (e) { console.error(e); } }); }

  function support() {
    // Android Chrome's own Web Serial may list only Bluetooth ports, so the USB controller would never show up there
    if (/Android/i.test(navigator.userAgent) && 'usb' in navigator) return { ok: true, how: 'webusb', text: 'WebUSB + polyfill' };
    if ('serial' in navigator) return { ok: true, how: 'web-serial', text: 'Web Serial (native)' };
    if ('usb' in navigator) return { ok: true, how: 'webusb', text: 'WebUSB + polyfill' };
    return { ok: false, how: 'none', text: 'No Web Serial / WebUSB in this browser (use desktop or Android Chrome; iPhone cannot)' };
  }

  async function provider(how) {
    if (how === 'web-serial') return navigator.serial;
    var m = await import('./vendor/serial.js');
    return m.serial;
  }

  async function connect() {
    var s = support();
    if (!s.ok) throw new Error(s.text);
    var prov = await provider(s.how);
    var port = await prov.requestPort({ filters: [{ usbVendorId: 0x0483 }] });
    await port.open({ baudRate: 57600 });
    st.port = port; st.mode = s.how; st.connected = true; st.parser = new P.Parser();
    st.writer = port.writable.getWriter();
    var pi = port.getInfo ? port.getInfo() : {};
    st.info = 'vid=0x' + (pi.usbVendorId || 0).toString(16) + ' pid=0x' + (pi.usbProductId || 0).toString(16) + ' via ' + s.text;
    emit('connect', st.info);
    readLoop();
  }

  async function readLoop() {
    var port = st.port;
    try {
      while (st.connected && port.readable) {
        st.reader = port.readable.getReader();
        try {
          for (;;) {
            var r = await st.reader.read();
            if (r.done) break;
            st.bytes += r.value.length;
            var pk = st.parser.push(r.value);
            for (var i = 0; i < pk.length; i++) { st.rx++; emit('packet', pk[i]); }
          }
        } finally { st.reader.releaseLock(); st.reader = null; }
      }
    } catch (e) {
      emit('error', 'read: ' + e.message);
    }
    if (st.connected && st.port === port) { teardown(); emit('lost', 'port stopped delivering data (cable pulled or controller off)'); }
  }

  function teardown() {
    var port = st.port, w = st.writer;
    st.connected = false; st.port = null; st.writer = null;
    try { if (w) w.releaseLock(); } catch (e) {}
    try { if (port) port.close(); } catch (e) {}
  }

  async function disconnect() {
    if (!st.connected) return;
    var port = st.port;
    st.connected = false;
    try { if (st.reader) await st.reader.cancel(); } catch (e) {}
    try { if (st.writer) { st.writer.releaseLock(); st.writer = null; } } catch (e) {}
    try { await port.close(); } catch (e) {}
    st.port = null;
    emit('disconnect');
  }

  /* send(bytes, note): real write when connected. Returns false when nothing was written. */
  async function send(bytes, note) {
    if (!st.connected || !st.writer) return false;
    try { await st.writer.write(bytes); st.tx++; emit('tx', { bytes: bytes, note: note || '' }); return true; }
    catch (e) { emit('error', 'write: ' + e.message); return false; }
  }

  window.CDLink = { on: on, connect: connect, disconnect: disconnect, send: send, support: support,
    get connected() { return st.connected; }, get info() { return st.info; }, get rx() { return st.rx; }, get bytes() { return st.bytes; }, get bad() { return st.parser.bad; }, get tx() { return st.tx; } };
})();
