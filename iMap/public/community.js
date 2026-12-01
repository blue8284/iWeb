"use strict";

let savedVenues = [];
let editingVenue = null;
let currentClub = null;
let clubs = [];
let clubLoad = 0;
let signedIn = false;
let adminSetupAvailable = false;
let sessionError = false;
const clubStorageKey = "hen-san-active-club";
const inviteStorageKey = "hen-san-pending-invite";
const tokenPattern = /^[a-f0-9-]{36}$/;
function readLocal(key, session = false) {
  try { return (session ? sessionStorage : localStorage).getItem(key) || ""; }
  catch { return ""; }
}
function writeLocal(key, value, session = false) {
  try {
    const store = session ? sessionStorage : localStorage;
    if (value) store.setItem(key, value);
    else store.removeItem(key);
  } catch {}
}

let pendingInvite = new URLSearchParams(location.hash.slice(1)).get("moi");
if (pendingInvite && tokenPattern.test(pendingInvite)) writeLocal(inviteStorageKey, pendingInvite, true);
else pendingInvite = readLocal(inviteStorageKey, true);
if (location.hash.startsWith("#moi=")) history.replaceState(null, "", location.pathname + location.search);

async function communityRequest(path, method = "GET", data) {
  const options = { method, cache: "no-store" };
  if (data) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(data);
  }
  let response;
  try { response = await fetch("/api/" + path, options); }
  catch { throw new Error("Mất kết nối. Vui lòng thử lại."); }
  let result;
  try { result = await response.json(); }
  catch { throw new Error("Dịch vụ chưa phản hồi. Vui lòng thử lại."); }
  if (!response.ok) throw Object.assign(new Error(result.error || "Có lỗi xảy ra."), { status: response.status });
  return result;
}

function status(id, text, isError = false) {
  const node = $(id);
  node.textContent = text;
  node.classList.toggle("is-error", isError);
}

function openModal(id) {
  if (!$(id).open) $(id).showModal();
}
for (const button of document.querySelectorAll("[data-close]")) {
  button.onclick = () => $(button.dataset.close).close();
}

function showSignIn(message) {
  $("access-message").textContent = message;
  status("access-status", sessionError ? "Chưa kiểm tra được phiên đăng nhập. Bạn có thể thử tải lại trang." : "", sessionError);
  const returnPath = location.pathname + location.search;
  $("sign-in").href = "/signin-with-chatgpt?return_to=" + encodeURIComponent(returnPath);
  openModal("access-dialog");
}
const sessionReady = communityRequest("session").then(result => {
  signedIn = result.signedIn;
  canManagePublicVenues = result.admin === true;
  adminSetupAvailable = result.setupAvailable === true;
  renderDetail();
}).catch(() => { sessionError = true; });

async function requireSession(message) {
  await sessionReady;
  if (!signedIn) showSignIn(message);
  return signedIn;
}

function pickForForm(dialogId, field) {
  $(dialogId).close();
  startPick((lat, lng) => {
    field.value = lat.toFixed(6) + ", " + lng.toFixed(6);
    openModal(dialogId);
  }, () => openModal(dialogId));
}

const venueForm = $("venue-form");
function openVenueForm(venue) {
  editingVenue = venue || null;
  venueForm.reset();
  $("venue-visibility").hidden = !canManagePublicVenues || Boolean(venue);
  venueForm.elements.visibility.value = venue?.published_by_admin ? "public" : "personal";
  renderVenueVisibility();
  $("delete-venue").hidden = !venue;
  $("delete-venue").textContent = "Xóa sân";
  $("delete-venue").dataset.confirm = "";
  status("venue-error", "");
  if (venue) {
    const fields = { name: venue.name, address: venue.address, area: venue.area,
      courts: venue.court_count, phone: venue.phones[0], coords: venue.lat + ", " + venue.lng,
      maps: venue.google_maps_url, photo: venue.photo_url, notes: venue.notes };
    for (const [key, value] of Object.entries(fields)) venueForm.elements[key].value = value ?? "";
  }
  openModal("venue-dialog");
}

