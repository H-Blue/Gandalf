const STORAGE_KEY = "gandalf-room-check:v1";

const sadImagePath = "assets/gandalf-sad.png";
const happyImagePath = "assets/gandalf-happy.png";

const dom = {
  raNameInput: document.querySelector("#raNameInput"),
  floorFilter: document.querySelector("#floorFilter"),
  searchInput: document.querySelector("#searchInput"),
  statusFilter: document.querySelector("#statusFilter"),
  installButton: document.querySelector("#installButton"),
  newRoundButton: document.querySelector("#newRoundButton"),
  exportCsvButton: document.querySelector("#exportCsvButton"),
  exportJsonButton: document.querySelector("#exportJsonButton"),
  importJsonInput: document.querySelector("#importJsonInput"),
  vacantCount: document.querySelector("#vacantCount"),
  occupiedCount: document.querySelector("#occupiedCount"),
  uncheckedCount: document.querySelector("#uncheckedCount"),
  presentAbsentCount: document.querySelector("#presentAbsentCount"),
  roundMeta: document.querySelector("#roundMeta"),
  saveStatus: document.querySelector("#saveStatus"),
  roomList: document.querySelector("#roomList"),
  roomTemplate: document.querySelector("#roomTemplate"),
  bedTemplate: document.querySelector("#bedTemplate"),
};

let state = loadState();
let deferredInstallPrompt = null;

init();

function init() {
  ensureActiveRound();
  bindControls();
  syncControls();
  render();
  preloadImages();
  registerServiceWorker();
}

function bindControls() {
  dom.raNameInput.addEventListener("input", (event) => {
    state.settings.raName = event.target.value;
    updateCurrentRoundRa();
    saveAndRender("RA name saved");
  });

  dom.floorFilter.addEventListener("change", (event) => {
    state.settings.activeFloor = event.target.value;
    saveAndRender("Floor path chosen");
  });

  dom.searchInput.addEventListener("input", (event) => {
    state.settings.search = event.target.value;
    saveAndRender("Seeing stone focused");
  });

  dom.statusFilter.addEventListener("change", (event) => {
    state.settings.statusFilter = event.target.value;
    saveAndRender("Filter saved");
  });

  dom.newRoundButton.addEventListener("click", () => {
    createRound(`Watch ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`);
    saveAndRender("A new watch has begun");
  });

  dom.installButton.addEventListener("click", installApp);
  dom.exportCsvButton.addEventListener("click", exportCsv);
  dom.exportJsonButton.addEventListener("click", exportJson);
  dom.importJsonInput.addEventListener("change", importJson);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    dom.installButton.hidden = false;
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    dom.installButton.hidden = true;
    flashSaveStatus("Added to phone");
  });
}

function syncControls() {
  dom.raNameInput.value = state.settings.raName || "";
  dom.floorFilter.value = state.settings.activeFloor || "all";
  dom.statusFilter.value = state.settings.statusFilter || "all";
  dom.searchInput.value = state.settings.search || "";
}

function loadState() {
  const fallback = createInitialState();

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !Array.isArray(saved.rooms)) {
      return fallback;
    }

    return normalizeState(saved);
  } catch {
    return fallback;
  }
}

function normalizeState(saved) {
  const starter = createInitialState();
  const savedRoomsById = new Map(saved.rooms.map((room) => [room.id, room]));

  const rooms = starter.rooms.map((room) => {
    const savedRoom = savedRoomsById.get(room.id);
    if (!savedRoom) {
      return room;
    }

    const savedBeds = new Map((savedRoom.beds || []).map((bed) => [bed.id, bed]));
    return {
      ...room,
      beds: room.beds.map((bed) => ({
        ...bed,
        resident: savedBeds.get(bed.id)?.resident || "",
        vacant: Boolean(savedBeds.get(bed.id)?.vacant),
      })),
    };
  });

  return {
    rooms,
    rounds: Array.isArray(saved.rounds) ? saved.rounds.map(normalizeRound) : [],
    settings: {
      ...starter.settings,
      ...(saved.settings || {}),
    },
  };
}

function normalizeRound(round) {
  return {
    id: round?.id || String(Date.now()),
    label: round?.label || "",
    raName: round?.raName || "",
    startedAt: round?.startedAt || new Date().toISOString(),
    checks: round?.checks && typeof round.checks === "object" ? round.checks : {},
    roomNotes: round?.roomNotes && typeof round.roomNotes === "object" ? round.roomNotes : {},
  };
}

function createInitialState() {
  return {
    rooms: createRooms(),
    rounds: [],
    settings: {
      raName: "",
      activeFloor: "all",
      statusFilter: "all",
      search: "",
      currentRoundId: "",
    },
  };
}

