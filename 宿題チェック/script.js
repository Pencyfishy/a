/* Homework Command Center - 完成版（取り消し線を外した表示） */

const STORAGE_KEY = "hcc_tasks_v1";

let deleteMode = false;
let tasks = [];
let doneTasks = [];
let lastDeleted = null;
let undoTimer = null;

const menu = document.getElementById("menu");
const hamburger = document.getElementById("hamburger");
const toggleDeleteBtn = document.getElementById("toggleDelete");
const toggleDarkBtn = document.getElementById("toggleDark");
const clearAllBtn = document.getElementById("clearAll");
const exportBtn = document.getElementById("export");
const importBtn = document.getElementById("importBtn");
const importFile = document.getElementById("importFile");
const snackbar = document.getElementById("snackbar");
const snackMsg = document.getElementById("snackMsg");
const undoBtn = document.getElementById("undoBtn");
const savedAtLabel = document.getElementById("savedAt");

hamburger.addEventListener("click", ()=> menu.classList.toggle("hidden"));
toggleDeleteBtn.addEventListener("click", toggleDeleteMode);
toggleDarkBtn.addEventListener("click", toggleDarkMode);
clearAllBtn.addEventListener("click", ()=> { if(confirm("未完了を全削除しますか？")) { tasks=[]; save(); render(); }});
exportBtn.addEventListener("click", exportJSON);
importBtn.addEventListener("click", ()=> importFile.click());
importFile.addEventListener("change", handleImportFile);

document.getElementById("addBtn").addEventListener("click", addTaskFromForm);
undoBtn.addEventListener("click", handleUndo);

function easeInOut(t){ return t*t*(3-2*t); }

function calcDangerPercent(deadlineISO, amount){
  const now = new Date();
  const diffMs = new Date(deadlineISO) - now;
  const diffHours = diffMs / (1000*60*60);

  if (diffHours <= 24) return 100;

  const points = [
    { h: 14*24, v: 0 },
    { h: 7*24,  v: 20 },
    { h: 3*24,  v: 80 },
    { h: 24,    v: 100 }
  ];

  for (let i=0;i<points.length-1;i++){
    const p1 = points[i], p2 = points[i+1];
    if (diffHours <= p1.h && diffHours >= p2.h){
      let t = (diffHours - p2.h) / (p1.h - p2.h);
      t = Math.max(0, Math.min(1, t));
      const smooth = easeInOut(t);
      let danger = p1.v + (p2.v - p1.v) * smooth;
      if (diffHours > 24){
        if (amount==1) danger -= 5;
        if (amount==3) danger += 5;
      }
      return Math.max(0, Math.min(100, Math.round(danger)));
    }
  }
  return 0;
}

function dangerClass(p){
  if (p < 20) return "lv1";
  if (p < 40) return "lv2";
  if (p < 60) return "lv3";
  if (p < 80) return "lv4";
  return "lv5";
}

function addTaskFromForm(){
  const title = document.getElementById("title").value.trim();
  const date = document.getElementById("deadlineDate").value;
  const time = document.getElementById("deadlineTime").value;
  const amount = Number(document.getElementById("amount").value);
  const tagsRaw = document.getElementById("tags").value.trim();
  const memo = document.getElementById("memo").value.trim();

  if (!title || !date){ alert("課題名と締切の日付を入力してください"); return; }

  const timePart = time ? time : "00:00";
  const localDateTime = `${date}T${timePart}`;
  const deadlineDateObj = new Date(localDateTime);
  if (isNaN(deadlineDateObj)) { alert("締切の日付/時刻が不正です"); return; }
  const deadlineISO = deadlineDateObj.toISOString();

  const tags = tagsRaw ? tagsRaw.split(",").map(s=>s.trim()).filter(Boolean) : [];

  const task = {
    id: Date.now() + Math.random().toString(36).slice(2,8),
    title, deadline: deadlineISO, amount, tags, memo, createdAt: new Date().toISOString()
  };

  tasks.push(task);
  save();
  clearForm();
  render();
}

