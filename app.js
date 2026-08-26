const defaultTasks = [
  { id: crypto.randomUUID(), name: "7床 · Medication", time: "21:00", note: "已完成", done: true },
  { id: crypto.randomUUID(), name: "8床 · 再量體溫", time: "22:00", note: "追蹤紀錄", done: false },
  { id: crypto.randomUUID(), name: "12床 · Check IV", time: "22:30", note: "例行確認", done: false },
  { id: crypto.randomUUID(), name: "完成護理紀錄", time: "23:00", note: "本班結束前", done: false }
];

const state = {
  tasks: readStorage("nurse-buddy-tasks", defaultTasks),
  filter: "all",
  schedules: readStorage("nurse-buddy-schedules", {}),
  selectedScheduleDays: new Set(),
  beds: readStorage("nurse-buddy-icu-beds", []),
  activeBedId: null
};

const pages = document.querySelectorAll(".page");
const navButtons = document.querySelectorAll("[data-page-target]");
const taskList = document.querySelector("#task-list");
const upcomingList = document.querySelector("#upcoming-list");
const taskDialog = document.querySelector("#task-dialog");
const shiftDialog = document.querySelector("#shift-dialog");
const handoverGuideDialog = document.querySelector("#handover-guide-dialog");
const bedDialog = document.querySelector("#bed-dialog");
const timelineDialog = document.querySelector("#timeline-dialog");
let toastTimer;

function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
}

function navigate(pageName) {
  pages.forEach(page => page.classList.toggle("is-active", page.dataset.page === pageName));
  navButtons.forEach(button => {
    const active = button.dataset.pageTarget === pageName;
    button.classList.toggle("is-active", active);
    active ? button.setAttribute("aria-current", "page") : button.removeAttribute("aria-current");
  });
  history.replaceState(null, "", `#${pageName}`);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function taskMarkup(task, removable = true) {
  return `<div class="task-row${task.done ? " is-done" : ""}" data-task-id="${task.id}">
    <input class="task-check" type="checkbox" ${task.done ? "checked" : ""} aria-label="完成 ${escapeHtml(task.name)}">
    <span class="task-copy"><strong>${escapeHtml(task.name)}</strong><small>${escapeHtml(task.note || "未填備註")}</small></span>
    <time class="task-time">${escapeHtml(task.time)}</time>
    ${removable ? '<button class="delete-task" type="button" aria-label="刪除任務">×</button>' : ""}
  </div>`;
}

function renderTasks() {
  const filtered = state.tasks
    .filter(task => state.filter === "all" || (state.filter === "done" ? task.done : !task.done))
    .sort((a, b) => a.time.localeCompare(b.time));
  taskList.innerHTML = filtered.map(task => taskMarkup(task)).join("");
  document.querySelector("#task-empty").hidden = filtered.length > 0;

  const done = state.tasks.filter(task => task.done).length;
  document.querySelector("#task-summary").textContent = `${done} / ${state.tasks.length} 已完成`;

  const upcoming = state.tasks.filter(task => !task.done).sort((a, b) => a.time.localeCompare(b.time)).slice(0, 3);
  upcomingList.innerHTML = upcoming.map(task => taskMarkup(task, false)).join("");
  document.querySelector("#upcoming-empty").hidden = upcoming.length > 0;
}

function handleTaskInteraction(event) {
  const row = event.target.closest("[data-task-id]");
  if (!row) return;
  const task = state.tasks.find(item => item.id === row.dataset.taskId);
  if (!task) return;
  if (event.target.matches(".task-check")) task.done = event.target.checked;
  if (event.target.matches(".delete-task")) state.tasks = state.tasks.filter(item => item.id !== task.id);
  writeStorage("nurse-buddy-tasks", state.tasks);
  renderTasks();
}

function getShiftTimes() {
  const now = new Date();
  const [startHours, startMinutes] = [7, 30];
  const [endHours, endMinutes] = [15, 30];
  const start = new Date(now); start.setHours(startHours, startMinutes, 0, 0);
  const end = new Date(now); end.setHours(endHours, endMinutes, 0, 0);
  return { now, start, end };
}

function localMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function isScheduled(date = new Date()) {
  return (state.schedules[localMonthKey(date)] || []).includes(date.getDate());
}

function tomorrowInfo() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const scheduled = isScheduled(tomorrow);
  const dateLabel = new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric", weekday: "short" }).format(tomorrow);
  return {
    scheduled,
    dateLabel,
    title: scheduled ? "寶鼻明天 07:30 要上白班" : "寶鼻明天放假囉！",
    detail: scheduled ? "記得早點休息，鬧鐘也要設定好 ♡" : "今晚可以放心休息，安排喜歡的事情吧 ♡"
  };
}

