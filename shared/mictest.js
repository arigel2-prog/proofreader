/* Proofreader microphone test. It listens for 3 seconds and measures the loudness.
   It does not save the sound and does not send it anywhere. MIT licence. */
(function (root) {
  var AP = (root.Proofreader = root.Proofreader || {});

  AP.testMicrophone = async function (seconds) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, reason: "no-api", text: "Blocked: this window has no microphone access." };
    }
    var stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      return { ok: false, reason: e.name, text: "Blocked: " + e.name + (e.message ? " (" + e.message + ")" : "") };
    }
    var ctx = null;
    try {
      ctx = new (root.AudioContext || root.webkitAudioContext)();
      if (ctx.state === "suspended") await ctx.resume();
      var an = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(an);
      var data = new Float32Array(an.fftSize);
      var peak = 0;
      var end = Date.now() + (seconds || 3) * 1000;
      while (Date.now() < end) {
        an.getFloatTimeDomainData(data);
        for (var i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
        await new Promise(function (r) { setTimeout(r, 40); });
      }
      return peak > 0.01
        ? { ok: true, reason: "sound", text: "Works. I heard sound." }
        : { ok: false, reason: "silence", text: "The microphone opened, but I heard nothing. Check that the right microphone is on, then try again." };
    } catch (e) {
      return { ok: false, reason: "error", text: "The microphone opened, but the test stopped: " + (e.message || e) };
    } finally {
      stream.getTracks().forEach(function (t) { t.stop(); });
      if (ctx) ctx.close();
    }
  };
})(typeof self !== "undefined" ? self : this);
