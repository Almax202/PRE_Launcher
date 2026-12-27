// ==================== 每日/每周任务系统 ====================
// 每日任务：每日凌晨 4 点重置（UTC+8），每天随机 8 个（模板池 ≥50）
// 每周任务：每周一凌晨 4 点重置（UTC+8），每周随机 16 个（模板池 ≥50）
// 存储：按账户隔离  key = dailytask_<username>
// 入口：顶部导航栏「每日任务」→ 全屏弹窗（样式自包含，不依赖仓库先打开）

var DAILYTASK_DATA_VERSION = 2;
var DT_DAILY_POOL_SIZE = 8;    // 每天挑选数量
var DT_WEEKLY_POOL_SIZE = 16;  // 每周挑选数量

// ==================== 每日任务模板池（≥50，每天随机选8个）====================
// coinReward ∈ [20, 100]，progressMax ∈ [1, 3]（日常难度略低）
// type: 'auto' 系统自动进度  'manual' 手动触发
var DAILY_TASK_TEMPLATES = [
    // —— 核心操作类（8个基础操作）——
    { id:'d_checkin',    taskKey:'checkin',    name:'每日签到',     icon:'fas fa-calendar-check', color:'#667eea', coinReward:30, progressMax:1, desc:'完成一次每日签到（点击「立即签到」按钮）。' },
    { id:'d_minigame',   taskKey:'minigame',   name:'小游戏达人',   icon:'fas fa-gamepad',        color:'#3498db', coinReward:40, progressMax:1, desc:'启动并游玩任意一个休闲小游戏（进入游戏页即可）。' },
    { id:'d_gacha',      taskKey:'gacha',      name:'抽取好运',     icon:'fas fa-dice-d20',       color:'#9b59b6', coinReward:50, progressMax:1, desc:'在抽卡模拟器中完成任意一次提取（单抽或十连）。' },
    { id:'d_warehouse',  taskKey:'warehouse',  name:'仓库视察',     icon:'fas fa-warehouse',      color:'#2ecc71', coinReward:20, progressMax:1, desc:'打开仓库界面查看道具。' },
    { id:'d_treasure',   taskKey:'treasure',   name:'百宝箱探秘',   icon:'fas fa-box-open',       color:'#e67e22', coinReward:20, progressMax:1, desc:'打开百宝箱页面体验功能。' },
    { id:'d_mail',       taskKey:'mail',       name:'查阅邮件',     icon:'fas fa-envelope',       color:'#1abc9c', coinReward:20, progressMax:1, desc:'打开邮件系统查看消息。' },
    { id:'d_shop',       taskKey:'shop',       name:'商店浏览',     icon:'fas fa-store',          color:'#c0392b', coinReward:30, progressMax:1, desc:'打开商店界面浏览商品。' },

    // —— 次数累加类（progressMax > 1）——
    { id:'d_minigame3',  taskKey:'minigame',   name:'小游戏连击',   icon:'fas fa-gamepad',        color:'#2980b9', coinReward:60, progressMax:3, desc:'游玩任意休闲小游戏累计 3 次。' },
    { id:'d_gacha3',     taskKey:'gacha',      name:'三次抽奖',     icon:'fas fa-dice-d20',       color:'#8e44ad', coinReward:80, progressMax:3, desc:'在抽卡模拟器中完成累计 3 次提取。' },
    { id:'d_warehouse2', taskKey:'warehouse',  name:'仓库常客',     icon:'fas fa-warehouse',      color:'#27ae60', coinReward:40, progressMax:2, desc:'累计打开仓库 2 次。' },
    { id:'d_treasure2',  taskKey:'treasure',   name:'宝箱猎人',     icon:'fas fa-box-open',       color:'#d35400', coinReward:40, progressMax:2, desc:'累计打开百宝箱 2 次。' },
    { id:'d_mail2',      taskKey:'mail',       name:'邮件达人',     icon:'fas fa-envelope',       color:'#16a085', coinReward:40, progressMax:2, desc:'累计打开邮件系统 2 次。' },
    { id:'d_shop2',      taskKey:'shop',       name:'商店老顾客',   icon:'fas fa-store',          color:'#e74c3c', coinReward:40, progressMax:2, desc:'累计打开商店界面 2 次。' },

    // —— 签到类变体 ——
    { id:'d_checkin_early', taskKey:'checkin', name:'早起签到',     icon:'fas fa-sun',            color:'#f1c40f', coinReward:40, progressMax:1, desc:'完成一次每日签到（早鸟版本）。' },
    { id:'d_checkin_streak',taskKey:'checkin', name:'签到达人',    icon:'fas fa-calendar-star',  color:'#e91e63', coinReward:60, progressMax:2, desc:'累计完成 2 次签到（可跨天）。' },

    // —— 小游戏变体 ——
    { id:'d_minigame_fav',  taskKey:'minigame', name:'经典游戏回味', icon:'fas fa-chess',         color:'#27ae60', coinReward:50, progressMax:2, desc:'游玩任意休闲小游戏累计 2 次。' },
    { id:'d_minigame_champ',taskKey:'minigame', name:'休闲大师',     icon:'fas fa-trophy',        color:'#f39c12', coinReward:70, progressMax:3, desc:'游玩任意休闲小游戏累计 3 次。' },

    // —— 抽卡变体 ——
    { id:'d_gacha_ten',     taskKey:'gacha',    name:'欧皇降临',     icon:'fas fa-crown',          color:'#f39c12', coinReward:100,progressMax:1, desc:'完成一次十连抽卡（狂十）。' },
    { id:'d_gacha_single3', taskKey:'gacha',    name:'三次单抽',     icon:'fas fa-dice',           color:'#9b59b6', coinReward:60, progressMax:3, desc:'完成累计 3 次单抽。' },
    { id:'d_gacha_mix',     taskKey:'gacha',    name:'抽取达人',     icon:'fas fa-dice-five',      color:'#8e44ad', coinReward:90, progressMax:2, desc:'完成累计 2 次任意抽卡提取。' },

    // —— 仓库变体 ——
    { id:'d_warehouse_full',taskKey:'warehouse',name:'仓库管理员',   icon:'fas fa-boxes',          color:'#2ecc71', coinReward:60, progressMax:3, desc:'累计打开仓库 3 次。' },

    // —— 百宝箱变体 ——
    { id:'d_treasure_hunt', taskKey:'treasure', name:'寻宝者',       icon:'fas fa-compass',        color:'#e67e22', coinReward:60, progressMax:3, desc:'累计打开百宝箱 3 次。' },

    // —— 邮件变体 ——
    { id:'d_mail_full',     taskKey:'mail',     name:'邮件收发室',   icon:'fas fa-inbox',          color:'#1abc9c', coinReward:60, progressMax:3, desc:'累计打开邮件系统 3 次。' },

    // —— 商店变体 ——
    { id:'d_shop_window',   taskKey:'shop',     name:'逛街达人',     icon:'fas fa-shopping-bag',   color:'#c0392b', coinReward:60, progressMax:3, desc:'累计打开商店界面 3 次。' },

    // —— 组合类（用进度追踪多事件，显示友好文案）——
    { id:'d_all4',      taskKey:'all4',      name:'四巨头',       icon:'fas fa-star',            color:'#f39c12', coinReward:80, progressMax:4, desc:'分别完成签到 / 小游戏 / 抽卡 / 仓库 各 1 次。' },
    { id:'d_mini3gacha2', taskKey:'mini3gacha2', name:'抽玩双线', icon:'fas fa-bolt',           color:'#e91e63', coinReward:90, progressMax:5, desc:'游玩小游戏 3 次 + 抽卡 2 次。' },

    // —— 更多轮换模板 ——
    { id:'d_visit_all',  taskKey:'visit_all', name:'四处逛逛',     icon:'fas fa-map-signs',      color:'#667eea', coinReward:80, progressMax:4, desc:'打开仓库 / 百宝箱 / 邮件 / 商店 各 1 次。' },
    { id:'d_minigame_win', taskKey:'minigame', name:'再来一局',    icon:'fas fa-undo',           color:'#3498db', coinReward:50, progressMax:2, desc:'游玩任意小游戏 2 次。' },
    { id:'d_gacha_collector',taskKey:'gacha',  name:'抽卡收藏家',   icon:'fas fa-layer-group',    color:'#9b59b6', coinReward:70, progressMax:2, desc:'完成 2 次抽卡提取。' },
    { id:'d_checkin_evening',taskKey:'checkin',name:'夜间签到',     icon:'fas fa-moon',           color:'#34495e', coinReward:40, progressMax:1, desc:'完成一次每日签到。' },
    { id:'d_warehouse_check',taskKey:'warehouse',name:'盘库',       icon:'fas fa-clipboard-list', color:'#2ecc71', coinReward:30, progressMax:1, desc:'打开仓库界面。' },
    { id:'d_treasure_open', taskKey:'treasure', name:'开宝箱',       icon:'fas fa-gift',           color:'#e67e22', coinReward:30, progressMax:1, desc:'打开百宝箱。' },
    { id:'d_mail_read',     taskKey:'mail',     name:'看邮件',       icon:'fas fa-envelope-open',  color:'#1abc9c', coinReward:30, progressMax:1, desc:'打开邮件系统。' },
    { id:'d_shop_browse',   taskKey:'shop',     name:'看商品',       icon:'fas fa-tags',           color:'#c0392b', coinReward:30, progressMax:1, desc:'打开商店界面。' },
    { id:'d_task_helper',   taskKey:'taskmaster',name:'任务学徒',    icon:'fas fa-graduation-cap', color:'#f39c12', coinReward:50, progressMax:5, desc:'完成任意 5 个其他每日任务。' },
    { id:'d_task_master',   taskKey:'taskmaster',name:'任务达人',    icon:'fas fa-crown',          color:'#f39c12', coinReward:80, progressMax:5, desc:'完成任意 5 个其他每日任务后可领取。' },
    { id:'d_minigame_happy',taskKey:'minigame',name:'快乐小游戏',   icon:'fas fa-smile',          color:'#3498db', coinReward:40, progressMax:1, desc:'游玩任意休闲小游戏 1 次。' },
    { id:'d_gacha_lucky',   taskKey:'gacha',    name:'幸运抽卡',     icon:'fas fa-dice-one',       color:'#9b59b6', coinReward:40, progressMax:1, desc:'完成一次抽卡提取。' },
    { id:'d_warehouse_peek',taskKey:'warehouse',name:'翻仓库',      icon:'fas fa-search',         color:'#2ecc71', coinReward:20, progressMax:1, desc:'打开仓库界面 1 次。' },
    { id:'d_treasure_peek', taskKey:'treasure', name:'翻宝箱',       icon:'fas fa-search-dollar',  color:'#e67e22', coinReward:20, progressMax:1, desc:'打开百宝箱 1 次。' },
    { id:'d_mail_peek',     taskKey:'mail',     name:'翻邮件',       icon:'fas fa-search-plus',    color:'#1abc9c', coinReward:20, progressMax:1, desc:'打开邮件系统 1 次。' },
    { id:'d_shop_peek',     taskKey:'shop',     name:'翻商店',       icon:'fas fa-search',         color:'#c0392b', coinReward:20, progressMax:1, desc:'打开商店界面 1 次。' },
    { id:'d_gacha2_minigame3',taskKey:'gacha_minigame', name:'玩抽结合', icon:'fas fa-gamepad', color:'#e91e63', coinReward:90, progressMax:5, desc:'抽卡 2 次 + 小游戏 3 次。' },
    { id:'d_visit_mix',     taskKey:'visit_mix',name:'到处走走',     icon:'fas fa-walking',        color:'#667eea', coinReward:70, progressMax:3, desc:'打开仓库 / 邮件 / 商店 各 1 次。' },
    { id:'d_minigame_series',taskKey:'minigame',name:'游戏系列',     icon:'fas fa-list',           color:'#2980b9', coinReward:70, progressMax:3, desc:'游玩 3 次休闲小游戏。' },
    { id:'d_gacha_series',  taskKey:'gacha',    name:'抽卡系列',     icon:'fas fa-list',           color:'#8e44ad', coinReward:90, progressMax:3, desc:'完成 3 次抽卡提取。' },

    // —— 补充模板 ——
    { id:'d_final_round',   taskKey:'gacha',    name:'最后一抽',     icon:'fas fa-dice-one',       color:'#9b59b6', coinReward:40, progressMax:1, desc:'完成一次抽卡提取。' },
    { id:'d_last_check',    taskKey:'checkin',  name:'今日签到',     icon:'fas fa-calendar-days',  color:'#e67e22', coinReward:25, progressMax:1, desc:'完成一次每日签到。' },
    { id:'d_last_visit',    taskKey:'warehouse',name:'最后盘点',     icon:'fas fa-clipboard-check',color:'#27ae60', coinReward:35, progressMax:1, desc:'打开仓库界面盘点。' },
    { id:'d_browsing_round',taskKey:'shop',     name:'再逛一次商店', icon:'fas fa-store',          color:'#e74c3c', coinReward:35, progressMax:1, desc:'再打开一次商店。' },
];