$("add-venue").onclick = async () => {
  if (await requireSession("Đăng nhập để lưu sân vào bản đồ và mở lại trên thiết bị khác.")) openVenueForm();
};
window.addEventListener("edit-saved-venue", event => openVenueForm(event.detail));

function renderVenueVisibility() {
  const isPublic = venueForm.elements.visibility.value === "public";
  $("venue-title").textContent = editingVenue
    ? (isPublic ? "Sửa sân trong danh sách chung" : "Sửa sân của tôi")
    : (isPublic ? "Đăng sân vào danh sách chung" : "Thêm sân của tôi");
  $("venue-visibility-note").textContent = isPublic
    ? "Thông tin và ghi chú sẽ công khai trên bản đồ, danh sách sân và tệp tải xuống."
    : "Sân bạn lưu xuất hiện trên bản đồ và trong danh sách khi bạn đăng nhập.";
  $("save-venue").textContent = isPublic && !editingVenue ? "Đăng sân" : "Lưu sân";
}
venueForm.elements.visibility.onchange = renderVenueVisibility;
$("pick-venue").onclick = () => pickForForm("venue-dialog", venueForm.elements.coords);

async function withButton(button, statusId, action) {
  if (button.disabled) return;
  button.disabled = true;
  status(statusId, "");
  try { await action(); }
  catch (error) { status(statusId, error.message, true); }
  finally { button.disabled = false; }
}
venueForm.onsubmit = event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(venueForm));
  const point = parseLocation(data.coords);
  if (!point) { status("venue-error", "Nhập tọa độ hoặc ghim sân trên bản đồ.", true); return; }
  withButton(event.submitter, "venue-error", async () => {
    const isPublic = data.visibility === "public";
    const item = await communityRequest(isPublic ? "admin/venues" : "venues", "POST", {
      ...data, ...point, id: editingVenue?.id, courts: data.courts ? Number(data.courts) : null
    });
    $("area").value = "";
    $("query").value = item.name;
    if (isPublic) {
      directoryVenues = directoryVenues.filter(venue => venue.id !== item.id).concat(item);
      updateDirectory();
    } else {
      savedVenues = savedVenues.filter(venue => venue.id !== item.id).concat(item);
      setPersonalVenues(savedVenues);
    }
    $("venue-dialog").close();
    selectVenue(item.id, true);
    status("venue-feedback", isPublic ? "Đã cập nhật danh sách chung: " + item.name + "." : "Đã lưu " + item.name + ".");
  });
};
$("delete-venue").onclick = event => {
  const button = event.currentTarget;
  if (!button.dataset.confirm) {
    button.dataset.confirm = "yes";
    button.textContent = "Xác nhận xóa sân";
    return;
  }
  withButton(button, "venue-error", async () => {
    const { id, published_by_admin: isPublic } = editingVenue;
    await communityRequest((isPublic ? "admin/venues/" : "venues/") + id, "DELETE");
    selectedId = null;
    $("query").value = "";
    if (isPublic) {
      directoryVenues = directoryVenues.filter(venue => venue.id !== id);
      updateDirectory();
    } else {
      savedVenues = savedVenues.filter(venue => venue.id !== id);
      setPersonalVenues(savedVenues);
    }
    $("venue-dialog").close();
    status("venue-feedback", isPublic ? "Đã xóa sân khỏi danh sách chung." : "Đã xóa sân khỏi bản đồ của bạn.");
  });
};

function openAdminVenueForm() {
  openVenueForm();
  venueForm.elements.visibility.value = "public";
  renderVenueVisibility();
}

$("admin-form").onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  withButton(event.submitter, "admin-status", async () => {
    await communityRequest("admin/activate", "POST", { code: form.elements.code.value.trim() });
    canManagePublicVenues = true;
    form.reset();
    $("admin-dialog").close();
    history.replaceState(null, "", location.pathname);
    openAdminVenueForm();
  });
};

const clubSelect = $("club-select");
const profile = $("profile-form");
$("club-landmark").append(...landmarks.map(([name, lat, lng]) => new Option(name, lat + "," + lng)));
$("club-landmark").onchange = () => { profile.elements.coords.value = $("club-landmark").value; };
$("pick-club-point").onclick = () => pickForForm("clubs-dialog", profile.elements.coords);

