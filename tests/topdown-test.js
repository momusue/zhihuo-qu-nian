// 俯视角版本冒烟测试
const fs = require("fs");
const vm = require("vm");

const DIR = "C:/Users/Admin（无密码）/Desktop/大战年兽/游戏";
const code = fs.readFileSync(DIR + "/dialogs.js", "utf8") + "\n" + fs.readFileSync(DIR + "/sketch.js", "utf8");

const ctx = {
  console,
  Math, Date, JSON, parseInt, parseFloat, isNaN,
  frameCount: 1,
  keyCode: 0, key: "",
  width: 960, height: 540,
  PI: Math.PI, QUARTER_PI: Math.PI / 4,
  CENTER: "center", LEFT: "left", RIGHT: "right", TOP: "top", BOTTOM: "bottom",
  BOLD: "bold", NORMAL: "normal", CORNER: "corner",
  sin: Math.sin, cos: Math.cos,
  random: (a, b) => (b === undefined ? Math.random() * (a === undefined ? 1 : a) : a + Math.random() * (b - a)),
  lerp: (a, b, t) => a + (b - a) * t,
  constrain: (v, a, b) => Math.max(a, Math.min(b, v)),
  dist: (x1, y1, x2, y2) => Math.hypot(x1 - x2, y1 - y2),
  color: (...a) => ({ a }),
  lerpColor: (c1) => c1,
  background: () => {}, fill: () => {}, noFill: () => {}, stroke: () => {}, noStroke: () => {},
  strokeWeight: () => {}, rectMode: () => {}, textAlign: () => {}, textSize: () => {}, textStyle: () => {}, textFont: () => {},
  rect: () => {}, ellipse: () => {}, triangle: () => {}, line: () => {}, image: () => {},
  circle: () => {}, translate: () => {}, rotate: () => {}, push: () => {}, pop: () => {},
  text: () => {},
  textWidth: (s) => String(s).replace(/[^\x00-\xff]/g, "aa").length * 9.5,
  createCanvas: () => {}, loadImage: () => null,
  Image: function () { return { src: "", complete: false, naturalWidth: 0 }; },
  keyIsDown: (k) => (ctx.__down || []).indexOf(k) >= 0,
  millis: () => Date.now(),
  mousePressed: null, keyPressed: null, setup: null, draw: null,
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);

function ev(expr) { return vm.runInContext(expr, ctx); }
function call(fn) { return ctx[fn](); }

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; console.log("  ✗ " + name + (extra !== undefined ? "  → " + extra : "")); }
}

// 按住某个方向走，直到换房间（或走满 steps）
function walk(key, steps) {
  skipGal();                                   // 先把残留对话/横幅点掉
  const before = ev("currentRoom");
  ctx.__down = [key];
  for (let i = 0; i < (steps || 400); i++) {
    const st = ev("gameState");
    if (st === "battle") { ev("battle = null; gameState = 'platform';"); continue; }  // 跳过开战横幅继续走
    if (st === "gal") { skipGal(); continue; }                                    // 清怪对话播完继续走
    if (st !== "platform") break;
    call("updatePlatform");
    if (ev("currentRoom") !== before) break;
  }
  ctx.__down = [];
  skipGal();
  return ev("currentRoom");
}

// 跳过当前所有对话；顺带跳过开战横幅过场（battle 状态）
function skipGal() {
  let g = 0;
  while (ev("gameState") === "gal" && g++ < 500) { ev("gal.ci = 9999"); call("galAdvance"); }
  if (ev("gameState") === "battle") { ev("battle = null; gameState = 'platform';"); }
  return g;
}

console.log("=== 1. 世界结构 ===");
ok("9 个房间", Object.keys(ev("ROOMS")).length === 9);
ok("过道 4 个门", ev("ROOMS.hallway.exits.length") === 4);
ok("院子 4 个门", ev("ROOMS.yard.exits.length") === 4);
ok("每个门都能对应到房间", ev("Object.values(ROOMS).every(r => r.exits.every(e => !!ROOMS[e.to]))"));

console.log("=== 2. 开局 ===");
call("setup");
ok("setup 后进入 intro", ev("gameState") === "intro");
call("startGame");
ok("开局进 GAL", ev("gameState") === "gal");
ok("GAL 是 bedroom_open", ev("gal.id") === "bedroom_open");
skipGal();
ok("对话结束回 platform", ev("gameState") === "platform");