// ==================== 每周任务模板池（≥50，每周随机选16个）====================
// coinReward ∈ [20, 100]，progressMax ∈ [2, 5]（周常难度略高）
var WEEKLY_TASK_TEMPLATES = [
    // —— 高频基础操作 ——
    { id:'w_checkin7',   taskKey:'checkin',   name:'周常签到·七次', icon:'fas fa-calendar-week',  color:'#e67e22', coinReward:60, progressMax:7, desc:'本周内累计完成 7 次每日签到。' },
    { id:'w_minigame10', taskKey:'minigame',  name:'周常游戏·十局', icon:'fas fa-gamepad',        color:'#2980b9', coinReward:80, progressMax:10, desc:'本周内游玩任意休闲小游戏累计 10 次。' },
    { id:'w_minigame5',  taskKey:'minigame',  name:'周常游戏·五局', icon:'fas fa-gamepad',        color:'#3498db', coinReward:50, progressMax:5,  desc:'本周内游玩任意休闲小游戏累计 5 次。' },
    { id:'w_gacha10',    taskKey:'gacha',     name:'周常抽卡·十次', icon:'fas fa-dice-d20',       color:'#8e44ad', coinReward:100,progressMax:10, desc:'本周内完成累计 10 次抽卡提取。' },
    { id:'w_gacha5',     taskKey:'gacha',     name:'周常抽卡·五次', icon:'fas fa-dice',           color:'#9b59b6', coinReward:60, progressMax:5,  desc:'本周内完成累计 5 次抽卡提取。' },
    { id:'w_gacha30',    taskKey:'gacha',     name:'周常抽卡·狂抽', icon:'fas fa-crown',          color:'#f39c12', coinReward:100,progressMax:30, desc:'本周内完成累计 30 次抽卡提取。' },
    { id:'w_warehouse5', taskKey:'warehouse', name:'周常仓库·五次', icon:'fas fa-warehouse',      color:'#27ae60', coinReward:40, progressMax:5,  desc:'本周内累计打开仓库 5 次。' },
    { id:'w_warehouse10',taskKey:'warehouse', name:'周常仓库·十次', icon:'fas fa-boxes',          color:'#2ecc71', coinReward:70, progressMax:10, desc:'本周内累计打开仓库 10 次。' },
    { id:'w_treasure5',  taskKey:'treasure',  name:'周常百宝箱·五次',icon:'fas fa-box-open',      color:'#d35400', coinReward:40, progressMax:5,  desc:'本周内累计打开百宝箱 5 次。' },
    { id:'w_treasure10', taskKey:'treasure',  name:'周常百宝箱·十次',icon:'fas fa-compass',       color:'#e67e22', coinReward:70, progressMax:10, desc:'本周内累计打开百宝箱 10 次。' },
    { id:'w_mail5',      taskKey:'mail',      name:'周常邮件·五次',  icon:'fas fa-envelope',      color:'#16a085', coinReward:40, progressMax:5,  desc:'本周内累计打开邮件系统 5 次。' },
    { id:'w_mail10',     taskKey:'mail',      name:'周常邮件·十次',  icon:'fas fa-inbox',         color:'#1abc9c', coinReward:70, progressMax:10, desc:'本周内累计打开邮件系统 10 次。' },
    { id:'w_shop5',      taskKey:'shop',      name:'周常商店·五次',  icon:'fas fa-store',         color:'#e74c3c', coinReward:40, progressMax:5,  desc:'本周内累计打开商店界面 5 次。' },
    { id:'w_shop10',     taskKey:'shop',      name:'周常商店·十次',  icon:'fas fa-shopping-bag',  color:'#c0392b', coinReward:70, progressMax:10, desc:'本周内累计打开商店界面 10 次。' },

    // —— 签到类变体（每周更难）——
    { id:'w_checkin_half',taskKey:'checkin',  name:'半周全勤',      icon:'fas fa-calendar-alt',  color:'#f39c12', coinReward:40, progressMax:4,  desc:'本周内累计签到 4 天。' },
    { id:'w_checkin_full',taskKey:'checkin',  name:'全周签到',      icon:'fas fa-calendar-star', color:'#e91e63', coinReward:80, progressMax:7,  desc:'本周内累计签到 7 天。' },

    // —— 小游戏挑战 ——
    { id:'w_mini20',     taskKey:'minigame', name:'游戏狂魔',      icon:'fas fa-headset',       color:'#2980b9', coinReward:100,progressMax:20, desc:'本周内游玩任意小游戏 20 次。' },
    { id:'w_mini15',     taskKey:'minigame', name:'游戏达人',      icon:'fas fa-trophy',        color:'#f39c12', coinReward:80, progressMax:15, desc:'本周内游玩任意小游戏 15 次。' },
    { id:'w_mini30',     taskKey:'minigame', name:'游戏大师',      icon:'fas fa-medal',         color:'#e67e22', coinReward:100,progressMax:30, desc:'本周内游玩任意小游戏 30 次。' },

    // —— 抽卡挑战 ——
    { id:'w_gacha50',    taskKey:'gacha',    name:'狂抽五十',      icon:'fas fa-crown',         color:'#f39c12', coinReward:100,progressMax:50, desc:'本周内累计抽卡 50 次。' },
    { id:'w_gacha20',    taskKey:'gacha',    name:'抽卡高手',      icon:'fas fa-layer-group',   color:'#9b59b6', coinReward:90, progressMax:20, desc:'本周内累计抽卡 20 次。' },
    { id:'w_gacha_ten3', taskKey:'gacha',    name:'三连十连',      icon:'fas fa-fire',          color:'#e74c3c', coinReward:100,progressMax:3,  desc:'本周内完成 3 次十连抽卡。' },

    // —— 仓库挑战 ——
    { id:'w_wh20',       taskKey:'warehouse',name:'仓库大户',      icon:'fas fa-database',      color:'#27ae60', coinReward:90, progressMax:20, desc:'本周内累计打开仓库 20 次。' },

    // —— 百宝箱挑战 ——
    { id:'w_tr20',       taskKey:'treasure', name:'寻宝狂人',      icon:'fas fa-gem',          color:'#d35400', coinReward:90, progressMax:20, desc:'本周内累计打开百宝箱 20 次。' },

    // —— 邮件挑战 ——
    { id:'w_mail20',     taskKey:'mail',     name:'邮件狂人',      icon:'fas fa-mail-bulk',    color:'#16a085', coinReward:90, progressMax:20, desc:'本周内累计打开邮件系统 20 次。' },

    // —— 商店挑战 ——
    { id:'w_shop20',     taskKey:'shop',     name:'购物狂人',      icon:'fas fa-cart-arrow-down',color:'#c0392b', coinReward:90, progressMax:20, desc:'本周内累计打开商店 20 次。' },

    // —— 组合挑战 ——
    { id:'w_check_mini', taskKey:'checkin_minigame', name:'签到游玩', icon:'fas fa-tasks',      color:'#e91e63', coinReward:90, progressMax:12, desc:'本周内签到 7 次 + 游玩小游戏 5 次。' },
    { id:'w_mini_gacha', taskKey:'minigame_gacha',   name:'玩抽双修', icon:'fas fa-bolt',        color:'#f39c12', coinReward:100,progressMax:15, desc:'本周内小游戏 10 次 + 抽卡 5 次。' },
    { id:'w_wh_shop',    taskKey:'warehouse_shop',   name:'买卖逛仓', icon:'fas fa-handshake',   color:'#27ae60', coinReward:90, progressMax:15, desc:'本周内仓库 10 次 + 商店 5 次。' },
    { id:'w_allround',   taskKey:'weekly_allround',  name:'全能周常', icon:'fas fa-star',        color:'#f39c12', coinReward:100,progressMax:20, desc:'本周内完成签到 7 次 + 小游戏 5 次 + 抽卡 5 次 + 仓库 3 次。' },

    // —— 周常任务达人奖励 ——
    { id:'w_master10',   taskKey:'weeklytaskmaster', name:'周常新手', icon:'fas fa-graduation-cap', color:'#f39c12', coinReward:60, progressMax:5,  desc:'完成任意 5 个其他每周任务。' },
    { id:'w_master_full',taskKey:'weeklytaskmaster', name:'周常达人', icon:'fas fa-crown',        color:'#f39c12', coinReward:100,progressMax:12, desc:'完成任意 12 个其他每周任务后可领取。' },

    // —— 更多轮换模板 ——
    { id:'w_checkin2',   taskKey:'checkin',  name:'周签到·四天',   icon:'fas fa-calendar-check',color:'#e67e22', coinReward:40, progressMax:4,  desc:'本周签到 4 次。' },
    { id:'w_checkin3',   taskKey:'checkin',  name:'周签到·五天',   icon:'fas fa-calendar-plus', color:'#e67e22', coinReward:50, progressMax:5,  desc:'本周签到 5 次。' },
    { id:'w_mini7',      taskKey:'minigame', name:'周游戏·七局',   icon:'fas fa-gamepad',      color:'#3498db', coinReward:50, progressMax:7,  desc:'本周游玩小游戏 7 次。' },
    { id:'w_gacha7',     taskKey:'gacha',    name:'周抽卡·七次',   icon:'fas fa-dice',         color:'#9b59b6', coinReward:70, progressMax:7,  desc:'本周抽卡 7 次。' },
    { id:'w_gacha15',    taskKey:'gacha',    name:'周抽卡·十五',   icon:'fas fa-dice-d20',     color:'#8e44ad', coinReward:90, progressMax:15, desc:'本周抽卡 15 次。' },
    { id:'w_wh3',        taskKey:'warehouse',name:'周仓库·三次',   icon:'fas fa-warehouse',    color:'#27ae60', coinReward:30, progressMax:3,  desc:'本周打开仓库 3 次。' },
    { id:'w_tr3',        taskKey:'treasure', name:'周宝箱·三次',   icon:'fas fa-box-open',     color:'#d35400', coinReward:30, progressMax:3,  desc:'本周打开百宝箱 3 次。' },
    { id:'w_mail3',      taskKey:'mail',     name:'周邮件·三次',   icon:'fas fa-envelope',     color:'#16a085', coinReward:30, progressMax:3,  desc:'本周打开邮件 3 次。' },
    { id:'w_shop3',      taskKey:'shop',     name:'周商店·三次',   icon:'fas fa-store',        color:'#e74c3c', coinReward:30, progressMax:3,  desc:'本周打开商店 3 次。' },
    { id:'w_mini50',     taskKey:'minigame', name:'游戏狂魔·五十', icon:'fas fa-headset',      color:'2980b9',  coinReward:100,progressMax:50, desc:'本周游玩小游戏 50 次。' },
    { id:'w_gacha_ten5', taskKey:'gacha',    name:'五连十连',       icon:'fas fa-fire',         color:'#e74c3c', coinReward:100,progressMax:5,  desc:'本周完成 5 次十连抽卡。' },
    { id:'w_visit_wh15', taskKey:'warehouse',name:'仓库常客·周',   icon:'fas fa-boxes',        color:'#2ecc71', coinReward:80, progressMax:15, desc:'本周打开仓库 15 次。' },
    { id:'w_visit_tr15', taskKey:'treasure', name:'寻宝达人·周',   icon:'fas fa-compass',      color:'#e67e22', coinReward:80, progressMax:15, desc:'本周打开百宝箱 15 次。' },
    { id:'w_visit_mail15',taskKey:'mail',    name:'邮件达人·周',   icon:'fas fa-inbox',        color:'#1abc9c', coinReward:80, progressMax:15, desc:'本周打开邮件 15 次。' },
    { id:'w_visit_shop15',taskKey:'shop',    name:'购物达人·周',   icon:'fas fa-shopping-bag', color:'#c0392b', coinReward:80, progressMax:15, desc:'本周打开商店 15 次。' },
    { id:'w_combo1',     taskKey:'weekly_combo1', name:'周常·基础组合', icon:'fas fa-bars', color:'#667eea', coinReward:90, progressMax:10, desc:'本周签到 5 次 + 小游戏 5 次。' },
    { id:'w_combo2',     taskKey:'weekly_combo2', name:'周常·进阶组合', icon:'fas fa-bars', color:'#e67e22', coinReward:100,progressMax:15, desc:'本周抽卡 5 次 + 小游戏 5 次 + 仓库 5 次。' },
    { id:'w_combo3',     taskKey:'weekly_combo3', name:'周常·全能组合', icon:'fas fa-star', color:'#f39c12', coinReward:100,progressMax:25, desc:'本周签到 7 次 + 抽卡 5 次 + 仓库 10 次 + 商店 3 次。' },
    { id:'w_mini_gacha5',taskKey:'minigame_gacha',name:'玩抽双刷', icon:'fas fa-gamepad',      color:'#e91e63', coinReward:90, progressMax:12, desc:'本周小游戏 7 次 + 抽卡 5 次。' },
    { id:'w_all5',       taskKey:'weekly_all5', name:'五面出击',       icon:'fas fa-rocket',       color:'#9b59b6', coinReward:100,progressMax:20, desc:'本周签到 4 次 + 小游戏 4 次 + 抽卡 4 次 + 仓库 4 次 + 商店 4 次。' },
];