function createRooms() {
  const floors = [1, 2, 3];
  return floors.flatMap((floor) =>
    Array.from({ length: 26 }, (_, index) => {
      const number = floor * 100 + index + 1;
      return {
        id: String(number),
        number: String(number),
        floor: String(floor),
        beds: ["A", "B"].map((letter) => ({
          id: `${number}${letter}`,
          label: letter,
          resident: "",
          vacant: false,
        })),
      };
    }),
  );
}

function ensureActiveRound() {
  if (!state.settings.currentRoundId || !getCurrentRound()) {
    createRound("");
  }
}

function createRound(label) {
  const round = {
    id: globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : String(Date.now()),
    label,
    raName: state.settings.raName || "",
    startedAt: new Date().toISOString(),
    checks: {},
    roomNotes: {},
  };

  state.rounds.unshift(round);
  state.settings.currentRoundId = round.id;
  saveState();
}

function getCurrentRound() {
  return state.rounds.find((round) => round.id === state.settings.currentRoundId);
}

function updateCurrentRoundRa() {
  const round = getCurrentRound();
  if (round) {
    round.raName = state.settings.raName || "";
  }
}

function saveAndRender(message) {
  saveState();
  render();
  flashSaveStatus(message);
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function flashSaveStatus(message) {
  dom.saveStatus.textContent = message;
  window.clearTimeout(flashSaveStatus.timer);
  flashSaveStatus.timer = window.setTimeout(() => {
    dom.saveStatus.textContent = "Saved in this browser";
  }, 1400);
}

function render() {
  const round = getCurrentRound();
  const summary = getSummary(round);

  dom.vacantCount.textContent = summary.vacant;
  dom.occupiedCount.textContent = summary.occupied;
  dom.uncheckedCount.textContent = summary.uncheckedRooms;
  dom.presentAbsentCount.textContent = `${summary.present} / ${summary.absent}`;
  dom.roundMeta.textContent = formatRoundMeta(round);

  renderRooms(round);
}

function getSummary(round) {
  let vacant = 0;
  let occupied = 0;
  let present = 0;
  let absent = 0;
  let uncheckedRooms = 0;

  state.rooms.forEach((room) => {
    let roomNeedsCheck = false;

    room.beds.forEach((bed) => {
      if (bed.vacant) {
        vacant += 1;
        return;
      }

      occupied += 1;
      const status = round?.checks?.[bed.id]?.status || "";
      if (status === "present") {
        present += 1;
      } else if (status === "absent") {
        absent += 1;
      } else {
        roomNeedsCheck = true;
      }
    });

    if (roomNeedsCheck) {
      uncheckedRooms += 1;
    }
  });

  return { vacant, occupied, present, absent, uncheckedRooms };
}

function renderRooms(round) {
  dom.roomList.replaceChildren();
  const rooms = getFilteredRooms(round);

  if (!rooms.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state panel";
    empty.textContent = "No chambers match this spell.";
    dom.roomList.append(empty);
    return;
  }

  rooms.forEach((room) => {
    const card = dom.roomTemplate.content.firstElementChild.cloneNode(true);
    const title = card.querySelector("h3");
    const stateBadge = card.querySelector(".room-state");
    const beds = card.querySelector(".beds");
    const note = card.querySelector("textarea");

    card.dataset.room = room.id;
    title.textContent = `Room ${room.number}`;
    stateBadge.textContent = getRoomStateLabel(room, round);
    note.value = round?.roomNotes?.[room.id] || "";
    note.addEventListener("input", (event) => {
      ensureRoomNotes(round);
      round.roomNotes[room.id] = event.target.value;
      saveState();
      flashSaveStatus("Room runes saved");
    });

    room.beds.forEach((bed) => {
      beds.append(createBedRow(room, bed, round));
    });

    dom.roomList.append(card);
  });
}

function createBedRow(room, bed, round) {
  const row = dom.bedTemplate.content.firstElementChild.cloneNode(true);
  const label = row.querySelector("strong");
  const vacancyInput = row.querySelector(".vacancy-toggle input");
  const residentInput = row.querySelector(".resident-input");
  const presentButton = row.querySelector(".present");
  const absentButton = row.querySelector(".absent");
  const status = round?.checks?.[bed.id]?.status || "";

  row.dataset.bedId = bed.id;
  row.dataset.status = status || "unchecked";
  label.textContent = `Bed ${bed.label}`;
  row.classList.toggle("open", bed.vacant);
  vacancyInput.checked = bed.vacant;
  residentInput.value = bed.resident || "";
  presentButton.classList.toggle("is-selected", status === "present");
  absentButton.classList.toggle("is-selected", status === "absent");

  vacancyInput.addEventListener("change", (event) => {
    bed.vacant = event.target.checked;
    if (bed.vacant) {
      delete round.checks[bed.id];
    }
    saveAndRender(bed.vacant ? "Open berth marked" : "Berth claimed");
  });

  residentInput.addEventListener("input", (event) => {
    bed.resident = event.target.value;
    saveState();
    flashSaveStatus("Resident rune saved");
  });

  presentButton.addEventListener("click", () => {
    setBedStatus(bed.id, "present");
  });

  absentButton.addEventListener("click", () => {
    setBedStatus(bed.id, "absent");
  });

  return row;
}

function setBedStatus(bedId, status) {
  const round = getCurrentRound();
  if (!round) {
    return;
  }

  round.checks[bedId] = {
    status,
    checkedAt: new Date().toISOString(),
  };
  saveAndRender(status === "present" ? "Happy Gandalf approves" : "Sad Gandalf noted it");
}

function ensureRoomNotes(round) {
  if (!round.roomNotes) {
    round.roomNotes = {};
  }
}

function getFilteredRooms(round) {
  const floor = state.settings.activeFloor || "all";
  const query = (state.settings.search || "").trim().toLowerCase();
  const status = state.settings.statusFilter || "all";

  return state.rooms.filter((room) => {
    const matchesFloor = floor === "all" || room.floor === floor;
    const matchesQuery =
      !query ||
      room.number.includes(query) ||
      room.beds.some((bed) => (bed.resident || "").toLowerCase().includes(query));
    const matchesStatus = doesRoomMatchStatus(room, round, status);

    return matchesFloor && matchesQuery && matchesStatus;
  });
}

function doesRoomMatchStatus(room, round, status) {
  if (status === "all") {
    return true;
  }

  const occupiedBeds = room.beds.filter((bed) => !bed.vacant);
  const hasVacancy = room.beds.some((bed) => bed.vacant);
  const statuses = occupiedBeds.map((bed) => round?.checks?.[bed.id]?.status || "");
  const isComplete = occupiedBeds.length > 0 && statuses.every(Boolean);

  if (status === "needs-check") {
    return occupiedBeds.length > 0 && !isComplete;
  }
  if (status === "complete") {
    return isComplete;
  }
  if (status === "vacancy") {
    return hasVacancy;
  }
  if (status === "absent") {
    return statuses.includes("absent");
  }

  return true;
}

function getRoomStateLabel(room, round) {
  const occupiedBeds = room.beds.filter((bed) => !bed.vacant);
  const vacantBeds = room.beds.length - occupiedBeds.length;

  if (!occupiedBeds.length) {
    return "All open";
  }

  const checked = occupiedBeds.filter((bed) => round?.checks?.[bed.id]?.status).length;
  if (checked === occupiedBeds.length) {
    return vacantBeds ? `Done, ${vacantBeds} open` : "Done";
  }
  if (checked > 0) {
    return `${checked}/${occupiedBeds.length} checked`;
  }
  return vacantBeds ? `${vacantBeds} open` : "Needs check";
}

function formatRoundMeta(round) {
  if (!round) {
    return "No active watch yet.";
  }

  const date = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(round.startedAt));
  const ra = round.raName || "Unnamed RA";
  const label = round.label ? `, ${round.label}` : "";

  return `${ra} began this watch ${date}${label}.`;
}