console.log("=== 3. 四方向移动 ===");
ev("player.x = 480; player.y = 300;");
ctx.__down = [87]; call("updatePlatform");
ok("按 W 向上走", ev("player.y") < 300);
ev("player.x = 480; player.y = 300;");
ctx.__down = [83]; call("updatePlatform");
ok("按 S 向下走", ev("player.y") > 300);
ev("player.x = 480; player.y = 300;");
ctx.__down = [65]; call("updatePlatform");
ok("按 A 向左走", ev("player.x") < 480);
ev("player.x = 480; player.y = 300;");
ctx.__down = [68]; call("updatePlatform");
ok("按 D 向右走", ev("player.x") > 480);
ctx.__down = [];

ev("player.x = 480; player.y = 300;");
ctx.__down = [87]; for (let i = 0; i < 300; i++) call("updatePlatform");
ctx.__down = [];
ok("向上会被墙挡住（不出界）", Math.abs(ev("player.y") - (ev("ROOM.y0") + 17)) < 15, "y=" + ev("player.y"));

console.log("=== 4. 右门 → 过道 ===");
ev("player.x = 700; player.y = 320;");
ok("向右走进过道", walk(68) === "hallway", ev("currentRoom"));
ok("进屋点在门的里侧、不在门触发区", Math.abs(ev("player.x") - (ev("ROOM.x0") + 70)) < 3.5, "x=" + ev("player.x"));
ok("过道刷 3 只怪", ev("monsters.length") === 3, ev("monsters.length"));
// 站着不动 30 帧，不能被反复弹房间
for (let i = 0; i < 30; i++) call("updatePlatform");
ok("进门后站着不动不会乱跳房间", ev("currentRoom") === "hallway", ev("currentRoom"));

// 跳到某个房间（走 switchRoom，保证怪物/对话状态一致）
function enter(room) {
  skipGal();
  ev("currentRoom = '" + room + "'; spawned['" + room + "'] = false; monsters = [];");
  ev("switchRoom('" + room + "', 'up');");
  ev("monsters = [];");   // 穿门测试按已清场处理：战斗锁门只对仍有祟物的房间生效
  skipGal();
}

console.log("=== 5. 四个方向的门 ===");
enter("hallway");
ev("player.x = 480; player.y = 200; doorLock = false;");
ok("向上 → 父母卧室", walk(87) === "parents", ev("currentRoom"));
enter("hallway");
ev("player.x = 480; player.y = 400; doorLock = false;");
ok("向下 → 客厅", walk(83) === "living", ev("currentRoom"));
enter("hallway");
ev("player.x = 800; player.y = 320; doorLock = false;");
ok("向右 → 厨房", walk(68) === "kitchen", ev("currentRoom"));
enter("hallway");
ev("player.x = 160; player.y = 320; doorLock = false;");
ok("向左 → 兄妹卧室", walk(65) === "bedroom", ev("currentRoom"));

console.log("=== 6. 客厅清怪 + 父亲对话 ===");
ev("currentRoom = 'living'; monsters = []; spawned.living = false; cleared.living = false;");
ev("switchRoom('living', 'up');");
skipGal();
ok("客厅刷 4 只怪", ev("monsters.length") === 4, ev("monsters.length"));
ev("player.x = 700; player.y = 300;");
call("doInteract");
ok("未清怪时父亲不给对话", ev("gameState") === "platform" && String(ev("toast")).indexOf("清干净") >= 0, ev("toast"));

ev("monsters.forEach(m => m.hp = 0);");
for (let i = 0; i < 10; i++) { call("updatePlatform"); skipGal(); }
ok("清怪后回到 platform", ev("gameState") === "platform", ev("gameState"));

ev("player.x = 760; player.y = 270; doorLock = false;");
call("doInteract");
ok("靠近父亲按 E 触发对话", ev("gameState") === "gal", ev("gameState"));
skipGal();
ok("对话结束解锁院子", ev("unlocked.yard") === true);

console.log("=== 7. 锁门提示 ===");
ev("unlocked.yard = false; currentRoom = 'living'; player.x = 480; player.y = 400; doorLock = false;");
ok("院门未解锁时走不过去", walk(83) === "living", ev("currentRoom"));
ok("给出「先找父亲」的提示", String(ev("toast")).indexOf("父亲") >= 0, ev("toast"));

console.log("=== 8. 攻击 ===");
ev("unlocked.yard = true; currentRoom = 'living'; player.x = 480; player.y = 300; attackCd = 0;");
ev("monsters = [{x:530,y:300,r:19,hp:34,maxHp:34,speed:1.15,hitT:0}];");
call("doAttack");
ok("J 攻击能扣怪的血", ev("monsters[0].hp") < 34, ev("monsters[0].hp"));
ok("攻击后进入冷却", ev("attackCd") > 0);

