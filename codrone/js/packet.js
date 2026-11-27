/* CoDrone EDU packet format: pure functions, no browser APIs, so test.html can check them byte by byte.
   Layout (57600 baud serial to the Smart Controller):
     0A 55 | dataType | length | from | to | payload (length bytes) | CRC-16 low | CRC-16 high
   CRC is CRC-16/CCITT (poly 0x1021, init 0) over dataType..payload, low byte first.
   Formats follow the MIT-licensed codrone-edu-typescript 0.1.2 and BYROBOT e_drone (written again here, not copied). */
(function (root) {
  'use strict';

  var DEV = { DRONE: 0x10, CONTROLLER: 0x20, LINK_CLIENT: 0x30, LINK_SERVER: 0x31, BASE: 0x70 };
  var DT = {
    PING: 0x01, ACK: 0x02, ERROR: 0x03, REQUEST: 0x04, ADDRESS: 0x06, INFORMATION: 0x07,
    CONTROL: 0x10, COMMAND: 0x11, PAIRING: 0x12, RSSI: 0x13, TIME_SYNC: 0x14,
    JOYSTICK: 0x71, STATE: 0x40, ATTITUDE: 0x41, ALTITUDE: 0x43, RANGE: 0x45, COUNT: 0x50, LOST_CONNECTION: 0x54
  };
  var CMD = { STOP: 0x01, FLIGHT_EVENT: 0x07 };
  var EVENT = { STOP: 0x10, TAKEOFF: 0x11, LANDING: 0x12 };
  var MODE_FLIGHT = {
    0x00: 'NONE', 0x10: 'READY', 0x11: 'START', 0x12: 'TAKEOFF', 0x13: 'FLIGHT', 0x14: 'LANDING',
    0x15: 'FLIP', 0x16: 'REVERSE', 0x20: 'STOP', 0x30: 'ACCIDENT', 0x31: 'ERROR', 0x40: 'TEST'
  };
  var DT_NAME = {};
  Object.keys(DT).forEach(function (k) { DT_NAME[DT[k]] = k; });
  var DEV_NAME = {};
  Object.keys(DEV).forEach(function (k) { DEV_NAME[DEV[k]] = k; });

  function crc16(bytes) {
    var crc = 0;
    for (var i = 0; i < bytes.length; i++) {
      crc ^= (bytes[i] & 0xff) << 8;
      for (var j = 0; j < 8; j++) {
        crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xffff) : ((crc << 1) & 0xffff);
      }
    }
    return crc & 0xffff;
  }

  function frame(dataType, to, payload, from) {
    payload = payload || [];
    if (payload.length > 255) throw new Error('payload too long');
    var body = [dataType & 0xff, payload.length, (from === undefined ? DEV.BASE : from) & 0xff, to & 0xff];
    for (var i = 0; i < payload.length; i++) body.push(payload[i] & 0xff);
    var c = crc16(body);
    return new Uint8Array([0x0a, 0x55].concat(body, [c & 0xff, c >> 8]));
  }

  /* Incoming byte stream -> packets. Keeps a remainder between pushes. A bad CRC drops only the two start bytes,
     so the parser resynchronises on the next 0A 55. */
  function Parser() { this.buf = []; this.bad = 0; }
  Parser.prototype.push = function (bytes) {
    for (var i = 0; i < bytes.length; i++) this.buf.push(bytes[i]);
    var out = [];
    for (;;) {
      var s = -1;
      for (var k = 0; k + 1 < this.buf.length; k++) { if (this.buf[k] === 0x0a && this.buf[k + 1] === 0x55) { s = k; break; } }
      if (s < 0) { this.buf = this.buf.slice(-1); return out; }
      if (s > 0) this.buf = this.buf.slice(s);
      if (this.buf.length < 8) return out;
      var len = this.buf[3], end = 8 + len;
      if (this.buf.length < end) return out;
      var body = this.buf.slice(2, 6 + len);
      var got = this.buf[6 + len] | (this.buf[7 + len] << 8);
      if (got === crc16(body)) {
        out.push({ dataType: this.buf[2], from: this.buf[4], to: this.buf[5], payload: this.buf.slice(6, 6 + len) });
        this.buf = this.buf.slice(end);
      } else {
        this.bad++;
        this.buf = this.buf.slice(2);
      }
    }
  };

  /* ---- builders ---- */
  function ping(to) { return frame(DT.PING, to, [0, 0, 0, 0, 0, 0, 0, 0]); }
  function request(dataType, to) { return frame(DT.REQUEST, to, [dataType]); }
  function command(commandType, option, to) { return frame(DT.COMMAND, to === undefined ? DEV.DRONE : to, [commandType, option || 0]); }
  function takeoff() { return command(CMD.FLIGHT_EVENT, EVENT.TAKEOFF); }
  function landing() { return command(CMD.FLIGHT_EVENT, EVENT.LANDING); }
  /* Motor stop = flight event Stop, then command Stop (the same pair codrone-edu-typescript sends for emergencyStop). */
  function motorStop() { return [command(CMD.FLIGHT_EVENT, EVENT.STOP), command(CMD.STOP, 0)]; }

  function clampInt(v, lo, hi) { v = Math.round(v); return v < lo ? lo : (v > hi ? hi : v); }
  /* Stick values are -1..1. Full deflection sends limit * 100 (vendor range is -100..100), so the byte never leaves
     -100..100 whatever the limit. Signs follow the vendor convention: roll + = right, pitch + = forward,
     throttle + = up, yaw + = turn left. */
  function control(roll, pitch, yaw, throttle, limit) {
    var L = (limit === undefined ? 1 : limit);
    if (L < 0) L = 0; if (L > 1) L = 1;
    var m = function (x) { return clampInt(x * 100 * L, -100, 100) & 0xff; };
    return frame(DT.CONTROL, DEV.DRONE, [m(roll), m(pitch), m(yaw), m(throttle)]);
  }

  /* ---- parsers ---- */
  function i8(b) { return b > 127 ? b - 256 : b; }
  function u16(p, o) { return p[o] | (p[o + 1] << 8); }
  function u32(p, o) { return (p[o] | (p[o + 1] << 8) | (p[o + 2] << 16)) + p[o + 3] * 16777216; }
  function f32(p, o) { return new DataView(new Uint8Array(p.slice(o, o + 4)).buffer).getFloat32(0, true); }
  function parseState(p) {
    if (p.length < 8) return null;
    return { modeSystem: p[0], modeFlight: p[1], modeFlightName: MODE_FLIGHT[p[1]] || ('0x' + p[1].toString(16)),
             modeControlFlight: p[2], modeMovement: p[3], headless: p[4], controlSpeed: p[5], battery: p[7] };
  }
  function parseAltitude(p) {
    if (p.length < 16) return null;
    return { temperature: f32(p, 0), pressure: f32(p, 4), altitude: f32(p, 8), rangeHeight: f32(p, 12) };
  }
  /* Error packet (0x03): u64 system time (ms), u32 sensor error flags, u32 state error flags. */
  function parseError(p) {
    if (p.length < 16) return null;
    return { time: u32(p, 0) + u32(p, 4) * 4294967296, sensorFlags: u32(p, 8), stateFlags: u32(p, 12) };
  }
  /* Time sync packet (0x14): the first 8 bytes read as a little-endian counter in ms (our reading, not documented). */
  function parseTimeSync(p) {
    if (p.length < 8) return null;
    return { time: u32(p, 0) + u32(p, 4) * 4294967296 };
  }
  var MODELS = { 0x00081003: 'Drone_8_Drone_P3 (CoDrone EDU, IMU)', 0x00042003: 'Drone_4_Controller_P3 (HW2000B)' };
  /* Information (0x07), 13 bytes: u8 update mode, u32 model, version (u16 build, u8 minor, u8 major), u16 year, u8 month, u8 day. */
  function parseInformation(p) {
    if (p.length < 13) return null;
    var model = u32(p, 1);
    return { modeUpdate: p[0], model: model, modelName: MODELS[model] || ('0x' + model.toString(16)),
             version: p[8] + '.' + p[7] + '.' + u16(p, 5), date: u16(p, 9) + '-' + p[11] + '-' + p[12] };
  }
  /* Joystick (0x71, sent by the controller in LINK state): two blocks of x, y (signed), direction, event. */
  function parseJoystick(p) {
    if (p.length < 8) return null;
    var b = function (o) { return { x: i8(p[o]), y: i8(p[o + 1]), direction: p[o + 2], event: p[o + 3] }; };
    return { left: b(0), right: b(4) };
  }
  /* Ack (0x02), 11 bytes: u64 sender system time (ms), u8 acknowledged data type, u16 CRC of the acknowledged packet. */
  function parseAck(p) {
    if (p.length < 11) return null;
    return { time: u32(p, 0) + u32(p, 4) * 4294967296, dataType: p[8], crc: u16(p, 9) };
  }
  /* Pairing (0x12), 11 bytes: three u16 radio addresses, u8 scramble, four u8 channels. Radio parameters of one pair: keep them private. */
  function parsePairing(p) {
    if (p.length < 11) return null;
    return { address: [u16(p, 0), u16(p, 2), u16(p, 4)], scramble: p[6], channels: [p[7], p[8], p[9], p[10]] };
  }
  /* Rssi (0x13), 1 signed byte. */
  function parseRssi(p) { return p.length < 1 ? null : { rssi: i8(p[0]) }; }
  function parseLostConnection(p) {
    if (p.length < 8) return null;
    return { timeNeutral: u16(p, 0), timeLanding: u16(p, 2), timeStop: u32(p, 4) };
  }

  function hex(bytes) {
    return Array.prototype.map.call(bytes, function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join(' ');
  }

  var api = { DEV: DEV, DT: DT, CMD: CMD, EVENT: EVENT, DT_NAME: DT_NAME, DEV_NAME: DEV_NAME, MODE_FLIGHT: MODE_FLIGHT,
    crc16: crc16, frame: frame, Parser: Parser, ping: ping, request: request, command: command,
    takeoff: takeoff, landing: landing, motorStop: motorStop, control: control,
    parseState: parseState, parseAltitude: parseAltitude, parseInformation: parseInformation, parseJoystick: parseJoystick, parseAck: parseAck, parsePairing: parsePairing, parseRssi: parseRssi, parseError: parseError, parseTimeSync: parseTimeSync, parseLostConnection: parseLostConnection, i8: i8, hex: hex };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CDPacket = api;
})(typeof window !== 'undefined' ? window : this);