function updateTomorrowReminder() {
  const info = tomorrowInfo();
  document.querySelector("#tomorrow-title").textContent = info.title;
  document.querySelector("#tomorrow-detail").textContent = `${info.dateLabel} · ${info.detail}`;
  const button = document.querySelector("#notification-button");
  if (!("Notification" in window)) {
    button.textContent = "此瀏覽器不支援";
    button.disabled = true;
  } else if (Notification.permission === "granted") {
    button.textContent = "通知已開啟";
    button.disabled = true;
  } else if (Notification.permission === "denied") {
    button.textContent = "通知已封鎖";
    button.disabled = true;
  }
}

function showTomorrowNotificationOnce() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const todayKey = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem("nurse-buddy-last-reminder") === todayKey) return;
  const info = tomorrowInfo();
  new Notification("我的護理師寶包", { body: `${info.title}｜${info.detail}`, tag: "tomorrow-shift" });
  localStorage.setItem("nurse-buddy-last-reminder", todayKey);
}

function updateShift() {
  const { now, start, end } = getShiftTimes();
  const total = end - start;
  const elapsed = Math.max(0, Math.min(total, now - start));
  const percentage = Math.round((elapsed / total) * 100);
  const remaining = Math.max(0, end - now);
  const remainingHours = Math.floor(remaining / 3600000);
  const remainingMinutes = Math.floor((remaining % 3600000) / 60000);
  const elapsedHours = Math.floor(elapsed / 3600000);
  const elapsedMinutes = Math.floor((elapsed % 3600000) / 60000);
  const scheduled = isScheduled(now);
  const active = scheduled && now >= start && now <= end;
  const displayPercentage = scheduled ? percentage : 0;

  document.querySelector("#shift-state-label").textContent = scheduled ? "今日白班" : "今天沒有排班";
  document.querySelector("#shift-title").textContent = active ? "再撐一下，快下班了" : scheduled ? (now < start ? "今天白班，準備上班" : "寶鼻辛苦了～恭喜你下班囉！") : "今天是休息日";
  document.querySelector("#shift-countdown").textContent = active ? `距離下班 ${remainingHours} 小時 ${remainingMinutes} 分` : scheduled ? "白班 07:30–15:30" : "打開本月班表即可新增上班日";
  document.querySelector("#shift-percentage").textContent = scheduled ? `已完成 ${displayPercentage}%` : "本日無班";
  document.querySelector("#shift-elapsed").textContent = scheduled ? `${elapsedHours}h ${elapsedMinutes}m` : "休息日";
  const progress = document.querySelector("#shift-progress");
  progress.style.width = `${displayPercentage}%`;
  progress.parentElement.setAttribute("aria-valuenow", displayPercentage);
}

function renderScheduleCalendar() {
  const monthInput = document.querySelector("#schedule-month");
  const [year, month] = monthInput.value.split("-").map(Number);
  if (!year || !month) return;
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const today = new Date();
  const parts = Array.from({ length: firstWeekday }, () => '<span class="calendar-spacer"></span>');
  for (let day = 1; day <= daysInMonth; day += 1) {
    const selected = state.selectedScheduleDays.has(day);
    const isToday = year === today.getFullYear() && month === today.getMonth() + 1 && day === today.getDate();
    parts.push(`<button class="calendar-day${selected ? " is-selected" : ""}${isToday ? " is-today" : ""}" type="button" data-schedule-day="${day}" aria-pressed="${selected}">${day}</button>`);
  }
  document.querySelector("#schedule-calendar").innerHTML = parts.join("");
  updateScheduleSummary();
}

function loadScheduleMonth() {
  const key = document.querySelector("#schedule-month").value;
  state.selectedScheduleDays = new Set(state.schedules[key] || []);
  document.querySelector("#schedule-days-input").value = [...state.selectedScheduleDays].sort((a, b) => a - b).join(", ");
  renderScheduleCalendar();
}

function updateScheduleSummary() {
  const days = [...state.selectedScheduleDays].sort((a, b) => a - b);
  document.querySelector("#schedule-selection-summary").textContent = days.length ? `已選擇 ${days.length} 個白班：${days.join("、")} 日` : "尚未選擇上班日";
}

function parseScheduleDays() {
  const [year, month] = document.querySelector("#schedule-month").value.split("-").map(Number);
  const maxDay = new Date(year, month, 0).getDate();
  const days = document.querySelector("#schedule-days-input").value.split(/[^0-9]+/).map(Number).filter(day => day >= 1 && day <= maxDay);
  state.selectedScheduleDays = new Set(days);
  renderScheduleCalendar();
}