function exportCsv() {
  const round = getCurrentRound();
  const rows = [["date", "ra", "floor", "room", "bed", "resident", "vacancy", "presence", "comment"]];

  state.rooms.forEach((room) => {
    room.beds.forEach((bed) => {
      rows.push([
        round?.startedAt || "",
        round?.raName || state.settings.raName || "",
        room.floor,
        room.number,
        bed.label,
        bed.resident || "",
        bed.vacant ? "vacant" : "occupied",
        bed.vacant ? "" : round?.checks?.[bed.id]?.status || "",
        round?.roomNotes?.[room.id] || "",
      ]);
    });
  });

  downloadFile(`sowell-room-check-${dateStamp()}.csv`, toCsv(rows), "text/csv");
  flashSaveStatus("Scroll exported");
}

function exportJson() {
  downloadFile(
    `sowell-room-check-backup-${dateStamp()}.json`,
    JSON.stringify(state, null, 2),
    "application/json",
  );
  flashSaveStatus("Grimoire backed up");
}

function importJson(event) {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const next = normalizeState(JSON.parse(String(reader.result)));
      state = next;
      ensureActiveRound();
      saveState();
      syncControls();
      render();
      flashSaveStatus("Grimoire restored");
    } catch {
      window.alert("This grimoire could not be restored.");
    } finally {
      event.target.value = "";
    }
  });
  reader.readAsText(file);
}

function toCsv(rows) {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const text = String(value ?? "");
          return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
        })
        .join(","),
    )
    .join("\n");
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function preloadImages() {
  [sadImagePath, happyImagePath].forEach((src) => {
    const image = new Image();
    image.src = src;
  });
}

async function installApp() {
  if (!deferredInstallPrompt) {
    flashSaveStatus("Use Share, then Add to Home Screen");
    return;
  }

  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  dom.installButton.hidden = true;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") {
    return;
  }

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {
      flashSaveStatus("Offline spell delayed");
    });
  });
}
