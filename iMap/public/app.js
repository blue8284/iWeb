"use strict";

const $ = id => document.getElementById(id);
const icon = id => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>';
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const normalize = value => String(value).toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
const formatKm = km => km == null ? "—" :
  new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(km) + " km";
const newTab = ' target="_blank" rel="noopener noreferrer"';
const storageKey = "hen-san-origins-v1";
const landmarks = [
  ["Chợ Bến Thành", 10.7725, 106.6980],
  ["Công viên Gia Định", 10.8168, 106.6759],
  ["Công viên Hoàng Văn Thụ", 10.7975, 106.6671],
  ["Ga metro Thảo Điền", 10.8000, 106.7284],
  ["Khu Công nghệ cao", 10.8537, 106.7874],
  ["Bến xe Miền Đông cũ", 10.8146, 106.7117],
  ["Đầm Sen", 10.7683, 106.6357],
  ["Đại học Văn Lang cơ sở 3", 10.8280, 106.6944],
  ["Lotte Mart Quận 7", 10.7400, 106.7013],
  ["Hồ Bán Nguyệt, Phú Mỹ Hưng", 10.7265, 106.7190],
  ["AEON Mall Tân Phú", 10.8016, 106.6177],
  ["AEON Mall Bình Tân", 10.7422, 106.6124]
];

function validLocation(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= 10.2 && lat <= 11.7 && lng >= 106.2 && lng <= 107.8;
}

let origins = [];
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
  if (Array.isArray(saved)) origins = saved.filter(o =>
    o && typeof o.name === "string" && validLocation(o.lat, o.lng)).slice(0, 12);
} catch {}
let venues = [];
let directoryVenues = [];
let personalOrigins = origins;
let activeClubName = "";
let filtered = [];
let selectedId = null;
let pickedPoint = null;
let listMode = false;
let pendingRoad = 0;
let roadRows = new Map();
let roadState = "idle";
let roadCacheKey = "";

const map = L.map("map", { zoomControl: false, minZoom: 9, maxZoom: 18 })
  .setView([10.797, 106.686], 12);
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const tileLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxNativeZoom: 18, maxZoom: 18, attribution, keepBuffer: 2
}).addTo(map);
let tileLoaded = false;
tileLayer.on("tileload", () => {
  tileLoaded = true;
  $("tile-status").hidden = true;
});
tileLayer.on("load", () => { $("tile-status").hidden = tileLoaded; });
map.attributionControl.setPrefix(false);
L.control.scale({ imperial: false, position: "bottomright" }).addTo(map);
const courtLayer = L.layerGroup().addTo(map);
const originLayer = L.layerGroup().addTo(map);
const pathLayer = L.layerGroup().addTo(map);

function setViewMode(toList) {
  listMode = toList;
  $("workspace").classList.toggle("list-mode", toList);
  $("view-map").setAttribute("aria-pressed", String(!toList));
  $("view-list").setAttribute("aria-pressed", String(toList));
  if (!toList) requestAnimationFrame(() => map.invalidateSize());
}
$("view-map").onclick = () => setViewMode(false);
$("view-list").onclick = () => { cancelPick(); setViewMode(true); };
$("zoom-in").onclick = () => map.zoomIn();
$("zoom-out").onclick = () => map.zoomOut();
$("fit-map").onclick = fitMap;
document.querySelector(".export-menu").onclick = () => {
  document.querySelector(".export").open = false;
};

function fitMap() {
  const points = filtered.map(v => [v.lat, v.lng]).concat(origins.map(o => [o.lat, o.lng]));
  if (points.length) map.fitBounds(points, { padding: [44, 44], maxZoom: 14 });
}

