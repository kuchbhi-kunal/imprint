// Expected delivery date, from the shipping policy (/shipping/):
// printed within 7 working days (Mon–Sat) of payment, delivered within 7 days of dispatch.
// Shown as the latest date ("by Thu, 31 Dec") so it's a promise we can keep.
// Plain script: sets window.ImprintDelivery for the shop page, cart and order page.
// The server keeps a copy of these numbers in backend/functions/lib/notify.mjs; change both together.
(function () {
  var PRINT_WORKING_DAYS = 7, DELIVERY_DAYS = 7;
  function by(from) {
    var d = from ? new Date(from) : new Date();
    d.setHours(12, 0, 0, 0);
    for (var n = 0; n < PRINT_WORKING_DAYS;) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0) n++; } // Sundays off
    d.setDate(d.getDate() + DELIVERY_DAYS);
    return d;
  }
  function text(from) { return by(from).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); }
  window.ImprintDelivery = { by: by, text: text };
})();
