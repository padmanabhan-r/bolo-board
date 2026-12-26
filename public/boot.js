// Just after an update, a server can still be on the old version and not have the page's new files yet.
// The page then loads itself again, a little later each time, instead of staying blank or unstyled.
(function () {
  var KEY = "bolo-reloads";
  var WAITS = [800, 2000, 4000, 8000];
  var waiting = false;
  var store = function (value) {
    try {
      if (value === undefined) return Number(sessionStorage.getItem(KEY)) || 0;
      sessionStorage.setItem(KEY, String(value));
      return value;
    } catch (_) {
      // Without storage there is no way to count, so never reload.
      return WAITS.length;
    }
  };
  addEventListener(
    "error",
    function (event) {
      var file = event.target;
      if (waiting || !file || (file.tagName !== "SCRIPT" && file.tagName !== "LINK")) return;
      var tries = store();
      if (tries >= WAITS.length || store(tries + 1) !== tries + 1) return;
      waiting = true;
      setTimeout(function () {
        location.reload();
      }, WAITS[tries]);
    },
    true,
  );
  addEventListener("load", function () {
    if (!waiting) store(0);
  });
})();
