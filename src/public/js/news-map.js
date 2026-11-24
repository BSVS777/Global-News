// Leaflet + OpenStreetMap map used by the news detail page (read-only) and the admin news form (click to pick).
// If Leaflet fails to load (offline, blocked CDN) the text fallback is shown instead.
(function () {
  var el = document.getElementById('news-map');
  if (!el) return;

  var fallback = document.getElementById('news-map-fallback');
  var editable = el.getAttribute('data-editable') === 'true';

  function showFallback() {
    el.hidden = true;
    if (fallback) fallback.hidden = false;
  }

  if (typeof window.L === 'undefined') {
    showFallback();
    return;
  }

  var L = window.L;
  var lat = parseFloat(el.getAttribute('data-lat'));
  var lng = parseFloat(el.getAttribute('data-lng'));
  var hasPoint = isFinite(lat) && isFinite(lng);

  var map = L.map(el).setView(hasPoint ? [lat, lng] : [20, 0], hasPoint ? 11 : 2);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  var marker = hasPoint ? L.marker([lat, lng]).addTo(map) : null;

  function placeMarker(latlng) {
    if (marker) marker.setLatLng(latlng);
    else marker = L.marker(latlng).addTo(map);
  }

  if (!editable) return;

  var latInput = document.getElementById('latitude');
  var lngInput = document.getElementById('longitude');
  if (!latInput || !lngInput) return;

  map.on('click', function (event) {
    placeMarker(event.latlng);
    latInput.value = event.latlng.lat.toFixed(6);
    lngInput.value = event.latlng.lng.toFixed(6);
  });

  // Typing coordinates by hand moves the marker too.
  function syncFromInputs() {
    var typedLat = parseFloat(latInput.value);
    var typedLng = parseFloat(lngInput.value);
    if (!isFinite(typedLat) || !isFinite(typedLng)) return;
    if (Math.abs(typedLat) > 90 || Math.abs(typedLng) > 180) return;
    placeMarker([typedLat, typedLng]);
    map.setView([typedLat, typedLng], Math.max(map.getZoom(), 8));
  }
  latInput.addEventListener('change', syncFromInputs);
  lngInput.addEventListener('change', syncFromInputs);

  var clear = document.getElementById('clear-location');
  if (clear) {
    clear.addEventListener('click', function () {
      if (marker) {
        map.removeLayer(marker);
        marker = null;
      }
      latInput.value = '';
      lngInput.value = '';
    });
  }
})();
