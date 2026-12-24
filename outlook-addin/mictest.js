/* Proofreader: microphone test page. MIT licence. */
(function () {
  try { Office.onReady(function () {}); } catch (e) {}
  var go = document.getElementById("go");
  var out = document.getElementById("out");
  go.addEventListener("click", async function () {
    go.disabled = true;
    out.className = "msg";
    out.textContent = "Listening\u2026 say a few words now.";
    var r = await window.Proofreader.testMicrophone(3);
    out.className = "msg " + (r.ok ? "ok" : "err");
    out.textContent = r.text;
    go.disabled = false;
  });
})();