// ==================== 活跃度系统 ====================
// 每日 / 每周活跃度各自独立计算，互不互通
var DT_DAILY_ACTIVITY_CAP = 100;
var DT_WEEKLY_ACTIVITY_CAP = 1000;

// 每日活跃度层级（合计 350 PRE Coin、330 账户等级经验）
var DT_DAILY_ACTIVITY_TIERS = [
    { value: 10,  coin: 50,  exp: 50  },
    { value: 30,  coin: 50,  exp: 50  },
    { value: 50,  coin: 75,  exp: 50  },
    { value: 80,  coin: 75,  exp: 80  },
    { value: 100, coin: 100, exp: 100 }
];

// 每周活跃度层级（合计 1000 PRE Coin、1000 账户等级经验）
var DT_WEEKLY_ACTIVITY_TIERS = [
    { value: 100,  coin: 100, exp: 150 },
    { value: 200,  coin: 150, exp: 150 },
    { value: 500,  coin: 150, exp: 150 },
    { value: 800,  coin: 300, exp: 200 },
    { value: 1000, coin: 300, exp: 350 }
];

// 单个任务可获得的活跃度：按任务难度（奖励值 + 目标次数）换算
// 日常：13-30，保证 8 个任务全部完成可达到每日上限 100
// 周常：63-100，保证 16 个任务全部完成可达到每周上限 1000（周常高难度任务允许给得更多）
function _dtTaskActivity(tpl, pool) {
    var coin = tpl.coinReward || 20;
    var pm = tpl.progressMax || 1;
    if (pool === 'weekly') {
        return Math.min(100, Math.max(63, Math.round(coin / 2 + pm * 1.2 + 30)));
    }
    return Math.min(30, Math.max(13, Math.round(coin / 7 + pm / 2 + 8)));
}

function _dtGetActivityConfig(pool) {
    if (pool === 'weekly') {
        return { tiers: DT_WEEKLY_ACTIVITY_TIERS, cap: DT_WEEKLY_ACTIVITY_CAP, label: '本周活跃度' };
    }
    return { tiers: DT_DAILY_ACTIVITY_TIERS, cap: DT_DAILY_ACTIVITY_CAP, label: '今日活跃度' };
}

// ==================== 辅助工具 ====================
function _dtGetNow() { return new Date(); }
// 刷新时间统一规则：日常每日凌晨 4 点（UTC+8），周常每周一凌晨 4 点（UTC+8）
// 日期键以凌晨 4 点为一天起点：时间戳回退 4 小时后 +8h 得到 UTC+8 墙钟，取其 UTC 日期（4 点前仍算前一天）
// 注：直接基于绝对时间戳换算（不经过 getTimezoneOffset），与设备时区无关
function _dtUtc8DayKey(d) {
    d = d || _dtGetNow();
    var utc8 = new Date(d.getTime() - 4 * 3600000 + 8 * 3600000);
    return utc8.toISOString().slice(0, 10);
}
function _dtGetMondayKey(d) {
    d = d || _dtGetNow();
    var utc8 = new Date(d.getTime() - 4 * 3600000 + 8 * 3600000); // 周一凌晨 4 点为一周起点，4 点前仍算上周
    var day = utc8.getUTCDay(); // 0=周日
    var diff = day === 0 ? 6 : day - 1;
    var monday = new Date(utc8);
    monday.setUTCDate(utc8.getUTCDate() - diff);
    return monday.toISOString().slice(0, 10);
}
function _dtSeededPick(list, seedStr, n) {
    // 种子随机数：hash(seedStr) → 洗牌 → 取前 n 个
    var h = 2166136261 >>> 0;
    for (var i = 0; i < seedStr.length; i++) {
        h ^= seedStr.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    var seed = h;
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i--) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var j = Math.floor((seed / 0x100000000) * (i + 1));
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr.slice(0, Math.min(n, arr.length));
}

// ==================== 存储 ====================
function _dtGetStorageKey() {
    var user = null;
    try { user = JSON.parse(localStorage.getItem('currentUser') || 'null'); } catch (e) {}
    var name = user ? (user.username || '') : '';
    // 兼容旧版单账户存储（无 currentUser 时用 dailytask）
    return name ? ('dailytask_' + name) : 'dailytask';
}

