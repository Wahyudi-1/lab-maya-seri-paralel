/* =====================================================================
   Lab Maya: Rangkaian Listrik Seri dan Paralel
   Modul Audio Sintetis Offline (js/audio.js)
   - Web Audio API murni (0 KB file eksternal, bebas hak cipta)
   - Aman di iframe sandbox, Chrome 64+, Edge 79+, Firefox 67+, Safari 12+
   ===================================================================== */

(function () {
  "use strict";

  var ctx = null;
  var muted = false;
  var unlockBound = false;

  function ensureContext() {
    if (muted) return null;
    try {
      if (!ctx) {
        var AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
      }
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        var resumePromise = ctx.resume();
        if (resumePromise && typeof resumePromise.catch === "function") {
          resumePromise.catch(function () {
            /* Abaikan jika autoplay masih ditahan browser */
          });
        }
      }
      return ctx;
    } catch (err) {
      return null;
    }
  }

  function bindFirstGestureUnlock() {
    if (unlockBound) return;
    unlockBound = true;

    function unlock() {
      if (!muted) {
        ensureContext();
      }
      document.removeEventListener("pointerdown", unlock, true);
      document.removeEventListener("touchstart", unlock, true);
      document.removeEventListener("keydown", unlock, true);
    }

    document.addEventListener("pointerdown", unlock, true);
    document.addEventListener("touchstart", unlock, true);
    document.addEventListener("keydown", unlock, true);
  }

  /* Memainkan satu nada lembut dengan attack/release agar bebas suara "klik" */
  function playTone(freq, durationSec, waveType, peakGain, delaySec) {
    var audio = ensureContext();
    if (!audio) return;

    try {
      var now = audio.currentTime + (delaySec || 0);
      var dur = Math.max(0.03, durationSec || 0.1);
      var safePeak = Math.max(0.0005, Math.min(0.14, peakGain || 0.05));
      var attackEnd = now + Math.min(0.008, dur * 0.25);

      var osc = audio.createOscillator();
      var gain = audio.createGain();

      osc.type = waveType || "sine";
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(safePeak, attackEnd);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(audio.destination);

      osc.onended = function () {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch (err) {
          /* Node sudah terlepas */
        }
      };

      osc.start(now);
      osc.stop(now + dur + 0.015);
    } catch (err) {
      /* Abaikan kegagalan audio agar tidak mengganggu simulasi */
    }
  }

  var LabAudio = {
    setMuted: function (val) {
      muted = Boolean(val);
    },
    isMuted: function () {
      return muted;
    },
    unlock: function () {
      return Boolean(ensureContext());
    },
    /* Klik navigasi, tab, slider/stepper, probe */
    click: function () {
      playTone(540, 0.055, "triangle", 0.035, 0);
    },
    /* Sakelar utama, ganti topologi, putus/sambung beban, skenario */
    toggle: function () {
      playTone(440, 0.05, "triangle", 0.04, 0);
      playTone(620, 0.075, "sine", 0.04, 0.045);
    },
    /* Catat data ke LKPD */
    record: function () {
      playTone(587.33, 0.08, "sine", 0.05, 0);
      playTone(880, 0.14, "sine", 0.045, 0.07);
    },
    /* Peringatan arus tinggi (melewati 4 A atau 8 A) */
    warning: function () {
      playTone(330, 0.11, "triangle", 0.055, 0);
      playTone(293.66, 0.16, "triangle", 0.055, 0.12);
    },
    /* Reset simulasi / hapus semua / ulangi kuis */
    reset: function () {
      playTone(420, 0.07, "sine", 0.04, 0);
      playTone(310, 0.12, "sine", 0.04, 0.065);
    },
    /* Jawaban kuis benar / ekspor & salin berhasil */
    correct: function () {
      playTone(523.25, 0.09, "sine", 0.055, 0);
      playTone(659.25, 0.15, "sine", 0.055, 0.085);
    },
    /* Jawaban kuis kurang tepat */
    wrong: function () {
      playTone(246.94, 0.12, "triangle", 0.05, 0);
      playTone(196, 0.19, "triangle", 0.05, 0.105);
    },
    /* Seluruh 5 soal selesai / ringkasan skor akhir */
    complete: function () {
      playTone(523.25, 0.12, "triangle", 0.05, 0);
      playTone(659.25, 0.12, "triangle", 0.05, 0.1);
      playTone(783.99, 0.14, "triangle", 0.05, 0.2);
      playTone(1046.5, 0.24, "sine", 0.055, 0.31);
    }
  };

  bindFirstGestureUnlock();
  window.LabAudio = LabAudio;
})();