function organizeHandover() {
  const value = id => document.querySelector(`#${id}`).value.trim();
  const bed = value("handover-bed");
  if (!bed) return showToast("請先建立並選擇床號代稱");
  const sections = [
    ["基本資訊", `${bed}｜${value("handover-status")}`],
    ["本班重大事件", value("handover-events")],
    ["Neuro／鎮靜", value("handover-neuro")],
    ["Airway／呼吸", value("handover-respiratory")],
    ["Circulation", value("handover-circulation")],
    ["I/O／腎臟", value("handover-io")],
    ["Lines／Tubes／Drains", getDeviceSummary()],
    ["待追蹤／待確認", value("handover-pending")],
    ["家屬溝通", value("handover-family")]
  ].filter(([, content]) => content).map(([title, content]) => `${title}\n${content.split(/\n+/).map(line => `• ${line}`).join("\n")}`);
  document.querySelector("#handover-result").textContent = sections.join("\n\n");
  document.querySelector("#handover-result-panel").hidden = false;
}

function activeBed() {
  return state.beds.find(bed => bed.id === state.activeBedId);
}

function saveBeds() {
  writeStorage("nurse-buddy-icu-beds", state.beds);
}

function renderBeds() {
  if (!state.activeBedId && state.beds.length) state.activeBedId = state.beds[0].id;
  const bed = activeBed();
  document.querySelector("#bed-tabs").innerHTML = state.beds.map(item => `<button class="bed-tab${item.id === state.activeBedId ? " is-active" : ""}" type="button" role="tab" aria-selected="${item.id === state.activeBedId}" data-bed-id="${item.id}">${escapeHtml(item.name)}</button>`).join("");
  document.querySelector("#icu-workspace").hidden = !bed;
  document.querySelector("#icu-empty").hidden = Boolean(bed);
  document.querySelector("#active-bed-label").textContent = bed ? bed.name : "尚未建立";
  const handoverSelect = document.querySelector("#handover-bed");
  const selectedValue = handoverSelect.value;
  handoverSelect.innerHTML = state.beds.length ? state.beds.map(item => `<option value="${escapeHtml(item.name)}" data-bed-id="${item.id}">${escapeHtml(item.name)}</option>`).join("") : '<option value="">請先建立病床</option>';
  if ([...handoverSelect.options].some(option => option.value === selectedValue)) handoverSelect.value = selectedValue;
  else if (bed) handoverSelect.value = bed.name;
  renderTimeline();
  renderDevices();
}

function renderTimeline() {
  const bed = activeBed();
  const timeline = bed ? [...bed.timeline].sort((a, b) => a.time.localeCompare(b.time)) : [];
  document.querySelector("#icu-timeline").innerHTML = timeline.map(item => `<label class="timeline-item${item.done ? " is-done" : ""}" data-timeline-id="${item.id}">
    <time>${escapeHtml(item.time)}</time><span class="timeline-marker" aria-hidden="true"></span>
    <span class="timeline-copy"><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.category)}</span></span>
    <input class="timeline-check" type="checkbox" ${item.done ? "checked" : ""} aria-label="完成 ${escapeHtml(item.title)}">
  </label>`).join("");
  document.querySelector("#timeline-empty").hidden = timeline.length > 0;
}

function renderDevices() {
  const bed = activeBed();
  const devices = bed ? bed.devices : [];
  document.querySelector("#device-checklist").innerHTML = devices.map(device => `<label class="device-row${device.checked ? " is-checked" : ""}" data-device-id="${device.id}">
    <input type="checkbox" ${device.checked ? "checked" : ""}><span><strong>${escapeHtml(device.name)}</strong><small>本班檢查</small></span><span class="device-state">${device.checked ? "已確認" : "待確認"}</span>
  </label>`).join("");
}

function getDeviceSummary() {
  const selectedOption = document.querySelector("#handover-bed").selectedOptions[0];
  const bed = selectedOption ? state.beds.find(item => item.id === selectedOption.dataset.bedId) : null;
  if (!bed) return "";
  const present = bed.devices.filter(device => device.checked).map(device => device.name);
  return present.length ? `本班已確認：${present.join("、")}` : "";
}

function calculateDrip() {
  const volume = Number(document.querySelector("#drip-volume").value);
  const hours = Number(document.querySelector("#drip-hours").value);
  const factor = Number(document.querySelector("#drip-factor").value);
  const result = volume > 0 && hours > 0 ? Math.round((volume * factor) / (hours * 60)) : 0;
  document.querySelector("#drip-result").innerHTML = `${result} <small>滴／分</small>`;
}