function _dtGetData() {
    try {
        var raw = localStorage.getItem(_dtGetStorageKey());
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (e) { return null; }
}

function _dtSaveData(data) {
    localStorage.setItem(_dtGetStorageKey(), JSON.stringify(data));
}

function _dtCreateTaskEntry(tpl, pool) {
    var isMaster = (pool === 'weekly')
        ? (tpl.taskKey === 'weeklytaskmaster')
        : (tpl.taskKey === 'taskmaster');
    return {
        id: tpl.id,
        template: tpl,
        progress: 0,
        completed: false,
        claimed: false,
        dynamicProgressMax: isMaster,
        activity: _dtTaskActivity(tpl, pool)
    };
}

function _dtInitData() {
    var todayKey = _dtUtc8DayKey();
    var weekKey = _dtGetMondayKey();
    var dailyPool = _dtSeededPick(DAILY_TASK_TEMPLATES, todayKey, DT_DAILY_POOL_SIZE);
    var weeklyPool = _dtSeededPick(WEEKLY_TASK_TEMPLATES, weekKey, DT_WEEKLY_POOL_SIZE);
    return {
        version: DAILYTASK_DATA_VERSION,
        date: todayKey,
        weekKey: weekKey,
        dailyPool: dailyPool.map(function(t) { return _dtCreateTaskEntry(t, 'daily'); }),
        weeklyPool: weeklyPool.map(function(t) { return _dtCreateTaskEntry(t, 'weekly'); }),
        dailyActivity: 0,
        weeklyActivity: 0,
        dailyClaimedTiers: [],
        weeklyClaimedTiers: [],
        checkinActivityDate: null,
        activeTab: 'daily'
    };
}

function getDailyTaskData() {
    var data = _dtGetData();
    var todayKey = _dtUtc8DayKey();
    var weekKey = _dtGetMondayKey();
    var needsSave = false;
    if (!data || data.version !== DAILYTASK_DATA_VERSION) {
        data = _dtInitData();
        needsSave = true;
    } else {
        // 每日刷新（活跃度与层级领取记录随之重置）
        if (data.date !== todayKey) {
            data.date = todayKey;
            data.dailyPool = _dtSeededPick(DAILY_TASK_TEMPLATES, todayKey, DT_DAILY_POOL_SIZE).map(function(t) {
                return _dtCreateTaskEntry(t, 'daily');
            });
            data.dailyActivity = 0;
            data.dailyClaimedTiers = [];
            data.checkinActivityDate = null;
            needsSave = true;
        }
        // 每周刷新（活跃度与层级领取记录随之重置）
        if (data.weekKey !== weekKey) {
            data.weekKey = weekKey;
            data.weeklyPool = _dtSeededPick(WEEKLY_TASK_TEMPLATES, weekKey, DT_WEEKLY_POOL_SIZE).map(function(t) {
                return _dtCreateTaskEntry(t, 'weekly');
            });
            data.weeklyActivity = 0;
            data.weeklyClaimedTiers = [];
            needsSave = true;
        }
        // 旧数据兼容：补齐活跃度字段与任务活跃度数值
        var firstActivityInit = (typeof data.dailyActivity !== 'number');
        if (firstActivityInit) { data.dailyActivity = 0; needsSave = true; }
        if (typeof data.weeklyActivity !== 'number') { data.weeklyActivity = 0; needsSave = true; }
        if (!Array.isArray(data.dailyClaimedTiers)) { data.dailyClaimedTiers = []; needsSave = true; }
        if (!Array.isArray(data.weeklyClaimedTiers)) { data.weeklyClaimedTiers = []; needsSave = true; }
        if (typeof data.checkinActivityDate === 'undefined') { data.checkinActivityDate = null; needsSave = true; }
        data.dailyPool.forEach(function(t) {
            if (typeof t.activity !== 'number') {
                t.activity = _dtTaskActivity(t.template, 'daily');
                needsSave = true;
            }
        });
        data.weeklyPool.forEach(function(t) {
            if (typeof t.activity !== 'number') {
                t.activity = _dtTaskActivity(t.template, 'weekly');
                needsSave = true;
            }
        });
        // 首次接入活跃度系统时，已领取的任务恢复为可领取，便于用活跃度重新结算
        if (firstActivityInit) {
            data.dailyPool.forEach(function(t) { t.claimed = false; });
            data.weeklyPool.forEach(function(t) { t.claimed = false; });
        }
    }
    if (needsSave) _dtSaveData(data);
    return data;
}

// ==================== 进度更新（对外暴露）====================
// 兼容旧 API：dailyTaskMarkProgress('checkin') — 默认日常
// 新 API：dailyTaskMarkProgress('checkin', 'weekly') — 指定周常
function dailyTaskMarkProgress(taskKey, pool) {
    var data = getDailyTaskData();
    var pools = [];
    if (pool === 'daily') pools.push('daily');
    else if (pool === 'weekly') pools.push('weekly');
    else pools.push('daily', 'weekly'); // 未指定时两边都尝试
    pools.forEach(function(poolName) {
        var list = poolName === 'daily' ? data.dailyPool : data.weeklyPool;
        list.forEach(function(t) {
            if (t.claimed) return;
            var tpl = t.template;
            if (tpl.taskKey !== taskKey) return;
            // 组合类 task：内部解析
            var delta = 1;
            if (taskKey === 'all4') {
                // 需要分别触发  checkin/minigame/gacha/warehouse  → 这些会各自触发一次
                delta = 0; // 由各子任务完成时推进
                // 此处不处理
            }
            if (taskKey === 'checkin_minigame') {
                // 每日签到类 + 小游戏类 混合 key —— 这里只在 checkin 事件时才 +1
                // 简化处理：由 dailyTaskMarkProgress('checkin') 和 ('minigame') 各自推进
                delta = 0;
            }
            if (delta > 0) {
                t.progress = Math.min(t.progress + delta, tpl.progressMax);
                if (t.progress >= tpl.progressMax) t.completed = true;
            }
        });
    });
    // task_master 动态计算：已完成其他任务数
    function _recalcMaster(list) {
        var othersDone = list.filter(function(x) {
            return x.dynamicProgressMax && x.template.taskKey !== 'taskmaster' && x.template.taskKey !== 'weeklytaskmaster';
        });
        // task_master 任务的 progressMax = 「其他总池 - master 数」
        list.forEach(function(t) {
            if (!t.dynamicProgressMax) return;
            var isDailyMaster = t.template.taskKey === 'taskmaster';
            var isWeeklyMaster = t.template.taskKey === 'weeklytaskmaster';
            if (!isDailyMaster && !isWeeklyMaster) return;
            var otherPool = list.filter(function(x) {
                if (x === t) return false;
                return !x.dynamicProgressMax && !x.claimed;
            });
            // 动态 progressMax 展示
            var done = list.filter(function(x) {
                return !x.dynamicProgressMax && x.completed;
            }).length;
            t.progress = Math.min(done, otherPool.length);
            if (t.progress >= t.template.progressMax) t.completed = true;
        });
    }
    _recalcMaster(data.dailyPool);
    _recalcMaster(data.weeklyPool);
    _dtSaveData(data);
    // 尝试刷新弹窗（如果正在显示）
    if (document.getElementById('dailyTaskModal')) {
        try { renderDailyTasksUI(); } catch (e) {}
    }
}

// 特殊：在签到事件里 dailyTaskMarkProgress('checkin')，组合任务要同时累计
// 组合类 taskKey 特殊标记 —— 我们需要覆盖一下：让 checkin/minigame/gacha 推进对应组合任务
(function _dtPatchComboMark() {
    // 记录每个 taskKey 对应的组合类引用
    var comboMap = {
        'checkin': ['d_all4', 'w_check_mini', 'w_combo1', 'w_combo2', 'w_combo3', 'w_all5'],
        'minigame': ['d_all4', 'd_mini3gacha2', 'w_check_mini', 'w_mini_gacha', 'w_mini_gacha5', 'w_combo1', 'w_combo2', 'w_combo3', 'w_all5'],
        'gacha':    ['d_all4', 'd_mini3gacha2', 'd_gacha2_minigame3', 'w_mini_gacha', 'w_combo2', 'w_combo3', 'w_all5'],
        'warehouse':['d_all4', 'd_visit_all', 'w_wh_shop', 'w_combo2', 'w_combo3', 'w_all5'],
        'treasure': ['d_visit_all', 'w_all5'],
        'mail':     ['d_visit_all', 'w_all5'],
        'shop':     ['d_visit_all', 'w_wh_shop', 'w_combo3', 'w_all5']
    };
    var _orig = dailyTaskMarkProgress;
    dailyTaskMarkProgress = function(taskKey, pool) {
        // 先推进所有组合任务（遍历 dailyPool + weeklyPool 中 id 在 comboMap[taskKey] 里的）
        var data = getDailyTaskData();
        function tryCombo(list, comboIds) {
            list.forEach(function(t) {
                if (t.claimed || t.completed) return;
                if (comboIds.indexOf(t.id) < 0) return;
                var tpl = t.template;
                // 组合任务使用 progressMax 作为总次数（每日版：4 类各一次 → 4；weekly_allround: 20）
                t.progress = Math.min(t.progress + 1, tpl.progressMax);
                if (t.progress >= tpl.progressMax) t.completed = true;
            });
        }
        if (comboMap[taskKey]) {
            if (pool !== 'weekly') tryCombo(data.dailyPool, comboMap[taskKey]);
            if (pool !== 'daily') tryCombo(data.weeklyPool, comboMap[taskKey]);
        }
        // 然后调用原逻辑
        _orig(taskKey, pool);
    };
})();

// ==================== 领取任务活跃度 ====================
var _dtQuietClaim = false; // 一键领取时静默单条提示，只汇总一次
function dtClaimReward(taskId, pool) {
    var data = getDailyTaskData();
    var isWeekly = pool === 'weekly';
    var list = isWeekly ? data.weeklyPool : data.dailyPool;
    var t = list.find(function(x) { return x.id === taskId; });
    if (!t) return false;
    if (!t.completed || t.claimed) return false;
    var gain = t.activity || 0;
    var cap = isWeekly ? DT_WEEKLY_ACTIVITY_CAP : DT_DAILY_ACTIVITY_CAP;
    var cur = isWeekly ? (data.weeklyActivity || 0) : (data.dailyActivity || 0);
    var next = Math.min(cap, cur + gain);
    var added = next - cur;
    if (isWeekly) data.weeklyActivity = next;
    else data.dailyActivity = next;
    t.claimed = true;
    _dtSaveData(data);
    // 刷新
    if (document.getElementById('dailyTaskModal')) renderDailyTasksUI();
    if (typeof showToast === 'function' && !_dtQuietClaim) {
        if (added > 0) {
            showToast({
                type: 'success',
                title: '活跃度 +' + added,
                message: '已完成「' + t.template.name + '」，当前' + (isWeekly ? '本周' : '今日') + '活跃度 ' + next + ' / ' + cap
            });
        } else {
            showToast({
                type: 'info',
                title: '活跃度已达上限',
                message: (isWeekly ? '本周' : '今日') + '活跃度已达到 ' + cap + ' 上限'
            });
        }
    }
    return true;
}

// 领取活跃度层级奖励（PRE Coin + 账户等级经验，经验值不受任何倍率加成影响）
function dtClaimActivityTier(tierValue, pool) {
    var data = getDailyTaskData();
    var isWeekly = pool === 'weekly';
    var cfg = _dtGetActivityConfig(pool);
    var tier = cfg.tiers.find(function(x) { return x.value === tierValue; });
    if (!tier) return false;
    var claimedList = isWeekly ? (data.weeklyClaimedTiers || []) : (data.dailyClaimedTiers || []);
    if (claimedList.indexOf(tierValue) !== -1) return false;
    var cur = isWeekly ? (data.weeklyActivity || 0) : (data.dailyActivity || 0);
    if (cur < tier.value) return false;

    if (typeof addPreCoin === 'function') {
        addPreCoin(tier.coin, (isWeekly ? '每周活跃度 ' : '每日活跃度 ') + tier.value + ' 层级奖励');
    }
    _dtAddAccountExpNoBoost(tier.exp);

    claimedList.push(tierValue);
    if (isWeekly) data.weeklyClaimedTiers = claimedList;
    else data.dailyClaimedTiers = claimedList;
    _dtSaveData(data);
    if (document.getElementById('dailyTaskModal')) renderDailyTasksUI();
    if (typeof showToast === 'function') {
        showToast({
            type: 'success',
            title: '活跃度奖励已领取',
            message: '获得 ' + tier.coin + ' PRE Coin、' + tier.exp + ' 账户等级经验（经验值不受倍率加成影响）'
        });
    }
    return true;
}

// 账户等级经验（固定值发放，不经过经验倍率 / 加成卡结算）
function _dtAddAccountExpNoBoost(amount) {
    amount = Math.round(amount || 0);
    if (amount <= 0) return;
    var currentUser = null;
    try { currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}'); } catch (e) { currentUser = {}; }
    var username = currentUser && currentUser.username;
    if (!username) return;
    var users = [];
    try { users = JSON.parse(localStorage.getItem('registeredUsers') || '[]'); } catch (e) { users = []; }
    var foundUser = users.find(function(u) { return u.username === username; });
    if (!foundUser) return;

    if (!foundUser.gameData) foundUser.gameData = {};
    if (foundUser.gameData.level === undefined) foundUser.gameData.level = 1;
    if (foundUser.gameData.totalExp === undefined) foundUser.gameData.totalExp = 0;
    if (foundUser.gameData.exp === undefined) foundUser.gameData.exp = 0;

    var level = foundUser.gameData.level;
    var totalExp = foundUser.gameData.totalExp + amount;
    var expInLevel = foundUser.gameData.exp + amount;
    var maxLevel = (typeof window.MAX_LEVEL === 'number') ? window.MAX_LEVEL : 60;

    function _expNeed(lv) {
        if (typeof window.getExpRequiredForLevel === 'function') return window.getExpRequiredForLevel(lv);
        if (lv >= maxLevel) return 0;
        if (lv >= 50) return 2000 + (lv + 5) * 80;
        if (lv >= 20) return 1500 + (lv + 5) * 60;
        return 1000 + (lv + 3) * 50;
    }
    while (level < maxLevel && expInLevel >= _expNeed(level)) {
        expInLevel -= _expNeed(level);
        level++;
    }

    foundUser.gameData.level = level;
    foundUser.gameData.totalExp = totalExp;
    foundUser.gameData.exp = expInLevel;
    foundUser.gameData.expToNext = _expNeed(level);
    localStorage.setItem('registeredUsers', JSON.stringify(users));

    if (typeof window.updateLevelCard === 'function') {
        var fresh = users.find(function(u) { return u.username === username; });
        if (fresh) window.updateLevelCard(fresh);
    }
}

function dtClaimAll() {
    var data = getDailyTaskData();
    var pool = data.activeTab || 'daily';
    var list = pool === 'weekly' ? data.weeklyPool : data.dailyPool;
    var count = 0;
    _dtQuietClaim = true;
    list.forEach(function(t) {
        if (t.completed && !t.claimed) {
            dtClaimReward(t.id, pool);
            count++;
        }
    });
    _dtQuietClaim = false;
    return count;
}

// ==================== 每日签到活跃度（固定每日 +10，仅计入日常活跃度） ====================
var DT_CHECKIN_ACTIVITY_REWARD = 10;

// 今日签到活跃度是否已领取
function hasClaimedCheckinActivityToday() {
    var data = getDailyTaskData();
    return data.checkinActivityDate === data.date;
}

// 领取今日签到活跃度：固定 +10，不受连签/断签/活动影响，不计入周常活跃度
// 返回本次实际增加的活跃度（达到每日上限时为 0）
function claimCheckinActivityReward() {
    var data = getDailyTaskData();
    if (data.checkinActivityDate === data.date) return 0;
    var cur = data.dailyActivity || 0;
    var next = Math.min(DT_DAILY_ACTIVITY_CAP, cur + DT_CHECKIN_ACTIVITY_REWARD);
    var added = next - cur;
    data.dailyActivity = next;
    data.checkinActivityDate = data.date;
    _dtSaveData(data);
    if (document.getElementById('dailyTaskModal')) renderDailyTasksUI();
    return added;
}

// ==================== 开发者工具 ====================
function isDailyTaskDevMode() {
    var user = null;
    try { user = JSON.parse(localStorage.getItem('currentUser') || 'null'); } catch (e) {}
    var name = user ? (user.username || '') : '';
    if (!name) return false;
    try {
        var dm = JSON.parse(localStorage.getItem('devModeData') || '{}');
        return !!(dm[name] && dm[name].enabled) || !!(dm['__global__'] && dm['__global__'].enabled);
    } catch (e) { return false; }
}

// 一键完成每日/每周任务所有活跃度：任务全部完成，活跃度直接拉满到对应上限
function dtDevComplete(pool) {
    var data = getDailyTaskData();
    var isWeekly = pool === 'weekly';
    var list = isWeekly ? data.weeklyPool : data.dailyPool;
    list.forEach(function(t) {
        t.progress = t.template.progressMax;
        t.completed = true;
        t.claimed = true;
    });
    if (isWeekly) data.weeklyActivity = DT_WEEKLY_ACTIVITY_CAP;
    else data.dailyActivity = DT_DAILY_ACTIVITY_CAP;
    _dtSaveData(data);
    if (document.getElementById('dailyTaskModal')) renderDailyTasksUI();
}

// 重置每日/每周任务所有活跃度：活跃度归零，所有活跃度层级恢复为未领取状态
function dtDevResetActivity(pool) {
    var data = getDailyTaskData();
    var isWeekly = pool === 'weekly';
    var list = isWeekly ? data.weeklyPool : data.dailyPool;
    list.forEach(function(t) { t.claimed = false; });
    if (isWeekly) {
        data.weeklyActivity = 0;
        data.weeklyClaimedTiers = [];
    } else {
        data.dailyActivity = 0;
        data.dailyClaimedTiers = [];
    }
    _dtSaveData(data);
    if (document.getElementById('dailyTaskModal')) renderDailyTasksUI();
    if (typeof showToast === 'function') {
        showToast({
            type: 'success',
            title: '活跃度已重置',
            message: (isWeekly ? '每周' : '每日') + '活跃度已归零，所有活跃度层级已恢复为未领取状态'
        });
    }
}

// 一键完成所有每日/每周任务（不直接发放活跃度，活跃度仍按任务领取）
function dtDevCompleteAllTasks() {
    var data = getDailyTaskData();
    [data.dailyPool, data.weeklyPool].forEach(function(list) {
        list.forEach(function(t) {
            t.progress = t.template.progressMax;
            t.completed = true;
        });
    });
    _dtSaveData(data);
    if (document.getElementById('dailyTaskModal')) renderDailyTasksUI();
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '任务已全部完成', message: '所有每日/每周任务已标记为已完成' });
    }
}

// 重置所有每日/每周任务完成状态（进度、完成、领取状态全部归零，活跃度不受影响）
function dtDevResetAllTaskStates() {
    var data = getDailyTaskData();
    [data.dailyPool, data.weeklyPool].forEach(function(list) {
        list.forEach(function(t) {
            t.progress = 0;
            t.completed = false;
            t.claimed = false;
        });
    });
    _dtSaveData(data);
    if (document.getElementById('dailyTaskModal')) renderDailyTasksUI();
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '任务状态已重置', message: '所有每日/每周任务已恢复为未完成状态' });
    }
}

