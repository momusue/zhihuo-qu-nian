/* ==========================================================================
   sketch.js  ——  《稚火驱年》V3 · 俯视角地图版（类似 Undertale）
   --------------------------------------------------------------------------
   V3 改动重点：
   1. 主角可以上下左右自由走动，不再是只能左右跑的横版
   2. 每张地图是一个完整房间，四面墙上有发光的门，走到门上自动切隔壁房间
   3. 房间按真实方位连接：上=父母卧室，左=兄妹卧室，右=厨房，下=客厅……
   4. 场景改成「俯视」画法（从上往下看房间），家具都是俯视形状
   5. 打怪、同伴跟随、BOSS 全部用平面坐标，能上下追着跑

   ★ 三种模式：
     "intro"    开场动画（点击任意处直接进游戏）
     "platform" 俯视角探索
     "gal"      Galgame 对话页
     "end"      结局
   ========================================================================== */

/* ============================ 0. 基础常量 ============================ */
const W = 960;
const H = 540;

// 房间可行走区域（四面墙以内）
const ROOM = { x0: 90, y0: 155, x1: 870, y1: 470 };

// 结局画面停留几秒后，自动重播开场动画（0 = 不自动，只能按 R / 点击）
const END_AUTO_REPLAY = 8;

// 人物配色 / 立绘站位
const CHARS = {
  "小墨": { c: [198, 62, 56],  side: "left"  },
  "小羽": { c: [236, 128, 150], side: "right" },
  "大黄": { c: [212, 172, 92], side: "right" },
  "奶奶": { c: [132, 158, 206], side: "right" },
  "父亲": { c: [104, 130, 176], side: "right" },
  "年兽": { c: [76, 54, 84],   side: "right" },
  "门神": { c: [226, 186, 72], side: "right" }
};

/* ============================ 1. 全局状态 ============================ */
let gameState = "intro";

let introStage = 0, introLine = 0, introChar = 0, introWait = 0;

/* ---------- 主菜单 ---------- */
let menuPanel = "main";          // main / story / help / ach / exit
let bgmVol = 0.6;                // BGM 音量 0~1
let ach = {};                    // 成就解锁标记
let menuBtns = [];               // 当前画面按钮热区 {x,y,w,h,act,label}

let player, xiaoyu, dahuang;
let dahuangUnlocked = false;

let items = [];
let currentRoom = "bedroom";
let done = {}, cleared = {}, spawned = {};
let unlocked = { yard: false, road: false };
let eggDone = false;

let monsters = [];
let boss = null;
let shots = [];
let attackCd = 0, attackFx = 0;
let invul = 0, shake = 0;

/* ---------- 实时战斗辅助（元气骑士式） ---------- */
let dash = { t: 0, cd: 0, dx: 0, dy: 1 };       // 翻滚：剩余帧 / 冷却 / 方向
let afterimages = [];                          // 翻滚残影
let equip = { weapon: "桃木剑" };               // 武器槽（默认桃木剑）
let sisterBag = { jiaozi: 0, tanggua: 0 };     // 妹妹药囊：主角不能主动吃
let bagOpen = false;                            // C 键背包是否打开
let healCd = 0, healAnim = 0;                   // 妹妹治疗冷却 / 抬手动画帧
let courage = 0;                                // 胆气（预留破防资源）

/* ---------- 音频（原生 Audio，本地 file:// 可播；测试环境无 Audio 自动兜底） ---------- */
let AUD = null;                                 // { festival, battle, firework, win, current }
let audioUnlocked = false;

// 道具定义表：kind = weapon 攻击道具 / heal 治疗 / material 材料 / decor 装饰
// id 与 items 里的中文字符串保持一致，老代码的 indexOf 判断一行不动
const ITEM_DEF = {
  "桃木剑":     { kind: "weapon",  form: "sword",  name: "桃木剑" },
  "饺子":       { kind: "heal",    form: null,     name: "饺子" },
  "糖瓜":       { kind: "heal",    form: null,     name: "糖瓜" },
  "守岁红烛":   { kind: "weapon",  form: "candle", name: "守岁红烛" },
  "成品爆竹":   { kind: "weapon",  form: "bomb",   name: "成品爆竹" },
  "剪纸窗花":   { kind: "weapon",  form: "blade",  name: "剪纸窗花" },
  "门神福贴":   { kind: "weapon",  form: "seal",   name: "门神福贴" },
  "鞭炮原料":   { kind: "material", form: null,    name: "鞭炮原料" },
  "喜羊羊窗花": { kind: "decor",    form: null,    name: "喜羊羊窗花" }
};

let toast = "", toastT = 0;
let doorLock = false, lockedTip = null;

let gal = null;
let snow = [];

let endT = 0;          // 结局画面停留了多少帧（用来做自动重播开场动画）

// 开战横幅过场（宝可梦式遭遇开场）：battle = { type:"monster"|"boss", t:帧 }
let battle = null;
let battled = {};      // 每个房间是否已经播过开战横幅，避免重复播放
let IMG_P = {};        // GAL 对话立绘缓存：IMG_P["小墨"]
let IMG_A = {};       // 角色动作帧缓存：IMG_A["小墨_行走"]
let IMG_BG = {};      // 房间背景图缓存：IMG_BG[房间id]
let IMG_INTRO = {};   // 开场插画缓存：IMG_INTRO[art标识]
let IMG_ITEM = {};    // 道具图标缓存：IMG_ITEM[道具名]
let IMG_BOSS = {};    // 年兽姿态缓存：IMG_BOSS["待机"/"攻击"/"受击"]
let IMG_MON = {};     // 小怪形象缓存：IMG_MON["祟"]
let IMG_NPC = {};     // 地图 NPC 全身像缓存：IMG_NPC["父亲"/"奶奶"/"大黄_趴"]

/* ============================ 2. 地图数据（俯视房间） ============================ */
// dir: 门在哪面墙 up/down/left/right；to: 隔壁房间；need: 需要的解锁标记
function makeRooms() {
  return {
    bedroom: {
      name: "兄妹卧室",
      exits: [ { dir: "right", to: "hallway", label: "→ 过道", cx: 765, cy: 380 } ],
      items: [ { name: "剪纸窗花", x: 690, y: 370, dialog: "item_chuanghua" } ],
      npcs: [],
      monsterCount: 0,
      enterDialog: "bedroom_open"
    },
    parents: {
      name: "父母卧室",
      exits: [ { dir: "down", to: "hallway", label: "↓ 走道", cx: 400, cy: 452 } ],
      items: [ { name: "守岁红烛", x: 610, y: 335, dialog: "item_redcandle" } ],
      npcs: [],
      monsterCount: 0,
      enterDialog: "parents_room"
    },
    kitchen: {
      name: "厨房",
      exits: [ { dir: "left", to: "hallway", label: "← 过道", cx: 70, cy: 245 } ],
      items: [
        { name: "饺子",     x: 470, y: 315, dialog: "item_jiaozi" },
        { name: "鞭炮原料", x: 795, y: 415, dialog: "item_paper_raw" }
      ],
      npcs: [ { name: "奶奶", x: 655, y: 390, dialog: "granny" } ],
      monsterCount: 0,
      enterDialog: null
    },
    hallway: {
      name: "过道",
      exits: [
        { dir: "up",    to: "parents", label: "↑ 父母卧室", cx: 460, cy: 105 },
        { dir: "left",  to: "bedroom", label: "← 兄妹卧室", cx: 60,  cy: 250 },
        { dir: "right", to: "kitchen", label: "→ 厨房",     cx: 900, cy: 250 },
        { dir: "down",  to: "living",  label: "↓ 客厅",     cx: 480, cy: 480 }
      ],
      items: [],
      npcs: [],
      monsterCount: 3,
      enterDialog: null,
      clearDialog: "hallway_clear"
    },
    living: {
      name: "客厅（堂屋）",
      exits: [
        { dir: "up",   to: "hallway", label: "↑ 过道", cx: 480, cy: 110 },
        { dir: "down", to: "yard", label: "↓ 院子", need: "yard", cx: 490, cy: 470 }
      ],
      items: [],
      npcs: [ { name: "父亲", x: 700, y: 240, dialog: "living_clear", needCleared: true } ],
      monsterCount: 4,
      enterDialog: "living_enter"
    },
    yard: {
      name: "院子",
      exits: [
        { dir: "up",    to: "living",   label: "↑ 客厅", cx: 440, cy: 160 },
        { dir: "left",  to: "Lstorage", label: "← 左仓库", cx: 110, cy: 270 },
        { dir: "right", to: "Rstorage", label: "→ 右仓库", cx: 790, cy: 190 },
        { dir: "down",  to: "road",     label: "↓ 村路", need: "road", cx: 585, cy: 452 }
      ],
      items: [],
      npcs: [
        { name: "狗屋·大黄", x: 315, y: 310, dialog: "dog_unlock", hideIfDahuang: true },
        { name: "大黄的狗盆", x: 245, y: 300, act: "bowl" }
      ],
      monsterCount: 4,
      enterDialog: null,
      clearDialog: "yard_clear"
    },
    Lstorage: {
      name: "左仓库",
      exits: [ { dir: "right", to: "yard", label: "→ 院子", cx: 790, cy: 305 } ],
      items: [ { name: "成品爆竹", x: 460, y: 320, dialog: "item_firecracker" } ],
      npcs: [],
      monsterCount: 0,
      enterDialog: null
    },
    Rstorage: {
      name: "右仓库",
      exits: [ { dir: "left", to: "yard", label: "← 院子", cx: 80, cy: 230 } ],
      items: [ { name: "喜羊羊窗花", x: 420, y: 300, dialog: "item_xiaohua" } ],
      npcs: [],
      monsterCount: 0,
      enterDialog: null
    },
    road: {
      name: "村路",
      exits: [ { dir: "up", to: "yard", label: "↑ 院子", cx: 440, cy: 80 } ],
      items: [],
      npcs: [],
      monsterCount: 0,
      enterDialog: "boss_intro"
    }
  };
}
let ROOMS = makeRooms();

/* ============================ 3. p5 生命周期 ============================ */
function loadAssets() {
  // 用原生 Image 加载（p5 的 loadImage 在本地 file:// 下偶发失败），异步到达后自动显示
  const load = (path) => { const im = new Image(); im.src = path; return im; };

  // —— 第一波（立即请求）：开场五幕 + 主菜单 + 结局插画 + 对话立绘 ——
  //    这些是玩家第一眼 / 进对话时就要看到的画面，先占住下载队列，
  //    避免被后面的动作帧、房间背景图挤到后面（线上带宽有限时尤其重要）。
  const INTRO_ARTS = ["sea", "village", "time", "house", "title", "menu", "end"];
  for (const a of INTRO_ARTS) {
    IMG_INTRO[a] = load("assets/intro/" + a + ".png");
  }
  const PORTRAIT_FILE = { "小墨": "xiaomo", "小羽": "xiaoyu", "父亲": "father", "母亲": "mother", "奶奶": "grandma", "年兽": "nian", "门神": "menshen" };
  for (const n in PORTRAIT_FILE) {
    IMG_P[n] = load("assets/portrait/" + PORTRAIT_FILE[n] + ".png");
  }
  // 大黄没有单独的对话立绘，复用动作里的站立坐姿图
  IMG_P["大黄"] = load("assets/action/dahuang_stand.png");

  // —— 第二波（延后 1 秒再请求）：进游戏后才用得到的动作帧 / 房间背景 / 道具 / BOSS / 小怪 / NPC ——
  //    先让首屏图把带宽吃掉，这些素材等玩家真正进入玩法场景前再陆续下载，本地打开是秒开，不受影响。
  const loadWaveB = () => {
    const ACTOR_FILE = { "小墨": "xiaomo", "小羽": "xiaoyu", "大黄": "dahuang" };
    const ACT_STATE = { "站立": "stand", "行走": "walk", "攻击": "attack" };
    for (const n in ACTOR_FILE) {
      for (const s in ACT_STATE) {
        IMG_A[n + "_" + s] = load("assets/action/" + ACTOR_FILE[n] + "_" + ACT_STATE[s] + ".png");
      }
    }
    const BG_ROOMS = ["bedroom", "parents", "kitchen", "hallway", "living", "yard", "Lstorage", "Rstorage", "road"];
    for (const id of BG_ROOMS) {
      IMG_BG[id] = load("assets/bg/" + id + ".png");
    }
    const ITEM_FILE = {
      "剪纸窗花": "chuanghua", "守岁红烛": "redcandle", "饺子": "jiaozi",
      "鞭炮原料": "paperraw", "成品爆竹": "firecracker", "喜羊羊窗花": "xiaohua",
      "门神福贴": "futie", "狗盆彩蛋": "bowl"
    };
    for (const n in ITEM_FILE) {
      IMG_ITEM[n] = load("assets/items/" + ITEM_FILE[n] + ".png");
    }
    IMG_BOSS["待机"] = IMG_P["年兽"];
    IMG_BOSS["攻击"] = load("assets/boss/attack.png");
    IMG_BOSS["受击"] = load("assets/boss/hurt.png");
    IMG_MON["祟"] = load("assets/monster/chong.png");
    const NPC_FILE = { "父亲": "father", "奶奶": "grandma", "大黄_趴": "dog_lying" };
    for (const n in NPC_FILE) {
      IMG_NPC[n] = load("assets/npc/" + NPC_FILE[n] + ".png");
    }
  };
  if (typeof setTimeout === "function") {
    setTimeout(loadWaveB, 1000);
  } else {
    loadWaveB();
  }
}

/* ============================ 音频管理 ============================ */
function audioInit() {
  if (AUD || typeof Audio === "undefined") return;
  const mk = (src, loop, vol) => { const a = new Audio(src); a.loop = !!loop; a.volume = vol; a.preload = "metadata"; return a; };
  AUD = {
    intro:    mk("assets/audio/bgm_intro.wav", true, 1),      // 开场动画音乐《山河在苏醒》
    festival: mk("assets/audio/bgm_festival.wav", true, 1),
    battle:   mk("assets/audio/bgm_battle.wav", true, 1),
    firework: mk("assets/audio/sfx_firework.mp3", false, 0.8),
    win:      mk("assets/audio/sfx_win.ogg", false, 0.9),
    current: null
  };
  // 开场音乐文件缺失时标记出来，避免点击一直卡在「开启声音」
  AUD.intro.addEventListener("error", () => { introBgmBroken = true; });
  setBgmVol(bgmVol);
}