function calculateTime() {
  const volume = Number(document.querySelector("#time-volume").value);
  const rate = Number(document.querySelector("#time-rate").value);
  const totalMinutes = volume > 0 && rate > 0 ? Math.round((volume / rate) * 60) : 0;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  document.querySelector("#time-result").innerHTML = `${hours} <small>小時 ${minutes} 分</small>`;
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1800);
}

navButtons.forEach(button => button.addEventListener("click", () => navigate(button.dataset.pageTarget)));
document.querySelectorAll("[data-navigate]").forEach(button => button.addEventListener("click", () => navigate(button.dataset.navigate)));
document.querySelectorAll(".filter-tab").forEach(button => button.addEventListener("click", () => {
  state.filter = button.dataset.filter;
  document.querySelectorAll(".filter-tab").forEach(tab => tab.classList.toggle("is-active", tab === button));
  renderTasks();
}));

taskList.addEventListener("change", handleTaskInteraction);
taskList.addEventListener("click", handleTaskInteraction);
upcomingList.addEventListener("change", handleTaskInteraction);
document.querySelector("#open-task-dialog").addEventListener("click", () => taskDialog.showModal());
document.querySelectorAll("[data-close-dialog]").forEach(button => button.addEventListener("click", () => taskDialog.close()));
document.querySelector("#task-form").addEventListener("submit", event => {
  event.preventDefault();
  const name = document.querySelector("#task-name").value.trim();
  if (!name) return;
  state.tasks.push({ id: crypto.randomUUID(), name, time: document.querySelector("#task-time").value, note: document.querySelector("#task-note").value.trim(), done: false });
  writeStorage("nurse-buddy-tasks", state.tasks);
  event.currentTarget.reset();
  document.querySelector("#task-time").value = "22:00";
  taskDialog.close();
  renderTasks();
  showToast("任務已新增");
});

document.querySelector("#edit-shift-button").addEventListener("click", () => {
  document.querySelector("#schedule-month").value = localMonthKey();
  loadScheduleMonth();
  shiftDialog.showModal();
});
document.querySelectorAll("[data-close-shift]").forEach(button => button.addEventListener("click", () => shiftDialog.close()));
document.querySelector("#schedule-month").addEventListener("change", loadScheduleMonth);
document.querySelector("#schedule-days-input").addEventListener("input", parseScheduleDays);
document.querySelector("#schedule-calendar").addEventListener("click", event => {
  const button = event.target.closest("[data-schedule-day]");
  if (!button) return;
  const day = Number(button.dataset.scheduleDay);
  state.selectedScheduleDays.has(day) ? state.selectedScheduleDays.delete(day) : state.selectedScheduleDays.add(day);
  document.querySelector("#schedule-days-input").value = [...state.selectedScheduleDays].sort((a, b) => a - b).join(", ");
  renderScheduleCalendar();
});
document.querySelector("#shift-form").addEventListener("submit", event => {
  event.preventDefault();
  const monthKey = document.querySelector("#schedule-month").value;
  state.schedules[monthKey] = [...state.selectedScheduleDays].sort((a, b) => a - b);
  writeStorage("nurse-buddy-schedules", state.schedules);
  shiftDialog.close();
  updateShift();
  updateTomorrowReminder();
  showToast("本月班表已儲存");
});

document.querySelector("#organize-button").addEventListener("click", organizeHandover);
document.querySelector("#open-handover-guide").addEventListener("click", () => handoverGuideDialog.showModal());
document.querySelectorAll("[data-close-guide]").forEach(button => button.addEventListener("click", () => handoverGuideDialog.close()));
document.querySelector("#copy-handover-button").addEventListener("click", async () => {
  await navigator.clipboard.writeText(document.querySelector("#handover-result").textContent);
  showToast("交班草稿已複製");
});