function updateJoinPanel() {
  $("join-panel").hidden = !pendingInvite;
}
function clearInvite() {
  pendingInvite = "";
  writeLocal(inviteStorageKey, "", true);
  updateJoinPanel();
}
$("dismiss-invite").onclick = clearInvite;

async function refreshClubs(id = currentClub?.id || "") {
  clubs = await communityRequest("clubs");
  clubSelect.replaceChildren(new Option("Điểm xuất phát cá nhân", ""), ...clubs.map(c => new Option(c.name, c.id)));
  await switchClub(clubs.some(c => c.id === id) ? id : "");
}

function renderClub() {
  $("club-detail").hidden = !currentClub;
  if (!currentClub) return;
  $("invite-actions").hidden = !currentClub.owner;
  const self = currentClub.members.find(member => member.self);
  if (self) {
    profile.elements.name.value = self.name;
    profile.elements.coords.value = self.lat == null ? "" : self.lat + ", " + self.lng;
    $("club-landmark").value = "";
    $("clear-club-point").hidden = self.lat == null;
  }
  $("member-total").textContent = currentClub.members.length + "/12";
  $("club-members").innerHTML = currentClub.members.map(member =>
    "<li>" + escapeHTML(member.name) + (member.self ? " (bạn)" : "") +
    (member.lat == null ? " · Chưa chia sẻ điểm" : " · Đã chia sẻ điểm") + "</li>").join("");
  $("club-comments").innerHTML = currentClub.comments.length ? currentClub.comments.map(comment =>
    '<article class="club-comment"><small>' + escapeHTML(comment.author) + ' · ' +
    escapeHTML(new Date(comment.created_at).toLocaleString("vi-VN")) + '</small>' +
    (comment.self || currentClub.owner ? ' <button class="danger" data-comment="' + comment.id + '">Xóa</button>' : '') +
    '<p>' + escapeHTML(comment.body) + '</p></article>').join("") :
    '<p class="community-note">Chưa có bình luận.</p>';
  $("exit-club").textContent = currentClub.owner ? "Xóa nhóm" : "Rời nhóm";
  $("exit-club").dataset.confirm = "";
}

async function switchClub(id) {
  const turn = ++clubLoad;
  const previousId = currentClub?.id;
  clubSelect.value = id;
  if (id !== previousId) $("invite-output").hidden = true;
  try {
    const club = id ? await communityRequest("clubs/" + id) : null;
    if (turn !== clubLoad) return;
    currentClub = club;
    writeLocal(clubStorageKey, club?.id || "");
    setSharedOrigins(club?.name || "", club?.members.filter(m => m.lat != null && m.lng != null) || []);
    renderClub();
  } catch (error) {
    if (turn !== clubLoad) return;
    if (error.status === 404) await switchClub("");
    else clubSelect.value = previousId || "";
    throw error;
  }
}

async function openClubs() {
  if (!(await requireSession("Đăng nhập để tạo hoặc tham gia hội nhóm riêng."))) return;
  updateJoinPanel();
  openModal("clubs-dialog");
  try { await refreshClubs(currentClub?.id || readLocal(clubStorageKey)); }
  catch (error) { status("clubs-status", error.message, true); }
}
$("open-clubs").onclick = openClubs;
$("refresh-clubs").onclick = event => withButton(event.currentTarget, "clubs-status", async () => {
  await refreshClubs();
  status("clubs-status", "Đã cập nhật hội nhóm.");
});
clubSelect.onchange = () => {
  status("clubs-status", "");
  switchClub(clubSelect.value).catch(error => status("clubs-status", error.message, true));
};
$("create-form").onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  withButton(event.submitter, "clubs-status", async () => {
    const { id } = await communityRequest("clubs", "POST", Object.fromEntries(new FormData(form)));
    form.reset();
    $("create-panel").open = false;
    await refreshClubs(id);
    status("clubs-status", "Đã tạo nhóm. Bạn có thể tạo link mời bạn bè.");
  });
};
$("join-form").onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  withButton(event.submitter, "clubs-status", async () => {
    const { id } = await communityRequest("clubs/join", "POST", {
      token: pendingInvite, alias: form.elements.alias.value
    });
    clearInvite();
    await refreshClubs(id);
    status("clubs-status", "Đã tham gia nhóm.");
  });
};