function airKm(a, b) {
  const radians = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * radians / 2) ** 2 +
    Math.cos(a.lat * radians) * Math.cos(b.lat * radians) *
    Math.sin((b.lng - a.lng) * radians / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function distances(v) {
  if (!origins.length) return [];
  if ($("distance-mode").value === "road") return roadRows.get(v.id) || origins.map(() => null);
  return origins.map(o => airKm(o, v));
}

function metrics(v) {
  const values = distances(v);
  if (!values.length || values.some(value => value == null)) return null;
  return [Math.max(...values), values.reduce((sum, value) => sum + value, 0) / values.length];
}

function routeLink(o, v) {
  return "https://www.google.com/maps/dir/?api=1&origin=" + o.lat + "," + o.lng +
    "&destination=" + v.lat + "," + v.lng + "&travelmode=driving";
}

function syncRoad() {
  const generation = ++pendingRoad;
  if (!origins.length || !venues.length || $("distance-mode").value !== "road") {
    if (roadState === "loading") roadState = "idle";
    render();
    return;
  }
  const cacheKey = origins.map(o => o.lat + "," + o.lng).join(";") + "|" + venues.map(v => v.id + ":" + v.lat + "," + v.lng).join(";");
  if (cacheKey === roadCacheKey && roadState === "ready") {
    render();
    return;
  }
  roadRows = new Map();
  roadState = "loading";
  render();
  const requests = [];
  for (let offset = 0; offset < venues.length; offset += 45) {
    const chunk = venues.slice(offset, offset + 45);
    const coordinates = origins.concat(chunk).map(p => p.lng + "," + p.lat).join(";");
    const sources = origins.map((_, i) => i).join(";");
    const destinations = chunk.map((_, i) => i + origins.length).join(";");
    const url = "https://router.project-osrm.org/table/v1/driving/" + coordinates +
      "?sources=" + sources + "&destinations=" + destinations + "&annotations=distance";
    requests.push(fetch(url, { signal: AbortSignal.timeout(12000) }).then(async response => {
      if (!response.ok) throw new Error("Routing request failed");
      const data = await response.json();
      if (data.code !== "Ok" || !Array.isArray(data.distances)) throw new Error("Routes unavailable");
      return chunk.map((v, i) => [v.id, data.distances.map(row =>
        Number.isFinite(row[i]) ? row[i] / 1000 : null)]);
    }));
  }
  Promise.allSettled(requests).then(results => {
    if (generation !== pendingRoad) return;
    const good = results.filter(result => result.status === "fulfilled");
    if (good.length === requests.length) {
      roadRows = new Map(good.flatMap(result => result.value));
      roadCacheKey = cacheKey;
      roadState = "ready";
    } else {
      roadState = "error";
    }
    render();
  });
}

function renderOrigins() {
  $("origins").innerHTML = origins.map((o, i) =>
    '<div class="origin-row"><span class="number">' + (i + 1) +
    '</span><span class="origin-name">' + escapeHTML(o.name) +
    '</span>' + (activeClubName ? '' : '<button class="remove" data-origin="' + i +
      '" aria-label="Xóa điểm của ' + escapeHTML(o.name) + '">' + icon("close") + '</button>') +
    '</div>').join("");
  $("active-club").hidden = !activeClubName;
  $("active-club").textContent = activeClubName +
    (origins.length ? " · " + origins.length + " điểm xuất phát" : " · Chưa có điểm được chia sẻ");
  $("add-origin").hidden = Boolean(activeClubName);
  $("distance-mode").disabled = Boolean(activeClubName);
  $("route-options").hidden = !origins.length;
  $("add-origin").disabled = origins.length >= 12;
  $("add-origin").title = origins.length >= 12 ? "Tối đa 12 điểm xuất phát" : "";
  const messages = {
    loading: "Đang tính quãng đường ô tô…",
    ready: "Đường ô tô ước tính · OSRM",
    error: "Dịch vụ định tuyến chưa phản hồi. Chọn đường chim bay hoặc thử lại."
  };
  $("route-status").textContent = $("distance-mode").value === "air" ?
    "Ưu tiên sân có quãng đường ngắn hơn cho người ở xa nhất." : messages[roadState] || "";
  if ($("distance-mode").value === "road" && roadState === "error") {
    const retry = document.createElement("button");
    retry.className = "route-retry";
    retry.textContent = "Thử lại";
    retry.onclick = syncRoad;
    $("route-status").append(" ", retry);
  }
}
$("origins").onclick = event => {
  const button = event.target.closest("[data-origin]");
  if (!button) return;
  origins.splice(Number(button.dataset.origin), 1);
  saveOrigins();
};

function saveOrigins() {
  personalOrigins = origins;
  try { localStorage.setItem(storageKey, JSON.stringify(origins)); } catch {}
  if (!origins.length && $("sort").value === "group") $("sort").value = "default";
  syncRoad();
}
$("distance-mode").value = "air";
$("distance-mode").onchange = syncRoad;

function renderMarkers() {
  courtLayer.clearLayers();
  originLayer.clearLayers();
  pathLayer.clearLayers();
  for (const v of filtered) {
    const active = v.id === selectedId;
    const marker = L.marker([v.lat, v.lng], {
      icon: L.divIcon({
        className: "map-marker",
        html: '<span class="court-pin' + (v.personal ? ' is-personal' : '') + (active ? ' is-selected' : '') + '">' + icon("court") + '</span>',
        iconSize: [29, 29], iconAnchor: [14, 14]
      }),
      title: v.name, alt: v.name, zIndexOffset: active ? 400 : 0, bubblingMouseEvents: false
    }).addTo(courtLayer);
    marker.on("click", () => {
      if (pickedPoint) completePick(v.lat, v.lng);
      else selectVenue(v.id, false);
    });
  }
  origins.forEach((o, i) => {
    L.marker([o.lat, o.lng], {
      icon: L.divIcon({ className: "map-marker", html: '<span class="origin-pin">' + (i + 1) + '</span>',
        iconSize: [29, 29], iconAnchor: [14, 14] }),
      title: o.name, alt: o.name, zIndexOffset: 600
    }).addTo(originLayer);
    const v = filtered.find(row => row.id === selectedId);
    if (v && $("distance-mode").value === "air") {
      L.polyline([[o.lat, o.lng], [v.lat, v.lng]],
        { color: "#c6a9ff", weight: 2, dashArray: "6 7", interactive: false }).addTo(pathLayer);
    }
  });
}

function courtChip(v) {
  return '<span class="chip">' + icon("court") + (v.court_count == null ? "Chưa rõ số sân" :
    v.court_count + " sân" + (v.court_count_status === "conflicting_sources" ? " · Nguồn khác nhau" : "")) + '</span>';
}

function renderDetail() {
  const v = filtered.find(row => row.id === selectedId);
  const panel = $("map-summary");
  panel.hidden = !v;
  if (!v) return;
  const values = distances(v);
  const modeLabel = $("distance-mode").value === "road" ? "Ô tô" : "Chim bay";
  const routeTable = origins.length ?
    '<table class="route-table"><thead><tr><th>Thành viên</th><th>' + modeLabel +
    '</th>' + (activeClubName ? '' : '<th>Chỉ đường</th>') + '</tr></thead><tbody>' + origins.map((o, i) =>
      '<tr><td>' + escapeHTML(o.name) + '</td><td>' + formatKm(values[i]) +
      '</td>' + (activeClubName ? '' : '<td><a href="' + routeLink(o, v) + '"' + newTab + '>Google Maps</a></td>') + '</tr>'
    ).join("") + '</tbody></table>' : "";
  const links = [
    ...(v.phones || []).map(phone => '<a href="tel:' + escapeHTML(phone) + '">' +
      icon("phone") + escapeHTML(phone) + '</a>'),
    v.booking_url && '<a href="' + escapeHTML(v.booking_url) + '"' + newTab + '>Đặt trực tuyến</a>',
    '<a href="' + escapeHTML(v.google_maps_url) + '"' + newTab + '>' + icon("pin") + 'Google Maps</a>',
    v.photo_url && '<a href="' + escapeHTML(v.photo_url) + '"' + newTab + '>Xem ảnh</a>'
  ].filter(Boolean).join("");
  const sources = v.sources.map(s => '<a href="' + escapeHTML(s.url) + '"' + newTab + '>' +
    escapeHTML(s.name) + '</a>').join("");
  panel.innerHTML = '<button class="icon-button" id="close-venue" aria-label="Đóng chi tiết">' +
    icon("close") + '</button><h2>' + escapeHTML(v.name) + '</h2><p class="venue-address">' +
    escapeHTML(v.address) + '</p>' + courtChip(v) +
    (v.notes ? '<p class="venue-note">' + escapeHTML(v.notes) + '</p>' : '') +
    '<div class="venue-links">' + links + '</div>' + routeTable +
    (v.personal || v.published_by_admin ? '<div class="venue-actions"><span class="chip">' +
      (v.personal ? "Sân của tôi" : "Do quản trị viên đăng") + '</span>' +
      (v.personal || canManagePublicVenues ? '<button id="edit-saved-venue" class="secondary">Sửa sân</button>' : '') +
      '</div>' : '<p class="venue-sources">Nguồn tra cứu ' + sources + '</p>');
  $("edit-saved-venue")?.addEventListener("click", () =>
    window.dispatchEvent(new CustomEvent("edit-saved-venue", { detail: v })));
  $("close-venue").onclick = () => {
    const card = $("results").querySelector('[data-venue="' + selectedId + '"]');
    selectedId = null;
    render();
    $("results").querySelector(card ? '[data-venue="' + card.dataset.venue + '"]' : "button")?.focus();
  };
}

function render() {
  const query = normalize($("query").value.trim());
  const area = $("area").value;
  const sort = $("sort").value;
  filtered = venues.filter(v => (!area || v.area === area) &&
    (!query || normalize(v.name + " " + v.address + " " + v.area + " " + (v.aliases || []).join(" ")).includes(query)));
  const areaOrder = (a, b) => a.area.localeCompare(b.area, "vi") || a.name.localeCompare(b.name, "vi");
  const groupMetrics = new Map(filtered.map(v => [v.id, metrics(v)]));
  filtered.sort((a, b) => {
    if (sort === "courts") return (b.court_count || 0) - (a.court_count || 0) || areaOrder(a, b);
    if (sort === "group") {
      const first = groupMetrics.get(a.id);
      const second = groupMetrics.get(b.id);
      if (first && second) return first[0] - second[0] || first[1] - second[1] || areaOrder(a, b);
      if (first || second) return first ? -1 : 1;
    }
    return areaOrder(a, b);
  });
  $("count").textContent = filtered.length;
  const knownCounts = filtered.filter(v => v.court_count != null).length;
  const knownPhones = filtered.filter(v => v.phones.length).length;
  $("coverage").textContent = knownCounts + " có số lượng sân · " + knownPhones + " có điện thoại";
  const previousScroll = $("results").scrollTop;
  $("results").innerHTML = filtered.length ? filtered.map(v => {
    const info = groupMetrics.get(v.id);
    const selected = v.id === selectedId;
    return '<button class="card' + (selected ? " active" : "") + '" aria-pressed="' + selected +
      '" data-venue="' + escapeHTML(v.id) + '"><span class="card-title">' + escapeHTML(v.name) +
      '</span><span class="card-address">' + escapeHTML(v.address) +
      '</span><span class="card-badges">' + courtChip(v) +
      (v.personal ? '<span class="chip">Sân của tôi</span>' : '') + (info ?
        '<span class="chip purple">Xa nhất ' + formatKm(info[0]) + '</span>' : '') + '</span></button>';
  }).join("") : '<p class="empty">Không có sân phù hợp. Hãy đổi từ khóa hoặc khu vực.</p>';
  $("results").scrollTop = previousScroll;
  renderOrigins();
  renderMarkers();
  renderDetail();
}

function selectVenue(id, fromList) {
  selectedId = id;
  render();
  const v = filtered.find(row => row.id === id);
  if (!v) return;
  if (!listMode && fromList) map.panTo([v.lat, v.lng]);
  if (!fromList) $("results").querySelector('[data-venue="' + id + '"]')?.scrollIntoView({ block: "nearest" });
  if (listMode && fromList) $("close-venue")?.focus();
}
$("results").onclick = event => {
  const card = event.target.closest("[data-venue]");
  if (card) selectVenue(card.dataset.venue, true);
};
$("query").oninput = render;
$("area").onchange = () => { render(); if (!listMode && filtered.length) fitMap(); };
$("sort").onchange = () => { $("results").scrollTop = 0; render(); };

const dialog = $("origin-dialog");
$("origin-landmark").append(...landmarks.map(([name, lat, lng]) => new Option(name, lat + "," + lng)));
$("origin-landmark").onchange = () => { $("origin-coords").value = $("origin-landmark").value; };
$("add-origin").onclick = () => {
  $("origin-form").reset();
  $("origin-error").textContent = "";
  dialog.showModal();
};
$("close-dialog").onclick = () => dialog.close();
$("origin-form").onsubmit = event => {
  event.preventDefault();
  const name = $("origin-name").value.trim();
  const point = parseLocation($("origin-coords").value);
  if (!name || !point) {
    $("origin-error").textContent = "Nhập tên và chọn mốc hoặc tọa độ trong khu vực TP.HCM.";
    return;
  }
  dialog.close();
  addOrigin(name, point.lat, point.lng);
};

function parseLocation(value) {
  let raw = value.trim();
  try { raw = decodeURIComponent(raw); } catch {}
  const number = "(-?\\d+(?:\\.\\d+)?)";
  const match = raw.match(new RegExp("!3d" + number + "!4d" + number)) ||
    raw.match(new RegExp(number + "[,; ]+\\s*" + number));
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return validLocation(lat, lng) ? { lat, lng } : null;
}

$("pick-map").onclick = () => {
  const name = $("origin-name").value.trim();
  if (!name) { $("origin-name").reportValidity(); $("origin-name").focus(); return; }
  dialog.close();
  startPick((lat, lng) => addOrigin(name, lat, lng));
};

function startPick(callback, onCancel) {
  pickedPoint = { callback, onCancel };
  setViewMode(false);
  $("workspace").classList.add("is-picking");
  $("pick-hint").hidden = false;
  $("pick-hint").querySelector("span").textContent = "Chọn vị trí trên bản đồ.";
  if (matchMedia("(max-width: 720px)").matches) $("map").scrollIntoView({ block: "center" });
}

function cancelPick(notify = true) {
  const pick = pickedPoint;
  pickedPoint = null;
  $("workspace").classList.remove("is-picking");
  $("pick-hint").hidden = true;
  if (notify) pick?.onCancel?.();
}
$("cancel-pick").onclick = () => cancelPick();
document.addEventListener("keydown", event => { if (event.key === "Escape" && pickedPoint) cancelPick(); });
function completePick(lat, lng) {
  if (!validLocation(lat, lng)) {
    $("pick-hint").querySelector("span").textContent = "Chọn vị trí trong khu vực TP.HCM.";
    return;
  }
  const { callback } = pickedPoint;
  cancelPick(false);
  callback(lat, lng);
}
map.on("click", event => { if (pickedPoint) completePick(event.latlng.lat, event.latlng.lng); });

function addOrigin(name, lat, lng) {
  if (origins.length >= 12) return;
  origins.push({ name, lat, lng });
  $("sort").value = "group";
  saveOrigins();
  if (!listMode && !map.getBounds().contains([lat, lng])) map.panTo([lat, lng]);
}

let personalVenues = [];
let canManagePublicVenues = false;
function updateDirectory() {
  venues = directoryVenues.concat(personalVenues);
  const area = $("area").value;
  const areas = [...new Set(venues.map(v => v.area))].sort((a, b) => a.localeCompare(b, "vi"));
  $("area").replaceChildren(new Option("Mọi khu vực", ""), ...areas.map(name => new Option(name, name)));
  if (areas.includes(area)) $("area").value = area;
  syncRoad();
}
function setPersonalVenues(saved) {
  personalVenues = saved;
  updateDirectory();
}
let personalDistanceMode = "air";
function setSharedOrigins(clubName, points = []) {
  if (clubName && !activeClubName) personalDistanceMode = $("distance-mode").value;
  activeClubName = clubName;
  origins = clubName ? points : personalOrigins;
  $("distance-mode").value = clubName ? "air" : personalDistanceMode;
  if (origins.length) $("sort").value = "group";
  else if ($("sort").value === "group") $("sort").value = "default";
  syncRoad();
}
async function loadPublicVenues() {
  const response = await fetch("san-cau-long-tphcm.geojson", { cache: "no-store" });
  if (!response.ok) throw new Error("Chưa tải được danh sách sân. Hãy thử lại.");
  const data = await response.json();
  directoryVenues = data.features.map(({ properties, geometry }) => ({
    ...properties, lat: geometry.coordinates[1], lng: geometry.coordinates[0]
  }));
  updateDirectory();
}
if (origins.length) $("sort").value = "group";
loadPublicVenues().catch(error => {
  $("results").innerHTML = '<p class="empty">' + escapeHTML(error.message) + '</p>';
});