document.querySelector("#add-bed-button").addEventListener("click", () => bedDialog.showModal());
document.querySelectorAll("[data-close-bed]").forEach(button => button.addEventListener("click", () => bedDialog.close()));
document.querySelector("#bed-form").addEventListener("submit", event => {
  event.preventDefault();
  const name = document.querySelector("#bed-name-input").value.trim();
  if (!name) return;
  if (state.beds.some(bed => bed.name.toLowerCase() === name.toLowerCase())) return showToast("這個床號已存在");
  const defaultDevices = ["ETT／Trach", "CVC", "A-line", "Foley", "NG／OG", "Chest tube", "Drain", "Infusion pumps"];
  const bed = { id: crypto.randomUUID(), name, timeline: [], devices: defaultDevices.map(device => ({ id: crypto.randomUUID(), name: device, checked: false })) };
  state.beds.push(bed);
  state.activeBedId = bed.id;
  saveBeds();
  event.currentTarget.reset();
  bedDialog.close();
  renderBeds();
  showToast("病床工作區已建立");
});
document.querySelector("#bed-tabs").addEventListener("click", event => {
  const button = event.target.closest("[data-bed-id]");
  if (!button) return;
  state.activeBedId = button.dataset.bedId;
  renderBeds();
});
document.querySelectorAll(".workspace-tab").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".workspace-tab").forEach(tab => tab.classList.toggle("is-active", tab === button));
  document.querySelectorAll("[data-workspace-panel]").forEach(panel => panel.classList.toggle("is-active", panel.dataset.workspacePanel === button.dataset.workspaceTab));
}));
document.querySelector("#add-timeline-button").addEventListener("click", () => timelineDialog.showModal());
document.querySelectorAll("[data-close-timeline]").forEach(button => button.addEventListener("click", () => timelineDialog.close()));
document.querySelector("#timeline-form").addEventListener("submit", event => {
  event.preventDefault();
  const bed = activeBed();
  if (!bed) return;
  bed.timeline.push({ id: crypto.randomUUID(), time: document.querySelector("#timeline-time").value, category: document.querySelector("#timeline-category").value, title: document.querySelector("#timeline-title").value.trim(), done: false });
  saveBeds();
  event.currentTarget.reset();
  document.querySelector("#timeline-time").value = "08:00";
  timelineDialog.close();
  renderTimeline();
});
document.querySelector("#icu-timeline").addEventListener("change", event => {
  const item = event.target.closest("[data-timeline-id]");
  const bed = activeBed();
  if (!item || !bed) return;
  const entry = bed.timeline.find(value => value.id === item.dataset.timelineId);
  entry.done = event.target.checked;
  saveBeds();
  renderTimeline();
});
document.querySelector("#device-checklist").addEventListener("change", event => {
  const row = event.target.closest("[data-device-id]");
  const bed = activeBed();
  if (!row || !bed) return;
  const device = bed.devices.find(value => value.id === row.dataset.deviceId);
  device.checked = event.target.checked;
  saveBeds();
  renderDevices();
});
document.querySelector("#add-device-button").addEventListener("click", () => {
  const bed = activeBed();
  if (!bed) return;
  const name = window.prompt("輸入管路或設備名稱（請勿輸入病患資料）");
  if (!name || !name.trim()) return;
  bed.devices.push({ id: crypto.randomUUID(), name: name.trim().slice(0, 30), checked: false });
  saveBeds();
  renderDevices();
});
document.querySelector("#clear-bed-button").addEventListener("click", () => {
  const bed = activeBed();
  if (!bed || !window.confirm(`確定清除 ${bed.name} 的本班資料？此操作無法復原。`)) return;
  bed.timeline = [];
  bed.devices.forEach(device => { device.checked = false; });
  saveBeds();
  renderBeds();
  showToast("本床資料已清除");
});

document.querySelectorAll(".calculator-tab").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".calculator-tab").forEach(tab => { tab.classList.toggle("is-active", tab === button); tab.setAttribute("aria-selected", String(tab === button)); });
  document.querySelectorAll("[data-calculator-panel]").forEach(panel => panel.classList.toggle("is-active", panel.dataset.calculatorPanel === button.dataset.calculator));
}));
["drip-volume", "drip-hours", "drip-factor"].forEach(id => document.querySelector(`#${id}`).addEventListener("input", calculateDrip));
["time-volume", "time-rate"].forEach(id => document.querySelector(`#${id}`).addEventListener("input", calculateTime));

const savedTheme = localStorage.getItem("nurse-buddy-theme");
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
document.querySelector("#theme-button").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("nurse-buddy-theme", next);
});
document.querySelector("#notification-button").addEventListener("click", async () => {
  if (!("Notification" in window)) return;
  const permission = await Notification.requestPermission();
  updateTomorrowReminder();
  if (permission === "granted") {
    localStorage.removeItem("nurse-buddy-last-reminder");
    showTomorrowNotificationOnce();
    showToast("明日班表通知已開啟");
  }
});

const today = new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric", weekday: "short" }).format(new Date());
document.querySelector("#today-label").textContent = today;
document.querySelector("#schedule-month").value = localMonthKey();
renderTasks();
calculateDrip();
calculateTime();
updateShift();
updateTomorrowReminder();
showTomorrowNotificationOnce();
setInterval(updateShift, 60000);
renderBeds();
navigate(["shift", "tasks", "icu", "handover", "calculator"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "shift");