// ==================== 弹窗样式（自包含，复制自仓库并作用域化）====================
function _dtInjectCSS() {
    if (document.getElementById('dailytask-style')) return;
    var css = `
        /* ====== 仓库 wh-* 基础样式（作用域到 #dailyTaskModal）====== */
        #dailyTaskModal {
            background: rgba(0, 0, 0, 0.85);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            display: none;
            position: fixed; inset: 0; z-index: 9998;
            align-items: stretch; justify-content: stretch;
        }
        #dailyTaskModal.show { display: flex; animation: dtlFadeIn 0.25s ease; }
        @keyframes dtlFadeIn { from{opacity:0} to{opacity:1} }
        #dailyTaskModal .wh-fullscreen {
            width: 100%; height: 100%;
            display: flex; flex-direction: column;
            background: #f5f6fa; overflow: hidden;
        }
        #dailyTaskModal .wh-header {
            display: flex; align-items: center; gap: 20px;
            padding: 18px 40px; background: white;
            border-bottom: 1px solid rgba(0,0,0,0.08); flex-shrink: 0;
        }
        #dailyTaskModal .wh-title { display: flex; align-items: center; gap: 12px; }
        #dailyTaskModal .wh-title i { font-size: 22px; color: #667eea; }
        #dailyTaskModal .wh-title h2 { margin: 0; font-size: 20px; color: #333; }
        #dailyTaskModal .wh-stats { display: flex; align-items: center; gap: 16px; margin-left: auto; flex-wrap: wrap; justify-content: flex-end; }
        #dailyTaskModal .wh-stat { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: #888; }
        #dailyTaskModal .wh-stat b { color: #667eea; }
        #dailyTaskModal .wh-close {
            width: 36px; height: 36px; border: none; border-radius: 50%;
            background: rgba(0,0,0,0.05); color: #666; font-size: 15px;
            cursor: pointer; transition: all 0.25s ease; flex-shrink: 0;
        }
        #dailyTaskModal .wh-close:hover { background: #667eea; color: white; transform: rotate(90deg); }
        #dailyTaskModal .wh-toolbar {
            display: flex; align-items: center; gap: 10px;
            padding: 14px 40px; background: white;
            border-bottom: 1px solid rgba(0,0,0,0.06);
            flex-shrink: 0; flex-wrap: wrap;
        }
        #dailyTaskModal .wh-tab {
            display: inline-flex; align-items: center; gap: 6px;
            padding: 7px 16px; border: 1.5px solid rgba(102,126,234,0.25);
            border-radius: 20px; background: transparent; color: #666;
            font-size: 13px; cursor: pointer; transition: all 0.25s ease;
        }
        #dailyTaskModal .wh-tab:hover { border-color: #667eea; color: #667eea; }
        #dailyTaskModal .wh-tab.active {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            border-color: transparent; color: white;
        }
        #dailyTaskModal .wh-content {
            flex: 1; overflow-y: auto; padding: 24px 40px;
            display: grid; gap: 16px; align-content: start;
            grid-template-columns: repeat(4, 1fr);
        }

        /* ====== 活跃度侧边栏 ====== */
        #dailyTaskModal .dt-body { flex: 1; display: flex; min-height: 0; overflow: hidden; }
        #dailyTaskModal .dt-activity-sidebar {
            width: 276px; flex-shrink: 0; box-sizing: border-box;
            padding: 22px 18px 26px; background: white;
            border-right: 1px solid rgba(0, 0, 0, 0.06);
            overflow-y: auto; display: flex; flex-direction: column; gap: 14px;
            scrollbar-width: thin; scrollbar-color: rgba(102,126,234,0.5) transparent;
        }
        #dailyTaskModal .dt-activity-head {
            display: flex; align-items: center; justify-content: space-between; gap: 10px;
        }
        #dailyTaskModal .dt-activity-title {
            display: inline-flex; align-items: center; gap: 7px;
            font-size: 15px; font-weight: bold; color: #333;
        }
        #dailyTaskModal .dt-activity-title i { color: #f39c12; }
        #dailyTaskModal .dt-activity-number { font-size: 12px; color: #999; }
        #dailyTaskModal .dt-activity-number b { font-size: 18px; color: #f39c12; margin-right: 3px; }
        #dailyTaskModal .dt-activity-bar {
            height: 7px; border-radius: 6px; background: #f0f0f4; overflow: hidden;
        }
        #dailyTaskModal .dt-activity-bar-fill {
            height: 100%; border-radius: 6px;
            background: linear-gradient(90deg, #f7b733 0%, #f39c12 60%, #e67e22 100%);
            transition: width 0.35s ease;
        }
        #dailyTaskModal .dt-activity-note {
            font-size: 11px; color: #999; line-height: 1.6;
            background: rgba(243, 156, 18, 0.08); border-radius: 10px;
            padding: 8px 10px;
        }
        #dailyTaskModal .dt-activity-note i { color: #f39c12; margin-right: 4px; }
        #dailyTaskModal .dt-activity-list {
            flex: 1 1 auto; min-height: 0;
            display: flex; flex-direction: column;
        }
        #dailyTaskModal .dt-activity-node {
            position: relative; display: flex; align-items: flex-start; gap: 12px;
            flex: 1 1 0; min-height: 58px; padding: 0;
        }
        /* 层级之间的竖向连接线 */
        #dailyTaskModal .dt-activity-node:not(:last-child)::after {
            content: ''; position: absolute; left: 17px; top: 38px; bottom: 0;
            width: 2px; border-radius: 2px; background: #e9eaf2;
        }
        #dailyTaskModal .dt-activity-node.reached:not(:last-child)::after,
        #dailyTaskModal .dt-activity-node.claimed:not(:last-child)::after {
            background: linear-gradient(180deg, #f7b733 0%, #f39c12 100%);
        }
        #dailyTaskModal .dt-activity-circle {
            position: relative; z-index: 1; flex-shrink: 0;
            width: 36px; height: 36px; border-radius: 50%;
            display: inline-flex; align-items: center; justify-content: center;
            border: 2px solid #e2e3ee; background: white; color: #b8bacb;
            font-size: 14px; cursor: pointer; transition: all 0.25s ease;
            padding: 0;
        }
        #dailyTaskModal .dt-activity-node.reached .dt-activity-circle {
            border-color: transparent; color: white;
            background: linear-gradient(135deg, #f7b733 0%, #f39c12 100%);
            box-shadow: 0 4px 12px rgba(243, 156, 18, 0.35);
            animation: dtActivityPulse 2s ease-in-out infinite;
        }
        #dailyTaskModal .dt-activity-node.reached .dt-activity-circle:hover { transform: scale(1.08); }
        #dailyTaskModal .dt-activity-node.claimed .dt-activity-circle {
            border-color: transparent; color: white;
            background: linear-gradient(135deg, #2ecc71 0%, #27ae60 100%);
            box-shadow: 0 4px 12px rgba(46, 204, 113, 0.28);
            animation: none;
        }
        #dailyTaskModal .dt-activity-node.locked .dt-activity-circle:hover {
            border-color: rgba(243, 156, 18, 0.5); color: #f39c12;
        }
        @keyframes dtActivityPulse {
            0%, 100% { box-shadow: 0 4px 12px rgba(243, 156, 18, 0.3); }
            50% { box-shadow: 0 4px 18px rgba(243, 156, 18, 0.55); }
        }
        #dailyTaskModal .dt-activity-info { flex: 1; min-width: 0; padding-top: 2px; }
        #dailyTaskModal .dt-activity-value {
            display: flex; align-items: center; gap: 6px;
            font-size: 13px; font-weight: bold; color: #444;
        }
        #dailyTaskModal .dt-activity-state {
            font-size: 10px; font-weight: normal; color: #aaa;
        }
        #dailyTaskModal .dt-activity-state.ready { color: #e67e22; }
        #dailyTaskModal .dt-activity-reward { font-size: 11px; color: #999; margin-top: 3px; }
        #dailyTaskModal .dt-activity-reward i { font-size: 10px; margin-right: 2px; }
        #dailyTaskModal .dt-activity-reward i.fa-coins { color: #f1c40f; }
        #dailyTaskModal .dt-activity-reward i.fa-star { color: #8fa0ff; margin-left: 6px; }
        /* 点击未达成层级时的奖励预览气泡 */
        #dailyTaskModal .dt-activity-bubble {
            position: absolute; right: 0; left: auto; top: 42px; z-index: 20;
            width: 200px; max-width: 100%; box-sizing: border-box; padding: 10px 12px;
            background: white; border: 1px solid rgba(243, 156, 18, 0.35);
            border-radius: 12px; box-shadow: 0 10px 26px rgba(93, 49, 70, 0.16);
            opacity: 0; visibility: hidden; transform: translateY(-4px);
            transition: opacity 0.2s ease, transform 0.2s ease, visibility 0.2s ease;
            pointer-events: none;
        }
        #dailyTaskModal .dt-activity-node.show-bubble .dt-activity-bubble {
            opacity: 1; visibility: visible; transform: translateY(0);
        }
        #dailyTaskModal .dt-activity-bubble-title {
            font-size: 12px; font-weight: bold; color: #d35400; margin-bottom: 6px;
        }
        #dailyTaskModal .dt-activity-bubble-row {
            display: flex; align-items: center; gap: 6px;
            font-size: 11px; color: #777; line-height: 1.7;
        }
        #dailyTaskModal .dt-activity-bubble-row i { color: #f39c12; font-size: 10px; }
        #dailyTaskModal .dt-activity-bubble-row b { color: #333; font-size: 12px; }
        #dailyTaskModal .dt-activity-bubble-tip {
            margin-top: 6px; padding-top: 6px; border-top: 1px dashed rgba(0,0,0,0.08);
            font-size: 11px; color: #999;
        }
        #dailyTaskModal .dt-activity-foot {
            margin-top: 0; font-size: 11px; color: #a08a5a; line-height: 1.6;
            background: rgba(243, 156, 18, 0.08); border-radius: 10px; padding: 8px 10px;
        }
        #dailyTaskModal .dt-activity-foot i { color: #f39c12; margin-right: 4px; }
        /* 侧边栏底部的一键领取按钮 */
        #dailyTaskModal .dt-sidebar-claimall {
            width: 100%; justify-content: center; margin: 0;
            padding: 9px 12px; font-size: 12px;
        }
        /* 侧边栏底部区域（一键领取 + 提示） */
        #dailyTaskModal .dt-activity-bottom {
            margin-top: 2px; display: flex; flex-direction: column; gap: 10px;
        }
        #dailyTaskModal .wh-empty {
            grid-column: 1 / -1; display: flex; flex-direction: column;
            align-items: center; justify-content: center; padding: 80px 20px; color: #999;
        }
        #dailyTaskModal .wh-empty i { font-size: 56px; color: #667eea; margin-bottom: 16px; opacity: 0.5; }
        #dailyTaskModal .wh-empty p { margin: 0 0 6px; font-size: 16px; font-weight: bold; color: #666; }
        #dailyTaskModal .wh-empty span { font-size: 13px; }
        #dailyTaskModal .wh-footer {
            display: flex; align-items: center; justify-content: center; gap: 8px;
            padding: 12px 40px; background: white;
            border-top: 1px solid rgba(0,0,0,0.06);
            font-size: 12px; color: #aaa; flex-shrink: 0;
        }

        /* ====== dt-* 任务卡片扩展 ====== */
        #dailyTaskModal .dt-fullscreen { display: flex; flex-direction: column; width:100%; height:100%; }
        #dailyTaskModal .dt-title-tags {
            display: inline-flex; align-items: center; gap: 8px; margin-left: 4px;
        }
        #dailyTaskModal .dt-date-tag {
            display: inline-flex; align-items: center; gap: 6px;
            padding: 7px 14px; border-radius: 20px;
            background: rgba(102, 126, 234, 0.12); color: #4a68d4;
            font-size: 12px; font-weight: bold;
        }
        #dailyTaskModal .dt-date-tag.weekly {
            background: rgba(230, 126, 34, 0.12); color: #c06922;
        }
        #dailyTaskModal .dt-claimall-btn {
            display: inline-flex; align-items: center; gap: 6px;
            padding: 8px 18px; border: none; border-radius: 20px;
            background: linear-gradient(135deg, #2ecc71 0%, #27ae60 100%);
            color: white; font-size: 13px; font-weight: bold; cursor: pointer;
            transition: all 0.25s ease;
        }
        #dailyTaskModal .dt-claimall-btn:hover { transform: scale(1.03); box-shadow: 0 4px 12px rgba(46,204,113,0.35); }

        /* dev 按钮与多级调试菜单 */
        #dailyTaskModal .dt-dev-btn {
            margin-left: auto; padding: 7px 14px;
            border: 1.5px dashed #9b59b6; border-radius: 20px;
            background: rgba(155, 89, 182, 0.08); color: #9b59b6;
            font-size: 12px; font-weight: bold; cursor: pointer; transition: all 0.25s ease;
            display: inline-flex; align-items: center; gap: 5px;
        }
        #dailyTaskModal .dt-dev-btn:hover { background: #9b59b6; color: white; }
        #dailyTaskModal .dt-dev-menu-wrap { position: relative; display: inline-flex; }
        #dailyTaskModal .dt-dev-menu-wrap .dt-dev-btn { margin-left: 0; }
        #dailyTaskModal .dt-dev-dropdown {
            position: absolute; top: calc(100% + 8px); left: 0; z-index: 60;
            min-width: 248px; padding: 8px; display: none;
            background: white; border: 1px solid rgba(155, 89, 182, 0.28);
            border-radius: 12px; box-shadow: 0 16px 36px rgba(80, 40, 90, 0.2);
        }
        #dailyTaskModal .dt-dev-menu-wrap.open .dt-dev-dropdown { display: block; }
        #dailyTaskModal .dt-dev-group-label {
            padding: 6px 10px 4px; font-size: 10px; font-weight: bold;
            letter-spacing: 1px; color: #b08ac4;
        }
        #dailyTaskModal .dt-dev-group + .dt-dev-group {
            margin-top: 4px; padding-top: 4px; border-top: 1px dashed rgba(155, 89, 182, 0.18);
        }
        #dailyTaskModal .dt-dev-item {
            display: flex; align-items: center; gap: 8px;
            padding: 8px 10px; border-radius: 8px; cursor: pointer;
            font-size: 12px; color: #555; transition: all 0.2s ease;
        }
        #dailyTaskModal .dt-dev-item i { width: 14px; text-align: center; color: #9b59b6; font-size: 11px; }
        #dailyTaskModal .dt-dev-item:hover { background: rgba(155, 89, 182, 0.1); color: #8e44ad; }

        /* 任务卡片（覆盖 warehouse 卡片样式） */
        #dailyTaskModal .dt-task-card {
            position: relative; display: flex; flex-direction: column;
            gap: 6px; padding: 22px 18px 18px; background: white;
            border: 1px solid #e8e8e8; border-radius: 15px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.08);
            transition: transform 0.25s ease, box-shadow 0.25s ease;
        }
        #dailyTaskModal .dt-task-card:hover:not(.dt-card-done) {
            transform: translateY(-5px); box-shadow: 0 8px 30px rgba(0,0,0,0.12);
        }
        #dailyTaskModal .dt-task-card.dt-card-done { opacity: 0.7; }

        #dailyTaskModal .dt-coin-badge {
            position: absolute; top: 12px; left: 12px; padding: 3px 10px; border-radius: 12px;
            background: linear-gradient(135deg, #f39c12 0%, #e67e22 100%);
            color: white; font-size: 11px; font-weight: bold; z-index: 1;
            display: inline-flex; align-items: center; gap: 4px;
        }
        #dailyTaskModal .dt-coin-badge i { font-size: 10px; }

        #dailyTaskModal .dt-type-tag {
            position: absolute; top: 12px; right: 12px; padding: 2px 10px; border-radius: 12px;
            border: 1.5px solid; background: white; font-size: 11px; font-weight: bold; z-index: 1;
        }
        #dailyTaskModal .dt-type-tag.daily { color: #4a68d4; border-color: #4a68d4; }
        #dailyTaskModal .dt-type-tag.weekly { color: #c06922; border-color: #c06922; }
        #dailyTaskModal .dt-type-tag.bonus { color: #c0392b; border-color: #c0392b; }

        #dailyTaskModal .dt-task-icon {
            width: 58px; height: 58px; border-radius: 16px;
            display: flex; align-items: center; justify-content: center;
            font-size: 24px; margin-top: 12px;
        }
        #dailyTaskModal .dt-task-name { font-size: 15px; font-weight: bold; color: #333; }
        #dailyTaskModal .dt-task-desc { font-size: 12px; color: #888; line-height: 1.6; min-height: 40px; }
        #dailyTaskModal .dt-progress-bar { height: 6px; background: #f0f0f0; border-radius: 6px; overflow: hidden; margin: 4px 0; }
        #dailyTaskModal .dt-progress-fill { height: 100%; border-radius: 6px; transition: width 0.3s ease; }
        #dailyTaskModal .dt-action-row { display: flex; align-items: center; justify-content: center; margin-top: 4px; }
        #dailyTaskModal .dt-claim-btn {
            width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
            padding: 9px 0; border: none; border-radius: 10px;
            background: linear-gradient(135deg, #2ecc71 0%, #27ae60 100%);
            color: white; font-size: 13px; font-weight: bold; cursor: pointer; transition: all 0.25s ease;
        }
        #dailyTaskModal .dt-claim-btn:hover { transform: scale(1.03); box-shadow: 0 4px 12px rgba(46,204,113,0.35); }
        #dailyTaskModal .dt-status {
            display: inline-flex; align-items: center; gap: 5px; font-size: 12px;
            font-weight: bold; padding: 6px 12px; border-radius: 10px;
        }
        #dailyTaskModal .dt-status-claimed { color: #999; background: #f0f0f0; }
        #dailyTaskModal .dt-status-progress { color: #888; background: rgba(0,0,0,0.05); }

        /* ====== dev complete confirm 弹窗 ====== */
        #dtDevCompleteModal {
            background: rgba(0,0,0,0.7); backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
            display: none; position: fixed; inset: 0; z-index: 9999;
            align-items: center; justify-content: center;
        }
        #dtDevCompleteModal.show { display: flex; }
        #dtDevCompleteModal .dt-devbox {
            width: 400px; max-width: 92vw; padding: 26px 24px 20px;
            background: white; border-radius: 16px;
            box-shadow: 0 20px 50px rgba(0,0,0,0.3);
        }
        #dtDevCompleteModal .dt-devbox-title {
            font-size: 17px; font-weight: bold; color: #333;
            display: flex; align-items: center; gap: 10px; margin-bottom: 12px;
        }
        #dtDevCompleteModal .dt-devbox-title i { color: #9b59b6; }
        #dtDevCompleteModal .dt-devbox-info { font-size: 13px; color: #777; line-height: 1.6; margin-bottom: 14px; }
        #dtDevCompleteModal .dt-devbox-info b { color: #c0392b; }
        #dtDevCompleteModal .dt-devbox-actions { display: flex; gap: 10px; }
        #dtDevCompleteModal .dt-devbox-actions button {
            flex: 1; padding: 10px 0; border: none; border-radius: 10px;
            font-size: 13px; font-weight: bold; cursor: pointer; transition: all 0.2s ease;
        }
        #dtDevCompleteModal #dtDevCancel { background: rgba(0,0,0,0.06); color: #666; }
        #dtDevCompleteModal #dtDevOk {
            background: linear-gradient(135deg, #9b59b6 0%, #8e44ad 100%);
            color: white; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        }

        /* ====== 暗色模式 ====== */
        body.dark-mode #dailyTaskModal .wh-fullscreen,
        body.dark-mode #dailyTaskModal .dt-fullscreen { background: #1a1a2e; }
        body.dark-mode #dailyTaskModal .wh-header,
        body.dark-mode #dailyTaskModal .wh-toolbar,
        body.dark-mode #dailyTaskModal .wh-footer {
            background: #1a1a2e; border-color: rgba(255,255,255,0.08);
        }
        body.dark-mode #dailyTaskModal .wh-title h2 { color: #e0e0e0; }
        body.dark-mode #dailyTaskModal .wh-title i { color: #8fa0ff; }
        body.dark-mode #dailyTaskModal .wh-stat { color: #888; }
        body.dark-mode #dailyTaskModal .wh-stat b { color: #8fa0ff; }
        body.dark-mode #dailyTaskModal .wh-close { background: rgba(255,255,255,0.08); color: #ccc; }
        body.dark-mode #dailyTaskModal .wh-close:hover { background: #667eea; color: white; }
        body.dark-mode #dailyTaskModal .wh-tab { border-color: rgba(102,126,234,0.3); color: #aaa; }
        body.dark-mode #dailyTaskModal .wh-tab:hover { border-color: #8fa0ff; color: #8fa0ff; }
        body.dark-mode #dailyTaskModal .wh-tab.active {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white;
        }
        body.dark-mode #dailyTaskModal .wh-empty p { color: #ccc; }
        body.dark-mode #dailyTaskModal .dt-date-tag { background: rgba(138,160,255,0.18); color: #b4c4ff; }
        body.dark-mode #dailyTaskModal .dt-date-tag.weekly { background: rgba(243,156,18,0.2); color: #f39c12; }
        body.dark-mode #dailyTaskModal .dt-task-card {
            background: rgba(20, 20, 20, 0.8); border-color: rgba(255,255,255,0.1);
            box-shadow: 0 4px 20px rgba(0,0,0,0.4);
        }
        body.dark-mode #dailyTaskModal .dt-task-name { color: #e0e0e0; }
        body.dark-mode #dailyTaskModal .dt-task-desc { color: #999; }
        body.dark-mode #dailyTaskModal .dt-type-tag { background: #1a1a2e; }
        body.dark-mode #dailyTaskModal .dt-status-progress { background: rgba(255,255,255,0.08); color: #aaa; }
        body.dark-mode #dailyTaskModal .dt-dev-btn {
            border-color: #bd8fd0; background: rgba(155, 89, 182, 0.15); color: #d9b3e8;
        }
        body.dark-mode #dailyTaskModal .dt-dev-dropdown {
            background: #24243a; border-color: rgba(155, 89, 182, 0.4);
            box-shadow: 0 16px 36px rgba(0,0,0,0.55);
        }
        body.dark-mode #dailyTaskModal .dt-dev-group-label { color: #b08ac4; }
        body.dark-mode #dailyTaskModal .dt-dev-item { color: #ccc; }
        body.dark-mode #dailyTaskModal .dt-dev-item:hover { background: rgba(155, 89, 182, 0.18); color: #e6ccf2; }
        body.dark-mode #dailyTaskModal .dt-dev-group + .dt-dev-group { border-top-color: rgba(155, 89, 182, 0.25); }
        body.dark-mode #dailyTaskModal .dt-activity-sidebar {
            background: #1f1f33; border-right-color: rgba(255,255,255,0.08);
        }
        body.dark-mode #dailyTaskModal .dt-activity-title { color: #e0e0e0; }
        body.dark-mode #dailyTaskModal .dt-activity-number { color: #9a9ab0; }
        body.dark-mode #dailyTaskModal .dt-activity-bar { background: rgba(255,255,255,0.08); }
        body.dark-mode #dailyTaskModal .dt-activity-note {
            background: rgba(243, 156, 18, 0.14); color: #c9b28a;
        }
        body.dark-mode #dailyTaskModal .dt-activity-node:not(:last-child)::after { background: rgba(255,255,255,0.12); }
        body.dark-mode #dailyTaskModal .dt-activity-circle {
            background: #1a1a2e; border-color: rgba(255,255,255,0.18); color: #8b8ba3;
        }
        body.dark-mode #dailyTaskModal .dt-activity-value { color: #e0e0e0; }
        body.dark-mode #dailyTaskModal .dt-activity-reward { color: #9a9ab0; }
        body.dark-mode #dailyTaskModal .dt-activity-bubble {
            background: #24243a; border-color: rgba(243, 156, 18, 0.4);
            box-shadow: 0 10px 26px rgba(0,0,0,0.5);
        }
        body.dark-mode #dailyTaskModal .dt-activity-bubble-row { color: #bbb; }
        body.dark-mode #dailyTaskModal .dt-activity-bubble-row b { color: #f0f0f0; }
        body.dark-mode #dailyTaskModal .dt-activity-bubble-tip { color: #999; border-top-color: rgba(255,255,255,0.1); }
        body.dark-mode #dailyTaskModal .dt-activity-foot {
            background: rgba(243, 156, 18, 0.14); color: #c9b28a;
        }
        body.dark-mode #dtDevCompleteModal .dt-devbox { background: #24243a; }
        body.dark-mode #dtDevCompleteModal .dt-devbox-title { color: #e0e0e0; }
        body.dark-mode #dtDevCompleteModal .dt-devbox-info { color: #ccc; }
        body.dark-mode #dtDevCompleteModal #dtDevCancel { background: rgba(255,255,255,0.08); color: #ccc; }
        body.dark-mode #dailyTaskModal .dt-refresh-tag { background: rgba(46, 204, 113, 0.18); color: #58d68d; }
        body.dark-mode #dailyTaskModal .wh-content { scrollbar-color: #8fa0ff rgba(255,255,255,0.08); }
        body.dark-mode #dailyTaskModal .wh-content::-webkit-scrollbar-track { background: rgba(255,255,255,0.06); }
        body.dark-mode #dailyTaskModal .wh-content::-webkit-scrollbar-thumb {
            background: linear-gradient(180deg, #8fa0ff 0%, #a29bfe 100%);
            background-clip: padding-box;
        }

        /* ====== 刷新倒计时 tag ====== */
        #dailyTaskModal .dt-refresh-tag {
            display: inline-flex; align-items: center; gap: 6px;
            padding: 7px 14px; border-radius: 20px;
            background: rgba(46, 204, 113, 0.12); color: #1e8449;
            font-size: 12px; font-weight: bold; white-space: nowrap;
        }
        #dailyTaskModal .dt-refresh-tag i { font-size: 11px; }

        /* ====== 自定义滚动条 ====== */
        #dailyTaskModal .wh-content {
            scrollbar-width: thin;
            scrollbar-color: #667eea rgba(0, 0, 0, 0.06);
        }
        #dailyTaskModal .wh-content::-webkit-scrollbar { width: 10px; }
        #dailyTaskModal .wh-content::-webkit-scrollbar-track {
            background: rgba(0, 0, 0, 0.04); border-radius: 8px;
        }
        #dailyTaskModal .wh-content::-webkit-scrollbar-thumb {
            background: linear-gradient(180deg, #667eea 0%, #764ba2 100%);
            border-radius: 8px; border: 2px solid transparent;
            background-clip: padding-box;
        }
        #dailyTaskModal .wh-content::-webkit-scrollbar-thumb:hover {
            background: #667eea; background-clip: padding-box;
        }

        /* ====== 响应式 ====== */
        @media (max-width: 1400px) { #dailyTaskModal .wh-content { grid-template-columns: repeat(3, 1fr); } }
        @media (max-width: 1200px) { #dailyTaskModal .dt-activity-sidebar { width: 240px; padding: 18px 14px 22px; } }
        @media (max-width: 1000px) { #dailyTaskModal .wh-content { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 700px) {
            #dailyTaskModal .wh-header,
            #dailyTaskModal .wh-toolbar,
            #dailyTaskModal .wh-footer { padding: 14px 16px; }
            #dailyTaskModal .wh-stats { display: none; }
            #dailyTaskModal .wh-content { padding: 16px; grid-template-columns: repeat(1, 1fr); }
            #dailyTaskModal .dt-body { flex-direction: column; }
            #dailyTaskModal .dt-activity-sidebar {
                width: 100%; max-height: 42vh; border-right: none;
                border-bottom: 1px solid rgba(0,0,0,0.06);
            }
        }
    `;
    var style = document.createElement('style');
    style.id = 'dailytask-style';
    style.textContent = css;
    document.head.appendChild(style);
}