/* ---------- 开场动画音乐 ----------
   开场是页面刚打开就自动播的，浏览器会拦截自动播放：
   被拦下就先记一笔，等玩家第一次点击 / 按键再补播（那一次点击不跳过动画）。 */
let introBgmStarted = false;   // 开场音乐是否已经真的响起来了
let introBgmBroken = false;    // 音乐文件加载失败（此时允许直接点击跳过）
let introBgmTries = 0;         // 补播次数，防止异常时永远点不掉

function tryIntroBgm() {
  audioInit();
  if (!AUD || gameState !== "intro") return;
  AUD.festival.pause();
  AUD.battle.pause();
  AUD.current = "intro";
  introBgmTries++;
  try {
    AUD.intro.volume = bgmVol * 0.65;
    const p = AUD.intro.play();
    if (p && p.then) {
      p.then(() => { introBgmStarted = true; }).catch(() => { introBgmStarted = false; });
    } else {
      introBgmStarted = true;
    }
  } catch (e) { introBgmStarted = false; }
}

// 浏览器要求首次手势后才能出声；在点击 / 按键时调用一次
function audioUnlock() {
  if (audioUnlocked) return;
  audioInit();
  if (!AUD) return;
  audioUnlocked = true;
  // 开场音乐由 mousePressed / keyPressed 在 intro 态单独补播，这里只处理节日氛围曲
  if (gameState !== "intro") setBgm("festival");
}

// 切换循环 BGM：intro 开场 / festival 节日氛围 / battle 战斗 / null 静音
function setBgm(kind) {
  if (!AUD) return;
  if (AUD.current === kind) return;
  AUD.current = kind;
  try {
    AUD.intro.pause();
    AUD.festival.pause();
    AUD.battle.pause();
    const a = kind === "battle" ? AUD.battle
            : kind === "festival" ? AUD.festival
            : kind === "intro" ? AUD.intro : null;
    if (a) { a.currentTime = 0; const p = a.play(); if (p && p.catch) p.catch(() => {}); }
  } catch (e) {}
}

/* ---------- 角色语音（旁白不配音；按 对话id_行号 取文件，缺文件静默） ---------- */
let voiceCur = null;          // 当前正在播的语音 Audio
const VOICE_AUD = {};          // 已加载的语音缓存：key -> Audio

function voiceKey(id, li) { return id + "_" + li; }

function playVoice(id, li, who) {
  if (who === "旁白") return;            // 旁白全程不配音
  if (typeof Audio === "undefined") return;
  const key = voiceKey(id, li);
  if (voiceCur) { try { voiceCur.pause(); } catch (e) {} voiceCur = null; }
  let a = VOICE_AUD[key];
  if (!a) {
    a = new Audio("assets/audio/vo_" + id + "_" + li + ".wav");
    a.volume = 0.9;
    a.preload = "none";
    a.addEventListener("error", () => { a._missing = true; });
    VOICE_AUD[key] = a;
  }
  if (a._missing) return;
  try { a.currentTime = 0; const p = a.play(); if (p && p.catch) p.catch(() => {}); voiceCur = a; } catch (e) {}
}

function stopVoice() {
  if (voiceCur) { try { voiceCur.pause(); } catch (e) {} voiceCur = null; }
}

// 一次性音效：firework / win
function playSfx(name) {
  if (!AUD) return;
  try {
    const a = AUD[name];
    if (!a) return;
    a.currentTime = 0;
    const p = a.play(); if (p && p.catch) p.catch(() => {});
  } catch (e) {}
}

// 调节 BGM 音量（0~1），同步到正在循环的两条 BGM
function setBgmVol(v) {
  bgmVol = Math.max(0, Math.min(1, v));
  if (!AUD) return;
  AUD.intro.volume = bgmVol * 0.65;
  AUD.festival.volume = bgmVol * 0.6;
  AUD.battle.volume = bgmVol * 0.85;
}

function setup() {
  const cnv = createCanvas(W, H);
  // 把画布放进页面里的居中舞台（#stage），这样缩放后始终居中，不会贴在左上角
  if (cnv && cnv.parent && typeof document !== "undefined") cnv.parent("stage");
  // 画布按 2 倍密度渲染，再等比缩放到窗口，放大后字和线仍然清楚
  if (typeof window !== "undefined" && typeof pixelDensity === "function") pixelDensity(2);
  textFont("Microsoft YaHei");
  fitCanvas();
  loadAssets();
  initSnow();
  initIntro();
  // 开场动画音乐：能自动播就自动播，被浏览器拦下则等第一次点击 / 按键补播
  tryIntroBgm();
}

/* 让 960×540 的画面等比铺满整个浏览器窗口（只改显示尺寸，游戏内坐标一律不变） */
function fitCanvas() {
  if (typeof document === "undefined") return;      // Node 测试环境没有 DOM，直接跳过
  const c = document.querySelector("canvas");
  if (!c) return;
  const vw = window.innerWidth, vh = window.innerHeight;
  const scale = Math.min(vw / W, vh / H);           // 取较小的那个倍数，保证画面完整不被裁
  c.style.width  = Math.floor(W * scale) + "px";
  c.style.height = Math.floor(H * scale) + "px";
  c.style.borderRadius = "0";                       // 铺满时不要圆角
}

/* 窗口大小变了（含进出全屏）就重新等比铺一次 */
function windowResized() { fitCanvas(); }

function draw() {
  if (shake > 0) shake -= 1;

  if (gameState === "intro")      drawIntro();
  else if (gameState === "menu")  drawMenu();
  else if (gameState === "gal")   drawGal();
  else if (gameState === "end")   drawEnd();
  else if (gameState === "battle") drawBattle();
  else                            drawPlatform();
}

/* ============================ 4. 开场动画 ============================ */
function initIntro() { introStage = 0; introLine = 0; introChar = 0; introWait = 0; }

function drawIntro() {
  const stage = INTRO_STAGES[introStage];
  const lineText = stage.lines[introLine] || "";

  drawIntroArt(stage.art);

  if (introChar < lineText.length) {
    introChar += 0.5;
  } else {
    introWait++;
    if (introWait > 75) {
      introWait = 0; introChar = 0; introLine++;
      if (introLine >= stage.lines.length) {
        introLine = 0; introStage++;
        if (introStage >= INTRO_STAGES.length) { showMenu(); return; }
      }
    }
  }

  if (stage.art === "title") {
    drawTitleCard(lineText.slice(0, Math.floor(introChar)));
  } else {
    const shown = lineText.slice(0, Math.floor(introChar));
    push();
    textAlign(CENTER, CENTER); textSize(26); textStyle(BOLD);
    // 底部半透明字幕条，字幕统一压在画面下方
    noStroke(); fill(0, 0, 0, 235); rect(0, H - 150, W, 120);
    fill(255, 255, 255);   // 画完条后要重新把填充切回白色，再写字幕
    const lines = wrapText(shown, 720);
    let y = H - 112;
    for (const ln of lines) { text(ln, W / 2, y); y += 38; }
    pop();
  }

  push();
  textAlign(CENTER, TOP); textSize(14);
  fill(255, 255, 255, 120 + 60 * sin(frameCount * 0.06));
  text(introBgmStarted || introBgmBroken ? "点击画面任意处 → 直接进入游戏"
                                          : "点击画面任意处 → 开启开场音乐", W / 2, 24);
  pop();

  drawSnow();
}

function drawIntroArt(art) {
  // 有开场插画就铺满；没加载好再走代码占位画法
  const introImg = IMG_INTRO[art];
  if (introImg && drawImg(introImg, 0, 0, W, H)) {
    // 压一层半透明暗幕，保证上方白字可读
    noStroke(); fill(6, 6, 12, 90); rect(0, 0, W, H);
    return;
  }
  background(10, 10, 18);

  if (art === "sea") {
    noStroke(); fill(28, 30, 48); rect(0, 0, W, H * 0.55);
    fill(232, 226, 200, 200); ellipse(760, 110, 90, 90);
    fill(16, 22, 40); rect(0, H * 0.55, W, H * 0.45);
    fill(8, 8, 14, 200); ellipse(430, 330, 320, 210);
    fill(190, 60, 60, 120); ellipse(370, 310, 16, 10); ellipse(490, 310, 16, 10);
    fill(30, 26, 40, 120);
    for (let i = 0; i < 6; i++) ellipse(200 + i * 110, 400 + sin(i) * 20, 220, 90);
  }

  if (art === "village") {
    noStroke(); fill(20, 24, 44); rect(0, 0, W, H);
    fill(228, 226, 235, 190); ellipse(180, 100, 80, 80);
    fill(120, 128, 150); rect(0, 380, W, H - 380);
    for (let i = 0; i < 5; i++) {
      const x = 80 + i * 190;
      fill(46, 40, 46); rect(x, 300, 140, 90);
      fill(30, 26, 34); triangle(x - 12, 300, x + 152, 300, x + 70, 250);
      fill(250, 190, 90, 200); rect(x + 40, 330, 40, 40);
      fill(200, 50, 46); ellipse(x + 20, 268, 22, 26);
    }
    for (let i = 0; i < 3; i++) {
      const x = 300 + i * 220;
      fill(180, 90, 50, 200); rect(x, 400, 16, 30);
      fill(255, 170, 60, 220); triangle(x - 6, 402, x + 22, 402, x + 8, 372);
    }
  }

  if (art === "time") {
    for (let i = 0; i < H; i++) {
      const t = i / H;
      stroke(lerpColor(color(26, 30, 50), color(70, 52, 44), t));
      line(0, i, W, i);
    }
    noStroke();
    for (let i = 0; i < 4; i++) {
      const x = 130 + i * 220;
      fill(56, 44, 46); rect(x, 300, 150, 100);
      fill(200, 56, 48); rect(x + 20, 250, 18, 60);
      fill(200, 56, 48); rect(x + 110, 250, 18, 60);
      fill(250, 190, 90, 200); rect(x + 60, 340, 34, 34);
    }
  }

  if (art === "house") {
    noStroke(); fill(18, 22, 40); rect(0, 0, W, H);
    fill(210, 218, 232); rect(0, 400, W, H - 400);
    fill(44, 38, 46); rect(300, 260, 360, 150);
    fill(28, 24, 32); triangle(280, 262, 680, 262, 480, 180);
    fill(250, 200, 110, 220); rect(360, 300, 120, 90);
    fill(250, 200, 110, 220); rect(560, 300, 100, 90);
    fill(60, 40, 40, 220); ellipse(400, 400, 30, 46); ellipse(660, 400, 28, 44);
    fill(60, 40, 40, 220); ellipse(490, 420, 34, 20);
    fill(200, 50, 46); ellipse(330, 250, 26, 30); ellipse(630, 250, 26, 30);
  }
}

function drawTitleCard(shown) {
  background(6, 6, 10);
  push();
  textAlign(CENTER, CENTER);
  fill(180, 40, 40, 40); ellipse(W / 2, 200, 520, 220);
  textSize(64); fill(235, 220, 200); textStyle(BOLD);
  text("稚火驱年", W / 2, 200);
  textSize(18); textStyle(NORMAL); fill(200, 190, 180);
  text("一纸窗花，一响爆竹，以稚子真心，守岁岁平安", W / 2, 280);
  textSize(22); fill(230, 210, 190);
  text(shown, W / 2, 380);
  pop();
}

/* ============================ 5. 开局 / 重开 ============================ */
function startGame() {
  ROOMS = makeRooms();
  items = [];
  done = {}; cleared = {}; spawned = {};
  unlocked = { yard: false, road: false };
  eggDone = false;
  dahuangUnlocked = false;
  monsters = []; shots = []; boss = null;
  attackCd = 0; invul = 0; shake = 0;
  // 实时战斗状态复位
  dash = { t: 0, cd: 0, dx: 0, dy: 1 };
  afterimages = [];
  equip = { weapon: "桃木剑" };
  sisterBag = { jiaozi: 0, tanggua: 0 };
  bagOpen = false; healCd = 0; healAnim = 0; courage = 0;
  toast = ""; toastT = 0; doorLock = false; lockedTip = null;
  endT = 0;
  battle = null; battled = {};

  player  = { x: 480, y: 300, r: 17, hp: 100, maxHp: 100, fx: 0, fy: 1, moving: false };
  xiaoyu  = { x: 430, y: 320, r: 15, atkCd: 0 };
  dahuang = { x: 380, y: 330, r: 15, atkCd: 0 };

  currentRoom = "bedroom";
  gameState = "platform";
  ach.home = true;
  audioUnlock();
  setBgm("festival");
  openGal("bedroom_open");
}

/* ============================ 6. 俯视角模式 ============================ */
function drawPlatform() {
  push();
  if (shake > 0) translate(random(-shake, shake) * 0.5, random(-shake, shake) * 0.5);

  drawRoomBg(currentRoom);
  drawDoors(currentRoom);
  drawRoomObjects(currentRoom);
  drawMonsters();
  drawBoss();
  drawShots();
  drawCompanions();
  drawAfterimages();
  drawPlayer();
  updatePlatform();
  drawSnow();

  pop();

  drawHUD();
  drawBagPanel();
  drawToast();
  drawInteractHint();
}

