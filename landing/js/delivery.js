// Expected delivery date, from the shipping policy (/shipping/):
// printed within 7 working days (Mon–Sat) of payment, delivered within 7 days of dispatch.
// Shown as the latest date ("by Thu, 31 Dec") so it's a promise we can keep.
// Plain script: sets window.ImprintDelivery for the shop page, cart and order page.
// The server keeps a copy of these numbers in backend/functions/lib/notify.mjs; change both together.
(function () {
  var PRINT_WORKING_DAYS = 7, DELIVERY_DAYS = 7;
  // Worked out on the India calendar (IST), whatever time zone the visitor is in, so it matches the emails.
  function by(from) {
    var t = from ? new Date(from).getTime() : Date.now();
    var d = new Date(t + 5.5 * 3600e3); // IST wall clock, read with the UTC getters
    d.setUTCHours(12, 0, 0, 0);
    for (var n = 0; n < PRINT_WORKING_DAYS;) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0) n++; } // Sundays off
    d.setUTCDate(d.getUTCDate() + DELIVERY_DAYS);
    return d;
  }
  function text(from) { return by(from).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  window.ImprintDelivery = { by: by, text: text };
})();