// ==================== 弹窗构建 ====================
var _dtModalBuilt = false;
function ensureDailyTaskModal() {
    if (_dtModalBuilt) return;
    _dtInjectCSS();
    var modal = document.createElement('div');
    modal.id = 'dailyTaskModal';
    modal.innerHTML = `
        <div class="wh-fullscreen">
            <div class="wh-header">
                <div class="wh-title"><i class="fas fa-tasks"></i><h2>每日任务</h2></div>
                <div class="wh-stats" id="dtHeaderStats"></div>
                <button class="wh-close" id="dtModalClose" title="关闭"><i class="fas fa-times"></i></button>
            </div>
            <div class="wh-toolbar" id="dtToolbar"></div>
            <div class="dt-body">
                <aside class="dt-activity-sidebar" id="dtActivitySidebar"></aside>
                <div class="wh-content" id="dtContent"></div>
            </div>
            <div class="wh-footer" id="dtFooter"></div>
        </div>
    `;
    document.body.appendChild(modal);
    // dev confirm modal
    var devModal = document.createElement('div');
    devModal.id = 'dtDevCompleteModal';
    devModal.innerHTML = `
        <div class="dt-devbox">
            <div class="dt-devbox-title"><i class="fas fa-bolt"></i> <span id="dtDevActionTitle">一键完成</span></div>
            <div class="dt-devbox-info" id="dtDevActionDesc"></div>
            <div class="dt-devbox-actions">
                <button id="dtDevCancel"><i class="fas fa-times"></i> 取消</button>
                <button id="dtDevOk"><i class="fas fa-check"></i> <span id="dtDevOkLabel">确定</span></button>
            </div>
        </div>
    `;
    document.body.appendChild(devModal);
    // 关闭按钮
    document.getElementById('dtModalClose').addEventListener('click', function() {
        document.getElementById('dailyTaskModal').classList.remove('show');
    });
    document.getElementById('dtDevCancel').addEventListener('click', function() {
        document.getElementById('dtDevCompleteModal').classList.remove('show');
    });
    // 点击外部收起活跃度预览气泡与开发者调试菜单
    document.addEventListener('click', function(e) {
        var devWrap = document.getElementById('dtDevMenuWrap');
        if (devWrap && devWrap.classList.contains('open') && (!e.target.closest || !e.target.closest('#dtDevMenuWrap'))) {
            devWrap.classList.remove('open');
        }
        if (e.target.closest && e.target.closest('#dtActivitySidebar')) return;
        document.querySelectorAll('#dtActivitySidebar .dt-activity-node.show-bubble').forEach(function(n) {
            n.classList.remove('show-bubble');
        });
    });
    // ESC 关闭
    document.addEventListener('keydown', function(e) {
        if (e.key !== 'Escape') return;
        var devModal = document.getElementById('dtDevCompleteModal');
        if (devModal && devModal.classList.contains('show')) {
            devModal.classList.remove('show');
            return;
        }
        var modal = document.getElementById('dailyTaskModal');
        if (modal && modal.classList.contains('show')) {
            modal.classList.remove('show');
        }
    });
    _dtModalBuilt = true;
    _dtStartCountdownTimer();
}

