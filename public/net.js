/* قعدة — room transport over public MQTT brokers. No accounts, no keys, no server of our own.
 * Browser only: window.Q3Net
 */
(function (root) {
  'use strict';

  var BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];
  var PREFIX = 'q3da/v1';
  var CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function randInts(n) {
    var out = new Uint32Array(n);
    if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(out);
    else for (var i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 0xffffffff);
    return out;
  }

  function newCode(len) {
    len = len || 4;
    var r = randInts(len), s = '';
    for (var i = 0; i < len; i++) s += CODE_ALPHABET[r[i] % CODE_ALPHABET.length];
    return s;
  }

  function newId() {
    var r = randInts(2);
    return r[0].toString(36).slice(0, 4) + r[1].toString(36).slice(0, 4);
  }

  function normalizeCode(s) {
    return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }

  /* opts: { code, onStatus(status), onMessage(obj) } -> Promise<handle>
   * handle: { code, publish(stream:'s'|'a', obj), close() }
   */
  function open(opts) {
    var code = normalizeCode(opts.code);
    var topics = { s: PREFIX + '/' + code + '/s', a: PREFIX + '/' + code + '/a' };

    return new Promise(function (resolve, reject) {
      if (!root.mqtt) { reject(new Error('mqtt.js not loaded')); return; }
      if (!code) { reject(new Error('كود فاضي')); return; }

      var brokerIdx = 0, settled = false, client = null, closed = false;

      function status(s) { if (opts.onStatus) { try { opts.onStatus(s); } catch (e) {} } }

      function connectNext() {
        if (closed) return;
        if (brokerIdx >= BROKERS.length) { reject(new Error('تعذر الاتصال بالسيرفر')); return; }
        var url = BROKERS[brokerIdx++];
        var c = root.mqtt.connect(url, {
          clientId: 'q3_' + code + '_' + newId(),
          clean: true, keepalive: 30, connectTimeout: 8000, reconnectPeriod: 2500
        });
        var everConnected = false;

        c.on('connect', function () {
          everConnected = true;
          c.subscribe([topics.s, topics.a], { qos: 0 });
          status('online');
          if (!settled) {
            settled = true; client = c;
            resolve({
              code: code,
              topics: topics,
              publish: function (stream, obj) {
                if (closed) return;
                try { c.publish(topics[stream] || topics.s, JSON.stringify(obj), { qos: 0 }); } catch (e) {}
              },
              close: function () {
                closed = true;
                try { c.end(true); } catch (e) {}
                status('closed');
              }
            });
          }
        });

        c.on('reconnect', function () { if (everConnected) status('reconnecting'); });
        c.on('close', function () { if (everConnected && !closed) status('offline'); });
        c.on('error', function () {
          if (!everConnected) {
            settled = true; // this attempt failed; try the next broker
            try { c.end(true); } catch (e) {}
            settled = false;
            connectNext();
          }
        });
        c.on('message', function (topic, buf) {
          if (closed || !opts.onMessage) return;
          var obj;
          try { obj = JSON.parse(buf.toString()); } catch (e) { return; }
          if (obj && typeof obj === 'object') { try { opts.onMessage(obj, topic); } catch (e) {} }
        });
      }

      connectNext();
    });
  }

  root.Q3Net = {
    BROKERS: BROKERS,
    PREFIX: PREFIX,
    open: open,
    newCode: newCode,
    newId: newId,
    normalizeCode: normalizeCode
  };
})(typeof window !== 'undefined' ? window : this);