console.log("=== 9. 院子 / 狗屋 / 仓库 ===");
ev("unlocked.yard = true; unlocked.road = false; currentRoom = 'living'; player.x = 480; player.y = 400; doorLock = false;");
ok("向下进院子", walk(83) === "yard", ev("currentRoom"));
ev("monsters.forEach(m => m.hp = 0);"); call("updatePlatform"); skipGal();
ev("dahuangUnlocked = false; doorLock = false;");
ev("var dh = ROOMS.yard.npcs.find(n => n.name.indexOf('狗屋') >= 0); player.x = dh.x; player.y = dh.y + 40;");
call("doInteract");
skipGal();
ok("狗屋对话解锁大黄", ev("dahuangUnlocked") === true);

ev("currentRoom = 'yard'; player.x = 150; player.y = 320; doorLock = false;");
ok("向左进左仓库", walk(65) === "Lstorage", ev("currentRoom"));
ev("var fc = ROOMS.Lstorage.items[0]; player.x = fc.x; player.y = fc.y + 40; doorLock = false;");
call("doInteract"); skipGal();
ok("拿到成品爆竹", ev("items").indexOf("成品爆竹") >= 0, ev("items").join("、"));
ev("currentRoom = 'Lstorage'; player.x = 800; player.y = 320; doorLock = false;");
ok("向右回院子", walk(68) === "yard", ev("currentRoom"));
ev("currentRoom = 'yard'; player.x = 820; player.y = 230; doorLock = false;");
ok("向右进右仓库", walk(68) === "Rstorage", ev("currentRoom"));

console.log("=== 10. 渲染不报错 ===");
ev("gameState = 'platform';");
try { for (let i = 0; i < 5; i++) { ctx.frameCount++; call("draw"); } ok("platform 渲染 5 帧", true); }
catch (e) { ok("platform 渲染", false, e.message); }
ev("openGal('hallway_clear');");
try { for (let i = 0; i < 5; i++) { ctx.frameCount++; call("draw"); } ok("gal 渲染 5 帧", true); }
catch (e) { ok("gal 渲染", false, e.message); }
ev("gameState = 'intro';");
try { for (let i = 0; i < 5; i++) { ctx.frameCount++; call("draw"); } ok("intro 渲染 5 帧", true); }
catch (e) { ok("intro 渲染", false, e.message); }

// 开战横幅：自然推进到结束应自动回到 platform，中途不能抛异常（防 pop 撞名这类回归）
ev("startBattleIntro('monster');");
let battleFrames = 0, battleErr = null;
try {
  while (ev("gameState") === "battle" && battleFrames < 300) { ctx.frameCount++; call("draw"); battleFrames++; }
} catch (e) { battleErr = e; }
ok("开战横幅能播完并回到 platform", battleErr === null && ev("gameState") === "platform",
  (battleErr ? battleErr.message : "state=" + ev("gameState") + " frames=" + battleFrames));

console.log("=== 11. 结局后重播开场动画 ===");
// 打完 BOSS 的那个结局对话 → 进 end
ev("gameState = 'end'; endT = 0;");
ok("结局画面能正常渲染", (() => { ctx.frameCount++; call("draw"); return ev("gameState") === "end"; })());

ev("endT = 0;"); ctx.key = "r"; ctx.keyPressed(); ctx.key = "";
ok("按 R 回到开场动画", ev("gameState") === "intro", ev("gameState"));
ok("开场动画从第 1 幕第 1 句开始", ev("introStage") === 0 && ev("introLine") === 0 && ev("introChar") === 0);

ev("gameState = 'end'; endT = 0;");
call("mousePressed");
ok("点击结局画面也回开场动画", ev("gameState") === "intro");

ev("gameState = 'end'; endT = 0;");
let autoFrames = 0;
while (ev("gameState") === "end" && autoFrames < 600) { ctx.frameCount++; call("draw"); autoFrames++; }
ok("结局停留 8 秒后自动重播开场动画", ev("gameState") === "intro" && autoFrames <= 8 * 60 + 5, "用了 " + autoFrames + " 帧");
ok("自动重播时特效/怪物已清干净", ev("monsters.length") === 0 && ev("boss") === null);

// 开场动画播完（或点击）→ 先到主菜单，再从菜单开始新一局
call("mousePressed");
ok("开场动画点击后进入主菜单", ev("gameState") === "menu", ev("gameState"));
ev("menuAction('start')");
ok("主菜单开始游戏进入新一局", ev("gameState") === "gal" && ev("currentRoom") === "bedroom", ev("gameState") + "/" + ev("currentRoom"));

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