// ==================== 弹窗显示 ====================
function showDailyTaskModal() {
    ensureDailyTaskModal();
    getDailyTaskData(); // 自动刷新
    renderDailyTasksUI();
    document.getElementById('dailyTaskModal').classList.add('show');
}

// ==================== 刷新倒计时 ====================
function _dtUtc8Now() {
    var now = new Date();
    return new Date(now.getTime() + 8 * 3600000); // UTC+8 墙钟时间轴（绝对时间戳 +8h，与时区无关）
}

// 距离下次刷新的文案（日常=下个 UTC+8 凌晨 4 点；周常=下个周一 UTC+8 凌晨 4 点）
function _dtRefreshCountdownText() {
    var data = getDailyTaskData();
    var isWeekly = data.activeTab === 'weekly';
    var now8 = _dtUtc8Now();
    var target;
    if (isWeekly) {
        var day = now8.getUTCDay(); // 0=周日
        var addDays;
        if (day === 1) {
            // 周一凌晨 4 点前仍属上周，下一个刷新点为当天 4 点
            var today4 = Date.UTC(now8.getUTCFullYear(), now8.getUTCMonth(), now8.getUTCDate(), 4, 0, 0);
            addDays = (now8.getTime() < today4) ? 0 : 7;
        } else {
            addDays = (8 - day) % 7;
        }
        target = new Date(Date.UTC(now8.getUTCFullYear(), now8.getUTCMonth(), now8.getUTCDate() + addDays, 4, 0, 0));
    } else {
        target = new Date(Date.UTC(now8.getUTCFullYear(), now8.getUTCMonth(), now8.getUTCDate(), 4, 0, 0));
        if (now8.getTime() >= target.getTime()) {
            target = new Date(Date.UTC(now8.getUTCFullYear(), now8.getUTCMonth(), now8.getUTCDate() + 1, 4, 0, 0));
        }
    }
    var ms = target.getTime() - now8.getTime();
    if (ms < 0) ms = 0;
    var totalMin = Math.floor(ms / 60000);
    var days = Math.floor(totalMin / 1440);
    var hours = Math.floor((totalMin % 1440) / 60);
    var mins = totalMin % 60;
    var txt;
    if (days > 0) txt = days + ' 天 ' + hours + ' 小时 ' + mins + ' 分';
    else if (hours > 0) txt = hours + ' 小时 ' + mins + ' 分';
    else txt = mins + ' 分钟';
    return '距离下次刷新时间还剩：' + txt;
}

// 定时刷新倒计时 tag（30 秒一次，仅当弹窗打开时）
var _dtCountdownTimer = null;
function _dtStartCountdownTimer() {
    if (_dtCountdownTimer) return;
    _dtCountdownTimer = setInterval(function() {
        var tag = document.getElementById('dtRefreshTag');
        if (!tag) return;
        var modal = document.getElementById('dailyTaskModal');
        if (!modal || !modal.classList.contains('show')) return;
        tag.innerHTML = '<i class="fas fa-hourglass-half"></i> ' + _dtRefreshCountdownText();
    }, 30000);
}

// ==================== 活跃度侧边栏渲染 ====================
function _dtRenderActivitySidebar(data) {
    var sidebarEl = document.getElementById('dtActivitySidebar');
    if (!sidebarEl) return;
    var pool = data.activeTab === 'weekly' ? 'weekly' : 'daily';
    var cfg = _dtGetActivityConfig(pool);
    var value = pool === 'weekly' ? (data.weeklyActivity || 0) : (data.dailyActivity || 0);
    var claimedTiers = pool === 'weekly' ? (data.weeklyClaimedTiers || []) : (data.dailyClaimedTiers || []);
    var pct = Math.min(100, Math.round(value / cfg.cap * 100));
    var poolList = pool === 'weekly' ? data.weeklyPool : data.dailyPool;
    var claimableCount = poolList.filter(function(t) { return t.completed && !t.claimed; }).length;

    var html = '' +
        '<div class="dt-activity-head">' +
            '<div class="dt-activity-title"><i class="fas fa-bolt"></i> 活跃度</div>' +
            '<div class="dt-activity-number"><b>' + value + '</b>/ ' + cfg.cap + '</div>' +
        '</div>' +
        '<div class="dt-activity-bar"><div class="dt-activity-bar-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="dt-activity-note"><i class="fas fa-circle-info"></i> '
            + (pool === 'weekly'
                ? '完成周常任务累计活跃度，点击圆圈手动领取层级奖励'
                : '完成日常任务或每日签到（固定 +10）累计活跃度，点击圆圈手动领取层级奖励')
            + '</div>' +
        '<div class="dt-activity-list">';

    cfg.tiers.forEach(function(tier) {
        var claimed = claimedTiers.indexOf(tier.value) !== -1;
        var reached = value >= tier.value;
        var stateCls = claimed ? ' claimed' : (reached ? ' reached' : ' locked');
        var icon = claimed ? 'fa-check' : (reached ? 'fa-gift' : 'fa-lock');
        var stateText = claimed
            ? '<span class="dt-activity-state">已领取</span>'
            : (reached ? '<span class="dt-activity-state ready">可领取</span>' : '');
        html += '' +
            '<div class="dt-activity-node' + stateCls + '" data-tier="' + tier.value + '">' +
                '<button class="dt-activity-circle" type="button" data-tier="' + tier.value + '" title="' + tier.value + ' 活跃度层级">' +
                    '<i class="fas ' + icon + '"></i>' +
                '</button>' +
                '<div class="dt-activity-info">' +
                    '<div class="dt-activity-value">' + tier.value + ' 活跃度' + stateText + '</div>' +
                    '<div class="dt-activity-reward"><i class="fas fa-coins"></i>' + tier.coin + ' PRE<i class="fas fa-star"></i>' + tier.exp + ' 经验</div>' +
                '</div>' +
                '<div class="dt-activity-bubble" role="tooltip">' +
                    '<div class="dt-activity-bubble-title">' + tier.value + ' 活跃度奖励预览</div>' +
                    '<div class="dt-activity-bubble-row"><i class="fas fa-coins"></i> PRE Coin <b>' + tier.coin + '</b></div>' +
                    '<div class="dt-activity-bubble-row"><i class="fas fa-star"></i> 账户等级经验 <b>' + tier.exp + '</b></div>' +
                    '<div class="dt-activity-bubble-tip">当前活跃度 ' + value + '，还差 ' + Math.max(0, tier.value - value) + ' 点<br>经验值固定发放，不受倍率加成影响</div>' +
                '</div>' +
            '</div>';
    });
    html += '</div>' +
        '<div class="dt-activity-bottom">' +
            (claimableCount > 0
                ? '<button class="dt-claimall-btn dt-sidebar-claimall" id="dtClaimAllBtn"><i class="fas fa-gift"></i> '
                    + (pool === 'weekly' ? '一键领取周常 (' + claimableCount + ')' : '一键领取 (' + claimableCount + ')') + '</button>'
                : '') +
            '<div class="dt-activity-foot"><i class="fas fa-triangle-exclamation"></i> 活跃度层级奖励的经验值为固定值，不受经验倍率加成影响</div>' +
        '</div>';

    sidebarEl.innerHTML = html;

    sidebarEl.querySelectorAll('.dt-activity-circle').forEach(function(btn) {
        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            var tierValue = parseInt(btn.getAttribute('data-tier'), 10);
            _dtHandleActivityCircleClick(tierValue, pool);
        });
    });
}