function clearForm(){
  document.getElementById("title").value = "";
  document.getElementById("deadlineDate").value = "";
  document.getElementById("deadlineTime").value = "";
  document.getElementById("tags").value = "";
  document.getElementById("memo").value = "";
  document.getElementById("amount").value = "2";
}

function render(){
  const taskList = document.getElementById("taskList");
  const doneList = document.getElementById("doneList");
  taskList.innerHTML = "";
  doneList.innerHTML = "";

  tasks.forEach((t, idx)=>{
    const danger = calcDangerPercent(t.deadline, t.amount);
    const lv = dangerClass(danger);
    const tr = document.createElement("tr");
    tr.setAttribute("draggable", "true");
    tr.dataset.id = t.id;

    tr.innerHTML = `
      <td style="text-align:left">
        <div style="font-weight:600">${escapeHtml(t.title)}</div>
        <div style="font-size:12px;color:#6b7280">${escapeHtml(t.memo || "")}</div>
      </td>
      <td>${formatDate(t.deadline)}</td>
      <td>${["少ない","普通","多い"][t.amount-1]}</td>
      <td>${t.tags.map(tag=>`<span class="tag">${escapeHtml(tag)}</span>`).join(" ")}</td>
      <td>
        <div class="danger-cell ${lv}">${danger}%</div>
        <div class="danger-bar"><div class="danger-fill" style="width:${danger}%;"></div></div>
      </td>
      <td>
        <button class="small-btn" onclick="finishTask('${t.id}')">完了</button>
        ${deleteMode ? `<button class="small-btn danger" onclick="deleteTask('${t.id}')">削除</button>` : ""}
      </td>
    `;
    addDragHandlers(tr);
    taskList.appendChild(tr);
  });

  doneTasks.forEach((t, idx)=>{
    const danger = calcDangerPercent(t.deadline, t.amount);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="text-align:left">
        <div class="done-title">${escapeHtml(t.title)}</div>
        <div style="font-size:12px;color:#6b7280">${escapeHtml(t.memo || "")}</div>
      </td>
      <td>${formatDate(t.deadline)}</td>
      <td>${["少ない","普通","多い"][t.amount-1]}</td>
      <td>${t.tags.map(tag=>`<span class="tag">${escapeHtml(tag)}</span>`).join(" ")}</td>
      <td><div class="danger-cell ${dangerClass(danger)}">${danger}%</div></td>
      <td><button class="small-btn ghost" onclick="restoreTask('${t.id}')">戻す</button></td>
    `;
    doneList.appendChild(tr);
  });

  updateSavedAtLabel();
}

function finishTask(id){
  const i = tasks.findIndex(x=>x.id===id);
  if (i<0) return;
  doneTasks.push(tasks[i]);
  tasks.splice(i,1);
  save();
  render();
}
function restoreTask(id){
  const i = doneTasks.findIndex(x=>x.id===id);
  if (i<0) return;
  tasks.push(doneTasks[i]);
  doneTasks.splice(i,1);
  save();
  render();
}
function deleteTask(id){
  const i = tasks.findIndex(x=>x.id===id);
  if (i<0) return;
  lastDeleted = { item: tasks[i], from: 'tasks', index: i };
  tasks.splice(i,1);
  save();
  render();
  showSnackbar(`「${lastDeleted.item.title}」を削除しました`);
}
function handleUndo(){
  if (!lastDeleted) return;
  if (lastDeleted.from === 'tasks'){
    tasks.splice(lastDeleted.index, 0, lastDeleted.item);
  } else if (lastDeleted.from === 'done'){
    doneTasks.splice(lastDeleted.index, 0, lastDeleted.item);
  }
  lastDeleted = null;
  hideSnackbar();
  save();
  render();
}
function showSnackbar(msg){
  snackMsg.textContent = msg;
  snackbar.classList.remove("hidden");
  if (undoTimer) clearTimeout(undoTimer);
  undoTimer = setTimeout(()=> {
    lastDeleted = null;
    hideSnackbar();
  }, 5000);
}
function hideSnackbar(){
  snackbar.classList.add("hidden");
  if (undoTimer) { clearTimeout(undoTimer); undoTimer = null; }
}

function toggleDeleteMode(){
  deleteMode = !deleteMode;
  toggleDeleteBtn.textContent = `削除モード: ${deleteMode ? "ON" : "OFF"}`;
  render();
}

function toggleDarkMode(){
  const root = document.documentElement;
  const isDark = root.getAttribute("data-theme") === "dark";
  if (isDark) {
    root.removeAttribute("data-theme");
    toggleDarkBtn.textContent = "ダークモード: OFF";
  } else {
    root.setAttribute("data-theme","dark");
    toggleDarkBtn.textContent = "ダークモード: ON";
  }
}

function addDragHandlers(tr){
  tr.addEventListener('dragstart', (e)=>{
    tr.classList.add('dragging');
    e.dataTransfer.setData('text/plain', tr.dataset.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  tr.addEventListener('dragend', ()=> tr.classList.remove('dragging'));

  tr.addEventListener('dragover', (e)=>{
    e.preventDefault();
    const tbody = tr.parentElement;
    const dragging = tbody.querySelector('tr.dragging');
    if (!dragging || dragging === tr) return;
    const rect = tr.getBoundingClientRect();
    const midY = rect.top + rect.height/2;
    if (e.clientY < midY) {
      tbody.insertBefore(dragging, tr);
    } else {
      tbody.insertBefore(dragging, tr.nextSibling);
    }
  });

  tr.addEventListener('drop', (e)=>{
    e.preventDefault();
    const tbody = tr.parentElement;
    const ids = Array.from(tbody.querySelectorAll('tr')).map(r=>r.dataset.id);
    reorderTasksByIds(ids);
    save();
    render();
  });
}

function reorderTasksByIds(ids){
  const map = tasks.reduce((acc,t)=>{ acc[t.id]=t; return acc; }, {});
  tasks = ids.map(id => map[id]).filter(Boolean);
}

function save(){
  const payload = { tasks, doneTasks, savedAt: new Date().toISOString() };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    localStorage.setItem(STORAGE_KEY + "_savedAt", new Date().toISOString());
    updateSavedAtLabel();
  } catch(e) {
    console.error("save error", e);
  }
}
function load(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    tasks = obj.tasks || [];
    doneTasks = obj.doneTasks || [];
  }catch(e){ console.error("load error", e); }
}
function exportJSON(){
  const data = JSON.stringify({ tasks, doneTasks }, null, 2);
  const blob = new Blob([data], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "hcc_export.json"; a.click();
  URL.revokeObjectURL(url);
}
function handleImportFile(e){
  const f = e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = ()=> {
    try{
      const obj = JSON.parse(reader.result);
      if (Array.isArray(obj.tasks)) tasks = obj.tasks;
      if (Array.isArray(obj.doneTasks)) doneTasks = obj.doneTasks;
      save(); render();
      alert("インポート完了");
    }catch(err){ alert("インポートに失敗しました"); }
  };
  reader.readAsText(f);
}

function updateSavedAtLabel(){
  const raw = localStorage.getItem(STORAGE_KEY + "_savedAt");
  if (!raw) { savedAtLabel.textContent = "最後の保存: —"; return; }
  const d = new Date(raw);
  savedAtLabel.textContent = `最後の保存: ${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatDate(iso){
  try{
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }catch(e){ return iso; }
}
function pad(n){ return String(n).padStart(2,"0"); }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

window.addEventListener('beforeunload', () => { save(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
setInterval(()=> save(), 5000);

if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().then(granted => {
    console.log('Storage persist granted:', granted);
  });
}

load();
render();