function updatePlatform() {
  if (attackCd > 0) attackCd--;
  if (attackFx > 0) attackFx--;
  if (invul > 0) invul--;
  if (toastT > 0) toastT--;
  if (dash.cd > 0) dash.cd--;
  if (healCd > 0) healCd--;

  // 背包打开：世界冻结，只跑面板逻辑，敌人/弹幕/计时都停
  if (bagOpen) return;

  // BGM 切换：有祟物或年兽在就进战斗曲，否则回节日氛围
  setBgm((monsters.length > 0 || boss) ? "battle" : "festival");

  // 本房间第一次出现祟物时，先播宝可梦式开战横幅，再回到可操作的探索
  if (monsters.length > 0 && !battled[currentRoom]) {
    battled[currentRoom] = true;
    startBattleIntro("monster");
    return;
  }

  /* ---------- 主角移动：翻滚优先于走路 ---------- */
  let mx = 0, my = 0;
  if (dash.t > 0) {
    dash.t--;
    player.x += dash.dx * 5.4;
    player.y += dash.dy * 5.4;
    player.moving = true;
    afterimages.push({ x: player.x, y: player.y, life: 12, fx: dash.dx, fy: dash.dy });
  } else {
    if (keyIsDown(65) || keyIsDown(37)) mx -= 1;   // A / ←
    if (keyIsDown(68) || keyIsDown(39)) mx += 1;   // D / →
    if (keyIsDown(87) || keyIsDown(38)) my -= 1;   // W / ↑
    if (keyIsDown(83) || keyIsDown(40)) my += 1;   // S / ↓
    if (mx !== 0 && my !== 0) { mx *= 0.707; my *= 0.707; }   // 斜着走不加速
    const SPD = 3.3;
    player.x += mx * SPD;
    player.y += my * SPD;
    player.moving = (mx !== 0 || my !== 0);
    if (mx !== 0 || my !== 0) { player.fx = mx; player.fy = my; }
  }

  player.x = constrain(player.x, ROOM.x0 + player.r, ROOM.x1 - player.r);
  player.y = constrain(player.y, ROOM.y0 + player.r, ROOM.y1 - player.r);

  // 残影寿命
  for (let i = afterimages.length - 1; i >= 0; i--) {
    afterimages[i].life--;
    if (afterimages[i].life <= 0) afterimages.splice(i, 1);
  }

  // 先判定门：走到门里就换房间（换完立刻 return，避免用旧房间的数据继续更新）
  const roomBefore = currentRoom;
  checkDoors();
  if (currentRoom !== roomBefore) return;

  /* ---------- 小羽跟随 + 残血自动治疗 ---------- */
  sisterHealLogic();
  if (healAnim <= 0) followTo(xiaoyu, player.x - player.fx * 46, player.y - player.fy * 46, 0.14);
  if (xiaoyu.atkCd > 0) xiaoyu.atkCd--;
  const t1 = nearestEnemy();
  if (xiaoyu.atkCd <= 0 && t1) { shootAt(xiaoyu.x, xiaoyu.y, t1, 6.4, 9, "paper"); xiaoyu.atkCd = 95; }

  /* ---------- 大黄跟随 ---------- */
  if (dahuangUnlocked) {
    followTo(dahuang, player.x - player.fx * 84, player.y - player.fy * 84, 0.12);
    if (dahuang.atkCd > 0) dahuang.atkCd--;
    const t2 = nearestEnemy();
    if (dahuang.atkCd <= 0 && t2) { shootAt(dahuang.x, dahuang.y, t2, 7.4, 16, "dog"); dahuang.atkCd = 110; }
  }

  /* ---------- 怪物 AI（四种祟打法各不相同） ---------- */
  for (const m of monsters) updateMonster(m);
  for (let i = monsters.length - 1; i >= 0; i--) if (monsters[i].hp <= 0) monsters.splice(i, 1);

  if (monsters.length === 0 && !cleared[currentRoom] && ROOMS[currentRoom].monsterCount > 0) {
    cleared[currentRoom] = true;
    ach.chong = true;
    const cd = ROOMS[currentRoom].clearDialog;
    if (cd && !done[cd]) { openGal(cd); return; }
  }

  updateShots();
  if (boss) updateBoss();
}

function followTo(f, tx, ty, k) {
  const nx = constrain(tx, ROOM.x0 + 20, ROOM.x1 - 20);
  const ny = constrain(ty, ROOM.y0 + 20, ROOM.y1 - 20);
  const ox = f.x, oy = f.y;
  f.x += (nx - f.x) * k;
  f.y += (ny - f.y) * k;
  f.moving = dist2(f.x, f.y, ox, oy) > 0.4;   // 这一帧有没有在动，决定画行走还是站立帧
}

function nearestEnemy() {
  let best = null, bd = 1e9;
  for (const m of monsters) {
    const d = dist2(m.x, m.y, player.x, player.y);
    if (d < bd) { bd = d; best = m; }
  }
  if (!best && boss) best = boss;
  return best;
}

function dist2(x1, y1, x2, y2) {
  const dx = x1 - x2, dy = y1 - y2;
  return Math.sqrt(dx * dx + dy * dy);
}

function shootAt(sx, sy, target, speed, dmg, type) {
  const dx = target.x - sx, dy = target.y - sy;
  const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  shots.push({ x: sx, y: sy, vx: (dx / d) * speed, vy: (dy / d) * speed, life: 80, dmg: dmg, type: type, from: "ally" });
}

// 道具归类：治疗进妹妹药囊，武器自动装到空槽（主角不留主动治疗）
function routeItem(name) {
  const def = ITEM_DEF[name];
  if (!def) return;
  if (def.kind === "heal") {
    if (name === "饺子") sisterBag.jiaozi++;
    else if (name === "糖瓜") sisterBag.tanggua++;
  }
  // 武器进背包列表，不自动替换当前手持；玩家在 C 背包里手动切换
}

function currentWeapon() { return ITEM_DEF[equip.weapon] || ITEM_DEF["桃木剑"]; }

// 可用武器：默认桃木剑 + 已拥有的攻击道具
function availableWeapons() {
  const list = ["桃木剑"];
  for (const it of items) {
    const def = ITEM_DEF[it];
    if (def && def.kind === "weapon" && list.indexOf(it) < 0) list.push(it);
  }
  return list;
}

function hurtPlayer(v) {
  player.hp -= v;
  invul = 45;
  shake = 6;
  if (player.hp <= 0) { player.hp = 0; openGal("gameover"); }
}

/* ---------- 攻击：形态由当前武器决定 ---------- */
function doAttack() {
  if (attackCd > 0 || bagOpen) return;
  const def = currentWeapon();
  const t = nearestEnemy();

  // 攻击时始终转向最近敌人（自动瞄准）；没有敌人才沿用移动朝向
  let ax = player.fx, ay = player.fy;
  if (t) {
    const dx = t.x - player.x, dy = t.y - player.y, d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    ax = dx / d; ay = dy / d; player.fx = ax; player.fy = ay;
  }
  attackFx = 10;

  if (def.form === "bomb" || def.form === "candle" || def.form === "blade") {
    // 远程弹体：爆竹无限弹药
    const speed = def.form === "bomb" ? 5.5 : 6.5;
    const dmg = def.form === "bomb" ? 18 : (def.form === "blade" ? 10 : 8);
    shots.push({ x: player.x, y: player.y - 6, vx: ax * speed, vy: ay * speed,
      life: 80, dmg: dmg, type: def.form, from: "ally", pierce: def.form === "blade" });
    if (def.form === "bomb") playSfx("firework");
    attackCd = def.form === "bomb" ? 20 : 16;
  } else {
    // 近战扇弧：桃木剑快、门神福贴重
    const R = def.form === "seal" ? 55 : 62;
    const dmg = def.form === "seal" ? 26 : 18;
    meleeHit(ax, ay, R, dmg);
    attackCd = def.form === "seal" ? 40 : 24;
  }
}

function meleeHit(ax, ay, R, dmg) {
  for (const m of monsters) {
    const dx = m.x - player.x, dy = m.y - player.y;
    const d = Math.max(1, dist2(m.x, m.y, player.x, player.y));
    if (d > R) continue;
    const dot = (dx * ax + dy * ay) / d;
    if (dot > -0.5 || d < 34) {
      m.hp -= dmg; m.hitT = 10; shake = 4;
      courage = Math.min(100, courage + 6);
    }
  }
  if (boss) {
    const dx = boss.x - player.x, dy = boss.y - player.y;
    const d = Math.max(1, dist2(boss.x, boss.y, player.x, player.y));
    if (d < R + 50) {
      boss.hp -= dmg; boss.hitT = 8; shake = 4;
      courage = Math.min(100, courage + 6);
    }
  }
}

/* ---------- 翻滚（Shift / K）：无敌帧 + 残影 ---------- */
function doDash() {
  if (dash.cd > 0 || bagOpen) return;
  dash.t = 16; dash.cd = 72;
  dash.dx = player.fx; dash.dy = player.fy;
  invul = Math.max(invul, 16);
  afterimages.push({ x: player.x, y: player.y, life: 12, fx: player.fx, fy: player.fy });
}

/* ---------- 妹妹药囊：残血自动治疗，抗打断 ---------- */
function sisterHealLogic() {
  if (healCd > 0) healCd--;
  if (healAnim > 0) {
    healAnim--;   // 抬手过程不被打断
    if (healAnim <= 0) {
      if (sisterBag.jiaozi > 0) {
        sisterBag.jiaozi--;
        player.hp = Math.min(player.maxHp, player.hp + 45);
      }
      healCd = 360;
    }
    return;
  }
  if (player.hp <= player.maxHp * 0.4 && sisterBag.jiaozi > 0 && healCd <= 0) {
    followTo(xiaoyu, player.x - 30, player.y + 20, 0.2);
    if (dist2(xiaoyu.x, xiaoyu.y, player.x, player.y) < 44) healAnim = 48;
  }
}

function updateShots() {
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.x += s.vx; s.y += s.vy; s.life--;

    if (s.type === "fog") {
      if (dist2(s.x, s.y, player.x, player.y) < 60) {
        hurtPlayer(items.indexOf("喜羊羊窗花") >= 0 ? 2 : 13);
        s.life = 0;
      }
    } else if (s.from === "ally") {
      for (const m of monsters) {
        if (dist2(m.x, m.y, s.x, s.y) < 30) {
          m.hp -= s.dmg; m.hitT = 8;
          if (!s.pierce) { s.life = 0; break; }
        }
      }
      if (boss && dist2(boss.x, boss.y, s.x, s.y) < 66) { boss.hp -= s.dmg; boss.hitT = 6; if (!s.pierce) s.life = 0; }
    }

    if (s.life <= 0 || s.x < -80 || s.x > W + 80 || s.y < -80 || s.y > H + 80) shots.splice(i, 1);
  }
}