function _dtHandleActivityCircleClick(tierValue, pool) {
    var data = getDailyTaskData();
    var isWeekly = pool === 'weekly';
    var cfg = _dtGetActivityConfig(pool);
    var tier = cfg.tiers.find(function(t) { return t.value === tierValue; });
    if (!tier) return;
    var claimedTiers = isWeekly ? (data.weeklyClaimedTiers || []) : (data.dailyClaimedTiers || []);
    var value = isWeekly ? (data.weeklyActivity || 0) : (data.dailyActivity || 0);
    var node = document.querySelector('#dtActivitySidebar .dt-activity-node[data-tier="' + tierValue + '"]');

    // 已领取
    if (claimedTiers.indexOf(tierValue) !== -1) {
        if (typeof showToast === 'function') {
            showToast({ type: 'info', title: '已领取', message: tierValue + ' 活跃度层级奖励已领取' });
        }
        return;
    }
    // 未达成：弹出奖励预览气泡
    if (value < tierValue) {
        var wasShown = node && node.classList.contains('show-bubble');
        document.querySelectorAll('#dtActivitySidebar .dt-activity-node.show-bubble').forEach(function(n) {
            n.classList.remove('show-bubble');
        });
        if (node && !wasShown) node.classList.add('show-bubble');
        return;
    }
    // 已达成：手动点击领取
    document.querySelectorAll('#dtActivitySidebar .dt-activity-node.show-bubble').forEach(function(n) {
        n.classList.remove('show-bubble');
    });
    dtClaimActivityTier(tierValue, pool);
}

// ==================== 开发者调试确认弹窗 ====================
var _dtDevMode = 'complete';
function _dtOpenDevConfirm(mode, pool) {
    var isWeekly = pool === 'weekly';
    var poolLabel = isWeekly ? '每周' : '每日';
    _dtDevMode = mode;
    var titleEl = document.getElementById('dtDevActionTitle');
    var descEl = document.getElementById('dtDevActionDesc');
    var okLabel = document.getElementById('dtDevOkLabel');
    if (mode === 'reset') {
        titleEl.textContent = '重置' + poolLabel + '任务所有活跃度（dev）';
        descEl.innerHTML = '即将把 <b>' + poolLabel + '</b> 活跃度归零，所有活跃度层级恢复为未领取状态。<br>'
            + '<span style="color:#999;font-size:11px">本操作只会作用于当前选中的活跃度，不会影响另一侧。</span>';
        okLabel.textContent = '重置活跃度';
    } else if (mode === 'completeAllTasks') {
        titleEl.textContent = '一键完成所有每日/每周任务（dev）';
        descEl.innerHTML = '即将把 <b>所有每日与每周任务</b> 的进度直接填满并标记为已完成（活跃度需手动领取）。<br>'
            + '<span style="color:#999;font-size:11px">本操作会同时作用于每日与每周两个任务池。</span>';
        okLabel.textContent = '一键完成';
    } else if (mode === 'resetAllTaskStates') {
        titleEl.textContent = '重置所有每日/每周任务完成状态（dev）';
        descEl.innerHTML = '即将把 <b>所有每日与每周任务</b> 的进度、完成状态与领取状态全部重置为初始值。<br>'
            + '<span style="color:#999;font-size:11px">活跃度与活跃度层级领取记录不受影响。</span>';
        okLabel.textContent = '重置状态';
    } else {
        titleEl.textContent = '一键完成' + poolLabel + '任务所有活跃度（dev）';
        descEl.innerHTML = '即将把 <b>' + poolLabel + '</b> 任务全部标记为完成，并直接把活跃度拉满到上限（'
            + (isWeekly ? DT_WEEKLY_ACTIVITY_CAP : DT_DAILY_ACTIVITY_CAP) + '）。<br>'
            + '<span style="color:#999;font-size:11px">本操作只会作用于当前选中的活跃度，不会影响另一侧。</span>';
        okLabel.textContent = '一键完成';
    }
    document.getElementById('dtDevOk').onclick = function() {
        if (_dtDevMode === 'reset') dtDevResetActivity(pool);
        else if (_dtDevMode === 'completeAllTasks') dtDevCompleteAllTasks();
        else if (_dtDevMode === 'resetAllTaskStates') dtDevResetAllTaskStates();
        else dtDevComplete(pool);
        document.getElementById('dtDevCompleteModal').classList.remove('show');
    };
    document.getElementById('dtDevCompleteModal').classList.add('show');
}

// ==================== UI 渲染 ====================
function renderDailyTasksUI() {
    ensureDailyTaskModal();
    var data = getDailyTaskData();
    var modal = document.getElementById('dailyTaskModal');
    modal.querySelector('.wh-title h2').textContent = data.activeTab === 'weekly' ? '每周任务' : '每日任务';

    var list = data.activeTab === 'weekly' ? data.weeklyPool : data.dailyPool;
    var done = list.filter(function(t) { return t.completed; }).length;
    var claimed = list.filter(function(t) { return t.claimed; }).length;
    var claimable = list.filter(function(t) { return t.completed && !t.claimed; }).length;
    var poolSize = list.length;

    // header 统计：开发者调试菜单 + 完成数 + 活跃度 + 可领 + 余额 + 刷新倒计时（最右侧）
    var balance = typeof getPreCoinBalance === 'function' ? getPreCoinBalance() : 0;
    var activityCfg = _dtGetActivityConfig(data.activeTab === 'weekly' ? 'weekly' : 'daily');
    var activityValue = data.activeTab === 'weekly' ? (data.weeklyActivity || 0) : (data.dailyActivity || 0);
    var devMode = isDailyTaskDevMode();
    var devMenuHtml = devMode
        ? '<div class="dt-dev-menu-wrap" id="dtDevMenuWrap">'
            + '<button class="dt-dev-btn" id="dtDevMenuBtn" type="button"><i class="fas fa-bug"></i> 开发者调试</button>'
            + '<div class="dt-dev-dropdown" id="dtDevDropdown">'
            +   '<div class="dt-dev-group">'
            +     '<div class="dt-dev-group-label">任务完成状态</div>'
            +     '<div class="dt-dev-item" data-dev-mode="completeAllTasks"><i class="fas fa-list-check"></i>一键完成所有每日/每周任务</div>'
            +     '<div class="dt-dev-item" data-dev-mode="resetAllTaskStates"><i class="fas fa-arrows-rotate"></i>重置所有每日/每周任务完成状态</div>'
            +   '</div>'
            +   '<div class="dt-dev-group">'
            +     '<div class="dt-dev-group-label">当前任务池活跃度</div>'
            +     '<div class="dt-dev-item" data-dev-mode="complete"><i class="fas fa-bolt"></i>一键完成' + (data.activeTab === 'weekly' ? '每周' : '每日') + '任务所有活跃度</div>'
            +     '<div class="dt-dev-item" data-dev-mode="reset"><i class="fas fa-rotate-left"></i>重置' + (data.activeTab === 'weekly' ? '每周' : '每日') + '任务所有活跃度</div>'
            +   '</div>'
            + '</div>'
          + '</div>'
        : '';
    document.getElementById('dtHeaderStats').innerHTML =
        devMenuHtml +
        '<span class="wh-stat"><i class="fas fa-check-circle"></i><b>' + done + '/' + poolSize + '</b> 完成</span>' +
        '<span class="wh-stat"><i class="fas fa-bolt"></i><b>' + activityValue + '/' + activityCfg.cap + '</b> 活跃度</span>' +
        '<span class="wh-stat"><i class="fas fa-gift"></i><b>' + claimable + '</b> 可领</span>' +
        '<span class="wh-stat"><i class="fas fa-wallet"></i>余额 <b>' + balance + ' PRE</b></span>' +
        '<span class="dt-refresh-tag" id="dtRefreshTag"><i class="fas fa-hourglass-half"></i> ' + _dtRefreshCountdownText() + '</span>';

    // toolbar（仅保留日常/周常切换按钮）
    var weeklyTabCls = data.activeTab === 'weekly' ? ' active' : '';
    var dailyTabCls = data.activeTab === 'daily' ? ' active' : '';
    var toolbarHTML =
        '<button class="wh-tab' + dailyTabCls + '" data-pool="daily"><i class="fas fa-sun"></i> 日常任务</button>' +
        '<button class="wh-tab' + weeklyTabCls + '" data-pool="weekly"><i class="fas fa-calendar-week"></i> 周常任务</button>';
    document.getElementById('dtToolbar').innerHTML = toolbarHTML;
    document.getElementById('dtToolbar').querySelectorAll('[data-pool]').forEach(function(btn) {
        btn.addEventListener('click', function() {
            data.activeTab = btn.getAttribute('data-pool');
            _dtSaveData(data);
            renderDailyTasksUI();
        });
    });

    // 开发者调试多级菜单
    var devWrap = document.getElementById('dtDevMenuWrap');
    var devMenuBtn = document.getElementById('dtDevMenuBtn');
    if (devWrap && devMenuBtn) {
        devMenuBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            devWrap.classList.toggle('open');
        });
        devWrap.querySelectorAll('.dt-dev-item').forEach(function(item) {
            item.addEventListener('click', function(e) {
                e.stopPropagation();
                devWrap.classList.remove('open');
                _dtOpenDevConfirm(item.getAttribute('data-dev-mode'), data.activeTab);
            });
        });
    }

    // 活跃度侧边栏（含侧边栏底部一键领取按钮）
    _dtRenderActivitySidebar(data);

    var claimAllBtn = document.getElementById('dtClaimAllBtn');
    if (claimAllBtn) claimAllBtn.addEventListener('click', function() {
        var isWeekly = data.activeTab === 'weekly';
        var before = isWeekly ? (data.weeklyActivity || 0) : (data.dailyActivity || 0);
        var count = dtClaimAll();
        var freshData = getDailyTaskData();
        var after = isWeekly ? (freshData.weeklyActivity || 0) : (freshData.dailyActivity || 0);
        if (count > 0 && typeof showToast === 'function') {
            showToast({ type: 'success', title: '活跃度 +' + (after - before), message: '已领取 ' + count + ' 个任务的活跃度' });
        }
    });

    // content
    var contentEl = document.getElementById('dtContent');
    if (!list.length) {
        contentEl.innerHTML = '<div class="wh-empty"><i class="fas fa-calendar-xmark"></i><p>暂无' + (data.activeTab === 'weekly' ? '周常' : '每日') + '任务</p><span>请明天再来</span></div>';
    } else {
        contentEl.innerHTML = list.map(function(t) {
            var tpl = t.template;
            var progressMax = tpl.progressMax;
            var progVal = t.progress;
            var pct = Math.min(100, Math.round(progVal / progressMax * 100));
            var cls = t.dynamicProgressMax ? 'bonus' : (data.activeTab === 'weekly' ? 'weekly' : 'daily');
            var labelMap = { daily:'日常任务', weekly:'周常任务', bonus:'奖励任务' };
            var labelText = labelMap[cls] || '任务';
            var completed = t.completed;
            var claimed = t.claimed;
            var cardCls = 'dt-task-card' + (claimed ? ' dt-card-done' : '');
            var progressColor = tpl.color;
            var activityGain = (typeof t.activity === 'number') ? t.activity : 0;
            var action = '';
            if (claimed) {
                action = '<div class="dt-status dt-status-claimed"><i class="fas fa-check-double"></i> 已领取</div>';
            } else if (completed) {
                action = '<div class="dt-action-row"><button class="dt-claim-btn" data-id="' + t.id + '"><i class="fas fa-bolt"></i> 领取 +' + activityGain + ' 活跃度</button></div>';
            } else {
                action = '<div class="dt-status dt-status-progress"><i class="fas fa-clock"></i> 进度 ' + progVal + '/' + progressMax + '</div>';
            }
            return '' +
                '<div class="' + cardCls + '">' +
                    '<div class="dt-coin-badge"><i class="fas fa-bolt"></i> +' + activityGain + '</div>' +
                    '<div class="dt-type-tag ' + cls + '">' + labelText + '</div>' +
                    '<div class="dt-task-icon" style="background:' + tpl.color + '1a;color:' + tpl.color + '"><i class="' + tpl.icon + '"></i></div>' +
                    '<div class="dt-task-name">' + tpl.name + '</div>' +
                    '<div class="dt-task-desc">' + tpl.desc + '</div>' +
                    '<div class="dt-progress-bar"><div class="dt-progress-fill" style="width:' + pct + '%;background:' + progressColor + '"></div></div>' +
                    action +
                '</div>';
        }).join('');
        contentEl.querySelectorAll('.dt-claim-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                var id = btn.getAttribute('data-id');
                dtClaimReward(id, data.activeTab);
            });
        });
    }

    // footer
    var footerTip = data.activeTab === 'weekly'
        ? '每周任务将于 UTC+8 每周一 04:00:00 重置；完成任务获得活跃度，活跃度奖励的账户等级经验不受经验倍率加成影响'
        : '每日任务将于 UTC+8 每日 04:00:00 重置；完成任务获得活跃度，活跃度奖励的账户等级经验不受经验倍率加成影响';
    document.getElementById('dtFooter').innerHTML = '<i class="fas fa-info-circle"></i> ' + footerTip;
}