$("new-invite").onclick = event => withButton(event.currentTarget, "clubs-status", async () => {
  const id = currentClub.id;
  const { token } = await communityRequest("clubs/" + id + "/invite", "POST");
  if (currentClub?.id !== id) return;
  $("invite-url").value = location.origin + "/#moi=" + token;
  $("invite-output").hidden = false;
  status("clubs-status", "Link mới đã sẵn sàng.");
});
$("copy-invite").onclick = event => withButton(event.currentTarget, "clubs-status", async () => {
  try {
    await navigator.clipboard.writeText($("invite-url").value);
    status("clubs-status", "Đã sao chép link mời.");
  } catch {
    $("invite-url").select();
    status("clubs-status", "Link đã được chọn. Bạn có thể sao chép.");
  }
});

async function saveProfile(share) {
  const id = currentClub.id;
  const point = share ? parseLocation(profile.elements.coords.value) : null;
  if (share && !point) throw new Error("Chọn mốc, nhập tọa độ hoặc ghim điểm trên bản đồ.");
  await communityRequest("clubs/" + id + "/profile", "POST", { name: profile.elements.name.value, share, ...point });
  if (currentClub?.id !== id) return;
  await switchClub(id);
  status("clubs-status", share ? "Đã chia sẻ điểm xuất phát với nhóm." : "Đã gỡ điểm xuất phát.");
}
profile.onsubmit = event => {
  event.preventDefault();
  withButton(event.submitter, "clubs-status", () => saveProfile(true));
};
$("clear-club-point").onclick = event => withButton(event.currentTarget, "clubs-status", () => saveProfile(false));

$("comment-form").onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  withButton(event.submitter, "clubs-status", async () => {
    const id = currentClub.id;
    await communityRequest("clubs/" + id + "/comment", "POST", { message: form.elements.message.value });
    form.reset();
    if (currentClub?.id === id) await switchClub(id);
    status("clubs-status", "Đã gửi bình luận.");
  });
};
$("club-comments").onclick = event => {
  const button = event.target.closest("[data-comment]");
  if (!button) return;
  withButton(button, "clubs-status", async () => {
    const id = currentClub.id;
    await communityRequest("clubs/" + id + "/comment/" + button.dataset.comment, "DELETE");
    if (currentClub?.id === id) await switchClub(id);
  });
};
$("exit-club").onclick = event => {
  const button = event.currentTarget;
  if (!button.dataset.confirm) {
    button.dataset.confirm = "yes";
    button.textContent = currentClub.owner ? "Xác nhận xóa nhóm" : "Xác nhận rời nhóm";
    return;
  }
  withButton(button, "clubs-status", async () => {
    const { id, owner } = currentClub;
    await communityRequest("clubs/" + id + (owner ? "" : "/leave"), owner ? "DELETE" : "POST");
    await refreshClubs("");
    status("clubs-status", owner ? "Đã xóa nhóm." : "Đã rời nhóm.");
  });
};

sessionReady.then(async () => {
  if (new URLSearchParams(location.search).has("quan-tri")) {
    if (!signedIn) showSignIn("Đăng nhập bằng tài khoản ChatGPT bạn muốn dùng để quản trị danh sách sân.");
    else if (canManagePublicVenues) openAdminVenueForm();
    else if (adminSetupAvailable) openModal("admin-dialog");
    else status("venue-feedback", "Tài khoản này chưa có quyền quản trị danh sách sân.", true);
  }
  if (!signedIn) {
    if (pendingInvite && !$("access-dialog").open) showSignIn("Đăng nhập để mở lời mời vào nhóm.");
    return;
  }
  communityRequest("venues").then(items => {
    savedVenues = items;
    setPersonalVenues(items);
  }).catch(error => status("venue-feedback", error.message, true));
  if (pendingInvite) await openClubs();
  else {
    const remembered = readLocal(clubStorageKey);
    if (remembered) await refreshClubs(remembered).catch(error => status("clubs-status", error.message, true));
  }
});