/* ---------------------- 6.1 门与换房间 ---------------------- */
// 触发区：门洞 + 门内侧一小段地面（玩家中心碰到就换房间）
// 门洞矩形：exit 可带 cx/cy 自定义门中心（对齐背景图里的门）；否则按方向默认靠墙居中
function doorRect(e) {
  const horiz = (e.dir === "up" || e.dir === "down");
  let cx, cy;
  if (e.cx !== undefined) { cx = e.cx; cy = e.cy; }
  else if (e.dir === "up")    { cx = 480; cy = 127; }
  else if (e.dir === "down")  { cx = 480; cy = 492; }
  else if (e.dir === "left")  { cx = ROOM.x0; cy = 320; }
  else                        { cx = ROOM.x1; cy = 320; }   // right
  const w = horiz ? 120 : 90;
  const h = horiz ? 50 : 120;
  return { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
}

function doorZone(e) {
  const g = doorRect(e);
  const pad = 18;
  // 触发区沿墙方向加深，保证玩家走到墙根就能进门；横向中心跟随门洞（含自定义坐标）
  if (e.dir === "up")   return { x: g.x - pad, y: ROOM.y0 - 24, w: g.w + pad * 2, h: 74 };
  if (e.dir === "down") return { x: g.x - pad, y: ROOM.y1 - 50, w: g.w + pad * 2, h: 74 };
  if (e.dir === "left") return { x: ROOM.x0 - 24, y: g.y - pad, w: 74, h: g.h + pad * 2 };
  return { x: ROOM.x1 - 50, y: g.y - pad, w: 74, h: g.h + pad * 2 };
}

function doorGap(e) { return doorRect(e); }

function oppositeDir(dir) {
  return { up: "down", down: "up", left: "right", right: "left" }[dir];
}

// 进房间后站在对应门内侧 70 像素；横向跟着门中心走（门挪到哪，人就在哪出现）
function spawnInDoor(roomId, dir) {
  const list = (ROOMS[roomId] && ROOMS[roomId].exits) || [];
  const ex = list.find(x => x.dir === dir) || list[0];
  const exDir = (ex && ex.dir) || dir || "down";
  const cx = (ex && ex.cx !== undefined) ? ex.cx : 480;
  const cy = (ex && ex.cy !== undefined) ? ex.cy : 320;
  let x, y;
  if (exDir === "up")        { x = cx;              y = ROOM.y0 + 70; }
  else if (exDir === "down") { x = cx;              y = ROOM.y1 - 70; }
  else if (exDir === "left") { x = ROOM.x0 + 70;    y = cy; }
  else                       { x = ROOM.x1 - 70;    y = cy; }
  return {
    x: constrain(x, ROOM.x0 + 20, ROOM.x1 - 20),
    y: constrain(y, ROOM.y0 + 30, ROOM.y1 - 30)
  };
}

function checkDoors() {
  const r = ROOMS[currentRoom];
  let hit = null;
  for (const e of r.exits) {
    const z = doorZone(e);
    if (player.x > z.x && player.x < z.x + z.w && player.y > z.y && player.y < z.y + z.h) { hit = e; break; }
  }

  if (!hit) { doorLock = false; lockedTip = null; return; }
  if (doorLock) return;                              // 刚从这扇门进来，要先走开再回来

  if (hit.need && !unlocked[hit.need]) {
    if (lockedTip !== hit.to) {
      lockedTip = hit.to;
      showToast(hit.need === "yard" ? "门还没开：先去和客厅里的父亲说句话"
                                    : "路还没通：先把院子里的祟物清干净");
    }
    return;
  }

  // 战斗中锁定场所：小怪没清完或年兽还在，都不能换房逃跑
  if (monsters.length > 0 || boss) {
    if (lockedTip !== "fight") { lockedTip = "fight"; showToast(boss ? "年兽还没退去，门走不了" : "先清掉眼前的祟物，门暂时走不了"); }
    return;
  }

  doorLock = true;
  switchRoom(hit.to, oppositeDir(hit.dir));
}

function switchRoom(to, arriveDir) {
  currentRoom = to;
  const sp = spawnInDoor(to, arriveDir || "down");
  player.x = sp.x; player.y = sp.y; player.fx = 0; player.fy = 1;
  xiaoyu.x = sp.x - 40; xiaoyu.y = sp.y + 20;
  dahuang.x = sp.x - 70; dahuang.y = sp.y + 30;
  doorLock = true;
  monsters = []; shots = [];

  const r = ROOMS[to];

  if (!spawned[to] && r.monsterCount > 0) {
    spawned[to] = true;
    monsters = makeMonsters(to, r.monsterCount);
  }

  // 之前清过怪的房间，补记清空标记（防止卡关）
  if (monsters.length === 0 && r.monsterCount > 0 && !cleared[to]) {
    cleared[to] = true;
    if (r.clearDialog && !done[r.clearDialog]) { openGal(r.clearDialog); return; }
  }

  if (r.enterDialog && !done[r.enterDialog]) openGal(r.enterDialog);
}

/* ---------------------- 6.2 交互（E） ---------------------- */
function doInteract() {
  const r = ROOMS[currentRoom];
  let target = null, kind = "", bestD = 9999;

  for (const it of r.items) {
    if (it.taken) continue;
    const d = dist2(player.x, player.y, it.x, it.y);
    if (d < 90 && d < bestD) { target = it; kind = "item"; bestD = d; }
  }
  for (const n of r.npcs) {
    if (n.hideIfDahuang && dahuangUnlocked) continue;
    const d = dist2(player.x, player.y, n.x, n.y);
    if (d < 100 && d < bestD) { target = n; kind = "npc"; bestD = d; }
  }

  if (!target) { showToast("这里没什么可以交互的"); return; }

  if (kind === "npc" && target.needCleared && !cleared[currentRoom]) {
    showToast("先把这屋里的祟物清干净，再和家人说话");
    return;
  }

  if (kind === "item") { target.taken = true; openGal(target.dialog); return; }

  if (target.act === "bowl") {
    if (eggDone) { showToast("门神早就归位啦～"); return; }
    if (!dahuangUnlocked) { openGal("egg_nope"); return; }
    openGal(items.indexOf("成品爆竹") >= 0 ? "egg_dogbowl" : "egg_nope");
    return;
  }

  if (target.dialog) openGal(target.dialog);
}

/* ---------------------- 6.3 BOSS ---------------------- */
function startBoss() {
  // 年兽血量上调：三阶段分界按总血量 70% / 35% 切，BOSS 战留出足够输出时间
  boss = { x: 720, y: 300, r: 64, hp: 520, maxHp: 520, phase: 1, hitT: 0, attackT: 0, atkCd: 90 };
  shake = 12;
}

function updateBoss() {
  if (!boss) return;
  if (boss.hitT > 0) boss.hitT--;
  if (boss.attackT > 0) boss.attackT--;

  boss.phase = boss.hp > 360 ? 1 : (boss.hp > 180 ? 2 : 3);

  const dx = player.x - boss.x, dy = player.y - boss.y;
  const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  if (d > 120) { boss.x += (dx / d) * 1.0; boss.y += (dy / d) * 1.0; }

  if (d < 96 && invul <= 0) hurtPlayer(15);

  boss.atkCd--;
  if (boss.atkCd <= 0) {
    boss.attackT = 20;   // 攻击姿态持续若干帧
    if (boss.phase === 1) {
      monsters.push({ x: boss.x - 90, y: boss.y, r: 17, hp: 28, maxHp: 28, speed: 1.3, hitT: 0, kind: "游魂", state: "chase", cd: 60 });
      boss.atkCd = 150;
    } else if (boss.phase === 2) {
      shootAt(boss.x, boss.y, player, 4.6, 13, "fog");
      boss.atkCd = 160;
    } else {
      shootAt(boss.x, boss.y, player, 5.4, 13, "fog");
      monsters.push({ x: boss.x - 110, y: boss.y + 20, r: 15, hp: 24, maxHp: 24, speed: 1.6, hitT: 0, kind: "迅影", state: "chase", cd: 60 });
      boss.atkCd = 110;
    }
  }

  if (boss.hp <= 0) {
    boss = null; monsters = []; shots = [];
    ach.beast = true;
    setBgm(null);
    playSfx("win");
    openGal("boss_end");
  }
}

/* ---------------------- 6.4 开战横幅过场（宝可梦式遭遇） ---------------------- */
function startBattleIntro(type) {
  battle = { type: type, t: 0 };
  gameState = "battle";
}

function drawBattle() {
  battle.t++;
  const T_ENTER_E = 35, T_ENTER_A = 70, T_END = 150;

  background(16, 14, 24);
  drawSnow();

  // 敌方从右侧滑入，己方从左侧滑入（lerp 缓动）
  const eT = constrain((battle.t - 8) / T_ENTER_E, 0, 1);
  const aT = constrain((battle.t - T_ENTER_E) / T_ENTER_A, 0, 1);
  const eX = lerp(W + 180, W - 230, eT);
  const aX = lerp(-180, 230, aT);

  // 地面投影
  noStroke();
  fill(255, 255, 255, 16);
  ellipse(aX, 372, 150, 38);
  ellipse(eX, 372, 180, 44);

  // 己方队伍：小墨居中，小羽、大黄分列两侧
  drawBattleAlly(aX, 330, "小墨", 1.0);
  drawBattleAlly(aX - 76, 380, "小羽", 0.85);
  if (dahuangUnlocked) drawBattleAlly(aX + 76, 380, "大黄", 0.9);

  // 敌方：BOSS 年兽 或 两只祟物
  if (battle.type === "boss") drawBattleEnemy(eX, 320, "年兽", 1.35);
  else {
    drawBattleEnemy(eX - 64, 350, "祟", 0.9);
    drawBattleEnemy(eX + 64, 330, "祟", 0.9);
  }

  // 横幅（己方就位后弹出）
  if (battle.t > T_ENTER_A) {
    const popIn = constrain((battle.t - T_ENTER_A) / 16, 0, 1);
    const bw = 540 * popIn;
    push();
    rectMode(CENTER);
    fill(150, 30, 30, 235);
    rect(W / 2, 150, bw, 74, 10);
    stroke(230, 190, 90); strokeWeight(3); noFill();
    rect(W / 2, 150, bw, 74, 10);
    noStroke(); fill(255, 236, 200);
    textAlign(CENTER, CENTER); textSize(34); textStyle(BOLD);
    text(battle.type === "boss" ? "年兽，现身！" : "祟物现身！", W / 2, 152);
    textStyle(NORMAL);
    pop();
  }

  // 提示可点击 / 空格跳过
  push();
  textAlign(CENTER, BOTTOM); textSize(13);
  fill(255, 240, 200, 150 + 60 * sin(frameCount * 0.09));
  text("点击 / 空格 直接开战", W / 2, H - 20);
  pop();

  if (battle.t > T_END) { battle = null; gameState = "platform"; }
}

function drawBattleAlly(cx, cy, name, sc) {
  const img = IMG_A[name + "_站立"];
  push();
  if (!(img && drawImg(img, cx - 70 * sc, cy - 95 * sc, 140 * sc, 140 * sc))) {
    const c = CHARS[name].c;
    fill(c[0], c[1], c[2]); ellipse(cx, cy, 70 * sc, 70 * sc);
    fill(255); textAlign(CENTER, CENTER); textSize(16); text(name, cx, cy);
  }
  pop();
}

function drawBattleEnemy(cx, cy, name, sc) {
  const img = name === "年兽" ? IMG_P["年兽"] : null;
  push();
  if (!(img && drawImg(img, cx - 90 * sc, cy - 105 * sc, 180 * sc, 180 * sc))) {
    fill(46, 38, 58); ellipse(cx, cy, 80 * sc, 80 * sc);
    fill(200, 70, 70); ellipse(cx - 12, cy - 8, 10, 8); ellipse(cx + 12, cy - 8, 10, 8);
    fill(255); textAlign(CENTER, CENTER); textSize(15); text("祟", cx, cy + 4);
  }
  pop();
}

/* ============================ 7. 绘制 ============================ */
function drawCharBox(cx, cy, r, colorArr, name, isPlayer, fx, fy) {
  push();
  noStroke();
  fill(0, 0, 0, 60); ellipse(cx, cy + r * 0.75, r * 1.8, r * 0.7);          // 影子
  fill(colorArr[0], colorArr[1], colorArr[2]);
  rect(cx - r, cy - r, r * 2, r * 2, 6);                                     // 身体
  fill(255, 230, 160, 220);
  ellipse(cx + (fx || 0) * r * 0.72, cy + (fy || 0) * r * 0.72, r * 0.5);    // 朝向小点
  fill(255); textAlign(CENTER, CENTER); textSize(11);
  text(name, cx, cy);
  if (isPlayer) { stroke(255, 210, 120); strokeWeight(2); noFill(); rect(cx - r - 1, cy - r - 1, r * 2 + 2, r * 2 + 2, 6); }
  pop();
}

function drawAfterimages() {
  push();
  for (const a of afterimages) {
    const alpha = 120 * (a.life / 12);
    fill(150, 200, 255, alpha);
    ellipse(a.x, a.y, 34, 38);
  }
  pop();
}

function drawPlayer() {
  if (attackFx > 0) {
    push();
    noStroke(); fill(255, 200, 90, 130 * (attackFx / 10));
    ellipse(player.x, player.y, 190, 190);
    pop();
  }
  if (invul > 0 && frameCount % 6 < 3) return;

  // 动作状态：攻击 > 行走 > 站立；有动作帧就画图，没有就回退色块占位
  let state = "站立";
  if (attackFx > 0) state = "攻击";
  else if (player.moving) state = "行走";
  const img = IMG_A["小墨_" + state];
  if (img && drawImg(img, player.x - 26, player.y - 34, 52, 58)) {
    // 动作帧已画出
  } else {
    drawCharBox(player.x, player.y, player.r, CHARS["小墨"].c, "小墨", true, player.fx, player.fy);
  }
}

function drawCompanions() {
  drawCompanion(xiaoyu, "小羽");
  if (dahuangUnlocked) drawCompanion(dahuang, "大黄");
}

function drawCompanion(f, name) {
  if (name === "小羽" && healAnim > 0) {
    push(); noStroke();
    fill(255, 200, 120, 120 + 60 * sin(frameCount * 0.3));
    ellipse(f.x, f.y - 26, 40, 40);
    fill(255, 240, 180); textAlign(CENTER, CENTER); textSize(11); text("治疗中…", f.x, f.y - 48);
    pop();
  }
  const state = f.moving ? "行走" : "站立";
  const img = IMG_A[name + "_" + state];
  const w = name === "大黄" ? 52 : 46;
  const h = name === "大黄" ? 46 : 52;
  if (!(img && drawImg(img, f.x - w / 2, f.y - h, w, h))) {
    drawCharBox(f.x, f.y, f.r, CHARS[name].c, name, false, 0, 1);
  }
}

function drawMonsters() {
  for (const m of monsters) {
    push();
    noStroke();
    fill(0, 0, 0, 60); ellipse(m.x, m.y + m.r * 0.7, m.r * 1.8, m.r * 0.7);
    const img = IMG_MON["祟"];
    const ms = m.r * 2.8;
    const ready = img && drawImg(img, m.x - ms / 2, m.y - ms / 2 + 4, ms, ms);
    if (!ready) {
      fill(m.hitT > 0 ? color(255, 150, 150) : color(46, 38, 58));
      ellipse(m.x, m.y, m.r * 2, m.r * 2);
      fill(200, 70, 70, 210);
      ellipse(m.x - 7, m.y - 5, 6, 6); ellipse(m.x + 7, m.y - 5, 6, 6);
      fill(255, 220); textAlign(CENTER, CENTER); textSize(11);
      text("祟", m.x, m.y + 2);
    } else if (m.hitT > 0) {
      noFill(); stroke(255, 120, 120, 180); strokeWeight(2);
      ellipse(m.x, m.y, ms * 0.9, ms * 0.9); noStroke();
    }
    if (m.state === "warn") {                     // 出招预警：红圈闪烁提示
      noFill(); stroke(255, 70, 60, 150 + 90 * sin(frameCount * 0.5)); strokeWeight(3);
      ellipse(m.x, m.y, m.r * 3.4, m.r * 3.4); noStroke();
    }
    if (m.hp < m.maxHp) {                       // 受伤后才显示血条，平时干净
      fill(25); rect(m.x - 18, m.y - m.r - 12, 36, 4);
      fill(190, 60, 60); rect(m.x - 18, m.y - m.r - 12, 36 * (m.hp / m.maxHp), 4);
    }
    pop();
  }
}

function drawBoss() {
  if (!boss) return;
  push();
  noStroke();
  fill(0, 0, 0, 90); ellipse(boss.x, boss.y + boss.r * 0.7, boss.r * 2, boss.r * 0.8);

  // 姿态：受击 > 攻击 > 待机
  const pose = boss.hitT > 0 ? "受击" : (boss.attackT > 0 ? "攻击" : "待机");
  const img = IMG_BOSS[pose];
  const bs = boss.r * 3.1;
  const ready = img && drawImg(img, boss.x - bs / 2, boss.y - bs / 2, bs, bs);
  if (!ready) {
    fill(20, 16, 28, 160); ellipse(boss.x, boss.y, boss.r * 2.6, boss.r * 2.6);
    fill(boss.hitT > 0 ? color(120, 80, 110) : color(58, 42, 70));
    ellipse(boss.x, boss.y, boss.r * 2, boss.r * 2);
    fill(220, 60, 60);
    ellipse(boss.x - 22, boss.y - 12, 16, 12); ellipse(boss.x + 22, boss.y - 12, 16, 12);
    fill(240); textAlign(CENTER, CENTER); textSize(20);
    text("年兽", boss.x, boss.y + 22);
  }
  pop();

  push();
  noStroke(); fill(20, 16, 24, 210); rect(240, 158, 480, 16, 6);
  fill(150, 40, 40); rect(240, 158, 480 * (boss.hp / boss.maxHp), 16, 6);
  fill(255); textAlign(CENTER, CENTER); textSize(12);
  text("年兽 · 贪念值　第" + boss.phase + "阶段", W / 2, 166);
  pop();
}

function drawShots() {
  push();
  for (const s of shots) {
    noStroke();
    if (s.type === "paper") { fill(250, 230, 170); ellipse(s.x, s.y, 13, 13); }
    else if (s.type === "dog") { fill(220, 180, 100); ellipse(s.x, s.y, 17, 13); }
    else if (s.type === "fog") { fill(24, 18, 32, 210); ellipse(s.x, s.y, 84, 84); }
    else if (s.type === "bomb") { fill(235, 70, 60); ellipse(s.x, s.y, 16, 16); fill(255, 220, 120); ellipse(s.x, s.y, 7, 7); }
    else if (s.type === "candle") { fill(255, 170, 60); ellipse(s.x, s.y, 11, 17); fill(255, 240, 160); ellipse(s.x, s.y, 5, 9); }
    else if (s.type === "blade") { fill(245, 120, 140); push(); translate(s.x, s.y); rotate(frameCount * 0.3); ellipse(0, 0, 18, 7); pop(); }
    else { fill(255, 200, 120, 180); ellipse(s.x, s.y, 10, 10); }
  }
  pop();
}

function drawDoors(roomId) {
  const r = ROOMS[roomId];
  const hasArt = imgReady(IMG_BG[roomId]);     // 有手绘背景时，门就交给画里的门洞，不再糊色块
  for (const e of r.exits) {
    const g = doorGap(e);
    const locked = e.need && !unlocked[e.need];
    const horiz = (e.dir === "up" || e.dir === "down");
    const cx = g.x + g.w / 2, cy = g.y + g.h / 2;

    push();
    noStroke();

    if (hasArt) {
      /* ---------- 手绘背景模式：只加氛围，不画黑底牌、不写文字 ---------- */
      if (locked) {
        /* 门还锁着：什么也不画（不画封板、不画���条、不画暗块）。
           背景图里本来就是一道门洞，玩家走近只看到没有暖光、走不过去，
           再靠近一点由 drawInteractHint 浮一句“还没打开”解释原因。 */
      } else {
        // 门开着：门洞里透出的暖光轻轻呼吸
        const pulse = 40 + 18 * sin(frameCount * 0.05);
        fill(255, 202, 118, pulse);
        if (horiz) rect(g.x + 6, g.y + 6, g.w - 12, g.h - 12, 4);
        else rect(g.x + 6, g.y + 6, g.w - 12, g.h - 12, 4);

        /* ===== 暖光提示：光从门洞往房间里洒，越靠近越亮（代替文字标签） ===== */
        // 光往房间内侧扩散的方向：上门往下、下门往上、左门往右、右门往左
        let ix = 0, iy = 0;
        if (e.dir === "up") iy = 1;
        else if (e.dir === "down") iy = -1;
        else if (e.dir === "left") ix = 1;
        else ix = -1;

        // 玩家离门越近，光越亮（120 像素内渐强，最多亮 1.8 倍）
        const dDoor = dist2(player.x, player.y, cx, cy);
        const nearK = 1 + 0.8 * constrain(map(dDoor, 0, 120, 1, 0), 0, 1);
        // 室外两屏是雪地、底色本来就很亮，暖光要再加重才会被看见
        const brightK = (roomId === "yard" || roomId === "road") ? 1.5 : 1.0;
        const flick = (0.9 + 0.1 * sin(frameCount * 0.06 + cx * 0.013)) * nearK * brightK;

        push();
        blendMode(ADD);   // 叠加发光，像真的灯光打在木地板上
        noStroke();
        // 由外到内画 6 层椭圆，外层大而淡、内层小而亮，叠出柔和的光晕
        for (let i = 6; i >= 1; i--) {
          const t = i / 6;                                   // 1 = 最外层
          const spread = 0.35 + t * 1.5;                     // 扩散幅度
          const rx = (horiz ? g.w * (1.0 + spread) : g.w * (0.7 + spread * 0.6));
          const ry = (horiz ? g.h * (0.7 + spread * 0.6) : g.h * (1.0 + spread));
          const ox = cx + ix * (14 + t * 78);                // 光心往内侧偏
          const oy = cy + iy * (14 + t * 78);
          fill(255, 138, 62, (23 - i * 2.8) * flick);        // 内层 ~20，外层 ~6
          ellipse(ox, oy, rx, ry);
        }
        // 门洞门口再补一圈贴地的高光，让“能过去”更确定
        fill(255, 196, 118, 18 * flick);
        ellipse(cx + ix * 26, cy + iy * 26, g.w * 2.0, g.h * 2.0);

        // 门洞边缘用三层递减的描边叠出“柔光晕”，不用硬金边（太像 UI 卡片）
        noFill();
        for (let i = 3; i >= 1; i--) {
          stroke(255, 190, 112, (7 + i * 5) * flick);
          strokeWeight(3 + i * 4);
          if (horiz) rect(g.x + 4, g.y + 4, g.w - 8, g.h - 8, 7);
          else rect(g.x + 4, g.y + 4, g.w - 8, g.h - 8, 7);
        }
        pop();
      }
    } else {
      /* ---------- 没有背景图的兜底：保留原来的色块门洞 + 文字 ---------- */
      if (locked) {
        fill(58, 52, 62); rect(g.x, g.y, g.w, g.h);
        fill(78, 70, 82);                                   // 封板木条
        if (horiz) { for (let i = 0; i < 3; i++) rect(g.x + 6, g.y + 6 + i * (g.h - 12) / 3, g.w - 12, 4); }
        else { for (let i = 0; i < 3; i++) rect(g.x + 6 + i * (g.w - 12) / 3, g.y + 6, 4, g.h - 12); }
      } else {
        fill(22, 17, 19); rect(g.x, g.y, g.w, g.h);
        fill(255, 196, 96, 40 + 16 * sin(frameCount * 0.06));
        if (horiz) rect(g.x + 8, g.y + 8, g.w - 16, g.h - 16, 4);
        else rect(g.x + 8, g.y + 8, g.w - 16, g.h - 16, 4);
      }
      // 门框红柱：贴着门洞两侧
      fill(locked ? color(96, 88, 100) : color(154, 44, 40));
      if (horiz) {
        rect(g.x - 10, g.y, 10, g.h);
        rect(g.x + g.w, g.y, 10, g.h);
      } else {
        rect(g.x, g.y - 10, g.w, 10);
        rect(g.x, g.y + g.h, g.w, 10);
      }
      // 门上文字（写在门洞里，永远不会被角色挡住）
      fill(locked ? color(196, 188, 196) : color(255, 236, 190));
      textAlign(CENTER, CENTER); textSize(13);
      text(locked ? e.label + "（未开启）" : e.label, cx, cy);
    }
    pop();
  }
}

function drawRoomObjects(roomId) {
  const r = ROOMS[roomId];

  for (const it of r.items) {
    if (it.taken) continue;
    push();
    noStroke();
    fill(0, 0, 0, 50); ellipse(it.x, it.y + 14, 34, 14);
    const icon = IMG_ITEM[it.name];
    const iconReady = icon && drawImg(icon, it.x - 24, it.y - 24, 48, 48);
    if (!iconReady) {
      fill(240, 200, 90); ellipse(it.x, it.y, 24, 24);
      fill(255); textAlign(CENTER, CENTER); textSize(11); text("物", it.x, it.y);
    }
    fill(255, 240, 200, 200 + 40 * sin(frameCount * 0.08));
    textAlign(CENTER, CENTER); textSize(12); text(it.name, it.x, it.y - 30);
    pop();
  }

  for (const n of r.npcs) {
    if (n.hideIfDahuang && dahuangUnlocked) continue;

    if (n.name.indexOf("狗屋") >= 0) {
      // 趴在狗屋门口的大黄：未解锁跟随前的趴卧状态；图没加载好再退回色块拼装
      push();
      noStroke();
      fill(0, 0, 0, 60); ellipse(n.x, n.y + 16, 56, 20);
      const dogImg = IMG_NPC["大黄_趴"];
      if (!(dogImg && drawImg(dogImg, n.x - 34, n.y - 28, 68, 44))) {
        fill(212, 172, 92); ellipse(n.x, n.y + 4, 48, 32);      // 身子
        fill(232, 196, 116); ellipse(n.x - 19, n.y - 8, 24, 20); // 头
        fill(60, 44, 36); ellipse(n.x - 28, n.y - 10, 5, 5);     // 鼻子
        fill(180, 60, 50); ellipse(n.x - 19, n.y - 22, 8, 6);    // 红围巾结
      }
      fill(255, 235, 180, 235); textAlign(LEFT, CENTER); textSize(12);
      text("大黄", n.x + 30, n.y - 4);
      if (!dahuangUnlocked) {
        fill(255, 230, 140, 200 + 55 * sin(frameCount * 0.1)); textSize(15);
        text("E 叫它", n.x + 30, n.y + 14);
      }
      pop();
      continue;
    }

    if (n.act === "bowl") {
      push();
      noStroke();
      fill(0, 0, 0, 50); ellipse(n.x, n.y + 10, 44, 16);
      const bowlImg = IMG_ITEM["狗盆彩蛋"];
      if (!(bowlImg && drawImg(bowlImg, n.x - 24, n.y - 24, 48, 48))) {
        fill(126, 136, 146); ellipse(n.x, n.y, 44, 34);
        fill(86, 96, 106); ellipse(n.x, n.y, 30, 22);
      }
      fill(255, 235, 180, 220); textAlign(CENTER, CENTER); textSize(11);
      text("狗盆", n.x, n.y - 30);
      pop();
      continue;
    }

    const col = CHARS[n.name.replace("狗屋·", "")] || { c: [170, 150, 130] };
    // 有地图全身像就画图，没有再退回色块占位；脚底对齐 n.y，头顶挂名牌
    const npcImg = IMG_NPC[n.name];
    if (!(npcImg && drawImg(npcImg, n.x - 25, n.y - 50, 50, 64))) {
      drawCharBox(n.x, n.y, 16, col.c, n.name, false, 0, 1);
    } else {
      fill(255, 235, 190, 220); textAlign(CENTER, CENTER); textSize(12);
      text(n.name, n.x, n.y - 68);
    }

    if (n.needCleared && !cleared[roomId]) {
      push();
      fill(255, 230, 140, 200 + 55 * sin(frameCount * 0.1));
      textAlign(CENTER, BOTTOM); textSize(18);
      text("？", n.x, n.y - 30);
      pop();
    }
  }
}

/* ---------------------- 俯视角房间背景 ---------------------- */
function circleAt(x, y, r) { ellipse(x, y, r * 2, r * 2); }

// 红灯笼（俯视是挂在墙边的红圆，带金顶和流苏）
function drawLantern(x, y, r) {
  push(); noStroke();
  fill(255, 210, 120, 70); ellipse(x, y, r * 2.8);
  fill(196, 50, 44); ellipse(x, y, r * 2, r * 2.2);
  fill(240, 190, 90); rect(x - r * 0.75, y - r * 1.25, r * 1.5, r * 0.5);
  fill(240, 190, 90); rect(x - r * 0.18, y + r * 1.1, r * 0.36, r * 0.85);
  pop();
}

function drawRoomBg(id) {
  // 有手绘背景图就直接铺满；没加载好再走下面的代码占位画法
  const bg = IMG_BG[id];
  if (bg && drawImg(bg, 0, 0, W, H)) return;

  noStroke();
  const outdoor = (id === "yard" || id === "road");

  fill(26, 22, 30); rect(0, 0, W, H);                       // 墙的底色

  // 地板
  if (outdoor) fill(206, 216, 232);
  else if (id === "Lstorage" || id === "Rstorage") fill(58, 50, 46);
  else fill(96, 74, 62);
  rect(ROOM.x0, ROOM.y0, ROOM.x1 - ROOM.x0, ROOM.y1 - ROOM.y0, 4);

  // 木地板纹理
  if (!outdoor && id !== "Lstorage" && id !== "Rstorage") {
    stroke(0, 0, 0, 12); strokeWeight(1);
    for (let y = ROOM.y0 + 26; y < ROOM.y1; y += 26) line(ROOM.x0, y, ROOM.x1, y);
    noStroke();
  }

  // 四面墙（俯视：墙是绕着房间的一圈厚边）
  fill(42, 36, 46);
  rect(0, 0, W, ROOM.y0);
  rect(0, ROOM.y1, W, H - ROOM.y1);
  rect(0, ROOM.y0, ROOM.x0, ROOM.y1 - ROOM.y0);
  rect(ROOM.x1, ROOM.y0, W - ROOM.x1, ROOM.y1 - ROOM.y0);

  // 墙砖纹（让墙看得出是墙，不是黑块）
  stroke(0, 0, 0, 55); strokeWeight(1);
  for (let x = 0; x < W; x += 56) {
    line(x, 0, x, ROOM.y0 - 6);
    line(x, ROOM.y1 + 6, x, H);
  }
  for (let y = ROOM.y0; y < ROOM.y1; y += 40) {
    line(0, y, ROOM.x0 - 6, y);
    line(ROOM.x1 + 6, y, W, y);
  }
  noStroke();

  // 墙内侧高光 + 地板内侧阴影，做出高度感
  fill(255, 240, 220, 26);
  rect(ROOM.x0, ROOM.y0 - 6, ROOM.x1 - ROOM.x0, 6);
  rect(ROOM.x0 - 6, ROOM.y0, 6, ROOM.y1 - ROOM.y0);
  fill(0, 0, 0, 60);
  rect(ROOM.x0, ROOM.y0, ROOM.x1 - ROOM.x0, 8);
  rect(ROOM.x0, ROOM.y0, 8, ROOM.y1 - ROOM.y0);
  rect(ROOM.x0, ROOM.y1 - 8, ROOM.x1 - ROOM.x0, 8);
  rect(ROOM.x1 - 8, ROOM.y0, 8, ROOM.y1 - ROOM.y0);

  if (id === "bedroom") {
    // 俯视双人床：床架 + 被子 + 两个枕头 + 床单褶皱
    fill(0, 0, 0, 40); rect(180, 216, 236, 132, 10);
    fill(150, 44, 42); rect(170, 200, 240, 130, 10);                       // 床架/被子
    fill(178, 58, 54); rect(170, 200, 240, 30, 10);                        // 床头
    fill(214, 206, 196); rect(190, 222, 86, 46, 14); rect(292, 222, 86, 46, 14);  // 两个枕头
    fill(124, 36, 34); rect(170, 286, 240, 44, 8);                         // 被角
    stroke(0, 0, 0, 40); strokeWeight(2);
    line(230, 290, 230, 328); line(290, 290, 290, 328); line(350, 290, 350, 328);
    noStroke();
    // 书桌：桌沿高光 + 摊开的红纸和毛笔（守岁写春联的伏笔）
    fill(0, 0, 0, 40); rect(568, 208, 150, 84, 6);
    fill(120, 92, 72); rect(560, 200, 150, 80, 6);
    fill(146, 114, 88); rect(560, 200, 150, 8, 4);
    fill(232, 222, 200); rect(588, 226, 62, 40, 3);
    fill(200, 54, 48); rect(592, 230, 54, 32, 2);
    fill(60, 46, 38); rect(664, 240, 30, 3);
    fill(240, 200, 120, 190); circleAt(700, 126, 17);
    fill(206, 52, 46); circleAt(700, 126, 10);
  }

  if (id === "parents") {
    // 俯视双人床
    fill(0, 0, 0, 40); rect(240, 206, 276, 150, 10);
    fill(146, 40, 38); rect(230, 190, 280, 140, 10);
    fill(172, 54, 50); rect(230, 190, 280, 26, 10);
    fill(216, 208, 198); rect(250, 214, 110, 50, 14); rect(370, 214, 110, 50, 14);
    fill(116, 34, 32); rect(230, 282, 280, 48, 8);
    stroke(0, 0, 0, 40); strokeWeight(2);
    line(300, 286, 300, 326); line(370, 286, 370, 326); line(440, 286, 440, 326);
    noStroke();
    // 墙上春联
    fill(206, 52, 46); rect(320, 118, 34, 14); rect(392, 118, 34, 14);
    // 衣柜（俯视：两扇柜门 + 铜环）
    fill(84, 62, 50); rect(660, 330, 140, 90, 6);
    fill(104, 78, 62); rect(660, 330, 140, 8, 4);
    stroke(0, 0, 0, 70); strokeWeight(2);
    line(730, 336, 730, 420);
    noStroke();
    fill(214, 176, 70); circleAt(716, 376, 5); circleAt(744, 376, 5);
  }

  if (id === "kitchen") {
    // 灶台（左边）+ 锅
    fill(0, 0, 0, 40); rect(140, 208, 160, 112, 8);
    fill(78, 62, 58); rect(132, 200, 158, 110, 8);
    fill(255, 160, 60, 210); circleAt(196, 248, 30);
    fill(255, 220, 140, 170); circleAt(196, 248, 16);
    fill(46, 40, 44); circleAt(196, 248, 38);
    fill(70, 62, 62); circleAt(196, 248, 30);
    // 案板 + 饺子
    fill(120, 92, 74); rect(350, 220, 130, 80, 6);
    fill(240, 236, 220); circleAt(386, 258, 10); circleAt(416, 258, 10); circleAt(446, 258, 10);
    // 水缸
    fill(86, 92, 106); circleAt(600, 262, 46);
    fill(58, 68, 90); circleAt(600, 262, 34);
    // 竹筐
    fill(140, 120, 84); circleAt(740, 205, 26);
    // 墙角柴火堆
    fill(120, 88, 60); rect(660, 380, 120, 62, 6);
    stroke(70, 50, 36); strokeWeight(3);
    for (let i = 0; i < 4; i++) line(672 + i * 26, 386, 672 + i * 26, 436);
    noStroke();
  }

  if (id === "hallway") {
    fill(74, 58, 52); rect(ROOM.x0, ROOM.y0, ROOM.x1 - ROOM.x0, ROOM.y1 - ROOM.y0, 4);
    for (let i = 0; i < 3; i++) drawLantern(240 + i * 200, ROOM.y0 + 34, 15);
    fill(206, 52, 46); rect(150, ROOM.y0 - 6, 30, 14); rect(210, ROOM.y0 - 6, 30, 14);
  }

  if (id === "living") {
    // 供桌（靠左，避开上方门洞）：桌面 + 红供布 + 香炉 + 三碟供品
    fill(0, 0, 0, 40); rect(200, 208, 220, 84, 6);
    fill(96, 70, 58); rect(192, 200, 220, 80, 6);
    fill(120, 92, 74); rect(192, 200, 220, 8, 4);                         // 桌沿高光
    fill(160, 44, 40); rect(206, 216, 192, 52, 4);                        // 红供布
    fill(52, 44, 42); circleAt(302, 246, 13);                             // 香炉
    fill(200, 150, 90); rect(299, 232, 6, 10);                            // 香
    fill(240, 210, 150); circleAt(240, 240, 12); circleAt(364, 240, 12);   // 供碟
    fill(206, 90, 60); circleAt(240, 240, 7); circleAt(364, 240, 7);
    push();                                                                 // 地上福字
    translate(480, 320); rotate(QUARTER_PI);
    fill(206, 46, 42); rect(-30, -30, 60, 60);
    rotate(-QUARTER_PI);
    fill(255, 235, 200); textAlign(CENTER, CENTER); textSize(24); text("福", 0, 2);
    pop();
    fill(26, 30, 36); rect(820, 190, 46, 84, 4);                            // 电视
    fill(120, 160, 190, 150); rect(827, 197, 32, 70, 3);
    fill(88, 66, 56); rect(110, 320, 150, 56, 6);                           // 长凳
    fill(104, 78, 66); rect(110, 320, 150, 8, 4);
  }

  if (id === "yard") {
    fill(190, 202, 222, 120);
    circleAt(240, 380, 26); circleAt(520, 400, 34); circleAt(360, 220, 22);   // 雪堆
    // 狗屋（俯视：屋顶 + 狗窝口），放在左侧空地，避开右边的门
    fill(0, 0, 0, 40); rect(250, 245, 130, 110, 8);
    fill(92, 66, 52); rect(242, 237, 130, 110, 8);
    fill(70, 50, 40); rect(242, 237, 130, 34, 8);
    fill(40, 30, 26); circleAt(307, 325, 22);
    // 墙上：门神纸 + 年画
    fill(214, 176, 70); rect(600, 104, 42, 46); rect(648, 104, 42, 46);
    fill(60, 40, 34); textAlign(CENTER, CENTER); textSize(9);
    text("门", 621, 128); text("神", 669, 128);
    fill(206, 196, 176, 190); rect(180, 104, 80, 46, 3);
    fill(110, 110, 110); textAlign(CENTER, CENTER); textSize(10); text("年画", 220, 127);
    // 屋檐灯笼（俯视看是挂在门边的红圆）
    drawLantern(150, 178, 12); drawLantern(360, 178, 12);
    drawLantern(700, 178, 12); drawLantern(800, 178, 12);
  }

  if (id === "Lstorage") {
    stroke(146, 136, 96); strokeWeight(4);
    for (let i = 0; i < 7; i++) line(140 + i * 14, 200, 140 + i * 14, 420);   // 竹竿
    noStroke();
    fill(0, 0, 0, 40); rect(310, 250, 130, 100, 6);
    fill(112, 86, 62); rect(300, 240, 130, 100, 6);                           // 木箱
    fill(132, 104, 76); rect(300, 240, 130, 8, 4);
    fill(90, 68, 48); rect(320, 220, 90, 26, 4);                              // 箱上小箱
    fill(104, 80, 58); rect(470, 330, 100, 80, 6);                            // 小木箱
    fill(0, 0, 0, 40); rect(660, 310, 130, 90, 6);
    fill(200, 60, 54); rect(650, 300, 130, 90, 6);                            // 红纸堆
    fill(228, 80, 70); rect(668, 282, 120, 24, 4);
    stroke(150, 30, 30); strokeWeight(2);
    for (let i = 0; i < 3; i++) line(664, 320 + i * 22, 766, 320 + i * 22);
    noStroke();
  }

  if (id === "Rstorage") {
    stroke(200, 170, 90); strokeWeight(3); noFill();
    circleAt(280, 280, 52); circleAt(430, 320, 42);                           // 灯笼骨架
    noStroke();
    fill(0, 0, 0, 40); rect(570, 310, 170, 100, 6);
    fill(190, 50, 46); rect(560, 300, 170, 100, 6);                           // 红布堆
    stroke(150, 36, 34); strokeWeight(2);
    for (let i = 0; i < 3; i++) line(574, 322 + i * 26, 716, 322 + i * 26);
    noStroke();
    drawLantern(640, 250, 13);
    fill(220, 60, 54); circleAt(760, 410, 30);                                // 窗花
    fill(255, 220, 140); circleAt(760, 410, 12);
  }

  if (id === "road") {
    fill(178, 190, 210); rect(400, ROOM.y0, 200, ROOM.y1 - ROOM.y0);          // 中间雪路
    // 路两边的枯树（俯视是一团圆形的枯枝）
    fill(52, 44, 44);
    circleAt(200, 300, 34);
    circleAt(740, 380, 30);
    fill(30, 26, 30, 190); circleAt(200, 300, 14); circleAt(740, 380, 12);
    // 雪堆
    fill(216, 226, 242); circleAt(150, 400, 30); circleAt(800, 230, 26); circleAt(330, 230, 22);
    // 矮墙 / 篱笆
    fill(66, 60, 74);
    rect(ROOM.x0, 250, 60, 20, 3); rect(ROOM.x0, 360, 60, 20, 3);
    rect(820, 250, 50, 20, 3); rect(820, 360, 50, 20, 3);
    // 地上散落的爆竹红纸屑（打了半宿的痕迹）
    fill(198, 54, 48);
    circleAt(300, 430, 4); circleAt(340, 410, 3); circleAt(620, 440, 4);
    circleAt(660, 400, 3); circleAt(560, 430, 3);
    // 灯笼
    drawLantern(140, 190, 12); drawLantern(830, 190, 12);
    // 路尽头的黑雾
    fill(12, 14, 26, 170); rect(ROOM.x0, ROOM.y0, ROOM.x1 - ROOM.x0, 44);
  }
}

/* ---------------------- HUD ---------------------- */
// 信息板做成左上角一块半透明面板：不再横贯全屏，免得把上方墙上的门洞挡住
function drawHUD() {
  push();

  const px = 14, py = 12, pw = 316;
  const ix0 = px + 14;

  /* ---- 先量一下内容有多高，面板按内容撑开 ---- */
  const objLines = wrapText(objectiveText(), pw - 30);

  // 道具按行排：一行放不下就换行
  const rows = [];
  let row = [], rowW = 0;
  for (const it of items) {
    const icon = IMG_ITEM[it];
    const wItem = (icon && imgReady(icon)) ? 24 + textWidth2(it, 11) : textWidth2(it, 11) + 10;
    if (row.length && rowW + wItem > pw - 28) { rows.push(row); row = []; rowW = 0; }
    row.push(it); rowW += wItem + 10;
  }
  if (row.length) rows.push(row);

  const itemsH = rows.length ? rows.length * 24 + 2 : 20;
  const ph = 34 + 22 + 18 + itemsH + objLines.length * 16 + 10;

  /* ---- 面板底 ---- */
  noStroke(); fill(8, 8, 12, 176);
  rect(px, py, pw, ph, 10);
  noFill(); stroke(255, 214, 150, 46); rect(px, py, pw, ph, 10);
  noFill(); noStroke();

  /* ---- 房间名 ---- */
  fill(255, 238, 196); textAlign(LEFT, TOP); textSize(18); textStyle(BOLD);
  text(ROOMS[currentRoom].name, ix0, py + 10);
  textStyle(NORMAL);

  /* ---- 血条 ---- */
  const by = py + 36;
  noStroke(); fill(30, 22, 26, 225); rect(ix0, by, 120, 14, 4);
  fill(190, 60, 56); rect(ix0, by, 120 * (player.hp / player.maxHp), 14, 4);
  fill(255); textAlign(LEFT, CENTER); textSize(11);
  text("小墨 " + Math.floor(player.hp) + "/100", ix0 + 128, by + 7);

  /* ---- 当前手持武器（C 背包里切换），单独一行避免和血条文字叠住 ---- */
  const wy = by + 20;
  fill(255, 214, 120); textAlign(LEFT, CENTER);
  text("武器：" + equip.weapon, ix0, wy + 7);

  /* ---- 道具：图标 + 名字，自动换行 ---- */
  let iy = wy + 20;
  textSize(11); fill(255, 220, 160); textAlign(LEFT, CENTER);
  if (items.length === 0) {
    text("道具：暂无", ix0, iy + 12);
  } else {
    for (const r2 of rows) {
      let x = ix0;
      for (const it of r2) {
        const icon = IMG_ITEM[it];
        if (icon && drawImg(icon, x, iy, 22, 22)) {
          text(it, x + 26, iy + 11);
          x += 26 + textWidth(it) + 12;
        } else {
          text("· " + it, x, iy + 11);
          x += textWidth(it) + 16;
        }
      }
      iy += 24;
    }
  }

  /* ---- 目标（可换行） ---- */
  fill(255, 236, 190, 225); textAlign(LEFT, TOP); textSize(11);
  let oy = iy + 4;
  for (const ln of objLines) { text(ln, ix0, oy); oy += 16; }

  /* ---- 底部操作提示条（很窄，压在最下沿，不会挡门） ---- */
  noStroke(); fill(8, 8, 12, 200); rect(0, H - 24, W, 24);
  textAlign(CENTER, CENTER); textSize(12.5); fill(255, 255, 255, 168);
  text("WASD 走　空格 攻击　Shift/K 翻滚　C 背包　E 交互", W / 2, H - 12);
  pop();
}

// 武器形态说明
function weaponDesc(form) {
  return {
    sword: "近身快剑，扇弧挥砍",
    bomb: "远程爆竹，爆炸溅射",
    candle: "远程烛火弹",
    blade: "窗花旋刃，可穿透",
    seal: "重幅贴符，重击扇弧"
  }[form] || "";
}

// C 键背包面板：世界已冻结，只列武器槽与妹妹药囊
function drawBagPanel() {
  if (!bagOpen) return;
  push();
  fill(0, 0, 0, 170); rect(0, 0, W, H);
  const pw = 440, ph = 300, px = (W - pw) / 2, py = (H - ph) / 2;
  noStroke(); fill(20, 16, 24, 238); rect(px, py, pw, ph, 12);
  noFill(); stroke(255, 214, 150, 90); rect(px, py, pw, ph, 12); noStroke();

  fill(255, 238, 196); textAlign(CENTER, TOP); textSize(20); textStyle(BOLD);
  text("行囊（C 关闭）", W / 2, py + 16);
  textStyle(NORMAL);

  const ws = availableWeapons();
  textAlign(LEFT, CENTER); textSize(14);
  let y = py + 62;
  for (let i = 0; i < ws.length; i++) {
    const it = ws[i];
    const active = equip.weapon === it;
    fill(active ? color(255, 214, 120) : color(230, 220, 200));
    text((i + 1) + ". " + it + (active ? "  ✓" : ""), px + 40, y);
    fill(180, 170, 150); textSize(11);
    text(weaponDesc(ITEM_DEF[it].form), px + 210, y);
    textSize(14);
    y += 36;
  }

  fill(255, 220, 160); textSize(13); textAlign(LEFT, BOTTOM);
  text("妹妹药囊：饺子 ×" + sisterBag.jiaozi + "　糖瓜 ×" + sisterBag.tanggua + "（残血时自动使用）", px + 40, py + ph - 30);
  pop();
}

// 先按指定字号量文字宽度，避免为了量宽度反复改全局字号
function textWidth2(s, size) {
  const old = textSize();
  textSize(size);
  const w = textWidth(s);
  textSize(old);
  return w;
}

function objectiveText() {
  if (boss) return "用爆竹、窗花、火光驱逐年兽";
  if (monsters.length > 0) return "清光这屋里的祟物（还剩 " + monsters.length + " 只，按空格攻击）";
  const room = currentRoom;
  if (room === "bedroom") return "拿上窗花，从右边的门去过道";
  if (room === "hallway") return "祟物清干净了，从下方的门去客厅";
  if (room === "parents") return "拿走守岁红烛，从下方门回走道";
  if (room === "kitchen") return "和奶奶说话，拿上饺子与鞭炮原料";
  if (room === "living") {
    if (!unlocked.yard) return "靠近父亲按 E 说话，问院子的情况";
    return "下方的门已开，往院子走";
  }
  if (room === "yard") {
    if (!dahuangUnlocked) return "去右上角的狗屋按 E，叫上大黄";
    if (!unlocked.road) return "院里祟物清光后，去下方的村路（狗盆还能试彩蛋）";
    return "从下方的门去村路";
  }
  if (room === "Lstorage") return "拿上成品爆竹，从右边门回院子";
  if (room === "Rstorage") return "拿上喜羊羊窗花，从左边门回院子";
  if (room === "road") return "往路的尽头走，面对年兽";
  return "四处看看，找找年俗道具";
}

function drawInteractHint() {
  const r = ROOMS[currentRoom];
  let near = null, bestD = 1e9;
  for (const it of r.items) {
    if (it.taken) continue;
    const d = dist2(player.x, player.y, it.x, it.y);
    if (d < 90 && d < bestD) { near = it.name; bestD = d; }
  }
  for (const n of r.npcs) {
    if (n.hideIfDahuang && dahuangUnlocked) continue;
    const d = dist2(player.x, player.y, n.x, n.y);
    if (d < 100 && d < bestD) { near = n.name; bestD = d; }
  }
  if (near) {
    push();
    textAlign(CENTER, BOTTOM); textSize(14);
    fill(255, 240, 170, 200 + 55 * sin(frameCount * 0.1));
    text("按 E 与「" + near + "」交互", W / 2, H - 38);
    pop();
    return;
  }

  // 通道不再用文字提示：开着的门靠门洞洒出的暖光引导（见 drawDoors）。
  // 只有走到“锁着的门”跟前，才浮一行小字说明为什么过不去。
  let door = null, dD = 1e9;
  for (const e of r.exits) {
    if (!(e.need && !unlocked[e.need])) continue;          // 只找锁着的门
    const g = doorRect(e);
    const d = dist2(player.x, player.y, g.x + g.w / 2, g.y + g.h / 2);
    if (d < 100 && d < dD) { dD = d; door = e; }
  }
  if (!door) return;

  const tip = door.label + "　还没打开";
  push();
  textAlign(CENTER, CENTER); textSize(14);
  const tw = textWidth(tip) + 34;
  noStroke(); fill(10, 8, 12, 165);
  rect(W / 2 - tw / 2, H - 62, tw, 28, 14);
  fill(color(214, 202, 208, 225));
  text(tip, W / 2, H - 48);
  pop();
}

function showToast(msg) { toast = msg; toastT = 110; }

function drawToast() {
  if (toastT <= 0) return;
  push();
  noStroke(); fill(20, 16, 24, 210);
  rect(W / 2 - 230, H - 112, 460, 40, 8);
  fill(255, 235, 180); textAlign(CENTER, CENTER); textSize(15);
  text(toast, W / 2, H - 92);
  pop();
}

/* ============================ 8. Galgame 对话 ============================ */
function openGal(id) {
  const node = DIALOGS[id];
  if (!node) return;
  done[id] = true;
  gal = { id: id, node: node, li: 0, ci: 0 };
  gameState = "gal";
  playVoice(id, 0, node.lines[0].who);
}

function galAdvance() {
  if (!gal) return;
  const node = gal.node;
  const line = node.lines[gal.li];
  if (gal.ci < line.text.length - 1) { gal.ci = line.text.length; return; }
  gal.li++;
  gal.ci = 0;
  if (gal.li >= node.lines.length) { finishGal(); return; }
  playVoice(gal.id, gal.li, node.lines[gal.li].who);
}

function finishGal() {
  stopVoice();
  const node = gal.node;
  const after = node.after || {};

  if (after.addItems) {
    for (const n of after.addItems) {
      if (items.indexOf(n) < 0) items.push(n);
      if (n === "成品爆竹") ach.firecracker = true;
      routeItem(n);   // 治疗进妹妹药囊；武器进背包，由 C 面板手动切换
    }
    showToast("获得道具：" + after.addItems.join("、"));
  }
  if (after.unlock) for (const k of after.unlock) unlocked[k] = true;
  if (after.unlockDahuang) { dahuangUnlocked = true; ach.dog = true; }
  if (after.eggDone) eggDone = true;

  if (after.ending) { gal = null; endT = 0; gameState = "end"; return; }

  if (after.respawn) {
    player.hp = 100;
    const sp = spawnInDoor(currentRoom, "down");
    player.x = sp.x; player.y = sp.y;
    monsters = []; shots = [];
    respawnRoomMonsters();
  }

  gal = null;
  gameState = "platform";

  if (after.startBoss) { startBoss(); startBattleIntro("boss"); }
}

function respawnRoomMonsters() {
  const r = ROOMS[currentRoom];
  monsters = [];
  battled[currentRoom] = false;   // 复活重生后，再播一次开战横幅
  if (r.monsterCount > 0) monsters = makeMonsters(currentRoom, r.monsterCount);
}

// 按房间配置波次：不同祟有不同血量 / 速度 / 打法
function makeMonsters(roomId, total) {
  const list = [];
  for (let i = 0; i < total; i++) {
    const kind = kindFor(roomId, i, total);
    const stat = MONSTER_STATS[kind];
    list.push({
      x: 200 + i * 170 + random(-30, 30),
      y: 250 + random(-40, 60),
      r: stat.r, hp: stat.hp, maxHp: stat.hp, speed: stat.speed,
      kind: kind, state: "chase", cd: random(40, 100), warnT: 0, hitT: 0
    });
  }
  return list;
}

// 波次构成：过道基础近战；客厅混远程；院子高速 + 远程
function kindFor(roomId, i, total) {
  if (roomId === "living") return i < 2 ? "吐雾" : "游魂";
  if (roomId === "yard") {
    if (i === 0 || i === 1) return "迅影";
    if (i === 2) return "吐雾";
    return "游魂";
  }
  return "游魂";
}

const MONSTER_STATS = {
  "游魂": { hp: 34, speed: 1.15, r: 19, dmg: 9 },
  "吐雾": { hp: 26, speed: 1.0,  r: 17, dmg: 8 },
  "迅影": { hp: 22, speed: 2.0,  r: 16, dmg: 12 },
  "坚甲": { hp: 70, speed: 0.8,  r: 24, dmg: 16 }
};

function updateMonster(m) {
  if (m.hitT > 0) m.hitT--;
  if (m.cd > 0) m.cd--;
  const dx = player.x - m.x, dy = player.y - m.y;
  const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const st = MONSTER_STATS[m.kind] || MONSTER_STATS["游魂"];

  if (m.kind === "吐雾") {
    // 远程：保持距离，拉开了靠近，贴脸了后撤，周期性吐黑雾弹
    if (d > 300) { m.x += dx / d * m.speed; m.y += dy / d * m.speed; }
    else if (d < 160) { m.x -= dx / d * m.speed; m.y -= dy / d * m.speed; }
    if (m.cd <= 0) { shootAt(m.x, m.y, player, 3.2, st.dmg, "fog"); m.cd = 160; }
  } else if (m.kind === "迅影") {
    // 刺客：绕侧游走，预警后疾扑一刀
    if (m.state === "warn") {
      m.warnT--;
      if (m.warnT <= 0) { m.state = "lunge"; m.lungeT = 18; m.lx = dx / d; m.ly = dy / d; }
    } else if (m.state === "lunge") {
      m.x += m.lx * 3.4; m.y += m.ly * 3.4; m.lungeT--;
      if (m.lungeT <= 0) { m.state = "chase"; m.cd = 130; }
    } else {
      m.x += dx / d * m.speed; m.y += dy / d * m.speed;
      if (d < 150 && m.cd <= 0) { m.state = "warn"; m.warnT = 22; }
    }
  } else if (m.kind === "坚甲") {
    // 重装：缓慢逼近，预警后震地范围伤害
    if (m.state === "warn") {
      m.warnT--;
      if (m.warnT <= 0) {
        m.state = "chase"; m.cd = 200;
        if (d < 120 && invul <= 0) hurtPlayer(st.dmg);
      }
    } else {
      m.x += dx / d * m.speed; m.y += dy / d * m.speed;
      if (d < 130 && m.cd <= 0) { m.state = "warn"; m.warnT = 38; }
    }
  } else {
    // 游魂：近身扑击，扑空有硬直
    if (m.state === "warn") {
      m.warnT--;
      if (m.warnT <= 0) { m.state = "pounce"; m.pounceT = 18; m.px = dx / d; m.py = dy / d; }
    } else if (m.state === "pounce") {
      m.x += m.px * 3.2; m.y += m.py * 3.2; m.pounceT--;
      if (m.pounceT <= 0) { m.state = "chase"; m.cd = 120; }
    } else {
      m.x += dx / d * m.speed; m.y += dy / d * m.speed;
      if (d < 120 && m.cd <= 0) { m.state = "warn"; m.warnT = 28; }
    }
  }

  m.x = constrain(m.x, ROOM.x0 + m.r, ROOM.x1 - m.r);
  m.y = constrain(m.y, ROOM.y0 + m.r, ROOM.y1 - m.r);
  if (d < 34 && invul <= 0) hurtPlayer(st.dmg);
}

function drawGal() {
  if (!gal) return;
  const node = gal.node;
  const line = node.lines[gal.li];
  if (!line) return;

  if (gal.ci < line.text.length) gal.ci += 0.8;
  const shownCount = Math.floor(gal.ci);

  if (node.bg) { drawRoomBg(node.bg); noStroke(); fill(4, 4, 10, 165); rect(0, 0, W, H); }
  else background(6, 6, 10);
  drawSnow();

  const speakers = node.speakers || [];
  if (speakers.indexOf("小墨") >= 0) drawPortrait("小墨", 140, 215, line.who === "小墨");
  if (line.who !== "旁白" && CHARS[line.who] && line.who !== "小墨") {
    drawPortrait(line.who, W - 140, 215, true);
  }

  push();
  noStroke(); fill(10, 10, 16, 228);
  rect(50, H - 200, W - 100, 180, 10);
  stroke(200, 170, 120); strokeWeight(2); noFill();
  rect(50, H - 200, W - 100, 180, 10);

  const isNarr = line.who === "旁白";
  const nameTxt = isNarr ? "旁　白" : line.who;
  const col = CHARS[line.who] ? CHARS[line.who].c : [150, 150, 160];
  noStroke(); fill(col[0], col[1], col[2]);
  rect(70, H - 190, 130, 32, 6);
  fill(255); textAlign(CENTER, CENTER); textSize(16);
  text(nameTxt, 135, H - 174);

  textSize(19);
  const wrapped = wrapText(line.text, W - 180);
  let revealLeft = shownCount;
  fill(240, 236, 226); textAlign(LEFT, TOP); textSize(19);
  let ty = H - 146;
  for (const ln of wrapped) {
    const part = ln.slice(0, Math.max(0, revealLeft));
    text(part, 80, ty);
    revealLeft -= ln.length;
    ty += 34;
    if (revealLeft <= 0) break;
  }

  if (line.mood) {
    textAlign(RIGHT, BOTTOM); textSize(13); fill(255, 220, 170, 200);
    text("（" + line.mood + "）", W - 80, H - 48);
  }

  textAlign(RIGHT, BOTTOM); textSize(14);
  fill(255, 240, 200, 170 + 60 * sin(frameCount * 0.09));
  const isLast = (gal.li >= node.lines.length - 1) && (gal.ci >= line.text.length - 1);
  text(isLast ? "▼ 点击结束" : "▼ 点击继续", W - 80, H - 26);
  pop();
}

function drawPortrait(name, cx, cy, active) {
  const c = CHARS[name];
  if (!c) return;
  const img = IMG_P[name];
  push();
  rectMode(CENTER);
  noStroke();
  fill(c.c[0], c.c[1], c.c[2], active ? 235 : 110);
  rect(cx, cy, 190, 250, 12);
  stroke(255, active ? 235 : 60); strokeWeight(2);
  noFill(); rect(cx, cy, 190, 250, 12);

  if (img) {
    // 有立绘：当前说话人全彩，旁听的半透明；大黄是方形坐姿图，不纵向拉伸
    const isDog = name === "大黄";
    const pw = isDog ? 176 : 176, ph = isDog ? 176 : 222;
    const py = isDog ? cy - 96 : cy - 116;
    if (!drawImg(img, cx - pw / 2, py, pw, ph, active ? 1 : 0.45)) {
      noStroke(); fill(255, active ? 255 : 150);
      textAlign(CENTER, CENTER); textSize(34); text(name, cx, cy - 6);
    }
  } else {
    noStroke();
    fill(255, active ? 255 : 150);
    textAlign(CENTER, CENTER); textSize(34);
    text(name, cx, cy - 6);
    textSize(13); fill(255, active ? 220 : 120);
    text("立绘占位", cx, cy + 50);
  }

  // 底部名字牌
  noStroke(); fill(10, 10, 16, 200);
  rect(cx, cy + 106, 120, 30, 6);
  fill(255); textAlign(CENTER, CENTER); textSize(16);
  text(name, cx, cy + 108);
  pop();
}

/* ============================ 9. 结局 ============================ */
function drawEnd() {
  endT++;

  // 停留够 END_AUTO_REPLAY 秒，自动接回开场动画（首尾呼应，一直循环）
  if (END_AUTO_REPLAY > 0 && endT > END_AUTO_REPLAY * 60) { backToIntro(); return; }

  // 结束画面背景：一家人出门拜年的暖雪巷；图没加载好再退回深色夜景
  const endBg = IMG_INTRO["end"];
  if (!(endBg && drawImg(endBg, 0, 0, W, H))) background(6, 6, 10);
  noStroke(); fill(6, 4, 10, 150); rect(0, 0, W, H);
  drawSnow();
  push();
  textAlign(CENTER, CENTER);
  fill(180, 40, 40, 40); ellipse(W / 2, 180, 600, 240);
  textSize(52); fill(235, 220, 200); textStyle(BOLD);
  text("稚火驱年", W / 2, 170);
  textStyle(NORMAL);
  textSize(18); fill(210, 200, 190);
  text("有些英雄，藏在孩童的眼睛里。", W / 2, 265);
  text("他们以童真为火，驱散贪念，守住人间岁岁新年。", W / 2, 300);
  textSize(15); fill(180, 170, 165);
  text("收集道具：" + (items.length ? items.join("、") : "无"), W / 2, 370);
  if (eggDone) { fill(230, 200, 120); text("★ 你触发了隐藏彩蛋：炸狗盆 · 附身喜羊羊的门神", W / 2, 405); }

  // 提示：结局看完自动回到开场动画
  textSize(16); fill(255, 240, 200, 160 + 60 * sin(frameCount * 0.07));
  text("按 R 或点击画面 · 重播开场动画", W / 2, 452);
  if (END_AUTO_REPLAY > 0) {
    const left = Math.max(0, Math.ceil(END_AUTO_REPLAY - endT / 60));
    textSize(13); fill(200, 190, 180, 190);
    text(left + " 秒后自动重播", W / 2, 480);
  }
  pop();
}

/* ============================ 主菜单 ============================ */
function showMenu() {
  menuPanel = "main";
  gameState = "menu";
  audioUnlock();
  setBgm("festival");
}

// 菜单背景图没加载好时的程序化兜底：年夜 + 右侧年兽黑影 + 左侧暖火光 + 火星
function drawMenuFallback() {
  noStroke();
  fill(12, 10, 24); rect(0, 0, W, H);
  // 年兽黑色巨影（右侧）
  fill(28, 12, 18, 230); ellipse(760, 290, 360, 430);
  ellipse(700, 200, 130, 110);
  triangle(660, 160, 690, 88, 724, 160); triangle(726, 160, 772, 80, 802, 160);
  fill(255, 70, 50); ellipse(682, 212, 14, 10); ellipse(732, 212, 14, 10);
  // 左侧暖橙火光
  fill(255, 150, 60, 90); ellipse(220, 300, 320, 320);
  fill(255, 210, 120, 120); ellipse(220, 320, 90, 90);
  // 飞溅火星
  for (let i = 0; i < 40; i++) {
    const x = (i * 137) % W, y = (i * 89) % H;
    fill(255, 180, 90, 150); ellipse(x, y, 3, 3);
  }
}

function drawMenu() {
  menuBtns = [];
  // 强制清屏：先用原生 context 铺满深色，确保上一帧开场画面/字幕不残留
  if (drawingContext) {
    drawingContext.fillStyle = "#0a060c";
    drawingContext.fillRect(0, 0, W, H);
  }
  background(10, 6, 12);

  // 冲击力背景：孩子对同年兽的主视觉；图没加载好就画程序化兜底夜景
  const bg = IMG_INTRO["menu"];
  if (!(bg && drawImg(bg, 0, 0, W, H))) drawMenuFallback();

  // 压一层很淡的整体暗角保证按钮可读；不再压左侧黑幕，完整露出背景
  noStroke(); fill(6, 4, 10, 90); rect(0, 0, W, H);

  push();
  // 标题
  textAlign(CENTER, TOP); textStyle(BOLD);
  fill(255, 226, 150); textSize(46);
  text("稚火驱年", W / 2, 42);
  textStyle(NORMAL); textSize(16); fill(230, 214, 190);
  text("—— 孩童以童真为火，驱散贪念，守住新年 ——", W / 2, 102);

  if (menuPanel === "main") drawMenuMain();
  else drawMenuPanelCard();

  pop();
}

function menuButton(x, y, w, h, label, act, opts) {
  opts = opts || {};
  const hover = mouseX > x && mouseX < x + w && mouseY > y && mouseY < y + h;
  push();
  noStroke();
  fill(hover ? color(190, 60, 48, 230) : color(40, 24, 28, 205));
  rect(x, y, w, h, 10);
  noFill(); stroke(255, 214, 150, hover ? 220 : 90); strokeWeight(1.5);
  rect(x, y, w, h, 10); noStroke();
  fill(opts.color || color(255, 236, 196));
  textAlign(CENTER, CENTER); textSize(opts.size || 18);
  text(label, x + w / 2, y + h / 2);
  pop();
  menuBtns.push({ x, y, w, h, act });
}

function drawMenuMain() {
  const bw = 300, bh = 46, gap = 14;
  const bx = (W - bw) / 2;   // 按钮列整体水平居中
  let by = 150;
  menuButton(bx, by, bw, bh, "开始游戏", "start", { size: 22, color: color(255, 236, 170) }); by += bh + gap;
  menuButton(bx, by, bw, bh, "成就查看", "ach"); by += bh + gap;
  menuButton(bx, by, bw, bh, "内容梗概", "story"); by += bh + gap;
  menuButton(bx, by, bw, bh, "玩法说明", "help"); by += bh + gap;
  menuButton(bx, by, bw, bh, "结束游戏", "exit"); by += bh + gap;

  // BGM 音量一行（随按钮列居中，不超出画面）
  const vy = by;
  const cx = bx + bw / 2;
  push();
  fill(255, 226, 180); textAlign(CENTER, CENTER); textSize(15);
  text("背景音乐", cx, vy + 16);
  pop();
  const cMin = bx + 18, cPlus = bx + bw - 52, cSlider = bx + 62, cSliderW = bw - 124;
  menuButton(cMin, vy + 28, 34, 30, "－", "volDown", { size: 18 });
  menuButton(cPlus, vy + 28, 34, 30, "＋", "volUp", { size: 18 });
  // 音量滑条
  push();
  noStroke(); fill(30, 22, 26, 220); rect(cSlider, vy + 36, cSliderW, 14, 4);
  fill(230, 90, 60); rect(cSlider, vy + 36, cSliderW * bgmVol, 14, 4);
  fill(255, 236, 196); textAlign(CENTER, CENTER); textSize(12);
  text(Math.round(bgmVol * 100) + "%", cSlider + cSliderW / 2, vy + 58);
  pop();
}

function drawMenuPanelCard() {
  const cw = 620, ch = 360, cx = (W - cw) / 2, cy = (H - ch) / 2;
  push();
  noStroke(); fill(14, 10, 16, 232); rect(cx, cy, cw, ch, 14);
  noFill(); stroke(255, 214, 150, 90); rect(cx, cy, cw, ch, 14); noStroke();

  let title = "", lines = [];
  if (menuPanel === "story") {
    title = "内容梗概";
    lines = [
      "年关将至，贪念化成「祟」与年兽，袭扰着村落与宅院。",
      "你是孩子小墨，带上妹妹小羽与大黄，穿堂过院，",
      "寻回剪纸窗花、守岁红烛、成品爆竹与门神之力。",
      "一路驱散各屋的祟物，最终在村路正面击退年兽，",
      "以童真与勇气守住这人间岁岁新年。"
    ];
  } else if (menuPanel === "help") {
    title = "玩法说明";
    lines = [
      "WASD / 方向键 —— 移动；空格 —— 攻击；Shift / K —— 翻滚（带无敌帧）。",
      "C —— 打开行囊，按数字键切换武器；E —— 与人物 / 道具交互。",
      "妹妹小羽会在你血量偏低时自动投喂饺子，治疗过程不会被打断。",
      "清光房间里的祟物，再前往下一间；战斗中 BOSS 战不能逃房。",
      "武器形态各不相同：桃木剑近砍 · 爆竹远程爆炸 · 窗花穿透 ·",
      "红烛射出烛火弹 · 门神福贴为重击符弧；善用翻滚躲避扑击。"
    ];
  } else if (menuPanel === "ach") {
    title = "成就";
    lines = [
      "★ 初入家门 —— 进入游戏",
      "★ 初试锋芒 —— 清光一间屋的祟物",
      "★ 唤来同伴 —— 叫醒院子里的大黄",
      "★ 爆竹在手 —— 拿到成品爆竹",
      "★ 驱退年兽 —— 击败年兽（通关）"
    ];
  } else if (menuPanel === "exit") {
    title = "结束游戏";
    lines = ["感谢游玩《稚火驱年》。", "浏览器无法直接关闭页面，关闭窗口或点下方按钮返回菜单即可。"];
  }

  fill(255, 238, 196); textAlign(CENTER, TOP); textSize(26); textStyle(BOLD);
  text(title, W / 2, cy + 26);
  textStyle(NORMAL); fill(230, 220, 205); textAlign(LEFT, TOP); textSize(16);
  let ty = cy + 80;
  for (const ln of lines) { text(ln, cx + 50, ty); ty += 34; }

  // 成就解锁状态打勾 / 置灰
  if (menuPanel === "ach") {
    const flags = ["home", "chong", "dog", "firecracker", "beast"];
    ty = cy + 80;
    for (const f of flags) {
      fill(ach[f] ? color(255, 214, 120) : color(120, 112, 110));
      text(ach[f] ? "✔" : "✕", cx + cw - 70, ty);
      ty += 34;
    }
  }

  menuButton(cx + cw / 2 - 90, cy + ch - 60, 180, 40, "返回主菜单", "back");
  pop();
}

function menuAction(act) {
  if (act === "start") { startGame(); }
  else if (act === "ach") { menuPanel = "ach"; }
  else if (act === "story") { menuPanel = "story"; }
  else if (act === "help") { menuPanel = "help"; }
  else if (act === "exit") { menuPanel = "exit"; }
  else if (act === "back") { menuPanel = "main"; }
  else if (act === "volUp") { setBgmVol(bgmVol + 0.1); }
  else if (act === "volDown") { setBgmVol(bgmVol - 0.1); }
}

// 回到开场动画（结局之后重播 / 循环演示都走这里）
function backToIntro() {
  gal = null;
  boss = null;
  monsters = [];
  shots = [];
  endT = 0;
  battle = null;
  battled = {};
  gameState = "intro";
  initIntro();
  // 重播开场动画时把开场音乐一起接回去
  introBgmTries = 0;
  tryIntroBgm();
}

/* ============================ 10. 工具 ============================ */
// 图片是否已经加载好（兼容 p5.Image 与原生 Image），用来判断该画画里素材还是代码占位
function imgReady(img) {
  if (!img) return false;
  const isP5 = !!(img.canvas && img.pixelWidth !== undefined);
  return isP5 ? !!(img.canvas && img.canvas.width) : !!(img.complete && img.naturalWidth > 0);
}

// 统一画图：兼容 p5.Image 与原生 HTMLImageElement；图没加载好就返回 false 让调用方回退色块
function drawImg(img, x, y, w, h, alpha) {
  if (!img) return false;
  const isP5 = !!(img.canvas && img.pixelWidth !== undefined);
  const ready = isP5 ? (img.canvas && img.canvas.width) : (img.complete && img.naturalWidth > 0);
  if (!ready) return false;
  const a = (alpha === undefined) ? 1 : alpha;
  drawingContext.globalAlpha = a;
  if (isP5) image(img, x, y, w, h);
  else drawingContext.drawImage(img, x, y, w, h);
  drawingContext.globalAlpha = 1;
  return true;
}

function wrapText(str, maxW) {
  const out = [];
  let cur = "";
  for (const ch of str) {
    if (textWidth(cur + ch) > maxW) { out.push(cur); cur = ch; }
    else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function initSnow() {
  snow = [];
  for (let i = 0; i < 80; i++) {
    snow.push({ x: random(W), y: random(H), r: random(1, 2.6), s: random(0.6, 1.9), d: random(-0.35, 0.25) });
  }
}

function drawSnow() {
  push();
  noStroke(); fill(255, 190);
  for (const f of snow) {
    ellipse(f.x, f.y, f.r * 2);
    f.y += f.s; f.x += f.d;
    if (f.y > H) { f.y = -4; f.x = random(W); }
    if (f.x < 0) f.x = W; if (f.x > W) f.x = 0;
  }
  pop();
}

/* ============================ 11. 输入 ============================ */
function keyPressed() {
  audioUnlock();
  // 开场动画期间按键（比如 F 开全屏）也算一次手势，顺手把开场音乐补播上
  if (gameState === "intro" && AUD && AUD.intro.paused && !introBgmBroken) tryIntroBgm();
  if (gameState === "battle") { battle.t = 150; return; }   // 点击/空格直接开战
  if (gameState === "platform") {
    // C 键：打开 / 关闭背包
    if (key === "c" || key === "C") { bagOpen = !bagOpen; return false; }
    if (bagOpen) {
      // 背包内：数字键切换武器
      const ws = availableWeapons();
      if (key >= "1" && key <= String(ws.length)) {
        equip.weapon = ws[Number(key) - 1];
      }
      return;
    }
    // 攻击键 = 空格（J 保留为备用键，习惯 J 的也能按）
    if (keyCode === 32 || key === " " || key === "j" || key === "J") { doAttack(); return false; }
    // 翻滚：Shift 或 K
    if (keyCode === 16 || key === "k" || key === "K") { doDash(); return false; }
    if (key === "e" || key === "E") doInteract();
  }
  if (gameState === "gal") {
    if (keyCode === 32 || key === " ") { galAdvance(); return false; }
  }
  if (gameState === "end" && (key === "r" || key === "R")) { backToIntro(); return; }
}

function mousePressed() {
  if (gameState === "intro") {
    audioUnlock();
    // 开场音乐被浏览器自动播放策略拦下时（AUD 存在但音乐处于暂停），
    // 这一次点击只负责开声音，不跳过动画；音乐已在播 / 文件损坏 / 无音频环境则照常进入主菜单。
    if (AUD && AUD.intro.paused && !introBgmBroken && introBgmTries < 3) {
      tryIntroBgm();
      if (!AUD.intro.paused) return;   // 本次点击已成功启动音乐
    }
    showMenu(); return;
  }
  audioUnlock();
  if (gameState === "menu") {
    for (const b of menuBtns) {
      if (mouseX > b.x && mouseX < b.x + b.w && mouseY > b.y && mouseY < b.y + b.h) {
        menuAction(b.act); return;
      }
    }
    return;
  }
  if (gameState === "battle") { battle.t = 150; return; }
  if (gameState === "gal") { galAdvance(); return; }
  if (gameState === "end") { backToIntro(); return; }
}
