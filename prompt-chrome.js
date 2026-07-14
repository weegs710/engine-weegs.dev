(function () {
  var days = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  var months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  function tick() {
    var n = new Date();
    var p = function (v) {
      return String(v).padStart(2, "0");
    };
    document.getElementById("clock").textContent =
      p(n.getHours()) + ":" + p(n.getMinutes()) + ":" + p(n.getSeconds());
    document.getElementById("datestamp").textContent =
      n.getDate() + " " + months[n.getMonth()] + ", " + days[n.getDay()];
  }
  tick();
  setInterval(tick, 1000);
  var ms = Math.round(performance.now());
  document.getElementById("loadtime").textContent =
    ms >= 1000 ? Math.floor(ms / 1000) + "s " + (ms % 1000) + "ms" : ms + "ms";
})();
