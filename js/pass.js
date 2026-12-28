// ==================== 赛季通行证系统 ====================
// —— 启动器的独立等级系统，与账户等级完全隔离
// —— 数据按账户隔离存储（localStorage key = pass_<username>）
// —— UI 弹窗使用项目五框架：Tailwind(布局) + GSAP(入场/交互动效) + Lenis(平滑滚动)
//    + Three.js(3D粒子背景)

var PASS_DATA_VERSION = 1;

// 物品图标统一渲染：优先使用 Lucide（lucide-bridge.js），桥接层缺失时回退 Font Awesome
function _passItemIconHtml(icon, color) {
    if (typeof preIcon === 'function') return preIcon(icon, color ? { color: color } : {});
    return '<i class="' + icon + '"' + (color ? ' style="color:' + color + ';"' : '') + '></i>';
}

// ==================== 赛季配置 ====================
var PASS_CONFIG = {
    seasonId: 2,
    name: '第二赛季通行证 「锚点」',
    nameEn: 'Season 2 PRE Pass 「Anchor」',
    shortName: '第二赛季「锚点」',
    levelCap: 120,
    devLevelMax: 9999,             // 开发者模式「修改通行证等级」可设定的最高等级（121 级起为 EX 溢出等级）
    expPerLevel: 10,
    precoinPerLevel: 300,        // 购买一级通行证等级所需 PRE Coin
    premiumCost: 6480,           // 购买付费通行证本体所需 PRE Coin
    bundlePrice: 12900,          // 通行证组合包原价（本体全部内容 + 立即豪礼）
    bundleDiscountRate: 0.8,     // 组合包优惠：未购买本体时直接购买享约 8 折优惠
    bundleDiscountPrice: 10368,  // 组合包优惠价（未购买本体时的实付价格）
    bundleBonusExp: 100,         // 组合包立即给予的通行证经验值（原「立即获得 10 级」改为 100 经验）
    seasonBadgeItem: 'season2_badge', // 组合包赠送的赛季纪念徽章
    exFreeItem: 'rand_box_2',    // EX 溢出：免费每级奖励「随机物品箱 · 中级」×1
    exPremiumItem: 'rand_box_3', // EX 溢出：付费每级额外奖励「随机物品箱 · 高级」×1
    startTime: '2026-12-09T20:00:00Z',   // 赛季起始时间 (UTC) = 2026-12-10 04:00 (UTC+8)
    endTime: '2027-02-07T20:00:00Z',     // 赛季结束时间 (UTC) = 2027-02-08 04:00 (UTC+8)，自开启起满 60 天
    // ★ 每周加成（深渊回响）赛季时间绑定：仅在此时间窗内可获取通行证经验；null = 跟随 startTime ~ endTime（赛季结束后自动进入休赛期，下一赛季开启后自动恢复），也可填 ['开始ISO','结束ISO'] 快速调整
    weeklyBonusSeasonWindow: null,
    seasonLabel: '第二赛季'              // 赛季限定物品标记：等级奖励物品名称后缀与赛季继承折算依据
};

// 将每周加成的赛季时间窗同步到 localStorage，供「深渊回响」独立页面读取（该页面不加载本文件）
try { localStorage.setItem('pre_pass_weekly_bonus_window', JSON.stringify(PASS_CONFIG.weeklyBonusSeasonWindow || [PASS_CONFIG.startTime, PASS_CONFIG.endTime])); } catch (e) {}
// Dev 休赛期开关为会话级：页面加载时重置，避免刷新/重登后残留并影响「深渊回响」的每周加成与挑战经验
try { localStorage.setItem('pre_pass_dev_offseason', '0'); } catch (e) {}

// ==================== 奖励表生成 ====================
// 动态生成 120 级的奖励配置（第二赛季起的结构）
// 免费档位：每级 1 件物品
// 付费档位：每级 2 件物品；等级为 5 的整数倍且 ≥10（10/15/20/25…120）时额外增加 1 份 PRE 硬币，
//           即绝大多数等级共 3 个物品，仅上述档位为 4 个物品
// PRE Coin 补给包等级四（precoin_supply_4）全赛季不再投放
// PRE Coin 补给包等级三 ≤3、等级二 ≤6、等级一 ≤9（第二赛季起缩减投放数量）
// 全赛季付费档 PRE 硬币合计仍为 5000 枚
function buildPassRewards() {
    var W = (typeof WAREHOUSE_ITEMS !== 'undefined') ? WAREHOUSE_ITEMS : {};

    // 常见物品轮换池（已移除所有 PRE Coin 补给包，补给包改由稀有投放表精确控制）
    // 幸运币为占位标记：发放时按等级段替换为对应档位（1-30 普通 / 31-60 稀有 / 61-90 史诗 / 91-120 传说）
    var FREE_COMMON = ['gacha_single', 'luck_coin', 'exp_supply_1', 'exp_supply_2'];
    var PREMIUM_COMMON_A = ['exp_boost_small', 'gacha_single', 'luck_coin'];
    var PREMIUM_COMMON_B = ['exp_boost_mid', 'exp_boost_large', 'gacha_ten'];

    // 幸运币档位映射：按通行证等级段返回对应档位物品 id
    function luckCoinTierForLevel(lv) {
        if (lv <= 30) return 'luck_coin_common';
        if (lv <= 60) return 'luck_coin_rare';
        if (lv <= 90) return 'luck_coin_epic';
        return 'luck_coin_legend';
    }

    // 稀有物品限量投放表：[物品id, 全赛季上限, 投放等级列表]（第二赛季：经验值补给卡 / 加成卡 / 补给包总量下调）
    var PREMIUM_RARE_SCHEDULE = [
        ['exp_boost_premium', 5,  [50, 80, 100, 115, 120]],
        ['precoin_supply_3',  3,  [25, 75, 115]],
        ['precoin_supply_2',  6,  [16, 40, 70, 100, 112, 118]],
        ['precoin_supply_1',  9,  [9, 33, 45, 57, 69, 81, 93, 105, 117]],
        ['exp_supply_4',      5,  [48, 68, 92, 110, 118]],
        ['exp_supply_3',      7,  [22, 34, 52, 72, 88, 106, 114]]
    ];
    var PREMIUM_RARE = {};
    PREMIUM_RARE_SCHEDULE.forEach(function(def) {
        def[2].slice(0, def[1]).forEach(function(lv) {
            if (!PREMIUM_RARE[lv]) PREMIUM_RARE[lv] = [];
            PREMIUM_RARE[lv].push(def[0]);
        });
    });

    function getItemName(id) { return W[id] ? W[id].name : id; }
    function getItemIcon(id) { return W[id] ? W[id].icon : 'fas fa-question'; }
    function getItemColor(id) { return W[id] ? W[id].color : '#999'; }
    function makeItem(id, qty) {
        return { id: id, qty: qty, name: getItemName(id), icon: getItemIcon(id), color: getItemColor(id) };
    }

    // 数量规则：低等级略多，高等级精简（第二赛季整体下调）
    function getQty(level, tier) {
        if (tier === 'free') {
            if (level <= 40) return level % 10 === 0 ? 2 : 1;
            return 1;
        }
        return 1;
    }

    // PRE 硬币（付费档专属）：仅在 10/15/20/25…120 级投放
    // 每档 200 枚，逢 30 的倍数档位额外 +100，全赛季合计 23×200 + 4×100 = 5000 枚
    function getPrecoinForLevel(level) {
        if (level < 10 || level % 5 !== 0) return 0;
        return 200 + (level % 30 === 0 ? 100 : 0);
    }

    var rewards = [];
    for (var lv = 1; lv <= PASS_CONFIG.levelCap; lv++) {
        // 免费物品：整十级给十连抽券，其余从常见池轮换（不含 PRE 硬币；幸运币按等级段替换档位）
        var isMilestone = lv % 10 === 0;
        var freeId = FREE_COMMON[(lv - 1) % FREE_COMMON.length];
        if (freeId === 'luck_coin') freeId = luckCoinTierForLevel(lv);
        var freeItem = isMilestone
            ? makeItem('gacha_ten', 1)
            : makeItem(freeId, getQty(lv, 'free'));

        // 付费槽 A / B：稀有投放表优先，否则常见池轮换（幸运币按等级段替换档位）
        var rares = PREMIUM_RARE[lv] || [];
        var premAId = PREMIUM_COMMON_A[(lv - 1) % PREMIUM_COMMON_A.length];
        if (premAId === 'luck_coin') premAId = luckCoinTierForLevel(lv);
        var premA = makeItem(premAId, getQty(lv, 'premium'));
        var premB = rares.length > 0
            ? makeItem(rares[0], 1)
            : makeItem(PREMIUM_COMMON_B[(lv - 1) % PREMIUM_COMMON_B.length], getQty(lv, 'premium'));
        if (rares.length > 1) premA = makeItem(rares[1], 1);

        rewards.push({
            level: lv,
            precoin: 0,                              // 免费档不给 PRE 硬币
            premiumPrecoin: getPrecoinForLevel(lv),  // 付费档 PRE 硬币（仅 5 的整数倍且 ≥10 的等级）
            freeItem: freeItem,
            premiumItems: [premA, premB]             // 付费物品固定 2 件（PRE 硬币单独成槽）
        });
    }

    return rewards;
}

// ==================== 任务定义 ====================
// 日常任务：每天刷新，固定 8 个全部放出，每日合计 20 经验
var PASS_DAILY_TASK_POOL = [
    { id: 'd_claim',    title: '领取任意每日奖励', desc: '在每日签到领取 1 次奖励',        target: 1, exp: 2 },
    { id: 'd_warehouse', title: '查看仓库',          desc: '打开仓库 1 次',                  target: 1, exp: 2 },
    { id: 'd_shop',     title: '浏览商店',          desc: '打开商店 1 次',                  target: 1, exp: 2 },
    { id: 'd_login',    title: '每日登录',          desc: '今日启动启动器 1 次',             target: 1, exp: 2 },
    { id: 'd_coin',     title: '赚取 PRE Coin',     desc: '今日获得任意数量 PRE Coin',       target: 1, exp: 3 },
    { id: 'd_play',     title: '玩一次小游戏',      desc: '在游戏中心游玩任意小游戏 1 次',   target: 1, exp: 3 },
    { id: 'd_gacha',    title: '抽卡一次',          desc: '在抽卡模拟器执行 1 次抽取',       target: 1, exp: 3 },
    { id: 'd_pass',     title: '查看通行证',        desc: '打开赛季通行证 1 次',             target: 1, exp: 3 }
];

// 周常任务：每周一刷新，固定 10 个全部放出，每个 5 经验，每周合计 50 经验
var PASS_WEEKLY_TASK_POOL = [
    { id: 'w_claim7',   title: '签到累计',          desc: '本周在每日签到累计领取 3 天',     target: 3, exp: 5 },
    { id: 'w_play5',    title: '玩小游戏',          desc: '本周游玩任意小游戏 5 次',         target: 5, exp: 5 },
    { id: 'w_gacha10',  title: '抽卡挑战',          desc: '本周在抽卡模拟器抽取 10 次',      target: 10, exp: 5 },
    { id: 'w_coin100',  title: '积累财富',          desc: '本周累计赚取 100 PRE Coin',       target: 100, exp: 5 },
    { id: 'w_browse',   title: '探索启动器',        desc: '本周打开仓库/商店/任务中心各 1 次', target: 3, exp: 5 },
    { id: 'w_catchup',  title: '补签奖励',          desc: '本周使用补签卡 1 次',             target: 1, exp: 5 },
    { id: 'w_premium',  title: '体验付费道具',      desc: '本周使用任意经验加成卡 2 次',     target: 2, exp: 5 },
    { id: 'w_login3',   title: '登录打卡',          desc: '本周累计登录 3 天',               target: 3, exp: 5 },
    { id: 'w_gacha20',  title: '抽卡进阶',          desc: '本周在抽卡模拟器抽取 20 次',      target: 20, exp: 5 },
    { id: 'w_pass3',    title: '关注通行证',        desc: '本周打开赛季通行证 3 次',         target: 3, exp: 5 }
];

// ==================== 每周事项（8 周 × 10 个任务，3-10 经验） ====================
// 周次开放规则：自 PASS_CONFIG.startTime 起每 7 天开放 1 周，总计 8 周
// （扩充时刻随赛季起始时间固定在 UTC+8 凌晨 4 点，即新一周第一天的凌晨 4 点扩充）
// 任务类型 key 与 _wireTaskHooks / dailyTaskMarkProgress 的 taskKey 保持一致
//   checkin / minigame / gacha / warehouse / treasure / mail / shop / coin / boost
// 每周任务列表按顺序固定，每周 10 个，通行证经验值范围 3~10
var PASS_WEEKLY12_TASK_POOLS = [
    // ===== 第一周 =====
    [
        { id: 'wk1_t1', title: '启航签到',       desc: '本周完成每日签到 2 次',                    target: 2,   exp: 3, taskKey: 'checkin'   },
        { id: 'wk1_t2', title: '小游戏热身',     desc: '本周游玩任意小游戏 2 次',                  target: 2,   exp: 4, taskKey: 'minigame'  },
        { id: 'wk1_t3', title: '初次抽卡',       desc: '本周在抽卡模拟器抽取 2 次',                target: 2,   exp: 4, taskKey: 'gacha'     },
        { id: 'wk1_t4', title: '仓库巡查',       desc: '本周打开仓库 2 次',                        target: 2,   exp: 3, taskKey: 'warehouse' },
        { id: 'wk1_t5', title: '商店常客',       desc: '本周打开商店 2 次',                        target: 2,   exp: 3, taskKey: 'shop'      },
        { id: 'wk1_t6', title: '邮件查收',       desc: '本周打开邮件系统 1 次',                    target: 1,   exp: 3, taskKey: 'mail'      },
        { id: 'wk1_t7', title: '百宝箱探秘',     desc: '本周打开百宝箱 1 次',                      target: 1,   exp: 3, taskKey: 'treasure'  },
        { id: 'wk1_t8', title: '小有积蓄',       desc: '本周累计赚取 150 PRE Coin',                target: 150, exp: 6, taskKey: 'coin'      },
        { id: 'wk1_t9', title: '签到先锋',       desc: '本周完成每日签到 3 次',                    target: 3,   exp: 8, taskKey: 'checkin'   },
        { id: 'wk1_t10', title: '聚财有方',      desc: '本周累计赚取 200 PRE Coin',                target: 200, exp: 9, taskKey: 'coin'      }
    ],
    // ===== 第二周 =====
    [
        { id: 'wk2_t1', title: '签到接力',       desc: '本周完成每日签到 3 次',                    target: 3,   exp: 4, taskKey: 'checkin'   },
        { id: 'wk2_t2', title: '游戏进阶',       desc: '本周游玩任意小游戏 3 次',                  target: 3,   exp: 5, taskKey: 'minigame'  },
        { id: 'wk2_t3', title: '抽卡挑战',       desc: '本周在抽卡模拟器抽取 4 次',                target: 4,   exp: 5, taskKey: 'gacha'     },
        { id: 'wk2_t4', title: '仓库盘点',       desc: '本周打开仓库 3 次',                        target: 3,   exp: 3, taskKey: 'warehouse' },
        { id: 'wk2_t5', title: '逛街购物',       desc: '本周打开商店 3 次',                        target: 3,   exp: 3, taskKey: 'shop'      },
        { id: 'wk2_t6', title: '邮件达人',       desc: '本周打开邮件系统 2 次',                    target: 2,   exp: 4, taskKey: 'mail'      },
        { id: 'wk2_t7', title: '宝箱探索',       desc: '本周打开百宝箱 2 次',                      target: 2,   exp: 4, taskKey: 'treasure'  },
        { id: 'wk2_t8', title: '财富积累',       desc: '本周累计赚取 250 PRE Coin',                target: 250, exp: 7, taskKey: 'coin'      },
        { id: 'wk2_t9', title: '签到加速',       desc: '本周完成每日签到 4 次',                    target: 4,   exp: 8, taskKey: 'checkin'   },
        { id: 'wk2_t10', title: '幸运连抽',      desc: '本周在抽卡模拟器抽取 6 次',                target: 6,   exp: 9, taskKey: 'gacha'     }
    ],
    // ===== 第三周 =====
    [
        { id: 'wk3_t1', title: '坚持签到',       desc: '本周完成每日签到 4 次',                    target: 4,   exp: 5, taskKey: 'checkin'   },
        { id: 'wk3_t2', title: '游戏达人',       desc: '本周游玩任意小游戏 4 次',                  target: 4,   exp: 6, taskKey: 'minigame'  },
        { id: 'wk3_t3', title: '幸运抽取',       desc: '本周在抽卡模拟器抽取 5 次',                target: 5,   exp: 5, taskKey: 'gacha'     },
        { id: 'wk3_t4', title: '道具清点',       desc: '本周打开仓库 4 次',                        target: 4,   exp: 4, taskKey: 'warehouse' },
        { id: 'wk3_t5', title: '商店扫货',       desc: '本周打开商店 4 次',                        target: 4,   exp: 4, taskKey: 'shop'      },
        { id: 'wk3_t6', title: '信息查阅',       desc: '本周打开邮件系统 3 次',                    target: 3,   exp: 4, taskKey: 'mail'      },
        { id: 'wk3_t7', title: '百宝箱常客',     desc: '本周打开百宝箱 3 次',                      target: 3,   exp: 4, taskKey: 'treasure'  },
        { id: 'wk3_t8', title: '经验加成',       desc: '本周使用任意经验加成卡 1 次',              target: 1,   exp: 6, taskKey: 'boost'     },
        { id: 'wk3_t9', title: '签到稳固',       desc: '本周完成每日签到 5 次',                    target: 5,   exp: 8, taskKey: 'checkin'   },
        { id: 'wk3_t10', title: '金币汇聚',      desc: '本周累计赚取 300 PRE Coin',                target: 300, exp: 9, taskKey: 'coin'      }
    ],
    // ===== 第四周 =====
    [
        { id: 'wk4_t1', title: '签到不打烊',     desc: '本周完成每日签到 5 次',                    target: 5,   exp: 6, taskKey: 'checkin'   },
        { id: 'wk4_t2', title: '游戏狂热',       desc: '本周游玩任意小游戏 5 次',                  target: 5,   exp: 6, taskKey: 'minigame'  },
        { id: 'wk4_t3', title: '抽卡冲刺',       desc: '本周在抽卡模拟器抽取 6 次',                target: 6,   exp: 6, taskKey: 'gacha'     },
        { id: 'wk4_t4', title: '仓库总管',       desc: '本周打开仓库 5 次',                        target: 5,   exp: 4, taskKey: 'warehouse' },
        { id: 'wk4_t5', title: '购物达人',       desc: '本周打开商店 5 次',                        target: 5,   exp: 4, taskKey: 'shop'      },
        { id: 'wk4_t6', title: '邮件勤查',       desc: '本周打开邮件系统 3 次',                    target: 3,   exp: 4, taskKey: 'mail'      },
        { id: 'wk4_t7', title: '宝藏猎人',       desc: '本周打开百宝箱 3 次',                      target: 3,   exp: 4, taskKey: 'treasure'  },
        { id: 'wk4_t8', title: '财源广进',       desc: '本周累计赚取 350 PRE Coin',                target: 350, exp: 7, taskKey: 'coin'      },
        { id: 'wk4_t9', title: '游戏冲刺',       desc: '本周游玩任意小游戏 6 次',                  target: 6,   exp: 9, taskKey: 'minigame'  },
        { id: 'wk4_t10', title: '欧气连发',      desc: '本周在抽卡模拟器抽取 8 次',                target: 8,   exp: 10, taskKey: 'gacha'     }
    ],
    // ===== 第五周 =====
    [
        { id: 'wk5_t1', title: '签到稳进',       desc: '本周完成每日签到 5 次',                    target: 5,   exp: 6, taskKey: 'checkin'   },
        { id: 'wk5_t2', title: '游戏精英',       desc: '本周游玩任意小游戏 6 次',                  target: 6,   exp: 7, taskKey: 'minigame'  },
        { id: 'wk5_t3', title: '欧气爆发',       desc: '本周在抽卡模拟器抽取 8 次',                target: 8,   exp: 6, taskKey: 'gacha'     },
        { id: 'wk5_t4', title: '资产盘点',       desc: '本周打开仓库 5 次',                        target: 5,   exp: 4, taskKey: 'warehouse' },
        { id: 'wk5_t5', title: '购物扫货',       desc: '本周打开商店 5 次',                        target: 5,   exp: 4, taskKey: 'shop'      },
        { id: 'wk5_t6', title: '信件达人',       desc: '本周打开邮件系统 4 次',                    target: 4,   exp: 5, taskKey: 'mail'      },
        { id: 'wk5_t7', title: '宝箱专家',       desc: '本周打开百宝箱 4 次',                      target: 4,   exp: 5, taskKey: 'treasure'  },
        { id: 'wk5_t8', title: '加成强化',       desc: '本周使用任意经验加成卡 2 次',              target: 2,   exp: 7, taskKey: 'boost'     },
        { id: 'wk5_t9', title: '签到进阶',       desc: '本周完成每日签到 6 次',                    target: 6,   exp: 9, taskKey: 'checkin'   },
        { id: 'wk5_t10', title: '财富涌流',      desc: '本周累计赚取 400 PRE Coin',                target: 400, exp: 10, taskKey: 'coin'      }
    ],
    // ===== 第六周 =====
    [
        { id: 'wk6_t1', title: '签到过半',       desc: '本周完成每日签到 6 次',                    target: 6,   exp: 7, taskKey: 'checkin'   },
        { id: 'wk6_t2', title: '游戏大师',       desc: '本周游玩任意小游戏 6 次',                  target: 6,   exp: 7, taskKey: 'minigame'  },
        { id: 'wk6_t3', title: '抽卡狂魔',       desc: '本周在抽卡模拟器抽取 8 次',                target: 8,   exp: 6, taskKey: 'gacha'     },
        { id: 'wk6_t4', title: '仓库巡视',       desc: '本周打开仓库 6 次',                        target: 6,   exp: 5, taskKey: 'warehouse' },
        { id: 'wk6_t5', title: '商店老主顾',     desc: '本周打开商店 6 次',                        target: 6,   exp: 5, taskKey: 'shop'      },
        { id: 'wk6_t6', title: '邮件快递',       desc: '本周打开邮件系统 4 次',                    target: 4,   exp: 5, taskKey: 'mail'      },
        { id: 'wk6_t7', title: '宝藏挖掘',       desc: '本周打开百宝箱 4 次',                      target: 4,   exp: 5, taskKey: 'treasure'  },
        { id: 'wk6_t8', title: '日进斗金',       desc: '本周累计赚取 400 PRE Coin',                target: 400, exp: 8, taskKey: 'coin'      },
        { id: 'wk6_t9', title: '连抽不断',       desc: '本周在抽卡模拟器抽取 10 次',               target: 10,  exp: 9, taskKey: 'gacha'     },
        { id: 'wk6_t10', title: '游戏无止境',    desc: '本周游玩任意小游戏 8 次',                  target: 8,   exp: 10, taskKey: 'minigame'  }
    ],
    // ===== 第七周 =====
    [
        { id: 'wk7_t1', title: '全勤签到',       desc: '本周完成每日签到 7 次',                    target: 7,   exp: 8, taskKey: 'checkin'   },
        { id: 'wk7_t2', title: '游戏无双',       desc: '本周游玩任意小游戏 7 次',                  target: 7,   exp: 7, taskKey: 'minigame'  },
        { id: 'wk7_t3', title: '十连补给',       desc: '本周在抽卡模拟器抽取 10 次',               target: 10,  exp: 7, taskKey: 'gacha'     },
        { id: 'wk7_t4', title: '仓储管理',       desc: '本周打开仓库 6 次',                        target: 6,   exp: 5, taskKey: 'warehouse' },
        { id: 'wk7_t5', title: '购物狂欢',       desc: '本周打开商店 6 次',                        target: 6,   exp: 5, taskKey: 'shop'      },
        { id: 'wk7_t6', title: '信息站长',       desc: '本周打开邮件系统 5 次',                    target: 5,   exp: 5, taskKey: 'mail'      },
        { id: 'wk7_t7', title: '百宝箱大师',     desc: '本周打开百宝箱 5 次',                      target: 5,   exp: 5, taskKey: 'treasure'  },
        { id: 'wk7_t8', title: '加成连击',       desc: '本周使用任意经验加成卡 2 次',              target: 2,   exp: 7, taskKey: 'boost'     },
        { id: 'wk7_t9', title: '金币满贯',       desc: '本周累计赚取 450 PRE Coin',                target: 450, exp: 9, taskKey: 'coin'      },
        { id: 'wk7_t10', title: '抽卡风暴',      desc: '本周在抽卡模拟器抽取 12 次',               target: 12,  exp: 10, taskKey: 'gacha'     }
    ],
    // ===== 第八周 =====
    [
        { id: 'wk8_t1', title: '签到不停',       desc: '本周完成每日签到 7 次',                    target: 7,   exp: 8, taskKey: 'checkin'   },
        { id: 'wk8_t2', title: '游戏传说',       desc: '本周游玩任意小游戏 7 次',                  target: 7,   exp: 7, taskKey: 'minigame'  },
        { id: 'wk8_t3', title: '抽卡传说',       desc: '本周在抽卡模拟器抽取 10 次',               target: 10,  exp: 7, taskKey: 'gacha'     },
        { id: 'wk8_t4', title: '仓管专家',       desc: '本周打开仓库 7 次',                        target: 7,   exp: 5, taskKey: 'warehouse' },
        { id: 'wk8_t5', title: '商店大亨',       desc: '本周打开商店 7 次',                        target: 7,   exp: 5, taskKey: 'shop'      },
        { id: 'wk8_t6', title: '邮件专家',       desc: '本周打开邮件系统 5 次',                    target: 5,   exp: 5, taskKey: 'mail'      },
        { id: 'wk8_t7', title: '宝藏专家',       desc: '本周打开百宝箱 5 次',                      target: 5,   exp: 5, taskKey: 'treasure'  },
        { id: 'wk8_t8', title: '富甲一方',       desc: '本周累计赚取 500 PRE Coin',                target: 500, exp: 8, taskKey: 'coin'      },
        { id: 'wk8_t9', title: '游戏征服',       desc: '本周游玩任意小游戏 9 次',                  target: 9,   exp: 9, taskKey: 'minigame'  },
        { id: 'wk8_t10', title: '金玉满堂',      desc: '本周累计赚取 600 PRE Coin',                target: 600, exp: 10, taskKey: 'coin'      }
    ]
];

// 每周开放周期（毫秒）：自赛季起始时间起每 7 天开放 1 周
var PASS_WEEKLY12_TOTAL_WEEKS = 8;
var PASS_WEEKLY12_WEEK_MS = 7 * 24 * 3600 * 1000;
// 周次子标签每页固定显示的周次按钮数量（超过后以左右箭头翻页）
var PASS_WEEKLY12_PAGE_SIZE = 3;

// ==================== 等级提速（赛季最后一周限时开启） ====================
// 仅在赛季倒数第二周显示条目（等待期），最后一周启用；共 15 个任务，每个固定 10 经验（合计 15 级）
var PASS_BOOST_TASK_COUNT = 15;
var PASS_BOOST_TASK_EXP = 10;
var PASS_BOOST_TASK_POOL = [
    { id: 'bst_t1',  title: '提速·全勤签到',  desc: '等级提速期间完成每日签到 7 次',           target: 7,   exp: PASS_BOOST_TASK_EXP, taskKey: 'checkin'   },
    { id: 'bst_t2',  title: '提速·游戏不停',  desc: '等级提速期间游玩任意小游戏 10 次',         target: 10,  exp: PASS_BOOST_TASK_EXP, taskKey: 'minigame'  },
    { id: 'bst_t3',  title: '提速·十连冲刺',  desc: '等级提速期间在抽卡模拟器抽取 15 次',       target: 15,  exp: PASS_BOOST_TASK_EXP, taskKey: 'gacha'     },
    { id: 'bst_t4',  title: '提速·仓库巡视',  desc: '等级提速期间打开仓库 9 次',                target: 9,   exp: PASS_BOOST_TASK_EXP, taskKey: 'warehouse' },
    { id: 'bst_t5',  title: '提速·商店扫货',  desc: '等级提速期间打开商店 9 次',                target: 9,   exp: PASS_BOOST_TASK_EXP, taskKey: 'shop'      },
    { id: 'bst_t6',  title: '提速·邮件查收',  desc: '等级提速期间打开邮件系统 7 次',            target: 7,   exp: PASS_BOOST_TASK_EXP, taskKey: 'mail'      },
    { id: 'bst_t7',  title: '提速·宝箱探索',  desc: '等级提速期间打开百宝箱 7 次',              target: 7,   exp: PASS_BOOST_TASK_EXP, taskKey: 'treasure'  },
    { id: 'bst_t8',  title: '提速·日进斗金',  desc: '等级提速期间累计赚取 800 PRE Coin',        target: 800, exp: PASS_BOOST_TASK_EXP, taskKey: 'coin'      },
    { id: 'bst_t9',  title: '提速·经验狂潮',  desc: '等级提速期间使用任意经验加成卡 3 次',      target: 3,   exp: PASS_BOOST_TASK_EXP, taskKey: 'boost'     },
    { id: 'bst_t10', title: '提速·签到坚守',  desc: '等级提速期间完成每日签到 5 次',            target: 5,   exp: PASS_BOOST_TASK_EXP, taskKey: 'checkin'   },
    { id: 'bst_t11', title: '提速·游戏连战',  desc: '等级提速期间游玩任意小游戏 8 次',          target: 8,   exp: PASS_BOOST_TASK_EXP, taskKey: 'minigame'  },
    { id: 'bst_t12', title: '提速·抽取达人',  desc: '等级提速期间在抽卡模拟器抽取 10 次',       target: 10,  exp: PASS_BOOST_TASK_EXP, taskKey: 'gacha'     },
    { id: 'bst_t13', title: '提速·财富积累',  desc: '等级提速期间累计赚取 500 PRE Coin',        target: 500, exp: PASS_BOOST_TASK_EXP, taskKey: 'coin'      },
    { id: 'bst_t14', title: '提速·常客打卡',  desc: '等级提速期间打开仓库 / 商店各 7 次',       target: 7,   exp: PASS_BOOST_TASK_EXP, taskKey: 'warehouse' },
    { id: 'bst_t15', title: '提速·冲刺收官',  desc: '等级提速期间打开商店 7 次完成收官冲刺',    target: 7,   exp: PASS_BOOST_TASK_EXP, taskKey: 'shop'      }
];

// 赛季任务：赛季内固定 15 个，赛季结束后整体刷新，5-10 经验
function buildSeasonTasks() {
    return [
        { id: 's_first_login', title: '新赛季启航',        desc: '进入游戏中心 1 次',                      target: 1,   exp: 5 },
        { id: 's_claim30',    title: '坚持签到',          desc: '赛季内累计签到 30 天',                    target: 30,  exp: 6 },
        { id: 's_play50',     title: '游戏达人',          desc: '赛季内累计游玩任意小游戏 50 次',          target: 50,  exp: 6 },
        { id: 's_gacha50',    title: '抽卡狂',            desc: '赛季内在抽卡模拟器抽取 50 次',            target: 50,  exp: 5 },
        { id: 's_coin1000',   title: '财富积累',          desc: '赛季内累计赚取 1000 PRE Coin',            target: 1000, exp: 7 },
        { id: 's_boost10',    title: '经验加成体验',      desc: '赛季内累计使用任意经验加成卡 10 次',      target: 10,  exp: 6 },
        { id: 's_reach30',    title: '初入巅峰',          desc: '赛季通行证等级达到 30 级',                 target: 30,  exp: 7 },
        { id: 's_reach60',    title: '稳定攀登',          desc: '赛季通行证等级达到 60 级',                 target: 60,  exp: 8 },
        { id: 's_reach90',    title: '高级征途',          desc: '赛季通行证等级达到 90 级',                 target: 90,  exp: 8 },
        { id: 's_reach120',   title: '赛季顶点',          desc: '赛季通行证等级达到 120 级（满级）',        target: 120, exp: 8 },
        { id: 's_reach80',    title: '卓越征途',          desc: '赛季通行证等级达到 80 级',                 target: 80,  exp: 10 },
        { id: 's_claim60',    title: '签到常青树',        desc: '赛季内累计签到 60 天',                    target: 60,  exp: 10 },
        { id: 's_gacha200',   title: '抽卡至尊',          desc: '赛季内在抽卡模拟器抽取 200 次',           target: 200, exp: 10 },
        { id: 's_coin5000',   title: '财富帝国',          desc: '赛季内累计赚取 5000 PRE Coin',            target: 5000, exp: 10 },
        { id: 's_boost20',    title: '加成达人',          desc: '赛季内累计使用任意经验加成卡 20 次',      target: 20,  exp: 10 }
    ];
}

// ==================== 赛季任务 · 限时任务 ====================
// 限时任务共 22 个，分四阶段开放（解锁时刻均为 UTC+8 凌晨 4 点）：
//   第一阶段 2026-12-18 04:00 / 第二阶段 2026-12-25 04:00 / 第三阶段 2027-01-08 04:00 / 第四阶段 2027-01-22 04:00
// 任务进度由各游戏页面通过 js/pass-task-bridge.js 写入独立进度存档，通行证打开后自动合并（取较大值）
var PASS_LIMITED_PHASES = [
    { id: 1, name: '第一阶段', unlock: '2026-12-17T20:00:00Z' },  // 2026-12-18 04:00（UTC+8）
    { id: 2, name: '第二阶段', unlock: '2026-12-24T20:00:00Z' },  // 2026-12-25 04:00（UTC+8）
    { id: 3, name: '第三阶段', unlock: '2027-01-07T20:00:00Z' },  // 2027-01-08 04:00（UTC+8）
    { id: 4, name: '第四阶段', unlock: '2027-01-21T20:00:00Z' }   // 2027-01-22 04:00（UTC+8）
];
var PASS_LIMITED_TASKS = [
    // ===== 第一阶段 =====
    { id: 'lt_abyss_ch1',     title: '深渊·初试锋芒',   desc: '在「深渊回响」游戏中，通过任意 1 个挑战',                                                             target: 1,    exp: 3,  phase: 1 },
    { id: 'lt_abyss_ch3',     title: '深渊·三度凯旋',   desc: '在「深渊回响」游戏中，通过任意 3 个挑战',                                                             target: 3,    exp: 5,  phase: 1 },
    { id: 'lt_abyss_f5',      title: '深渊·五层试炼',   desc: '在「深渊回响」游戏中，在轮回难度 I 或更高难度下通过并结算第 5 层',                                    target: 1,    exp: 5,  phase: 1 },
    { id: 'lt_abyss_f10',     title: '深渊·十层征途',   desc: '在「深渊回响」游戏中，在轮回难度 X 或更高难度下通过并结算第 10 层',                                   target: 1,    exp: 10, phase: 1 },
    { id: 'lt_abyss_f15',     title: '深渊·十五层终局', desc: '在「深渊回响」游戏中，在轮回难度 XV 或更高难度下通过并结算第 15 层',                                  target: 1,    exp: 10, phase: 1 },
    { id: 'lt_abyss_treaty',  title: '深渊·条约之路',   desc: '在「深渊回响」游戏中，在轮回难度 XV 下进入第 15 层后并选择至少 60 分的「深渊条约」后通过并结算第 15 层', target: 1,    exp: 10, phase: 1 },
    // ===== 第二阶段 =====
    { id: 'lt_starlit_end',   title: '星灯·初遇结局',   desc: '在「星灯小镇」游戏中，通过任意一个结局',                                                               target: 1,    exp: 10, phase: 2 },
    { id: 'lt_starlit_main',  title: '星灯·主线全通',   desc: '在「星灯小镇」游戏中，完成所有的主线剧情',                                                             target: 1,    exp: 10, phase: 2 },
    { id: 'lt_starlit_side',  title: '星灯·支线全清',   desc: '在「星灯小镇」游戏中，完成所有的支线委托',                                                             target: 1,    exp: 10, phase: 2 },
    { id: 'lt_starlit_daily', title: '星灯·日常二十',   desc: '在「星灯小镇」游戏中，累计完成 20 次每日日常',                                                         target: 20,   exp: 5,  phase: 2 },
    { id: 'lt_wzq_3',         title: '五子连珠·三局对弈', desc: '在「五子连珠」游戏中，完成任意三次对局',                                                              target: 3,    exp: 5,  phase: 2 },
    { id: 'lt_cube_1000',     title: '光影冲刺·千分冲刺', desc: '在「光影冲刺」游戏中，单局游戏得分达到 1000',                                                          target: 1000, exp: 8,  phase: 2 },
    // ===== 第三阶段 =====
    { id: 'lt_dino_100',      title: '光影恐龙·百分跳跃', desc: '在「光影恐龙」游戏中，单局游戏得分达到 100',                                                          target: 100,  exp: 6,  phase: 3 },
    { id: 'lt_snake_100',     title: '光影贪吃蛇·百分猎手', desc: '在「光影贪吃蛇」游戏中，单局游戏得分达到 100',                                                       target: 100,  exp: 6,  phase: 3 },
    { id: 'lt_abyss_cycle1',  title: '深渊·第一期全通', desc: '在「深渊回响」游戏中，完成第一期挑战中的所有挑战',                                                     target: 1,    exp: 6,  phase: 3 },
    { id: 'lt_abyss_cycle2',  title: '深渊·第二期全通', desc: '在「深渊回响」游戏中，完成第二期挑战中的所有挑战',                                                     target: 1,    exp: 6,  phase: 3 },
    { id: 'lt_starlit_lv15',  title: '星灯·十五级旅人', desc: '在「星灯小镇」游戏中，玩家等级达到 15 级',                                                             target: 15,   exp: 6,  phase: 3 },
    // ===== 第四阶段 =====
    { id: 'lt_abyss_dmg100k', title: '深渊·十万重击',   desc: '在「深渊回响」游戏中，单局游戏的最高单次伤害达 100000',                                                target: 100000, exp: 5, phase: 4 },
    { id: 'lt_abyss_dmg200k', title: '深渊·二十万重击', desc: '在「深渊回响」游戏中，单局游戏的最高单次伤害达 200000',                                                target: 200000, exp: 5, phase: 4 },
    { id: 'lt_abyss_bonus',   title: '深渊·每周加成',   desc: '在「深渊回响」游戏中，领取一次每周加成',                                                               target: 1,    exp: 5,  phase: 4 },
    { id: 'lt_click_100',     title: '点击方块·百分挑战', desc: '在「点击方块」游戏中，单局游戏得分达到 100',                                                          target: 100,  exp: 5,  phase: 4 },
    { id: 'lt_all_achv',      title: '全成就·任意游戏', desc: '完成任意一个游戏的所有成就',                                                                           target: 1,    exp: 20, phase: 4 }
];

function buildLimitedTasks() { return PASS_LIMITED_TASKS; }

// 指定阶段是否已开放（Dev「启用全部限时任务」开启时全部视为开放）
function _isPassLimitedPhaseOpen(phaseId) {
    if (_passDevLimitedUnlockAll) return true;
    for (var i = 0; i < PASS_LIMITED_PHASES.length; i++) {
        if (PASS_LIMITED_PHASES[i].id === phaseId) {
            return Date.now() >= new Date(PASS_LIMITED_PHASES[i].unlock).getTime();
        }
    }
    return false;
}

// 当前已开放的限时任务（未开放阶段的任务内容不可见）
function getPassLimitedVisibleTasks() {
    return PASS_LIMITED_TASKS.filter(function(t) { return _isPassLimitedPhaseOpen(t.phase); });
}

// 下一个尚未开放的阶段（全部开放时返回 null）
function _getPassLimitedNextPhase() {
    for (var i = 0; i < PASS_LIMITED_PHASES.length; i++) {
        if (!_isPassLimitedPhaseOpen(PASS_LIMITED_PHASES[i].id)) return PASS_LIMITED_PHASES[i];
    }
    return null;
}

function _arePassLimitedAllPhasesOpen() { return !_getPassLimitedNextPhase(); }

// 游戏页写入的限时任务进度存档 key（与 pass_<username> 同口径）
function _passLimitedExternalKey() {
    var username = 'anonymous';
    try {
        var cur = JSON.parse(localStorage.getItem('currentUser') || '{}');
        if (cur && cur.username) username = cur.username;
    } catch (e) {}
    return 'pre_pass_limited_progress_v1_' + username;
}

function _readPassLimitedExternal() {
    try {
        var raw = localStorage.getItem(_passLimitedExternalKey());
        var obj = raw ? JSON.parse(raw) : null;
        return (obj && typeof obj === 'object') ? obj : {};
    } catch (e) { return {}; }
}

// ==================== 阶段奖励（第二赛季起：免费 / 付费双档位） ====================
// 上下两行共用一条进度线：免费档位在线上方，付费档位在线下方；
// 免费档位无需购买通行证即可领取，付费档位需购买通行证本体或组合包后解锁
// tier: 'free' 免费档位 | 'premium' 付费档位
// reward.type: 'item' 仓库物品 | 'cardStyle' 用户名片样式 | 'background' 3D 动态背景
// 轨道两端内缩量（px）：= 卡片半宽，保证首尾卡片居中时不超出轨道
var PASS_PHASE_TRACK_INSET = 80;
var PASS_PHASE_REWARDS = [
    // ===== 免费档位（线上方） =====
    {
        tier: 'free',
        level: 5,
        name: '经验值补给卡 Ⅲ',
        icon: 'fas fa-asterisk',
        color: '#7ee8fa',
        reward: { type: 'item', id: 'exp_supply_3', qty: 1 }
    },
    {
        tier: 'free',
        level: 25,
        name: 'PRE Coin 补给包 Ⅱ',
        icon: 'fas fa-wallet',
        color: '#7ee8fa',
        reward: { type: 'item', id: 'precoin_supply_2', qty: 1 }
    },
    {
        tier: 'free',
        level: 50,
        name: 'PRE Coin 补给包 Ⅲ',
        icon: 'fas fa-wallet',
        color: '#7ee8fa',
        reward: { type: 'item', id: 'precoin_supply_3', qty: 1 }
    },
    {
        tier: 'free',
        level: 75,
        name: '经验值补给卡 Ⅳ',
        icon: 'fas fa-sun',
        color: '#7ee8fa',
        reward: { type: 'item', id: 'exp_supply_4', qty: 1 }
    },
    {
        tier: 'free',
        level: 100,
        name: '名片样式「通行证·第二赛季」',
        icon: 'fas fa-id-card',
        color: '#7ee8fa',
        reward: { type: 'cardStyle', id: 'card-style-pass-s2' }
    },
    // ===== 付费档位（线下方，需购买通行证） =====
    {
        tier: 'premium',
        level: 5,
        name: '经验值补给卡 Ⅳ',
        icon: 'fas fa-sun',
        color: '#f8b500',
        reward: { type: 'item', id: 'exp_supply_4', qty: 1 }
    },
    {
        tier: 'premium',
        level: 25,
        name: 'PRE Coin 补给包 Ⅲ',
        icon: 'fas fa-wallet',
        color: '#f8b500',
        reward: { type: 'item', id: 'precoin_supply_3', qty: 1 }
    },
    {
        tier: 'premium',
        level: 50,
        name: '经验值补给卡 Ⅴ',
        icon: 'fas fa-gem',
        color: '#f8b500',
        reward: { type: 'item', id: 'exp_supply_5', qty: 1 }
    },
    {
        tier: 'premium',
        level: 75,
        name: 'PRE Coin 补给包 Ⅳ',
        icon: 'fas fa-box-open',
        color: '#f8b500',
        reward: { type: 'item', id: 'precoin_supply_4', qty: 1 }
    },
    {
        tier: 'premium',
        level: 100,
        name: '自选物品兑换卡',
        icon: 'fas fa-gift',
        color: '#f8b500',
        reward: { type: 'item', id: 'exchange_card', qty: 1 }
    },
    {
        tier: 'premium',
        level: 120,
        name: '3D 动态背景「锚点起点」',
        icon: 'fas fa-anchor',
        color: '#f8b500',
        reward: { type: 'background', id: 'pass-bg-s2-120' }
    }
];

// 阶段奖励节点的唯一领取键（同等级有免费 / 付费两个节点，需以档位区分）
function _passPhaseKey(node) {
    return (node.tier || 'premium') + '_' + node.level;
}

// 第一赛季阶段奖励节点（历史赛季完成度按当时的 6 个节点 / 等级键计算）
var PASS_PHASE_REWARDS_S1 = [
    { level: 0 }, { level: 30 }, { level: 50 },
    { level: 80 }, { level: 100 }, { level: 120 }
];

// 按档位 + 等级查找阶段奖励节点
function _passPhaseFindNode(tier, level) {
    for (var i = 0; i < PASS_PHASE_REWARDS.length; i++) {
        var n = PASS_PHASE_REWARDS[i];
        if ((n.tier || 'premium') === tier && n.level === level) return n;
    }
    return null;
}

// Dev：一键解锁阶段奖励所有等级（session 级开关，开启后所有阶段节点可领取，不受等级限制）
var _passDevPhaseUnlockAll = false;

// ==================== 账户隔离存储 ====================
function getPassStorageKey() {
    var currentUser = {};
    try { currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}'); } catch (e) {}
    var username = currentUser.username || 'anonymous';
    return 'pass_' + username;
}

function getPassData() {
    var stored = localStorage.getItem(getPassStorageKey());
    if (stored) {
        try {
            var data = JSON.parse(stored);
            if (data && typeof data.level === 'number') {
                // 每次读取前先尝试修复历史归档（用滚动快照补全被空档案覆盖的赛季记录）
                _passRepairSeasonArchives();
                // 赛季轮换：旧赛季存档冻结归档（供「回顾历史赛季」展示完成度），本季从 0 级重新开始
                if (data.seasonId !== PASS_CONFIG.seasonId) {
                    // 优先使用滚动快照中更完整的同赛季数据（防止中途存档丢失满进度）
                    var snap = _passReadSnapshot();
                    if (snap && snap.data && snap.seasonId === data.seasonId &&
                        _passDataScore(snap.data) > _passDataScore(data)) {
                        data = snap.data;
                    }
                    // 归档失败时保留原存档，绝不在没有备份的情况下清空进度
                    var archived = _passArchiveSeasonData(data);
                    if (!archived) return data;
                    var fresh = createDefaultPassData();
                    savePassData(fresh);
                    return fresh;
                }
                // 回档保护：当前赛季若存在被打错赛季标记的归档（进度明显高于当前存档且当前几乎为空），自动回档一次
                if ((data.level || 0) === 0 && (data.totalExp || 0) === 0) {
                    var orphan = getPassArchivedSeasonData(PASS_CONFIG.seasonId);
                    if (orphan && _passDataScore(orphan) > 0 &&
                        _passDataScore(orphan) > _passDataScore(data)) {
                        orphan.seasonId = PASS_CONFIG.seasonId;
                        delete orphan.seasonArchivedAt;
                        delete orphan.archivedCompletion;
                        savePassData(orphan);
                        return orphan;
                    }
                }
                return data;
            }
        } catch (e) {}
    }
    return createDefaultPassData();
}

// 历史赛季存档 key：pass_<username>_season_<赛季id>
function _passGetSeasonArchiveKey(seasonId) {
    return getPassStorageKey() + '_season_' + seasonId;
}

// 滚动快照 key：每次保存都会写入，用于赛季轮换时回档 / 修复归档
function _passGetSnapshotKey() {
    return getPassStorageKey() + '_snapshot';
}

function _passReadSnapshot() {
    try {
        var raw = localStorage.getItem(_passGetSnapshotKey());
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
}

// 存档进度评分：用于比较两份存档的完成度高低，避免空档案 / 中途档案覆盖满进度档案
function _passDataScore(data) {
    if (!data || typeof data.level !== 'number') return -1;
    var score = Math.min(data.level || 0, 120) * 100000 + (data.totalExp || 0) * 20;
    score += _passCountTaskClaims(data) * 500;
    return score;
}

// 统计已领取 / 已完成任务数量（用于进度评分）
function _passCountTaskClaims(data) {
    var n = 0;
    function countList(list) {
        (list || []).forEach(function(t) { if (t && (t.claimed || (t.progress || 0) > 0)) n++; });
    }
    countList(data.dailyTasks);
    countList(data.weeklyTasks);
    countList(data.seasonTasks);
    countList(data.limitedTasks);
    countList(data.boostTasks);
    if (data.weekly12Tasks) {
        Object.keys(data.weekly12Tasks).forEach(function(k) { countList(data.weekly12Tasks[k]); });
    }
    if (data.phaseRewardsClaimed) n += Object.keys(data.phaseRewardsClaimed).length;
    return n;
}

// 计算并冻结归档赛季的完成度快照（写入档案，之后规则调整也不会影响历史赛季展示）
function _passComputeArchivedCompletion(data) {
    try {
        var sid = data.seasonId || 1;
        // 第一赛季按旧版图表规则冻结，避免用现役规则计算出 0% 的错误快照
        var stats = (sid < 2)
            ? _passBuildSeason1Stats(data, { ignoreFrozen: true })
            : _passBuildProgressStats(data, { seasonId: sid });
        return {
            overallPct: stats.overallPct,
            dims: stats.dims.map(function(d) {
                return {
                    icon: d.icon, color: d.color, title: d.title, detail: d.detail,
                    pct: d.pct, disabled: !!d.disabled
                };
            }),
            computedAt: new Date().toISOString()
        };
    } catch (e) { return null; }
}

// 归档旧赛季存档：仅保留进度更高的快照，并在写入后回读校验
// 返回 true 表示归档已就绪（可用于安全重置），false 表示归档失败（调用方不得清空原存档）
function _passArchiveSeasonData(data) {
    try {
        if (!data) return false;
        var seasonId = data.seasonId || 1;
        var key = _passGetSeasonArchiveKey(seasonId);
        var existing = null;
        try { existing = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
        // 已有更完整的档案时不覆盖
        if (existing && _passDataScore(existing) > _passDataScore(data)) return true;
        var snapshot = JSON.parse(JSON.stringify(data));
        snapshot.seasonId = seasonId;
        snapshot.seasonArchivedAt = new Date().toISOString();
        // 冻结该赛季的完成度快照（历史赛季按该快照展示，不受后续规则变化影响）
        var frozen = _passComputeArchivedCompletion(snapshot);
        if (frozen) snapshot.archivedCompletion = frozen;
        localStorage.setItem(key, JSON.stringify(snapshot));
        // 写入后回读校验，确保备份真实落盘
        return !!localStorage.getItem(key);
    } catch (e) { return false; }
}

// 用滚动快照修复缺失 / 被空档案覆盖的历史赛季归档（只做一次）
var _passArchiveRepaired = false;
function _passRepairSeasonArchives() {
    if (_passArchiveRepaired) return;
    _passArchiveRepaired = true;
    try {
        // 1) 用滚动快照修复上一个赛季（快照所属赛季与当前赛季不同）
        var snap = _passReadSnapshot();
        if (snap && snap.data && snap.seasonId && snap.seasonId !== PASS_CONFIG.seasonId) {
            var existing = getPassArchivedSeasonData(snap.seasonId);
            if (!existing || _passDataScore(snap.data) > _passDataScore(existing)) {
                _passArchiveSeasonData(snap.data);
            }
        }
        // 2) 全部历史赛季：从本地存储中所有同赛季存档（任意账户 / 旧格式 / 滚动快照）找回最优记录，
        //    并修正被空档案冻结为 0% 的完成度快照
        for (var sid = 1; sid < PASS_CONFIG.seasonId; sid++) {
            _passEnsureSeasonArchive(sid);
        }
    } catch (e) {}
}

// 读取历史赛季归档存档（无归档时返回 null）
function getPassArchivedSeasonData(seasonId) {
    try {
        var raw = localStorage.getItem(_passGetSeasonArchiveKey(seasonId));
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
}

// 在全部本地存储中查找指定赛季进度最高的存档（不限于当前账户）
// 兼容：pass_<账户>、pass_<账户>_season_<id>、pass_<账户>_snapshot 以及旧格式 pass_season_<id>
function _passScanSeasonCandidates(seasonId) {
    var best = null, bestScore = -1;
    try {
        var suffix = '_season_' + seasonId;
        for (var i = 0; i < localStorage.length; i++) {
            var key = localStorage.key(i);
            if (!key || key.indexOf('pass_') !== 0) continue;
            var raw = localStorage.getItem(key);
            if (!raw) continue;
            var parsed = null;
            try { parsed = JSON.parse(raw); } catch (e) { continue; }
            if (!parsed) continue;
            var candidate = null;
            if (key.slice(-suffix.length) === suffix) {
                // 该赛季的归档存档
                candidate = parsed;
            } else if (key.slice(-9) === '_snapshot') {
                // 滚动快照：仅当快照所属赛季一致时采纳
                if (parsed.data && parsed.seasonId === seasonId) candidate = parsed.data;
            } else if (key.indexOf('_season_') === -1 || key.indexOf('pass_season_') === 0) {
                // 当前存档 / 旧格式存档：按 seasonId 判断归属
                if (parsed.seasonId === seasonId) candidate = parsed;
            }
            if (!candidate || typeof candidate.level !== 'number') continue;
            var sc = _passDataScore(candidate);
            if (sc > bestScore) { bestScore = sc; best = candidate; }
        }
    } catch (e) {}
    return best;
}

// 确保指定历史赛季的归档与完成度快照可用：
// 1) 若其它存储位置存在更完整的同赛季存档，补写归档；
// 2) 若归档中的完成度快照缺失 / 被冻结为 0%，按档案真实内容重算并回写。
// 返回最终可用的归档存档（无任何记录时返回 null）
function _passEnsureSeasonArchive(seasonId) {
    var existing = getPassArchivedSeasonData(seasonId);
    var best = _passScanSeasonCandidates(seasonId);
    if (best && (!existing || _passDataScore(best) > _passDataScore(existing))) {
        var patch = JSON.parse(JSON.stringify(best));
        patch.seasonId = seasonId;
        _passArchiveSeasonData(patch);
        existing = getPassArchivedSeasonData(seasonId);
    }
    if (!existing) return null;
    try {
        var computed = (seasonId < 2)
            ? _passBuildSeason1Stats(existing, { ignoreFrozen: true })
            : _passBuildProgressStats(existing, { seasonId: seasonId });
        var frozen = existing.archivedCompletion;
        var frozenPct = (frozen && typeof frozen.overallPct === 'number') ? Number(frozen.overallPct) : -1;
        if (computed && computed.overallPct > frozenPct) {
            existing.archivedCompletion = {
                overallPct: computed.overallPct,
                dims: computed.dims.map(function(d) {
                    return {
                        icon: d.icon, color: d.color, title: d.title, detail: d.detail,
                        pct: d.pct, disabled: !!d.disabled
                    };
                }),
                computedAt: new Date().toISOString()
            };
            localStorage.setItem(_passGetSeasonArchiveKey(seasonId), JSON.stringify(existing));
        }
    } catch (e) {}
    return existing;
}

function createDefaultPassData() {
    return {
        version: PASS_DATA_VERSION,
        seasonId: PASS_CONFIG.seasonId,
        level: 0,
        exp: 0,                           // 当前等级内累积经验
        totalExp: 0,                      // 累计获得经验（不含已升级消耗）
        expOverflow: 0,                   // 满级后溢出的经验计数（用于 EX 奖励节奏）
        isPremium: false,                 // 是否购买了付费通行证
        hasBundle: false,                 // 是否购买了通行证组合包
        seasonBadgeOwned: false,          // 是否获得「第二赛季纪念徽章」
        purchasedLevels: 0,               // 购买的等级数（升级节奏参考）
        levelRewardClaimed: {},           // { 1:true, 2:true, ... } 免费奖励已领取
        premiumRewardClaimed: {},         // { 1:true, 2:true, ... } 付费奖励已领取
        exFreeClaimed: 0,                 // EX 免费奖励已领取等级数
        exPremiumClaimed: 0,              // EX 付费奖励已领取等级数
        // 任务系统
        lastDailyRefresh: null,           // 上次日常刷新 YYYY-MM-DD
        lastWeeklyRefresh: null,          // 上次周常刷新 ISO 时间戳
        dailyTasks: [],                   // [{ id, progress, claimed }]
        weeklyTasks: [],                  // [{ id, progress, claimed }]
        seasonTasks: [],                  // [{ id, progress, claimed }]
        limitedTasks: [],                 // [{ id, progress, claimed }] 赛季任务 · 限时任务（12 个，分阶段开放）
        weekly12Tasks: {},                // { weekIndex: [{ id, progress, claimed }] } 周次索引从 1 开始
        boostTasks: [],                   // [{ id, progress, claimed }] 等级提速 15 任务
        phaseRewardsClaimed: {},          // { 'free_5':true, 'premium_25':true, ... } 阶段奖励已领取节点
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
}

function savePassData(data) {
    data.version = PASS_DATA_VERSION;
    data.updatedAt = new Date().toISOString();
    localStorage.setItem(getPassStorageKey(), JSON.stringify(data));
    // 滚动快照：赛季轮换时用于回档与修复归档，避免满进度记录被空档案覆盖
    try {
        localStorage.setItem(_passGetSnapshotKey(), JSON.stringify({
            seasonId: data.seasonId || PASS_CONFIG.seasonId,
            savedAt: data.updatedAt,
            data: data
        }));
    } catch (e) {}
}

// ==================== 任务刷新逻辑 ====================
// 刷新时间统一规则：日常每日凌晨 4 点（UTC+8）刷新，周常每周一凌晨 4 点（UTC+8）刷新
// UTC+8 时区下、以凌晨 4 点为一天起点的日期键（4 点前仍算前一天）
function _passUtc8DayKey() {
    var d = new Date(Date.now() - 4 * 3600 * 1000);
    var utc8 = new Date(d.getTime() + 8 * 3600 * 1000);
    return utc8.toISOString().slice(0, 10);
}

// 当前所处一周的起点时间戳：周一凌晨 4 点（UTC+8）
function _passUtc8WeekStart() {
    var d = new Date(Date.now() - 4 * 3600 * 1000); // 4 点前仍算前一天（上周日）
    var utc8 = new Date(d.getTime() + 8 * 3600 * 1000);
    var day = utc8.getUTCDay(); // 0=周日
    var diff = day === 0 ? 6 : day - 1;
    return new Date(Date.UTC(utc8.getUTCFullYear(), utc8.getUTCMonth(), utc8.getUTCDate() - diff, 4, 0, 0) - 8 * 3600 * 1000);
}

function refreshDailyTasks(data) {
    var today = _passUtc8DayKey();
    if (data.lastDailyRefresh === today) return data;
    data.lastDailyRefresh = today;
    // 固定放出全部 8 个日常任务（打乱顺序）
    var pool = PASS_DAILY_TASK_POOL.slice();
    data.dailyTasks = [];
    while (pool.length > 0) {
        var idx = Math.floor(Math.random() * pool.length);
        var t = pool.splice(idx, 1)[0];
        data.dailyTasks.push({ id: t.id, progress: 0, claimed: false });
    }
    savePassData(data);
    return data;
}

function refreshWeeklyTasks(data) {
    var weekStart = _passUtc8WeekStart();

    if (data.lastWeeklyRefresh && new Date(data.lastWeeklyRefresh) >= weekStart) return data;
    data.lastWeeklyRefresh = weekStart.toISOString();

    // 固定放出全部 10 个周常任务（打乱顺序）
    var pool = PASS_WEEKLY_TASK_POOL.slice();
    data.weeklyTasks = [];
    while (pool.length > 0) {
        var idx = Math.floor(Math.random() * pool.length);
        var t = pool.splice(idx, 1)[0];
        data.weeklyTasks.push({ id: t.id, progress: 0, claimed: false });
    }
    savePassData(data);
    return data;
}

function ensureSeasonTasks(data) {
    var defs = buildSeasonTasks();
    if (!data.seasonTasks || data.seasonTasks.length === 0) {
        data.seasonTasks = defs.map(function(t) {
            return { id: t.id, progress: 0, claimed: false };
        });
        savePassData(data);
        return data;
    }
    // 增量合并：后续版本新增的赛季任务自动补充进已有存档，不清空旧进度
    var changed = false;
    defs.forEach(function(t) {
        var exists = data.seasonTasks.some(function(st) { return st.id === t.id; });
        if (!exists) {
            data.seasonTasks.push({ id: t.id, progress: 0, claimed: false });
            changed = true;
        }
    });
    if (changed) savePassData(data);
    return data;
}

// 确保限时任务条目存在，并合并游戏页通过桥接写入的进度（取较大值，且不超过目标值）
function ensureLimitedTasks(data) {
    var defs = buildLimitedTasks();
    var changed = false;
    if (!data.limitedTasks || data.limitedTasks.length === 0) {
        data.limitedTasks = defs.map(function(t) {
            return { id: t.id, progress: 0, claimed: false };
        });
        changed = true;
    } else {
        defs.forEach(function(t) {
            var exists = data.limitedTasks.some(function(e) { return e.id === t.id; });
            if (!exists) {
                data.limitedTasks.push({ id: t.id, progress: 0, claimed: false });
                changed = true;
            }
        });
    }
    var ext = _readPassLimitedExternal();
    defs.forEach(function(t) {
        var v = parseInt(ext[t.id], 10);
        if (!isFinite(v) || v <= 0) return;
        var entry = null;
        for (var i = 0; i < data.limitedTasks.length; i++) {
            if (data.limitedTasks[i].id === t.id) { entry = data.limitedTasks[i]; break; }
        }
        if (!entry) return;
        var next = Math.min(t.target, Math.max(entry.progress || 0, v));
        if (next > (entry.progress || 0)) {
            entry.progress = next;
            changed = true;
        }
    });
    if (changed) savePassData(data);
    return data;
}

// ==================== 核心 API ====================

// 增加通行证经验（完成任务 / 购买等级等）
function passAddExp(amount, source) {
    amount = parseInt(amount, 10);
    if (!amount || amount <= 0) return false;

    var data = getPassData();
    data = refreshDailyTasks(data);
    data = refreshWeeklyTasks(data);
    data = ensureSeasonTasks(data);

    // 满级检查
    if (data.level >= PASS_CONFIG.levelCap) {
        data.expOverflow += amount;
        data.totalExp += amount;
        savePassData(data);
        return { leveledUp: false, reachedCap: true, expAdded: amount };
    }

    data.exp += amount;
    data.totalExp += amount;
    var leveledUp = false;

    while (data.exp >= PASS_CONFIG.expPerLevel && data.level < PASS_CONFIG.levelCap) {
        data.exp -= PASS_CONFIG.expPerLevel;
        data.level += 1;
        leveledUp = true;

        // 赛季任务：等级相关进度自动更新
        data.seasonTasks.forEach(function(st) {
            if (st.id === 's_reach30' && data.level >= 30) st.progress = Math.max(st.progress, 30);
            if (st.id === 's_reach60' && data.level >= 60) st.progress = Math.max(st.progress, 60);
            if (st.id === 's_reach80' && data.level >= 80) st.progress = Math.max(st.progress, 80);
            if (st.id === 's_reach90' && data.level >= 90) st.progress = Math.max(st.progress, 90);
            if (st.id === 's_reach120' && data.level >= 120) st.progress = 120;
        });
    }

    savePassData(data);

    if (leveledUp && typeof window.__passOnLevelUp === 'function') {
        try { window.__passOnLevelUp(data.level); } catch (e) {}
    }

    return { leveledUp: leveledUp, level: data.level, expAdded: amount };
}

// 购买等级：直接提升 N 级（每级 300 PRE Coin）
function passBuyLevel(count) {
    count = Math.max(1, parseInt(count, 10) || 1);
    if (_isPassSeasonLocked()) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: _getPassLockedMessage('购买等级') });
        return false;
    }
    var data = getPassData();
    var remaining = PASS_CONFIG.levelCap - data.level;
    if (remaining <= 0) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: '已达满级 120 级，无法继续购买' });
        return false;
    }
    count = Math.min(count, remaining);
    var cost = count * PASS_CONFIG.precoinPerLevel;
    if (getPreCoinBalance() < cost) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: 'PRE Coin 不足，需要 ' + cost + ' 枚' });
        return false;
    }
    if (spendPreCoin(cost, '购买通行证等级 ×' + count) && typeof shopAddExternalSpend === 'function') {
        shopAddExternalSpend(cost); // 计入商店「累计消费」统计
    }
    data.purchasedLevels += count;
    savePassData(data);
    // 每级 10 经验 -> 直接调 passAddExp
    passAddExp(count * PASS_CONFIG.expPerLevel, '购买等级');
    if (typeof showToast === 'function') showToast({ type: 'success', title: '通行证', message: '购买成功，' + count + ' 级已添加' });
    return true;
}

// 购买付费通行证
// 返回值：null = 失败；对象 = 成功 { kind: 'premium' }（无即时物品，由结算弹窗展示解锁提示）
function passBuyPremium() {
    if (_isPassSeasonLocked()) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: _getPassLockedMessage('购买付费通行证') });
        return null;
    }
    var data = getPassData();
    if (data.isPremium) {
        if (typeof showToast === 'function') showToast({ type: 'info', title: '通行证', message: '你已拥有付费通行证' });
        return null;
    }
    if (getPreCoinBalance() < PASS_CONFIG.premiumCost) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: 'PRE Coin 不足，需要 ' + PASS_CONFIG.premiumCost + ' 枚' });
        return null;
    }
    if (spendPreCoin(PASS_CONFIG.premiumCost, '购买付费通行证') && typeof shopAddExternalSpend === 'function') {
        shopAddExternalSpend(PASS_CONFIG.premiumCost); // 计入商店「累计消费」统计
    }
    data.isPremium = true;
    savePassData(data);
    // 通知已打开的用户名片等界面局部刷新购买状态
    try { window.dispatchEvent(new CustomEvent('passPurchaseUpdated')); } catch (e) {}
    return { kind: 'premium' };
}

// 购买通行证组合包（含通行证本体全部内容 + 立即获得 100 点通行证经验值/经验值补给卡Ⅳ×2/PRE Coin 补给包Ⅳ×1/第二赛季纪念徽章）
// 返回值：null = 失败；对象 = 成功 { kind: 'bundle', items, bonusExp, alreadyPremium }
function passBuyBundle() {
    if (_isPassSeasonLocked()) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: _getPassLockedMessage('购买通行证组合包') });
        return null;
    }
    var data = getPassData();
    if (data.hasBundle) {
        if (typeof showToast === 'function') showToast({ type: 'info', title: '通行证', message: '你已拥有通行证组合包' });
        return null;
    }
    // 已购买通行证本体时不享受 8 折优惠，按原价购买
    var price = _getBundlePrice();
    if (getPreCoinBalance() < price) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: 'PRE Coin 不足，需要 ' + price + ' 枚' });
        return null;
    }
    var wasPremium = !!data.isPremium;
    if (spendPreCoin(price, '购买通行证组合包') && typeof shopAddExternalSpend === 'function') {
        shopAddExternalSpend(price); // 计入商店「累计消费」统计
    }
    data.isPremium = true;
    data.hasBundle = true;
    data.seasonBadgeOwned = true;
    savePassData(data);
    // 立即获得 100 点通行证经验值（复用经验入账流程，自动同步等级相关赛季任务进度）
    var bonusExp = PASS_CONFIG.bundleBonusExp || 100;
    passAddExp(bonusExp, '通行证组合包');
    // 立即获得物品（静默入账，汇总至结算弹窗）：经验值补给卡Ⅳ×2、PRE Coin 补给包Ⅳ×1、第二赛季纪念徽章
    var items = [];
    warehouseAddItem('exp_supply_4', 2, '通行证组合包奖励', true);
    _passCollectItem(items, 'exp_supply_4', 2);
    warehouseAddItem('precoin_supply_4', 1, '通行证组合包奖励', true);
    _passCollectItem(items, 'precoin_supply_4', 1);
    var badgeItem = PASS_CONFIG.seasonBadgeItem || 'season2_badge';
    warehouseAddItem(badgeItem, 1, '通行证组合包奖励', true);
    _passCollectItem(items, badgeItem, 1);
    // 通知已打开的用户名片等界面局部刷新购买状态
    try { window.dispatchEvent(new CustomEvent('passPurchaseUpdated')); } catch (e) {}
    return { kind: 'bundle', items: items, bonusExp: bonusExp, alreadyPremium: wasPremium };
}

// ==================== 奖励收集（静默入账 + 汇总，供结算弹窗展示） ====================
// 向汇总结果中累加一件仓库物品（同 id 自动合并数量）
function _passCollectItem(bucket, itemId, qty) {
    var w = (typeof WAREHOUSE_ITEMS !== 'undefined') ? WAREHOUSE_ITEMS[itemId] : null;
    if (!w) return;
    qty = Math.max(1, parseInt(qty, 10) || 1);
    for (var i = 0; i < bucket.length; i++) {
        if (bucket[i].id === itemId) { bucket[i].qty += qty; return; }
    }
    bucket.push({ id: itemId, name: w.name, icon: w.icon, color: w.color, qty: qty });
}

// 发放赛季限定物品（通行证等级奖励专用，静默入账）：
// 物品以「第一赛季」标记写入仓库限时条目，到期时间为赛季结束（PASS_CONFIG.endTime）；
// 赛季轮换后按仓库「赛季物品继承机制」保留 20% 数量（小数向上取整）并自动转为新赛季同类物品；
// PRE Coin 等统一货币不走此接口，不受赛季限制
function _passGrantSeasonItem(itemId, qty, source) {
    var label = PASS_CONFIG.seasonLabel || '第一赛季';
    if (typeof warehouseAddSeasonItem === 'function') {
        warehouseAddSeasonItem(itemId, qty, source, label, PASS_CONFIG.endTime);
    } else {
        warehouseAddItem(itemId, qty, source, true);
    }
}

// 通行证内物品显示名：赛季限定奖励名称后追加「第一赛季」后缀（如 经验值补给卡 Ⅰ「第一赛季」）
function _passSeasonItemName(name) {
    return name + '「' + (PASS_CONFIG.seasonLabel || '第一赛季') + '」';
}

// 领取等级奖励
// 返回值：null = 失败（已弹错误提示）；对象 = 成功并附带本次奖励明细 { levels, items, precoin }
function passClaimLevelReward(level) {
    level = parseInt(level, 10);
    if (_isPassSeasonLocked()) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: _getPassLockedMessage('领取奖励') });
        return null;
    }
    var data = getPassData();
    if (level < 1 || level > PASS_CONFIG.levelCap) return null;
    if (level > data.level) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: '等级未解锁' });
        return null;
    }
    var rewards = buildPassRewards();
    var reward = rewards[level - 1];

    var result = { levels: [], items: [], precoin: 0 };
    var claimedAny = false;

    // 免费奖励（仅 1 件物品，不含 PRE 硬币）
    if (!data.levelRewardClaimed[level]) {
        data.levelRewardClaimed[level] = true;
        _passGrantSeasonItem(reward.freeItem.id, reward.freeItem.qty, '通行证 Lv.' + level + ' 免费奖励');
        _passCollectItem(result.items, reward.freeItem.id, reward.freeItem.qty);
        claimedAny = true;
    }

    // 付费奖励（2 件物品 + PRE 硬币，共 3 槽）
    if (data.isPremium && !data.premiumRewardClaimed[level]) {
        data.premiumRewardClaimed[level] = true;
        reward.premiumItems.forEach(function(it) {
            _passGrantSeasonItem(it.id, it.qty, '通行证 Lv.' + level + ' 付费奖励');
            _passCollectItem(result.items, it.id, it.qty);
        });
        if (reward.premiumPrecoin) {
            addPreCoin(reward.premiumPrecoin, '通行证 Lv.' + level + ' PRE 硬币奖励', true);
            result.precoin += reward.premiumPrecoin;
        }
        claimedAny = true;
    }

    if (!claimedAny) {
        if (typeof showToast === 'function') showToast({ type: 'info', title: '通行证', message: '该等级奖励已领取' });
        return null;
    }

    result.levels.push(level);
    savePassData(data);
    return result;
}

// 一键领取全部可领取的等级奖励（免费 + 付费）
// 返回值：null = 失败；对象 = 本次全部奖励汇总 { levels, items, precoin }
function passClaimAllLevelRewards() {
    if (_isPassSeasonLocked()) {
        if (typeof showToast === 'function') showToast({ type: 'info', title: '通行证', message: _getPassLockedMessage('领取奖励') });
        return null;
    }
    var data = getPassData();
    var rewards = buildPassRewards();
    var result = { levels: [], items: [], precoin: 0 };

    for (var lv = 1; lv <= Math.min(data.level, PASS_CONFIG.levelCap); lv++) {
        var reward = rewards[lv - 1];
        var got = false;
        // 免费奖励（仅 1 件物品，不含 PRE 硬币）
        if (!data.levelRewardClaimed[lv]) {
            data.levelRewardClaimed[lv] = true;
            _passGrantSeasonItem(reward.freeItem.id, reward.freeItem.qty, '通行证 Lv.' + lv + ' 免费奖励');
            _passCollectItem(result.items, reward.freeItem.id, reward.freeItem.qty);
            got = true;
        }
        // 付费奖励（2 件物品 + PRE 硬币）
        if (data.isPremium && !data.premiumRewardClaimed[lv]) {
            data.premiumRewardClaimed[lv] = true;
            reward.premiumItems.forEach(function(it) {
                _passGrantSeasonItem(it.id, it.qty, '通行证 Lv.' + lv + ' 付费奖励');
                _passCollectItem(result.items, it.id, it.qty);
            });
            if (reward.premiumPrecoin) {
                addPreCoin(reward.premiumPrecoin, '通行证 Lv.' + lv + ' PRE 硬币奖励', true);
                result.precoin += reward.premiumPrecoin;
            }
            got = true;
        }
        if (got) result.levels.push(lv);
    }

    savePassData(data);

    if (result.levels.length === 0) {
        if (typeof showToast === 'function') showToast({ type: 'info', title: '通行证', message: '暂无可领取的等级奖励' });
        return null;
    }
    return result;
}

// ==================== 奖励结算弹窗 ====================
// 工具：hex 转 rgba
function _passHexToRgba(hex, alpha) {
    try {
        var r = parseInt(hex.slice(1, 3), 16);
        var g = parseInt(hex.slice(3, 5), 16);
        var b = parseInt(hex.slice(5, 7), 16);
        return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
    } catch (e) { return hex; }
}

// 展示奖励结算弹窗
// opts: { medalIcon, medalColor, title, subtitle, items:[{name,icon,color,qty}], precoin, bonusLevels, note }
function _showPassRewardModal(opts) {
    var overlay = document.getElementById('passRewardModal');
    if (!overlay) return;

    var medal = document.getElementById('passRewardMedal');
    if (medal) {
        medal.innerHTML = '<i class="fas ' + (opts.medalIcon || 'fa-gift') + '"></i>';
        medal.style.background = opts.medalColor ? _passHexToRgba(opts.medalColor, 0.16) : 'rgba(111,227,255,0.16)';
        medal.style.color = opts.medalColor || '#6fe3ff';
    }
    document.getElementById('passRewardTitle').textContent = opts.title || '获得奖励';
    document.getElementById('passRewardSubtitle').textContent = opts.subtitle || '';

    var body = document.getElementById('passRewardBody');
    var html = '';

    // 特殊卡：即时通行证经验值（组合包）
    if (opts.bonusExp) {
        html += '<div class="pass-reward-result-card pass-reward-result-level">' +
            '<div class="pass-reward-result-iconb" style="background:rgba(111,227,255,0.15);color:#6fe3ff;"><i class="fas fa-bolt"></i></div>' +
            '<div class="pass-reward-result-name">通行证经验值</div>' +
            '<div class="pass-reward-result-qty">+' + opts.bonusExp + '</div>' +
        '</div>';
    }

    // 仓库物品卡（聚合后的全部物品）
    (opts.items || []).forEach(function(it) {
        html += '<div class="pass-reward-result-card">' +
            '<div class="pass-reward-result-iconb" style="background:' + _passHexToRgba(it.color, 0.15) + ';color:' + it.color + ';">' + _passItemIconHtml(it.icon) + '</div>' +
            '<div class="pass-reward-result-name">' + it.name + '</div>' +
            '<div class="pass-reward-result-qty">×' + it.qty + '</div>' +
        '</div>';
    });

    // PRE 硬币卡
    if (opts.precoin > 0) {
        html += '<div class="pass-reward-result-card pass-reward-result-coin">' +
            '<div class="pass-reward-result-iconb" style="background:rgba(255,217,61,0.15);color:#ffd93d;"><i class="fas fa-coins"></i></div>' +
            '<div class="pass-reward-result-name">PRE 硬币</div>' +
            '<div class="pass-reward-result-qty">+' + opts.precoin + '</div>' +
        '</div>';
    }

    // 纯提示信息（如付费通行证本体解锁，无即时物品）
    if (opts.note) {
        html += '<div class="pass-reward-result-note"><i class="fas fa-circle-info"></i> ' + opts.note + '</div>';
    }

    body.innerHTML = html;
    overlay.style.display = 'flex';
}

function _closePassRewardModal() {
    var overlay = document.getElementById('passRewardModal');
    if (overlay) overlay.style.display = 'none';
}

// 领取等级奖励（单级 / 一键全部）成功后展示
function _showPassClaimResult(result) {
    var n = result.levels.length;
    var subtitle;
    if (n === 1) {
        subtitle = '已领取 Lv.' + result.levels[0] + ' 的全部奖励';
    } else {
        subtitle = '已一键领取 Lv.' + result.levels[0] + ' ~ Lv.' + result.levels[n - 1] + ' 共 ' + n + ' 个等级的全部奖励';
    }
    _showPassRewardModal({
        medalIcon: 'fa-gifts',
        medalColor: '#6fe3ff',
        title: '领取成功',
        subtitle: subtitle,
        items: result.items,
        precoin: result.precoin
    });
}

// 购买付费通行证本体成功后展示（无即时物品，仅解锁提示）
function _showPassPremiumResult() {
    _showPassRewardModal({
        medalIcon: 'fa-gem',
        medalColor: '#62c8ff',
        title: '购买成功',
        subtitle: '付费通行证已解锁',
        items: [],
        note: '全部 120 级付费档位奖励已开放，请在等级达标后前往「赛季通行证」逐一领取。'
    });
}

// 购买通行证组合包成功后展示
function _showPassBundleResult(result) {
    _showPassRewardModal({
        medalIcon: 'fa-box-open',
        medalColor: '#f8b500',
        title: '组合包购买成功',
        subtitle: result.alreadyPremium ? '组合包专属豪礼已立即到账' : '付费通行证已同步解锁，组合包专属豪礼已立即到账',
        items: result.items,
        bonusExp: result.bonusExp
    });
}

// ==================== 开发者模式专属功能 ====================
// 检测开发者模式是否启用（与 account-settings 的 devModeData 存储保持一致）
function _isPassDevMode() {
    try {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        var devModeData = JSON.parse(localStorage.getItem('devModeData') || '{}');
        var key = currentUser.username || '__global__';
        if (devModeData[key] && devModeData[key].enabled) return true;
        if (devModeData['__global__'] && devModeData['__global__'].enabled) return true;
        return false;
    } catch (e) { return false; }
}

// Dev 全部解禁开关：开启后无视赛季未开始/已结束的所有限制（购买/领取/任务）
var _passDevUnlockAll = false;

// Dev 关闭通行证进行状态：开启后通行证强制恢复至未开启状态（相当于通行证仍未开启）
// session 级，优先级高于「全部解禁」，不写入存档，刷新/重登后还原
var _passDevForceLocked = false;

// Dev 休赛期开关：开启后视作赛季已结束并进入休赛期（与「关闭通行证进行状态」互斥，开启后屏蔽后者）
// session 级，不写入存档，刷新/重登后还原；真实赛季结束时也会自动进入休赛期
var _passDevOffSeason = false;

// Dev 每周事项「一键启用所有周任务」开关：开启后第 1~8 周按钮全部显示并可完成/领取
// session 级（与 _passDevUnlockAll 一致，不写入存档，刷新/重登后还原真实时间推进）
var _passDevWeekly12UnlockAll = false;

// Dev 限时任务「启用全部限时任务」开关：开启后无视各阶段解锁时间，所有阶段任务可见
// session 级，不写入存档，刷新/重登后还原真实时间推进
var _passDevLimitedUnlockAll = false;

// 每周事项是否处于 Dev 解锁态（「全部解禁」或单独「一键启用所有周任务」开启时均为 true）
function _isWeekly12DevUnlocked() {
    return _passDevUnlockAll || _passDevWeekly12UnlockAll;
}

// Dev 等级提速模式：'' 按真实赛季时间 | 'open' 强制开启 | 'wait' 强制等待期 | 'off' 强制关闭
// session 级，不写入存档，刷新/重登后还原
var _passDevBoostMode = '';

// 等级提速最后一周的起始时间（赛季结束前 7 天）
function _getPassBoostStartTime() {
    return new Date(PASS_CONFIG.endTime).getTime() - PASS_WEEKLY12_WEEK_MS;
}

// 等级提速状态：'hidden'（不显示条目）| 'wait'（倒数第二周，等待期）| 'active'（最后一周，已启用）
function _getPassBoostState() {
    // 通行证被强制恢复未开启时，等级提速条目一并下线
    if (_passDevForceLocked) return 'hidden';
    if (_passDevBoostMode === 'open') return 'active';
    if (_passDevBoostMode === 'wait') return 'wait';
    if (_passDevBoostMode === 'off') return 'hidden';
    var now = Date.now();
    var end = new Date(PASS_CONFIG.endTime).getTime();
    if (now >= end) return 'hidden'; // 赛季结束，条目下线
    var boostStart = _getPassBoostStartTime();
    if (now >= boostStart) return 'active';
    if (now >= boostStart - PASS_WEEKLY12_WEEK_MS) return 'wait';
    return 'hidden';
}

// 等待期距开启剩余天数（1~7 天，向上取整，只要没到下一天都算 1 天）
function _getPassBoostDaysUntilOpen() {
    var now = Date.now();
    var diff = _getPassBoostStartTime() - now;
    var days = Math.ceil(diff / (24 * 3600 * 1000));
    return Math.max(1, Math.min(7, days));
}

// 赛季状态：'not_started'（未开始）| 'active'（进行中）| 'ended'（已结束）
function _getPassSeasonState() {
    // 休赛期（Dev 强制 或 真实赛季结束）最高优先：视为已结束
    if (_passDevOffSeason) return 'ended';
    // Dev「关闭通行证进行状态」最高优先：强制视为未开启
    if (_passDevForceLocked) return 'not_started';
    // Dev「全部解禁」开启时，展示层视为赛季进行中（实际赛季时间不改变，关闭后还原）
    if (_passDevUnlockAll) return 'active';
    var now = Date.now();
    if (now < new Date(PASS_CONFIG.startTime).getTime()) return 'not_started';
    if (now >= new Date(PASS_CONFIG.endTime).getTime()) return 'ended';
    return 'active';
}

// 是否进入休赛期：Dev 强制开启，或真实赛季已结束（全部解禁 / 强制未开启时不触发）
function _isPassOffSeason() {
    if (_passDevForceLocked) return false; // 强制未开启优先，不进入休赛期
    if (_passDevUnlockAll) return false;   // 全部解禁视为进行中
    if (_passDevOffSeason) return true;
    return Date.now() >= new Date(PASS_CONFIG.endTime).getTime();
}

// 赛季是否处于锁定状态（未开始 或 已结束）
function _isPassSeasonLocked() {
    // 统一以赛季状态为唯一判定依据（forceLocked / unlockAll 均已体现在 state 中）
    return _getPassSeasonState() !== 'active';
}

// 距赛季开启剩余天数（真实未开始时，向上取整，至少 1 天）
function _getPassSeasonDaysUntilStart() {
    var diff = new Date(PASS_CONFIG.startTime).getTime() - Date.now();
    return Math.max(1, Math.ceil(diff / (24 * 3600 * 1000)));
}

// 赛季结束倒计时：将毫秒差拆分为 天/时/分（向下取整，结束后归零）
function _fmtSeasonCountdown(msLeft) {
    var totalSec = Math.max(0, Math.floor(msLeft / 1000));
    return {
        days: Math.floor(totalSec / 86400),
        hours: Math.floor((totalSec % 86400) / 3600),
        minutes: Math.floor((totalSec % 3600) / 60)
    };
}

// UTC+8 时间格式化（赛季时间统一展示用）
function _fmtPassUTC8(iso) {
    var d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
    var pad = function(n) { return n < 10 ? '0' + n : '' + n; };
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate())
         + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}

// 赛季未开启卡片（结构与样式复用等级提速等待卡片 pass-boost-wait）
// opts: { title, desc, note, icon }  icon 可选，默认 fa-hourglass-half
function _buildPassLockedCard(opts) {
    var icon = opts.icon || 'fa-hourglass-half';
    return '<div class="pass-boost-wait">' +
        '<div class="pass-boost-wait-icon"><i class="fas ' + icon + '"></i></div>' +
        '<div class="pass-boost-wait-title">' + opts.title + '</div>' +
        '<div class="pass-boost-wait-desc">' + opts.desc + '</div>' +
        '<div class="pass-boost-wait-note">' + opts.note + '</div>' +
    '</div>';
}

// 赛季锁定时的提示文案（区分未开始 / 已结束）
function _getPassLockedMessage(action) {
    var state = _getPassSeasonState();
    if (state === 'ended') return '赛季已结束，暂时无法' + action;
    return '赛季尚未开始，暂时无法' + action;
}

// Dev：切换全部解禁
function _togglePassDevUnlock() {
    _passDevUnlockAll = !_passDevUnlockAll;
    if (typeof showToast === 'function') {
        showToast({ type: 'info', title: '通行证 Dev', message: _passDevUnlockAll
            ? '已开启全部解禁：无视赛季未开始的购买/领取/任务限制'
            : '已关闭全部解禁：恢复赛季时间限制' });
    }
    renderPassUI();
    // 同步活动中心/活动公告的赛季状态展示（开启时视为进行中，关闭时还原真实时间状态）
    if (typeof applyTimedEventStates === 'function') {
        applyTimedEventStates();
        if (typeof refreshOpenEventModals === 'function') refreshOpenEventModals();
    }
}

// Dev：切换「关闭通行证进行状态」（开启后通行证恢复至未开启状态）
function passDevToggleForceLocked() {
    _passDevForceLocked = !_passDevForceLocked;
    if (typeof showToast === 'function') {
        showToast({ type: 'info', title: '通行证 Dev', message: _passDevForceLocked
            ? '已关闭通行证进行状态：通行证已恢复至未开启状态（购买/领取/任务全部锁定）'
            : '已恢复通行证进行状态：按赛季真实时间判定' });
    }
    // 同步活动中心/活动公告的赛季状态展示（强制未开始 / 还原）
    if (typeof applyTimedEventStates === 'function') {
        applyTimedEventStates();
        if (typeof refreshOpenEventModals === 'function') refreshOpenEventModals();
    }
    renderPassUI();
}

// Dev：切换「进入休赛期 / 关闭休赛期」（开启后视作赛季已结束，与「关闭通行证进行状态」互斥）
function passDevToggleOffSeason() {
    _passDevOffSeason = !_passDevOffSeason;
    // 进入休赛期时自动关闭「关闭通行证进行状态」，避免状态冲突
    if (_passDevOffSeason && _passDevForceLocked) _passDevForceLocked = false;
    // 同步到 localStorage，供「深渊回响」同步暂停/恢复每周加成、通行证经验与周期挑战经验（不影响真实赛季时间）
    try { localStorage.setItem('pre_pass_dev_offseason', _passDevOffSeason ? '1' : '0'); } catch (e) {}
    if (typeof showToast === 'function') {
        showToast({ type: 'info', title: '通行证 Dev', message: _passDevOffSeason
            ? '已进入休赛期：通行证内容隐藏，仅显示休赛期提示'
            : '已关闭休赛期：恢复赛季真实时间判定' });
    }
    if (typeof applyTimedEventStates === 'function') {
        applyTimedEventStates();
        if (typeof refreshOpenEventModals === 'function') refreshOpenEventModals();
    }
    renderPassUI();
}

// ==================== 每周事项核心逻辑 ====================

// 计算当前已开放到第几周（基于赛季起始时间，每 7 天开放 1 周）
function _getPassWeekly12OpenWeeks() {
    var start = new Date(PASS_CONFIG.startTime).getTime();
    var now = Date.now();
    var elapsed = now - start;
    var weeks = Math.floor(elapsed / PASS_WEEKLY12_WEEK_MS) + 1;
    return Math.max(1, Math.min(PASS_WEEKLY12_TOTAL_WEEKS, weeks));
}

// 每周事项下一周次开放时间（与 _getPassWeekly12OpenWeeks 同源，均基于赛季起始 + 7 天周期；
// 8 周全部开放后返回 null）
function _getPassWeekly12NextOpenTime() {
    var openWeeks = _getPassWeekly12OpenWeeks();
    if (openWeeks >= PASS_WEEKLY12_TOTAL_WEEKS) return null;
    return new Date(PASS_CONFIG.startTime).getTime() + openWeeks * PASS_WEEKLY12_WEEK_MS;
}

// 距下一周次开放剩余天数（向上取整，范围 1~7；8 周全部开放后为 0）
function _getPassWeekly12DaysUntilNext() {
    var next = _getPassWeekly12NextOpenTime();
    if (next === null) return 0;
    var days = Math.ceil((next - Date.now()) / (24 * 3600 * 1000));
    return Math.max(1, Math.min(7, days));
}

// 确保每周事项数据已初始化（含增量合并：后续版本新增的周任务自动补充，不清空旧进度）
function ensureWeekly12Tasks(data) {
    if (!data.weekly12Tasks) data.weekly12Tasks = {};
    var changed = false;
    for (var w = 1; w <= PASS_WEEKLY12_TOTAL_WEEKS; w++) {
        var pool = PASS_WEEKLY12_TASK_POOLS[w - 1];
        if (!data.weekly12Tasks[w] || data.weekly12Tasks[w].length === 0) {
            data.weekly12Tasks[w] = pool.map(function(t) {
                return { id: t.id, progress: 0, claimed: false };
            });
            changed = true;
        } else {
            // 已有存档：补齐新增任务条目（按池顺序追加到末尾，保持索引对齐）
            var arr = data.weekly12Tasks[w];
            pool.forEach(function(def) {
                var exists = arr.some(function(t) { return t.id === def.id; });
                if (!exists) {
                    arr.push({ id: def.id, progress: 0, claimed: false });
                    changed = true;
                }
            });
        }
    }
    if (changed) savePassData(data);
    return data;
}

// 获取某周任务定义与进度
function _getWeekly12WeekData(data, week) {
    ensureWeekly12Tasks(data);
    var pool = PASS_WEEKLY12_TASK_POOLS[week - 1] || [];
    var arr = data.weekly12Tasks[week] || [];
    return { pool: pool, arr: arr };
}

// 更新每周事项任务进度（通用入口）
// taskKey: 与 dailyTaskMarkProgress 的 taskKey 一致（如 'checkin' / 'minigame' / 'gacha' / 'warehouse' / 'shop' / 'mail' / 'treasure' / 'coin' / 'boost'）
// increment: 增量（默认 1）
function passUpdateWeekly12Progress(taskKey, increment) {
    if (_isPassSeasonLocked()) return false;
    increment = parseInt(increment, 10) || 1;
    var data = getPassData();
    data = ensureWeekly12Tasks(data);
    // Dev 解锁态下遍历全部 8 周；否则仅推进当前已开放周次
    var openWeeks = _isWeekly12DevUnlocked() ? PASS_WEEKLY12_TOTAL_WEEKS : _getPassWeekly12OpenWeeks();
    var updated = false;
    for (var w = 1; w <= openWeeks; w++) {
        var pool = PASS_WEEKLY12_TASK_POOLS[w - 1];
        var arr = data.weekly12Tasks[w];
        if (!pool || !arr) continue;
        pool.forEach(function(def, idx) {
            if (def.taskKey !== taskKey) return;
            var entry = arr[idx];
            if (!entry || entry.claimed) return;
            entry.progress = Math.min(def.target, (entry.progress || 0) + increment);
            updated = true;
        });
    }
    if (updated) savePassData(data);
    return updated;
}

// 领取每周事项任务经验
function passClaimWeekly12Task(week, taskId) {
    if (_isPassSeasonLocked()) {
        var state = _getPassSeasonState();
        if (typeof showToast === 'function') showToast({ type: 'error', title: '每周事项', message: state === 'ended' ? '赛季已结束，任务暂未开放' : '赛季尚未开始，任务暂未开放' });
        return false;
    }
    var data = getPassData();
    data = ensureWeekly12Tasks(data);
    var openWeeks = _getPassWeekly12OpenWeeks();
    if (week > openWeeks && !_isWeekly12DevUnlocked()) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '每周事项', message: '该周任务尚未开放' });
        return false;
    }
    var pool = PASS_WEEKLY12_TASK_POOLS[week - 1];
    var arr = data.weekly12Tasks[week];
    if (!pool || !arr) return false;
    var entry = null;
    var def = null;
    for (var i = 0; i < arr.length; i++) {
        if (arr[i].id === taskId) { entry = arr[i]; def = pool[i]; break; }
    }
    if (!entry || !def) return false;
    if (entry.claimed) return false;
    if ((entry.progress || 0) < def.target) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '每周事项', message: '进度未完成' });
        return false;
    }
    entry.claimed = true;
    savePassData(data);
    passAddExp(def.exp, '完成每周事项「第 ' + week + ' 周」：' + def.title);
    return true;
}

// Dev：一键启用所有周任务（初始化全部 8 周数据并解锁全部周次按钮，无视周次时间限制）
function passDevWeekly12EnableAll() {
    var data = getPassData();
    data = ensureWeekly12Tasks(data);
    _passDevWeekly12UnlockAll = true;
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已启用全部 8 周每周事项，第 1~8 周按钮已全部显示（经验需手动领取）' });
    }
    return true;
}

// Dev：一键完成所有周任务（进度拉满，不自动领取经验）
function passDevWeekly12CompleteAll() {
    var data = getPassData();
    data = ensureWeekly12Tasks(data);
    var completed = 0;
    for (var w = 1; w <= PASS_WEEKLY12_TOTAL_WEEKS; w++) {
        var pool = PASS_WEEKLY12_TASK_POOLS[w - 1];
        var arr = data.weekly12Tasks[w];
        if (!pool || !arr) continue;
        pool.forEach(function(def, idx) {
            var entry = arr[idx];
            if (!entry) return;
            if ((entry.progress || 0) < def.target) completed++;
            entry.progress = def.target;
        });
    }
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已将全部 8 周每周事项任务进度拉满（' + completed + ' 个任务本次完成），经验需手动领取' });
    }
    return true;
}

// Dev：全部禁用周任务（关闭全部周次解锁，并清空所有进度与领取状态，不扣除已获得的经验值）
function passDevWeekly12DisableAll() {
    _passDevWeekly12UnlockAll = false;
    var data = getPassData();
    if (!data.weekly12Tasks) data.weekly12Tasks = {};
    for (var w = 1; w <= PASS_WEEKLY12_TOTAL_WEEKS; w++) {
        var pool = PASS_WEEKLY12_TASK_POOLS[w - 1];
        if (!pool) continue;
        data.weekly12Tasks[w] = pool.map(function(t) {
            return { id: t.id, progress: 0, claimed: false };
        });
    }
    // 禁用后若当前选中周次已超出真实开放周数，回退到最新开放周
    var openWeeks = _getPassWeekly12OpenWeeks();
    if (_passUI) {
        _passUI.week12Page = 0;
        if (_passUI.activeWeek12 > openWeeks) _passUI.activeWeek12 = openWeeks;
    }
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已禁用全部 8 周每周事项（进度与领取状态已清空，已获得的经验值保留）' });
    }
    return true;
}

// Dev：一键重置所有周任务完成状态（8 周全部任务进度清零、领取状态清空，不改变周次解锁状态与已获经验）
function passDevWeekly12ResetAll() {
    var data = getPassData();
    data = ensureWeekly12Tasks(data);
    for (var w = 1; w <= PASS_WEEKLY12_TOTAL_WEEKS; w++) {
        var pool = PASS_WEEKLY12_TASK_POOLS[w - 1];
        var arr = data.weekly12Tasks[w];
        if (!pool || !arr) continue;
        pool.forEach(function(def, idx) {
            var entry = arr[idx];
            if (!entry) return;
            entry.progress = 0;
            entry.claimed = false;
        });
    }
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已重置全部 8 周每周事项的完成状态（进度与领取状态已清空，已获得的经验值保留）' });
    }
    return true;
}

// Dev：启用 / 关闭全部限时任务阶段（无视解锁时间）
function passDevLimitedEnableAll() {
    _passDevLimitedUnlockAll = !_passDevLimitedUnlockAll;
    var data = getPassData();
    ensureLimitedTasks(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: _passDevLimitedUnlockAll ? '已启用全部限时任务（四个阶段均已开放）' : '已关闭全部限时任务解锁（恢复按真实时间开放）' });
    }
    return true;
}

// Dev：完成全部限时任务（进度拉满，不自动领取经验）
function passDevLimitedCompleteAll() {
    var data = getPassData();
    data = ensureLimitedTasks(data);
    var completed = 0;
    buildLimitedTasks().forEach(function(def) {
        var entry = null;
        for (var i = 0; i < data.limitedTasks.length; i++) {
            if (data.limitedTasks[i].id === def.id) { entry = data.limitedTasks[i]; break; }
        }
        if (!entry) {
            entry = { id: def.id, progress: 0, claimed: false };
            data.limitedTasks.push(entry);
        }
        if ((entry.progress || 0) < def.target) completed++;
        entry.progress = def.target;
    });
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已将所有限时任务进度拉满（' + completed + ' 个任务本次完成），经验需手动领取' });
    }
    return true;
}

// Dev：重置所有限时任务完成状态（进度与领取状态清空，同时清除游戏页写入的桥接进度）
function passDevLimitedResetAll() {
    var data = getPassData();
    data = ensureLimitedTasks(data);
    (data.limitedTasks || []).forEach(function(entry) {
        if (!entry) return;
        entry.progress = 0;
        entry.claimed = false;
    });
    try { localStorage.removeItem(_passLimitedExternalKey()); } catch (e) {}
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已重置所有限时任务的完成状态（进度与领取状态已清空，已获得的经验值保留）' });
    }
    return true;
}

// ==================== 等级提速核心逻辑 ====================
// 确保等级提速任务数据已初始化（15 个任务）
function ensureBoostTasks(data) {
    if (!data.boostTasks || data.boostTasks.length === 0) {
        data.boostTasks = PASS_BOOST_TASK_POOL.map(function(t) {
            return { id: t.id, progress: 0, claimed: false };
        });
        return data;
    }
    // 以任务池为准补齐缺失条目
    PASS_BOOST_TASK_POOL.forEach(function(def) {
        var found = false;
        for (var i = 0; i < data.boostTasks.length; i++) {
            if (data.boostTasks[i].id === def.id) { found = true; break; }
        }
        if (!found) data.boostTasks.push({ id: def.id, progress: 0, claimed: false });
    });
    return data;
}

// 更新等级提速任务进度（仅在提速启用状态生效）
function passUpdateBoostProgress(taskKey, increment) {
    if (_getPassBoostState() !== 'active') return false;
    increment = parseInt(increment, 10) || 1;
    var data = getPassData();
    data = ensureBoostTasks(data);
    var updated = false;
    PASS_BOOST_TASK_POOL.forEach(function(def, idx) {
        if (def.taskKey !== taskKey) return;
        var entry = data.boostTasks[idx];
        if (!entry || entry.claimed) return;
        entry.progress = Math.min(def.target, (entry.progress || 0) + increment);
        updated = true;
    });
    if (updated) savePassData(data);
    return updated;
}

// 领取等级提速任务经验（固定 10 经验）
function passClaimBoostTask(taskId) {
    if (_getPassBoostState() !== 'active') {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '等级提速', message: '等级提速任务暂未开启' });
        return false;
    }
    var data = getPassData();
    data = ensureBoostTasks(data);
    var entry = null, def = null;
    for (var i = 0; i < data.boostTasks.length; i++) {
        if (data.boostTasks[i].id === taskId) {
            entry = data.boostTasks[i];
            def = PASS_BOOST_TASK_POOL[i];
            break;
        }
    }
    if (!entry || !def) return false;
    if (entry.claimed) return false;
    if ((entry.progress || 0) < def.target) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '等级提速', message: '进度未完成' });
        return false;
    }
    entry.claimed = true;
    savePassData(data);
    passAddExp(def.exp, '完成等级提速任务：' + def.title);
    return true;
}

// Dev：开启等级提速（强制启用，15 任务立即可做）
function passDevBoostOpen() {
    _passDevBoostMode = 'open';
    var data = getPassData();
    data = ensureBoostTasks(data);
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已开启等级提速，15 个提速任务可立即完成（每个 10 经验，需手动领取）' });
    }
    return true;
}

// Dev：关闭等级提速（条目隐藏，清空提速任务进度与领取状态，已获经验保留）
function passDevBoostClose() {
    _passDevBoostMode = 'off';
    var data = getPassData();
    data.boostTasks = PASS_BOOST_TASK_POOL.map(function(t) {
        return { id: t.id, progress: 0, claimed: false };
    });
    savePassData(data);
    // 当前正停留在等级提速页时，退回奖励页（条目已隐藏）
    if (_passUI && _passUI.activeTab === 'boost') _switchPassTab('rewards');
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已关闭等级提速并清空提速任务进度（已获得的经验值保留）' });
    }
    return true;
}

// Dev：进入等级提速等待期（条目显示但不开启，提示还剩 X 天开启）
function passDevBoostWait() {
    _passDevBoostMode = 'wait';
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已进入等级提速等待期：等级提速任务还剩 ' + _getPassBoostDaysUntilOpen() + ' 天开启' });
    }
    return true;
}

// Dev：一键完成等级提速所有任务（15 任务进度拉满，不自动领取经验）
function passDevBoostCompleteAll() {
    _passDevBoostMode = 'open';
    var data = getPassData();
    data = ensureBoostTasks(data);
    var completed = 0;
    PASS_BOOST_TASK_POOL.forEach(function(def, idx) {
        var entry = data.boostTasks[idx];
        if (!entry) return;
        if ((entry.progress || 0) < def.target) completed++;
        entry.progress = def.target;
    });
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已将等级提速全部 15 个任务进度拉满（' + completed + ' 个任务本次完成），经验需手动领取' });
    }
    return true;
}

// Dev：一键解锁所有通行证等级（仅将等级状态解锁至满级，不发放任何奖励物品）
function passDevUnlockAllLevels() {
    var data = getPassData();
    if (data.level >= PASS_CONFIG.levelCap) {
        if (typeof showToast === 'function') {
            showToast({ type: 'info', title: '通行证 Dev', message: '所有通行证等级均已解锁，无需重复操作' });
        }
        return false;
    }
    data.level = PASS_CONFIG.levelCap;
    data.exp = 0;
    // 同步赛季任务的等级进度
    data = ensureSeasonTasks(data);
    var reachMap = { s_reach30: 30, s_reach60: 60, s_reach80: 80, s_reach90: 90, s_reach120: 120 };
    data.seasonTasks.forEach(function(st) {
        if (reachMap[st.id]) st.progress = Math.max(st.progress || 0, reachMap[st.id]);
    });
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已解锁全部 ' + PASS_CONFIG.levelCap + ' 级（仅解锁等级状态，奖励请手动领取）' });
    }
    return true;
}

// Dev：一键关闭所有通行证等级解锁状态（等级/经验/EX 溢出归零，清除领取记录；不扣除已获得的物品）
function passDevLockAllLevels() {
    var data = getPassData();
    var freeCount = Object.keys(data.levelRewardClaimed || {}).length;
    var premCount = Object.keys(data.premiumRewardClaimed || {}).length;
    if (!data.level && !data.exp && !(data.expOverflow > 0) &&
        !data.exFreeClaimed && !data.exPremiumClaimed && !freeCount && !premCount) {
        if (typeof showToast === 'function') {
            showToast({ type: 'info', title: '通行证 Dev', message: '当前没有已解锁的通行证等级，无需关闭' });
        }
        return false;
    }
    data.level = 0;
    data.exp = 0;
    data.expOverflow = 0;
    data.exFreeClaimed = 0;
    data.exPremiumClaimed = 0;
    data.levelRewardClaimed = {};
    data.premiumRewardClaimed = {};
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已关闭全部通行证等级解锁状态（等级与 EX 溢出归零，已获得的物品保留）' });
    }
    return true;
}

// Dev：重置通行证购买状态（通行证本体 + 通行证组合包）
// 仅清除购买标记，不返还 PRE Coin，不回收已领取的等级奖励与组合包物品
function passDevResetPurchase() {
    var data = getPassData();
    if (!data.isPremium && !data.hasBundle) {
        if (typeof showToast === 'function') {
            showToast({ type: 'info', title: '通行证 Dev', message: '当前未购买通行证本体或组合包，无需重置' });
        }
        return false;
    }
    data.isPremium = false;
    data.hasBundle = false;
    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已重置通行证购买状态（本体与组合包），PRE Coin 不予返还' });
    }
    return true;
}

// Dev：设置通行证等级为指定值（0 ~ 9999；0~120 为正式等级，121 级起映射为 EX 溢出等级）
// 等级内经验归零；赛季任务「达到 X 级」进度仅上调同步，不回退
function passDevSetLevel(targetLevel) {
    var n = Math.floor(Number(targetLevel));
    if (isNaN(n)) return false;
    n = Math.max(0, Math.min(PASS_CONFIG.devLevelMax, n));
    var data = getPassData();
    data = ensureSeasonTasks(data);
    if (n <= PASS_CONFIG.levelCap) {
        // 正式等级段：直接写入等级，同时清空 EX 溢出经验，保证显示等级与设定值一致
        data.level = n;
        data.exp = 0;
        data.expOverflow = 0;
    } else {
        // EX 段：等级固定为满级，超出部分按每级 expPerLevel 点映射为溢出经验，沿用 EX 结算链路
        data.level = PASS_CONFIG.levelCap;
        data.exp = 0;
        data.expOverflow = (n - PASS_CONFIG.levelCap) * PASS_CONFIG.expPerLevel;
    }
    var reachMap = { s_reach30: 30, s_reach60: 60, s_reach90: 90, s_reach120: 120 };
    data.seasonTasks.forEach(function(st) {
        if (reachMap[st.id] && n >= reachMap[st.id]) st.progress = Math.max(st.progress || 0, reachMap[st.id]);
    });
    savePassData(data);
    return true;
}

// Dev：打开「修改通行证等级」弹窗（动态创建，挂载于通行证弹窗内）
function _openPassDevSetLevelModal() {
    // 通行证窗口开启时挂载于其内部；窗口未开启（如「关于启动器 → 开发者调试」入口）时挂载到 body
    var mountTarget = _passUI.overlay || document.body;
    var overlay = document.getElementById('passDevSetLevelModal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'pass-modal-overlay';
        overlay.id = 'passDevSetLevelModal';
        overlay.style.display = 'none';
        overlay.innerHTML =
            '<div class="pass-modal-box pass-modal-box-sm">' +
                '<div class="pass-modal-title">修改通行证等级</div>' +
                '<div class="pass-modal-subtitle">直接设定当前通行证等级（0 ~ ' + PASS_CONFIG.devLevelMax + '，121 级起为 EX 溢出等级，自然升级无上限）</div>' +
                '<div class="pass-modal-body">' +
                    '<div class="pass-buylevel-control">' +
                        '<button class="pass-btn pass-btn-mini pass-step-btn" id="passDevSetLevelMinus" type="button"><i class="fas fa-minus"></i></button>' +
                        '<input type="number" id="passDevSetLevelInput" class="pass-buylevel-input" min="0" max="' + PASS_CONFIG.devLevelMax + '" value="0">' +
                        '<button class="pass-btn pass-btn-mini pass-step-btn" id="passDevSetLevelPlus" type="button"><i class="fas fa-plus"></i></button>' +
                    '</div>' +
                    '<div class="pass-buylevel-info">' +
                        '<div class="pass-buylevel-row">' +
                            '<span>当前等级</span>' +
                            '<span id="passDevSetLevelCur">0</span>' +
                        '</div>' +
                        '<div class="pass-buylevel-row">' +
                            '<span>等级上限</span>' +
                            '<span>' + PASS_CONFIG.levelCap + '（EX 无上限）</span>' +
                        '</div>' +
                    '</div>' +
                    '<div class="pass-buylevel-warn" id="passDevSetLevelWarn" style="display:none;"></div>' +
                '</div>' +
                '<div class="pass-modal-footer">' +
                    '<button class="pass-btn pass-btn-ghost" id="passDevSetLevelCancel" type="button">取消</button>' +
                    '<button class="pass-btn pass-btn-primary" id="passDevSetLevelConfirm" type="button"><i class="fas fa-check"></i> 确认修改</button>' +
                '</div>' +
            '</div>';
        // 独立挂载（通行证窗口未开启）时改为相对视口固定并提高层级，确保覆盖「关于启动器」全屏弹窗
        if (!_passUI.overlay) { overlay.style.position = 'fixed'; overlay.style.zIndex = 10001; }
        mountTarget.appendChild(overlay);

        var input = overlay.querySelector('#passDevSetLevelInput');
        var warn = overlay.querySelector('#passDevSetLevelWarn');

        function _clampValue() {
            var n = parseInt(input.value, 10);
            if (isNaN(n)) n = 0;
            var max = PASS_CONFIG.devLevelMax;
            if (n > max) {
                n = max;
                warn.textContent = '调试等级不可超过上限 ' + max + ' 级，已自动调整';
                warn.style.display = 'block';
            } else if (n < 0) {
                n = 0;
                warn.textContent = '等级不可小于 0 级，已自动调整';
                warn.style.display = 'block';
            } else {
                warn.style.display = 'none';
            }
            input.value = n;
            return n;
        }

        overlay.querySelector('#passDevSetLevelMinus').addEventListener('click', function() {
            var n = parseInt(input.value, 10) || 0;
            input.value = Math.max(0, n - 1);
            _clampValue();
        });
        overlay.querySelector('#passDevSetLevelPlus').addEventListener('click', function() {
            var n = parseInt(input.value, 10) || 0;
            input.value = Math.min(PASS_CONFIG.devLevelMax, n + 1);
            _clampValue();
        });
        input.addEventListener('input', _clampValue);

        function _closeModal() { overlay.style.display = 'none'; }

        overlay.querySelector('#passDevSetLevelCancel').addEventListener('click', _closeModal);
        overlay.addEventListener('click', function(e) {
            if (e.target === overlay) _closeModal();
        });
        overlay.querySelector('#passDevSetLevelConfirm').addEventListener('click', function() {
            var n = _clampValue();
            if (passDevSetLevel(n)) {
                _closeModal();
                if (typeof showToast === 'function') {
                    var msg = n > PASS_CONFIG.levelCap
                        ? '通行证等级已修改为 Lv.' + n + '（EX 溢出等级，等级内经验已归零）'
                        : '通行证等级已修改为 Lv.' + n + '（等级内经验已归零）';
                    showToast({ type: 'success', title: '通行证 Dev', message: msg });
                }
                renderPassUI();
            }
        });
    }

    // 每次打开同步当前等级（121 级起由 EX 溢出经验换算显示等级）
    var data = getPassData();
    var curDisplay = data.level >= PASS_CONFIG.levelCap
        ? PASS_CONFIG.levelCap + Math.floor((data.expOverflow || 0) / PASS_CONFIG.expPerLevel)
        : data.level;
    overlay.querySelector('#passDevSetLevelInput').value = curDisplay;
    overlay.querySelector('#passDevSetLevelCur').textContent = curDisplay;
    overlay.querySelector('#passDevSetLevelWarn').style.display = 'none';
    overlay.style.display = 'flex';
}

// Dev：打开「重置通行证购买状态」确认弹窗（必须点击确定才执行重置）
// 通行证窗口未开启（如「关于启动器 → 开发者调试」入口）时，按相同结构/样式在 body 上懒建一次
function _openPassDevResetPurchaseModal() {
    var overlay = document.getElementById('passDevResetPurchaseModal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'pass-modal-overlay';
        overlay.id = 'passDevResetPurchaseModal';
        overlay.style.display = 'none';
        overlay.style.position = 'fixed';
        overlay.style.zIndex = 10001;
        overlay.innerHTML =
            '<div class="pass-modal-box pass-modal-box-sm">' +
                '<div class="pass-modal-title">重置通行证购买状态</div>' +
                '<div class="pass-modal-body pass-confirm-body">' +
                    '<div class="pass-confirm-icon pass-confirm-icon-danger"><i class="fas fa-triangle-exclamation"></i></div>' +
                    '<div class="pass-confirm-text">' +
                        '是否要重置通行证的购买状态？<br>' +
                        '（通行证本体及其通行证组合包）<br>' +
                        '<span class="pass-confirm-danger">开发者模式下重置通行证后不返还 PRE Coin</span>' +
                    '</div>' +
                '</div>' +
                '<div class="pass-modal-footer">' +
                    '<button class="pass-btn pass-btn-ghost" id="passDevResetPurchaseCancel">取消</button>' +
                    '<button class="pass-btn pass-btn-danger" id="passDevResetPurchaseOk"><i class="fas fa-check"></i> 确定</button>' +
                '</div>' +
            '</div>';
        document.body.appendChild(overlay);
        overlay.querySelector('#passDevResetPurchaseCancel').addEventListener('click', _closePassDevResetPurchaseModal);
        overlay.querySelector('#passDevResetPurchaseOk').addEventListener('click', function() {
            if (passDevResetPurchase()) {
                _closePassDevResetPurchaseModal();
                renderPassUI();
            }
        });
        overlay.addEventListener('click', function(e) {
            if (e.target === overlay) _closePassDevResetPurchaseModal();
        });
    }
    overlay.style.display = 'flex';
}

function _closePassDevResetPurchaseModal() {
    var overlay = document.getElementById('passDevResetPurchaseModal');
    if (overlay) overlay.style.display = 'none';
}

// Dev：一键完成全部日常/周常/赛季任务（进度拉满，不自动领取经验）
// 注意：任务列表按「任务池」全量渲染（日常7/周常7/赛季10），
// 而日常/周常每期仅随机抽取5个入库，赛季任务也可能因版本更新缺失条目，
// 因此这里必须以任务池为准遍历，缺失条目自动补建，确保界面上所有任务都被拉满。
function passDevCompleteAllTasks() {
    var data = getPassData();
    data = refreshDailyTasks(data);
    data = refreshWeeklyTasks(data);
    data = ensureSeasonTasks(data);
    data = ensureWeekly12Tasks(data);

    var completed = 0;
    [
        { pool: PASS_DAILY_TASK_POOL, arr: data.dailyTasks },
        { pool: PASS_WEEKLY_TASK_POOL, arr: data.weeklyTasks },
        { pool: buildSeasonTasks(), arr: data.seasonTasks }
    ].forEach(function(group) {
        group.pool.forEach(function(def) {
            // 在入库数组中查找该任务条目，找不到则补建（覆盖未抽中的日常/周常、版本新增的赛季任务）
            var entry = null;
            for (var i = 0; i < group.arr.length; i++) {
                if (group.arr[i].id === def.id) { entry = group.arr[i]; break; }
            }
            if (!entry) {
                entry = { id: def.id, progress: 0, claimed: false };
                group.arr.push(entry);
            }
            // 未达目标的计为本次完成；无论是否已达标，统一强制拉满（兼容异常进度值）
            if ((entry.progress || 0) < def.target) completed++;
            entry.progress = def.target;
        });
    });
    // 每周事项 8 周任务进度同步拉满
    for (var w = 1; w <= PASS_WEEKLY12_TOTAL_WEEKS; w++) {
        var pool12 = PASS_WEEKLY12_TASK_POOLS[w - 1];
        var arr12 = data.weekly12Tasks[w];
        if (!pool12 || !arr12) continue;
        pool12.forEach(function(def, idx) {
            var entry = arr12[idx];
            if (!entry) return;
            if ((entry.progress || 0) < def.target) completed++;
            entry.progress = def.target;
        });
    }

    // 限时任务：进度同步拉满（含尚未开放阶段，开放后可直接领取）
    data = ensureLimitedTasks(data);
    buildLimitedTasks().forEach(function(def) {
        var entry = null;
        for (var i = 0; i < data.limitedTasks.length; i++) {
            if (data.limitedTasks[i].id === def.id) { entry = data.limitedTasks[i]; break; }
        }
        if (!entry) {
            entry = { id: def.id, progress: 0, claimed: false };
            data.limitedTasks.push(entry);
        }
        if ((entry.progress || 0) < def.target) completed++;
        entry.progress = def.target;
    });

    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已将全部日常/周常/赛季/每周事项任务进度拉满（' + completed + ' 个任务本次完成），经验需手动领取' });
    }
    return true;
}

// Dev：一键重置日常/周常/赛季任务（进度清零、领取状态清空，不扣除已获得的经验值）
// 同样以任务池为准遍历，确保界面上展示的所有任务条目状态都被重置。
function passDevResetAllTasks() {
    var data = getPassData();
    data = refreshDailyTasks(data);
    data = refreshWeeklyTasks(data);
    data = ensureSeasonTasks(data);
    data = ensureWeekly12Tasks(data);

    [
        { pool: PASS_DAILY_TASK_POOL, arr: data.dailyTasks },
        { pool: PASS_WEEKLY_TASK_POOL, arr: data.weeklyTasks },
        { pool: buildSeasonTasks(), arr: data.seasonTasks }
    ].forEach(function(group) {
        group.pool.forEach(function(def) {
            var entry = null;
            for (var i = 0; i < group.arr.length; i++) {
                if (group.arr[i].id === def.id) { entry = group.arr[i]; break; }
            }
            if (!entry) {
                entry = { id: def.id, progress: 0, claimed: false };
                group.arr.push(entry);
                return;
            }
            entry.progress = 0;
            entry.claimed = false;
        });
    });

    // 每周事项：重置 8 周全部任务进度与领取状态
    for (var rw = 1; rw <= PASS_WEEKLY12_TOTAL_WEEKS; rw++) {
        var rpool = PASS_WEEKLY12_TASK_POOLS[rw - 1];
        var rarr = data.weekly12Tasks[rw];
        if (!rpool || !rarr) continue;
        rpool.forEach(function(def, idx) {
            var entry = rarr[idx];
            if (!entry) return;
            entry.progress = 0;
            entry.claimed = false;
        });
    }

    // 限时任务：重置全部进度与领取状态（同时清除游戏页写入的桥接进度，避免重置后立即回流）
    data = ensureLimitedTasks(data);
    (data.limitedTasks || []).forEach(function(entry) {
        if (!entry) return;
        entry.progress = 0;
        entry.claimed = false;
    });
    try { localStorage.removeItem(_passLimitedExternalKey()); } catch (e) {}

    savePassData(data);
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证 Dev', message: '已重置全部日常/周常/赛季/每周事项任务进度与领取状态（已获得的经验值保留）' });
    }
    return true;
}

// 一键领取全部 EX 溢出奖励（每 10 溢出经验为 1 级）
// 每级免费档发「随机物品箱 · 中级」×1，付费档额外发「随机物品箱 · 高级」×1，全部自动存入仓库
function passClaimExReward() {
    if (_isPassSeasonLocked()) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: _getPassLockedMessage('领取奖励') });
        return false;
    }
    var data = getPassData();
    if (data.level < PASS_CONFIG.levelCap) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证', message: '需要先达到满级 120 级' });
        return false;
    }
    // EX 奖励按溢出经验每 10 发一次，一键领取当前全部可领等级
    var earnedFreeEx = Math.floor(data.expOverflow / PASS_CONFIG.expPerLevel);
    var pending = earnedFreeEx - data.exFreeClaimed;
    if (pending <= 0) {
        if (typeof showToast === 'function') showToast({ type: 'info', title: '通行证', message: '暂无可领取的 EX 溢出奖励' });
        return false;
    }
    var fromLevel = PASS_CONFIG.levelCap + data.exFreeClaimed + 1;   // 本次领取的起始 EX 等级
    var toLevel = PASS_CONFIG.levelCap + earnedFreeEx;               // 本次领取的结束 EX 等级
    // 按可领等级数一次性发放（静默入账，汇总至结算弹窗）
    data.exFreeClaimed += pending;
    var items = [];
    _passGrantSeasonItem(PASS_CONFIG.exFreeItem, pending, '通行证 EX 溢出免费奖励');
    _passCollectItem(items, PASS_CONFIG.exFreeItem, pending);
    if (data.isPremium) {
        data.exPremiumClaimed += pending;
        _passGrantSeasonItem(PASS_CONFIG.exPremiumItem, pending, '通行证 EX 溢出付费奖励');
        _passCollectItem(items, PASS_CONFIG.exPremiumItem, pending);
    }
    savePassData(data);
    _showPassExClaimResult({
        levels: pending,
        fromLevel: fromLevel,
        toLevel: toLevel,
        items: items,
        isPremium: !!data.isPremium
    });
    return true;
}

// 一键领取 EX 溢出奖励成功后展示（奖励弹窗，不使用提示横条）
function _showPassExClaimResult(r) {
    var W = (typeof WAREHOUSE_ITEMS !== 'undefined') ? WAREHOUSE_ITEMS : {};
    var freeName = W[PASS_CONFIG.exFreeItem] ? W[PASS_CONFIG.exFreeItem].name : '随机物品箱 · 中级';
    var premName = W[PASS_CONFIG.exPremiumItem] ? W[PASS_CONFIG.exPremiumItem].name : '随机物品箱 · 高级';
    var note = r.isPremium
        ? '免费档位「' + freeName + '」× ' + r.levels + '、付费档位「' + premName + '」× ' + r.levels + '，均已自动存入仓库'
        : '免费档位「' + freeName + '」× ' + r.levels + ' 已自动存入仓库，解锁付费通行证可每级额外获得「' + premName + '」';
    _showPassRewardModal({
        medalIcon: 'fa-infinity',
        medalColor: '#4ecdc4',
        title: '领取成功',
        subtitle: r.levels === 1
            ? '已领取 Lv.' + r.fromLevel + '（EX 溢出等级）的溢出奖励'
            : '已一键领取 Lv.' + r.fromLevel + ' ~ Lv.' + r.toLevel + ' 共 ' + r.levels + ' 级 EX 溢出奖励',
        items: r.items,
        note: note
    });
}

// 任务进度更新（通用入口，其他模块调用此函数）
// taskType: 'daily' | 'weekly' | 'season'
// taskId: 任务 id
// increment: 增量
function passUpdateTaskProgress(taskType, taskId, increment) {
    if (_isPassSeasonLocked()) return false;
    increment = parseInt(increment, 10) || 1;
    var data = getPassData();
    data = refreshDailyTasks(data);
    data = refreshWeeklyTasks(data);
    data = ensureSeasonTasks(data);

    var pool = taskType === 'daily' ? PASS_DAILY_TASK_POOL
             : taskType === 'weekly' ? PASS_WEEKLY_TASK_POOL
             : buildSeasonTasks();
    var arr = taskType === 'daily' ? data.dailyTasks
           : taskType === 'weekly' ? data.weeklyTasks
           : data.seasonTasks;
    var def = null;
    for (var i = 0; i < pool.length; i++) {
        if (pool[i].id === taskId) { def = pool[i]; break; }
    }
    if (!def) return false;
    var entry = null;
    for (var j = 0; j < arr.length; j++) {
        if (arr[j].id === taskId) { entry = arr[j]; break; }
    }
    if (!entry) return false;
    if (entry.claimed) return false;
    entry.progress = Math.min(def.target, (entry.progress || 0) + increment);
    savePassData(data);
    return { progress: entry.progress, target: def.target, complete: entry.progress >= def.target };
}

// 领取任务经验奖励
function passClaimTask(taskType, taskId) {
    if (_isPassSeasonLocked()) {
        var state = _getPassSeasonState();
        if (typeof showToast === 'function') showToast({ type: 'error', title: '任务', message: state === 'ended' ? '赛季已结束，任务暂未开放' : '赛季尚未开始，任务暂未开放' });
        return false;
    }
    var data = getPassData();
    data = refreshDailyTasks(data);
    data = refreshWeeklyTasks(data);
    data = ensureSeasonTasks(data);

    var pool = taskType === 'daily' ? PASS_DAILY_TASK_POOL
             : taskType === 'weekly' ? PASS_WEEKLY_TASK_POOL
             : buildSeasonTasks();
    var arr = taskType === 'daily' ? data.dailyTasks
           : taskType === 'weekly' ? data.weeklyTasks
           : data.seasonTasks;
    var def = null;
    for (var i = 0; i < pool.length; i++) {
        if (pool[i].id === taskId) { def = pool[i]; break; }
    }
    if (!def) return false;
    var entry = null;
    for (var j = 0; j < arr.length; j++) {
        if (arr[j].id === taskId) { entry = arr[j]; break; }
    }
    if (!entry) return false;
    if (entry.claimed) return false;
    if ((entry.progress || 0) < def.target) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '任务', message: '进度未完成' });
        return false;
    }
    entry.claimed = true;
    savePassData(data);
    passAddExp(def.exp, '完成' + (taskType === 'daily' ? '日常' : taskType === 'weekly' ? '周常' : '赛季') + '任务：' + def.title);
    return true;
}

// 领取限时任务经验奖励（仅当前已开放阶段的任务可领取）
function passClaimLimitedTask(taskId) {
    if (_isPassSeasonLocked()) {
        var state = _getPassSeasonState();
        if (typeof showToast === 'function') showToast({ type: 'error', title: '任务', message: state === 'ended' ? '赛季已结束，任务暂未开放' : '赛季尚未开始，任务暂未开放' });
        return false;
    }
    var data = getPassData();
    data = ensureLimitedTasks(data);

    var def = null;
    var visible = getPassLimitedVisibleTasks();
    for (var i = 0; i < visible.length; i++) {
        if (visible[i].id === taskId) { def = visible[i]; break; }
    }
    if (!def) return false;
    var entry = null;
    for (var j = 0; j < data.limitedTasks.length; j++) {
        if (data.limitedTasks[j].id === taskId) { entry = data.limitedTasks[j]; break; }
    }
    if (!entry || entry.claimed) return false;
    if ((entry.progress || 0) < def.target) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '任务', message: '进度未完成' });
        return false;
    }
    entry.claimed = true;
    savePassData(data);
    passAddExp(def.exp, '完成限时任务：' + def.title);
    return true;
}

// ==================== 便捷：计算满级进度 ====================
function passGetProgress() {
    var data = getPassData();
    var atCap = data.level >= PASS_CONFIG.levelCap;
    // 满级后每攒满 expPerLevel 点溢出经验即提升 1 级 EX 等级（121、122……无自然上限）
    var exLevel = atCap ? Math.floor((data.expOverflow || 0) / PASS_CONFIG.expPerLevel) : 0;
    var exInLevel = atCap ? ((data.expOverflow || 0) % PASS_CONFIG.expPerLevel) : 0;
    return {
        level: data.level,
        displayLevel: atCap ? PASS_CONFIG.levelCap + exLevel : data.level,
        exp: data.exp,
        expNeeded: PASS_CONFIG.expPerLevel,
        isPremium: data.isPremium,
        // 满级后经验条继续展示当前 EX 等级内的进度（0~expPerLevel）
        percent: atCap
            ? Math.floor((exInLevel / PASS_CONFIG.expPerLevel) * 100)
            : Math.floor((data.exp / PASS_CONFIG.expPerLevel) * 100),
        levelPercent: Math.min(100, Math.floor((data.level / PASS_CONFIG.levelCap) * 100)),
        atCap: atCap,
        exLevel: exLevel,
        exInLevel: exInLevel,
        exOverflow: data.expOverflow,
        exEarnedCount: exLevel,
        exClaimedCount: data.exFreeClaimed
    };
}

// ==================== 全局暴露 ====================
window.pass = {
    config: PASS_CONFIG,
    buildRewards: buildPassRewards,
    getData: getPassData,
    saveData: savePassData,
    addExp: passAddExp,
    buyLevel: passBuyLevel,
    buyPremium: passBuyPremium,
    buyBundle: passBuyBundle,
    claimLevelReward: passClaimLevelReward,
    claimAllLevelRewards: passClaimAllLevelRewards,
    isDevMode: _isPassDevMode,
    devUnlockAllLevels: passDevUnlockAllLevels,
    devLockAllLevels: passDevLockAllLevels,
    devSetLevel: passDevSetLevel,
    devResetPurchase: passDevResetPurchase,
    devCompleteAllTasks: passDevCompleteAllTasks,
    devResetAllTasks: passDevResetAllTasks,
    devToggleUnlockAll: _togglePassDevUnlock,
    // 弹窗版入口（「关于启动器 → 开发者调试」复用同一弹窗，避免一个功能两套样式）
    devOpenSetLevelModal: _openPassDevSetLevelModal,
    devOpenResetPurchaseModal: _openPassDevResetPurchaseModal,
    claimExReward: passClaimExReward,
    updateTask: passUpdateTaskProgress,
    claimTask: passClaimTask,
    // 赛季任务 · 限时任务
    claimLimitedTask: passClaimLimitedTask,
    getLimitedVisibleTasks: getPassLimitedVisibleTasks,
    isLimitedPhaseOpen: _isPassLimitedPhaseOpen,
    areLimitedPhasesOpen: _arePassLimitedAllPhasesOpen,
    // 每周事项（8 周）
    updateWeekly12Task: passUpdateWeekly12Progress,
    claimWeekly12Task: passClaimWeekly12Task,
    getWeekly12OpenWeeks: _getPassWeekly12OpenWeeks,
    devWeekly12EnableAll: passDevWeekly12EnableAll,
    devWeekly12CompleteAll: passDevWeekly12CompleteAll,
    devWeekly12DisableAll: passDevWeekly12DisableAll,
    devWeekly12ResetAll: passDevWeekly12ResetAll,
    isWeekly12DevUnlocked: _isWeekly12DevUnlocked,
    // 等级提速
    getBoostState: _getPassBoostState,
    updateBoostTask: passUpdateBoostProgress,
    claimBoostTask: passClaimBoostTask,
    devBoostOpen: passDevBoostOpen,
    devBoostClose: passDevBoostClose,
    devBoostWait: passDevBoostWait,
    devBoostCompleteAll: passDevBoostCompleteAll,
    // 阶段奖励
    getPhaseRewards: function() { return PASS_PHASE_REWARDS; },
    claimPhaseReward: passClaimPhaseReward,
    isPhaseUnlocked: _isPassPhaseUnlocked,
    devPhaseUnlockAll: passDevPhaseUnlockAll,
    devPhaseLockAll: passDevPhaseLockAll,
    devPhaseSetLevels: _openPassDevPhaseSetLevelsModal,
    // 赛季是否处于进行中（供每日签到等外部模块判断是否发放通行证固定奖励）
    // Dev「全部解禁」开启时视为赛季已开启；Dev「关闭通行证进行状态」开启时视为未开启
    isSeasonActive: function() { return _getPassSeasonState() === 'active'; },
    isDevUnlockAll: function() { return _passDevUnlockAll; },
    isDevForceLocked: function() { return _passDevForceLocked; },
    devToggleForceLocked: passDevToggleForceLocked,
    getSeasonState: _getPassSeasonState,
    getProgress: passGetProgress,
    openUI: openPassUI,
    closeUI: closePassUI,
    refreshUI: renderPassUI
};

// ==================== 通行证 UI 弹窗 ====================

var _passUI = {
    overlay: null,
    content: null,
    particleCanvas: null,
    lenis: null,
    threeScene: null,
    threeCamera: null,
    threeRenderer: null,
    threeParticles: null,
    animFrame: null,
    activeTab: 'rewards',   // rewards | tasks | seasonTasks | weekly12
    activeSubTab: 'daily',  // daily | weekly
    activeSeasonSub: 'resident', // resident | limited（赛季任务：常驻 / 限时）
    activeWeek12: 1,        // 当前选中的每周事项周次（1~12）
    week12Page: 0,          // 周次子标签当前页（0 起，每页 PASS_WEEKLY12_PAGE_SIZE 个按钮）
    isAnimating: false
};

// 注入全屏弹窗 HTML
function _buildPassHTML() {
    var cfg = PASS_CONFIG;
    return `
<div id="passOverlay" class="pass-overlay" style="display:none;">
    <canvas id="passParticleBg" class="pass-particle-bg"></canvas>
    <div class="pass-aurora pass-aurora-a"></div>
    <div class="pass-aurora pass-aurora-b"></div>
    <div class="pass-glow pass-glow-tl"></div>
    <div class="pass-glow pass-glow-br"></div>

    <div class="pass-container">
        <!-- ===== Header ===== -->
        <div class="pass-header">
            <div class="pass-header-left">
                <div class="pass-logo-wrap">
                    <i class="fas fa-anchor pass-logo-icon"></i>
                </div>
                <div class="pass-title-group">
                    <div class="pass-title-cn">${cfg.name}</div>
                    <div class="pass-title-en">${cfg.nameEn}</div>
                </div>
                <button class="pass-announcement-btn" id="passAnnouncementBtn" type="button" title="通行证手册">
                    <i class="fas fa-bullhorn"></i> 手册
                </button>
                <button class="pass-season-switch-btn" id="passSeasonSwitchBtn" type="button" title="回顾历史赛季">
                    <i class="fas fa-clock-rotate-left"></i> 回顾
                </button>
                <div class="pass-badge pass-badge-live" id="passSeasonBadge">
                    <i class="fas fa-circle"></i> 进行中
                </div>
                <div class="pass-season-time">
                    <div class="pass-season-time-item">
                        <i class="fas fa-play"></i>
                        <span class="pass-season-time-label">起始</span>
                        <span class="pass-season-time-value" id="passStartTime">2026-10-01 04:00</span>
                    </div>
                    <i class="fas fa-ellipsis pass-season-time-sep"></i>
                    <div class="pass-season-time-item">
                        <i class="fas fa-flag-checkered"></i>
                        <span class="pass-season-time-label">结束</span>
                        <span class="pass-season-time-value" id="passEndTime">2026-12-01 04:00</span>
                    </div>
                    <i class="fas fa-ellipsis pass-season-time-sep"></i>
                    <div class="pass-season-time-item pass-season-days-left" id="passSeasonDaysLeft">
                        <i class="fas fa-hourglass-half"></i>
                        <span class="pass-season-time-label" id="passSeasonDaysLeftLabel">剩余</span>
                        <span class="pass-season-time-value" id="passSeasonDaysLeftVal">--</span>
                    </div>
                </div>
            </div>
            <div class="pass-header-right">
                <!-- 开发者调试按钮（圆形图标按钮），位于右上角关闭按钮左侧 -->
                <div class="pass-dev-menu" id="passDevMenu" style="display:none;">
                    <button class="pass-btn pass-btn-dev pass-btn-dev-round" id="passDevMenuBtn" type="button" title="开发者调试">
                        <i class="fas fa-code"></i>
                    </button>
                    <div class="pass-dev-dropdown" id="passDevDropdown">
                        <div class="pass-dev-dropdown-title"><i class="fas fa-screwdriver-wrench"></i> 通行证调试功能</div>
                        <button class="pass-dev-item" type="button" data-dev-action="unlockLevels">
                            <i class="fas fa-lock-open pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键解锁所有通行证等级</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="lockLevels">
                            <i class="fas fa-lock pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键关闭所有等级解锁状态</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="completeTasks">
                            <i class="fas fa-bolt pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键完成日常/周常/赛季任务</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="resetTasks">
                            <i class="fas fa-rotate-left pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键重置日常/周常/赛季任务</span>
                        </button>
                        <div class="pass-dev-dropdown-divider"></div>
                        <button class="pass-dev-item pass-dev-item-toggle" type="button" data-dev-action="enableWeekly12All">
                            <i class="fas fa-calendar-plus pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键启用所有周任务（共计 8 周）</span>
                            <i class="fas fa-circle-check pass-dev-item-state"></i>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="completeWeekly12All">
                            <i class="fas fa-circle-check pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键完成所有周任务（共计 8 周）</span>
                        </button>
                        <button class="pass-dev-item pass-dev-item-toggle" type="button" data-dev-action="disableWeekly12All">
                            <i class="fas fa-ban pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">全部禁用（无视赛季时间限制）</span>
                            <i class="fas fa-circle-check pass-dev-item-state"></i>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="resetWeekly12All">
                            <i class="fas fa-eraser pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键重置所有周任务完成状态</span>
                        </button>
                        <div class="pass-dev-dropdown-divider"></div>
                        <button class="pass-dev-item" type="button" data-dev-action="boostOpen">
                            <i class="fas fa-gauge-high pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">开启等级提速</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="boostClose">
                            <i class="fas fa-circle-stop pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">关闭等级提速</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="boostWait">
                            <i class="fas fa-hourglass-half pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">进入等级提速等待期</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="boostComplete">
                            <i class="fas fa-list-check pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键完成等级提速所有任务</span>
                        </button>
                        <div class="pass-dev-dropdown-divider"></div>
                        <button class="pass-dev-item" type="button" data-dev-action="phaseUnlockAll">
                            <i class="fas fa-route pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键解锁阶段奖励所有等级</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="phaseLockAll">
                            <i class="fas fa-lock pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">一键关闭阶段奖励所有等级</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="phaseSetLevels">
                            <i class="fas fa-pen pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">自定义阶段奖励等级解锁状态</span>
                        </button>
                        <div class="pass-dev-dropdown-divider"></div>
                        <button class="pass-dev-item" type="button" data-dev-action="setLevel">
                            <i class="fas fa-pen pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">修改通行证等级</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="resetPurchase">
                            <i class="fas fa-eraser pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">重置通行证购买状态</span>
                        </button>
                        <div class="pass-dev-dropdown-divider"></div>
                        <button class="pass-dev-item pass-dev-item-toggle" type="button" data-dev-action="unlockSeason">
                            <i class="fas fa-unlock pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">全部解禁（无视赛季时间限制）</span>
                            <i class="fas fa-circle-check pass-dev-item-state"></i>
                        </button>
                        <button class="pass-dev-item pass-dev-item-toggle" type="button" data-dev-action="forceLock">
                            <i class="fas fa-power-off pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">关闭通行证进行状态（将通行证恢复至未开启状态）</span>
                            <i class="fas fa-circle-check pass-dev-item-state"></i>
                        </button>
                        <button class="pass-dev-item pass-dev-item-toggle" type="button" data-dev-action="offSeason">
                            <i class="fas fa-moon pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">进入休赛期 / 关闭休赛期</span>
                            <i class="fas fa-circle-check pass-dev-item-state"></i>
                        </button>
                        <div class="pass-dev-dropdown-divider"></div>
                        <button class="pass-dev-item pass-dev-item-toggle" type="button" data-dev-action="enableLimitedAll">
                            <i class="fas fa-hourglass-half pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">启用全部限时任务（无视阶段解锁时间）</span>
                            <i class="fas fa-circle-check pass-dev-item-state"></i>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="completeLimitedAll">
                            <i class="fas fa-circle-check pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">完成全部限时任务</span>
                        </button>
                        <button class="pass-dev-item" type="button" data-dev-action="resetLimitedAll">
                            <i class="fas fa-eraser pass-dev-item-icon"></i>
                            <span class="pass-dev-item-label">重置所有限时任务完成状态</span>
                        </button>
                    </div>
                </div>
                <button class="pass-close-btn" id="passCloseBtn" title="关闭">
                    <i class="fas fa-times"></i>
                </button>
            </div>
        </div>

        <!-- ===== Hero 进度条 ===== -->
        <div class="pass-hero">
            <div class="pass-hero-left">
                <div class="pass-level-ring" id="passLevelRing">
                    <svg class="pass-ring-svg" viewBox="0 0 120 120">
                        <circle class="pass-ring-bg" cx="60" cy="60" r="54"></circle>
                        <circle class="pass-ring-fg" cx="60" cy="60" r="54" id="passRingFg"></circle>
                    </svg>
                    <div class="pass-level-text">
                        <div class="pass-level-num" id="passLevelNum">0</div>
                        <div class="pass-level-label">等级</div>
                    </div>
                </div>
                <div class="pass-exp-block">
                    <div class="pass-exp-label">经验值</div>
                    <div class="pass-exp-bar">
                        <div class="pass-exp-fill" id="passExpFill"></div>
                        <div class="pass-exp-glow"></div>
                    </div>
                    <div class="pass-exp-text" id="passExpText">0 / 10</div>
                </div>
            </div>
            <div class="pass-hero-right">
                <div class="pass-hero-stats">
                    <div class="pass-stat">
                        <div class="pass-stat-num" id="passStatPrecoin" style="color:#ffd93d;">0</div>
                        <div class="pass-stat-label"><i class="fas fa-coins"></i>PRE Coin</div>
                    </div>
                    <div class="pass-stat">
                        <div class="pass-stat-num" id="passStatCap">120</div>
                        <div class="pass-stat-label">等级上限</div>
                    </div>
                    <div class="pass-stat pass-stat-clickable" id="passStatExpCalc" title="计算当前可获取的通行证经验与等级">
                        <div class="pass-stat-num" style="color:#7ee8fa;"><i class="fas fa-calculator"></i></div>
                        <div class="pass-stat-label">计算器</div>
                    </div>
                    <div class="pass-stat">
                        <div class="pass-stat-num" id="passStatPremium">免费</div>
                        <div class="pass-stat-label">当前档位</div>
                    </div>
                    <div class="pass-season-locked-msg">⛔ 赛季未开始 ⛔</div>
                </div>
                <div class="pass-buy-panel">
                    <div class="pass-buy-row">
                        <button class="pass-btn pass-btn-primary" id="passBtnBuyLevel"><i class="fas fa-arrow-up"></i> 购买等级</button>
                        <button class="pass-btn pass-btn-premium-ghost" id="passBtnBuyPremium" style="display:none;"><i class="fas fa-gem"></i> 解锁付费通行证</button>
                    </div>
                    <div class="pass-buy-hint">每级 <b>300</b> PRE Coin · 付费通行证 <b>6480</b> PRE Coin</div>
                    <div class="pass-season-locked-msg">⛔ 赛季未开始 ⛔</div>
                </div>
            </div>
        </div>

        <!-- ===== 子条目悬浮气泡：位于经验值进度条下方、对应条目上方 ===== -->
        <div class="pass-subtab-bubble" id="passSubtabBubble" aria-hidden="true">
            <div class="pass-subtab-bubble-inner">
                <!-- 通行证任务子条目：日常 / 周常 -->
                <div class="pass-subtabs-inline" id="passSubtabsInline">
                    <div class="pass-subtab active" data-sub="daily"><i class="fas fa-sun"></i> 日常</div>
                    <div class="pass-subtab" data-sub="weekly"><i class="fas fa-calendar-week"></i> 周常</div>
                </div>
                <!-- 赛季任务子条目：常驻任务 / 限时任务 -->
                <div class="pass-subtabs-inline" id="passSeasonSubtabsInline">
                    <div class="pass-subtab active" data-season-sub="resident"><i class="fas fa-mountain"></i> 常驻任务</div>
                    <div class="pass-subtab" data-season-sub="limited"><i class="fas fa-hourglass-half"></i> 限时任务</div>
                </div>
                <!-- 每周事项子条目：周次选择 -->
                <div class="pass-subtabs-inline pass-weekly12-subtabs-inline" id="passWeekly12SubtabsInline"></div>
            </div>
            <i class="pass-subtab-bubble-arrow"></i>
        </div>

        <!-- ===== Tabs ===== -->
        <div class="pass-tabs">
            <div class="pass-tab active" data-tab="rewards" id="passTabRewards">
                <i class="fas fa-trophy"></i> 赛季通行证
            </div>
            <div class="pass-tab" data-tab="tasks" id="passTabTasks">
                <i class="fas fa-list-check"></i> 通行证任务
                <span class="pass-tab-dot" id="passTaskDot" style="display:none;"></span>
            </div>
            <div class="pass-tab" data-tab="seasonTasks" id="passTabSeasonTasks">
                <i class="fas fa-mountain"></i> 赛季任务
            </div>
            <div class="pass-tab" data-tab="weekly12" id="passTabWeekly12">
                <i class="fas fa-calendar-check"></i> 每周事项
                <span class="pass-tab-dot" id="passWeekly12Dot" style="display:none;"></span>
            </div>
            <div class="pass-tab" data-tab="phase" id="passTabPhase">
                <i class="fas fa-route"></i> 阶段奖励
            </div>
            <div class="pass-tab pass-tab-gold" data-tab="progress" id="passTabProgress">
                <i class="fas fa-chart-pie"></i> 赛季完成度
            </div>
            <div class="pass-tab" data-tab="boost" id="passTabBoost" style="display:none;">
                <i class="fas fa-gauge-high"></i> 等级提速
                <span class="pass-tab-dot" id="passBoostDot" style="display:none;"></span>
            </div>
            <!-- 每周事项更新倒计时：随「每周事项」标签一同滑出，显示在 Tab 栏内 -->
            <div class="pass-weekly12-countdown-intab" id="passWeekly12CountdownTab" style="display:none;"></div>
            <!-- 右侧工具组：滚动提示 + 刷新倒计时（任务页）+ 全部领取（不占用内容区高度） -->
            <div class="pass-tabs-right">
                <div class="pass-reward-scroll-hint" id="passScrollHint"><i class="fas fa-arrows-left-right"></i> 左右滑动查看更多等级奖励</div>
                <div class="pass-refresh-hint" id="passRefreshHint" style="display:none;"><i class="fas fa-clock"></i> <span id="passRefreshHintText"></span></div>
                <button class="pass-btn pass-btn-primary" id="passBtnClaimAll"><i class="fas fa-gifts"></i> 全部领取</button>
            </div>
        </div>

        <!-- ===== 一键领取已完成内容 bar（通行证任务 / 每周事项 / 等级提速 条目内显示） ===== -->
        <div class="pass-quickclaim-bar" id="passQuickClaimBar" style="display:none;">
            <div class="pass-quickclaim-info" id="passQuickClaimInfo">
                <i class="fas fa-circle-info"></i> 一键领取当前条目内所有已完成任务（仅增加通行证等级经验，不领取等级奖励）
            </div>
            <button class="pass-btn pass-btn-disabled" id="passBtnQuickClaim" type="button" disabled>
                <i class="fas fa-bolt"></i> 一键领取已完成内容
            </button>
        </div>

        <!-- ===== Content ===== -->
        <div class="pass-content-scroll" id="passContentScroll">
            <!-- 奖励视图 -->
            <div class="pass-view" id="passViewRewards">
                <div class="pass-rewards-layout">
                    <div class="pass-rewards-grid" id="passRewardsGrid"></div>
                    <!-- 本赛季通行证物品 3D 展示（右侧，无外边框，悬浮效果，自动轮换 + 左右三角手动切换） -->
                    <div class="pass-showcase" id="passShowcase">
                        <div class="pass-showcase-stage" id="passShowcaseStage" style="--ps-accent:#6fe3ff;--ps-accent-rgb:111,227,255;">
                            <div class="pass-showcase-index" id="passShowcaseIndex">01 / 01</div>
                            <div class="pass-showcase-tilt">
                                <div class="pass-showcase-ensemble" id="passShowcaseCard"></div>
                            </div>
                            <button class="pass-showcase-arrow prev" id="passShowcasePrev" type="button" title="上一件物品">
                                <i class="fas fa-caret-left"></i>
                            </button>
                            <button class="pass-showcase-arrow next" id="passShowcaseNext" type="button" title="下一件物品">
                                <i class="fas fa-caret-right"></i>
                            </button>
                        </div>
                        <div class="pass-showcase-caption">
                            <div class="pass-showcase-name" id="passShowcaseName">本赛季通行证物品</div>
                            <div class="pass-showcase-meta" id="passShowcaseMeta">全赛季合计</div>
                        </div>
                    </div>
                </div>
            </div>
            <!-- 任务视图 -->
            <div class="pass-view pass-view-hidden" id="passViewTasks">
                <div class="pass-tasks-list" id="passTasksList"></div>
            </div>
            <!-- 赛季任务视图（常驻任务 / 限时任务） -->
            <div class="pass-view pass-view-hidden" id="passViewSeason">
                <div class="pass-tasks-list" id="passSeasonTasksList"></div>
            </div>
            <!-- 每周事项视图 -->
            <div class="pass-view pass-view-hidden" id="passViewWeekly12">
                <div class="pass-tasks-list" id="passWeekly12TasksList"></div>
            </div>
            <!-- 等级提速视图 -->
            <div class="pass-view pass-view-hidden" id="passViewBoost">
                <div class="pass-boost-header" id="passBoostHeader"></div>
                <div class="pass-tasks-list" id="passBoostTasksList"></div>
            </div>
            <!-- 阶段奖励视图 -->
            <div class="pass-view pass-view-hidden" id="passViewPhase">
                <div id="passPhaseContent"></div>
            </div>
            <!-- 赛季完成度视图 -->
            <div class="pass-view pass-view-hidden" id="passViewProgress">
                <div class="pass-progress-view" id="passProgressContent"></div>
            </div>
        </div>

        <!-- ===== Footer hint ===== -->
        <div class="pass-footer-hint">
            <span> ${cfg.name} ————  ${cfg.nameEn}</span>
        </div>

        <!-- ===== 休赛期居中提示（仅休赛期显示） ===== -->
        <div class="pass-offseason-msg" id="passOffseasonMsg" style="display:none;">
            <div class="pass-boost-wait-icon"><i class="fas fa-hourglass-half"></i></div>
            <div class="pass-boost-wait-title">赛季已结束</div>
            <div class="pass-boost-wait-desc">当前为休赛期，下一赛季正在筹备中</div>
            <div class="pass-boost-wait-note">开启时间以及更多详情请等待后续活动公告以获取更多内容</div>
        </div>
    </div>

    <!-- ===== 购买等级弹窗 ===== -->
    <div class="pass-modal-overlay" id="passBuyLevelModal" style="display:none;">
        <div class="pass-modal-box pass-buylevel-modal">
            <div class="pass-modal-title">购买通行证等级</div>
            <div class="pass-modal-subtitle">输入想要提升的等级数（不可超过当前剩余等级），或在右侧滚轮中滑动快速选择</div>
            <div class="pass-modal-body pass-buylevel-body">
                <!-- 左侧：常规购买内容 -->
                <div class="pass-buylevel-left">
                    <div class="pass-buylevel-control">
                        <button class="pass-step-btn pass-jump-btn" id="passStepLowest" type="button" title="跳回 1 级">最低</button>
                        <button class="pass-btn pass-btn-mini pass-step-btn" id="passStepMinus"><i class="fas fa-minus"></i></button>
                        <input type="number" id="passBuyLevelInput" class="pass-buylevel-input" min="1" value="1">
                        <button class="pass-btn pass-btn-mini pass-step-btn" id="passStepPlus"><i class="fas fa-plus"></i></button>
                        <button class="pass-step-btn pass-jump-btn" id="passStepHighest" type="button" title="跳到最高可购买等级">最高</button>
                    </div>
                    <div class="pass-buylevel-info">
                        <div class="pass-buylevel-row">
                            <span>当前等级</span>
                            <span id="passBuyCurLevel">0</span>
                        </div>
                        <div class="pass-buylevel-row">
                            <span>剩余可购买</span>
                            <span id="passBuyMaxLevel">120</span>
                        </div>
                        <div class="pass-buylevel-row">
                            <span>当前 PRE Coin</span>
                            <span><span id="passBuyBalanceNum">0</span> <i class="fas fa-coins" style="color:#ffd93d;"></i></span>
                        </div>
                        <div class="pass-buylevel-row pass-buylevel-cost">
                            <span>所需 PRE Coin</span>
                            <span><span id="passBuyCostNum">300</span> <i class="fas fa-coins" style="color:#ffd93d;"></i></span>
                        </div>
                    </div>
                    <div class="pass-buylevel-warn" id="passBuyLevelWarn" style="display:none;"></div>
                </div>
                <!-- 右侧：数字滚轮（上下滑动快速选择等级） -->
                <div class="pass-buylevel-right">
                    <div class="pass-wheel">
                        <div class="pass-wheel-viewport" id="passBuyWheelViewport">
                            <div class="pass-wheel-track" id="passBuyWheelTrack"></div>
                        </div>
                        <!-- 中间选中数字的圆形外框 -->
                        <div class="pass-wheel-ring"></div>
                    </div>
                    <div class="pass-wheel-hint"><i class="fas fa-arrows-up-down"></i> 上下滑动选择等级</div>
                </div>
            </div>
            <div class="pass-modal-footer">
                <button class="pass-btn pass-btn-ghost" id="passBuyLevelCancel">取消</button>
                <button class="pass-btn pass-btn-primary" id="passBuyLevelConfirm"><i class="fas fa-check"></i> 确定</button>
            </div>
        </div>
    </div>

    <!-- ===== 购买等级二次确认弹窗 ===== -->
    <div class="pass-modal-overlay" id="passBuyLevelConfirmModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-sm">
            <div class="pass-modal-title">确认购买</div>
            <div class="pass-modal-body pass-confirm-body">
                <div class="pass-confirm-icon"><i class="fas fa-coins"></i></div>
                <div class="pass-confirm-text" id="passBuyLevelConfirmText">是否确认购买？</div>
            </div>
            <div class="pass-modal-footer">
                <button class="pass-btn pass-btn-ghost" id="passBuyLevelConfirmCancel">取消</button>
                <button class="pass-btn pass-btn-primary" id="passBuyLevelConfirmOk"><i class="fas fa-check"></i> 确认购买</button>
            </div>
        </div>
    </div>

    <!-- ===== 购买付费通行证弹窗 ===== -->
    <div class="pass-modal-overlay" id="passBuyPremiumModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-lg">
            <div class="pass-modal-title">购买付费通行证</div>
            <div class="pass-modal-subtitle">购买后即可解锁全部付费档位奖励</div>
            <div class="pass-modal-body">
                <div class="pass-premium-intro">
                    是否要花费 <b>6480 PRE 硬币</b> 购买付费通行证？<br>
                    购买通行证后您将陆续获得以下福利：
                </div>
                <div class="pass-premium-items" id="passPremiumItemsList"></div>
                <div class="pass-premium-cost">总计：6480 <i class="fas fa-coins" style="color:#ffd93d;"></i> PRE Coin</div>
            </div>
            <div class="pass-modal-footer">
                <button class="pass-btn pass-btn-ghost" id="passBuyPremiumCancel">取消</button>
                <button class="pass-btn pass-btn-premium-ghost" id="passBuyPremiumConfirm"><i class="fas fa-gem"></i> 确认购买</button>
            </div>
        </div>
    </div>

    <!-- ===== 购买方式选择弹窗 ===== -->
    <div class="pass-modal-overlay" id="passPurchaseSelectModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-xl">
            <div class="pass-modal-title">是否要进行购买？</div>
            <div class="pass-modal-subtitle">我们为您提供了以下两种组合方式</div>
            <div class="pass-modal-body pass-select-body">
                <button class="pass-select-card" id="passSelectBody">
                    <div class="pass-select-icon"><i class="fas fa-gem"></i></div>
                    <div class="pass-select-info">
                        <div class="pass-select-name">${cfg.shortName || cfg.name}通行证本体</div>
                        <div class="pass-select-desc">解锁全部 120 级付费档位奖励，福利陆续领取</div>
                    </div>
                    <div class="pass-select-price" id="passSelectBodyPrice"><span class="pass-select-price-num">6480</span> <i class="fas fa-coins"></i></div>
                </button>
                <button class="pass-select-card pass-select-card-bundle" id="passSelectBundle">
                    <div class="pass-select-icon"><i class="fas fa-box-open"></i></div>
                    <div class="pass-select-info">
                        <div class="pass-select-name">${cfg.shortName || cfg.name}通行证组合包 <span class="pass-select-tag" id="passSelectBundleTag">限时 8 折</span></div>
                        <div class="pass-select-desc">通行证本体 + 立即获得 ${cfg.bundleBonusExp || 100} 点通行证经验值、经验值补给卡Ⅳ×2、PRE Coin 补给包Ⅳ×1、第二赛季纪念徽章</div>
                    </div>
                    <div class="pass-select-price" id="passSelectBundlePrice"></div>
                </button>
            </div>
            <div class="pass-modal-footer">
                <button class="pass-btn pass-btn-ghost" id="passPurchaseSelectCancel">取消</button>
            </div>
        </div>
    </div>

    <!-- ===== 购买通行证组合包弹窗 ===== -->
    <div class="pass-modal-overlay" id="passBuyBundleModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-lg">
            <div class="pass-modal-title">购买通行证组合包</div>
            <div class="pass-modal-subtitle">一次购齐通行证本体全部内容与专属豪礼</div>
            <div class="pass-modal-body">
                <div class="pass-premium-intro">
                    购买通行证组合包后，您除了可以直接获取通行证本体内容，您还将立即获得 ${cfg.bundleBonusExp || 100} 点通行证经验值（相当于 10 个通行证等级），以及两张经验值补给卡 Ⅳ和一份PRE Coin 补给包 Ⅳ，此外还可获得一个新的徽章为「第二赛季纪念徽章」，此徽章可展示在您的用户名片内
                </div>
                <div class="pass-bundle-extras" id="passBundleExtras"></div>
                <div class="pass-premium-intro">以下为通行证本体包含的全部付费档位奖励（购买后陆续领取）：</div>
                <div class="pass-premium-items" id="passBundleItemsList"></div>
                <div class="pass-premium-cost" id="passBundleCost"></div>
            </div>
            <div class="pass-modal-footer">
                <button class="pass-btn pass-btn-ghost" id="passBuyBundleCancel">取消</button>
                <button class="pass-btn pass-btn-premium-ghost" id="passBuyBundleConfirm"><i class="fas fa-gem"></i> 确认购买</button>
            </div>
        </div>
    </div>

    <!-- ===== 等级获取计算弹窗 ===== -->
    <div class="pass-modal-overlay" id="passExpCalcModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-lg pass-modal-box-expcalc">
            <div class="pass-modal-title">等级获取计算</div>
            <div class="pass-modal-subtitle">统计当前各任务系统中仍可获取的通行证经验，并折算为通行证等级</div>
            <div class="pass-modal-body" id="passExpCalcBody"></div>
            <div class="pass-modal-footer">
                <button class="pass-btn pass-btn-primary" id="passExpCalcOk"><i class="fas fa-check"></i> 知道了</button>
            </div>
        </div>
    </div>

    <!-- ===== Dev：重置通行证购买状态确认弹窗 ===== -->
    <div class="pass-modal-overlay" id="passDevResetPurchaseModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-sm">
            <div class="pass-modal-title">重置通行证购买状态</div>
            <div class="pass-modal-body pass-confirm-body">
                <div class="pass-confirm-icon pass-confirm-icon-danger"><i class="fas fa-triangle-exclamation"></i></div>
                <div class="pass-confirm-text">
                    是否要重置通行证的购买状态？<br>
                    （通行证本体及其通行证组合包）<br>
                    <span class="pass-confirm-danger">开发者模式下重置通行证后不返还 PRE Coin</span>
                </div>
            </div>
            <div class="pass-modal-footer">
                <button class="pass-btn pass-btn-ghost" id="passDevResetPurchaseCancel">取消</button>
                <button class="pass-btn pass-btn-danger" id="passDevResetPurchaseOk"><i class="fas fa-check"></i> 确定</button>
            </div>
        </div>
    </div>

    <!-- ===== 回顾历史赛季弹窗 ===== -->
    <div class="pass-modal-overlay" id="passSeasonSwitchModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-season">
            <div class="pass-modal-title">回顾历史赛季</div>
            <div class="pass-modal-subtitle">选择要回顾的历史赛季，点击对应赛季卡片即可查看</div>
            <div class="pass-season-rail">
                <div class="pass-season-grid" id="passSeasonGrid"></div>
                <div class="pass-season-nav">
                    <button class="pass-season-nav-btn" id="passSeasonNavPrev" type="button" title="向左查看赛季">
                        <i class="fas fa-caret-left"></i>
                    </button>
                    <button class="pass-season-nav-btn" id="passSeasonNavNext" type="button" title="向右查看赛季">
                        <i class="fas fa-caret-right"></i>
                    </button>
                </div>
            </div>
        </div>
    </div>

    <!-- ===== 赛季完成度弹窗（从赛季切换卡片右上角标签打开） ===== -->
    <div class="pass-modal-overlay" id="passSeasonProgressModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-season-progress">
            <div class="pass-ann-head">
                <div class="pass-ann-head-text">
                    <div class="pass-modal-title" id="passSeasonProgressTitle">赛季完成度</div>
                    <div class="pass-modal-subtitle">查看该赛季的通行证完成度概览</div>
                </div>
                <button class="pass-ann-close" id="passSeasonProgressClose" type="button" title="关闭">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="pass-season-progress-body" id="passSeasonProgressBody"></div>
        </div>
    </div>

    <!-- ===== 通行证公告弹窗 ===== -->
    <div class="pass-modal-overlay" id="passAnnouncementModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-announcement">
            <div class="pass-ann-head">
                <div class="pass-ann-head-text">
                    <div class="pass-ann-title-row">
                        <div class="pass-modal-title">通行证手册</div>
                        <!-- 赛季切换按钮：常态显示「第 X 赛季」，点击展开多级菜单切换各赛季公告 -->
                        <div class="pass-ann-season-select" id="passAnnSeasonSelect">
                            <button class="pass-ann-season-btn" id="passAnnSeasonBtn" type="button" title="切换查看其他赛季的公告内容">
                                <i class="fas fa-layer-group"></i>
                                <span id="passAnnSeasonBtnText">第 2 赛季</span>
                                <i class="fas fa-chevron-down pass-ann-season-arrow"></i>
                            </button>
                            <div class="pass-ann-season-menu" id="passAnnSeasonMenu"></div>
                        </div>
                    </div>
                    <div class="pass-modal-subtitle">本手册将帮助您了解赛季通行证的最新动态与规则说明</div>
                </div>
                <button class="pass-ann-close" id="passAnnouncementClose" type="button" title="关闭">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="pass-ann-layout">
                <div class="pass-ann-list" id="passAnnList"></div>
                <div class="pass-ann-divider"></div>
                <div class="pass-ann-content" id="passAnnContent"></div>
            </div>
        </div>
    </div>

    <!-- ===== 奖励结算弹窗（领取等级奖励 / 购买通行证后统一展示获得物品） ===== -->
    <div class="pass-modal-overlay" id="passRewardModal" style="display:none;">
        <div class="pass-modal-box pass-modal-box-rewards">
            <div class="pass-reward-result-head">
                <div class="pass-reward-result-medal" id="passRewardMedal"><i class="fas fa-gift"></i></div>
                <div class="pass-reward-result-headtext">
                    <div class="pass-modal-title" id="passRewardTitle">领取奖励</div>
                    <div class="pass-modal-subtitle" id="passRewardSubtitle"></div>
                </div>
            </div>
            <div class="pass-modal-body pass-reward-result-body" id="passRewardBody"></div>
            <div class="pass-modal-footer pass-reward-result-footer">
                <button class="pass-btn pass-btn-primary" id="passRewardOk"><i class="fas fa-check"></i> 确定</button>
            </div>
        </div>
    </div>
</div>
    `;
}

function openPassUI() {
    // 打开行为计入任务进度：日常「查看通行证」+ 周常「关注通行证」（赛季锁定时内部自动忽略）
    try { passUpdateTaskProgress('daily', 'd_pass', 1); } catch (e) {}
    try { passUpdateTaskProgress('weekly', 'w_pass3', 1); } catch (e) {}
    if (_passUI.overlay) {
        _passUI.overlay.style.display = 'flex';
        // 恢复粒子动画
        _passUI._particleRunning = true;
        // 重新渲染最新数据
        renderPassUI();
        // 进入通行证：等级卡片自动定位到当前等级
        _scrollPassRewardsToCurrentLevel(false);
        // 恢复 3D 物品展示自动轮换
        if (_passUI.activeTab === 'rewards') _passShowcaseStart();
        _animatePassEnter();
        return;
    }

    // 首次创建
    document.body.insertAdjacentHTML('beforeend', _buildPassHTML());
    _passUI.overlay = document.getElementById('passOverlay');
    _passUI.content = _passUI.overlay.querySelector('.pass-container');
    // 构建的 overlay 默认为 display:none，首次创建时必须立即显示，
    // 否则仅播放透明度过场而窗口不可见，需再次点击（走已存在分支）才出现
    _passUI.overlay.style.display = 'flex';
    _passUI._particleRunning = true;

    _initPassParticles();
    _bindPassEvents();
    _initPassLenis();
    renderPassUI();
    // 进入通行证：等级卡片自动定位到当前等级
    _scrollPassRewardsToCurrentLevel(false);
    // 启动 3D 物品展示自动轮换（仅「赛季通行证」条目内生效）
    if (_passUI.activeTab === 'rewards') _passShowcaseStart();
    _animatePassEnter();
}

function closePassUI() {
    if (!_passUI.overlay) return;
    // 暂停粒子动画，释放 GPU
    _passUI._particleRunning = false;
    // 停止 3D 物品展示自动轮换
    _passShowcaseStop();
    _animatePassExit(function() {
        _passUI.overlay.style.display = 'none';
    });
}

function _animatePassEnter() {
    if (typeof gsap === 'undefined') {
        _passUI.overlay.style.display = 'flex';
        return;
    }
    if (_passUI.isAnimating) return;
    _passUI.isAnimating = true;

    gsap.fromTo(_passUI.overlay, { opacity: 0 }, { opacity: 1, duration: 0.4 });
    gsap.fromTo('.pass-container', { scale: 0.92, y: 40, opacity: 0 }, {
        scale: 1, y: 0, opacity: 1,
        duration: 0.6, ease: 'back.out(1.3)', delay: 0.05
    });
    gsap.fromTo('.pass-header', { y: -20, opacity: 0 }, {
        y: 0, opacity: 1, duration: 0.5, ease: 'power2.out', delay: 0.15
    });
    gsap.fromTo('.pass-hero', { y: 30, opacity: 0 }, {
        y: 0, opacity: 1, duration: 0.5, ease: 'power2.out', delay: 0.25
    });
    gsap.fromTo('.pass-tabs', { y: 20, opacity: 0 }, {
        y: 0, opacity: 1, duration: 0.5, ease: 'power2.out', delay: 0.35
    });

    setTimeout(function() { _passUI.isAnimating = false; }, 700);
}

function _animatePassExit(done) {
    if (typeof gsap === 'undefined') { done && done(); return; }
    gsap.to('.pass-container', { scale: 0.95, y: 30, opacity: 0, duration: 0.35, ease: 'power2.in' });
    gsap.to(_passUI.overlay, { opacity: 0, duration: 0.3, delay: 0.1 });
    setTimeout(done || function(){}, 450);
}

// ==================== Three.js 粒子背景 ====================
function _initPassParticles() {
    try {
        if (typeof THREE === 'undefined') return;
        var canvas = document.getElementById('passParticleBg');
        if (!canvas) return;

        _passUI.threeScene = new THREE.Scene();
        var w = canvas.offsetWidth || window.innerWidth;
        var h = canvas.offsetHeight || window.innerHeight;
        _passUI.threeCamera = new THREE.PerspectiveCamera(60, w / h, 0.1, 1000);
        _passUI.threeCamera.position.z = 50;
        _passUI.threeRenderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
        _passUI.threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        _passUI.threeRenderer.setSize(w, h, false);

        // 粒子（精简：40 粒 + 低透明度 + 慢速旋转，避免卡顿与遮挡 UI）
        var geo = new THREE.BufferGeometry();
        var count = 40;
        var positions = new Float32Array(count * 3);
        var colors = new Float32Array(count * 3);
        var palette = [
            new THREE.Color('#6fe3ff'),
            new THREE.Color('#c44569'),
            new THREE.Color('#f8b500'),
            new THREE.Color('#3f9bff'),
            new THREE.Color('#00cec9')
        ];
        for (var i = 0; i < count; i++) {
            positions[i * 3 + 0] = (Math.random() - 0.5) * 100;
            positions[i * 3 + 1] = (Math.random() - 0.5) * 60;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 40;
            var c = palette[Math.floor(Math.random() * palette.length)];
            colors[i * 3 + 0] = c.r;
            colors[i * 3 + 1] = c.g;
            colors[i * 3 + 2] = c.b;
        }
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        var mat = new THREE.PointsMaterial({
            size: 0.35,
            vertexColors: true,
            transparent: true,
            opacity: 0.25,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        _passUI.threeParticles = new THREE.Points(geo, mat);
        _passUI.threeScene.add(_passUI.threeParticles);

        // 动画循环（节流 + 可暂停，避免关闭后仍占用 GPU）
        var startTime = Date.now();
        var frameCounter = 0;
        function tick() {
            _passUI.animFrame = requestAnimationFrame(tick);
            if (!_passUI._particleRunning) return; // 暂停时跳过重绘
            frameCounter++;
            if (frameCounter % 3 !== 0) return; // 每 3 帧渲染一次（≈20fps）
            var t = (Date.now() - startTime) * 0.00008;
            _passUI.threeParticles.rotation.y = t * 0.3;
            _passUI.threeParticles.rotation.x = t * 0.1;
            _passUI.threeRenderer.render(_passUI.threeScene, _passUI.threeCamera);
        }
        tick();

        // Resize
        window.addEventListener('resize', function() {
            if (!_passUI.threeRenderer) return;
            var c = document.getElementById('passParticleBg');
            if (!c) return;
            var ww = c.offsetWidth || window.innerWidth;
            var hh = c.offsetHeight || window.innerHeight;
            _passUI.threeRenderer.setSize(ww, hh, false);
            _passUI.threeCamera.aspect = ww / hh;
            _passUI.threeCamera.updateProjectionMatrix();
        });
    } catch (e) {
        console.warn('[Pass] Three.js particle init failed:', e.message);
    }
}

// ==================== 滚动（使用原生滚动，避免 Lenis 导致卡顿） ====================
function _initPassLenis() {
    // 保留函数占位，使用浏览器原生滚动以保证流畅度
    return;
}

// ==================== 事件绑定 ====================
function _bindPassEvents() {
    // 关闭
    document.getElementById('passCloseBtn').addEventListener('click', closePassUI);
    _passUI.overlay.addEventListener('click', function(e) {
        if (e.target === _passUI.overlay) closePassUI();
    });
    document.addEventListener('keydown', _passEscHandler = function(e) {
        if (e.key !== 'Escape' || !_passUI.overlay || _passUI.overlay.style.display === 'none') return;
        // 开发者调试菜单展开时，Esc 优先收起菜单而非关闭整个通行证
        var devMenuEl = document.getElementById('passDevMenu');
        if (devMenuEl && devMenuEl.classList.contains('pass-dev-menu-open')) {
            devMenuEl.classList.remove('pass-dev-menu-open');
            return;
        }
        closePassUI();
    });

    // Tab 切换（切换时收起开发者调试菜单）
    document.getElementById('passTabRewards').addEventListener('click', function() { if (_passUI._closeDevMenu) _passUI._closeDevMenu(); _switchPassTab('rewards'); });
    document.getElementById('passTabTasks').addEventListener('click', function() { if (_passUI._closeDevMenu) _passUI._closeDevMenu(); _switchPassTab('tasks'); });
    document.getElementById('passTabSeasonTasks').addEventListener('click', function() { if (_passUI._closeDevMenu) _passUI._closeDevMenu(); _switchPassTab('seasonTasks'); });
    document.getElementById('passTabWeekly12').addEventListener('click', function() { if (_passUI._closeDevMenu) _passUI._closeDevMenu(); _switchPassTab('weekly12'); });
    document.getElementById('passTabPhase').addEventListener('click', function() { if (_passUI._closeDevMenu) _passUI._closeDevMenu(); _switchPassTab('phase'); });
    document.getElementById('passTabProgress').addEventListener('click', function() { if (_passUI._closeDevMenu) _passUI._closeDevMenu(); _switchPassTab('progress'); });
    document.getElementById('passTabBoost').addEventListener('click', function() { if (_passUI._closeDevMenu) _passUI._closeDevMenu(); _switchPassTab('boost'); });

    // 子 tab（日常/周常）
    _passUI.overlay.querySelectorAll('#passSubtabsInline .pass-subtab').forEach(function(st) {
        st.addEventListener('click', function() {
            if (_passUI._closeDevMenu) _passUI._closeDevMenu();
            _switchPassSubTab(this.getAttribute('data-sub'));
        });
    });

    // 赛季任务子 tab（常驻任务 / 限时任务）
    _passUI.overlay.querySelectorAll('#passSeasonSubtabsInline .pass-subtab').forEach(function(st) {
        st.addEventListener('click', function() {
            if (_passUI._closeDevMenu) _passUI._closeDevMenu();
            _switchPassSeasonSub(this.getAttribute('data-season-sub'));
        });
    });

    // 周次子 tab 容器（每周事项）：点击周次切换当前周，点击箭头翻页
    var weekly12Subtabs = document.getElementById('passWeekly12SubtabsInline');
    if (weekly12Subtabs) {
        weekly12Subtabs.addEventListener('click', function(e) {
            var pageBtn = e.target.closest('.pass-week12-page-btn');
            if (pageBtn) {
                if (pageBtn.disabled) return;
                if (_passUI._closeDevMenu) _passUI._closeDevMenu();
                _switchPassWeekly12Page(parseInt(pageBtn.getAttribute('data-week12-page'), 10));
                return;
            }
            var btn = e.target.closest('.pass-subtab');
            if (!btn || btn.classList.contains('pass-subtab-placeholder')) return;
            if (_passUI._closeDevMenu) _passUI._closeDevMenu();
            _switchPassWeekly12Week(parseInt(btn.getAttribute('data-week'), 10));
        });
    }

    // ===== 右侧 3D 物品展示交互 =====
    var showcaseStage = document.getElementById('passShowcaseStage');
    if (showcaseStage) {
        var prevBtn = document.getElementById('passShowcasePrev');
        var nextBtn = document.getElementById('passShowcaseNext');
        if (prevBtn) prevBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            _passShowcaseGoTo(_passShowcase.index - 1);
        });
        if (nextBtn) nextBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            _passShowcaseGoTo(_passShowcase.index + 1);
        });
        // 鼠标移动 → 卡片跟随倾斜 + 光晕跟随（悬浮效果）
        showcaseStage.addEventListener('mousemove', function(e) {
            var rect = showcaseStage.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            var px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            var py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
            showcaseStage.style.setProperty('--rx', ((0.5 - py) * 10).toFixed(2) + 'deg');
            showcaseStage.style.setProperty('--ry', ((px - 0.5) * 14).toFixed(2) + 'deg');
            showcaseStage.style.setProperty('--gx', (px * 100).toFixed(1) + '%');
            showcaseStage.style.setProperty('--gy', (py * 100).toFixed(1) + '%');
        });
        showcaseStage.addEventListener('mouseleave', function() {
            showcaseStage.style.setProperty('--rx', '0deg');
            showcaseStage.style.setProperty('--ry', '0deg');
            showcaseStage.style.setProperty('--gx', '50%');
            showcaseStage.style.setProperty('--gy', '45%');
        });
        // 悬停暂停自动轮换，移出后继续
        showcaseStage.addEventListener('mouseenter', function() {
            _passShowcase.hover = true;
            _passShowcaseStop();
        });
        showcaseStage.addEventListener('mouseleave', function() {
            _passShowcase.hover = false;
            _passShowcaseStart();
        });
    }

    // 购买等级（打开弹窗）
    document.getElementById('passBtnBuyLevel').addEventListener('click', function() {
        _openBuyLevelModal();
    });

    // 购买等级弹窗：输入框实时计算
    var buyInput = document.getElementById('passBuyLevelInput');
    buyInput.addEventListener('input', _updateBuyLevelCost);

    // 购买等级弹窗：右侧数字滚轮（上下滑动快速选择等级）
    var wheelViewport = document.getElementById('passBuyWheelViewport');
    if (wheelViewport) {
        // 滚轮事件接管：一次滑动只走 1 级（原生滚动会按像素滚动，导致一次跳多级）
        var _wheelAcc = 0;
        var _wheelLastStepAt = 0;
        wheelViewport.addEventListener('wheel', function(e) {
            if (!_passBuyWheel.max) return;
            e.preventDefault();
            var delta = (e.deltaMode === 1 ? e.deltaY * 16 : (e.deltaY || e.deltaX || 0));
            _wheelAcc += delta;
            if (Math.abs(_wheelAcc) < 30) return; // 累积到一次「滚动一格」再走一步
            var dir = _wheelAcc > 0 ? 1 : -1;
            _wheelAcc = 0;
            var now = Date.now();
            if (now - _wheelLastStepAt < 90) return; // 节流：高速滚轮不连跳
            _wheelLastStepAt = now;
            var cur = parseInt(buyInput.value, 10) || 1;
            var val = Math.max(1, Math.min(_passBuyWheel.max, cur + dir));
            if (val === cur) return;
            buyInput.value = val;
            _updateBuyLevelCost();
        }, { passive: false });

        wheelViewport.addEventListener('scroll', function() {
            if (!_passBuyWheel.max) return;
            if (_passBuyWheel.raf) cancelAnimationFrame(_passBuyWheel.raf);
            _passBuyWheel.raf = requestAnimationFrame(function() {
                _passBuyWheel.raf = 0;
                var idx = Math.round(wheelViewport.scrollTop / _passBuyWheel.itemH);
                var val = Math.max(1, Math.min(_passBuyWheel.max, idx + 1));
                _highlightPassWheelItem(val);
                if ((parseInt(buyInput.value, 10) || 1) !== val) {
                    buyInput.value = val;
                    _passBuyWheel.syncing = true;
                    _updateBuyLevelCost();
                    _passBuyWheel.syncing = false;
                }
            });
        });
        // 点击滚轮中的数字：直接选中该数值
        wheelViewport.addEventListener('click', function(e) {
            var item = e.target.closest('.pass-wheel-item');
            if (!item) return;
            var val = parseInt(item.getAttribute('data-val'), 10) || 1;
            buyInput.value = val;
            _updateBuyLevelCost();
        });
    }

    // 最低 / 最高 快捷跳转
    document.getElementById('passStepLowest').addEventListener('click', _passBuyJumpToLowest);
    document.getElementById('passStepHighest').addEventListener('click', _passBuyJumpToHighest);

    // 购买等级 ± 步进：单击一次一步，长按可快速批量增减（bindHoldRepeat 由 warehouse.js 提供）
    function _passBuyStep(delta) {
        var n = parseInt(buyInput.value, 10) || 1;
        if (delta > 0) {
            var max = PASS_CONFIG.levelCap - getPassData().level;
            n = Math.min(max, n + 1);
        } else {
            n = Math.max(1, n - 1);
        }
        buyInput.value = n;
        _updateBuyLevelCost();
    }
    if (typeof window.bindHoldRepeat === 'function') {
        window.bindHoldRepeat(document.getElementById('passStepMinus'), function() { _passBuyStep(-1); });
        window.bindHoldRepeat(document.getElementById('passStepPlus'), function() { _passBuyStep(1); });
    } else {
        document.getElementById('passStepMinus').addEventListener('click', function() { _passBuyStep(-1); });
        document.getElementById('passStepPlus').addEventListener('click', function() { _passBuyStep(1); });
    }
    document.getElementById('passBuyLevelCancel').addEventListener('click', _closeBuyLevelModal);
    document.getElementById('passBuyLevelConfirm').addEventListener('click', _openBuyLevelConfirm);

    // 二次确认弹窗
    document.getElementById('passBuyLevelConfirmCancel').addEventListener('click', _closeBuyLevelConfirmModal);
    document.getElementById('passBuyLevelConfirmOk').addEventListener('click', function() {
        var n = parseInt(buyInput.value, 10) || 1;
        _closeBuyLevelConfirmModal();
        _closeBuyLevelModal();
        if (passBuyLevel(n)) renderPassUI();
    });

    // 购买付费通行证（打开弹窗）
    document.getElementById('passBtnBuyPremium').addEventListener('click', _openPurchaseSelectModal);
    document.getElementById('passPurchaseSelectCancel').addEventListener('click', _closePurchaseSelectModal);
    document.getElementById('passSelectBody').addEventListener('click', function() {
        if (this.classList.contains('pass-select-owned')) return;
        _closePurchaseSelectModal();
        _openBuyPremiumModal();
    });
    document.getElementById('passSelectBundle').addEventListener('click', function() {
        if (this.classList.contains('pass-select-owned')) return;
        _closePurchaseSelectModal();
        _openBuyBundleModal();
    });
    document.getElementById('passBuyPremiumCancel').addEventListener('click', _closeBuyPremiumModal);
    document.getElementById('passBuyPremiumConfirm').addEventListener('click', function() {
        var result = passBuyPremium();
        if (result) {
            _closeBuyPremiumModal();
            renderPassUI();
            _showPassPremiumResult();
        }
    });
    document.getElementById('passBuyBundleCancel').addEventListener('click', _closeBuyBundleModal);
    document.getElementById('passBuyBundleConfirm').addEventListener('click', function() {
        var result = passBuyBundle();
        if (result) {
            _closeBuyBundleModal();
            renderPassUI();
            _showPassBundleResult(result);
        }
    });

    // 奖励结算弹窗：确定按钮 / 点击遮罩关闭
    document.getElementById('passRewardOk').addEventListener('click', _closePassRewardModal);
    document.getElementById('passRewardModal').addEventListener('click', function(e) {
        if (e.target === this) _closePassRewardModal();
    });

    // Dev：重置通行证购买状态确认弹窗（取消 / 确定 / 点击遮罩关闭）
    document.getElementById('passDevResetPurchaseCancel').addEventListener('click', _closePassDevResetPurchaseModal);
    document.getElementById('passDevResetPurchaseOk').addEventListener('click', function() {
        if (passDevResetPurchase()) {
            _closePassDevResetPurchaseModal();
            renderPassUI();
        }
    });
    document.getElementById('passDevResetPurchaseModal').addEventListener('click', function(e) {
        if (e.target === this) _closePassDevResetPurchaseModal();
    });

    // 点击遮罩关闭所有弹窗
    ['passBuyLevelModal', 'passBuyLevelConfirmModal', 'passBuyPremiumModal', 'passPurchaseSelectModal', 'passBuyBundleModal', 'passSeasonSwitchModal', 'passAnnouncementModal', 'passSeasonProgressModal', 'passExpCalcModal'].forEach(function(id) {
        var m = document.getElementById(id);
        if (m) m.addEventListener('click', function(e) {
            if (e.target === this) this.style.display = 'none';
        });
    });

    // 回顾历史赛季：回顾按钮 + 赛季卡片点击
    var seasonSwitchBtn = document.getElementById('passSeasonSwitchBtn');
    if (seasonSwitchBtn) seasonSwitchBtn.addEventListener('click', _openPassSeasonSwitchModal);

    // 通行证公告：公告按钮 + 右上角关闭按钮 + 左侧公告列表点击
    var annBtn = document.getElementById('passAnnouncementBtn');
    if (annBtn) annBtn.addEventListener('click', _openPassAnnouncementModal);
    var annCloseBtn = document.getElementById('passAnnouncementClose');
    if (annCloseBtn) annCloseBtn.addEventListener('click', _closePassAnnouncementModal);
    // 通行证手册：赛季切换按钮展开 / 收起多级菜单
    var annSeasonBtn = document.getElementById('passAnnSeasonBtn');
    var annSeasonMenu = document.getElementById('passAnnSeasonMenu');
    if (annSeasonBtn && annSeasonMenu) {
        annSeasonBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            annSeasonMenu.classList.toggle('pass-ann-season-menu-open');
        });
        annSeasonMenu.addEventListener('click', function(e) {
            e.stopPropagation();
            var item = e.target.closest('[data-ann-season]');
            if (!item) return;
            _switchPassAnnSeason(item.getAttribute('data-ann-season'));
        });
        // 点击其它位置收起菜单
        document.getElementById('passAnnouncementModal').addEventListener('click', function() {
            annSeasonMenu.classList.remove('pass-ann-season-menu-open');
        });
    }

    // 等级获取计算：统计区可点击条目 + 弹窗确认按钮
    var expCalcBtn = document.getElementById('passStatExpCalc');
    if (expCalcBtn) expCalcBtn.addEventListener('click', _openPassExpCalcModal);
    var expCalcOk = document.getElementById('passExpCalcOk');
    if (expCalcOk) expCalcOk.addEventListener('click', _closePassExpCalcModal);
    var annList = document.getElementById('passAnnList');
    if (annList) annList.addEventListener('click', function(e) {
        var item = e.target.closest('.pass-ann-item[data-ann-id]');
        if (!item) return;
        _selectPassAnnouncement(item.getAttribute('data-ann-id'));
    });
    var seasonGrid = document.getElementById('passSeasonGrid');
    if (seasonGrid) seasonGrid.addEventListener('click', function(e) {
        // 右上角完成度标签：优先拦截，不触发卡片切换
        var completionBtn = e.target.closest('[data-season-completion]');
        if (completionBtn) {
            e.stopPropagation();
            var idx = parseInt(completionBtn.getAttribute('data-season-completion'), 10);
            _openPassSeasonProgressModal(idx);
            return;
        }
        var card = e.target.closest('.pass-season-card[data-season-idx]');
        if (!card) return;
        _switchPassSeason(parseInt(card.getAttribute('data-season-idx'), 10));
    });
    // 回顾历史赛季：滚轮横向滚动 + 右下角左右三角按钮
    if (seasonGrid) {
        seasonGrid.addEventListener('wheel', function(e) {
            if (this.scrollWidth > this.clientWidth + 2) {
                e.preventDefault();
                this.scrollLeft += (e.deltaY || e.deltaX);
            }
        }, { passive: false });
        seasonGrid.addEventListener('scroll', _passUpdateSeasonNavState, { passive: true });
        window.addEventListener('resize', _passUpdateSeasonNavState);
    }
    var seasonNavPrev = document.getElementById('passSeasonNavPrev');
    var seasonNavNext = document.getElementById('passSeasonNavNext');
    function _passSeasonScrollStep() {
        var card = seasonGrid ? seasonGrid.querySelector('.pass-season-card') : null;
        return card ? card.offsetWidth + 18 : 338;
    }
    if (seasonNavPrev && seasonGrid) {
        seasonNavPrev.addEventListener('click', function() {
            seasonGrid.scrollBy({ left: -_passSeasonScrollStep(), behavior: 'smooth' });
        });
    }
    if (seasonNavNext && seasonGrid) {
        seasonNavNext.addEventListener('click', function() {
            seasonGrid.scrollBy({ left: _passSeasonScrollStep(), behavior: 'smooth' });
        });
    }

    // 赛季完成度弹窗关闭按钮
    var seasonProgressClose = document.getElementById('passSeasonProgressClose');
    if (seasonProgressClose) seasonProgressClose.addEventListener('click', _closePassSeasonProgressModal);

    // 全部领取（一键领取所有可领取的等级奖励）
    document.getElementById('passBtnClaimAll').addEventListener('click', function() {
        var result = passClaimAllLevelRewards();
        renderPassUI();
        if (result) _showPassClaimResult(result);
    });

    // 一键领取已完成内容（任务 / 每周事项 / 等级提速 条目内）
    var quickClaimBtn = document.getElementById('passBtnQuickClaim');
    if (quickClaimBtn) {
        quickClaimBtn.addEventListener('click', function() {
            if (this.disabled) return;
            passClaimAllCompletedTasks();
        });
    }

    // Dev 功能：「开发者调试」多级菜单（整合全部通行证调试操作）
    var passDevMenu = document.getElementById('passDevMenu');
    var passDevMenuBtn = document.getElementById('passDevMenuBtn');
    var passDevDropdown = document.getElementById('passDevDropdown');

    // 多级菜单最多容纳 8 个调试条目：超过 8 个时按第 8 个条目的实际位置设定
    // max-height 并启用内部纵向滚动；文案换行导致条目高度不固定，故以实测为准。
    var PASS_DEV_MAX_VISIBLE_ITEMS = 8;

    function _updatePassDevDropdownHeight() {
        if (!passDevDropdown) return;
        var items = passDevDropdown.querySelectorAll('.pass-dev-item');
        if (items.length <= PASS_DEV_MAX_VISIBLE_ITEMS) {
            passDevDropdown.style.maxHeight = '';
            return;
        }
        var styles = window.getComputedStyle(passDevDropdown);
        var padBottom = parseFloat(styles.paddingBottom) || 0;
        var borderBottom = parseFloat(styles.borderBottomWidth) || 0;
        var last = items[PASS_DEV_MAX_VISIBLE_ITEMS - 1];

        function measure() {
            // 使用布局偏移量（不受开合动画的 scale/translate transform 影响）：
            // last.offsetTop 相对菜单 padding 上边缘，加自身高度，再加底部内边距与边框
            return last.offsetTop + last.offsetHeight + padBottom + borderBottom;
        }

        // 第一次设定后滚动条出现可能引起条目换行重排，再测一次收敛
        passDevDropdown.style.maxHeight = measure() + 'px';
        requestAnimationFrame(function() {
            passDevDropdown.style.maxHeight = measure() + 'px';
        });
    }

    function _setPassDevMenuOpen(open) {
        if (!passDevMenu) return;
        passDevMenu.classList.toggle('pass-dev-menu-open', open);
        if (open) _updatePassDevDropdownHeight();
        else passDevDropdown.style.maxHeight = '';
    }

    // 窗口尺寸变化时，若菜单处于打开状态，重新测量 8 条目容量
    window.addEventListener('resize', function() {
        if (passDevMenu.classList.contains('pass-dev-menu-open')) {
            _updatePassDevDropdownHeight();
        }
        // 子条目气泡需跟随条目重新定位
        _positionPassSubtabBubble();
    });

    if (passDevMenuBtn) {
        passDevMenuBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            _setPassDevMenuOpen(!passDevMenu.classList.contains('pass-dev-menu-open'));
        });
    }
    if (passDevDropdown) {
        passDevDropdown.addEventListener('click', function(e) {
            var item = e.target.closest('.pass-dev-item');
            if (!item) return;
            // 被屏蔽的条目（如休赛期下的「关闭通行证进行状态」）不可点击
            if (item.disabled || item.classList.contains('pass-dev-item-disabled')) return;
            var action = item.getAttribute('data-dev-action');
            var acted = true;
            if (action === 'unlockLevels') passDevUnlockAllLevels();
            else if (action === 'lockLevels') passDevLockAllLevels();
            else if (action === 'completeTasks') passDevCompleteAllTasks();
            else if (action === 'resetTasks') passDevResetAllTasks();
            else if (action === 'setLevel') _openPassDevSetLevelModal();
            else if (action === 'resetPurchase') _openPassDevResetPurchaseModal();
            else if (action === 'unlockSeason') _togglePassDevUnlock();
            else if (action === 'forceLock') passDevToggleForceLocked();
            else if (action === 'offSeason') passDevToggleOffSeason();
            else if (action === 'enableLimitedAll') passDevLimitedEnableAll();
            else if (action === 'completeLimitedAll') passDevLimitedCompleteAll();
            else if (action === 'resetLimitedAll') passDevLimitedResetAll();
            else if (action === 'enableWeekly12All') passDevWeekly12EnableAll();
            else if (action === 'completeWeekly12All') passDevWeekly12CompleteAll();
            else if (action === 'disableWeekly12All') passDevWeekly12DisableAll();
            else if (action === 'resetWeekly12All') passDevWeekly12ResetAll();
            else if (action === 'boostOpen') passDevBoostOpen();
            else if (action === 'boostClose') passDevBoostClose();
            else if (action === 'boostWait') passDevBoostWait();
            else if (action === 'boostComplete') passDevBoostCompleteAll();
            else if (action === 'phaseUnlockAll') passDevPhaseUnlockAll();
            else if (action === 'phaseLockAll') passDevPhaseLockAll();
            else if (action === 'phaseSetLevels') _openPassDevPhaseSetLevelsModal();
            else acted = false;
            _setPassDevMenuOpen(false);
            if (acted) renderPassUI();
        });
    }
    // 点击菜单外部 / 切换 Tab 时关闭
    document.addEventListener('click', function(e) {
        if (passDevMenu && passDevMenu.classList.contains('pass-dev-menu-open') && !passDevMenu.contains(e.target)) {
            _setPassDevMenuOpen(false);
        }
    });
    _passUI._closeDevMenu = function() { _setPassDevMenuOpen(false); };

    // 奖励区：鼠标滚轮横向滚动
    var rewardsGrid = document.getElementById('passRewardsGrid');
    // 滚动期间给 overlay 加 pass-scrolling 类，暂停光晕/脉冲等无限动画，停止后恢复
    var _passScrollTimer = null;
    function _markPassScrolling() {
        var ov = document.querySelector('.pass-overlay');
        if (!ov) return;
        ov.classList.add('pass-scrolling');
        clearTimeout(_passScrollTimer);
        _passScrollTimer = setTimeout(function() { ov.classList.remove('pass-scrolling'); }, 180);
    }
    if (rewardsGrid) {
        rewardsGrid.addEventListener('wheel', function(e) {
            // 当内容可横向滚动时，将纵向滚轮转为横向滚动
            if (this.scrollWidth > this.clientWidth + 2) {
                e.preventDefault();
                var delta = e.deltaY;
                this.scrollLeft += delta;
            }
        }, { passive: false });
        rewardsGrid.addEventListener('scroll', _markPassScrolling, { passive: true });
    }
    var passContentScroll = document.querySelector('.pass-content-scroll');
    if (passContentScroll) passContentScroll.addEventListener('scroll', _markPassScrolling, { passive: true });
}

var _passEscHandler = null;

// ==================== 购买等级弹窗控制 ====================
function _openBuyLevelModal() {
    var data = getPassData();
    var max = PASS_CONFIG.levelCap - data.level;
    if (max <= 0) {
        if (typeof showToast === 'function') showToast({ type: 'info', title: '通行证', message: '已达满级，无需购买' });
        return;
    }
    document.getElementById('passBuyCurLevel').textContent = data.level;
    document.getElementById('passBuyMaxLevel').textContent = max;
    var input = document.getElementById('passBuyLevelInput');
    input.value = 1;
    input.max = max;
    // 先显示弹窗，保证滚轮可视区域有真实高度后再构建数字轨道
    _passBuyHighestStep = 0;
    document.getElementById('passBuyLevelModal').style.display = 'flex';
    _updateBuyLevelCost();
    _buildPassBuyWheel(max);
}

function _closeBuyLevelModal() {
    document.getElementById('passBuyLevelModal').style.display = 'none';
}

// ==================== 等级获取计算弹窗 ====================
// 统计任务条目组中「尚未领取经验」的任务经验总量
function _sumPassUnclaimedExp(entries, pool) {
    var exp = 0, remain = 0;
    (entries || []).forEach(function(t) {
        if (t.claimed) return;
        for (var i = 0; i < pool.length; i++) {
            if (pool[i].id === t.id) { exp += pool[i].exp; remain++; break; }
        }
    });
    return { exp: exp, remain: remain, total: (entries || []).length };
}

// 汇总当前仍可获取的通行证经验：日常 / 周常 / 赛季任务 + 每周事项（仅已开放周次）+ 等级提速（仅开启后）
function _calcPassObtainableExp() {
    var data = getPassData();
    data = refreshDailyTasks(data);
    data = refreshWeeklyTasks(data);
    data = ensureSeasonTasks(data);
    data = ensureWeekly12Tasks(data);
    data = ensureBoostTasks(data);

    var sections = [];

    // 日常任务（今日刷新周期内剩余）
    var d = _sumPassUnclaimedExp(data.dailyTasks, PASS_DAILY_TASK_POOL);
    sections.push({ name: '日常任务', icon: 'fas fa-calendar-day', exp: d.exp,
        note: '今日剩余 ' + d.remain + ' / ' + d.total + ' 个任务未领取' });

    // 周常任务（本周刷新周期内剩余）
    var w = _sumPassUnclaimedExp(data.weeklyTasks, PASS_WEEKLY_TASK_POOL);
    sections.push({ name: '周常任务', icon: 'fas fa-calendar-week', exp: w.exp,
        note: '本周剩余 ' + w.remain + ' / ' + w.total + ' 个任务未领取' });

    // 赛季任务（长线任务剩余）
    var s = _sumPassUnclaimedExp(data.seasonTasks, buildSeasonTasks());
    sections.push({ name: '赛季任务', icon: 'fas fa-trophy', exp: s.exp,
        note: '剩余 ' + s.remain + ' / ' + s.total + ' 个任务未领取' });

    // 赛季任务 · 限时任务（仅计入当前已开放阶段，未开放阶段不计入）
    data = ensureLimitedTasks(data);
    var limitedVisible = getPassLimitedVisibleTasks();
    var lExp = 0, lRemain = 0;
    limitedVisible.forEach(function(def) {
        var entry = null;
        for (var li = 0; li < data.limitedTasks.length; li++) {
            if (data.limitedTasks[li].id === def.id) { entry = data.limitedTasks[li]; break; }
        }
        if (entry && !entry.claimed) { lExp += def.exp; lRemain++; }
    });
    if (limitedVisible.length) {
        sections.push({ name: '限时任务', icon: 'fas fa-hourglass-half', exp: lExp,
            note: '已开放阶段剩余 ' + lRemain + ' / ' + limitedVisible.length + ' 个任务未领取（未开放阶段不计入）' });
    } else {
        sections.push({ name: '限时任务', icon: 'fas fa-hourglass-half', exp: 0, excluded: true,
            note: '尚未开放 · 开放后计入' });
    }

    // 每周事项：仅计入已开放周次（Dev 解锁态下按 8 周全开放计）
    var openWeeks = _isWeekly12DevUnlocked() ? PASS_WEEKLY12_TOTAL_WEEKS : _getPassWeekly12OpenWeeks();
    var w12Exp = 0, w12Remain = 0, w12Total = 0;
    for (var wk = 1; wk <= openWeeks; wk++) {
        var r = _sumPassUnclaimedExp(data.weekly12Tasks[wk], PASS_WEEKLY12_TASK_POOLS[wk - 1] || []);
        w12Exp += r.exp; w12Remain += r.remain; w12Total += r.total;
    }
    sections.push({ name: '每周事项', icon: 'fas fa-calendar-check', exp: w12Exp,
        note: '已开放第 1 ~ ' + openWeeks + ' 周 · 剩余 ' + w12Remain + ' / ' + w12Total + ' 个任务未领取（未开放周次不计入）' });

    // 等级提速：仅开启后可计算，等待期 / 未开启均不计入
    var boostState = _getPassBoostState();
    if (boostState === 'active') {
        var b = _sumPassUnclaimedExp(data.boostTasks, PASS_BOOST_TASK_POOL);
        sections.push({ name: '等级提速', icon: 'fas fa-rocket', exp: b.exp,
            note: '限时开启中 · 剩余 ' + b.remain + ' / ' + b.total + ' 个任务未领取' });
    } else {
        sections.push({ name: '等级提速', icon: 'fas fa-rocket', exp: 0, excluded: true,
            note: boostState === 'wait' ? '等待期 · 赛季最后一周开启后计入' : '未开启 · 开启后计入' });
    }

    var totalExp = sections.reduce(function(sum, sec) { return sum + sec.exp; }, 0);
    return { sections: sections, totalExp: totalExp, data: data };
}

// 结合当前等级进度，生成「全部获取后预计可达等级」文案
function _buildPassExpCalcProjection(data, totalExp) {
    var perLevel = PASS_CONFIG.expPerLevel;
    var curLevel = data.level;
    // 已满级（含 Dev 设定的超等级）：新增经验全部折算为 EX 溢出等级增量
    if (curLevel >= PASS_CONFIG.levelCap) {
        var exGain = Math.floor(((data.expOverflow || 0) % perLevel + totalExp) / perLevel);
        return '当前已满级 120 级' + (curLevel > PASS_CONFIG.levelCap ? '（EX 溢出阶段）' : '') +
            '，全部获取后 EX 溢出等级预计 <b>+' + exGain + '</b> 级';
    }
    var curExp = data.exp;
    var need = (PASS_CONFIG.levelCap - curLevel) * perLevel - curExp; // 距满级还需经验
    if (totalExp >= need) {
        var exLevels = Math.floor((totalExp - need) / perLevel);
        return '当前 Lv.' + curLevel + '（' + curExp + '/' + perLevel + '），全部获取后可达 <b>满级 120 级</b>' +
            (exLevels > 0 ? '，并溢出 <b>EX ' + exLevels + '</b> 级' : '');
    }
    var gained = Math.floor((curExp + totalExp) / perLevel);
    var projLevel = curLevel + gained;
    var left = (curExp + totalExp) % perLevel;
    return '当前 Lv.' + curLevel + '（' + curExp + '/' + perLevel + '），全部获取后预计可达 <b>Lv.' + projLevel +
        '</b>（' + left + '/' + perLevel + '），可提升 <b>' + gained + '</b> 级';
}

function _renderPassExpCalc() {
    var body = document.getElementById('passExpCalcBody');
    if (!body) return;
    var r = _calcPassObtainableExp();
    var perLevel = PASS_CONFIG.expPerLevel;
    var approxLevels = Math.floor(r.totalExp / perLevel);

    var html = '<div class="pass-expcalc-layout">';
    // 左侧：可获取经验总计 + 领取后预计最终等级
    html += '<div class="pass-expcalc-left">';
    html += '<div class="pass-expcalc-summary">'
        + '<div class="pass-expcalc-summary-label"><i class="fas fa-calculator"></i> 当前可获取经验总计</div>'
        + '<div class="pass-expcalc-summary-main"><span class="pass-expcalc-total">' + r.totalExp + '</span><span class="pass-expcalc-unit">点经验</span></div>'
        + '<div class="pass-expcalc-summary-sub">当前剩余可获取总量 ≈ <b>' + approxLevels + '</b> 级通行证等级（每 ' + perLevel + ' 经验 = 1 级）</div>'
        + '</div>';
    html += '<div class="pass-expcalc-proj"><i class="fas fa-arrow-trend-up"></i><span>' + _buildPassExpCalcProjection(r.data, r.totalExp) + '</span></div>';
    html += '<div class="pass-expcalc-foot">仅统计当前刷新周期内尚未领取经验的任务；日常 / 周常任务刷新后，可获取经验会相应变化</div>';
    html += '</div>';
    // 右侧：所有可获取通行证经验的条目事项
    html += '<div class="pass-expcalc-right">';
    html += '<div class="pass-expcalc-right-title"><i class="fas fa-list-ul"></i> 可获取经验条目</div>';
    html += '<div class="pass-expcalc-list">';
    r.sections.forEach(function(sec) {
        html += '<div class="pass-expcalc-row' + (sec.excluded ? ' pass-expcalc-row-off' : '') + '">'
            + '<div class="pass-expcalc-row-icon"><i class="' + sec.icon + '"></i></div>'
            + '<div class="pass-expcalc-row-info">'
            + '<div class="pass-expcalc-row-name">' + sec.name + '</div>'
            + '<div class="pass-expcalc-row-note">' + sec.note + '</div>'
            + '</div>'
            + (sec.excluded
                ? '<div class="pass-expcalc-row-exp pass-expcalc-row-exp-off">不计入</div>'
                : '<div class="pass-expcalc-row-exp">+' + sec.exp + ' <span>经验</span></div>')
            + '</div>';
    });
    html += '</div>';
    html += '</div>';
    html += '</div>';
    body.innerHTML = html;
}

function _openPassExpCalcModal() {
    _renderPassExpCalc();
    document.getElementById('passExpCalcModal').style.display = 'flex';
}

function _closePassExpCalcModal() {
    document.getElementById('passExpCalcModal').style.display = 'none';
}

// ==================== 回顾历史赛季弹窗 ====================

// 赛季卡片数据：第一赛季（已结束，仅可查看完成度）、第二赛季（当前进行）与「敬请期待」占位
// 卡片顺序与展示一致：第一赛季在左、第二赛季在其右侧
function _getPassSeasonCardList() {
    return [
        {
            available: true,
            id: 1,
            current: false,
            name: '第一赛季通行证 「初始化」',
            nameEn: 'Season 1 PRE Pass 「Initialize」',
            startTime: '2026-09-30T20:00:00Z',
            endTime: '2026-11-30T20:00:00Z',
            icon: 'fas fa-crown',          // 第一赛季标识：王冠
            // 第一赛季旧主题（粉紫）仅用于历史卡片底色
            theme: 'linear-gradient(135deg, rgba(255,107,157,0.20) 0%, rgba(106,90,205,0.26) 55%, rgba(30,20,50,0.62) 100%)',
            themeAccent: '#ff6b9d'
        },
        {
            available: true,
            id: PASS_CONFIG.seasonId,
            current: true,
            name: PASS_CONFIG.name,
            nameEn: PASS_CONFIG.nameEn,
            startTime: PASS_CONFIG.startTime,
            endTime: PASS_CONFIG.endTime,
            icon: 'fas fa-anchor',         // 第二赛季标识：锚点
            // 第二赛季主题色：明亮淡蓝及其渐变
            theme: 'linear-gradient(135deg, rgba(111,227,255,0.26) 0%, rgba(63,155,255,0.32) 55%, rgba(6,28,50,0.66) 100%)',
            themeAccent: '#6fe3ff'
        },
        {
            available: false,   // 未开放赛季：卡片中央仅显示「敬请期待」
            name: '敬请期待',
            icon: 'fas fa-hourglass-half',
            theme: 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)',
            themeAccent: 'rgba(255,255,255,0.35)'
        }
    ];
}

// 某赛季的完成度百分比：当前赛季取实时数据，历史赛季按归档存档计算（并与冻结快照取较高值）
function _getPassSeasonCompletionPct(s) {
    if (!s || !s.available) return null;
    if (s.current) {
        var stats = _passBuildProgressStats();
        return stats ? stats.overallPct : null;
    }
    // 归档缺失或快照为 0% 时，会从本地存储中找回最优存档并修正快照
    var archived = _passEnsureSeasonArchive(s.id);
    if (!archived) return null;
    // 档案中没有任何进度记录：按「无记录」展示，避免显示误导性的 0%
    if (_passDataScore(archived) <= 0) return null;
    if (s.id === 1) return _passBuildSeason1Stats(archived).overallPct;
    var computedPct = null;
    var archivedStats = _passBuildProgressStats(archived, { seasonId: s.id });
    if (archivedStats && typeof archivedStats.overallPct === 'number') computedPct = _passClampPct(archivedStats.overallPct);
    var frozenPct = (archived.archivedCompletion && typeof archived.archivedCompletion.overallPct === 'number')
        ? _passClampPct(archived.archivedCompletion.overallPct)
        : null;
    if (frozenPct === null) return computedPct;
    if (computedPct === null) return frozenPct;
    return Math.max(frozenPct, computedPct);
}

function _openPassSeasonSwitchModal() {
    _renderPassSeasonSwitchModal();
    var modal = document.getElementById('passSeasonSwitchModal');
    if (modal) modal.style.display = 'flex';
    var grid = document.getElementById('passSeasonGrid');
    if (grid) grid.scrollLeft = 0;
    // 弹窗显示后再更新左右按钮可用状态（隐藏状态下量取尺寸为 0）
    requestAnimationFrame(function() { _passUpdateSeasonNavState(); });
}

// 更新「回顾历史赛季」左右切换按钮的可用状态
function _passUpdateSeasonNavState() {
    var grid = document.getElementById('passSeasonGrid');
    var prev = document.getElementById('passSeasonNavPrev');
    var next = document.getElementById('passSeasonNavNext');
    if (!grid) return;
    var max = grid.scrollWidth - grid.clientWidth - 2;
    if (prev) prev.disabled = grid.scrollLeft <= 2;
    if (next) next.disabled = max <= 0 || grid.scrollLeft >= max;
}

function _closePassSeasonSwitchModal() {
    document.getElementById('passSeasonSwitchModal').style.display = 'none';
}

function _renderPassSeasonSwitchModal() {
    var grid = document.getElementById('passSeasonGrid');
    if (!grid) return;
    var seasons = _getPassSeasonCardList();
    var curState = _getPassSeasonState();
    var html = '';
    seasons.forEach(function(s, idx) {
        if (!s.available) {
            // 未开放赛季：左上角「Coming Soon」标签 + 左下角「敬请期待」文本
            html += '<div class="pass-season-card pass-season-card-locked" style="background:' + s.theme + ';">' +
                        '<div class="pass-season-card-times">' +
                            '<div class="pass-season-card-time"><i class="fas fa-hourglass-half"></i> Coming Soon</div>' +
                        '</div>' +
                        '<div class="pass-season-card-deco" style="color:' + s.themeAccent + ';"><i class="' + (s.icon || 'fas fa-hourglass-half') + '"></i></div>' +
                        '<div class="pass-season-card-bottom">' +
                            '<div class="pass-season-card-namegroup">' +
                                '<div class="pass-season-card-name pass-season-card-name-locked">敬请期待</div>' +
                            '</div>' +
                        '</div>' +
                    '</div>';
            return;
        }
        // 状态标签：当前赛季按真实状态，历史赛季固定「已结束」
        var stateLabel = s.current
            ? (curState === 'active' ? '进行中' : (curState === 'ended' ? '已结束' : '未开始'))
            : '已结束';
        var stateCls = s.current
            ? (curState === 'active' ? 'pass-badge-live' : (curState === 'ended' ? 'pass-badge-ended' : 'pass-badge-wait'))
            : 'pass-badge-ended';
        var pct = _getPassSeasonCompletionPct(s);
        var pctText = (pct === null) ? '无记录' : ('完成度 ' + pct + '%');
        html += '<div class="pass-season-card' + (s.current ? ' pass-season-card-current' : '') + '" data-season-idx="' + idx + '" style="background:' + s.theme + ';">' +
                    (pct === null ? '' :
                        '<div class="pass-season-card-completion" data-season-completion="' + idx + '">' +
                            '<i class="fas fa-chart-pie"></i> ' + pctText +
                        '</div>') +
                    '<div class="pass-season-card-times">' +
                        '<div class="pass-season-card-time"><i class="fas fa-play"></i> 起始 ' + _fmtPassUTC8(s.startTime) + ' (UTC+8)</div>' +
                        '<div class="pass-season-card-time"><i class="fas fa-flag-checkered"></i> 结束 ' + _fmtPassUTC8(s.endTime) + ' (UTC+8)</div>' +
                    '</div>' +
                    '<div class="pass-season-card-deco" style="color:' + s.themeAccent + ';"><i class="' + (s.icon || 'fas fa-anchor') + '"></i></div>' +
                    '<div class="pass-season-card-bottom">' +
                        '<div class="pass-season-card-namegroup">' +
                            '<div class="pass-season-card-name">' + s.name + '</div>' +
                            '<div class="pass-season-card-nameen">' + s.nameEn + '</div>' +
                        '</div>' +
                        '<div class="pass-badge ' + stateCls + ' pass-season-card-state"><i class="fas fa-circle"></i> ' + stateLabel + '</div>' +
                    '</div>' +
                '</div>';
    });
    grid.innerHTML = html;
}

// 点击赛季卡片：历史赛季直接打开完成度弹窗；当前赛季仅提示（不再提供通行证切换功能）
function _switchPassSeason(idx) {
    var seasons = _getPassSeasonCardList();
    var s = seasons[idx];
    if (!s) return;
    if (!s.available) {
        if (typeof showToast === 'function') {
            showToast({ type: 'info', title: '赛季通行证', message: '该赛季尚未开放，敬请期待' });
        }
        return;
    }
    if (!s.current) {
        // 历史赛季：不再切换通行证，直接展示该赛季完成度
        _openPassSeasonProgressModal(idx);
        return;
    }
    _closePassSeasonSwitchModal();
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '赛季通行证', message: '当前已是「' + s.name + '」' });
    }
    renderPassUI();
}

// ==================== 赛季完成度弹窗（从赛季切换卡片打开） ====================
function _openPassSeasonProgressModal(idx) {
    var seasons = _getPassSeasonCardList();
    var s = seasons[idx] || seasons[0];
    // 标题使用对应赛季名称
    var titleEl = document.getElementById('passSeasonProgressTitle');
    if (titleEl) titleEl.textContent = s.name + ' · 赛季完成度';
    // 渲染完成度视图到弹窗 body：当前赛季用实时存档，历史赛季用归档存档
    var body = document.getElementById('passSeasonProgressBody');
    if (body) {
        var dataOverride = null;
        var viewOpts = null;
        if (s.available && !s.current) {
            // 归档缺失 / 快照为 0% 时自动找回最优存档并修正快照
            dataOverride = _passEnsureSeasonArchive(s.id);
            // 第二赛季起优先使用归档时冻结的完成度快照；第一赛季始终按归档存档实时推算
            if (dataOverride && s.id !== 1 && dataOverride.archivedCompletion && dataOverride.archivedCompletion.dims) {
                viewOpts = { frozen: dataOverride.archivedCompletion };
            } else if (dataOverride && s.id !== 1) {
                viewOpts = { seasonId: s.id };
            }
        }
        if (s.available && !s.current && !dataOverride) {
            body.innerHTML = _buildPassLockedCard({
                icon: 'fa-box-archive',
                title: '暂无该赛季记录',
                desc: '未找到「' + s.name + '」的通行证存档',
                note: '完成度数据仅在赛季内产生过通行证进度时才会保留'
            });
        } else if (!s.current && s.id === 1) {
            // 第一赛季：沿用旧版图表（左侧圆环 + 右侧两列明细卡片），与第二赛季现役图表解耦
            _renderPassSeason1ProgressView(dataOverride);
        } else {
            body.innerHTML = _passBuildProgressViewHTML(dataOverride, viewOpts);
        }
        // 旧版两列布局仅作用于第一赛季，第二赛季保持现役图表样式
        if (body.classList) body.classList.toggle('pass-season-progress-s1', !s.current && s.id === 1);
    }
    document.getElementById('passSeasonProgressModal').style.display = 'flex';
}

function _closePassSeasonProgressModal() {
    document.getElementById('passSeasonProgressModal').style.display = 'none';
}

// 基于 _passBuildProgressStats 生成完整的赛季完成度 HTML（与主视图内容一致）
// 该函数不直接操作 DOM，返回 HTML 字符串，方便弹窗和主视图共用
function _passBuildProgressViewHTML(dataOverride, opts) {
    var stats = _passBuildProgressStats(dataOverride, opts);
    var overallPct = stats.overallPct;
    var overall = stats.overall;
    var boostActive = stats.boostActive;
    var dims = stats.dims;
    var C = 2 * Math.PI * 76;

    var html = '';
    html += '<div class="pass-progress-main">';
    html += '<div class="pp-ring">';
    html += '<svg viewBox="0 0 180 180">';
    html += '<defs><linearGradient id="ppRingGrad2" x1="0%" y1="0%" x2="100%" y2="100%">' +
        _PASS_RING_GOLD_STOPS +
        '</linearGradient></defs>';
    html += '<circle class="pp-ring-track" cx="90" cy="90" r="76"/>';
    html += '<circle class="pp-ring-fill" id="ppRingFillModal" cx="90" cy="90" r="76" stroke="url(#ppRingGrad2)" transform="rotate(-90 90 90)" style="stroke-dasharray:' + C + ';stroke-dashoffset:' + C + ';" stroke-linecap="round"/>';
    html += '</svg>';
    html += '<div class="pp-ring-center">' +
        '<div class="pp-ring-pct"><span id="ppRingPctModal">0</span><i>%</i></div>' +
        '<div class="pp-ring-label">赛季完成度</div>' +
    '</div>';
    html += '<div class="pp-ring-complete" id="ppRingCompleteModal"><i class="fas fa-trophy"></i> 全部完成</div>';
    html += '</div>';
    html += '<div class="pp-stem"></div>';
    html += '<div class="pp-items" id="ppItemsModal">';
    dims.forEach(function(d) {
        if (d.disabled) {
            html += _passProgressDisabledItemHTML(d.icon, d.title, d.detail);
        } else {
            html += _passProgressItemHTML(d.icon, d.color, d.title, d.detail, d.pct);
        }
    });
    html += '</div>';
    html += '</div>';
    html += '<div class="pass-progress-note"><i class="fas fa-circle-info"></i> 总进度为已计入维度的平均值；每周事项仅计入已开放周次，新周次开放后自动纳入计算。' +
        (!boostActive ? ' 等级提速暂未参与，不计入总进度；若已完成提速任务，其完成记录仍会保留并计入。' : '') +
    '</div>';

    // 写入容器后由调用方触发动画；这里返回 HTML 字符串
    // 动画绑定通过 MutationObserver + 定时器延迟触发
    setTimeout(function() {
        var ringFill = document.getElementById('ppRingFillModal');
        if (ringFill) {
            requestAnimationFrame(function() {
                requestAnimationFrame(function() {
                    ringFill.style.strokeDashoffset = C * (1 - overall);
                });
            });
        }
        var pctEl = document.getElementById('ppRingPctModal');
        var completeBadge = document.getElementById('ppRingCompleteModal');
        if (completeBadge) completeBadge.style.display = 'none';
        if (pctEl) {
            var cur = 0;
            var step = Math.max(1, Math.round(overallPct / 36));
            var timer = setInterval(function() {
                cur = Math.min(overallPct, cur + step);
                pctEl.textContent = cur;
                if (cur >= overallPct) {
                    clearInterval(timer);
                    if (cur >= 100 && completeBadge) {
                        completeBadge.style.display = 'flex';
                        completeBadge.classList.add('pp-ring-complete-show');
                    }
                }
            }, 26);
        }
        // 主干横线与纵向连接线定位
        _layoutPassProgressConnector(document.getElementById('ppItemsModal'));
    }, 30);

    return html;
}

// ==================== 第一赛季完成度（历史图表，独立渲染） ====================
// 第一赛季为已结束的历史赛季，图表沿用旧版样式（左侧圆环 + 右侧两列明细卡片 + 底部说明），
// 与第二赛季现役图表完全解耦：数据优先取归档时冻结的完成度快照，
// 快照缺失时按第一赛季旧规则从归档存档推算，避免出现 0 / 0、NaN 等错误数据。

// 从归档存档的任务记录推算完成比（优先按任务定义中的目标值计算，缺少定义时回退为记录自带的目标）
function _passS1RatioOf(list, pool) {
    var arr = (list || []).filter(function(t) { return !!t; });
    if (!arr.length) return { ratio: 0, finished: 0, count: 0 };
    var sum = 0, finished = 0;
    arr.forEach(function(t) {
        var def = null;
        if (pool && pool.length) {
            for (var i = 0; i < pool.length; i++) {
                if (pool[i].id === t.id) { def = pool[i]; break; }
            }
        }
        var target = (def && Number(def.target) > 0)
            ? Number(def.target)
            : (Number(t.target) > 0 ? Number(t.target) : 1);
        var prog = Math.max(0, Number(t.progress) || 0);
        if (t.claimed || prog >= target) {
            finished++;
            sum += 1;
        } else {
            sum += Math.min(1, prog / target);
        }
    });
    return { ratio: sum / arr.length, finished: finished, count: arr.length };
}

// 第一赛季完成度数据：按归档存档实时推算，历史冻结快照仅作为兜底
// （早期版本曾在空档案上冻结出 0% 快照，直接采用会导致完成度永远显示 0%）
function _passBuildSeason1Stats(archived, opts) {
    opts = opts || {};
    var data = archived || {};
    var cap = PASS_CONFIG.levelCap;
    var expPer = PASS_CONFIG.expPerLevel;

    // 1) 归档快照（赛季结束时冻结）——暂存，用于与推算结果取较高值
    var frozenResult = null;
    var frozen = data.archivedCompletion;
    if (frozen && Array.isArray(frozen.dims) && frozen.dims.length) {
        var frozenDims = frozen.dims.map(function(d) {
            return {
                icon: d.icon || 'fas fa-list-check',
                color: d.color || '#3f9bff',
                title: d.title || '完成度',
                detail: d.detail || '',
                pct: _passClampPct(d.pct),
                disabled: false
            };
        });
        var frozenOverall = (typeof frozen.overallPct === 'number' && isFinite(frozen.overallPct))
            ? _passClampPct(frozen.overallPct)
            : (function() {
                var s = 0;
                frozenDims.forEach(function(d) { s += d.pct; });
                return _passClampPct(s / frozenDims.length);
            })();
        frozenResult = { overallPct: frozenOverall, dims: frozenDims, boostActive: true };
    }

    // 2) 按第一赛季旧规则从归档存档推算（等级 / 赛季任务 / 每周事项 / 阶段奖励 / 等级提速）
    var level = Math.max(0, Math.min(cap, Number(data.level) || 0));
    var levelRatio = Math.min(1, (level * expPer + (level >= cap ? 0 : (Number(data.exp) || 0))) / (cap * expPer));
    var levelDetail = level + ' / ' + cap + ' 级';
    if (level >= cap) levelDetail += ' · 已达满级';

    var tR = _passS1RatioOf(data.seasonTasks, buildSeasonTasks());
    var taskDetail = '已完成 ' + tR.finished + ' / ' + tR.count + ' 个赛季任务';

    var wRatioSum = 0, wFinished = 0, wCount = 0, wWeeks = 0;
    var weekly12 = data.weekly12Tasks || {};
    Object.keys(weekly12).forEach(function(k) {
        var wkIdx = parseInt(k, 10);
        var r = _passS1RatioOf(weekly12[k], PASS_WEEKLY12_TASK_POOLS[wkIdx - 1] || []);
        if (!r.count) return;
        wWeeks++;
        wRatioSum += r.ratio;
        wFinished += r.finished;
        wCount += r.count;
    });
    var wRatio = wWeeks > 0 ? wRatioSum / wWeeks : 0;
    var wDetail = '已开放 ' + (wWeeks || PASS_WEEKLY12_TOTAL_WEEKS) + ' / ' + PASS_WEEKLY12_TOTAL_WEEKS + ' 周 · 已完成 ' + wFinished + ' / ' + wCount + ' ';

    var claimedMap = data.phaseRewardsClaimed || {};
    var phaseTotal = (PASS_PHASE_REWARDS_S1 || []).length;
    var phaseClaimed = 0;
    Object.keys(claimedMap).forEach(function(k) {
        if (claimedMap[k]) phaseClaimed++;
    });
    phaseClaimed = Math.min(phaseTotal, phaseClaimed);
    var phaseRatio = phaseTotal > 0 ? phaseClaimed / phaseTotal : 0;
    var phaseDetail = '已领取 ' + phaseClaimed + ' / ' + phaseTotal + ' 个阶段奖励';

    var bR = _passS1RatioOf(data.boostTasks, PASS_BOOST_TASK_POOL);
    var boostDetail = '已完成 ' + bR.finished + ' / ' + bR.count + ' 个提速任务';
    if (bR.count > 0) boostDetail += ' · 提速已结束，保留完成记录';

    var dims = [
        { icon: 'fas fa-level-up-alt', color: '#6fe3ff', title: '通行证等级总进度', detail: levelDetail, pct: _passClampPct(levelRatio * 100) },
        { icon: 'fas fa-list-check', color: '#3f9bff', title: '通行证任务总进度', detail: taskDetail, pct: _passClampPct(tR.ratio * 100) },
        { icon: 'fas fa-calendar-check', color: '#4a9eff', title: '每周事项八周总进度', detail: wDetail, pct: _passClampPct(wRatio * 100) },
        { icon: 'fas fa-gift', color: '#f59e0b', title: '阶段奖励领取完成度', detail: phaseDetail, pct: _passClampPct(phaseRatio * 100) },
        { icon: 'fas fa-gauge-high', color: '#10b981', title: '等级提速完成度', detail: boostDetail, pct: _passClampPct(bR.ratio * 100) }
    ];
    var sum = 0;
    dims.forEach(function(d) { sum += d.pct; });
    var computedResult = { overallPct: _passClampPct(sum / dims.length), dims: dims, boostActive: true };

    if (opts.ignoreFrozen) return computedResult;
    // 快照与推算结果取较高者：既保留当年冻结数据，也能修复被冻结为 0% 的历史记录
    if (frozenResult && frozenResult.overallPct > computedResult.overallPct) return frozenResult;
    return computedResult;
}

// 渲染第一赛季完成度图表（旧版两列明细布局）到赛季完成度弹窗
function _renderPassSeason1ProgressView(archived) {
    var body = document.getElementById('passSeasonProgressBody');
    if (!body) return;
    var stats = _passBuildSeason1Stats(archived);
    var overallPct = stats.overallPct;
    var overall = overallPct / 100;
    var C = 2 * Math.PI * 76;

    var html = '';
    html += '<div class="pass-progress-main">';
    // 左侧：总进度圆环（金色渐变描边，中心显示百分比），下方带「全部完成」标签
    html += '<div class="pp-ring">';
    html += '<svg viewBox="0 0 180 180">';
    html += '<defs><linearGradient id="ppS1RingGrad" x1="0%" y1="0%" x2="100%" y2="100%">' +
        _PASS_RING_GOLD_STOPS +
        '</linearGradient></defs>';
    html += '<circle class="pp-ring-track" cx="90" cy="90" r="76"/>';
    html += '<circle class="pp-ring-fill" id="ppS1RingFill" cx="90" cy="90" r="76" stroke="url(#ppS1RingGrad)" transform="rotate(-90 90 90)" style="stroke-dasharray:' + C + ';stroke-dashoffset:' + C + ';" stroke-linecap="round"/>';
    html += '</svg>';
    html += '<div class="pp-ring-center">' +
        '<div class="pp-ring-pct"><span id="ppS1RingPct">0</span><i>%</i></div>' +
        '<div class="pp-ring-label">赛季完成度</div>' +
    '</div>';
    html += '<div class="pp-ring-complete" id="ppS1Complete"><i class="fas fa-trophy"></i> 全部完成</div>';
    html += '</div>';
    // 中间：圆环 → 纵向总线的水平主干线
    html += '<div class="pp-stem"></div>';
    // 右侧：五项完成度条目（旧版两列布局）
    html += '<div class="pp-items" id="ppS1Items">';
    stats.dims.forEach(function(d) {
        html += _passProgressItemHTML(d.icon, d.color, d.title, d.detail, d.pct);
    });
    html += '</div>';
    html += '</div>';
    html += '<div class="pass-progress-note"><i class="fas fa-circle-info"></i> 总进度为已计入维度的平均值；每周事项仅计入已开放周次，新周次开放后自动纳入计算。</div>';
    body.innerHTML = html;

    // 弹窗显示后再量取尺寸，避免隐藏状态下 offset 全为 0 导致连接线错位
    setTimeout(function() {
        var ringFill = document.getElementById('ppS1RingFill');
        if (ringFill) {
            requestAnimationFrame(function() {
                requestAnimationFrame(function() {
                    ringFill.style.strokeDashoffset = C * (1 - overall);
                });
            });
        }
        var pctEl = document.getElementById('ppS1RingPct');
        var completeBadge = document.getElementById('ppS1Complete');
        if (completeBadge) completeBadge.style.display = 'none';
        if (pctEl) {
            var cur = 0;
            var step = Math.max(1, Math.round(overallPct / 36));
            var timer = setInterval(function() {
                cur = Math.min(overallPct, cur + step);
                pctEl.textContent = cur;
                if (cur >= overallPct) {
                    clearInterval(timer);
                    if (cur >= 100 && completeBadge) {
                        completeBadge.style.display = 'flex';
                        completeBadge.classList.add('pp-ring-complete-show');
                    }
                }
            }, 26);
        }
        _layoutPassProgressConnector(document.getElementById('ppS1Items'));
    }, 30);
}

// ==================== 通行证公告弹窗 ====================
// 公告内容统一存放于 event.js 的「通行证公告数据」模块（window.passAnnouncementData）
// 手册支持按赛季切换：数据结构 seasons: [{ id, label, name, categories, announcements }]
var _passAnnCurrentId = null;
var _passAnnSeasonId = null;

function _getPassAnnouncementData() {
    return (typeof window !== 'undefined' && window.passAnnouncementData) ? window.passAnnouncementData : {};
}

// 手册可选赛季列表（数据未分组时返回 null，兼容旧结构）
function _getPassAnnSeasonList() {
    var data = _getPassAnnouncementData();
    if (data && Array.isArray(data.seasons) && data.seasons.length) return data.seasons;
    return null;
}

// 当前手册查看的赛季（默认当前赛季，找不到时回退第一个）
function _getPassAnnSeason() {
    var data = _getPassAnnouncementData();
    var seasons = _getPassAnnSeasonList();
    if (!seasons) return data;
    if (_passAnnSeasonId === null) _passAnnSeasonId = PASS_CONFIG.seasonId;
    var found = null;
    seasons.forEach(function(s) { if (s.id === _passAnnSeasonId) found = s; });
    if (!found) {
        found = seasons[0];
        _passAnnSeasonId = found.id;
    }
    return found;
}

function _getPassAnnouncementList() {
    var season = _getPassAnnSeason();
    return (season && season.announcements) ? season.announcements : [];
}

function _openPassAnnouncementModal() {
    _renderPassAnnSeasonMenu();
    _renderPassAnnouncementList();
    document.getElementById('passAnnouncementModal').style.display = 'flex';
}

function _closePassAnnouncementModal() {
    document.getElementById('passAnnouncementModal').style.display = 'none';
    var menu = document.getElementById('passAnnSeasonMenu');
    if (menu) menu.classList.remove('pass-ann-season-menu-open');
}

// 渲染赛季切换按钮文案与多级菜单
function _renderPassAnnSeasonMenu() {
    var seasons = _getPassAnnSeasonList();
    var btnText = document.getElementById('passAnnSeasonBtnText');
    var menu = document.getElementById('passAnnSeasonMenu');
    if (!menu) return;
    if (!seasons) {
        // 旧数据结构：仅展示当前赛季，按钮不可展开
        if (btnText) btnText.textContent = '第 ' + PASS_CONFIG.seasonId + ' 赛季';
        menu.innerHTML = '';
        return;
    }
    var cur = _getPassAnnSeason();
    if (btnText) btnText.textContent = (cur && cur.label) ? cur.label : ('第 ' + PASS_CONFIG.seasonId + ' 赛季');
    var html = '';
    seasons.forEach(function(s) {
        var isActive = cur && s.id === cur.id;
        var isCurrentSeason = s.id === PASS_CONFIG.seasonId;
        html += '<button class="pass-ann-season-item' + (isActive ? ' pass-ann-season-item-active' : '') + '" type="button" data-ann-season="' + s.id + '">' +
                    '<i class="fas ' + (isCurrentSeason ? 'fa-anchor' : 'fa-clock-rotate-left') + ' pass-ann-season-item-icon"></i>' +
                    '<span class="pass-ann-season-item-label">' + (s.label || ('第 ' + s.id + ' 赛季')) + '</span>' +
                    '<span class="pass-ann-season-item-name">' + (s.name || '') + '</span>' +
                    (isCurrentSeason ? '<span class="pass-ann-season-item-tag">当前赛季</span>' : '') +
                '</button>';
    });
    menu.innerHTML = html;
}

// 切换手册赛季
function _switchPassAnnSeason(seasonId) {
    seasonId = parseInt(seasonId, 10);
    if (isNaN(seasonId)) return;
    var seasons = _getPassAnnSeasonList() || [];
    var exists = seasons.some(function(s) { return s.id === seasonId; });
    if (!exists) return;
    _passAnnSeasonId = seasonId;
    _passAnnCurrentId = null; // 切换赛季后重新定位默认公告
    var menu = document.getElementById('passAnnSeasonMenu');
    if (menu) menu.classList.remove('pass-ann-season-menu-open');
    _renderPassAnnSeasonMenu();
    _renderPassAnnouncementList();
}

// 渲染左侧公告选择列表：按分类分组（系统公告 / 规则说明），默认选中第一条
function _renderPassAnnouncementList() {
    var list = document.getElementById('passAnnList');
    if (!list) return;
    var anns = _getPassAnnouncementList();
    if (!anns.length) {
        list.innerHTML = '<div class="pass-ann-empty">暂无公告</div>';
        var emptyContent = document.getElementById('passAnnContent');
        if (emptyContent) emptyContent.innerHTML = '<div class="pass-ann-empty">暂无公告内容</div>';
        return;
    }
    if (!_passAnnCurrentId || !anns.some(function(a) { return a.id === _passAnnCurrentId; })) {
        _passAnnCurrentId = anns[0].id;
    }
    // 按分类分组：保持 announcements 数组顺序；未在 categories 中登记的分类兜底为「其他公告」
    var season = _getPassAnnSeason();
    var cats = (season && season.categories) ? season.categories
        : ((_getPassAnnouncementData().categories) ? _getPassAnnouncementData().categories : []);
    var grouped = {};
    anns.forEach(function(a) {
        var c = a.category || '_other';
        if (!grouped[c]) grouped[c] = [];
        grouped[c].push(a);
    });
    var html = '';
    var done = {};
    cats.forEach(function(c) {
        if (!grouped[c.id] || !grouped[c.id].length) return;
        done[c.id] = true;
        html += '<div class="pass-ann-cat"><i class="fas ' + (c.icon || 'fa-folder') + '"></i> ' + c.name + '</div>';
        html += _buildPassAnnItemsHTML(grouped[c.id]);
    });
    Object.keys(grouped).forEach(function(cid) {
        if (done[cid]) return;
        html += '<div class="pass-ann-cat"><i class="fas fa-folder"></i> 其他公告</div>';
        html += _buildPassAnnItemsHTML(grouped[cid]);
    });
    list.innerHTML = html;
    _renderPassAnnouncementContent();
}

// 构建某一分类下的公告块状按钮 HTML
function _buildPassAnnItemsHTML(arr) {
    var html = '';
    arr.forEach(function(a) {
        html += '<button class="pass-ann-item' + (a.id === _passAnnCurrentId ? ' pass-ann-item-active' : '') + '" data-ann-id="' + a.id + '" type="button">' +
                    '<span class="pass-ann-item-title">' + a.title + '</span>' +
                    '<span class="pass-ann-item-date"><i class="far fa-clock"></i> ' + a.date + '</span>' +
                '</button>';
    });
    return html;
}

// 渲染右侧公告内容区（标题 h2 字号大于正文）
function _renderPassAnnouncementContent() {
    var box = document.getElementById('passAnnContent');
    if (!box) return;
    var cur = null;
    _getPassAnnouncementList().forEach(function(a) {
        if (a.id === _passAnnCurrentId) cur = a;
    });
    if (!cur) {
        box.innerHTML = '<div class="pass-ann-empty">请选择左侧公告查看详情</div>';
        return;
    }
    // 公告内容 + 统一的最新编辑时间（公告自身已写入编辑时间则不重复追加）
    var html = cur.content || '';
    if (cur.updatedAt && html.indexOf('最新编辑时间') === -1) {
        html += '<h3>最新编辑时间</h3><p>' + cur.updatedAt + '（UTC+8）</p>';
    }
    box.innerHTML = html;
    box.scrollTop = 0;
}

// 切换选中的公告
function _selectPassAnnouncement(id) {
    if (_passAnnCurrentId === id) return;
    _passAnnCurrentId = id;
    var list = document.getElementById('passAnnList');
    if (list) {
        list.querySelectorAll('.pass-ann-item').forEach(function(btn) {
            btn.classList.toggle('pass-ann-item-active', btn.getAttribute('data-ann-id') === id);
        });
    }
    _renderPassAnnouncementContent();
}

function _updateBuyLevelCost() {
    var input = document.getElementById('passBuyLevelInput');
    var max = PASS_CONFIG.levelCap - getPassData().level;
    var n = parseInt(input.value, 10) || 1;
    n = Math.max(1, Math.min(max, n));
    input.value = n;
    var cost = n * PASS_CONFIG.precoinPerLevel;
    document.getElementById('passBuyCostNum').textContent = cost;

    var warn = document.getElementById('passBuyLevelWarn');
    var balance = getPreCoinBalance();
    var balanceEl = document.getElementById('passBuyBalanceNum');
    if (balanceEl) balanceEl.textContent = balance.toLocaleString();
    if (cost > balance) {
        warn.textContent = 'PRE Coin 不足，当前余额：' + balance + ' 枚';
        warn.style.display = 'block';
    } else {
        warn.style.display = 'none';
    }

    // 输入框 / ± 步进 / 滚轮互相同步：数值变化后让右侧滚轮滚到对应数字
    // 滚轮自身滚动引发时不再回写 scrollTop，避免打断用户的滑动
    if (!_passBuyWheel.syncing) _setPassWheelValue(n);
}

// ==================== 购买等级：数字滚轮 ====================
// 右侧数字滚轮：可上下滚动快速选择等级；中间被选中的数字放大并由圆形外框高亮，
// 滚动 / 点击数字 / 输入框输入 / ± 步进 均会互相同步。
var _passBuyWheel = { max: 0, itemH: 46, active: 0, raf: 0, syncing: false };

// 构建 1~max 的数字轨道（打开弹窗时调用）
function _buildPassBuyWheel(max) {
    var track = document.getElementById('passBuyWheelTrack');
    var viewport = document.getElementById('passBuyWheelViewport');
    if (!track || !viewport) return;
    max = Math.max(1, parseInt(max, 10) || 1);
    var html = '';
    for (var i = 1; i <= max; i++) {
        html += '<div class="pass-wheel-item" data-val="' + i + '">' + i + '</div>';
    }
    track.innerHTML = html;
    _passBuyWheel.max = max;
    // 测量单项高度，并按可视高度补齐上下留白，保证首个 / 最后一个数字也能滚到圆心
    var item = track.querySelector('.pass-wheel-item');
    _passBuyWheel.itemH = (item && item.offsetHeight) || 46;
    var pad = Math.max(0, Math.round((viewport.clientHeight - _passBuyWheel.itemH) / 2));
    track.style.padding = pad + 'px 0';
    _passBuyWheel.active = 0;
    _setPassWheelValue(parseInt(document.getElementById('passBuyLevelInput').value, 10) || 1);
}

// 让滚轮定位到指定等级（不触发反向同步）
function _setPassWheelValue(val) {
    var viewport = document.getElementById('passBuyWheelViewport');
    if (!viewport || !_passBuyWheel.max) return;
    var n = Math.max(1, Math.min(_passBuyWheel.max, parseInt(val, 10) || 1));
    viewport.scrollTop = (n - 1) * _passBuyWheel.itemH;
    _highlightPassWheelItem(n);
}

// 高亮中间被选中的数字
function _highlightPassWheelItem(n) {
    if (_passBuyWheel.active === n) return;
    _passBuyWheel.active = n;
    var track = document.getElementById('passBuyWheelTrack');
    if (!track) return;
    track.querySelectorAll('.pass-wheel-item').forEach(function(el) {
        el.classList.toggle('active', parseInt(el.getAttribute('data-val'), 10) === n);
    });
}

// ==================== 购买等级：最低 / 最高 快捷跳转 ====================
// 第一次点「最高」→ 跳到当前 PRE Coin 能负担的最大等级；
// 已点过一次后再点「最高」→ 直接跳到可购买等级上限（即便余额不足）。
var _passBuyHighestStep = 0;

function _passBuySetValue(n) {
    var input = document.getElementById('passBuyLevelInput');
    if (!input) return;
    input.value = n;
    _updateBuyLevelCost();
}

function _passBuyJumpToLowest() {
    _passBuySetValue(1);
}

function _passBuyJumpToHighest() {
    var max = Math.max(1, PASS_CONFIG.levelCap - getPassData().level);
    if (_passBuyHighestStep === 0) {
        // 首次：按当前余额可负担的等级数取上限（至少 1 级）
        var affordable = Math.floor(getPreCoinBalance() / PASS_CONFIG.precoinPerLevel);
        affordable = Math.max(1, Math.min(max, affordable));
        _passBuyHighestStep = 1;
        _passBuySetValue(affordable);
    } else {
        // 再次点击：直接到当前可购买等级上限
        _passBuySetValue(max);
    }
}

function _openBuyLevelConfirm() {
    var input = document.getElementById('passBuyLevelInput');
    var n = parseInt(input.value, 10) || 1;
    var max = PASS_CONFIG.levelCap - getPassData().level;
    if (n < 1 || n > max) {
        _updateBuyLevelCost();
        return;
    }
    var cost = n * PASS_CONFIG.precoinPerLevel;
    document.getElementById('passBuyLevelConfirmText').innerHTML =
        '将花费 <b style="color:#ffd93d;">' + cost + ' PRE Coin</b> 购买 <b style="color:#6fe3ff;">' + n + ' 级</b> 通行证等级，是否确认？';
    document.getElementById('passBuyLevelConfirmModal').style.display = 'flex';
}

function _closeBuyLevelConfirmModal() {
    document.getElementById('passBuyLevelConfirmModal').style.display = 'none';
}

// ==================== 购买付费通行证弹窗控制 ====================
// 汇总全部付费档位物品清单（本体购买弹窗与组合包弹窗共用）
function _buildPremiumItemsHTML() {
    var rewards = buildPassRewards();
    var itemMap = {};
    rewards.forEach(function(r) {
        r.premiumItems.forEach(function(it) {
            if (!itemMap[it.id]) {
                itemMap[it.id] = { id: it.id, name: it.name, icon: it.icon, color: it.color, totalQty: 0 };
            }
            itemMap[it.id].totalQty += it.qty;
        });
    });
    var html = '';
    Object.keys(itemMap).forEach(function(id) {
        var it = itemMap[id];
        html += '<div class="pass-premium-item">' +
            _passItemIconHtml(it.icon, it.color) +
            '<span class="pass-premium-item-name">' + _passSeasonItemName(it.name) + '</span>' +
            '<span class="pass-premium-item-qty">×' + it.totalQty + '</span>' +
            '</div>';
    });
    return html;
}

// 组合包实付价格：未购买本体享优惠价 10368，已购买本体按原价 12900
function _getBundlePrice() {
    var data = getPassData();
    return data.isPremium ? PASS_CONFIG.bundlePrice : (PASS_CONFIG.bundleDiscountPrice || Math.round(PASS_CONFIG.bundlePrice * PASS_CONFIG.bundleDiscountRate));
}

function _openBuyPremiumModal() {
    var list = document.getElementById('passPremiumItemsList');
    if (list) list.innerHTML = _buildPremiumItemsHTML();
    document.getElementById('passBuyPremiumModal').style.display = 'flex';
}

function _closeBuyPremiumModal() {
    document.getElementById('passBuyPremiumModal').style.display = 'none';
}

// ==================== 购买方式选择弹窗控制 ====================
function _openPurchaseSelectModal() {
    var data = getPassData();
    // 本体卡片：已拥有时置灰并标注「已购买」
    var bodyCard = document.getElementById('passSelectBody');
    var bodyPrice = document.getElementById('passSelectBodyPrice');
    if (data.isPremium) {
        bodyCard.classList.add('pass-select-owned');
        bodyPrice.innerHTML = '<span class="pass-select-owned-tag">已购买</span>';
    } else {
        bodyCard.classList.remove('pass-select-owned');
        bodyPrice.innerHTML = '<span class="pass-select-price-num">' + PASS_CONFIG.premiumCost + '</span> <i class="fas fa-coins"></i>';
    }
    // 组合包卡片：已购组合包→置灰「已购买」；仅购本体→按原价可继续购买；都未购→8 折优惠价
    var bundleCard = document.getElementById('passSelectBundle');
    var bundleTag = document.getElementById('passSelectBundleTag');
    var bundlePrice = document.getElementById('passSelectBundlePrice');
    if (data.hasBundle) {
        bundleCard.classList.add('pass-select-owned');
        if (bundleTag) bundleTag.style.display = 'none';
        bundlePrice.innerHTML = '<span class="pass-select-owned-tag">已购买</span>';
    } else if (data.isPremium) {
        bundleCard.classList.remove('pass-select-owned');
        if (bundleTag) bundleTag.style.display = 'none';
        bundlePrice.innerHTML = '<span class="pass-select-price-num">' + PASS_CONFIG.bundlePrice + '</span> <i class="fas fa-coins"></i>';
    } else {
        bundleCard.classList.remove('pass-select-owned');
        if (bundleTag) bundleTag.style.display = '';
        bundlePrice.innerHTML = '<span class="pass-price-original">' + PASS_CONFIG.bundlePrice + '</span>' +
            '<span class="pass-select-price-num">' + _getBundlePrice() + '</span> <i class="fas fa-coins"></i>';
    }
    document.getElementById('passPurchaseSelectModal').style.display = 'flex';
}

function _closePurchaseSelectModal() {
    document.getElementById('passPurchaseSelectModal').style.display = 'none';
}

// ==================== 购买通行证组合包弹窗控制 ====================
function _openBuyBundleModal() {
    var W = (typeof WAREHOUSE_ITEMS !== 'undefined') ? WAREHOUSE_ITEMS : {};
    function exItem(id, fallbackName, fallbackIcon, fallbackColor) {
        return {
            icon: W[id] ? W[id].icon : fallbackIcon,
            color: W[id] ? W[id].color : fallbackColor,
            name: W[id] ? W[id].name : fallbackName
        };
    }
    var extras = [
        { icon: 'fas fa-bolt', color: '#4ade80', name: '通行证经验值', qty: '+' + (PASS_CONFIG.bundleBonusExp || 100) },
        (function() { var it = exItem('exp_supply_4', '经验值补给卡Ⅳ', 'fas fa-sun', '#8fd8ff'); it.qty = '×2'; return it; })(),
        (function() { var it = exItem('precoin_supply_4', 'PRE Coin 补给包Ⅳ', 'fas fa-wallet', '#ffd93d'); it.qty = '×1'; return it; })(),
        (function() {
            var it = exItem(PASS_CONFIG.seasonBadgeItem || 'season2_badge', '第二赛季纪念徽章', 'fas fa-anchor', '#6fe3ff');
            it.qty = '×1'; return it;
        })()
    ];
    var extrasHtml = '';
    extras.forEach(function(ex) {
        extrasHtml += '<div class="pass-bundle-extra">' +
            _passItemIconHtml(ex.icon, ex.color) +
            '<span class="pass-bundle-extra-name">' + ex.name + '</span>' +
            '<span class="pass-bundle-extra-qty">' + ex.qty + '</span>' +
            '</div>';
    });
    var extrasBox = document.getElementById('passBundleExtras');
    if (extrasBox) extrasBox.innerHTML = extrasHtml;

    // 通行证本体付费物品清单（与本体购买弹窗一致）
    var list = document.getElementById('passBundleItemsList');
    if (list) list.innerHTML = _buildPremiumItemsHTML();

    // 价格展示：未购本体享 8 折（划线原价 + 折扣标签），已购本体按原价
    var data = getPassData();
    var costEl = document.getElementById('passBundleCost');
    if (data.isPremium) {
        costEl.innerHTML = '通行证本体已拥有，组合包按原价购买 · 总计：' + PASS_CONFIG.bundlePrice + ' <i class="fas fa-coins" style="color:#ffd93d;"></i> PRE Coin';
    } else {
        costEl.innerHTML = '<span class="pass-price-original">原价 ' + PASS_CONFIG.bundlePrice + '</span>' +
            '<span class="pass-price-discount-tag">限时 8 折</span>' +
            '总计：' + _getBundlePrice() + ' <i class="fas fa-coins" style="color:#ffd93d;"></i> PRE Coin';
    }
    document.getElementById('passBuyBundleModal').style.display = 'flex';
}

function _closeBuyBundleModal() {
    document.getElementById('passBuyBundleModal').style.display = 'none';
}

// ==================== 一键领取已完成内容（通行证任务 / 每周事项 / 等级提速） ====================
// 汇总当前条目内所有「已完成但未领取」的任务数量与经验值
// apply = true 时直接标记为已领取并结算通行证经验（只提升等级经验，不领取通行证等级奖励）
function _passQuickClaimScan(apply) {
    var result = { count: 0, exp: 0 };
    var tab = _passUI.activeTab;
    if (tab !== 'tasks' && tab !== 'seasonTasks' && tab !== 'weekly12' && tab !== 'boost') return result;
    if (_isPassSeasonLocked()) return result;

    var data = getPassData();

    if (tab === 'tasks') {
        data = refreshDailyTasks(data);
        data = refreshWeeklyTasks(data);
        data = ensureSeasonTasks(data);
        var groups = [
            { pool: PASS_DAILY_TASK_POOL, arr: data.dailyTasks || [] },
            { pool: PASS_WEEKLY_TASK_POOL, arr: data.weeklyTasks || [] }
        ];
        groups.forEach(function(g) {
            g.arr.forEach(function(entry) {
                var def = null;
                for (var i = 0; i < g.pool.length; i++) {
                    if (g.pool[i].id === entry.id) { def = g.pool[i]; break; }
                }
                if (!def || entry.claimed) return;
                if ((entry.progress || 0) < def.target) return;
                result.count++;
                result.exp += def.exp;
                if (apply) entry.claimed = true;
            });
        });
    } else if (tab === 'seasonTasks') {
        data = ensureSeasonTasks(data);
        data = ensureLimitedTasks(data);
        var seasonGroups = [
            { pool: buildSeasonTasks(), arr: data.seasonTasks || [] },
            { pool: getPassLimitedVisibleTasks(), arr: data.limitedTasks || [] }
        ];
        seasonGroups.forEach(function(g) {
            g.arr.forEach(function(entry) {
                var def = null;
                for (var i = 0; i < g.pool.length; i++) {
                    if (g.pool[i].id === entry.id) { def = g.pool[i]; break; }
                }
                if (!def || entry.claimed) return;
                if ((entry.progress || 0) < def.target) return;
                result.count++;
                result.exp += def.exp;
                if (apply) entry.claimed = true;
            });
        });
    } else if (tab === 'weekly12') {
        data = ensureWeekly12Tasks(data);
        var openWeeks = _isWeekly12DevUnlocked() ? PASS_WEEKLY12_TOTAL_WEEKS : _getPassWeekly12OpenWeeks();
        for (var w = 1; w <= openWeeks; w++) {
            var pool = PASS_WEEKLY12_TASK_POOLS[w - 1] || [];
            var arr = (data.weekly12Tasks && data.weekly12Tasks[w]) || [];
            for (var i = 0; i < arr.length; i++) {
                var def = pool[i];
                var entry = arr[i];
                if (!def || !entry || entry.claimed) continue;
                if ((entry.progress || 0) < def.target) continue;
                result.count++;
                result.exp += def.exp;
                if (apply) entry.claimed = true;
            }
        }
    } else if (tab === 'boost') {
        if (_getPassBoostState() !== 'active') return result;
        data = ensureBoostTasks(data);
        (data.boostTasks || []).forEach(function(entry, idx) {
            var def = PASS_BOOST_TASK_POOL[idx];
            if (!def || !entry || entry.claimed) return;
            if ((entry.progress || 0) < def.target) return;
            result.count++;
            result.exp += def.exp;
            if (apply) entry.claimed = true;
        });
    }

    if (apply && result.count > 0) savePassData(data);
    return result;
}

// 刷新「一键领取已完成内容」bar 的显示与可用状态
function _updatePassQuickClaimBar() {
    var bar = document.getElementById('passQuickClaimBar');
    var btn = document.getElementById('passBtnQuickClaim');
    var info = document.getElementById('passQuickClaimInfo');
    if (!bar || !btn) return;
    var tab = _passUI.activeTab;
    var visible = (tab === 'tasks' || tab === 'seasonTasks' || tab === 'weekly12' || tab === 'boost') && _getPassSeasonState() === 'active';
    bar.style.display = visible ? '' : 'none';
    if (!visible) return;
    var scan = _passQuickClaimScan(false);
    if (scan.count > 0) {
        btn.className = 'pass-btn pass-btn-primary';
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-bolt"></i> 一键领取已完成内容 (' + scan.count + ')';
        if (info) {
            info.innerHTML = '<i class="fas fa-circle-info"></i> 当前条目内共 <b>' + scan.count +
                '</b> 个已完成任务待领取，合计 <b>+' + scan.exp + '</b> 点通行证经验值（不领取等级奖励）';
        }
    } else {
        btn.className = 'pass-btn pass-btn-disabled';
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-bolt"></i> 一键领取已完成内容';
        if (info) info.innerHTML = '<i class="fas fa-circle-info"></i> 当前条目内暂无可领取的已完成任务';
    }
}

// 点击「一键领取已完成内容」：领取当前条目内所有已完成任务并增加通行证等级经验
function passClaimAllCompletedTasks() {
    if (_isPassSeasonLocked()) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '通行证任务', message: '赛季未开启或已结束，暂不可领取任务奖励' });
        return false;
    }
    var scan = _passQuickClaimScan(true);
    if (!scan.count) {
        if (typeof showToast === 'function') showToast({ type: 'info', title: '通行证任务', message: '当前条目内暂无可领取的已完成任务' });
        return false;
    }
    // 经验入账（提升通行证等级 / EX 进度），但不会自动领取任何通行证等级奖励
    passAddExp(scan.exp, '一键领取已完成任务 ×' + scan.count);
    renderPassUI();
    _updatePassQuickClaimBar();
    if (typeof showToast === 'function') {
        showToast({ type: 'success', title: '通行证任务', message: '已领取 ' + scan.count + ' 个已完成任务，获得 ' + scan.exp + ' 点通行证经验值' });
    }
    return true;
}

// ==================== 子条目悬浮气泡 ====================
// 含子条目的条目（通行证任务 / 每周事项）不再把子按钮排在条目最右侧，
// 改为在经验值进度条下方、对应条目上方显示一个悬浮气泡承载该条目的全部子条目。
// 选中子条目后气泡常驻显示；只有切换到无子条目的条目时才淡出隐藏。
function _updatePassSubtabBubble(tab) {
    var bubble = document.getElementById('passSubtabBubble');
    if (!bubble) return;
    if (typeof tab !== 'string') tab = _passUI.activeTab;
    var groupTasks = document.getElementById('passSubtabsInline');
    var groupSeason = document.getElementById('passSeasonSubtabsInline');
    var groupWeekly12 = document.getElementById('passWeekly12SubtabsInline');
    var isTasks = tab === 'tasks';
    var isSeasonTasks = tab === 'seasonTasks';
    var isWeekly12 = tab === 'weekly12';
    if (groupTasks) groupTasks.classList.toggle('pass-subtabs-inline-active', isTasks);
    if (groupSeason) groupSeason.classList.toggle('pass-subtabs-inline-active', isSeasonTasks);
    if (groupWeekly12) groupWeekly12.classList.toggle('pass-subtabs-inline-active', isWeekly12);
    var visible = isTasks || isSeasonTasks || isWeekly12;
    bubble.classList.toggle('pass-subtab-bubble-show', visible);
    bubble.setAttribute('aria-hidden', visible ? 'false' : 'true');
    if (visible) _positionPassSubtabBubble();
}

// 定位气泡：水平居中对齐当前条目（气泡内箭头指向条目），垂直贴住 Tab 栏顶部（即经验值进度条下方）
function _positionPassSubtabBubble() {
    var bubble = document.getElementById('passSubtabBubble');
    if (!bubble || !bubble.classList.contains('pass-subtab-bubble-show')) return;
    var overlay = _passUI.overlay;
    if (!overlay || overlay.style.display === 'none') return;
    var container = overlay.querySelector('.pass-container');
    var anchorId = _passUI.activeTab === 'weekly12' ? 'passTabWeekly12'
                 : (_passUI.activeTab === 'seasonTasks' ? 'passTabSeasonTasks' : 'passTabTasks');
    var anchor = document.getElementById(anchorId);
    if (!container || !anchor) return;
    var tabs = container.querySelector('.pass-tabs');
    var cRect = container.getBoundingClientRect();
    if (!cRect.width) return;
    var aRect = anchor.getBoundingClientRect();
    var anchorCenter = aRect.left - cRect.left + aRect.width / 2;
    var width = bubble.offsetWidth || 0;
    // 夹紧气泡位置，避免超出通行证左右边界
    var minLeft = width / 2 + 10;
    var maxLeft = cRect.width - width / 2 - 10;
    var left = (maxLeft > minLeft) ? Math.max(minLeft, Math.min(maxLeft, anchorCenter)) : anchorCenter;
    var tabsTop = tabs ? (tabs.getBoundingClientRect().top - cRect.top) : 0;
    bubble.style.left = left + 'px';
    bubble.style.bottom = (cRect.height - tabsTop + 8) + 'px';
    // 气泡被夹紧时，箭头单独偏移指向真实条目中心
    var arrow = bubble.querySelector('.pass-subtab-bubble-arrow');
    if (arrow) {
        var arrowLeft = anchorCenter - (left - width / 2);
        arrow.style.left = Math.max(14, Math.min(width - 14, arrowLeft)) + 'px';
    }
}

function _switchPassTab(tab) {
    _passUI.activeTab = tab;
    document.getElementById('passTabRewards').classList.toggle('active', tab === 'rewards');
    document.getElementById('passTabTasks').classList.toggle('active', tab === 'tasks');
    document.getElementById('passTabSeasonTasks').classList.toggle('active', tab === 'seasonTasks');
    document.getElementById('passTabWeekly12').classList.toggle('active', tab === 'weekly12');
    document.getElementById('passTabPhase').classList.toggle('active', tab === 'phase');
    document.getElementById('passTabProgress').classList.toggle('active', tab === 'progress');
    document.getElementById('passTabBoost').classList.toggle('active', tab === 'boost');
    document.getElementById('passViewRewards').classList.toggle('pass-view-hidden', tab !== 'rewards');
    document.getElementById('passViewTasks').classList.toggle('pass-view-hidden', tab !== 'tasks');
    document.getElementById('passViewSeason').classList.toggle('pass-view-hidden', tab !== 'seasonTasks');
    document.getElementById('passViewWeekly12').classList.toggle('pass-view-hidden', tab !== 'weekly12');
    document.getElementById('passViewPhase').classList.toggle('pass-view-hidden', tab !== 'phase');
    document.getElementById('passViewProgress').classList.toggle('pass-view-hidden', tab !== 'progress');
    document.getElementById('passViewBoost').classList.toggle('pass-view-hidden', tab !== 'boost');
    // 滚动提示仅奖励页显示
    var scrollHint = document.getElementById('passScrollHint');
    if (scrollHint) scrollHint.style.display = (tab === 'tasks' || tab === 'seasonTasks' || tab === 'weekly12' || tab === 'boost' || tab === 'phase' || tab === 'progress') ? 'none' : '';
    // 刷新倒计时标签仅任务页显示（每周事项使用独立倒计时标签）
    var refreshHint = document.getElementById('passRefreshHint');
    if (refreshHint) refreshHint.style.display = tab === 'tasks' ? '' : 'none';
    // 子条目气泡：含子条目的条目在同名条目上方以悬浮气泡展示其全部子条目，
    // 选中子条目后气泡常驻；切换到无子条目的条目时淡出消失
    _updatePassSubtabBubble(tab);
    // Tab 栏内每周事项倒计时：离开每周事项页即收起（内容为空时同样保持隐藏）
    var weekly12Countdown = document.getElementById('passWeekly12CountdownTab');
    if (weekly12Countdown) weekly12Countdown.style.display =
        (tab === 'weekly12' && weekly12Countdown.innerHTML.trim()) ? 'inline-flex' : 'none';
    if (tab === 'tasks') {
        _switchPassSubTab(_passUI.activeSubTab);
    } else if (tab === 'seasonTasks') {
        _switchPassSeasonSub(_passUI.activeSeasonSub);
    } else if (tab === 'weekly12') {
        _renderPassWeekly12Subtabs();
        _switchPassWeekly12Week(_passUI.activeWeek12);
    } else if (tab === 'phase') {
        _renderPassPhaseRewards();
    } else if (tab === 'progress') {
        _renderPassProgressView();
    } else if (tab === 'boost') {
        _renderPassBoostTasks();
    }
    // 点击「赛季通行证」：等级卡片自动平滑滚动到当前等级
    if (tab === 'rewards') _scrollPassRewardsToCurrentLevel(true);
    // 3D 物品展示：仅在「赛季通行证」条目内自动轮换
    if (tab === 'rewards') _passShowcaseStart();
    else _passShowcaseStop();
    // 「全部领取」仅在「赛季通行证」条目内显示，避免与其他条目的一键领取功能混淆
    var claimAllBtn = document.getElementById('passBtnClaimAll');
    if (claimAllBtn) claimAllBtn.style.display = (tab === 'rewards') ? '' : 'none';
    // 「一键领取已完成内容」bar：仅在任务 / 每周事项 / 等级提速条目内显示
    _updatePassQuickClaimBar();
    // 子条目渲染后重新贴合条目定位（周次按钮数量变化会改变气泡宽度）
    _positionPassSubtabBubble();
}

function _switchPassSubTab(sub) {
    if (sub !== 'daily' && sub !== 'weekly') sub = 'daily';
    _passUI.activeSubTab = sub;
    _passUI.overlay.querySelectorAll('#passSubtabsInline .pass-subtab').forEach(function(st) {
        st.classList.toggle('active', st.getAttribute('data-sub') === sub);
    });
    renderPassUI();
}

// 切换赛季任务子条目（常驻任务 / 限时任务）
function _switchPassSeasonSub(sub) {
    if (sub !== 'resident' && sub !== 'limited') sub = 'resident';
    _passUI.activeSeasonSub = sub;
    _passUI.overlay.querySelectorAll('#passSeasonSubtabsInline .pass-subtab').forEach(function(st) {
        st.classList.toggle('active', st.getAttribute('data-season-sub') === sub);
    });
    renderPassUI();
}

// 切换每周事项选中周次
function _switchPassWeekly12Week(week) {
    week = Math.max(1, Math.min(PASS_WEEKLY12_TOTAL_WEEKS, parseInt(week, 10) || 1));
    _passUI.activeWeek12 = week;
    var container = document.getElementById('passWeekly12SubtabsInline');
    if (container) {
        container.querySelectorAll('.pass-subtab').forEach(function(st) {
            st.classList.toggle('active', parseInt(st.getAttribute('data-week'), 10) === week);
        });
    }
    renderPassUI();
}

// 切换每周事项周次子标签页（delta: -1 上一页 / +1 下一页）
function _switchPassWeekly12Page(delta) {
    var openWeeks = _getPassWeekly12OpenWeeks();
    var devUnlock = _isPassDevMode() && _isWeekly12DevUnlocked();
    var available = devUnlock ? PASS_WEEKLY12_TOTAL_WEEKS : openWeeks;
    var maxPage = Math.max(0, Math.ceil(available / PASS_WEEKLY12_PAGE_SIZE) - 1);
    var page = Math.max(0, Math.min(maxPage, (_passUI.week12Page || 0) + delta));
    _passUI.week12Page = page;
    // 选中该页第一个周次
    _switchPassWeekly12Week(page * PASS_WEEKLY12_PAGE_SIZE + 1);
}

// 渲染每周事项周次子标签（每页固定 PASS_WEEKLY12_PAGE_SIZE 个按钮，超出以左右箭头翻页）
function _renderPassWeekly12Subtabs() {
    var container = document.getElementById('passWeekly12SubtabsInline');
    if (!container) return;
    var openWeeks = _getPassWeekly12OpenWeeks();
    var devUnlock = _isPassDevMode() && _isWeekly12DevUnlocked();
    var available = devUnlock ? PASS_WEEKLY12_TOTAL_WEEKS : openWeeks;
    var maxPage = Math.max(0, Math.ceil(available / PASS_WEEKLY12_PAGE_SIZE) - 1);
    var page = Math.max(0, Math.min(maxPage, _passUI.week12Page || 0));
    _passUI.week12Page = page;

    var weekNames = ['第一周', '第二周', '第三周', '第四周', '第五周', '第六周', '第七周', '第八周'];
    var html = '';

    // 周次数量超过单页容量时：第一周按钮左侧渲染向左箭头、本页末按钮右侧渲染向右箭头
    if (available > PASS_WEEKLY12_PAGE_SIZE) {
        var prevDisabled = page === 0 ? ' disabled' : '';
        html += '<button class="pass-week12-page-btn" type="button" data-week12-page="-1" title="上一页"' + prevDisabled + '>'
             +  '<i class="fas fa-chevron-left"></i></button>';
    }

    var start = page * PASS_WEEKLY12_PAGE_SIZE;
    for (var i = 0; i < PASS_WEEKLY12_PAGE_SIZE; i++) {
        var w = start + i + 1;
        if (w > available) {
            // 末页不足 3 个时以占位补齐，保持按钮数量与箭头位置固定
            html += '<div class="pass-subtab pass-subtab-placeholder"></div>';
            continue;
        }
        var isActive = _passUI.activeWeek12 === w;
        html += '<div class="pass-subtab' + (isActive ? ' active' : '') + '" data-week="' + w + '">' + weekNames[w - 1] + '</div>';
    }

    if (available > PASS_WEEKLY12_PAGE_SIZE) {
        var nextDisabled = page >= maxPage ? ' disabled' : '';
        html += '<button class="pass-week12-page-btn" type="button" data-week12-page="1" title="下一页"' + nextDisabled + '>'
             +  '<i class="fas fa-chevron-right"></i></button>';
    }

    container.innerHTML = html;
}

// ==================== 主渲染函数 ====================
function renderPassUI() {
    if (!_passUI.overlay || _passUI.overlay.style.display === 'none') return;
    var data = getPassData();
    var prog = passGetProgress();

    // 赛季时间（UTC+8）
    var startEl = document.getElementById('passStartTime');
    var endEl = document.getElementById('passEndTime');
    if (startEl && endEl) {
        startEl.textContent = _fmtPassUTC8(PASS_CONFIG.startTime) + ' UTC+8';
        endEl.textContent = _fmtPassUTC8(PASS_CONFIG.endTime) + ' UTC+8';
    }

    // 赛季剩余天数标签（未开始/已结束显示状态文案）
    var daysLeftVal = document.getElementById('passSeasonDaysLeftVal');
    var daysLeftLabel = document.getElementById('passSeasonDaysLeftLabel');
    if (daysLeftVal && daysLeftLabel) {
        var seasonStateNow = _getPassSeasonState();
        if (seasonStateNow === 'not_started') {
            daysLeftLabel.textContent = '状态';
            daysLeftVal.textContent = '赛季未开始';
        } else if (seasonStateNow === 'ended') {
            daysLeftLabel.textContent = '状态';
            daysLeftVal.textContent = '已结束';
        } else {
            var msLeft = new Date(PASS_CONFIG.endTime).getTime() - Date.now();
            var cd = _fmtSeasonCountdown(msLeft);
            daysLeftLabel.textContent = '剩余';
            daysLeftVal.textContent = cd.days + ' 天 ' + cd.hours + ' 时 ' + cd.minutes + ' 分后结束';
        }
    }

    // 顶部 Hero
    var ring = document.getElementById('passRingFg');
    if (ring) {
        var circumference = 2 * Math.PI * 54;
        ring.style.strokeDasharray = circumference;
        var progressFrac = data.level >= PASS_CONFIG.levelCap ? 1 : data.level / PASS_CONFIG.levelCap;
        ring.style.strokeDashoffset = circumference * (1 - progressFrac);
    }
    document.getElementById('passLevelNum').textContent = prog.displayLevel;
    document.getElementById('passExpFill').style.width = prog.percent + '%';
    document.getElementById('passExpText').textContent = prog.atCap
        ? 'EX ' + prog.exInLevel + ' / ' + PASS_CONFIG.expPerLevel
        : data.exp + ' / ' + PASS_CONFIG.expPerLevel;

    // 满级后等级上限统计改为「∞ · EX 无上限」，正式等级段显示 levelCap
    var capStatNum = document.getElementById('passStatCap');
    if (capStatNum) {
        capStatNum.textContent = prog.atCap ? '∞' : PASS_CONFIG.levelCap;
        var capStatLabel = capStatNum.parentElement.querySelector('.pass-stat-label');
        if (capStatLabel) capStatLabel.textContent = prog.atCap ? 'EX 无上限' : '等级上限';
    }

    document.getElementById('passStatPremium').textContent = data.isPremium ? '付费' : '免费';

    // 右上角 PRE Coin 余额（领取奖励等操作后随 renderPassUI 同步刷新）
    var precoinStatNum = document.getElementById('passStatPrecoin');
    if (precoinStatNum) {
        precoinStatNum.textContent = (typeof getPreCoinBalance === 'function') ? getPreCoinBalance() : 0;
    }

    // 赛季状态：徽章显示「未开始 / 进行中 / 已结束」，锁定购买等级与解锁付费通行证按钮
    var seasonLocked = _isPassSeasonLocked();
    var seasonState = _getPassSeasonState();
    // 赛季未开始：右上角两张卡片显示「🚫赛季未开始」（forceLocked / 真实未开始均生效）
    var seasonNotStartedDisplay = (seasonState === 'not_started');
    var statsCardEl = document.querySelector('.pass-hero-stats');
    var buyCardEl = document.querySelector('.pass-buy-panel');
    if (statsCardEl) statsCardEl.classList.toggle('pass-season-locked', seasonNotStartedDisplay);
    if (buyCardEl) buyCardEl.classList.toggle('pass-season-locked', seasonNotStartedDisplay);
    var badge = document.getElementById('passSeasonBadge');
    if (badge) {
        if (seasonState === 'active') {
            badge.className = 'pass-badge pass-badge-live';
            badge.innerHTML = '<i class="fas fa-circle"></i> 进行中';
        } else if (seasonState === 'ended') {
            badge.className = 'pass-badge pass-badge-ended';
            badge.innerHTML = '<i class="fas fa-circle"></i> 已结束';
        } else {
            badge.className = 'pass-badge pass-badge-wait';
            badge.innerHTML = '<i class="fas fa-circle"></i> 未开始';
        }
    }
    var buyLevelBtn = document.getElementById('passBtnBuyLevel');
    if (prog.atCap) {
        // 满级（含 EX 溢出阶段）：购买等级入口永久替换为不可点的「已满级」
        buyLevelBtn.className = 'pass-btn pass-btn-disabled';
        buyLevelBtn.disabled = true;
        buyLevelBtn.innerHTML = '<i class="fas fa-lock"></i> 已满级';
    } else {
        buyLevelBtn.className = 'pass-btn ' + (seasonLocked ? 'pass-btn-disabled' : 'pass-btn-primary');
        buyLevelBtn.disabled = seasonLocked;
        buyLevelBtn.innerHTML = '<i class="fas fa-arrow-up"></i> 购买等级';
    }
    var premiumBtn = document.getElementById('passBtnBuyPremium');
    premiumBtn.className = 'pass-btn ' + (seasonLocked ? 'pass-btn-disabled' : 'pass-btn-premium-ghost');
    premiumBtn.disabled = seasonLocked;
    if (data.hasBundle) {
        // 组合包已购买：本体与组合包均已拥有，隐藏购买入口
        premiumBtn.style.display = 'none';
    } else {
        premiumBtn.style.display = '';
        // 已购本体未购组合包：按钮改为组合包购买入口（按原价，无 8 折优惠）
        premiumBtn.innerHTML = data.isPremium
            ? '<i class="fas fa-box-open"></i> 购买通行证组合包'
            : '<i class="fas fa-gem"></i> 解锁付费通行证';
    }

    // 开发者模式：显示/隐藏「开发者调试」多级菜单，并同步「全部解禁」开关的激活状态
    var devOn = _isPassDevMode();
    var devMenuEl = document.getElementById('passDevMenu');
    if (devMenuEl) devMenuEl.style.display = devOn ? '' : 'none';
    var devUnlockItem = document.querySelector('#passDevDropdown [data-dev-action="unlockSeason"]');
    if (devUnlockItem) {
        // 强制未开启优先级更高，此时即使全部解禁开关仍为 true 也不显示激活
        var unlockOn = _passDevUnlockAll && !_passDevForceLocked;
        devUnlockItem.classList.toggle('pass-dev-item-on', unlockOn);
        var stateIcon = devUnlockItem.querySelector('.pass-dev-item-state');
        if (stateIcon) stateIcon.title = unlockOn ? '当前已开启' : '当前已关闭';
    }
    // 同步「关闭通行证进行状态」toggle（休赛期开启时该功能被屏蔽，不可点击）
    var forceLockItem = document.querySelector('#passDevDropdown [data-dev-action="forceLock"]');
    if (forceLockItem) {
        var offSeasonActive = _isPassOffSeason();
        forceLockItem.classList.toggle('pass-dev-item-on', _passDevForceLocked);
        forceLockItem.classList.toggle('pass-dev-item-disabled', offSeasonActive);
        forceLockItem.disabled = offSeasonActive;
        forceLockItem.style.opacity = offSeasonActive ? '0.45' : '';
        forceLockItem.style.cursor = offSeasonActive ? 'not-allowed' : '';
        var forceLockIcon = forceLockItem.querySelector('.pass-dev-item-state');
        if (forceLockIcon) forceLockIcon.title = offSeasonActive ? '休赛期开启时该功能不可用' : (_passDevForceLocked ? '当前已开启' : '当前已关闭');
    }
    // 同步「进入休赛期 / 关闭休赛期」toggle
    var offSeasonItem = document.querySelector('#passDevDropdown [data-dev-action="offSeason"]');
    if (offSeasonItem) {
        offSeasonItem.classList.toggle('pass-dev-item-on', _passDevOffSeason);
        var offSeasonIcon = offSeasonItem.querySelector('.pass-dev-item-state');
        if (offSeasonIcon) offSeasonIcon.title = _passDevOffSeason ? '当前已开启' : '当前已关闭';
    }
    var devMenuBtn = document.getElementById('passDevMenuBtn');
    if (devMenuBtn) devMenuBtn.classList.toggle('pass-btn-dev-active', _passDevUnlockAll);
    if (!devOn && devMenuEl) devMenuEl.classList.remove('pass-dev-menu-open');

    // 休赛期：隐藏全部内容，仅保留关闭 / 开发者调试按钮与底部条骨架，居中显示休赛期提示
    var containerEl = document.querySelector('.pass-container');
    var offSeasonMsg = document.getElementById('passOffseasonMsg');
    var isOffSeason = _isPassOffSeason();
    if (containerEl) containerEl.classList.toggle('pass-offseason', isOffSeason);
    if (offSeasonMsg) offSeasonMsg.style.display = isOffSeason ? '' : 'none';
    var wk12EnableItem = document.querySelector('#passDevDropdown [data-dev-action="enableWeekly12All"]');
    if (wk12EnableItem) {
        var wk12EnableOn = _isWeekly12DevUnlocked() && !_passDevForceLocked;
        wk12EnableItem.classList.toggle('pass-dev-item-on', wk12EnableOn);
        var wk12EnableIcon = wk12EnableItem.querySelector('.pass-dev-item-state');
        if (wk12EnableIcon) wk12EnableIcon.title = wk12EnableOn ? '当前已开启' : '当前已关闭';
    }
    // 同步「全部禁用」toggle：与启用态互斥显示
    var wk12DisableItem = document.querySelector('#passDevDropdown [data-dev-action="disableWeekly12All"]');
    if (wk12DisableItem) {
        wk12DisableItem.classList.toggle('pass-dev-item-on', !_isWeekly12DevUnlocked());
        var wk12DisableIcon = wk12DisableItem.querySelector('.pass-dev-item-state');
        if (wk12DisableIcon) wk12DisableIcon.title = _isWeekly12DevUnlocked() ? '当前已开启' : '当前已关闭';
    }
    // 同步「启用全部限时任务」toggle 状态
    var limitedEnableItem = document.querySelector('#passDevDropdown [data-dev-action="enableLimitedAll"]');
    if (limitedEnableItem) {
        limitedEnableItem.classList.toggle('pass-dev-item-on', !!_passDevLimitedUnlockAll);
        var limitedEnableIcon = limitedEnableItem.querySelector('.pass-dev-item-state');
        if (limitedEnableIcon) limitedEnableIcon.title = _passDevLimitedUnlockAll ? '当前已开启' : '当前已关闭';
    }
    var devMenuBtn = document.getElementById('passDevMenuBtn');
    if (devMenuBtn) devMenuBtn.classList.toggle('pass-btn-dev-active', _passDevUnlockAll);
    if (!devOn && devMenuEl) devMenuEl.classList.remove('pass-dev-menu-open');

    // 滚动提示仅在有奖励内容时显示（任务页 / 赛季锁定时隐藏）
    var scrollHint = document.getElementById('passScrollHint');
    if (scrollHint) scrollHint.style.display = (_passUI.activeTab === 'tasks' || _passUI.activeTab === 'seasonTasks' || _passUI.activeTab === 'weekly12' || _passUI.activeTab === 'boost' || seasonLocked) ? 'none' : '';

    // 等级提速条目：仅等待期 / 启用期（倒数第二周起）显示，其余时间隐藏
    var boostState = _getPassBoostState();
    var boostTabEl = document.getElementById('passTabBoost');
    if (boostTabEl) boostTabEl.style.display = (boostState === 'hidden') ? 'none' : '';

    // 奖励网格
    _renderPassRewards(data);

    // 任务
    _renderPassTasks(data);

    // 赛季任务（常驻任务 / 限时任务）
    if (_passUI.activeTab === 'seasonTasks') {
        _renderPassSeasonTasks(data);
    }

    // 每周事项（每周事项 Tab 激活时渲染）
    if (_passUI.activeTab === 'weekly12') {
        _renderPassWeekly12Subtabs();
        _renderPassWeekly12Tasks(data);
    }

    // 阶段奖励（阶段奖励 Tab 激活时渲染）
    if (_passUI.activeTab === 'phase') {
        _renderPassPhaseRewards();
    }

    // 等级提速（等级提速 Tab 激活时渲染；条目隐藏时自动退回奖励页）
    if (_passUI.activeTab === 'boost') {
        if (boostState === 'hidden') {
            _switchPassTab('rewards');
        } else {
            _renderPassBoostTasks();
        }
    }

    // 「全部领取」仅「赛季通行证」条目内显示；「一键领取已完成内容」bar 仅任务类条目内显示
    var claimAllBtnEl = document.getElementById('passBtnClaimAll');
    if (claimAllBtnEl) claimAllBtnEl.style.display = (_passUI.activeTab === 'rewards') ? '' : 'none';
    _updatePassQuickClaimBar();
    // 内容重渲染后同步子条目气泡的可见性与位置（含重新打开通行证时恢复常驻状态）
    _updatePassSubtabBubble(_passUI.activeTab);
    _positionPassSubtabBubble();
}

// ==================== EX 溢出等级卡片 ====================
// 120 级卡片之后的专属 EX 卡片（与 120 级卡片之间以竖线分隔）
// 亮起规则：满级后每溢出 1 级（每 10 溢出经验）即有点亮可领取；领取后回到未领取状态，下次溢出再次亮起，以此往复
function _buildPassExCardHtml(data) {
    var W = (typeof WAREHOUSE_ITEMS !== 'undefined') ? WAREHOUSE_ITEMS : {};
    var freeBox = W[PASS_CONFIG.exFreeItem] || { name: '随机物品箱 · 中级', icon: 'fas fa-box-open', color: '#9b59b6' };
    var premBox = W[PASS_CONFIG.exPremiumItem] || { name: '随机物品箱 · 高级', icon: 'fas fa-gifts', color: '#f39c12' };

    var atCap = data.level >= PASS_CONFIG.levelCap;
    var earnedEx = atCap ? Math.floor((data.expOverflow || 0) / PASS_CONFIG.expPerLevel) : 0;
    var pending = Math.max(0, earnedEx - (data.exFreeClaimed || 0));
    var canClaim = atCap && pending > 0;

    var cardClass = 'pass-reward-card pass-reward-card-ex';
    if (!atCap) cardClass += ' pass-card-locked';
    else if (canClaim) cardClass += ' pass-card-claimable';
    else cardClass += ' pass-card-ex-idle';

    // 信息行：承接原顶部「EX 溢出」横条的信息展示
    var infoText = atCap
        ? '已溢出 ' + earnedEx + ' 级（每 ' + PASS_CONFIG.expPerLevel + ' 经验 +1 级，无上限）'
        : '满级后每 ' + PASS_CONFIG.expPerLevel + ' 溢出经验 +1 级 EX 奖励';

    // 挡位状态文案
    function stateHtml(isPremTier) {
        if (isPremTier && !data.isPremium) {
            return '<span class="pass-tier-state"><i class="fas fa-gem"></i> 需解锁付费通行证</span>';
        }
        if (canClaim) {
            return '<span class="pass-tier-state pass-tier-state-ready">可领取 ×' + pending + '</span>';
        }
        if (!atCap) {
            return '<span class="pass-tier-state"><i class="fas fa-lock"></i> 满级后解锁</span>';
        }
        return earnedEx > 0
            ? '<span class="pass-tier-state"><i class="fas fa-check"></i> 已全部领取</span>'
            : '<span class="pass-tier-state">暂无溢出</span>';
    }

    // 物品槽遮罩：未满级锁 / 付费档未购买通行证
    var freeMask = !atCap ? '<div class="pass-slot-locked-mask"><i class="fas fa-lock"></i></div>' : '';
    var premMask = !atCap
        ? '<div class="pass-slot-locked-mask"><i class="fas fa-lock"></i></div>'
        : (!data.isPremium ? '<div class="pass-slot-locked-mask"><i class="fas fa-gem"></i></div>' : '');

    // 底部按钮
    var btnHtml;
    if (canClaim) {
        btnHtml = '<button class="pass-btn pass-btn-primary pass-reward-claim-ex"><i class="fas fa-gift"></i> 领取奖励（×' + pending + ' 级）</button>';
    } else if (!atCap) {
        btnHtml = '<button class="pass-btn pass-btn-disabled pass-reward-claim-ex" disabled><i class="fas fa-lock"></i> 满级后解锁</button>';
    } else {
        btnHtml = '<button class="pass-btn pass-btn-disabled pass-reward-claim-ex" disabled><i class="fas fa-hourglass-half"></i> 暂无可领取</button>';
    }

    return '' +
    '<div class="pass-ex-divider" aria-hidden="true"></div>' +
    '<div class="' + cardClass + '" data-level="ex">' +
        '<div class="pass-level-badge pass-level-badge-ex"><i class="fas fa-infinity"></i> EX</div>' +
        '<div class="pass-ex-card-info"><i class="fas fa-circle-info"></i> ' + infoText + '</div>' +
        '<div class="pass-reward-tiers">' +
            '<div class="pass-tier pass-tier-free ' + (canClaim ? 'pass-tier-claimable' : '') + '">' +
                '<div class="pass-tier-head">' +
                    '<span class="pass-tier-tag"><i class="fas fa-gift"></i> 免费</span>' +
                    stateHtml(false) +
                '</div>' +
                '<div class="pass-slot pass-slot-clickable" data-item-id="' + PASS_CONFIG.exFreeItem + '" data-item-qty="1" title="点击查看物品详情">' +
                    _passItemIconHtml(freeBox.icon, freeBox.color) +
                    '<div class="pass-slot-name">' + _passSeasonItemName(freeBox.name) + '</div>' +
                    '<div class="pass-slot-qty">×1/级</div>' +
                    freeMask +
                '</div>' +
            '</div>' +
            '<div class="pass-tier pass-tier-premium ' + (data.isPremium ? '' : 'pass-tier-locked') + ' ' + (canClaim && data.isPremium ? 'pass-tier-claimable' : '') + '">' +
                '<div class="pass-tier-head">' +
                    '<span class="pass-tier-tag"><i class="fas fa-gem"></i> 付费</span>' +
                    stateHtml(true) +
                '</div>' +
                '<div class="pass-slot pass-slot-clickable" data-item-id="' + PASS_CONFIG.exPremiumItem + '" data-item-qty="1" title="点击查看物品详情">' +
                    _passItemIconHtml(premBox.icon, premBox.color) +
                    '<div class="pass-slot-name">' + _passSeasonItemName(premBox.name) + '</div>' +
                    '<div class="pass-slot-qty">×1/级</div>' +
                    premMask +
                '</div>' +
            '</div>' +
        '</div>' +
        btnHtml +
    '</div>';
}

// ==================== 本赛季物品 3D 展示（赛季通行证条目右侧） ====================
// 汇总本赛季全部等级奖励中的物品（同种物品合并数量），以 3D 玻璃卡片依次轮换展示；
// 支持自动轮换 + 左右三角手动切换 + 鼠标跟随倾斜的悬浮效果。
var _passShowcase = {
    items: [],
    index: 0,
    timer: null,
    hover: false,
    delay: 4800,
    lastPaintKey: '',
    built: false
};

function _passShowcaseHexRgb(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '111, 227, 255';
    return parseInt(m[1].slice(0, 2), 16) + ', ' + parseInt(m[1].slice(2, 4), 16) + ', ' + parseInt(m[1].slice(4, 6), 16);
}

// 汇总本赛季通行证物品：免费 + 付费档位全部物品按 id 合并数量，并附加 PRE Coin 合计
function _passShowcaseBuildItems() {
    var W = (typeof WAREHOUSE_ITEMS !== 'undefined') ? WAREHOUSE_ITEMS : {};
    var RARITY = (typeof WAREHOUSE_RARITY !== 'undefined') ? WAREHOUSE_RARITY : {};
    var map = {};
    var order = [];
    function push(it, qty) {
        if (!it || !it.id) return;
        if (!map[it.id]) {
            map[it.id] = { id: it.id, name: it.name, icon: it.icon, color: it.color, qty: 0 };
            order.push(it.id);
        }
        map[it.id].qty += (qty || 0);
    }
    var precoinTotal = 0;
    buildPassRewards().forEach(function(r) {
        push(r.freeItem, r.freeItem.qty);
        (r.premiumItems || []).forEach(function(it) { push(it, it.qty); });
        precoinTotal += r.premiumPrecoin || 0;
    });
    if (precoinTotal > 0) {
        push({ id: 'precoin', name: 'PRE Coin', icon: 'fas fa-coins', color: '#ffd93d' }, precoinTotal);
    }

    var rankMap = { legendary: 4, epic: 3, rare: 2, common: 1 };
    var items = order.map(function(id) {
        var it = map[id];
        var rarity = (W[id] && W[id].rarity) || '';
        var meta = (id === 'precoin')
            ? { name: '货币', color: '#ffd93d' }
            : (RARITY[rarity] || { name: '普通', color: '#9aa0a6' });
        it.rarityName = meta.name;
        it.rarityColor = meta.color;
        it.rank = (id === 'precoin') ? 5 : (rankMap[rarity] || 1);
        return it;
    });
    // 稀有度优先、数量次之：展示顺序更有层次
    items.sort(function(a, b) {
        if (b.rank !== a.rank) return b.rank - a.rank;
        if (b.qty !== a.qty) return b.qty - a.qty;
        return a.name.localeCompare(b.name);
    });
    return items;
}

function _showPassShowcase(show) {
    var el = document.getElementById('passShowcase');
    if (!el) return;
    el.classList.toggle('pass-showcase-hidden', !show);
    if (!show) _passShowcaseStop();
}

function _passShowcasePaint() {
    var stage = document.getElementById('passShowcaseStage');
    if (!stage) return;
    if (!_passShowcase.built) {
        _passShowcase.items = _passShowcaseBuildItems();
        _passShowcase.built = true;
    }
    var items = _passShowcase.items;
    if (!items.length) return;
    var len = items.length;
    _passShowcase.index = ((_passShowcase.index % len) + len) % len;
    var it = items[_passShowcase.index];

    stage.style.setProperty('--ps-accent', it.color || '#6fe3ff');
    stage.style.setProperty('--ps-accent-rgb', _passShowcaseHexRgb(it.color));

    // 同一件物品不重复重建卡片，避免其它渲染触发时打断入场动画
    var paintKey = _passShowcase.index + '|' + len;
    var card = document.getElementById('passShowcaseCard');
    if (card && paintKey !== _passShowcase.lastPaintKey) {
        var plainIcon = _passItemIconHtml(it.icon);
        var coloredIcon = _passItemIconHtml(it.icon, it.color);
        card.innerHTML =
            '<div class="pass-showcase-card">' +
                '<span class="pass-showcase-sheen"></span>' +
                '<div class="pass-showcase-icon3d">' +
                    '<span class="pass-showcase-icon-copy c1">' + plainIcon + '</span>' +
                    '<span class="pass-showcase-icon-copy c2">' + plainIcon + '</span>' +
                    '<span class="pass-showcase-icon-main">' + coloredIcon + '</span>' +
                '</div>' +
                '<div class="pass-showcase-chips">' +
                    '<span class="pass-showcase-chip" style="color:' + it.rarityColor + ';border-color:' + it.rarityColor + ';">' + it.rarityName + '</span>' +
                    '<span class="pass-showcase-chip">全赛季合计</span>' +
                '</div>' +
            '</div>';
        _passShowcase.lastPaintKey = paintKey;
    }

    var pad = function(n) { return n < 10 ? '0' + n : '' + n; };
    var idxEl = document.getElementById('passShowcaseIndex');
    if (idxEl) idxEl.textContent = pad(_passShowcase.index + 1) + ' / ' + pad(len);
    var nameEl = document.getElementById('passShowcaseName');
    if (nameEl) nameEl.textContent = it.name;
    var metaEl = document.getElementById('passShowcaseMeta');
    if (metaEl) metaEl.textContent = '本赛季合计 ×' + it.qty.toLocaleString();
}

function _passShowcaseGoTo(next) {
    if (!_passShowcase.items.length) return;
    _passShowcase.index = next;
    _passShowcasePaint();
    if (!_passShowcase.hover) _passShowcaseStart();
}

function _passShowcaseStop() {
    if (_passShowcase.timer) {
        clearInterval(_passShowcase.timer);
        _passShowcase.timer = null;
    }
}

function _passShowcaseStart() {
    _passShowcaseStop();
    var el = document.getElementById('passShowcase');
    if (!el || el.classList.contains('pass-showcase-hidden')) return;
    if (!_passShowcase.built) {
        _passShowcase.items = _passShowcaseBuildItems();
        _passShowcase.built = true;
    }
    if (_passShowcase.items.length < 2) return;
    _passShowcase.timer = setInterval(function() {
        if (_passShowcase.hover || document.hidden) return;
        if (_passUI.activeTab !== 'rewards') return;
        _passShowcase.index++;
        _passShowcasePaint();
    }, _passShowcase.delay);
}

// ==================== 奖励网格渲染 ====================
function _renderPassRewards(data) {
    var grid = document.getElementById('passRewardsGrid');
    if (!grid) return;
    var rewards = buildPassRewards();
    var html = '';
    var claimableLevels = 0;
    var seasonLocked = _isPassSeasonLocked();
    var seasonState = _getPassSeasonState();

    // 赛季未开始 / 已结束：不渲染等级卡片（Dev 全部解禁时不受影响）
    if (seasonLocked) {
        var fmtUTC8 = function(iso) {
            var d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
            var pad = function(n) { return n < 10 ? '0' + n : '' + n; };
            return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate())
                 + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
        };
        if (seasonState === 'ended') {
            // 已结束：保留横条提示样式
            grid.innerHTML = '<div class="pass-season-banner pass-season-banner-ended">' +
                '<i class="fas fa-flag-checkered"></i>' +
                '<div class="pass-season-banner-text">' +
                    '<div class="pass-season-banner-title">当前赛季已经结束</div>' +
                    '<div class="pass-season-banner-desc">通行证等级奖励不可领取，请等待下一赛季开启</div>' +
                '</div>' +
            '</div>';
        } else {
            // 未开始：与等级提速等待期一致的未开启卡片
            var cardDesc = _passDevForceLocked
                ? '通行证已恢复至未开启状态'
                : '赛季通行证还剩 <b>' + _getPassSeasonDaysUntilStart() + '</b> 天开启';
            var cardNote = '赛季开启时间：' + fmtUTC8(PASS_CONFIG.startTime) + ' (UTC+8)，开启后即可查看并领取等级奖励';
            grid.innerHTML = _buildPassLockedCard({
                title: '赛季通行证尚未开启',
                desc: cardDesc,
                note: cardNote
            });
        }
        // 隐藏「全部领取」按钮
        var claimAllBtn = document.getElementById('passBtnClaimAll');
        if (claimAllBtn) {
            claimAllBtn.classList.remove('pass-btn-primary');
            claimAllBtn.classList.add('pass-btn-disabled');
            claimAllBtn.disabled = true;
            claimAllBtn.innerHTML = '<i class="fas fa-gifts"></i> 全部领取';
        }
        // 赛季未开启 / 已结束：同时隐藏右侧物品 3D 展示
        _showPassShowcase(false);
        return;
    }

    // 6 段滚动锚点，每 20 级一组，当前等级所在的组高亮
    for (var i = 0; i < rewards.length; i++) {
        var r = rewards[i];
        var isLocked = r.level > data.level;
        var freeClaimed = !!data.levelRewardClaimed[r.level];
        var premClaimed = !!data.premiumRewardClaimed[r.level];
        var canClaimFree = !isLocked && !seasonLocked && !freeClaimed;
        var canClaimPrem = !isLocked && !seasonLocked && data.isPremium && !premClaimed;
        if (canClaimFree || canClaimPrem) claimableLevels++;
        var cardClass = 'pass-reward-card';
        if (isLocked || seasonLocked) cardClass += ' pass-card-locked';
        else if (canClaimFree || canClaimPrem) cardClass += ' pass-card-claimable';
        else cardClass += ' pass-card-claimed';

        // 底部按钮文案
        var btnText;
        if (canClaimFree || canClaimPrem) {
            btnText = '<i class="fas fa-gift"></i> 领取奖励';
        } else if (freeClaimed && data.isPremium) {
            btnText = '<i class="fas fa-check-double"></i> 已领取';
        } else if (seasonLocked) {
            btnText = '<i class="fas fa-lock"></i> 赛季未开始';
        } else {
            btnText = '<i class="fas fa-lock"></i> 解锁后可领';
        }

        html += `
<div class="${cardClass}" data-level="${r.level}">
    <div class="pass-level-badge">Lv.${r.level}</div>
    <div class="pass-reward-tiers">
        <!-- 免费挡位条目（仅 1 件物品） -->
        <div class="pass-tier pass-tier-free ${freeClaimed ? 'pass-tier-claimed' : ''} ${canClaimFree ? 'pass-tier-claimable' : ''}">
            <div class="pass-tier-head">
                <span class="pass-tier-tag"><i class="fas fa-gift"></i> 免费</span>
                ${freeClaimed
                    ? '<span class="pass-tier-state"><i class="fas fa-check"></i> 已领取</span>'
                    : (canClaimFree
                        ? '<span class="pass-tier-state pass-tier-state-ready">可领取</span>'
                        : (seasonLocked ? '<span class="pass-tier-state"><i class="fas fa-lock"></i> 赛季未开始</span>' : ''))}
            </div>
            <div class="pass-slot pass-slot-clickable ${freeClaimed ? 'pass-slot-claimed' : ''}" data-item-id="${r.freeItem.id}" data-item-qty="${r.freeItem.qty}" title="点击查看物品详情">
                ${_passItemIconHtml(r.freeItem.icon, r.freeItem.color)}
                <div class="pass-slot-name">${_passSeasonItemName(r.freeItem.name)}</div>
                <div class="pass-slot-qty">×${r.freeItem.qty}</div>
                ${isLocked ? '<div class="pass-slot-locked-mask"><i class="fas fa-lock"></i></div>' : ''}
            </div>
        </div>
        <!-- 付费挡位条目（2 件物品 + PRE 硬币，共 3 槽） -->
        <div class="pass-tier pass-tier-premium ${data.isPremium ? '' : 'pass-tier-locked'} ${premClaimed ? 'pass-tier-claimed' : ''} ${canClaimPrem ? 'pass-tier-claimable' : ''}">
            <div class="pass-tier-head">
                <span class="pass-tier-tag"><i class="fas fa-gem"></i> 付费</span>
                ${data.isPremium
                    ? (premClaimed
                        ? '<span class="pass-tier-state"><i class="fas fa-check"></i> 已领取</span>'
                        : (canClaimPrem
                            ? '<span class="pass-tier-state pass-tier-state-ready">可领取</span>'
                            : (seasonLocked ? '<span class="pass-tier-state"><i class="fas fa-lock"></i> 赛季未开始</span>' : '')))
                    : '<span class="pass-tier-state"><i class="fas fa-lock"></i> 需解锁付费通行证</span>'}
            </div>
            ${r.premiumItems.map(function(p) {
                return `
<div class="pass-slot pass-slot-clickable ${premClaimed ? 'pass-slot-claimed' : ''}" data-item-id="${p.id}" data-item-qty="${p.qty}" title="点击查看物品详情">
    ${_passItemIconHtml(p.icon, p.color)}
    <div class="pass-slot-name">${_passSeasonItemName(p.name)}</div>
    <div class="pass-slot-qty">×${p.qty}</div>
    ${(isLocked || !data.isPremium) ? '<div class="pass-slot-locked-mask"><i class="fas ' + (isLocked ? 'fa-lock' : 'fa-gem') + '"></i></div>' : ''}
</div>`;
            }).join('')}
            ${r.premiumPrecoin ? `
            <div class="pass-slot pass-slot-clickable ${premClaimed ? 'pass-slot-claimed' : ''}" data-precoin="1" data-precoin-amount="${r.premiumPrecoin}" title="点击查看 PRE 硬币说明">
                <i class="fas fa-coins" style="color:#ffd93d;"></i>
                <div class="pass-slot-name">PRE 硬币</div>
                <div class="pass-slot-qty">+${r.premiumPrecoin}</div>
                ${(isLocked || !data.isPremium) ? '<div class="pass-slot-locked-mask"><i class="fas ' + (isLocked ? 'fa-lock' : 'fa-gem') + '"></i></div>' : ''}
            </div>` : ''}
        </div>
    </div>
    <button class="pass-btn ${(canClaimFree || canClaimPrem) ? 'pass-btn-primary' : 'pass-btn-disabled'} pass-reward-claim" data-level="${r.level}" ${(canClaimFree || canClaimPrem) ? '' : 'disabled'}>
        ${btnText}
    </button>
</div>`;
    }

    // 120 级之后追加 EX 溢出等级卡片（带竖线分隔）
    html += _buildPassExCardHtml(data);
    grid.innerHTML = html;

    // 「全部领取」按钮状态
    var claimAllBtn = document.getElementById('passBtnClaimAll');
    if (claimAllBtn) {
        if (claimableLevels > 0) {
            claimAllBtn.classList.remove('pass-btn-disabled');
            claimAllBtn.classList.add('pass-btn-primary');
            claimAllBtn.disabled = false;
            claimAllBtn.innerHTML = '<i class="fas fa-gifts"></i> 全部领取 (' + claimableLevels + ')';
        } else {
            claimAllBtn.classList.remove('pass-btn-primary');
            claimAllBtn.classList.add('pass-btn-disabled');
            claimAllBtn.disabled = true;
            claimAllBtn.innerHTML = '<i class="fas fa-gifts"></i> 全部领取';
        }
    }

    // 绑定领取按钮
    grid.querySelectorAll('.pass-reward-claim').forEach(function(btn) {
        btn.addEventListener('click', function() {
            var lv = parseInt(this.getAttribute('data-level'), 10);
            var result = passClaimLevelReward(lv);
            if (result) {
                _animateRewardClaim(btn);
                renderPassUI();
                _showPassClaimResult(result);
            }
        });
    });

    // 绑定 EX 溢出卡片领取按钮（一键领取当前全部可领 EX 等级，结算弹窗在 passClaimExReward 内弹出）
    grid.querySelectorAll('.pass-reward-claim-ex').forEach(function(btn) {
        btn.addEventListener('click', function() {
            if (this.disabled) return;
            if (passClaimExReward()) {
                _animateRewardClaim(btn);
                renderPassUI();
            }
        });
    });

    // 绑定物品槽点击：弹出与仓库一致的物品详情弹窗（仅预览，展示该等级奖励数量）
    grid.querySelectorAll('.pass-slot[data-item-id]').forEach(function(slot) {
        slot.addEventListener('click', function() {
            var itemId = this.getAttribute('data-item-id');
            var qty = parseInt(this.getAttribute('data-item-qty'), 10) || 1;
            if (typeof showWarehouseItemDetail !== 'function') return;
            if (typeof WAREHOUSE_ITEMS === 'undefined' || !WAREHOUSE_ITEMS[itemId]) return;
            showWarehouseItemDetail(itemId, { previewOnly: true, qty: qty });
            var detailModal = document.getElementById('warehouseItemDetailModal');
            if (detailModal) detailModal.style.zIndex = '1000000';
        });
    });

    // 绑定 PRE 硬币槽点击：弹出 PRE 硬币介绍弹窗
    grid.querySelectorAll('.pass-slot[data-precoin]').forEach(function(slot) {
        slot.addEventListener('click', function() {
            var amount = parseInt(this.getAttribute('data-precoin-amount'), 10) || 40;
            if (typeof window.showPrecoinDescription === 'function') {
                window.showPrecoinDescription(amount, 'pass');
            }
        });
    });

    // 右侧 3D 物品展示：赛季进行中显示并轮换当前物品
    _showPassShowcase(true);
    _passShowcasePaint();
}

// 自动滚动奖励网格：让当前通行证等级卡片成为首个可见卡片
// smooth = true  → 点击「赛季通行证」Tab 时平滑滚动
// smooth = false → 进入通行证时瞬时定位（避免与入场动画叠加产生晃动感）
function _scrollPassRewardsToCurrentLevel(smooth) {
    if (_passUI.activeTab !== 'rewards') return;
    var grid = document.getElementById('passRewardsGrid');
    if (!grid) return;
    var data = getPassData();
    // EX 溢出阶段（已满级且已溢出至少 1 级）：定位到 120 级后的 EX 卡片
    var card = null;
    if (data.level >= PASS_CONFIG.levelCap && Math.floor((data.expOverflow || 0) / PASS_CONFIG.expPerLevel) > 0) {
        card = grid.querySelector('.pass-reward-card-ex');
    }
    if (!card) {
        // 等级收敛到已渲染的卡片范围（1~levelCap）：0 级 → 首张卡，满级未溢出 → 末张卡（120 级）
        var lv = Math.max(1, Math.min(PASS_CONFIG.levelCap, data.level || 0));
        card = grid.querySelector('.pass-reward-card[data-level="' + lv + '"]');
    }
    if (!card) return; // 赛季未开始 / 已结束等无等级卡片的场景
    // 用 offsetLeft 链取卡片相对网格内容的布局位置（不受入场动画 transform 影响）
    var left = 0, el = card;
    while (el && el !== grid) { left += el.offsetLeft; el = el.offsetParent; }
    // 保留网格左内边距的呼吸感，并收敛到可滚动范围内
    var maxScroll = Math.max(0, grid.scrollWidth - grid.clientWidth);
    var target = Math.max(0, Math.min(left - 8, maxScroll));
    if (smooth && typeof grid.scrollTo === 'function') {
        grid.scrollTo({ left: target, behavior: 'smooth' });
    } else {
        grid.scrollLeft = target;
    }
}

// 领取动效（仅保留 GSAP 按钮缩放，已移除烟花粒子效果以避免卡顿）
function _animateRewardClaim(btn) {
    try {
        if (typeof gsap !== 'undefined') {
            gsap.fromTo(btn, { scale: 1 }, { scale: 1.15, duration: 0.12, yoyo: true, repeat: 1, ease: 'power2.out' });
        }
    } catch(e) {}
}

// ==================== 任务列表渲染 ====================
function _renderPassTasks(data) {
    var list = document.getElementById('passTasksList');
    if (!list) return;

    var sub = _passUI.activeSubTab;
    var seasonLocked = _isPassSeasonLocked();
    var seasonState = _getPassSeasonState();

    // 刷新倒计时标签：仅赛季进行中显示（赛季锁定时与下方横条提示重复，隐藏）
    var refreshHintEl = document.getElementById('passRefreshHint');
    var hintText = document.getElementById('passRefreshHintText');
    if (refreshHintEl) refreshHintEl.style.display = seasonLocked ? 'none' : '';
    if (hintText && !seasonLocked) {
        if (sub === 'daily') {
            // 日常按 UTC+8 每日凌晨 4 点刷新（与 refreshDailyTasks 的刷新键一致）
            var dNow8 = Date.now() + 8 * 3600 * 1000;
            var d8 = new Date(dNow8);
            var nextDaily = Date.UTC(d8.getUTCFullYear(), d8.getUTCMonth(), d8.getUTCDate(), 4, 0, 0);
            if (nextDaily <= dNow8) nextDaily += 24 * 3600 * 1000;
            var dcd = _fmtSeasonCountdown(nextDaily - dNow8);
            hintText.textContent = '下次日常刷新将在 ' + dcd.days + ' 天 ' + dcd.hours + ' 时 ' + dcd.minutes + ' 分后';
        } else {
            // 周常按 UTC+8 每周一凌晨 4 点刷新，计算距下一个刷新点的精确时长
            var wNow8 = Date.now() + 8 * 3600 * 1000;
            var w8 = new Date(wNow8);
            var wd = w8.getUTCDay(); // 0=周日
            var addDays;
            if (wd === 1) {
                var mon4 = Date.UTC(w8.getUTCFullYear(), w8.getUTCMonth(), w8.getUTCDate(), 4, 0, 0);
                addDays = (wNow8 < mon4) ? 0 : 7;
            } else {
                addDays = (8 - wd) % 7;
            }
            var nextWeekly = Date.UTC(w8.getUTCFullYear(), w8.getUTCMonth(), w8.getUTCDate() + addDays, 4, 0, 0);
            var wcd = _fmtSeasonCountdown(nextWeekly - wNow8);
            hintText.textContent = '下次周常刷新将在 ' + wcd.days + ' 天 ' + wcd.hours + ' 时 ' + wcd.minutes + ' 分后';
        }
    }

    // 赛季未开始 / 已结束：不渲染任务列表（Dev 全部解禁时不受影响）
    if (seasonLocked) {
        if (seasonState === 'ended') {
            // 已结束：保留横条提示样式
            list.innerHTML = '<div class="pass-season-banner pass-season-banner-ended">' +
                '<i class="fas fa-flag-checkered"></i>' +
                '<div class="pass-season-banner-text">' +
                    '<div class="pass-season-banner-title">当前赛季已经结束</div>' +
                    '<div class="pass-season-banner-desc">通行证任务已不可完成，请等待下一赛季开启</div>' +
                '</div>' +
            '</div>';
        } else {
            // 未开始：与等级提速等待期一致的未开启卡片
            var taskCardDesc = _passDevForceLocked
                ? '通行证已恢复至未开启状态'
                : '通行证任务还剩 <b>' + _getPassSeasonDaysUntilStart() + '</b> 天开启';
            list.innerHTML = _buildPassLockedCard({
                title: '通行证任务尚未开启',
                desc: taskCardDesc,
                note: '赛季开启后，日常 / 周常 / 赛季任务将同步开放'
            });
        }
        // Tab 红点：锁定时不显示
        var dotEl = document.getElementById('passTaskDot');
        if (dotEl) dotEl.style.display = 'none';
        return;
    }

    var pool, arr;
    if (sub === 'daily') { pool = PASS_DAILY_TASK_POOL; arr = data.dailyTasks; }
    else { sub = 'weekly'; pool = PASS_WEEKLY_TASK_POOL; arr = data.weeklyTasks; }

    // 确保 pool 顺序：按已完成/未完成
    var html = '';
    var unclaimedCount = 0;
    pool.forEach(function(def) {
        var entry = null;
        for (var i = 0; i < arr.length; i++) { if (arr[i].id === def.id) { entry = arr[i]; break; } }
        if (!entry) entry = { progress: 0, claimed: false };
        var complete = (entry.progress || 0) >= def.target;
        if (complete && !entry.claimed) unclaimedCount++;
        var percent = Math.min(100, Math.floor(((entry.progress || 0) / def.target) * 100));
        var cls = 'pass-task-item';
        if (seasonLocked) cls += ' pass-task-locked';
        else if (entry.claimed) cls += ' pass-task-done';
        else if (complete) cls += ' pass-task-ready';

        var taskBtnCls = (seasonLocked || entry.claimed || !complete) ? 'pass-btn-disabled' : 'pass-btn-primary';
        var taskLockText = seasonState === 'ended' ? '赛季已结束' : '赛季未开始';
        var taskBtnText = seasonLocked
            ? '<i class="fas fa-lock"></i> ' + taskLockText
            : entry.claimed ? '<i class="fas fa-check"></i> 已领取'
            : (complete ? '<i class="fas fa-bolt"></i> 领取经验' : '进行中');
        var taskBtnDisabled = (seasonLocked || entry.claimed || !complete) ? 'disabled' : '';

        html += `
<div class="${cls}">
    <div class="pass-task-title">
        <i class="fas fa-circle-check"></i>
        <div class="pass-task-name">${def.title}</div>
        <div class="pass-task-exp-tag">+${def.exp} <i class="fas fa-bolt"></i></div>
    </div>
    <div class="pass-task-desc">${def.desc}</div>
    <div class="pass-task-bar-wrap">
        <div class="pass-task-bar">
            <div class="pass-task-bar-fill" style="width:${percent}%;"></div>
        </div>
        <div class="pass-task-bar-text">${Math.min(entry.progress || 0, def.target)} / ${def.target}</div>
    </div>
    <button class="pass-btn ${taskBtnCls} pass-task-claim" data-task-type="${sub}" data-task-id="${def.id}" ${taskBtnDisabled}>
        ${taskBtnText}
    </button>
</div>
`;
    });
    list.innerHTML = html;

    // Tab 红点
    document.getElementById('passTaskDot').style.display = (unclaimedCount > 0 && !seasonLocked) ? 'inline-block' : 'none';

    // 绑定领取
    list.querySelectorAll('.pass-task-claim').forEach(function(btn) {
        btn.addEventListener('click', function() {
            var type = this.getAttribute('data-task-type');
            var id = this.getAttribute('data-task-id');
            if (passClaimTask(type, id)) {
                renderPassUI();
            }
        });
    });
}

// ==================== 赛季任务渲染（常驻 15 / 限时 12） ====================
function _passSeasonTaskCardHtml(def, entry, claimClass, extraAttrs) {
    entry = entry || { progress: 0, claimed: false };
    var complete = (entry.progress || 0) >= def.target;
    var percent = Math.min(100, Math.floor(((entry.progress || 0) / def.target) * 100));
    var cls = 'pass-task-item';
    if (entry.claimed) cls += ' pass-task-done';
    else if (complete) cls += ' pass-task-ready';

    var btnCls = (entry.claimed || !complete) ? 'pass-btn-disabled' : 'pass-btn-primary';
    var btnText = entry.claimed
        ? '<i class="fas fa-check"></i> 已领取'
        : (complete ? '<i class="fas fa-bolt"></i> 领取经验' : '进行中');
    var btnDisabled = (entry.claimed || !complete) ? 'disabled' : '';

    return `
<div class="${cls}">
    <div class="pass-task-title">
        <i class="fas fa-circle-check"></i>
        <div class="pass-task-name">${def.title}</div>
        <div class="pass-task-exp-tag">+${def.exp} <i class="fas fa-bolt"></i></div>
    </div>
    <div class="pass-task-desc">${def.desc}</div>
    <div class="pass-task-bar-wrap">
        <div class="pass-task-bar">
            <div class="pass-task-bar-fill" style="width:${percent}%;"></div>
        </div>
        <div class="pass-task-bar-text">${Math.min(entry.progress || 0, def.target)} / ${def.target}</div>
    </div>
    <button class="pass-btn ${btnCls} ${claimClass}" ${extraAttrs || ''} ${btnDisabled}>
        ${btnText}
    </button>
</div>
`;
}

function _renderPassSeasonTasks(data) {
    var list = document.getElementById('passSeasonTasksList');
    if (!list) return;
    data = data || getPassData();

    var seasonLocked = _isPassSeasonLocked();
    var seasonState = _getPassSeasonState();
    if (seasonLocked) {
        if (seasonState === 'ended') {
            list.innerHTML = '<div class="pass-season-banner pass-season-banner-ended">' +
                '<i class="fas fa-flag-checkered"></i>' +
                '<div class="pass-season-banner-text">' +
                    '<div class="pass-season-banner-title">当前赛季已经结束</div>' +
                    '<div class="pass-season-banner-desc">赛季任务已不可完成，请等待下一赛季开启</div>' +
                '</div>' +
            '</div>';
        } else {
            var desc = _passDevForceLocked
                ? '通行证已恢复至未开启状态'
                : '赛季任务还剩 <b>' + _getPassSeasonDaysUntilStart() + '</b> 天开启';
            list.innerHTML = _buildPassLockedCard({
                title: '赛季任务尚未开启',
                desc: desc,
                note: '赛季开启后，常驻任务与限时任务将同步开放'
            });
        }
        return;
    }

    if (_passUI.activeSeasonSub === 'limited') {
        _renderPassLimitedTasks(list, data);
        return;
    }

    data = ensureSeasonTasks(data);
    var html = '';
    buildSeasonTasks().forEach(function(def) {
        var entry = null;
        for (var i = 0; i < (data.seasonTasks || []).length; i++) {
            if (data.seasonTasks[i].id === def.id) { entry = data.seasonTasks[i]; break; }
        }
        html += _passSeasonTaskCardHtml(def, entry, 'pass-season-task-claim', 'data-task-id="' + def.id + '"');
    });
    list.innerHTML = html;

    list.querySelectorAll('.pass-season-task-claim').forEach(function(btn) {
        btn.addEventListener('click', function() {
            var id = this.getAttribute('data-task-id');
            if (passClaimTask('season', id)) renderPassUI();
        });
    });
}

// 限时任务视图：按阶段分类上下排列；未开放阶段仅展示开放时间，不泄露任务内容
function _renderPassLimitedTasks(list, data) {
    data = ensureLimitedTasks(data);
    var nextPhase = _getPassLimitedNextPhase();
    var html = '';

    if (!nextPhase) {
        html += '<div class="pass-limited-note pass-limited-note-open">' +
            '<i class="fas fa-circle-check"></i> 限时任务已全部开放（共 ' + PASS_LIMITED_TASKS.length + ' 个）' +
        '</div>';
    } else {
        var leftMs = Math.max(0, new Date(nextPhase.unlock).getTime() - Date.now());
        var cd = _fmtSeasonCountdown(leftMs);
        html += '<div class="pass-limited-note">' +
            '<i class="fas fa-hourglass-half"></i> 下一次限时任务将在 <b>' + _fmtPassUTC8(nextPhase.unlock) + '</b>（UTC+8）追加 · 还有 ' +
            cd.days + ' 天 ' + cd.hours + ' 时 ' + cd.minutes + ' 分' +
        '</div>';
    }

    PASS_LIMITED_PHASES.forEach(function(phase) {
        var open = _isPassLimitedPhaseOpen(phase.id);
        var tasks = PASS_LIMITED_TASKS.filter(function(t) { return t.phase === phase.id; });

        html += '<div class="pass-limited-phase">';
        html += '<div class="pass-limited-phase-head">' +
            '<div class="pass-limited-phase-title"><i class="fas fa-layer-group"></i> ' + phase.name + '</div>' +
            '<div class="pass-limited-phase-sub">' + tasks.length + ' 个任务</div>' +
            (open
                ? '<span class="pass-limited-phase-state open"><i class="fas fa-circle-check"></i> 已开放</span>'
                : '<span class="pass-limited-phase-state locked"><i class="fas fa-lock"></i> ' + _fmtPassUTC8(phase.unlock) + ' 开放</span>') +
        '</div>';

        if (open) {
            html += '<div class="pass-limited-phase-grid">';
            tasks.forEach(function(def) {
                var entry = null;
                for (var i = 0; i < (data.limitedTasks || []).length; i++) {
                    if (data.limitedTasks[i].id === def.id) { entry = data.limitedTasks[i]; break; }
                }
                html += _passSeasonTaskCardHtml(def, entry, 'pass-limited-task-claim', 'data-task-id="' + def.id + '"');
            });
            html += '</div>';
        } else {
            html += '<div class="pass-limited-lock">' +
                '<div class="pass-limited-lock-icon"><i class="fas fa-lock"></i></div>' +
                '<div class="pass-limited-lock-info">' +
                    '<div class="pass-limited-lock-title">' + phase.name + '限时任务尚未开放</div>' +
                    '<div class="pass-limited-lock-desc">该阶段 ' + tasks.length + ' 个任务将于 <b>' + _fmtPassUTC8(phase.unlock) + '</b>（UTC+8）追加，开放后可查看并完成</div>' +
                '</div>' +
            '</div>';
        }
        html += '</div>';
    });

    list.innerHTML = html;

    list.querySelectorAll('.pass-limited-task-claim').forEach(function(btn) {
        btn.addEventListener('click', function() {
            var id = this.getAttribute('data-task-id');
            if (passClaimLimitedTask(id)) renderPassUI();
        });
    });
}

// ==================== 每周事项渲染 ====================
function _renderPassWeekly12Tasks(data) {
    var list = document.getElementById('passWeekly12TasksList');
    // 倒计时标签已移入顶部 Tab 栏（随「每周事项」标签滑出）
    var countdownTab = document.getElementById('passWeekly12CountdownTab');
    if (!list) return;

    var seasonLocked = _isPassSeasonLocked();
    var seasonState = _getPassSeasonState();
    var week = _passUI.activeWeek12;
    var openWeeks = _getPassWeekly12OpenWeeks();

    // Tab 栏内倒计时：仅在每周事项页且赛季进行中展示
    if (countdownTab) {
        if (seasonLocked) {
            countdownTab.innerHTML = '';
            countdownTab.style.display = 'none';
        } else {
            if (_isWeekly12DevUnlocked()) {
                // Dev 解禁态：8 周全部开放，无真实刷新倒计时
                countdownTab.innerHTML = '<div class="pass-weekly12-countdown"><i class="fas fa-code"></i> 开发者调试：8 周每周事项已全部开放</div>';
            } else if (openWeeks >= PASS_WEEKLY12_TOTAL_WEEKS) {
                // 8 周已按真实时间全部开放
                countdownTab.innerHTML = '<div class="pass-weekly12-countdown"><i class="fas fa-circle-check"></i> 8 周每周事项已全部开放</div>';
            } else {
                // 倒计时与周次开放判定同源：归零之时即新周按钮出现之时
                var nextOpen = _getPassWeekly12NextOpenTime();
                var wcd = (nextOpen === null) ? { days: 0, hours: 0, minutes: 0 } : _fmtSeasonCountdown(nextOpen - Date.now());
                countdownTab.innerHTML = '<div class="pass-weekly12-countdown"><i class="fas fa-hourglass-half"></i> 下次扩充将在 ' + wcd.days + ' 天 ' + wcd.hours + ' 时 ' + wcd.minutes + ' 分后</div>';
            }
            countdownTab.style.display = (_passUI.activeTab === 'weekly12') ? 'inline-flex' : 'none';
        }
    }

    // 赛季未开始 / 已结束：已结束展示横条，未开始展示与等级提速一致的未开启卡片
    if (seasonLocked) {
        if (seasonState === 'ended') {
            list.innerHTML = '<div class="pass-season-banner pass-season-banner-ended">' +
                '<i class="fas fa-flag-checkered"></i>' +
                '<div class="pass-season-banner-text">' +
                    '<div class="pass-season-banner-title">当前赛季已经结束</div>' +
                    '<div class="pass-season-banner-desc">通行证任务已不可完成，请等待下一赛季开启</div>' +
                '</div>' +
            '</div>';
        } else {
            var wk12CardDesc = _passDevForceLocked
                ? '通行证已恢复至未开启状态'
                : '每周事项还剩 <b>' + _getPassSeasonDaysUntilStart() + '</b> 天开启';
            list.innerHTML = _buildPassLockedCard({
                title: '每周事项尚未开启',
                desc: wk12CardDesc,
                note: '赛季开启后第一周事项立即可做，此后每 7 天开放一个新周次，共 8 周'
            });
        }
        document.getElementById('passWeekly12Dot').style.display = 'none';
        return;
    }

    var wd = _getWeekly12WeekData(data, week);
    var pool = wd.pool;
    var arr = wd.arr;

    var html = '';
    var unclaimedCount = 0;
    pool.forEach(function(def, idx) {
        var entry = arr[idx] || { progress: 0, claimed: false };
        var complete = (entry.progress || 0) >= def.target;
        if (complete && !entry.claimed) unclaimedCount++;
        var percent = Math.min(100, Math.floor(((entry.progress || 0) / def.target) * 100));
        var cls = 'pass-task-item';
        if (entry.claimed) cls += ' pass-task-done';
        else if (complete) cls += ' pass-task-ready';

        var taskBtnCls = (entry.claimed || !complete) ? 'pass-btn-disabled' : 'pass-btn-primary';
        var taskBtnText = entry.claimed
            ? '<i class="fas fa-check"></i> 已领取'
            : (complete ? '<i class="fas fa-bolt"></i> 领取经验' : '进行中');
        var taskBtnDisabled = (entry.claimed || !complete) ? 'disabled' : '';

        html += `
<div class="${cls}">
    <div class="pass-task-title">
        <i class="fas fa-circle-check"></i>
        <div class="pass-task-name">${def.title}</div>
        <div class="pass-task-exp-tag">+${def.exp} <i class="fas fa-bolt"></i></div>
    </div>
    <div class="pass-task-desc">${def.desc}</div>
    <div class="pass-task-bar-wrap">
        <div class="pass-task-bar">
            <div class="pass-task-bar-fill" style="width:${percent}%;"></div>
        </div>
        <div class="pass-task-bar-text">${Math.min(entry.progress || 0, def.target)} / ${def.target}</div>
    </div>
    <button class="pass-btn ${taskBtnCls} pass-weekly12-task-claim" data-week="${week}" data-task-id="${def.id}" ${taskBtnDisabled}>
        ${taskBtnText}
    </button>
</div>
`;
    });
    list.innerHTML = html;

    // Tab 红点
    document.getElementById('passWeekly12Dot').style.display = (unclaimedCount > 0 && !seasonLocked) ? 'inline-block' : 'none';

    // 绑定领取
    list.querySelectorAll('.pass-weekly12-task-claim').forEach(function(btn) {
        btn.addEventListener('click', function() {
            var w = parseInt(this.getAttribute('data-week'), 10);
            var id = this.getAttribute('data-task-id');
            if (passClaimWeekly12Task(w, id)) {
                renderPassUI();
            }
        });
    });
}

// ==================== 等级提速渲染 ====================
function _renderPassBoostTasks() {
    var list = document.getElementById('passBoostTasksList');
    var header = document.getElementById('passBoostHeader');
    if (!list) return;

    var state = _getPassBoostState();

    // 防御：条目已隐藏时退回奖励页
    if (state === 'hidden') {
        _switchPassTab('rewards');
        return;
    }

    if (header) header.innerHTML = '';

    // 等待期（倒数第二周）：不开启，仅提示还剩 X 天开启
    if (state === 'wait') {
        var days = _getPassBoostDaysUntilOpen();
        list.innerHTML =
            '<div class="pass-boost-wait">' +
                '<div class="pass-boost-wait-icon"><i class="fas fa-hourglass-half"></i></div>' +
                '<div class="pass-boost-wait-title">等级提速尚未开启</div>' +
                '<div class="pass-boost-wait-desc">等级提速任务还剩 <b>' + days + '</b> 天开启</div>' +
                '<div class="pass-boost-wait-note">进入赛季最后一周后自动开启，完成 15 个提速任务可获得 150 通行证经验（15 级）</div>' +
            '</div>';
        var bdot = document.getElementById('passBoostDot');
        if (bdot) bdot.style.display = 'none';
        return;
    }

    // 已启用（最后一周）：渲染 15 个提速任务
    var data = getPassData();
    data = ensureBoostTasks(data);
    var html = '';
    var unclaimedCount = 0;
    PASS_BOOST_TASK_POOL.forEach(function(def, idx) {
        var entry = data.boostTasks[idx] || { progress: 0, claimed: false };
        var complete = (entry.progress || 0) >= def.target;
        if (complete && !entry.claimed) unclaimedCount++;
        var percent = Math.min(100, Math.floor(((entry.progress || 0) / def.target) * 100));
        var cls = 'pass-task-item';
        if (entry.claimed) cls += ' pass-task-done';
        else if (complete) cls += ' pass-task-ready';

        var btnCls = (entry.claimed || !complete) ? 'pass-btn-disabled' : 'pass-btn-primary';
        var btnText = entry.claimed
            ? '<i class="fas fa-check"></i> 已领取'
            : (complete ? '<i class="fas fa-bolt"></i> 领取经验' : '进行中');
        var btnDisabled = (entry.claimed || !complete) ? 'disabled' : '';

        html += `
<div class="${cls}">
    <div class="pass-task-title">
        <i class="fas fa-circle-check"></i>
        <div class="pass-task-name">${def.title}</div>
        <div class="pass-task-exp-tag">+${def.exp} <i class="fas fa-bolt"></i></div>
    </div>
    <div class="pass-task-desc">${def.desc}</div>
    <div class="pass-task-bar-wrap">
        <div class="pass-task-bar">
            <div class="pass-task-bar-fill" style="width:${percent}%;"></div>
        </div>
        <div class="pass-task-bar-text">${Math.min(entry.progress || 0, def.target)} / ${def.target}</div>
    </div>
    <button class="pass-btn ${btnCls} pass-boost-task-claim" data-task-id="${def.id}" ${btnDisabled}>
        ${btnText}
    </button>
</div>
`;
    });
    list.innerHTML = html;

    var dot = document.getElementById('passBoostDot');
    if (dot) dot.style.display = unclaimedCount > 0 ? 'inline-block' : 'none';

    // 绑定领取
    list.querySelectorAll('.pass-boost-task-claim').forEach(function(btn) {
        btn.addEventListener('click', function() {
            var id = this.getAttribute('data-task-id');
            if (passClaimBoostTask(id)) {
                renderPassUI();
            }
        });
    });
}

// ==================== 赛季完成度视图 ====================
// 左侧总进度圆环 + 右侧四项分维度完成度（等级 / 任务 / 每周事项 / 阶段奖励），
// 各条目通过金色连接线（水平主干 + 纵向总线 + 分支线）与总进度圆环相连

// 完成度圆环统一使用金色渐变（不再随赛季主题色变化）
var _PASS_RING_GOLD_STOPS =
    '<stop offset="0%" stop-color="#ffe9a8"/><stop offset="45%" stop-color="#f7c948"/><stop offset="100%" stop-color="#d9a326"/>';

// 百分比安全处理：非法值归零，并限制在 0 ~ 100 之间
function _passClampPct(v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    return Math.max(0, Math.min(100, Math.round(v)));
}

// 计算某组任务的累计进度比：按任务 id 匹配定义，sum(min(progress, target)) / sum(target)
// 返回 { ratio 进度比, done 已累计进度, total 目标总和, finished 进度达标任务数, count 任务数 }
function _passProgressRatioOf(pool, arr) {
    var done = 0, total = 0, finished = 0, count = 0;
    (arr || []).forEach(function(entry) {
        var def = null;
        for (var i = 0; i < pool.length; i++) {
            if (pool[i].id === entry.id) { def = pool[i]; break; }
        }
        if (!def) return;
        total += def.target;
        var p = Math.min(def.target, entry.progress || 0);
        done += p;
        count++;
        if (p >= def.target) finished++;
    });
    return { ratio: total > 0 ? done / total : 0, done: done, total: total, finished: finished, count: count };
}

// 单个完成度条目 HTML（连接线由 .pp-item::before 绘制，不占用布局空间）
function _passProgressItemHTML(icon, color, title, detail, pct) {
    return '<div class="pp-item">' +
        '<div class="pp-item-icon" style="color:' + color + ';border-color:' + color + '40;background:' + color + '1a;"><i class="' + icon + '"></i></div>' +
        '<div class="pp-item-info">' +
            '<div class="pp-item-title">' + title + '</div>' +
            '<div class="pp-item-detail">' + detail + '</div>' +
            '<div class="pp-item-bar"><div class="pp-item-bar-fill" style="width:' + pct + '%;"></div></div>' +
        '</div>' +
        '<div class="pp-item-pct">' + pct + '<i>%</i></div>' +
    '</div>';
}

// 禁用态完成度条目（灰色图标、0%、无进度条填充，用于等级提速未开启时）
function _passProgressDisabledItemHTML(icon, title, detail) {
    return '<div class="pp-item pp-item-disabled">' +
        '<div class="pp-item-icon" style="color:rgba(255,255,255,0.35);border-color:rgba(255,255,255,0.15);background:rgba(255,255,255,0.03);"><i class="' + icon + '"></i></div>' +
        '<div class="pp-item-info">' +
            '<div class="pp-item-title">' + title + '</div>' +
            '<div class="pp-item-detail">' + detail + '</div>' +
            '<div class="pp-item-bar"><div class="pp-item-bar-fill" style="width:0%;"></div></div>' +
        '</div>' +
        '<div class="pp-item-pct pp-item-pct-disabled">0<i>%</i></div>' +
    '</div>';
}

// 构建赛季完成度统计数据（返回各维度 + 总进度 + 是否计入总进度）
// 供通行证视图和赛季切换弹窗共用
// dataOverride：历史赛季归档存档（传入时按该赛季数据计算，且视为全周次开放 / 已结束）
// opts.seasonId：指定统计所属赛季（历史赛季按当时的阶段奖励节点计算）
// opts.frozen：直接使用归档时冻结的完成度快照（保证历史赛季展示不随后续规则变化）
function _passBuildProgressStats(dataOverride, opts) {
    opts = opts || {};
    if (opts.frozen && opts.frozen.dims && opts.frozen.dims.length) {
        var frozenPct = Math.max(0, Math.min(100, opts.frozen.overallPct || 0));
        return {
            overall: frozenPct / 100,
            overallPct: frozenPct,
            boostActive: true,
            frozen: true,
            dims: opts.frozen.dims.map(function(d) {
                return {
                    icon: d.icon || 'fas fa-list-check',
                    color: d.color || '#6fe3ff',
                    title: d.title,
                    detail: d.detail,
                    pct: d.pct || 0,
                    ratio: (d.pct || 0) / 100,
                    disabled: !!d.disabled
                };
            })
        };
    }
    var isArchived = !!dataOverride;
    var seasonId = opts.seasonId || (dataOverride && dataOverride.seasonId) || PASS_CONFIG.seasonId;
    var legacySeason = isArchived && seasonId < 2;   // 第一赛季阶段奖励为单一档位、按等级记录
    var data = dataOverride || getPassData();
    if (!isArchived) {
        ensureSeasonTasks(data);
        ensureWeekly12Tasks(data);
    }

    // 1) 通行证等级总进度
    var cap = PASS_CONFIG.levelCap;
    var expPer = PASS_CONFIG.expPerLevel;
    var levelRatio = Math.min(1, (data.level * expPer + (data.level >= cap ? 0 : (data.exp || 0))) / (cap * expPer));
    var levelPct = Math.floor(levelRatio * 100);
    var levelDetail = Math.min(data.level, cap) + ' / ' + cap + ' 级';
    if (data.level >= cap) levelDetail += ' · 已达满级';

    // 2) 通行证任务总进度（日常 + 周常）
    if (!isArchived) {
        data = refreshDailyTasks(data);
        data = refreshWeeklyTasks(data);
    }
    var dR = _passProgressRatioOf(PASS_DAILY_TASK_POOL, data.dailyTasks);
    var wR = _passProgressRatioOf(PASS_WEEKLY_TASK_POOL, data.weeklyTasks);
    var taskRatio = (dR.total + wR.total) > 0 ? (dR.done + wR.done) / (dR.total + wR.total) : 0;
    var taskPct = Math.floor(taskRatio * 100);
    var taskDetail = '日常 ' + dR.finished + ' / ' + dR.count + ' · 周常 ' + wR.finished + ' / ' + wR.count;

    // 2.1) 赛季任务总进度（第二赛季起拆分：常驻 15 + 当前已开放限时）
    // 第一赛季不拆分：通行证任务总进度仅统计当时的赛季任务，且不显示该新维度
    var splitSeasonTasks = seasonId >= 2;
    var sR = _passProgressRatioOf(buildSeasonTasks(), data.seasonTasks);
    var seasonTaskRatio = sR.ratio;
    var seasonTaskPct = Math.floor(seasonTaskRatio * 100);
    var seasonTaskDetail = '已完成 ' + sR.finished + ' / ' + sR.count + ' 个赛季任务';
    if (splitSeasonTasks) {
        if (!isArchived) ensureLimitedTasks(data);
        var limitedPool = isArchived ? buildLimitedTasks() : getPassLimitedVisibleTasks();
        var lR = _passProgressRatioOf(limitedPool, data.limitedTasks);
        var stDone = sR.done + lR.done, stTotal = sR.total + lR.total;
        seasonTaskRatio = stTotal > 0 ? stDone / stTotal : 0;
        seasonTaskPct = Math.floor(seasonTaskRatio * 100);
        seasonTaskDetail = '常驻 ' + sR.finished + ' / ' + sR.count + ' · 限时 ' + lR.finished + ' / ' + limitedPool.length;
    } else {
        taskRatio = sR.ratio;
        taskPct = Math.floor(taskRatio * 100);
        taskDetail = '已完成 ' + sR.finished + ' / ' + sR.count + ' 个赛季任务';
    }

    // 3) 每周事项八周总进度（历史赛季存档视为全部周次已开放）
    var openWeeks = isArchived ? PASS_WEEKLY12_TOTAL_WEEKS : _getPassWeekly12OpenWeeks();
    var w12Done = 0, w12Total = 0, w12Finished = 0, w12Count = 0;
    for (var wk = 1; wk <= openWeeks; wk++) {
        var r = _passProgressRatioOf(PASS_WEEKLY12_TASK_POOLS[wk - 1] || [], (data.weekly12Tasks && data.weekly12Tasks[wk]) || []);
        w12Done += r.done; w12Total += r.total; w12Finished += r.finished; w12Count += r.count;
    }
    var w12Ratio = w12Total > 0 ? w12Done / w12Total : 0;
    var w12Pct = Math.floor(w12Ratio * 100);
    var w12Detail = '已开放 ' + openWeeks + ' / ' + PASS_WEEKLY12_TOTAL_WEEKS + ' 周 · 已完成 ' + w12Finished + ' / ' + w12Count + ' ';

    // 4) 阶段奖励领取完成度（免费 / 付费双档位，按节点唯一键统计；历史赛季沿用当时的节点）
    var claimedMap = data.phaseRewardsClaimed || {};
    var phaseNodes = legacySeason ? PASS_PHASE_REWARDS_S1 : PASS_PHASE_REWARDS;
    var phaseClaimed = 0;
    phaseNodes.forEach(function(n) {
        // 兼容第一赛季旧存档：阶段奖励以「等级」为键，无档位前缀
        if (claimedMap[_passPhaseKey(n)] || claimedMap[n.level]) phaseClaimed++;
    });
    var phaseRatio = phaseNodes.length ? phaseClaimed / phaseNodes.length : 0;
    var phasePct = Math.floor(phaseRatio * 100);
    var phaseDetail = '已领取 ' + phaseClaimed + ' / ' + phaseNodes.length + ' 个阶段奖励';
    if (!isArchived && !_isPassPhaseUnlocked()) phaseDetail += ' · 付费档位购买通行证后解锁';

    // 5) 等级提速完成度
    // 修复：赛季结束（提速条目下线）后，已完成的提速任务仍按真实完成度展示并计入总进度，
    // 不再因为提速关闭而显示为 0%
    if (!isArchived) ensureBoostTasks(data);
    var boostActive = !isArchived && _getPassBoostState() === 'active';
    var boostHasRecord = (data.boostTasks || []).some(function(t) {
        return (t && ((t.progress || 0) > 0 || t.claimed));
    });
    var boostIncluded = boostActive || boostHasRecord;
    var boostRatio = 0, boostPct = 0, boostDetail = '';
    if (boostIncluded) {
        var bR = _passProgressRatioOf(PASS_BOOST_TASK_POOL, data.boostTasks);
        boostRatio = bR.ratio;
        boostPct = Math.floor(boostRatio * 100);
        boostDetail = '已完成 ' + bR.finished + ' / ' + bR.count + ' 个提速任务';
        if (!boostActive) boostDetail += ' · 提速已结束，保留完成记录';
    } else {
        boostDetail = '等级提速暂未开启，当前不计入总进度';
    }

    // 总进度：已计入维度的平均值
    // 当前赛季不再显示「通行证任务总进度」（日常 / 周常完成度）；
    // 历史赛季归档保留原有维度与展示逻辑，不受本次调整影响
    var dims = [
        { icon: 'fas fa-level-up-alt', color: '#6fe3ff', title: '通行证等级总进度', detail: levelDetail, pct: levelPct, ratio: levelRatio }
    ];
    if (isArchived) {
        dims.push({ icon: 'fas fa-list-check', color: '#3f9bff', title: '通行证任务总进度', detail: taskDetail, pct: taskPct, ratio: taskRatio });
    }
    dims.push(
        { icon: 'fas fa-calendar-check', color: '#4a9eff', title: '每周事项八周总进度', detail: w12Detail, pct: w12Pct, ratio: w12Ratio },
        { icon: 'fas fa-gift', color: '#f59e0b', title: '阶段奖励领取完成度', detail: phaseDetail, pct: phasePct, ratio: phaseRatio }
    );
    // 第二赛季起：赛季任务总进度
    if (splitSeasonTasks) {
        dims.push({ icon: 'fas fa-mountain', color: '#8b5cf6', title: '赛季任务总进度', detail: seasonTaskDetail, pct: seasonTaskPct, ratio: seasonTaskRatio });
    }
    dims.push(boostIncluded
        ? { icon: 'fas fa-gauge-high', color: '#10b981', title: '等级提速完成度',      detail: boostDetail, pct: boostPct, ratio: boostRatio, disabled: false }
        : { icon: 'fas fa-gauge-high', color: '#10b981', title: '等级提速完成度',      detail: boostDetail, pct: 0,         ratio: 0,         disabled: true });

    var includedSum = 0, includedCount = 0;
    dims.forEach(function(d) {
        if (d.disabled) return;
        includedSum += d.ratio;
        includedCount++;
    });
    var overall = includedCount > 0 ? includedSum / includedCount : 0;
    var overallPct = Math.round(overall * 100);

    return {
        overall: overall,
        overallPct: overallPct,
        boostActive: boostIncluded,
        dims: dims
    };
}

// 定位赛季完成度连接线：主干横线与左侧圆环垂直居中对齐，纵向总线覆盖主干接入点与全部条目分支
function _layoutPassProgressConnector(itemsBox) {
    if (!itemsBox) return;
    var main = itemsBox.closest ? itemsBox.closest('.pass-progress-main') : null;
    var ring = main ? main.querySelector('.pp-ring') : null;
    var stem = main ? main.querySelector('.pp-stem') : null;
    if (ring && stem) {
        // 主干横线垂直对齐圆环中心（圆环在容器内垂直居中，需减去容器上内边距）
        var paddingTop = 0;
        if (main && window.getComputedStyle) {
            paddingTop = parseFloat(window.getComputedStyle(main).paddingTop) || 0;
        }
        var stemTop = ring.offsetTop + ring.offsetHeight / 2 - paddingTop - 1;
        stem.style.marginTop = Math.max(0, stemTop) + 'px';
    }
    var firstItem = itemsBox.querySelector('.pp-item');
    var lastItem = itemsBox.querySelector('.pp-item:last-child');
    if (!firstItem || !lastItem) return;
    var firstCenter = firstItem.offsetTop + firstItem.offsetHeight / 2;
    var lastCenter = lastItem.offsetTop + lastItem.offsetHeight / 2;
    var busTop = firstCenter;
    var busBottom = itemsBox.offsetHeight - lastCenter;
    if (ring) {
        // 圆环中心在条目容器内的相对纵坐标（主干横线接入纵向总线的位置）
        var stemRel = ring.offsetTop + ring.offsetHeight / 2 - itemsBox.offsetTop;
        if (stemRel < busTop) busTop = stemRel;
        if (stemRel > lastCenter) busBottom = itemsBox.offsetHeight - stemRel;
    }
    itemsBox.style.setProperty('--bus-top', Math.max(0, busTop) + 'px');
    itemsBox.style.setProperty('--bus-bottom', Math.max(0, busBottom) + 'px');
}

// 渲染赛季完成度视图
function _renderPassProgressView() {
    var container = document.getElementById('passProgressContent');
    if (!container) return;

    var stats = _passBuildProgressStats();
    var overallPct = stats.overallPct;
    var overall = stats.overall;
    var boostActive = stats.boostActive;
    var dims = stats.dims;

    // 圆环周长（r = 76）
    var C = 2 * Math.PI * 76;

    var html = '';
    html += '<div class="pass-progress-main">';
    // 左侧：总进度圆环（金色渐变描边，中心显示百分比），下方带「全部完成」标签
    html += '<div class="pp-ring">';
    html += '<svg viewBox="0 0 180 180">';
    html += '<defs><linearGradient id="ppRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">' +
        _PASS_RING_GOLD_STOPS +
        '</linearGradient></defs>';
    html += '<circle class="pp-ring-track" cx="90" cy="90" r="76"/>';
    html += '<circle class="pp-ring-fill" id="ppRingFill" cx="90" cy="90" r="76" stroke="url(#ppRingGrad)" transform="rotate(-90 90 90)" style="stroke-dasharray:' + C + ';stroke-dashoffset:' + C + ';" stroke-linecap="round"/>';
    html += '</svg>';
    html += '<div class="pp-ring-center">' +
        '<div class="pp-ring-pct"><span id="ppRingPct">0</span><i>%</i></div>' +
        '<div class="pp-ring-label">赛季完成度</div>' +
    '</div>';
    // 100% 时显示的金色标签
    html += '<div class="pp-ring-complete" id="ppRingComplete"><i class="fas fa-trophy"></i> 全部完成</div>';
    html += '</div>';
    // 中间：圆环 → 纵向总线的水平主干线
    html += '<div class="pp-stem"></div>';
    // 右侧：五项完成度条目（2 列 grid，纵向总线 + 分支连接线由 CSS 伪元素绘制）
    html += '<div class="pp-items" id="ppItems">';
    dims.forEach(function(d) {
        if (d.disabled) {
            html += _passProgressDisabledItemHTML(d.icon, d.title, d.detail);
        } else {
            html += _passProgressItemHTML(d.icon, d.color, d.title, d.detail, d.pct);
        }
    });
    html += '</div>';
    html += '</div>';
    html += '<div class="pass-progress-note"><i class="fas fa-circle-info"></i> 总进度为已计入维度的平均值；每周事项仅计入已开放周次，新周次开放后自动纳入计算。' +
        (!boostActive ? ' 等级提速暂未开启，不计入总进度。' : '') +
    '</div>';
    container.innerHTML = html;

    // 圆环描边动画（stroke-dashoffset 过渡，双 rAF 确保初始状态已渲染）
    var ringFill = document.getElementById('ppRingFill');
    requestAnimationFrame(function() {
        requestAnimationFrame(function() {
            if (ringFill) ringFill.style.strokeDashoffset = C * (1 - overall);
        });
    });

    // 中心百分比数字滚动 + 100% 时显示金色「全部完成」标签
    var pctEl = document.getElementById('ppRingPct');
    var completeBadge = document.getElementById('ppRingComplete');
    if (completeBadge) completeBadge.style.display = 'none'; // 默认隐藏，完成后显示
    if (pctEl) {
        var cur = 0;
        var step = Math.max(1, Math.round(overallPct / 36));
        var timer = setInterval(function() {
            cur = Math.min(overallPct, cur + step);
            pctEl.textContent = cur;
            if (cur >= overallPct) {
                clearInterval(timer);
                // 最终值为 100 时显示全部完成标签
                if (cur >= 100 && completeBadge) {
                    completeBadge.style.display = 'flex';
                    completeBadge.classList.add('pp-ring-complete-show');
                }
            }
        }, 26);
    }

    // 量取圆环中心与首/末条目中心，定位主干横线与纵向连接总线
    _layoutPassProgressConnector(document.getElementById('ppItems'));
}

// ==================== 阶段奖励核心逻辑 ====================
// 阶段奖励是否已解锁（购买通行证本体或组合包）
function _isPassPhaseUnlocked() {
    var data = getPassData();
    return !!(data.isPremium || data.hasBundle);
}

// 某阶段等级是否可领取（等级达标 / Dev 一键解锁）
function _isPassPhaseLevelReachable(level) {
    if (_passDevPhaseUnlockAll) return true;
    var data = getPassData();
    return data.level >= level;
}

// 渲染阶段奖励时间轴（第二赛季：免费档位在线上方，付费档位在线下方，共用一条进度线）
function _renderPassPhaseRewards() {
    var container = document.getElementById('passPhaseContent');
    if (!container) return;

    var data = getPassData();
    var claimed = data.phaseRewardsClaimed || {};
    var purchased = _isPassPhaseUnlocked();

    // 通行证未开启 / 已结束：不展示阶段奖励内容，统一显示未开启提示
    var phaseSeasonState = _getPassSeasonState();
    if (phaseSeasonState !== 'active') {
        if (phaseSeasonState === 'ended') {
            container.innerHTML = _buildPassLockedCard({
                icon: 'fa-hourglass-end',
                title: '阶段奖励已结束',
                desc: '本赛季已结束，阶段奖励不再开放领取',
                note: '赛季结束时间：' + _fmtPassUTC8(PASS_CONFIG.endTime) + ' (UTC+8)'
            });
        } else {
            var daysToStart = Math.max(0, Math.ceil((new Date(PASS_CONFIG.startTime).getTime() - Date.now()) / 86400000));
            container.innerHTML = _buildPassLockedCard({
                icon: 'fa-hourglass-half',
                title: '阶段奖励尚未开启',
                desc: '赛季开启后即可领取阶段奖励' + (daysToStart > 0 ? '，距开启还剩 <b>' + daysToStart + '</b> 天' : ''),
                note: '阶段奖励分为免费 / 付费双档位，赛季开启时间：' + _fmtPassUTC8(PASS_CONFIG.startTime) + ' (UTC+8)'
            });
        }
        return;
    }

    // 当前通行证等级：进度填充与「当前进度」标记的唯一数据源
    // 等级超过 120（EX 等级）后位置钳制在时间轴末端，文案仍显示真实等级
    var phaseProg = passGetProgress();
    var phasePosLevel = Math.max(0, Math.min(120, phaseProg.level));
    var phaseProgressRatio = phasePosLevel / 120;
    var phaseProgressLeft = 'calc(' + PASS_PHASE_TRACK_INSET + 'px + ' + phaseProgressRatio +
        ' * (100% - ' + (PASS_PHASE_TRACK_INSET * 2) + 'px))';

    function nodeLeft(level) {
        return 'calc(' + PASS_PHASE_TRACK_INSET + 'px + ' + (level / 120) +
            ' * (100% - ' + (PASS_PHASE_TRACK_INSET * 2) + 'px))';
    }

    function buildNodeHtml(node) {
        var tier = node.tier || 'premium';
        var key = _passPhaseKey(node);
        var isClaimed = !!claimed[key];
        var reachable = _isPassPhaseLevelReachable(node.level);
        var tierUnlocked = tier === 'free' ? true : purchased;
        var canClaim = reachable && tierUnlocked && !isClaimed;

        var nodeCls = 'pass-phase2-node pass-phase2-node-' + tier;
        if (isClaimed) nodeCls += ' pass-phase2-claimed';
        else if (canClaim) nodeCls += ' pass-phase2-reachable';
        else nodeCls += ' pass-phase2-locked';

        var btnCls = isClaimed ? 'pass-btn-disabled' : (canClaim ? 'pass-btn-primary' : 'pass-btn-disabled');
        var btnText = isClaimed
            ? '<i class="fas fa-check"></i> 已领取'
            : (!tierUnlocked
                ? '<i class="fas fa-gem"></i> 需购买'
                : (canClaim ? '<i class="fas fa-gift"></i> 领取' : '<i class="fas fa-lock"></i> 未达成'));
        var btnDisabled = canClaim ? '' : 'disabled';
        var qtyText = (node.reward.type === 'item' && node.reward.qty && node.reward.qty > 1)
            ? ' × ' + node.reward.qty : '';
        var canViewDetail = node.reward.type === 'item';

        var cardHtml = '<div class="pass-phase2-card' + (canViewDetail ? ' pass-phase2-card-clickable' : '') + '"' +
            (canViewDetail ? ' data-phase-detail="' + node.reward.id + '" title="点击查看物品详情"' : '') + '>' +
            '<div class="pass-phase2-level-tag">' + node.level + ' 级</div>' +
            '<div class="pass-phase2-reward-icon" style="color:' + node.color + ';">' + _passItemIconHtml(node.icon) + '</div>' +
            '<div class="pass-phase2-reward-name">' + node.name + qtyText + '</div>' +
            '<button class="pass-btn ' + btnCls + ' pass-phase2-claim-btn" data-phase-tier="' + tier + '" data-phase-level="' + node.level + '" ' + btnDisabled + '>' + btnText + '</button>' +
            '</div>';

        var dotHtml = '<div class="pass-phase2-dot">' + _passItemIconHtml(node.icon) + '</div>';

        // 免费档位：卡片在上、圆点在下；付费档位：圆点在上、卡片在下
        var inner = tier === 'free'
            ? cardHtml + '<div class="pass-phase2-stem"></div>' + dotHtml
            : dotHtml + '<div class="pass-phase2-stem"></div>' + cardHtml;

        return '<div class="' + nodeCls + '" style="left:' + nodeLeft(node.level) + ';">' + inner + '</div>';
    }

    var html = '<div class="pass-phase2">';
    // 图例
    html += '<div class="pass-phase2-legend">' +
        '<span class="pass-phase2-legend-item pass-phase2-legend-free"><i class="fas fa-gift"></i> 免费档位</span>' +
        '<span class="pass-phase2-legend-item pass-phase2-legend-premium"><i class="fas fa-gem"></i> 付费档位</span>' +
        '<span class="pass-phase2-legend-tip"><i class="fas fa-circle-info"></i> 两档共用一条进度线' +
        (purchased ? ' · 付费档位已解锁' : ' · 购买通行证本体或组合包后解锁付费档位') + '</span>' +
    '</div>';

    html += '<div class="pass-phase2-board" id="passPhase2Board">';
    // 共享轨道 + 已达等级进度填充
    html += '<div class="pass-phase2-track"></div>';
    html += '<div class="pass-phase2-track-fill" style="width:calc(' + phaseProgressRatio +
        ' * (100% - ' + (PASS_PHASE_TRACK_INSET * 2) + 'px));"></div>';
    // 当前进度标记
    html += '<div class="pass-phase2-progress" style="left:' + phaseProgressLeft + ';">' +
                '<div class="pass-phase2-progress-knob"></div>' +
                '<div class="pass-phase2-progress-label">当前进度 <b>' + phaseProg.displayLevel + '</b> 级</div>' +
            '</div>';
    // 节点
    PASS_PHASE_REWARDS.forEach(function(node) { html += buildNodeHtml(node); });
    html += '</div>';
    html += '</div>';

    container.innerHTML = html;

    // 绑定领取
    container.querySelectorAll('.pass-phase2-claim-btn').forEach(function(btn) {
        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            var lv = parseInt(this.getAttribute('data-phase-level'), 10);
            var tier = this.getAttribute('data-phase-tier') || 'premium';
            if (passClaimPhaseReward(tier, lv)) {
                renderPassUI();
            }
        });
    });

    // 绑定物品详情查看（名片样式 / 背景卡片无此属性，不响应）
    container.querySelectorAll('.pass-phase2-card-clickable').forEach(function(card) {
        card.addEventListener('click', function(e) {
            if (e.target.closest('.pass-phase2-claim-btn')) return;
            var itemId = this.getAttribute('data-phase-detail');
            if (itemId && typeof showWarehouseItemDetail === 'function') {
                showWarehouseItemDetail(itemId, { previewOnly: true });
                var detailModal = document.getElementById('warehouseItemDetailModal');
                if (detailModal) detailModal.style.zIndex = '1000000';
            }
        });
    });
}

// 领取阶段奖励（tier: 'free' | 'premium'）
function passClaimPhaseReward(tier, level) {
    // 兼容旧调用（仅传等级时按付费档位处理）
    if (typeof tier === 'number') { level = tier; tier = 'premium'; }
    tier = tier || 'premium';
    level = parseInt(level, 10);

    var data = getPassData();
    if (tier === 'premium' && !_isPassPhaseUnlocked()) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '阶段奖励', message: '尚未购买通行证，无法领取付费档位阶段奖励' });
        return false;
    }
    var node = _passPhaseFindNode(tier, level);
    if (!node) return false;

    var key = _passPhaseKey(node);
    if (data.phaseRewardsClaimed && data.phaseRewardsClaimed[key]) {
        if (typeof showToast === 'function') showToast({ type: 'warning', title: '阶段奖励', message: '该阶段奖励已领取' });
        return false;
    }
    if (!_isPassPhaseLevelReachable(level)) {
        if (typeof showToast === 'function') showToast({ type: 'error', title: '阶段奖励', message: '通行证等级未达到 ' + level + ' 级' });
        return false;
    }

    var r = node.reward;
    if (r.type === 'item') {
        // 仓库物品（静默添加，避免与阶段奖励领取成功 toast 重复）
        if (typeof warehouseAddItem === 'function') {
            warehouseAddItem(r.id, r.qty || 1, '阶段奖励', true);
        }
    } else if (r.type === 'cardStyle') {
        // 用户名片样式
        _unlockCardStyle(r.id);
    } else if (r.type === 'background') {
        // 3D 动态背景
        _unlockBackground(r.id);
    }

    if (!data.phaseRewardsClaimed) data.phaseRewardsClaimed = {};
    data.phaseRewardsClaimed[key] = true;
    savePassData(data);

    if (typeof showToast === 'function') showToast({ type: 'success', title: '阶段奖励', message: '已领取「' + node.name + '」' });
    return true;
}

// 解锁用户名片样式（写入 registeredUsers 的 userProfile.unlockedCardStyles）
function _unlockCardStyle(styleId) {
    try {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        if (!currentUser.username) return;
        var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
        var target = users.find(function(u) { return u.username === currentUser.username; });
        if (!target) return;
        if (!target.userProfile) target.userProfile = {};
        if (!target.userProfile.unlockedCardStyles) target.userProfile.unlockedCardStyles = [];
        if (target.userProfile.unlockedCardStyles.indexOf(styleId) === -1) {
            target.userProfile.unlockedCardStyles.push(styleId);
            localStorage.setItem('registeredUsers', JSON.stringify(users));
        }
    } catch (e) {}
}

// 解锁动态背景（写入 localStorage[userPrefix + 'unlockedBackgroundIds']）
function _unlockBackground(bgId) {
    try {
        var currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        var prefix = (currentUser && currentUser.username) ? currentUser.username + '_' : '';
        var key = prefix + 'unlockedBackgroundIds';
        var ids = JSON.parse(localStorage.getItem(key) || '[]');
        if (ids.indexOf(bgId) === -1) {
            ids.push(bgId);
            localStorage.setItem(key, JSON.stringify(ids));
        }
    } catch (e) {}
}

// ==================== 阶段奖励 Dev 调试 ====================
function passDevPhaseUnlockAll() {
    _passDevPhaseUnlockAll = true;
    if (typeof showToast === 'function') showToast({ type: 'success', title: '通行证 Dev', message: '已一键解锁阶段奖励所有等级（不受通行证等级限制，可直接领取）' });
    renderPassUI();
}

function passDevPhaseLockAll() {
    _passDevPhaseUnlockAll = false;
    if (typeof showToast === 'function') showToast({ type: 'success', title: '通行证 Dev', message: '已关闭阶段奖励所有等级解锁（恢复按通行证等级判断）' });
    renderPassUI();
}

// 自定义阶段奖励等级解锁状态：弹窗选择要解锁的等级
function _openPassDevPhaseSetLevelsModal() {
    var data = getPassData();
    var claimed = data.phaseRewardsClaimed || {};
    // 免费 / 付费档位可能有相同等级，按等级去重后展示
    var levels = [];
    PASS_PHASE_REWARDS.forEach(function(n) {
        if (levels.indexOf(n.level) === -1) levels.push(n.level);
    });

    // 构建复选框列表
    var checks = levels.map(function(lv) {
        var checked = _isPassPhaseLevelReachable(lv) ? 'checked' : '';
        return '<label class="pass-phase-dev-level-item">' +
                   '<input type="checkbox" data-phase-dev-level="' + lv + '" ' + checked + '>' +
                   '<span>' + lv + ' 级</span>' +
               '</label>';
    }).join('');

    var modal = document.getElementById('passDevPhaseLevelsModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.className = 'pass-modal-overlay';
        modal.id = 'passDevPhaseLevelsModal';
        modal.style.display = 'none';
        modal.innerHTML =
            '<div class="pass-modal-box">' +
                '<div class="pass-modal-title">自定义阶段奖励等级解锁状态</div>' +
                '<div class="pass-modal-subtitle">勾选的等级将视为已达成（可领取奖励），未勾选的恢复按通行证等级判断</div>' +
                '<div class="pass-modal-body">' +
                    '<div class="pass-phase-dev-levels" id="passPhaseDevLevelsList">' + checks + '</div>' +
                '</div>' +
                '<div class="pass-modal-actions">' +
                    '<button class="pass-btn pass-btn-ghost" id="passDevPhaseLevelsCancel">取消</button>' +
                    '<button class="pass-btn pass-btn-primary" id="passDevPhaseLevelsConfirm">确认应用</button>' +
                '</div>' +
            '</div>';
        document.getElementById('passOverlay').appendChild(modal);
    } else {
        modal.querySelector('#passPhaseDevLevelsList').innerHTML = checks;
    }

    modal.querySelector('#passDevPhaseLevelsCancel').onclick = function() { modal.style.display = 'none'; };
    modal.querySelector('#passDevPhaseLevelsConfirm').onclick = function() {
        var boxes = modal.querySelectorAll('#passPhaseDevLevelsList input[type="checkbox"]');
        var selected = [];
        boxes.forEach(function(cb) {
            if (cb.checked) selected.push(parseInt(cb.getAttribute('data-phase-dev-level'), 10));
        });
        // 自定义解锁：以本地 storage 记录选中等级（session 级，不写入 pass data）
        _passDevPhaseCustomLevels = selected;
        _passDevPhaseUnlockAll = false; // 自定义状态下关闭一键解锁，避免冲突
        modal.style.display = 'none';
        if (typeof showToast === 'function') showToast({ type: 'success', title: '通行证 Dev', message: '已应用自定义阶段奖励等级解锁状态（' + selected.length + ' 个等级）' });
        renderPassUI();
    };
    modal.style.display = 'flex';
}

// 自定义解锁等级列表（session 级，由「自定义阶段奖励等级解锁状态」弹窗设置）
var _passDevPhaseCustomLevels = [];

// 重写「等级是否可领取」判断：若自定义列表非空，则仅列表内等级可领取；否则走原逻辑
var _origIsPassPhaseLevelReachable = _isPassPhaseLevelReachable;
_isPassPhaseLevelReachable = function(level) {
    if (_passDevPhaseUnlockAll) return true;
    if (_passDevPhaseCustomLevels && _passDevPhaseCustomLevels.length > 0) {
        return _passDevPhaseCustomLevels.indexOf(level) !== -1;
    }
    var data = getPassData();
    return data.level >= level;
};

// ==================== CSS 自注入 ====================
var _passCSSInjected = false;
function _injectPassCSS() {
    if (_passCSSInjected) return;
    _passCSSInjected = true;
    var style = document.createElement('style');
    style.id = 'passStyles';
    style.textContent = `
/* ===== 通行证全屏弹窗 ===== */
.pass-overlay {
    position: fixed; inset: 0;
    /* 性能优化：背景本身接近不透明，去掉全屏 backdrop-filter（滚动时逐帧模糊是主要卡顿源） */
    background: rgba(4, 18, 34, 0.97);
    z-index: 999999;
    display: flex; flex-direction: column;
    overflow: hidden;
    font-family: 'HarmonyOS Sans SC', -apple-system, sans-serif;
    color: #fff;
}
/* 提示横条层级：强制高于通行证弹窗 */
.system-toast-container { z-index: 1000001 !important; }
.pass-particle-bg {
    position: absolute; inset: 0;
    width: 100%; height: 100%;
    pointer-events: none;
    z-index: 0;
    opacity: 0.6;
}
.pass-glow {
    position: absolute;
    border-radius: 50%;
    filter: blur(140px);
    opacity: 0.25;
    pointer-events: none;
    z-index: 0;
    /* 静态大模糊元素提升为独立合成层，只栅格化一次 */
    transform: translateZ(0);
}
.pass-glow-tl {
    top: -150px; left: -150px;
    width: 500px; height: 500px;
    background: radial-gradient(circle, #6fe3ff, transparent 60%);
}
.pass-glow-br {
    bottom: -200px; right: -200px;
    width: 600px; height: 600px;
    background: radial-gradient(circle, #3f9bff, transparent 60%);
}
.pass-container {
    position: relative;
    z-index: 2;
    display: flex; flex-direction: column;
    height: 100%;
    max-width: none;
    width: 100%;
    padding: 24px 20px 12px;
    box-sizing: border-box;
}

/* ===== Header ===== */
.pass-header {
    display: flex; justify-content: space-between; align-items: center;
    flex-shrink: 0;
    padding-bottom: 18px;
    border-bottom: 1px solid rgba(255,255,255,0.08);
    /* 建立层叠上下文并置于内容区之上，确保右上角开发者调试下拉菜单不被内容区遮挡、可正常点击 */
    position: relative;
    z-index: 20;
}
.pass-header-left {
    display: flex; align-items: center; gap: 18px;
}
.pass-logo-wrap {
    width: 54px; height: 54px;
    background: linear-gradient(135deg, #6fe3ff, #3f9bff);
    border-radius: 14px;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 8px 32px rgba(111,227,255,0.35);
    /* 新赛季 logo：仅做 transform / box-shadow 呼吸动画，避免触发重排 */
    animation: pass-logo-breathe 4.5s ease-in-out infinite;
}
@keyframes pass-logo-breathe {
    0%, 100% { transform: translateY(0) scale(1); box-shadow: 0 8px 32px rgba(111,227,255,0.32); }
    50% { transform: translateY(-2px) scale(1.04); box-shadow: 0 12px 40px rgba(111,227,255,0.55); }
}
/* 全屏窗口动态光带：两层低透明度渐变缓慢漂移（只动 transform / opacity，GPU 合成，不触发重排） */
.pass-aurora {
    position: absolute;
    width: 160%; height: 60%;
    left: -30%;
    pointer-events: none;
    z-index: 0;
    filter: blur(70px);
    opacity: 0.35;
    will-change: transform, opacity;
    transform: translateZ(0);
}
.pass-aurora-a {
    top: -12%;
    background: linear-gradient(100deg, transparent 8%, rgba(111,227,255,0.42) 38%, rgba(63,155,255,0.30) 60%, transparent 92%);
    animation: pass-aurora-drift-a 22s ease-in-out infinite alternate;
}
.pass-aurora-b {
    bottom: -18%;
    background: linear-gradient(80deg, transparent 6%, rgba(63,155,255,0.34) 42%, rgba(180,244,255,0.26) 62%, transparent 94%);
    animation: pass-aurora-drift-b 28s ease-in-out infinite alternate;
}
@keyframes pass-aurora-drift-a {
    0% { transform: translate3d(-6%, 0, 0) scale(1); opacity: 0.22; }
    100% { transform: translate3d(8%, 3%, 0) scale(1.08); opacity: 0.42; }
}
@keyframes pass-aurora-drift-b {
    0% { transform: translate3d(5%, 2%, 0) scale(1.05); opacity: 0.18; }
    100% { transform: translate3d(-7%, -2%, 0) scale(1); opacity: 0.36; }
}
@media (prefers-reduced-motion: reduce) {
    .pass-aurora, .pass-logo-wrap, .pass-badge-live i { animation: none !important; }
}
.pass-logo-icon {
    font-size: 26px; color: #fff;
}
.pass-title-group { display: flex; flex-direction: column; }
.pass-title-cn {
    font-size: 22px; font-weight: 700; letter-spacing: 0.5px;
    background: linear-gradient(90deg, #d8f7ff, #6fe3ff, #3f9bff);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
}
.pass-title-en {
    font-size: 12px; color: rgba(255,255,255,0.45);
    letter-spacing: 2px; text-transform: uppercase;
    margin-top: 2px;
}
.pass-badge {
    padding: 5px 12px; border-radius: 20px;
    font-size: 12px; font-weight: 600;
    display: inline-flex; align-items: center; gap: 6px;
}
.pass-badge-live {
    background: rgba(34,197,94,0.18); color: #4ade80;
    border: 1px solid rgba(74,222,128,0.3);
}
.pass-badge-live i { font-size: 6px; animation: pass-pulse 1.5s infinite; }
@keyframes pass-pulse { 0%,100%{opacity:1;} 50%{opacity:0.3;} }

/* 赛季时间监测 */
.pass-season-time {
    display: flex; align-items: center; gap: 10px;
    margin-left: 8px;
    padding: 6px 14px;
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 20px;
}
.pass-season-time-item {
    display: flex; align-items: center; gap: 6px;
    font-size: 12px; color: rgba(255,255,255,0.6);
}
.pass-season-time-item > i {
    font-size: 10px; color: rgba(255,255,255,0.35);
}
.pass-season-time-label {
    color: rgba(255,255,255,0.4); font-size: 11px;
}
.pass-season-time-value {
    color: rgba(255,255,255,0.8); font-weight: 600; font-size: 12px;
    font-variant-numeric: tabular-nums;
}
.pass-season-time-sep {
    font-size: 8px; color: rgba(255,255,255,0.25);
}
/* 赛季剩余天数标签（高亮展示） */
.pass-season-days-left {
    padding: 2px 10px;
    background: rgba(248,181,0,0.12);
    border: 1px solid rgba(248,181,0,0.3);
    border-radius: 12px;
}
.pass-season-days-left > i { color: #f8b500; }
.pass-season-days-left .pass-season-time-label { color: rgba(248,181,0,0.7); }
.pass-season-days-left .pass-season-time-value { color: #f8b500; }

.pass-header-right { display: flex; align-items: center; gap: 12px; }
/* 关闭按钮：圆形 */
.pass-close-btn {
    width: 42px; height: 42px; border-radius: 50%;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.1);
    color: rgba(255,255,255,0.7);
    cursor: pointer; font-size: 18px;
    transition: all 0.2s;
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0;
}
.pass-close-btn:hover {
    background: rgba(111,227,255,0.2);
    border-color: #6fe3ff; color: #fff;
    transform: rotate(90deg);
}

/* ===== Hero ===== */
.pass-hero {
    display: flex; gap: 24px;
    padding: 20px 0;
    flex-shrink: 0;
}
.pass-hero-left { display: flex; gap: 24px; align-items: center; flex: 1; }
.pass-level-ring { position: relative; width: 120px; height: 120px; flex-shrink: 0; }
.pass-ring-svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.pass-ring-bg { fill: none; stroke: rgba(255,255,255,0.08); stroke-width: 6; }
.pass-ring-fg {
    fill: none; stroke: #6fe3ff; stroke-width: 6; stroke-linecap: round;
    transition: stroke-dashoffset 0.6s ease;
    filter: drop-shadow(0 0 6px rgba(111,227,255,0.5));
}
.pass-level-text {
    position: absolute; inset: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
}
.pass-level-num {
    font-size: 32px; font-weight: 800;
    background: linear-gradient(135deg, #6fe3ff, #3f9bff);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
}
.pass-level-label { font-size: 11px; color: rgba(255,255,255,0.5); letter-spacing: 2px; }

.pass-exp-block { flex: 1; display: flex; flex-direction: column; gap: 8px; min-width: 200px; }
.pass-exp-label { font-size: 12px; color: rgba(255,255,255,0.5); letter-spacing: 1px; }
.pass-exp-bar {
    height: 12px; background: rgba(255,255,255,0.06);
    border-radius: 6px; overflow: hidden; position: relative;
    border: 1px solid rgba(255,255,255,0.08);
}
.pass-exp-fill {
    height: 100%; width: 0%;
    background: linear-gradient(90deg, #d8f7ff, #6fe3ff, #3f9bff);
    border-radius: 6px;
    transition: width 0.5s ease;
    box-shadow: 0 0 12px rgba(111,227,255,0.5);
}
.pass-exp-text { font-size: 13px; color: rgba(255,255,255,0.6); font-weight: 500; }

.pass-hero-right {
    display: flex; flex-direction: column; gap: 12px;
    min-width: 340px;
}
.pass-hero-stats {
    display: flex; gap: 12px;
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px; padding: 12px 16px;
}
.pass-stat { flex: 1; text-align: center; }
.pass-stat-num { font-size: 20px; font-weight: 700; color: #6fe3ff; }
.pass-stat-label { font-size: 11px; color: rgba(255,255,255,0.45); margin-top: 2px; letter-spacing: 1px; }

/* 赛季未开始锁定态：右上角两张卡片仅显示「🚫赛季未开始」，隐藏原内容/按钮 */
.pass-season-locked-msg {
    display: none;
    text-align: center;
    color: rgba(255,255,255,0.55);
    font-size: 14px; font-weight: 600; letter-spacing: 1px;
    padding: 8px 0;
}
.pass-hero-stats.pass-season-locked { display: block; }
.pass-hero-stats.pass-season-locked > .pass-stat,
.pass-buy-panel.pass-season-locked > .pass-buy-row,
.pass-buy-panel.pass-season-locked > .pass-buy-hint { display: none; }
.pass-hero-stats.pass-season-locked > .pass-season-locked-msg,
.pass-buy-panel.pass-season-locked > .pass-season-locked-msg { display: block; }

/* 等级获取计算入口：统计区内可点击条目 */
.pass-stat-clickable {
    cursor: pointer;
    border-radius: 10px;
    padding: 2px 4px;
    margin: -2px -4px;
    transition: background 0.2s, transform 0.15s;
}
.pass-stat-clickable:hover { background: rgba(126,232,250,0.10); }
.pass-stat-clickable:hover .pass-stat-label { color: rgba(126,232,250,0.85); }
.pass-stat-clickable:active { transform: scale(0.94); }

/* ===== 等级获取计算弹窗（左右两栏：左总计 / 右条目事项） ===== */
.pass-modal-box.pass-modal-box-expcalc {
    width: 94%;
    max-width: 900px;
    max-height: 86vh;
    display: flex;
    flex-direction: column;
}
.pass-expcalc-layout {
    display: grid;
    grid-template-columns: minmax(250px, 0.92fr) minmax(340px, 1.28fr);
    gap: 18px;
    align-items: start;
    min-height: 0;
}
.pass-expcalc-left {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
}
.pass-expcalc-right {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}
.pass-expcalc-right-title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 700;
    color: rgba(255,255,255,0.82);
    padding: 0 2px;
}
.pass-expcalc-right-title i { color: #7ee8fa; }
.pass-expcalc-summary {
    text-align: center;
    background: linear-gradient(135deg, rgba(126,232,250,0.10), rgba(63,155,255,0.15));
    border: 1px solid rgba(126,232,250,0.30);
    border-radius: 14px; padding: 22px 16px;
}
.pass-expcalc-summary-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    color: rgba(255,255,255,0.6);
    margin-bottom: 10px;
    letter-spacing: 0.5px;
}
.pass-expcalc-summary-label i { color: #7ee8fa; }
.pass-expcalc-summary-main { display: flex; align-items: baseline; justify-content: center; gap: 8px; }
.pass-expcalc-total {
    font-size: 40px; font-weight: 800;
    background: linear-gradient(90deg, #7ee8fa, #62c8ff);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
}
.pass-expcalc-unit { font-size: 13px; color: rgba(255,255,255,0.55); }
.pass-expcalc-summary-sub { margin-top: 8px; font-size: 12px; color: rgba(255,255,255,0.55); line-height: 1.6; }
.pass-expcalc-summary-sub b { color: #7ee8fa; font-size: 14px; }
.pass-expcalc-proj {
    display: flex; align-items: flex-start; gap: 8px;
    font-size: 13px; line-height: 1.6; color: rgba(255,255,255,0.80);
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.10);
    border-radius: 10px; padding: 11px 14px;
}
.pass-expcalc-proj i { color: #7ee8fa; flex-shrink: 0; margin-top: 2px; }
.pass-expcalc-proj b { color: #ffd93d; }
.pass-expcalc-list {
    display: flex; flex-direction: column; gap: 8px;
    max-height: min(46vh, 400px);
    overflow-y: auto;
    padding-right: 4px;
    scrollbar-width: thin;
    scrollbar-color: rgba(111,227,255,0.55) rgba(255,255,255,0.04);
}
.pass-expcalc-list::-webkit-scrollbar { width: 6px; }
.pass-expcalc-list::-webkit-scrollbar-track { background: rgba(255,255,255,0.04); border-radius: 4px; }
.pass-expcalc-list::-webkit-scrollbar-thumb {
    background: linear-gradient(180deg, #6fe3ff, #3f9bff);
    border-radius: 4px;
}
.pass-expcalc-row {
    display: flex; align-items: center; gap: 12px;
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px; padding: 10px 14px;
    flex-shrink: 0;
}
.pass-expcalc-row-off { opacity: 0.45; }
.pass-expcalc-row-icon {
    width: 36px; height: 36px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    border-radius: 10px; font-size: 15px;
    background: rgba(126,232,250,0.12); color: #7ee8fa;
    border: 1px solid rgba(126,232,250,0.25);
}
.pass-expcalc-row-info { flex: 1; min-width: 0; }
.pass-expcalc-row-name { font-size: 14px; font-weight: 600; color: #fff; }
.pass-expcalc-row-note { font-size: 11px; color: rgba(255,255,255,0.45); margin-top: 2px; line-height: 1.5; }
.pass-expcalc-row-exp {
    font-size: 17px; font-weight: 700; color: #7ee8fa; flex-shrink: 0;
}
.pass-expcalc-row-exp span { font-size: 11px; font-weight: 400; color: rgba(255,255,255,0.45); }
.pass-expcalc-row-exp-off { font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.40); }
.pass-expcalc-foot { font-size: 11px; color: rgba(255,255,255,0.35); text-align: center; line-height: 1.6; }
@media (max-width: 760px) {
    .pass-expcalc-layout { grid-template-columns: 1fr; }
    .pass-expcalc-list { max-height: none; overflow: visible; padding-right: 0; }
}

.pass-buy-panel {
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px; padding: 14px 16px;
}
.pass-buy-row {
    display: flex; align-items: center; gap: 12px;
    font-size: 13px; color: rgba(255,255,255,0.7);
}
.pass-buy-row .pass-btn { flex: 1; justify-content: center; }
.pass-buy-input {
    width: 60px; padding: 6px 10px;
    background: rgba(255,255,255,0.08);
    border: 1px solid rgba(255,255,255,0.15);
    border-radius: 6px; color: #fff; font-size: 14px; font-weight: 600;
    text-align: center; outline: none;
}
.pass-buy-input:focus { border-color: #6fe3ff; }
.pass-buy-cost { font-size: 13px; color: #ffd93d; font-weight: 600; }
.pass-buy-hint { font-size: 11px; color: rgba(255,255,255,0.4); margin-top: 8px; }
.pass-buy-hint b { color: #f8b500; }

/* ===== Buttons ===== */
.pass-btn {
    padding: 8px 18px; border-radius: 8px;
    font-size: 13px; font-weight: 600;
    border: none; cursor: pointer;
    display: inline-flex; align-items: center; gap: 6px;
    transition: all 0.2s;
    font-family: inherit;
    white-space: nowrap;
}
.pass-btn-primary {
    background: linear-gradient(135deg, #6fe3ff, #c44569);
    color: #fff;
    box-shadow: 0 4px 16px rgba(111,227,255,0.4);
}
.pass-btn-primary:hover { transform: translateY(-1px); box-shadow: 0 6px 20px rgba(111,227,255,0.5); }
.pass-btn-ghost {
    background: rgba(255,255,255,0.08);
    border: 1px solid rgba(255,255,255,0.18);
    color: rgba(255,255,255,0.78);
}
.pass-btn-ghost:hover {
    background: rgba(255,255,255,0.16);
    border-color: rgba(255,255,255,0.32);
    color: #fff;
}
.pass-btn-premium-ghost {
    background: linear-gradient(135deg, rgba(248,181,0,0.18), rgba(63,155,255,0.18));
    border: 1px solid rgba(248,181,0,0.4);
    color: #f8b500;
}
.pass-btn-premium-ghost:hover { background: linear-gradient(135deg, rgba(248,181,0,0.28), rgba(63,155,255,0.28)); }
.pass-btn-disabled {
    background: rgba(255,255,255,0.06);
    color: rgba(255,255,255,0.35);
    cursor: not-allowed;
}
.pass-btn-mini { padding: 4px 12px; font-size: 12px; }

/* ===== Dev 按钮（开发者模式，位于 Tab 栏右侧工具组） ===== */
.pass-btn-dev {
    background: rgba(255,159,67,0.12);
    border: 1px solid rgba(255,159,67,0.45);
    color: #ffa94d;
    font-size: 12px;
    padding: 7px 14px;
}
.pass-btn-dev:hover { background: rgba(255,159,67,0.22); border-color: #ffa94d; }
.pass-btn-dev-active { background: rgba(74,222,128,0.15); border-color: rgba(74,222,128,0.5); color: #4ade80; }
.pass-btn-dev-active:hover { background: rgba(74,222,128,0.25); border-color: #4ade80; }
/* 开发者调试按钮（圆形图标版，位于右上角关闭按钮左侧） */
.pass-btn-dev.pass-btn-dev-round {
    width: 42px; height: 42px;
    padding: 0;
    border-radius: 50%;
    font-size: 17px;
    display: inline-flex; align-items: center; justify-content: center;
    flex-shrink: 0;
}

/* ===== 开发者调试多级菜单 ===== */
.pass-dev-menu { position: relative; }
.pass-dev-menu-caret { font-size: 10px; margin-left: 6px; transition: transform 0.2s; }
.pass-dev-menu-open .pass-dev-menu-caret { transform: rotate(180deg); }
.pass-dev-dropdown {
    position: absolute; top: calc(100% + 8px); right: 0;
    min-width: 286px;
    /* 功能项过多时限高并出现滚动条，避免底部条目超出屏幕被遮挡 */
    max-height: calc(100vh - 150px);
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    scrollbar-color: rgba(255,159,67,0.5) rgba(255,255,255,0.05);
    background: linear-gradient(160deg, rgba(38,26,60,0.98), rgba(18,12,36,0.99));
    border: 1px solid rgba(255,159,67,0.35);
    border-radius: 14px;
    padding: 8px;
    box-shadow: 0 18px 50px rgba(0,0,0,0.55), 0 0 30px rgba(255,159,67,0.12);
    z-index: 40;
    opacity: 0; visibility: hidden; transform: translateY(-6px) scale(0.97);
    transform-origin: top right;
    transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s;
}
/* 下拉菜单滚动条（WebKit） */
.pass-dev-dropdown::-webkit-scrollbar { width: 6px; }
.pass-dev-dropdown::-webkit-scrollbar-track { background: rgba(255,255,255,0.04); border-radius: 3px; }
.pass-dev-dropdown::-webkit-scrollbar-thumb { background: rgba(255,159,67,0.45); border-radius: 3px; }
.pass-dev-dropdown::-webkit-scrollbar-thumb:hover { background: rgba(255,159,67,0.7); }
.pass-dev-menu-open .pass-dev-dropdown {
    opacity: 1; visibility: visible; transform: translateY(0) scale(1);
}
.pass-dev-dropdown-title {
    display: flex; align-items: center; gap: 8px;
    /* 标题滚动时固定在菜单顶部 */
    position: sticky; top: -8px; z-index: 2;
    margin: -8px -8px 6px;
    padding: 10px 12px;
    background: linear-gradient(160deg, #12324b, #0a1c2e);
    border-radius: 13px 13px 0 0;
    font-size: 11px; font-weight: 700; letter-spacing: 1px;
    color: #ffa94d; opacity: 0.95;
}
.pass-dev-item {
    width: 100%;
    display: flex; align-items: center; gap: 10px;
    padding: 9px 12px;
    background: transparent;
    border: none; border-radius: 9px;
    color: rgba(255,255,255,0.82);
    font-size: 13px; font-weight: 500;
    text-align: left; cursor: pointer;
    transition: background 0.15s, color 0.15s;
}
.pass-dev-item:hover { background: rgba(255,159,67,0.14); color: #fff; }
.pass-dev-item-icon {
    width: 26px; height: 26px; flex-shrink: 0;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 7px;
    background: rgba(255,255,255,0.07);
    font-size: 12px; color: #ffa94d;
}
.pass-dev-item-label { flex: 1; line-height: 1.3; }
.pass-dev-item-state {
    color: rgba(255,255,255,0.18);
    font-size: 15px; flex-shrink: 0;
    transition: color 0.2s;
}
.pass-dev-item.pass-dev-item-on { color: #4ade80; }
.pass-dev-item.pass-dev-item-on:hover { background: rgba(74,222,128,0.12); }
.pass-dev-item.pass-dev-item-on .pass-dev-item-icon { background: rgba(74,222,128,0.15); color: #4ade80; }
.pass-dev-item.pass-dev-item-on .pass-dev-item-state { color: #4ade80; }
.pass-dev-dropdown-divider { height: 1px; margin: 6px 10px; background: rgba(255,255,255,0.09); }

/* 禁用态按钮（赛季未开始锁定等） */
.pass-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.pass-btn:disabled:hover { transform: none; box-shadow: none; }

/* 徽章：未开始（灰色态） */
.pass-badge-wait { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.55); border: 1px solid rgba(255,255,255,0.18); }
.pass-badge-wait i { animation: none; }

/* 徽章：已结束（橙红态） */
.pass-badge-ended { background: rgba(239,68,68,0.16); color: #f87171; border: 1px solid rgba(239,68,68,0.35); }
.pass-badge-ended i { animation: none; }

/* 赛季未开始 / 已结束：等级内容区横条提示 */
.pass-season-banner {
    width: 100%;
    min-height: 140px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 18px;
    padding: 32px 40px;
    margin: 8px 8px 20px 8px;
    border-radius: 16px;
    border: 1px dashed;
    text-align: left;
}
.pass-season-banner > i {
    font-size: 42px;
    flex-shrink: 0;
    opacity: 0.85;
}
.pass-season-banner-text { display: flex; flex-direction: column; gap: 6px; }
.pass-season-banner-title {
    font-size: 20px; font-weight: 700;
}
.pass-season-banner-desc {
    font-size: 14px;
    opacity: 0.75;
    line-height: 1.6;
}
.pass-season-banner-wait {
    background: rgba(255,255,255,0.04);
    border-color: rgba(255,255,255,0.18);
    color: rgba(255,255,255,0.85);
}
.pass-season-banner-wait > i { color: #fbbf24; }
.pass-season-banner-ended {
    background: rgba(239,68,68,0.06);
    border-color: rgba(239,68,68,0.3);
    color: rgba(255,255,255,0.85);
}
.pass-season-banner-ended > i { color: #f87171; }

/* ===== Tabs ===== */
.pass-tabs {
    display: flex; align-items: center; gap: 4px;
    flex-wrap: wrap;
    padding-top: 4px;
    border-bottom: 1px solid rgba(255,255,255,0.08);
    flex-shrink: 0;
    /* 提升层级：GSAP 入场动画会在 .pass-tabs 上留下 transform（形成层叠上下文），
       导致其内部的开发者调试下拉菜单被下方 .pass-content-scroll 覆盖而变透明、无法点击；
       显式设置 z-index 使整个 Tab 栏（含下拉菜单）浮于内容区之上 */
    position: relative;
    z-index: 10;
}
/* Tab 栏右侧工具组：滚动提示 + 全部领取 + Dev 按钮（不占用内容区高度） */
.pass-tabs-right {
    margin-left: auto;
    display: flex; align-items: center; gap: 8px;
    flex-wrap: wrap; justify-content: flex-end;
    padding: 0 16px 6px 0;
}
.pass-tabs-right .pass-btn { padding: 6px 14px; font-size: 12px; }
.pass-tabs-right .pass-btn-dev { padding: 5px 12px; }
.pass-tabs .pass-reward-scroll-hint { margin-bottom: 0; animation: none; }
.pass-tab {
    padding: 12px 22px;
    font-size: 14px; font-weight: 600;
    color: rgba(255,255,255,0.5);
    cursor: pointer; position: relative;
    display: flex; align-items: center; gap: 8px;
    transition: all 0.2s;
}
.pass-tab:hover { color: rgba(255,255,255,0.8); }
.pass-tab.active { color: #fff; }
/* 标签横线：默认从中间缩为 0，激活时向左右两侧延伸展开（从中间往两边的动效） */
.pass-tab::after {
    content: ''; position: absolute; bottom: -1px; left: 12px; right: 12px; height: 2px;
    background: linear-gradient(90deg, #6fe3ff, #3f9bff);
    border-radius: 2px;
    transform: scaleX(0);
    transform-origin: center;
    transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
}
.pass-tab.active::after { transform: scaleX(1); }
/* 「赛季完成度」标签：金色渐变横线 + 金色辉光，区别于其他标签 */
.pass-tab-gold::after,
.pass-tab-gold.active::after {
    background: linear-gradient(90deg, #ffe08a, #ffb347, #ff9d2e);
    box-shadow: 0 0 10px rgba(255, 179, 71, 0.55);
}
.pass-tab-dot {
    width: 8px; height: 8px; border-radius: 50%;
    background: #ef4444; animation: pass-pulse 1.5s infinite;
}

/* ===== 赛季完成度视图 ===== */
.pass-progress-view { width: 100%; max-width: 1120px; margin: 0 auto; padding: 26px 22px 18px; box-sizing: border-box; }
.pass-progress-main {
    position: relative;
    display: flex; align-items: center; flex-wrap: wrap; gap: 24px;
    padding: 30px 32px 34px;
    background: rgba(255,255,255,0.025);
    border: 1px solid rgba(255,255,255,0.07);
    border-radius: 18px;
    overflow: hidden;
    box-sizing: border-box;
}
/* 弹窗内（赛季完成度弹窗）压缩留白，避免内容顶出边框 */
.pass-season-progress-body .pass-progress-view { padding: 6px 2px 10px; }
.pass-season-progress-body .pass-progress-main { padding: 22px 20px 26px; gap: 18px; }
.pass-season-progress-body .pp-items { grid-template-columns: 1fr; gap: 12px 18px; padding-left: 32px; }
.pass-season-progress-body .pp-item::before { left: -32px; width: 32px; }
.pass-season-progress-body .pp-stem { width: 76px; margin-left: -18px; margin-right: -18px; }
/* 第一赛季（历史）：沿用旧版两列明细卡片布局，第二赛季不受影响 */
.pass-season-progress-body.pass-season-progress-s1 .pp-items { grid-template-columns: 1fr 1fr; gap: 12px 18px; }
.pass-season-progress-body.pass-season-progress-s1 .pp-item:nth-child(odd):last-child { grid-column: auto; }
/* 窄屏自适应：圆环缩小，条目单列排布，避免内容溢出边框 */
@media (max-width: 900px) {
    .pp-ring { width: 148px; height: 148px; }
    .pp-ring-pct { font-size: 26px; }
    .pp-items { grid-template-columns: 1fr !important; }
    .pp-item:nth-child(odd):last-child { grid-column: auto; }
}
/* 左侧：圆环 + 下方完成标签（纵向堆叠，居中对齐） */
.pp-ring-wrap { display: flex; flex-direction: column; align-items: center; flex-shrink: 0; gap: 10px; }
.pp-ring { position: relative; width: 190px; height: 190px; flex-shrink: 0; }
.pp-ring::before {
    content: ''; position: absolute; inset: 18px; border-radius: 50%;
    background: radial-gradient(circle, rgba(255,179,71,0.18), transparent 70%);
    filter: blur(6px);
}
.pp-ring svg { width: 100%; height: 100%; display: block; position: relative; }
.pp-ring-track { fill: none; stroke: rgba(255,255,255,0.07); stroke-width: 10; }
.pp-ring-fill {
    fill: none; stroke-width: 10;
    stroke-linecap: round;
    transition: stroke-dashoffset 1.2s cubic-bezier(0.22, 1, 0.36, 1);
    filter: drop-shadow(0 0 6px rgba(255, 179, 71, 0.55));
}
.pp-ring-center {
    position: absolute; inset: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 4px; pointer-events: none;
}
.pp-ring-pct { font-size: 34px; font-weight: 800; color: #d8f7ff; line-height: 1; text-shadow: 0 0 14px rgba(111,227,255,0.45); }
.pp-ring-pct i { font-style: normal; font-size: 16px; font-weight: 700; margin-left: 2px; color: rgba(255,217,126,0.8); }
.pp-ring-label { font-size: 12px; color: rgba(255,255,255,0.55); letter-spacing: 2px; }
/* 全部完成金色标签（圆环下方，默认隐藏，所有赛季统一金色） */
.pp-ring-complete {
    position: absolute; top: calc(100% + 12px); left: 50%; transform: translateX(-50%) translateY(-6px);
    display: flex; align-items: center; gap: 6px;
    padding: 7px 18px;
    font-size: 12.5px; font-weight: 800;
    color: #4a3208;
    background: linear-gradient(135deg, #fff1c2, #f7c948, #d9a326);
    border-radius: 20px;
    box-shadow: 0 4px 16px rgba(217, 163, 38, 0.45), 0 0 24px rgba(247, 201, 72, 0.28);
    white-space: nowrap;
    opacity: 0; pointer-events: none;
    transition: opacity 0.5s, transform 0.5s cubic-bezier(0.22, 1, 0.36, 1);
    z-index: 2;
}
.pp-ring-complete i { font-size: 12px; }
.pp-ring-complete-show {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
    animation: ppCompleteGlow 2.4s ease-in-out infinite;
}
@keyframes ppCompleteGlow {
    0%, 100% { box-shadow: 0 4px 16px rgba(255, 179, 71, 0.55), 0 0 24px rgba(255, 179, 71, 0.3); }
    50% { box-shadow: 0 4px 16px rgba(255, 179, 71, 0.75), 0 0 36px rgba(255, 179, 71, 0.5); }
}
/* 中间：主干连接线（圆环右缘 → 右侧纵向总线，垂直居中对齐圆环中心） */
.pp-stem {
    width: 88px; height: 2px; flex-shrink: 0;
    margin-left: -24px; margin-right: -24px;
    margin-top: var(--stem-top, 94px);
    align-self: flex-start;
    background: linear-gradient(90deg, rgba(255,179,71,0.75), rgba(255,179,71,0.45));
}
/* 右侧：完成度条目列表 —— 每个完成度各占一行，左侧留 padding 给连接线 */
.pp-items {
    position: relative;
    flex: 1 1 520px; min-width: 0;
    display: grid; grid-template-columns: 1fr; gap: 16px 24px;
    padding-left: 40px;
    box-sizing: border-box;
    overflow: hidden;
}
/* 纵向总线：位于左侧 padding 区域，覆盖首/末条目中心之间 */
.pp-items::before {
    content: ''; position: absolute; left: 0; top: var(--bus-top, 32px); bottom: var(--bus-bottom, 32px);
    width: 2px; border-radius: 2px;
    background: linear-gradient(180deg, rgba(255,179,71,0.15), rgba(255,179,71,0.5), rgba(255,179,71,0.15));
}
/* 分支连接线：纵向总线 → 各条目（横向线，从 padding 边界延伸到条目左边缘） */
.pp-item {
    position: relative;
    min-width: 0;
    display: flex; align-items: center; gap: 14px;
    padding: 14px 16px;
    background: rgba(255,255,255,0.03);
    border: 1px solid rgba(255,255,255,0.07);
    border-radius: 14px;
    transition: border-color 0.2s, background 0.2s;
}
/* 条目左侧的横向分支线（从容器 padding-left 边界 → 条目左边缘） */
.pp-item::before {
    content: ''; position: absolute; left: -40px; top: 50%;
    width: 40px; height: 2px;
    background: linear-gradient(90deg, rgba(255,179,71,0.5), rgba(255,179,71,0.85));
}
.pp-item:hover { border-color: rgba(255,179,71,0.35); background: rgba(255,255,255,0.045); }
.pp-item-icon {
    width: 42px; height: 42px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: 17px; border-radius: 12px;
    border: 1px solid;
}
.pp-item-info { flex: 1; min-width: 0; }
.pp-item-title { font-size: 14px; font-weight: 700; color: rgba(255,255,255,0.92); }
.pp-item-detail { font-size: 11.5px; color: rgba(255,255,255,0.5); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-item-bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,0.08); margin-top: 8px; overflow: hidden; }
.pp-item-bar-fill {
    height: 100%; border-radius: 3px;
    background: linear-gradient(90deg, #6fe3ff, #3f9bff);
    box-shadow: 0 0 8px rgba(111,227,255,0.35);
    transform-origin: left center;
    animation: ppBarGrow 1s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes ppBarGrow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.pp-item-pct { font-size: 18px; font-weight: 800; color: #fff; flex-shrink: 0; min-width: 52px; text-align: right; }
.pp-item-pct i { font-style: normal; font-size: 11px; font-weight: 700; color: rgba(255,255,255,0.5); margin-left: 1px; }
/* 禁用态条目（等级提速未开启时） */
.pp-item-disabled { opacity: 0.55; }
.pp-item-disabled .pp-item-title { color: rgba(255,255,255,0.6); }
.pp-item-disabled .pp-item-detail { color: rgba(255,255,255,0.38); font-style: italic; }
.pp-item-disabled .pp-item-bar-fill { background: rgba(255,255,255,0.08); box-shadow: none; animation: none; }
.pp-item-pct-disabled { color: rgba(255,255,255,0.4) !important; }
.pass-progress-note { margin-top: 14px; text-align: center; font-size: 11.5px; color: rgba(255,255,255,0.4); }
.pass-progress-note i { margin-right: 5px; color: rgba(255,179,71,0.7); }

/* ===== Content ===== */
/* ===== 一键领取已完成内容 bar（任务 / 每周事项 / 等级提速 条目内） ===== */
.pass-quickclaim-bar {
    display: flex; align-items: center; gap: 14px;
    margin: 0 8px 12px 8px;
    padding: 10px 16px;
    border-radius: 12px;
    background: rgba(111,227,255,0.06);
    border: 1px solid rgba(111,227,255,0.18);
    flex-shrink: 0;
}
.pass-quickclaim-info {
    flex: 1; min-width: 0;
    display: flex; align-items: center; gap: 8px;
    font-size: 12px; line-height: 1.5;
    color: rgba(255,255,255,0.55);
}
.pass-quickclaim-info i { color: #6fe3ff; flex-shrink: 0; }
.pass-quickclaim-info b { color: #9fefff; }
#passBtnQuickClaim { flex-shrink: 0; }
@media (max-width: 900px) {
    .pass-quickclaim-bar { flex-wrap: wrap; padding: 10px 12px; }
    .pass-quickclaim-info { font-size: 11px; }
}

.pass-content-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    /* 禁止内容区横向溢出（等级卡片横向滚动由网格自身承担），避免底部出现整行长滚动条 */
    overflow-x: hidden;
    padding: 20px 0;
    scroll-behavior: smooth;
}
.pass-content-scroll::-webkit-scrollbar { width: 8px; }
.pass-content-scroll::-webkit-scrollbar-track { background: rgba(255,255,255,0.03); border-radius: 4px; }
.pass-content-scroll::-webkit-scrollbar-thumb {
    background: linear-gradient(180deg, #6fe3ff, #3f9bff);
    border-radius: 4px;
}
.pass-view-hidden { display: none; }
.pass-reward-scroll-hint {
    text-align: center; color: rgba(255,255,255,0.3); font-size: 12px;
    margin-bottom: 16px; animation: pass-bounce 2s infinite;
}
.pass-reward-scroll-hint i { margin-right: 6px; }
@keyframes pass-bounce { 0%,100%{transform:translateY(0);} 50%{transform:translateY(4px);} }

/* ===== Rewards Grid（横向滚动） ===== */
.pass-rewards-grid {
    display: flex;
    flex-direction: row;
    gap: 18px;
    padding: 8px 8px 20px 8px;
    overflow-x: auto;
    overflow-y: hidden;
    /* 性能优化：去掉 smooth（JS 滚轮逐次触发平滑动画会互相打断，导致卡顿感），
       mandatory 改 proximity（自由滑动时减少强制吸附回流） */
    -webkit-overflow-scrolling: touch;
    scroll-snap-type: x proximity;
    /* 与右侧 3D 展示区的交界处淡出：卡片越靠近右侧越透明，形成淡入淡出的过渡 */
    -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 110px), transparent 100%);
    mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 110px), transparent 100%);
}
.pass-rewards-grid::-webkit-scrollbar { height: 10px; }
.pass-rewards-grid::-webkit-scrollbar-track { background: rgba(255,255,255,0.04); border-radius: 5px; margin: 0 8px; }
.pass-rewards-grid::-webkit-scrollbar-thumb {
    background: linear-gradient(90deg, #6fe3ff, #3f9bff);
    border-radius: 5px;
}

/* ===== 奖励视图布局：等级卡片（左） + 本赛季物品 3D 展示（右，约 1.5/4 宽） ===== */
.pass-rewards-layout { display: flex; align-items: flex-start; gap: 10px; padding-right: 10px; box-sizing: border-box; }
.pass-rewards-layout > .pass-rewards-grid { flex: 1 1 auto; min-width: 0; }
.pass-showcase {
    flex: 0 0 34%;
    align-self: stretch;
    max-width: 430px;
    min-width: 250px;
    display: flex; flex-direction: column;
    padding: 8px 0 20px;
    box-sizing: border-box;
    border: none; outline: none; background: transparent;
}
.pass-showcase-hidden { display: none !important; }
/* 舞台：无外边框 / 无面板底色，仅以自身径向渐变形成柔光，避免出现矩形边界 */
.pass-showcase-stage {
    position: relative;
    flex: 1 1 auto;
    min-height: 300px;
    perspective: 1000px;
    --rx: 0deg; --ry: 0deg; --gx: 50%; --gy: 45%;
    user-select: none;
    border: none; outline: none;
    background:
        radial-gradient(circle 200px at var(--gx) var(--gy), rgba(var(--ps-accent-rgb), 0.16) 0%, rgba(var(--ps-accent-rgb), 0.05) 45%, transparent 72%),
        radial-gradient(closest-side circle at 50% 50%, rgba(var(--ps-accent-rgb), 0.06) 0%, transparent 88%);
    transition: background 0.25s linear;
}
/* 鼠标跟随倾斜层 */
.pass-showcase-tilt {
    position: absolute; left: 50%; top: 50%; z-index: 2;
    transform: translate(-50%, -50%) rotateX(var(--rx)) rotateY(var(--ry));
    transform-style: preserve-3d;
    transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.pass-showcase-ensemble {
    position: relative; width: 216px; height: 268px;
    transform-style: preserve-3d;
    animation: passShowcaseFloat 6.2s ease-in-out infinite;
}
@keyframes passShowcaseFloat {
    0%, 100% { transform: translateY(0) rotateZ(-0.5deg); }
    50% { transform: translateY(-10px) rotateZ(0.5deg); }
}
/* 3D 玻璃卡片（与商店物品预览一致的质感） */
.pass-showcase-card {
    position: relative; width: 100%; height: 100%;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 16px; border-radius: 26px; overflow: hidden;
    background:
        radial-gradient(120% 90% at 14% 0%, rgba(255,255,255,0.30) 0%, rgba(255,255,255,0.08) 42%, transparent 66%),
        radial-gradient(85% 65% at 88% 102%, rgba(var(--ps-accent-rgb), 0.26) 0%, transparent 66%),
        linear-gradient(158deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.06) 52%, rgba(255,255,255,0.02) 100%);
    border: 1px solid rgba(255,255,255,0.24);
    box-shadow:
        0 30px 60px rgba(0,0,0,0.42),
        inset 0 1px 1px rgba(255,255,255,0.5),
        inset 0 -20px 30px rgba(0,0,0,0.22);
    transition: border-color 0.25s ease, box-shadow 0.25s ease, filter 0.25s ease;
    animation: passShowcaseCardIn 0.5s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes passShowcaseCardIn {
    from { opacity: 0; filter: blur(8px); transform: scale(0.96); }
    to { opacity: 1; filter: blur(0); transform: scale(1); }
}
/* 悬浮：仅在卡片本身上悬停时点亮边框与外发光，避免舞台空白区出现整块方框 */
.pass-showcase-card:hover {
    border-color: rgba(var(--ps-accent-rgb), 0.55);
    box-shadow:
        0 34px 66px rgba(0,0,0,0.48),
        0 0 64px rgba(var(--ps-accent-rgb), 0.30),
        inset 0 1px 1px rgba(255,255,255,0.55),
        inset 0 -22px 32px rgba(0,0,0,0.24);
}
.pass-showcase-sheen {
    position: absolute; inset: 0; pointer-events: none; overflow: hidden;
    background:
        radial-gradient(circle at 28% 16%, rgba(255,255,255,0.40) 0%, transparent 42%),
        linear-gradient(135deg, transparent 38%, rgba(255,255,255,0.20) 50%, transparent 62%);
    opacity: 0.85;
}
.pass-showcase-sheen::after {
    content: ''; position: absolute; top: -70%; left: -45%; width: 46%; height: 240%;
    background: linear-gradient(100deg, transparent 0%, rgba(255,255,255,0.5) 50%, transparent 100%);
    transform: rotate(16deg) translateX(-140%);
    transition: transform 0.9s cubic-bezier(0.22, 1, 0.36, 1);
}
.pass-showcase-card:hover .pass-showcase-sheen::after { transform: rotate(16deg) translateX(360%); }
.pass-showcase-icon3d {
    position: relative; width: 116px; height: 116px;
    display: flex; align-items: center; justify-content: center;
    font-size: 78px; line-height: 1;
    transform: translateZ(46px);
    filter: drop-shadow(0 14px 22px rgba(var(--ps-accent-rgb), 0.45));
    animation: passShowcaseIconFloat 5s ease-in-out infinite;
}
.pass-showcase-icon-copy,
.pass-showcase-icon-main {
    position: absolute; inset: 0;
    display: flex; align-items: center; justify-content: center;
}
.pass-showcase-icon-copy > i,
.pass-showcase-icon-main > i {
    display: inline-flex; align-items: center; justify-content: center;
    width: 1em; height: 1em; font-size: 1em; line-height: 1;
}
.pass-showcase-icon-copy.c1 { color: rgba(0,0,0,0.32); transform: translate(5px, 6px); }
.pass-showcase-icon-copy.c2 { color: rgba(0,0,0,0.18); transform: translate(10px, 12px); filter: blur(1px); }
.pass-showcase-icon-main { color: var(--ps-accent); filter: drop-shadow(0 0 18px rgba(var(--ps-accent-rgb), 0.6)); }
@keyframes passShowcaseIconFloat {
    0%, 100% { transform: translateZ(46px) translateY(0); }
    50% { transform: translateZ(46px) translateY(-8px); }
}
.pass-showcase-chips {
    display: flex; gap: 8px; position: relative; z-index: 2;
    transform: translateZ(32px);
}
.pass-showcase-chip {
    display: inline-flex; align-items: center;
    padding: 3px 11px; border-radius: 999px;
    border: 1px solid rgba(255,255,255,0.28);
    background: rgba(10,14,22,0.32);
    color: #e2e8f0; font-size: 11px; font-weight: 700; letter-spacing: 0.06em;
    white-space: nowrap;
}
/* 右上角轮换计数 */
.pass-showcase-index {
    position: absolute; right: 10px; top: 6px; z-index: 5;
    font-size: 11px; font-weight: 700; letter-spacing: 0.14em;
    color: rgba(255,255,255,0.45);
}
.pass-showcase-index::before {
    content: ''; display: inline-block; width: 18px; height: 1px;
    background: rgba(var(--ps-accent-rgb), 0.8); vertical-align: middle;
    margin-right: 7px;
}
/* 左右三角切换按钮 */
.pass-showcase-arrow {
    position: absolute; top: 50%; transform: translateY(-50%); z-index: 6;
    width: 38px; height: 38px; border-radius: 50%;
    border: 1px solid rgba(255,255,255,0.16);
    background: rgba(9,13,20,0.42); color: rgba(255,255,255,0.78);
    font-size: 18px; cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    transition: all 0.25s ease;
}
.pass-showcase-arrow.prev { left: 2px; }
.pass-showcase-arrow.next { right: 2px; }
.pass-showcase-arrow:hover {
    background: var(--ps-accent); border-color: transparent; color: #10141c;
    transform: translateY(-50%) scale(1.08);
    box-shadow: 0 0 22px rgba(var(--ps-accent-rgb), 0.55);
}
.pass-showcase-arrow:active { transform: translateY(-50%) scale(0.96); }
/* 卡片下方：物品名 + 全赛季合计数量 */
.pass-showcase-caption { flex: 0 0 auto; text-align: center; padding: 10px 6px 0; }
.pass-showcase-name {
    font-size: 14px; font-weight: 700; color: #fff;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.pass-showcase-meta { margin-top: 4px; font-size: 11px; color: rgba(255,255,255,0.45); letter-spacing: 0.04em; }
.pass-reward-card {
    flex: 0 0 350px;
    scroll-snap-align: start;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 16px; padding: 14px 16px;
    display: flex; flex-direction: column; gap: 10px;
    position: relative;
    /* 性能优化：overflow 改 visible 让可领取光晕可扩展到卡外（顶部渐变条自带圆角），
       transition 收窄避免 hover 时的额外重绘 */
    overflow: visible;
    transition: background 0.2s, border-color 0.2s, transform 0.2s;
    height: auto;
    min-height: 280px;
    /* 性能优化：离屏卡片跳过渲染与动画（120 张卡只渲染可视区附近几张） */
    content-visibility: auto;
    contain-intrinsic-size: auto 350px auto 320px;
}
.pass-reward-card::before {
    content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;
    background: linear-gradient(90deg, #d8f7ff, #6fe3ff, #3f9bff);
    border-radius: 16px 16px 0 0;
    opacity: 0.3; transition: opacity 0.2s;
}
.pass-reward-card:hover {
    background: rgba(255,255,255,0.09);
    transform: translateY(-2px);
}
.pass-reward-card:hover::before { opacity: 1; }
/* 未解锁等级：整体压暗，与已领取卡片形成明显反差 */
.pass-card-locked { opacity: 0.5; }
.pass-card-locked:hover { transform: none; }
.pass-card-claimable {
    border-color: rgba(111,227,255,0.5);
    box-shadow: 0 0 12px rgba(111,227,255,0.12);
}
/* 性能优化：光晕呼吸动画从 box-shadow 逐帧重绘改为伪元素 opacity 合成器动画
   （高等级下上百张可领取卡同时跑 box-shadow 动画是滑动卡顿的最大来源） */
.pass-card-claimable::after {
    content: ''; position: absolute; inset: -2px;
    border-radius: 16px;
    box-shadow: 0 0 24px rgba(111,227,255,0.3), 0 0 8px rgba(111,227,255,0.18);
    opacity: 0.35;
    animation: pass-glow-pulse 2s ease-in-out infinite;
    pointer-events: none;
}
@keyframes pass-glow-pulse { 0%,100%{opacity:0.25;} 50%{opacity:0.8;} }
/* 滚动期间暂停所有无限动画，进一步降低滑动时重绘压力（由 JS 滚动监听切换） */
.pass-overlay.pass-scrolling .pass-card-claimable::after,
.pass-overlay.pass-scrolling .pass-tier-state-ready,
.pass-overlay.pass-scrolling .pass-badge-live i,
.pass-overlay.pass-scrolling .pass-reward-scroll-hint { animation-play-state: paused; }
/* 已领取卡片：不再压暗，改为明亮的绿色调，清晰区别于未解锁卡片 */
.pass-card-claimed {
    opacity: 1;
    background: linear-gradient(165deg, rgba(74,222,128,0.13), rgba(34,211,238,0.06));
    border-color: rgba(74,222,128,0.45);
    box-shadow: 0 0 18px rgba(74,222,128,0.1);
}
.pass-card-claimed::before {
    background: linear-gradient(90deg, #4ade80, #22d3ee);
    opacity: 0.85;
}
.pass-card-claimed:hover { background: linear-gradient(165deg, rgba(74,222,128,0.18), rgba(34,211,238,0.09)); }
.pass-card-claimed .pass-reward-claim { background: rgba(74,222,128,0.18); color: #86efac; border-color: rgba(74,222,128,0.45); }

/* ===== EX 溢出等级卡片（120 级之后，竖线分隔） ===== */
.pass-ex-divider {
    flex: 0 0 2px;
    align-self: stretch;
    margin: 8px 4px;
    border-radius: 2px;
    background: linear-gradient(180deg, rgba(78,205,196,0) 0%, rgba(78,205,196,0.7) 18%, rgba(63,155,255,0.7) 82%, rgba(63,155,255,0) 100%);
}
.pass-reward-card-ex {
    border-color: rgba(78,205,196,0.45);
    background: linear-gradient(165deg, rgba(78,205,196,0.1), rgba(63,155,255,0.08));
}
.pass-reward-card-ex::before {
    background: linear-gradient(90deg, #4ecdc4, #3f9bff);
    opacity: 0.8;
}
/* 可领取（亮起）：青色呼吸光晕，与普通卡片的粉色光晕区分 */
.pass-reward-card-ex.pass-card-claimable {
    border-color: rgba(78,205,196,0.6);
    box-shadow: 0 0 12px rgba(78,205,196,0.14);
}
.pass-reward-card-ex.pass-card-claimable::after {
    box-shadow: 0 0 24px rgba(78,205,196,0.32), 0 0 8px rgba(78,205,196,0.2);
}
/* 已领取后回到未领取状态：轻微压暗但保持可读，等待下次溢出亮起 */
.pass-card-ex-idle { opacity: 0.78; }
.pass-level-badge.pass-level-badge-ex {
    background: linear-gradient(135deg, #4ecdc4, #3f9bff);
    display: inline-flex; align-items: center; gap: 5px;
}
.pass-ex-card-info {
    font-size: 11.5px;
    color: rgba(255,255,255,0.55);
    display: flex; align-items: center; gap: 6px;
    min-height: 18px;
    padding-right: 64px; /* 避开右上角 EX 徽章 */
}
.pass-ex-card-info i { color: #4ecdc4; flex-shrink: 0; }
.pass-reward-card-ex .pass-reward-tiers { margin-top: 8px; }

.pass-level-badge {
    position: absolute; top: 10px; right: 10px;
    font-size: 12px; font-weight: 700;
    padding: 4px 12px; border-radius: 14px;
    background: linear-gradient(135deg, #6fe3ff, #3f9bff);
    color: #fff;
}

.pass-reward-tiers {
    display: flex; flex-direction: column; gap: 8px; margin-top: 22px;
}
/* 挡位条目：免费 / 付费 */
.pass-tier {
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 12px;
    padding: 8px 10px;
    display: flex; flex-direction: column; gap: 6px;
    background: rgba(255,255,255,0.04);
    position: relative;
    transition: all 0.2s;
}
.pass-tier-free { border-left: 3px solid #3f9bff; }
.pass-tier-premium { border-left: 3px solid #f8b500; }
.pass-tier-head {
    display: flex; align-items: center; gap: 8px;
    min-height: 18px;
}
.pass-tier-tag {
    font-size: 11px; font-weight: 700; letter-spacing: 1px;
    padding: 2px 9px; border-radius: 10px;
    display: inline-flex; align-items: center; gap: 5px;
}
.pass-tier-free .pass-tier-tag { background: rgba(63,155,255,0.22); color: #b3aaff; }
.pass-tier-premium .pass-tier-tag { background: rgba(248,181,0,0.15); color: #f8b500; }
.pass-tier-state {
    margin-left: auto;
    font-size: 11px; color: rgba(255,255,255,0.4);
    display: inline-flex; align-items: center; gap: 4px;
}
.pass-tier-state-ready { color: #6fe3ff; font-weight: 600; animation: pass-pulse 1.5s infinite; }
.pass-tier-locked { opacity: 0.45; filter: grayscale(0.6); }
.pass-tier-claimable { border-color: rgba(111,227,255,0.45); background: rgba(111,227,255,0.05); }
/* 已领取挡位：保持明亮，叠加淡绿色调而非压暗 */
.pass-tier-claimed {
    opacity: 1;
    background: rgba(74,222,128,0.07);
    border-color: rgba(74,222,128,0.22);
}
.pass-tier-claimed .pass-tier-state { color: #86efac; }
.pass-slot {
    display: flex; align-items: center; gap: 10px;
    padding: 7px 10px; border-radius: 10px;
    background: rgba(255,255,255,0.07);
    border: 1px solid rgba(255,255,255,0.1);
    position: relative;
}
.pass-slot i:first-child {
    font-size: 20px; width: 32px; height: 32px;
    display: flex; align-items: center; justify-content: center;
    border-radius: 8px;
    background: rgba(255,255,255,0.12);
    flex-shrink: 0;
}
.pass-slot-qty {
    position: absolute; top: 4px; right: 8px;
    font-size: 11px; font-weight: 700; color: rgba(255,255,255,0.9);
}
.pass-slot-name {
    font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.96);
    flex: 1; padding-right: 22px; padding-left: 2px;
    white-space: normal; word-break: break-word;
    line-height: 1.25;
    text-shadow: 0 1px 2px rgba(0,0,0,0.25);
}
/* 已领取物品槽：不透明、绿色提亮，文字保持高可读 */
.pass-slot-claimed {
    opacity: 1;
    background: rgba(74,222,128,0.1);
    border-color: rgba(74,222,128,0.22);
}
.pass-slot-claimed i:first-child { background: rgba(74,222,128,0.16); }
.pass-slot-locked-mask {
    position: absolute; inset: 0;
    /* 性能优化：去掉每个锁定槽位的 backdrop-filter，改用更深的半透明底色 */
    background: rgba(4, 18, 34, 0.72);
    border-radius: 10px;
    display: flex; align-items: center; justify-content: center;
    font-size: 17px; color: rgba(255,255,255,0.5);
}
/* 可点击物品槽（弹出物品详情弹窗） */
.pass-slot-clickable { cursor: pointer; transition: background 0.15s, border-color 0.15s; }
.pass-slot-clickable:hover { background: rgba(255,255,255,0.13); border-color: rgba(111,227,255,0.45); }
.pass-slot-clickable.pass-slot-claimed:hover { background: rgba(74,222,128,0.16); border-color: rgba(74,222,128,0.4); }

/* ===== Tasks ===== */
/* 子标签：内联在「通行证任务」右侧，点击 Tab 后从左到右滑出 */
.pass-subtabs-inline {
    display: none;
    flex-direction: row; align-items: center; gap: 6px;
    margin-left: 4px;
}
.pass-subtabs-inline.pass-subtabs-inline-active {
    display: flex;
    animation: pass-subtabs-slide-out 0.32s cubic-bezier(0.32, 0.72, 0.24, 1);
}
@keyframes pass-subtabs-slide-out {
    from { opacity: 0; transform: translateX(-12px); clip-path: inset(0 100% 0 0); }
    to   { opacity: 1; transform: translateX(0);    clip-path: inset(0 0 0 0); }
}
.pass-subtab {
    padding: 8px 18px; border-radius: 20px;
    font-size: 13px; font-weight: 600;
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.1);
    color: rgba(255,255,255,0.6);
    cursor: pointer; display: flex; align-items: center; gap: 6px;
    transition: all 0.2s;
    white-space: nowrap;
}
.pass-subtab:hover { color: #fff; border-color: rgba(111,227,255,0.5); }
.pass-subtab.active {
    background: linear-gradient(135deg, rgba(111,227,255,0.2), rgba(63,155,255,0.2));
    border-color: #6fe3ff; color: #fff;
}
/* 子条目悬浮气泡：悬浮于经验值进度条下方、对应条目上方，常驻显示直至切换到无子条目的条目 */
.pass-subtab-bubble {
    position: absolute;
    left: 0; bottom: 0;
    z-index: 18;
    display: flex; align-items: center;
    padding: 8px 10px;
    border-radius: 16px;
    background: linear-gradient(160deg, rgba(19,42,68,0.97), rgba(9,23,40,0.97));
    border: 1px solid rgba(111,227,255,0.28);
    box-shadow: 0 16px 36px rgba(0,0,0,0.45), 0 0 26px rgba(111,227,255,0.12);
    max-width: calc(100% - 24px);
    box-sizing: border-box;
    opacity: 0; visibility: hidden; pointer-events: none;
    transform: translate(-50%, 6px);
    transition: opacity 0.22s ease, transform 0.22s ease, visibility 0.22s ease;
}
.pass-subtab-bubble.pass-subtab-bubble-show {
    opacity: 1; visibility: visible; pointer-events: auto;
    transform: translate(-50%, 0);
}
.pass-subtab-bubble-inner { display: flex; align-items: center; gap: 8px; }
/* 气泡内子标签：不再左右滑出，仅随气泡整体淡入淡出 */
.pass-subtab-bubble .pass-subtabs-inline { margin-left: 0; width: auto; flex-wrap: nowrap; }
.pass-subtab-bubble .pass-subtabs-inline.pass-subtabs-inline-active { animation: none; }
/* 指向下方条目的气泡小箭头 */
.pass-subtab-bubble-arrow {
    position: absolute; bottom: -6px; left: 50%;
    width: 12px; height: 12px;
    background: rgba(11,26,45,0.97);
    border-right: 1px solid rgba(111,227,255,0.28);
    border-bottom: 1px solid rgba(111,227,255,0.28);
    transform: translateX(-50%) rotate(45deg);
    pointer-events: none;
}
/* 任务页刷新倒计时标签（位于 Tab 栏右侧工具组） */
.pass-refresh-hint {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 14px;
    border-radius: 20px;
    font-size: 12px; font-weight: 600;
    color: #f8b500;
    background: rgba(248,181,0,0.1);
    border: 1px solid rgba(248,181,0,0.3);
    white-space: nowrap;
}
.pass-refresh-hint i { font-size: 11px; }
/* ===== 每周事项（8 周） ===== */
/* 周次子标签容器：固定窗口，每页 3 个周次按钮 + 左右翻页箭头，不滚动不换行。
   注意：此处不设置 display——未激活时由 .pass-subtabs-inline 的 display:none 生效，
   激活时由 .pass-subtabs-inline.pass-subtabs-inline-active 的 display:flex 生效。 */
.pass-weekly12-subtabs-inline {
    flex-direction: row; align-items: center;
    gap: 8px;
    max-width: 100%;
}
/* 左右翻页箭头按钮 */
.pass-week12-page-btn {
    flex-shrink: 0;
    width: 34px; height: 34px;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 50%;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.12);
    color: rgba(255,255,255,0.75);
    font-size: 12px; cursor: pointer;
    transition: all 0.2s;
}
.pass-week12-page-btn:hover:not(:disabled) {
    color: #fff;
    border-color: rgba(111,227,255,0.6);
    background: rgba(111,227,255,0.18);
}
.pass-week12-page-btn:disabled { opacity: 0.3; cursor: not-allowed; }
/* 末页占位：不可见但保留等宽槽位，固定按钮数量与箭头位置 */
.pass-subtab-placeholder {
    visibility: hidden;
    pointer-events: none;
}
/* 距下一次更新倒计时标签（位于顶部 Tab 栏内，随周次子标签一同滑出） */
.pass-weekly12-countdown-intab {
    margin-left: 6px;
    align-self: center;
    animation: pass-subtabs-slide-out 0.32s cubic-bezier(0.32, 0.72, 0.24, 1);
}
/* 距下一次更新倒计时标签 */
.pass-weekly12-countdown {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 14px;
    border-radius: 20px;
    font-size: 12px; font-weight: 600;
    color: #6aa5ff;
    background: rgba(106,165,255,0.1);
    border: 1px solid rgba(106,165,255,0.3);
    white-space: nowrap;
}
.pass-weekly12-countdown i { font-size: 11px; }

/* ===== 赛季任务 · 限时任务 ===== */
/* 阶段提示：显示下一次限时任务追加时间（横跨整行） */
.pass-limited-note {
    grid-column: 1 / -1;
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
    padding: 10px 14px;
    border-radius: 12px;
    background: rgba(248,181,0,0.08);
    border: 1px solid rgba(248,181,0,0.3);
    font-size: 12px; color: rgba(255,255,255,0.72);
}
.pass-limited-note i { color: #f8b500; }
.pass-limited-note b { color: #ffd93d; font-weight: 700; }
.pass-limited-note-open { background: rgba(74,222,128,0.08); border-color: rgba(74,222,128,0.3); }
.pass-limited-note-open i { color: #4ade80; }
/* 未开放阶段占位：仅展示开放时间，不展示任务内容 */
.pass-limited-lock {
    grid-column: 1 / -1;
    display: flex; align-items: center; gap: 16px;
    padding: 22px 20px;
    border-radius: 14px;
    border: 1px dashed rgba(255,255,255,0.2);
    background: rgba(255,255,255,0.03);
}
.pass-limited-lock-icon {
    width: 44px; height: 44px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: 17px; color: rgba(255,255,255,0.5);
    border-radius: 12px;
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.1);
}
.pass-limited-lock-info { min-width: 0; }
.pass-limited-lock-title { font-size: 13.5px; font-weight: 700; color: rgba(255,255,255,0.85); }
.pass-limited-lock-desc { font-size: 11.5px; color: rgba(255,255,255,0.5); line-height: 1.6; margin-top: 4px; }
.pass-limited-lock-desc b { color: #ffd93d; }
/* 阶段分类：每个阶段上下排列，阶段内任务按网格排列 */
.pass-limited-phase {
    grid-column: 1 / -1;
    display: flex; flex-direction: column; gap: 10px;
}
.pass-limited-phase-head {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    padding: 10px 14px;
    border-radius: 12px;
    background: rgba(111,227,255,0.06);
    border: 1px solid rgba(111,227,255,0.18);
}
.pass-limited-phase-title { display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 700; color: #fff; }
.pass-limited-phase-title i { color: #6fe3ff; }
.pass-limited-phase-sub { font-size: 11.5px; color: rgba(255,255,255,0.45); }
.pass-limited-phase-state {
    margin-left: auto;
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 11.5px; font-weight: 700;
    padding: 3px 10px; border-radius: 999px;
}
.pass-limited-phase-state.open { color: #4ade80; background: rgba(74,222,128,0.12); border: 1px solid rgba(74,222,128,0.3); }
.pass-limited-phase-state.locked { color: rgba(255,255,255,0.6); background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.14); }
.pass-limited-phase-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }

/* ===== 等级提速 ===== */
.pass-boost-header {
    display: flex; align-items: center; justify-content: flex-end;
    margin-bottom: 14px;
}
/* 等待期提示卡片 */
.pass-boost-wait {
    margin: 24px auto;
    max-width: 560px;
    width: 100%;
    text-align: center;
    padding: 44px 32px;
    border-radius: 18px;
    background: linear-gradient(160deg, rgba(255,159,67,0.1), rgba(120,72,200,0.12));
    border: 1px solid rgba(255,159,67,0.35);
    box-shadow: 0 0 50px rgba(255,159,67,0.08) inset;
}
/* 等待卡片置于横向奖励网格中时：固定 560px 基准并水平居中（左右 auto margin 吸收剩余空间），
   允许收缩以适配窄屏；不触发网格横向滚动 */
.pass-rewards-grid > .pass-boost-wait {
    flex: 0 1 560px;
    margin: 24px auto;
}
.pass-boost-wait-icon {
    width: 72px; height: 72px;
    margin: 0 auto 18px;
    display: flex; align-items: center; justify-content: center;
    border-radius: 50%;
    font-size: 30px; color: #ffa94d;
    background: rgba(255,159,67,0.14);
    border: 1px solid rgba(255,159,67,0.4);
    animation: passBoostWaitPulse 2s ease-in-out infinite;
}
@keyframes passBoostWaitPulse {
    0%, 100% { box-shadow: 0 0 0 0 rgba(255,159,67,0.35); }
    50%      { box-shadow: 0 0 0 14px rgba(255,159,67,0); }
}
.pass-boost-wait-title { font-size: 20px; font-weight: 700; margin-bottom: 10px; }
.pass-boost-wait-desc {
    font-size: 15px; color: rgba(255,255,255,0.85);
    margin-bottom: 14px;
}
.pass-boost-wait-desc b {
    color: #ffa94d; font-size: 20px; font-weight: 800;
    padding: 0 2px;
}
.pass-boost-wait-note {
    display: inline-block;
    font-size: 12.5px; line-height: 1.7; color: rgba(255,255,255,0.55);
    padding-top: 12px;
    border-top: 1px solid rgba(255,255,255,0.08);
}

/* 任务列表：横向一行四个长方形任务卡片，行数向下扩展（通行证任务 / 每周事项 / 等级提速共用） */
.pass-tasks-list { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; align-content: start; }
/* 占位提示（赛季锁定卡片 / 赛季横幅 / 提速等待卡片）横跨整行 */
.pass-tasks-list > .pass-season-banner,
.pass-tasks-list > .pass-boost-wait { grid-column: 1 / -1; }
.pass-task-item {
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px; padding: 12px 14px;
    display: flex; flex-direction: column; gap: 8px;
    transition: all 0.2s;
    min-width: 0;
}
.pass-task-item.pass-task-ready { border-color: rgba(74,222,128,0.5); background: rgba(74,222,128,0.08); }
.pass-task-item.pass-task-done { opacity: 0.65; }
/* 任务项：赛季未开始锁定态 */
.pass-task-item.pass-task-locked { opacity: 0.5; }
.pass-task-item.pass-task-locked .pass-task-bar-fill { background: rgba(255,255,255,0.25); }
.pass-task-title { display: flex; align-items: center; gap: 8px; }
.pass-task-title > i:first-child { color: #6fe3ff; font-size: 15px; flex-shrink: 0; }
.pass-task-item.pass-task-ready .pass-task-title > i:first-child { color: #4ade80; }
.pass-task-name { font-size: 13.5px; font-weight: 600; flex: 1; min-width: 0; }
.pass-task-exp-tag {
    font-size: 11px; font-weight: 700; color: #f8b500;
    background: rgba(248,181,0,0.15);
    padding: 3px 8px; border-radius: 10px;
    display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0;
}
.pass-task-desc { font-size: 11.5px; color: rgba(255,255,255,0.5); line-height: 1.5; min-height: 34px; }
.pass-task-bar-wrap { display: flex; align-items: center; gap: 8px; }
.pass-task-bar {
    flex: 1; height: 7px; background: rgba(255,255,255,0.08);
    border-radius: 4px; overflow: hidden;
}
.pass-task-bar-fill {
    height: 100%; background: linear-gradient(90deg, #6fe3ff, #3f9bff);
    border-radius: 4px; transition: width 0.3s ease;
}
.pass-task-bar-text { font-size: 11px; color: rgba(255,255,255,0.5); min-width: 46px; text-align: right; }
.pass-task-item.pass-task-ready .pass-task-bar-fill { background: linear-gradient(90deg, #4ade80, #22c55e); }
/* 卡片内按钮贴底，保证同一行卡片按钮对齐 */
.pass-task-item > .pass-btn { margin-top: auto; width: 100%; font-size: 12px; padding: 8px 10px; }

/* ===== Footer ===== */
.pass-footer-hint {
    text-align: center; padding: 8px;
    font-size: 11px; color: rgba(255,255,255,0.25);
    border-top: 1px solid rgba(255,255,255,0.04);
    flex-shrink: 0;
}

/* ===== 休赛期：隐藏全部内容，仅保留关闭 / 开发者调试按钮与底部条骨架 ===== */
.pass-offseason .pass-header-left,
.pass-offseason .pass-hero,
.pass-offseason .pass-tabs,
.pass-offseason .pass-content-scroll {
    display: none !important;
}
/* 左侧标题隐藏后 space-between 失效，改为右对齐，保证右上角按钮组位置不变 */
.pass-offseason .pass-header { justify-content: flex-end; }
/* 休赛期底部条不再显示赛季信息（保留边框与高度占位） */
.pass-offseason .pass-footer-hint > span {
    visibility: hidden;
}
/* 休赛期居中提示卡片：绝对居中于容器，复用 pass-boost-wait 视觉 */
.pass-offseason-msg {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(560px, 86%);
    text-align: center;
    padding: 44px 32px;
    border-radius: 18px;
    background: linear-gradient(160deg, rgba(255,159,67,0.1), rgba(120,72,200,0.12));
    border: 1px solid rgba(255,159,67,0.35);
    box-shadow: 0 0 50px rgba(255,159,67,0.08) inset;
    z-index: 5;
    animation: pass-offseason-in 0.4s cubic-bezier(0.32, 0.72, 0.24, 1);
}
@keyframes pass-offseason-in {
    from { opacity: 0; transform: translate(-50%, -46%); }
    to   { opacity: 1; transform: translate(-50%, -50%); }
}
.pass-offseason .pass-container { position: relative; }

/* ===== Modal 弹窗 ===== */
.pass-modal-overlay {
    position: absolute; inset: 0;
    background: rgba(4, 18, 34, 0.85);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    display: flex; align-items: center; justify-content: center;
    z-index: 10;
}
.pass-modal-box {
    background: linear-gradient(160deg, rgba(30,20,50,0.98), rgba(15,10,30,0.98));
    border: 1px solid rgba(111,227,255,0.3);
    border-radius: 20px; padding: 28px 32px;
    width: 90%; max-width: 460px;
    box-shadow: 0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(111,227,255,0.15);
    animation: pass-modal-pop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.pass-modal-box-sm { max-width: 400px; }
.pass-modal-box-lg { max-width: 560px; max-height: 80vh; display: flex; flex-direction: column; }
.pass-modal-box-xl { max-width: 880px; }
@keyframes pass-modal-pop { 0%{transform:scale(0.8);opacity:0;} 100%{transform:scale(1);opacity:1;} }
.pass-modal-title {
    font-size: 20px; font-weight: 700;
    background: linear-gradient(90deg, #6fe3ff, #f8b500);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
    margin-bottom: 6px;
}
.pass-modal-subtitle { font-size: 12px; color: rgba(255,255,255,0.45); margin-bottom: 20px; }
.pass-modal-body { display: flex; flex-direction: column; gap: 16px; overflow-y: auto; }
.pass-modal-box-lg .pass-modal-body { flex: 1; min-height: 0; }
.pass-modal-footer {
    display: flex; justify-content: flex-end; gap: 10px;
    margin-top: 24px; padding-top: 16px;
    border-top: 1px solid rgba(255,255,255,0.08);
}
.pass-modal-footer .pass-btn { padding: 10px 24px; font-size: 14px; }

/* ===== 回顾历史赛季 ===== */
/* 左上角「回顾」按钮（进行中徽章左侧，与徽章同风格的胶囊小按钮） */
.pass-season-switch-btn {
    padding: 5px 14px; border-radius: 20px;
    font-size: 12px; font-weight: 600;
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(111,227,255,0.12); color: #9fefff;
    border: 1px solid rgba(111,227,255,0.35);
    cursor: pointer; transition: all 0.2s;
    flex-shrink: 0;
}
.pass-season-switch-btn:hover {
    background: rgba(111,227,255,0.25); color: #fff;
    border-color: #6fe3ff;
}
/* 更换赛季弹窗：宽且长的宽版弹窗 */
.pass-modal-box-season {
    width: 94%; max-width: 980px;
    max-height: 84vh;
    display: flex; flex-direction: column;
}
.pass-modal-box-season .pass-modal-body { overflow-y: auto; }
.pass-season-rail { margin-top: 16px; }
/* 赛季块状卡片：单行横向排列，超出时可横向滚动（支持滚轮 / 左右按钮） */
.pass-season-grid {
    display: flex;
    flex-direction: row;
    flex-wrap: nowrap;
    gap: 18px;
    overflow-x: auto;
    overflow-y: hidden;
    padding-bottom: 6px;
    scroll-behavior: smooth;
    scrollbar-width: none;
    -ms-overflow-style: none;
}
.pass-season-grid::-webkit-scrollbar { display: none; }
/* 右下角左右切换按钮 */
.pass-season-nav {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 10px;
    margin-top: 14px;
}
.pass-season-nav-btn {
    width: 38px; height: 38px;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 50%;
    border: 1px solid rgba(111,227,255,0.35);
    background: rgba(111,227,255,0.10);
    color: #9fefff;
    font-size: 18px;
    cursor: pointer;
    transition: all 0.2s;
}
.pass-season-nav-btn:hover:not(:disabled) {
    background: rgba(111,227,255,0.24);
    color: #fff;
    border-color: #6fe3ff;
}
.pass-season-nav-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
}
/* 赛季块状卡片：矩形大块，主题背景 + 左上时间 + 左下标题 + 右下状态 */
.pass-season-card {
    position: relative;
    /* 保持与旧版两列网格一致的卡片尺寸，仅改为单行横向排列 */
    flex: 0 0 calc((100% - 18px) / 2);
    height: 216px;
    border-radius: 18px;
    border: 1px solid rgba(255,255,255,0.1);
    overflow: hidden;
    cursor: pointer;
    transition: border-color 0.25s, box-shadow 0.32s cubic-bezier(0.22, 1, 0.36, 1);
}
.pass-season-card:hover {
    transform: none;
    border-color: rgba(111,227,255,0.55);
    box-shadow: 0 0 0 1px rgba(111,227,255,0.25), 0 0 32px rgba(111,227,255,0.35), 0 0 60px rgba(63,155,255,0.22);
}
.pass-season-card-current {
    border-color: rgba(111,227,255,0.6);
    box-shadow: 0 0 0 1px rgba(111,227,255,0.35), 0 0 30px rgba(111,227,255,0.12) inset;
}
/* 左上角起止时间标签 */
.pass-season-card-times {
    position: absolute; left: 16px; top: 14px;
    display: flex; flex-direction: column; gap: 6px;
    z-index: 2;
}
.pass-season-card-time {
    font-size: 11.5px; color: rgba(255,255,255,0.75);
    background: rgba(10,6,20,0.5);
    border: 1px solid rgba(255,255,255,0.08);
    padding: 4px 10px; border-radius: 10px;
    display: inline-flex; align-items: center; gap: 6px;
    width: fit-content;
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
}
.pass-season-card-time i { font-size: 9px; opacity: 0.8; }
/* 背景空白区装饰：主题色大图标（弱化居中偏右） */
.pass-season-card-deco {
    position: absolute; right: 26px; top: 50%;
    transform: translateY(-58%);
    font-size: 88px; opacity: 0.16;
    z-index: 1;
    pointer-events: none;
    text-shadow: 0 0 40px currentColor;
}
/* 底部信息行：左下标题组 + 右下状态徽章 */
.pass-season-card-bottom {
    position: absolute; left: 0; right: 0; bottom: 0;
    display: flex; justify-content: space-between; align-items: flex-end;
    gap: 12px;
    padding: 14px 16px;
    background: linear-gradient(180deg, rgba(10,6,20,0) 0%, rgba(10,6,20,0.72) 60%);
    z-index: 2;
}
.pass-season-card-namegroup { min-width: 0; }
.pass-season-card-name {
    font-size: 17px; font-weight: 700; color: #fff;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.pass-season-card-nameen {
    font-size: 11px; color: rgba(255,255,255,0.5);
    margin-top: 3px;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.pass-season-card-state { flex-shrink: 0; }
/* 未开放赛季卡片：不再居中显示「敬请期待」，改为左下角显示 */
.pass-season-card-locked { cursor: default; }
.pass-season-card-locked:hover { transform: none; border-color: rgba(255,255,255,0.1); box-shadow: none; }
.pass-season-card-locked .pass-season-card-time { color: rgba(255,255,255,0.55); }
.pass-season-card-name-locked {
    font-size: 18px; font-weight: 700; letter-spacing: 8px;
    color: rgba(255,255,255,0.5);
}
/* 赛季卡片右上角完成度标签（金色渐变，可点击） */
.pass-season-card-completion {
    position: absolute; top: 14px; right: 14px;
    display: inline-flex; align-items: center; gap: 6px;
    padding: 5px 12px;
    font-size: 11.5px; font-weight: 700;
    color: #fff;
    background: linear-gradient(135deg, #ffd86b, #ffb347, #ff9d2e);
    border-radius: 14px;
    box-shadow: 0 2px 10px rgba(255, 179, 71, 0.55), 0 0 14px rgba(255, 179, 71, 0.25);
    cursor: pointer;
    z-index: 3;
    transition: transform 0.2s, box-shadow 0.2s;
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
}
.pass-season-card-completion i { font-size: 10px; }
.pass-season-card-completion:hover {
    transform: scale(1.06);
    box-shadow: 0 3px 14px rgba(255, 179, 71, 0.7), 0 0 22px rgba(255, 179, 71, 0.4);
}
/* 赛季完成度弹窗（与公告弹窗共用 .pass-ann-head + .pass-ann-close） */
.pass-modal-box-season-progress {
    width: 94%; max-width: 1180px;
    max-height: 82vh;
    display: flex; flex-direction: column;
}
.pass-season-progress-body {
    flex: 1; min-height: 0;
    overflow-y: auto;
    padding: 4px 2px 8px;
}
/* 弹窗内 body 的滚动条保持项目通用粉色渐变 */
.pass-season-progress-body::-webkit-scrollbar { width: 6px; }
.pass-season-progress-body::-webkit-scrollbar-track { background: rgba(255,255,255,0.03); border-radius: 4px; }
.pass-season-progress-body::-webkit-scrollbar-thumb {
    background: linear-gradient(180deg, #6fe3ff, #3f9bff);
    border-radius: 4px;
}
@media (max-width: 768px) {
    .pass-season-grid { grid-template-columns: 1fr; }
    .pass-season-card { height: 180px; }
}

/* ===== 通行证公告 ===== */
/* 左上角「手册」按钮（「回顾」按钮左侧，同风格胶囊小按钮，金色系区分） */
.pass-announcement-btn {
    padding: 5px 14px; border-radius: 20px;
    font-size: 12px; font-weight: 600;
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(248,181,0,0.12); color: #f8c74a;
    border: 1px solid rgba(248,181,0,0.35);
    cursor: pointer; transition: all 0.2s;
    flex-shrink: 0;
}
.pass-announcement-btn:hover {
    background: rgba(248,181,0,0.25); color: #fff;
    border-color: #f8b500;
}
/* 公告弹窗：宽且长的长版弹窗（高度较低、宽度更长） */
.pass-modal-box-announcement {
    width: 94%; max-width: 1240px;
    height: 70vh;
    display: flex; flex-direction: column;
}
/* 弹窗头部：左侧标题组 + 右上角关闭按钮 */
.pass-ann-head {
    display: flex; justify-content: space-between; align-items: flex-start;
    gap: 16px;
    flex-shrink: 0;
}
.pass-ann-head .pass-modal-subtitle { margin-bottom: 0; }
/* 手册标题行：标题 + 赛季切换按钮（多级菜单） */
.pass-ann-title-row {
    display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
}
.pass-ann-season-select { position: relative; }
.pass-ann-season-btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 6px 12px; border-radius: 999px;
    font-size: 12px; font-weight: 600;
    color: #d8f7ff;
    background: rgba(111,227,255,0.12);
    border: 1px solid rgba(111,227,255,0.35);
    cursor: pointer;
    transition: background 0.2s, border-color 0.2s, box-shadow 0.2s;
}
.pass-ann-season-btn:hover {
    background: rgba(111,227,255,0.22);
    border-color: #6fe3ff;
    box-shadow: 0 0 16px rgba(111,227,255,0.28);
}
.pass-ann-season-arrow { font-size: 10px; transition: transform 0.2s; }
.pass-ann-season-menu {
    position: absolute; top: calc(100% + 8px); left: 0;
    min-width: 240px;
    display: none;
    flex-direction: column; gap: 4px;
    padding: 8px;
    border-radius: 12px;
    background: rgba(6, 24, 42, 0.98);
    border: 1px solid rgba(111,227,255,0.28);
    box-shadow: 0 18px 44px rgba(0,0,0,0.55);
    z-index: 20;
}
.pass-ann-season-menu-open { display: flex; }
.pass-ann-season-item {
    display: grid;
    grid-template-columns: 18px 1fr auto;
    grid-template-areas: 'icon label tag' 'icon name name';
    align-items: center;
    column-gap: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    background: transparent;
    border: 1px solid transparent;
    color: rgba(255,255,255,0.85);
    text-align: left;
    cursor: pointer;
    transition: background 0.18s, border-color 0.18s;
}
.pass-ann-season-item:hover { background: rgba(111,227,255,0.12); }
.pass-ann-season-item-active {
    background: rgba(111,227,255,0.16);
    border-color: rgba(111,227,255,0.45);
}
.pass-ann-season-item-icon { grid-area: icon; color: #6fe3ff; font-size: 13px; }
.pass-ann-season-item-label { grid-area: label; font-size: 12px; font-weight: 700; }
.pass-ann-season-item-name { grid-area: name; font-size: 11px; color: rgba(255,255,255,0.5); }
.pass-ann-season-item-tag {
    grid-area: tag; font-size: 10px; font-weight: 700;
    color: #8fe0ff; padding: 1px 6px; border-radius: 999px;
    background: rgba(111,227,255,0.16);
}
.pass-ann-close {
    width: 34px; height: 34px; border-radius: 50%;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.1);
    color: rgba(255,255,255,0.7);
    cursor: pointer; font-size: 15px;
    transition: all 0.2s;
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0;
}
.pass-ann-close:hover {
    background: rgba(111,227,255,0.2);
    border-color: #6fe3ff; color: #fff;
    transform: rotate(90deg);
}
/* 双栏布局：左 1/4 公告选择区 + 竖线格挡 + 右 3/4 公告内容区 */
.pass-ann-layout {
    flex: 1; min-height: 0;
    margin-top: 16px;
    display: flex; align-items: stretch;
}
/* 左侧：公告选择区，长方形块状按钮竖向排版 */
.pass-ann-list {
    flex: 0 0 25%;
    min-width: 0;
    display: flex; flex-direction: column;
    gap: 8px;
    overflow-y: auto;
    padding-right: 4px;
}
/* 左侧分类小标题（系统公告 / 规则说明） */
.pass-ann-cat {
    font-size: 11px; font-weight: 600;
    color: rgba(255,255,255,0.45);
    letter-spacing: 1px;
    padding: 2px 2px 0;
    display: inline-flex; align-items: center; gap: 6px;
    user-select: none;
}
.pass-ann-cat:not(:first-child) { margin-top: 8px; }
.pass-ann-cat i { font-size: 10px; color: rgba(111,227,255,0.7); }
.pass-ann-item {
    display: flex; flex-direction: column; align-items: flex-start; gap: 4px;
    padding: 9px 13px;
    border-radius: 10px;
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.1);
    color: rgba(255,255,255,0.85);
    cursor: pointer; text-align: left;
    transition: all 0.2s;
    flex-shrink: 0;
    font-family: inherit;
}
.pass-ann-item:hover {
    background: rgba(111,227,255,0.1);
    border-color: rgba(111,227,255,0.4);
}
.pass-ann-item-active {
    background: rgba(111,227,255,0.16);
    border-color: rgba(111,227,255,0.55);
    box-shadow: 0 0 18px rgba(111,227,255,0.12) inset;
}
.pass-ann-item-title {
    font-size: 12.5px; font-weight: 600; line-height: 1.4;
    color: rgba(255,255,255,0.85);
}
.pass-ann-item-active .pass-ann-item-title { color: #9fefff; }
.pass-ann-item-date {
    font-size: 10.5px; color: rgba(255,255,255,0.4);
    display: inline-flex; align-items: center; gap: 5px;
}
.pass-ann-item-date i { font-size: 9px; }
/* 中间：竖线格挡 */
.pass-ann-divider {
    flex: 0 0 1px;
    background: rgba(255,255,255,0.12);
    margin: 0 22px;
    border-radius: 1px;
}
/* 右侧：公告内容区 */
.pass-ann-content {
    flex: 1; min-width: 0;
    overflow-y: auto;
    padding-right: 8px;
    font-size: 13.5px; line-height: 1.8;
    color: rgba(255,255,255,0.8);
}
/* 公告正文标题：字号比正文大一些 */
.pass-ann-content h2 {
    font-size: 22px; font-weight: 700; line-height: 1.4;
    color: #fff;
    margin: 0 0 14px;
    padding-bottom: 12px;
    border-bottom: 1px solid rgba(111,227,255,0.25);
}
.pass-ann-content h3 {
    font-size: 16.5px; font-weight: 600;
    color: #9fefff;
    margin: 20px 0 8px;
}
.pass-ann-content p { margin: 0 0 10px; }
.pass-ann-content ul { margin: 0 0 12px; padding-left: 20px; }
.pass-ann-content li { margin-bottom: 6px; }
.pass-ann-content strong { color: #f8b500; }
.pass-ann-empty {
    padding: 24px 12px;
    text-align: center;
    font-size: 12.5px; color: rgba(255,255,255,0.4);
}
/* 弹窗内自定义滚动条：与通行证主题一致的细滚动条（左侧列表 / 右侧内容共用） */
.pass-ann-list::-webkit-scrollbar,
.pass-ann-content::-webkit-scrollbar { width: 6px; }
.pass-ann-list::-webkit-scrollbar-track,
.pass-ann-content::-webkit-scrollbar-track {
    background: rgba(255,255,255,0.03);
    border-radius: 3px;
}
.pass-ann-list::-webkit-scrollbar-thumb,
.pass-ann-content::-webkit-scrollbar-thumb {
    background: linear-gradient(180deg, #6fe3ff, #3f9bff);
    border-radius: 3px;
}
.pass-ann-list::-webkit-scrollbar-thumb:hover,
.pass-ann-content::-webkit-scrollbar-thumb:hover {
    background: linear-gradient(180deg, #ff87b3, #4f9dff);
}
/* Firefox：细滚动条 + 主题色滑块 */
.pass-ann-list, .pass-ann-content {
    scrollbar-width: thin;
    scrollbar-color: #6fe3ff rgba(255,255,255,0.03);
}
@media (max-width: 768px) {
    /* 移动端：双栏改上下堆叠，竖线改横线 */
    .pass-modal-box-announcement { height: 76vh; }
    .pass-ann-layout { flex-direction: column; }
    .pass-ann-list { flex: 0 0 auto; max-height: 30%; }
    .pass-ann-divider { flex: 0 0 1px; margin: 14px 0; }
    .pass-ann-content h2 { font-size: 19px; }
    .pass-ann-content h3 { font-size: 15px; }
}

/* ===== 奖励结算弹窗（宽版，领取/购买后统一展示获得物品） ===== */
.pass-modal-box-rewards {
    width: 94%; max-width: 1060px;
    max-height: 86vh;
    display: flex; flex-direction: column;
}
.pass-reward-result-head {
    display: flex; align-items: center; gap: 16px;
    margin-bottom: 22px;
}
.pass-reward-result-medal {
    width: 58px; height: 58px; flex-shrink: 0;
    border-radius: 16px;
    display: flex; align-items: center; justify-content: center;
    font-size: 26px;
}
.pass-reward-result-headtext { min-width: 0; }
.pass-reward-result-headtext .pass-modal-title { margin-bottom: 4px; }
.pass-reward-result-headtext .pass-modal-subtitle { margin-bottom: 0; font-size: 13px; }
.pass-reward-result-body {
    flex: 1; min-height: 0;
    display: flex; flex-direction: row; flex-wrap: wrap;
    gap: 14px;
    align-content: flex-start;
}
.pass-reward-result-card {
    flex: 0 0 148px;
    display: flex; flex-direction: column; align-items: center;
    gap: 8px;
    padding: 18px 12px 16px;
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 14px;
    transition: transform 0.2s, box-shadow 0.2s;
}
.pass-reward-result-card:hover {
    transform: translateY(-3px);
    box-shadow: 0 8px 24px rgba(0,0,0,0.35);
}
.pass-reward-result-iconb {
    width: 56px; height: 56px;
    border-radius: 14px;
    display: flex; align-items: center; justify-content: center;
    font-size: 26px;
}
.pass-reward-result-name {
    font-size: 13px; font-weight: 600; color: rgba(255,255,255,0.9);
    text-align: center; line-height: 1.35;
}
.pass-reward-result-qty {
    font-size: 15px; font-weight: 700;
    background: linear-gradient(90deg, #6fe3ff, #f8b500);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
}
.pass-reward-result-level { border-color: rgba(111,227,255,0.45); }
.pass-reward-result-coin { border-color: rgba(255,217,61,0.4); }
.pass-reward-result-note {
    flex: 1 1 100%;
    display: flex; align-items: center; gap: 10px;
    padding: 14px 18px;
    background: rgba(192,132,252,0.08);
    border: 1px solid rgba(192,132,252,0.28);
    border-radius: 12px;
    font-size: 13px; line-height: 1.6; color: rgba(255,255,255,0.8);
}
.pass-reward-result-note i { color: #62c8ff; font-size: 16px; flex-shrink: 0; }
.pass-reward-result-footer { justify-content: center; }
.pass-reward-result-footer .pass-btn { min-width: 160px; padding: 11px 28px; }
@media (max-width: 768px) {
    .pass-reward-result-card { flex: 0 0 calc(33.333% - 10px); }
    .pass-reward-result-iconb { width: 46px; height: 46px; font-size: 22px; }
    .pass-reward-result-name { font-size: 12px; }
}

/* 购买等级控制 */
.pass-buylevel-control { display: flex; align-items: center; justify-content: center; gap: 14px; }
.pass-step-btn {
    width: 40px; height: 40px; border-radius: 10px;
    background: rgba(255,255,255,0.08);
    border: 1px solid rgba(255,255,255,0.15);
    color: #fff; font-size: 16px; cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    transition: all 0.2s;
}
.pass-step-btn:hover { background: rgba(111,227,255,0.2); border-color: #6fe3ff; }
.pass-buylevel-input {
    width: 90px; height: 44px; text-align: center;
    background: rgba(255,255,255,0.06);
    border: 2px solid rgba(111,227,255,0.4);
    border-radius: 10px; color: #fff;
    font-size: 22px; font-weight: 700;
    outline: none;
}
.pass-buylevel-input::-webkit-inner-spin-button,
.pass-buylevel-input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
.pass-buylevel-info {
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px; padding: 14px 18px;
    display: flex; flex-direction: column; gap: 10px;
}
.pass-buylevel-row {
    display: flex; justify-content: space-between; align-items: center;
    font-size: 14px; color: rgba(255,255,255,0.6);
}
.pass-buylevel-row span:last-child { font-weight: 600; color: rgba(255,255,255,0.85); }
.pass-buylevel-cost {
    border-top: 1px solid rgba(255,255,255,0.08); padding-top: 10px;
    font-size: 16px;
}
.pass-buylevel-cost span:last-child { color: #ffd93d; font-weight: 700; font-size: 18px; }
.pass-buylevel-warn {
    background: rgba(239,68,68,0.12);
    border: 1px solid rgba(239,68,68,0.3);
    color: #f87171;
    padding: 10px 14px; border-radius: 10px;
    font-size: 13px; text-align: center;
}

/* ===== 购买等级弹窗：加长 + 左右两栏（左：常规购买 / 右：数字滚轮） ===== */
.pass-buylevel-modal { max-width: 820px; }
.pass-buylevel-body {
    flex-direction: row;
    align-items: stretch;
    gap: 26px;
    overflow: visible;
}
.pass-buylevel-left {
    flex: 1 1 auto;
    min-width: 0;
    display: flex; flex-direction: column; justify-content: center;
    gap: 16px;
}
.pass-buylevel-right {
    flex: 0 0 250px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 12px;
    border-left: 1px solid rgba(255,255,255,0.08);
    padding-left: 30px;
}
/* 数字滚轮 */
.pass-wheel {
    position: relative;
    width: 100%;
    height: 330px;
}
.pass-wheel-viewport {
    height: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    scroll-snap-type: y mandatory;
    overscroll-behavior: contain;
    scrollbar-width: none;
    -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 24%, #000 76%, transparent 100%);
    mask-image: linear-gradient(180deg, transparent 0%, #000 24%, #000 76%, transparent 100%);
}
.pass-wheel-viewport::-webkit-scrollbar { width: 0; height: 0; display: none; }
.pass-wheel-track { padding: 138px 0; }
.pass-wheel-item {
    height: 54px;
    display: flex; align-items: center; justify-content: center;
    scroll-snap-align: center;
    font-size: 23px; font-weight: 600;
    color: rgba(255,255,255,0.32);
    cursor: pointer;
    user-select: none;
    transition: color 0.18s ease, transform 0.18s ease, text-shadow 0.18s ease;
}
.pass-wheel-item:hover { color: rgba(255,255,255,0.62); }
/* 被选中的数字：字号放大（以中心缩放实现，不改变轨道高度） */
.pass-wheel-item.active {
    color: #fff;
    transform: scale(1.7);
    text-shadow: 0 0 16px rgba(111,227,255,0.85);
}
/* 中间选中数字的圆形外框 */
.pass-wheel-ring {
    position: absolute;
    left: 50%; top: 50%;
    width: 116px; height: 116px;
    margin: -58px 0 0 -58px;
    border-radius: 50%;
    border: 2px solid rgba(111,227,255,0.85);
    background: radial-gradient(circle, rgba(111,227,255,0.10) 0%, transparent 74%);
    box-shadow: 0 0 22px rgba(111,227,255,0.35), inset 0 0 20px rgba(111,227,255,0.16);
    pointer-events: none;
}
.pass-wheel-hint {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 12px; color: rgba(255,255,255,0.4);
}
.pass-wheel-hint i { color: rgba(111,227,255,0.75); }
/* 「最低 / 最高」快捷跳转按钮（位于 ± 两侧） */
.pass-jump-btn {
    width: auto; min-width: 56px; padding: 0 14px;
    font-size: 12px; font-weight: 700; letter-spacing: 0.04em;
    color: rgba(255,255,255,0.78);
    background: rgba(111,227,255,0.08);
    border: 1px solid rgba(111,227,255,0.28);
    border-radius: 10px; height: 40px; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
    transition: all 0.2s;
}
.pass-jump-btn:hover {
    color: #fff;
    background: rgba(111,227,255,0.2);
    border-color: #6fe3ff;
    box-shadow: 0 0 14px rgba(111,227,255,0.3);
}
.pass-jump-btn:active { transform: scale(0.96); }
@media (max-width: 768px) {
    .pass-buylevel-body { flex-direction: column; gap: 18px; }
    .pass-buylevel-right {
        flex: 0 0 auto; width: 100%;
        border-left: none; border-top: 1px solid rgba(255,255,255,0.08);
        padding-left: 0; padding-top: 16px;
    }
    .pass-wheel { height: 250px; }
    .pass-wheel-track { padding: 98px 0; }
    .pass-wheel-ring { width: 96px; height: 96px; margin: -48px 0 0 -48px; }
    .pass-jump-btn { min-width: 50px; padding: 0 10px; }
}

/* 二次确认 */
.pass-confirm-body { align-items: center; text-align: center; gap: 18px; }
.pass-confirm-icon {
    width: 64px; height: 64px; border-radius: 50%;
    background: linear-gradient(135deg, rgba(248,181,0,0.2), rgba(111,227,255,0.2));
    border: 2px solid rgba(248,181,0,0.4);
    display: flex; align-items: center; justify-content: center;
    font-size: 28px; color: #f8b500;
    margin: 0 auto;
}
.pass-confirm-text { font-size: 15px; color: rgba(255,255,255,0.8); line-height: 1.6; }
/* 危险操作确认（Dev 重置购买状态） */
.pass-confirm-danger { color: #f87171; font-size: 13px; }
.pass-confirm-icon-danger {
    background: linear-gradient(135deg, rgba(239,68,68,0.2), rgba(255,159,67,0.2)) !important;
    border-color: rgba(239,68,68,0.45) !important;
    color: #f87171 !important;
}
.pass-btn-danger {
    background: linear-gradient(135deg, #ef4444, #c44569);
    color: #fff;
    box-shadow: 0 4px 16px rgba(239,68,68,0.35);
}
.pass-btn-danger:hover { transform: translateY(-1px); box-shadow: 0 6px 20px rgba(239,68,68,0.5); }

/* 付费通行证弹窗 */
.pass-premium-intro {
    font-size: 14px; color: rgba(255,255,255,0.7);
    line-height: 1.7; padding: 12px 16px;
    background: rgba(248,181,0,0.06);
    border: 1px solid rgba(248,181,0,0.2);
    border-radius: 10px;
}
.pass-premium-intro b { color: #f8b500; }
.pass-premium-items {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 10px; max-height: 300px; overflow-y: auto; padding-right: 4px;
}
.pass-premium-items::-webkit-scrollbar { width: 6px; }
.pass-premium-items::-webkit-scrollbar-thumb { background: rgba(248,181,0,0.3); border-radius: 3px; }
.pass-premium-item {
    display: flex; align-items: center; gap: 10px;
    padding: 10px 12px;
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.06);
    border-radius: 8px;
}
.pass-premium-item i { font-size: 22px; width: 32px; text-align: center; }
.pass-premium-item-name { flex: 1; font-size: 13px; color: rgba(255,255,255,0.8); font-weight: 500; }
.pass-premium-item-qty { font-size: 13px; color: #f8b500; font-weight: 700; }
.pass-premium-cost {
    text-align: right; font-size: 16px; font-weight: 700; color: #f8b500;
    padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.08);
}

/* 购买方式选择弹窗（块状按钮） */
.pass-select-body { gap: 14px; }
.pass-select-card {
    display: flex; align-items: center; gap: 16px;
    width: 100%;
    padding: 18px 22px; text-align: left;
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 14px;
    cursor: pointer; color: #fff; font-family: inherit;
    transition: all 0.2s;
}
.pass-select-card:hover { border-color: rgba(111,227,255,0.6); background: rgba(111,227,255,0.08); transform: translateY(-2px); }
.pass-select-card-bundle:hover { border-color: rgba(248,181,0,0.6); background: rgba(248,181,0,0.08); }
.pass-select-card.pass-select-owned { opacity: 0.45; cursor: not-allowed; }
.pass-select-card.pass-select-owned:hover { transform: none; border-color: rgba(255,255,255,0.1); background: rgba(255,255,255,0.04); }
.pass-select-icon {
    width: 52px; height: 52px; border-radius: 12px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: 24px;
    background: linear-gradient(135deg, rgba(63,155,255,0.25), rgba(111,227,255,0.25));
    border: 1px solid rgba(111,227,255,0.35);
    color: #6fe3ff;
}
.pass-select-card-bundle .pass-select-icon {
    background: linear-gradient(135deg, rgba(248,181,0,0.22), rgba(111,227,255,0.22));
    border-color: rgba(248,181,0,0.4);
    color: #f8b500;
}
.pass-select-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.pass-select-name { font-size: 15px; font-weight: 700; color: #fff; }
.pass-select-desc { font-size: 12px; color: rgba(255,255,255,0.5); line-height: 1.5; }
.pass-select-tag {
    display: inline-block; vertical-align: 2px; margin-left: 6px;
    font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px;
    background: rgba(74,222,128,0.15); border: 1px solid rgba(74,222,128,0.4); color: #4ade80;
}
.pass-select-price { display: flex; align-items: center; gap: 6px; flex-shrink: 0; color: #ffd93d; font-size: 14px; }
.pass-select-price-num { font-size: 20px; font-weight: 700; }
.pass-select-price i { font-size: 14px; }
.pass-select-owned-tag {
    font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 999px;
    background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.2); color: rgba(255,255,255,0.55);
}
.pass-price-original { text-decoration: line-through; color: rgba(255,255,255,0.35); font-size: 13px; font-weight: 500; margin-right: 8px; }
.pass-price-discount-tag {
    display: inline-block; margin-right: 8px; vertical-align: 1px;
    font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px;
    background: rgba(74,222,128,0.15); border: 1px solid rgba(74,222,128,0.4); color: #4ade80;
}

/* 组合包立即获得内容 */
.pass-bundle-extras {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px;
}
.pass-bundle-extra {
    display: flex; align-items: center; gap: 10px;
    padding: 10px 12px;
    background: rgba(63,155,255,0.1);
    border: 1px solid rgba(63,155,255,0.3);
    border-radius: 8px;
}
.pass-bundle-extra i { font-size: 20px; width: 28px; text-align: center; }
.pass-bundle-extra-name { flex: 1; font-size: 13px; color: rgba(255,255,255,0.85); font-weight: 500; }
.pass-bundle-extra-qty { font-size: 13px; color: #8fd8ff; font-weight: 700; }

/* ===== 阶段奖励（第二赛季：免费 / 付费双档位，共用一条进度线） ===== */
.pass-phase2 { width: 100%; padding: 16px 16px 24px; overflow-x: auto; }
.pass-phase2-legend {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    margin-bottom: 6px; font-size: 13px;
}
.pass-phase2-legend-item {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 5px 12px; border-radius: 999px; font-weight: 600; font-size: 12px;
}
.pass-phase2-legend-free {
    color: #6fe3ff; background: rgba(111,227,255,0.12); border: 1px solid rgba(111,227,255,0.35);
}
.pass-phase2-legend-premium {
    color: #f8b500; background: rgba(248,181,0,0.12); border: 1px solid rgba(248,181,0,0.35);
}
.pass-phase2-legend-tip { font-size: 12px; color: rgba(255,255,255,0.5); }
.pass-phase2-board {
    position: relative;
    height: 520px;
    min-width: 900px;
    overflow: hidden;
}
/* 两档共用的进度线（上下两行的分界线） */
.pass-phase2-track {
    position: absolute; left: 80px; right: 80px; top: 50%;
    height: 4px; transform: translateY(-50%);
    border-radius: 2px;
    background: linear-gradient(90deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.30) 50%, rgba(255,255,255,0.10) 100%);
    box-shadow: 0 0 12px rgba(111,227,255,0.25);
}
.pass-phase2-track-fill {
    position: absolute; left: 80px; top: 50%;
    height: 4px; transform: translateY(-50%);
    border-radius: 2px; min-width: 0; z-index: 1;
    background: linear-gradient(90deg, rgba(47,157,255,0.85) 0%, #6fe3ff 55%, #d8f7ff 100%);
    box-shadow: 0 0 14px rgba(111,227,255,0.6);
}
/* 当前进度标记 */
.pass-phase2-progress {
    position: absolute; top: 50%; z-index: 4;
    transform: translate(-50%, -50%);
    display: flex; flex-direction: column; align-items: center;
    pointer-events: none;
}
.pass-phase2-progress-knob {
    width: 16px; height: 16px; border-radius: 50%;
    background: #d8f7ff;
    box-shadow: 0 0 16px #6fe3ff, 0 0 32px rgba(111,227,255,0.6);
    animation: pass-knob-pulse 2s ease-in-out infinite;
}
@keyframes pass-knob-pulse {
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.25); opacity: 0.75; }
}
.pass-phase2-progress-label {
    position: absolute; top: 18px; left: 50%; transform: translateX(-50%);
    white-space: nowrap; font-size: 11px; font-weight: 600;
    color: #d8f7ff; padding: 2px 8px; border-radius: 999px;
    background: rgba(6,28,50,0.85); border: 1px solid rgba(111,227,255,0.35);
}
/* 节点：免费档位在上方、付费档位在下方 */
.pass-phase2-node {
    position: absolute; width: 150px;
    transform: translateX(-50%);
    display: flex; flex-direction: column; align-items: center;
    z-index: 2;
}
.pass-phase2-node-free { bottom: calc(50% + 8px); }
.pass-phase2-node-premium { top: calc(50% + 8px); }
.pass-phase2-stem {
    width: 2px; height: 26px;
    background: linear-gradient(180deg, rgba(111,227,255,0.55), rgba(111,227,255,0.08));
}
.pass-phase2-node-premium .pass-phase2-stem {
    background: linear-gradient(180deg, rgba(248,181,0,0.55), rgba(248,181,0,0.08));
}
.pass-phase2-dot {
    width: 34px; height: 34px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 14px;
    background: rgba(111,227,255,0.12);
    border: 1px solid rgba(111,227,255,0.4);
    color: #6fe3ff;
}
.pass-phase2-node-premium .pass-phase2-dot {
    background: rgba(248,181,0,0.12);
    border-color: rgba(248,181,0,0.4);
    color: #f8b500;
}
.pass-phase2-card {
    width: 150px;
    padding: 10px 8px;
    border-radius: 12px;
    background: rgba(8, 28, 48, 0.82);
    border: 1px solid rgba(111,227,255,0.22);
    display: flex; flex-direction: column; align-items: center; gap: 6px;
    transition: border-color 0.2s, box-shadow 0.2s;
}
.pass-phase2-node-premium .pass-phase2-card {
    border-color: rgba(248,181,0,0.22);
}
.pass-phase2-card-clickable { cursor: pointer; }
.pass-phase2-card-clickable:hover {
    border-color: rgba(111,227,255,0.65);
    box-shadow: 0 0 18px rgba(111,227,255,0.22);
}
.pass-phase2-level-tag {
    font-size: 10px; font-weight: 700; letter-spacing: 0.5px;
    color: rgba(255,255,255,0.55);
}
.pass-phase2-reward-icon { font-size: 20px; }
.pass-phase2-reward-name {
    font-size: 11px; line-height: 1.35; text-align: center;
    color: rgba(255,255,255,0.86);
    word-break: break-word;
    min-height: 30px;
}
.pass-phase2-claim-btn {
    width: 100%; font-size: 11px; padding: 5px 6px;
}
.pass-phase2-reachable .pass-phase2-card {
    border-color: rgba(111,227,255,0.65);
    box-shadow: 0 0 18px rgba(111,227,255,0.22);
}
.pass-phase2-node-premium.pass-phase2-reachable .pass-phase2-card {
    border-color: rgba(248,181,0,0.7);
    box-shadow: 0 0 18px rgba(248,181,0,0.2);
}
.pass-phase2-claimed { opacity: 0.72; }
.pass-phase2-locked .pass-phase2-card { opacity: 0.72; }

/* ===== 阶段奖励时间轴 ===== */
.pass-phase-timeline-wrap {
    width: 100%;
    padding: 20px 16px;
    overflow-x: auto;
    overflow-y: hidden; /* 仅保留横向滚动，纵向交由外层 .pass-content-scroll 处理，避免出现两条纵向滚动条 */
}
/* 阶段奖励专用：隐藏横向原生滚动条（保留滚轮/触摸横向滚动），不影响其他 Tab */
.pass-phase-timeline-wrap::-webkit-scrollbar { height: 0; }
.pass-phase-timeline {
    position: relative;
    min-height: 300px;
    min-width: 860px;
}
.pass-phase-line {
    position: absolute;
    left: 72px;
    right: 72px;
    top: 232px;
    height: 5px;
    background: linear-gradient(90deg, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0.35) 50%, rgba(255,255,255,0.15) 100%);
    border-radius: 3px;
    box-shadow: 0 0 10px rgba(120, 80, 255, 0.3);
}
/* 当前等级之前的绿色进度填充：流光扫过 + 辉光呼吸 */
.pass-phase-line-fill {
    position: absolute;
    left: 72px;
    top: 232px;
    height: 5px;
    min-width: 0;
    border-radius: 3px;
    z-index: 1;
    background: linear-gradient(90deg, #059669 0%, #10b981 40%, #6ee7b7 55%, #10b981 70%, #059669 100%);
    background-size: 220% 100%;
    animation: pass-phase-fill-shimmer 2.6s linear infinite,
               pass-phase-fill-glow 1.8s ease-in-out infinite;
    transition: width 0.55s cubic-bezier(0.32, 0.72, 0.24, 1);
}
@keyframes pass-phase-fill-shimmer {
    0%   { background-position: 0% 50%; }
    100% { background-position: -220% 50%; }
}
@keyframes pass-phase-fill-glow {
    0%, 100% { box-shadow: 0 0 8px rgba(16, 185, 129, 0.45); }
    50%      { box-shadow: 0 0 16px rgba(52, 211, 153, 0.85); }
}
/* 当前进度标记：末端发光圆点骑在轨道上，等级胶囊位于时间轴下方，随等级左右移动 */
.pass-phase-progress {
    position: absolute;
    top: 232px;
    transform: translateX(-50%);
    z-index: 4;
    display: flex;
    flex-direction: column;
    align-items: center;
    pointer-events: none;
    animation: pass-phase-progress-in 0.5s cubic-bezier(0.32, 0.72, 0.24, 1);
    transition: left 0.55s cubic-bezier(0.32, 0.72, 0.24, 1);
}
@keyframes pass-phase-progress-in {
    from { opacity: 0; transform: translateX(-50%) translateY(6px); }
    to   { opacity: 1; transform: translateX(-50%) translateY(0); }
}
.pass-phase-progress-knob {
    width: 18px;
    height: 18px;
    margin-top: -9px; /* 与轨道（top:232px）垂直居中对齐 */
    border-radius: 50%;
    background: radial-gradient(circle at 32% 28%, #a7f3d0 0%, #34d399 45%, #059669 100%);
    border: 2px solid rgba(255, 255, 255, 0.9);
    animation: pass-phase-knob-pulse 1.7s ease-out infinite;
}
@keyframes pass-phase-knob-pulse {
    0%   { box-shadow: 0 0 10px rgba(52, 211, 153, 0.8), 0 0 0 0 rgba(16, 185, 129, 0.5); }
    70%  { box-shadow: 0 0 16px rgba(52, 211, 153, 0.9), 0 0 0 9px rgba(16, 185, 129, 0); }
    100% { box-shadow: 0 0 10px rgba(52, 211, 153, 0.8), 0 0 0 0 rgba(16, 185, 129, 0); }
}
.pass-phase-progress-label {
    position: relative;
    margin-top: 10px;
    padding: 3px 12px;
    border-radius: 16px;
    font-size: 12px;
    font-weight: 600;
    color: #ecfdf5;
    white-space: nowrap;
    background: linear-gradient(135deg, #10b981, #059669);
    border: 1px solid rgba(110, 231, 183, 0.75);
    box-shadow: 0 4px 14px rgba(16, 185, 129, 0.45);
}
.pass-phase-progress-label b { font-weight: 800; color: #ffffff; margin: 0 2px; }
.pass-phase-progress-label::before {
    content: '';
    position: absolute;
    top: -5px;
    left: 50%;
    transform: translateX(-50%);
    border: 5px solid transparent;
    border-top-width: 0;
    border-bottom-color: #10b981;
}
.pass-phase-node {
    position: absolute;
    top: 232px;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    z-index: 2;
}
.pass-phase-dot {
    width: 32px; height: 32px;
    border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 13px; color: #fff;
    background: linear-gradient(135deg, #3f9bff, #2f7ff0);
    border: 2px solid rgba(255,255,255,0.25);
    box-shadow: 0 0 12px rgba(63, 155, 255, 0.5);
    z-index: 3;
}
.pass-phase-node-claimed .pass-phase-dot { background: linear-gradient(135deg, #10b981, #059669); box-shadow: 0 0 12px rgba(16, 185, 129, 0.5); }
.pass-phase-node-locked .pass-phase-dot { background: linear-gradient(135deg, #475569, #334155); box-shadow: none; opacity: 0.75; }
.pass-phase-connector {
    width: 2px;
    background: linear-gradient(180deg, rgba(124, 58, 237, 0.75), rgba(124, 58, 237, 0.25));
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
}
.pass-phase-connector-down { top: -64px; height: 64px; }
.pass-phase-card {
    position: absolute;
    width: 144px;
    background: rgba(20, 16, 40, 0.92);
    border: 1px solid rgba(124, 58, 237, 0.4);
    border-radius: 12px;
    padding: 8px 10px 10px;
    text-align: center;
    box-shadow: 0 4px 16px rgba(0,0,0,0.4);
    backdrop-filter: blur(6px);
}
/* 全部奖励卡片统一位于横线之上、相对圆点水平居中 */
.pass-phase-node-top .pass-phase-card { bottom: 80px; transform: translateX(-50%); left: 50%; }
.pass-phase-level-tag {
    display: inline-block;
    font-size: 11px;
    font-weight: 700;
    color: #b9e9ff;
    background: rgba(124, 58, 237, 0.18);
    padding: 1px 8px;
    border-radius: 8px;
    margin-bottom: 4px;
}
.pass-phase-reward-icon { font-size: 18px; margin-bottom: 3px; }
.pass-phase-reward-name {
    font-size: 11px;
    color: #e2e8f0;
    line-height: 1.35;
    margin-bottom: 6px;
    min-height: 28px;
    display: flex; align-items: center; justify-content: center;
}
.pass-phase-claim-btn { width: 100%; font-size: 11px; padding: 5px 0; }
.pass-phase-node-locked .pass-phase-card { opacity: 0.7; }
/* 可点击查看详情的物品卡片 */
.pass-phase-card-clickable { cursor: pointer; transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease; }
.pass-phase-card-clickable:hover { transform: translateX(-50%) translateY(-2px); box-shadow: 0 8px 24px rgba(124, 58, 237, 0.55); border-color: rgba(196, 181, 253, 0.8); }
.pass-phase-detail-hint {
    margin-top: 5px;
    font-size: 10px;
    color: #8fd8ff;
    opacity: 0.75;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
}
.pass-phase-card-clickable:hover .pass-phase-detail-hint { opacity: 1; }
.pass-phase-locked {
    text-align: center;
    padding: 60px 20px;
}
.pass-phase-locked-icon {
    font-size: 48px;
    color: #64748b;
    margin-bottom: 14px;
}
.pass-phase-locked-title {
    font-size: 20px;
    font-weight: 700;
    color: #e2e8f0;
    margin-bottom: 8px;
}
.pass-phase-locked-desc {
    font-size: 13px;
    color: #94a3b8;
}
/* 自定义阶段等级弹窗 */
.pass-phase-dev-levels {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
}
.pass-phase-dev-level-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    background: rgba(124, 58, 237, 0.08);
    border: 1px solid rgba(124, 58, 237, 0.25);
    border-radius: 10px;
    cursor: pointer;
    font-size: 14px;
    color: #e2e8f0;
}

/* ===== 响应式 ===== */
@media (max-width: 1100px) {
    .pass-hero { flex-direction: column; }
    .pass-hero-right { flex-direction: row; min-width: auto; }
    .pass-hero-right > * { flex: 1; }
    .pass-season-time { flex-wrap: wrap; gap: 6px; }
    /* 任务卡片网格：中等宽度下降为 3 列 */
    .pass-tasks-list { grid-template-columns: repeat(3, 1fr); }
    .pass-limited-phase-grid { grid-template-columns: repeat(3, 1fr); }
    /* 3D 展示区：中等宽度下收窄，保证等级卡片仍可横向浏览 */
    .pass-showcase { flex: 0 0 30%; min-width: 216px; }
    .pass-showcase-ensemble { width: 190px; height: 236px; }
    .pass-showcase-icon3d { font-size: 66px; width: 100px; height: 100px; }
}
@media (max-width: 900px) {
    /* 窄屏：3D 展示区改为等级卡片上方整行展示 */
    .pass-rewards-layout { flex-direction: column-reverse; gap: 4px; }
    .pass-showcase { flex: 0 0 auto; width: 100%; max-width: none; min-width: 0; padding: 0 0 12px; }
    .pass-showcase-stage { flex: 0 0 auto; height: 250px; min-height: 250px; }
    .pass-showcase-ensemble { width: 176px; height: 220px; }
    .pass-showcase-icon3d { font-size: 60px; width: 92px; height: 92px; }
    .pass-showcase-arrow { width: 34px; height: 34px; font-size: 16px; }
    .pass-showcase-arrow.prev { left: 6px; }
    .pass-showcase-arrow.next { right: 6px; }
}
@media (max-width: 768px) {
    .pass-container { padding: 16px; }
    .pass-header-left { gap: 10px; flex-wrap: wrap; }
    .pass-logo-wrap { width: 42px; height: 42px; }
    .pass-logo-icon { font-size: 20px; }
    .pass-title-cn { font-size: 17px; }
    .pass-season-time { width: 100%; margin-left: 0; }
    .pass-season-time-value { font-size: 11px; }
    .pass-hero-right { flex-direction: column; }
    .pass-rewards-grid { gap: 10px; padding: 8px 4px 16px; }
    .pass-reward-card { flex: 0 0 300px; min-height: 260px; }
    .pass-tabs { flex-wrap: wrap; }
    .pass-tabs-right { padding-right: 0; }
    .pass-subtabs-inline { width: 100%; margin-left: 0; flex-wrap: wrap; }
    /* 每周事项倒计时：窄屏换行至下一行左对齐，避免与右侧工具组挤压 */
    .pass-weekly12-countdown-intab { width: 100%; margin-left: 0; padding-bottom: 8px; }
    /* 每周事项周次子标签：固定窗口不换行，窄屏下缩小按钮与间距 */
    .pass-weekly12-subtabs-inline { flex-wrap: nowrap; gap: 5px; }
    .pass-weekly12-subtabs-inline .pass-subtab { padding: 7px 10px; font-size: 12px; }
    .pass-week12-page-btn { width: 28px; height: 28px; font-size: 10px; }
    /* 等级提速等待卡片：窄屏收紧留白 */
    .pass-boost-wait { padding: 32px 18px; margin: 12px auto; }
    .pass-boost-wait-icon { width: 60px; height: 60px; font-size: 24px; }
    .pass-refresh-hint { width: 100%; justify-content: center; }
    /* 赛季完成度：窄屏纵向堆叠，恢复单列，隐藏连接线 */
    .pass-progress-view { padding: 18px 12px 12px; }
    .pass-progress-main { flex-direction: column; gap: 24px; padding: 22px 14px; }
    .pp-stem { display: none; }
    .pp-items { grid-template-columns: 1fr; padding-left: 0; width: 100%; gap: 12px; }
    .pp-items::before, .pp-item::before { display: none; }
    .pp-ring { width: 160px; height: 160px; }
    .pp-ring-pct { font-size: 28px; }
    .pp-ring-complete { font-size: 11px; padding: 6px 14px; top: calc(100% + 8px); }
    .pass-buylevel-control { flex-wrap: wrap; }
    .pass-premium-items { grid-template-columns: 1fr; }
    /* 任务卡片网格：窄屏下降为 2 列 */
    .pass-tasks-list { grid-template-columns: repeat(2, 1fr); }
    .pass-limited-phase-grid { grid-template-columns: repeat(2, 1fr); }
}
`;
    document.head.appendChild(style);
}

// ==================== DOM Ready 初始化 ====================
document.addEventListener('DOMContentLoaded', function() {
    _injectPassCSS();
    _wireTaskHooks();

    // 在导航栏模板更新函数中插入"通行证"入口（通过 hook）
    if (typeof window.updateMinimalistTopNavForGameCenter === 'function' && !window.__passNavPatched) {
        window.__passNavPatched = true;
        var orig = window.updateMinimalistTopNavForGameCenter;
        window.updateMinimalistTopNavForGameCenter = function() {
            orig();
            _injectPassNavItem();
        };
    }
    // 如果还没有注入过，尝试立即注入（适用于 DOMContentLoaded 后才执行 update 的情况）
    setTimeout(function() { _injectPassNavItem(); }, 500);
    setTimeout(function() { _injectPassNavItem(); }, 2000);
});

// ==================== 任务进度自动集成 Hook ====================
// 通过 monkey patch 既有模块的关键函数，自动推进通行证任务进度
function _wireTaskHooks() {
    try {
        // 1. PRE Coin 变化 → 每日"赚取 PRE Coin" + 周/赛季累计 + 每周事项 coin 任务
        if (typeof window.addPreCoin === 'function' && !window.__passCoinHooked) {
            window.__passCoinHooked = true;
            var _origAddCoin = window.addPreCoin;
            window.addPreCoin = function(amount, source, silent) {
                var ret = _origAddCoin.apply(this, arguments);
                if (ret) {
                    passUpdateTaskProgress('daily', 'd_coin', 1);
                    passUpdateTaskProgress('weekly', 'w_coin100', amount);
                    passUpdateTaskProgress('season', 's_coin1000', amount);
                    passUpdateTaskProgress('season', 's_coin5000', amount);
                    passUpdateWeekly12Progress('coin', amount);
                    passUpdateBoostProgress('coin', amount);
                }
                return ret;
            };
        }

        // 1.5 每日/每周任务进度入口 → 每周事项按 taskKey 同步推进
        // dailyTaskMarkProgress 是全局函数（dailytasks.js），签到/小游戏/抽卡/仓库/商店/邮件/百宝箱均经由此入口
        if (typeof window.dailyTaskMarkProgress === 'function' && !window.__passWk12MarkHooked) {
            window.__passWk12MarkHooked = true;
            var _origDtMark = window.dailyTaskMarkProgress;
            window.dailyTaskMarkProgress = function(taskKey, pool) {
                var ret = _origDtMark.apply(this, arguments);
                try { passUpdateWeekly12Progress(taskKey, 1); } catch (e) {}
                try { passUpdateBoostProgress(taskKey, 1); } catch (e) {}
                // 通行证日常/周常/赛季任务中按行为类型推进的任务（小游戏 / 抽卡）
                try {
                    var passKeyMap = {
                        minigame: { daily: ['d_play'], weekly: ['w_play5'], season: ['s_play50'] },
                        gacha:    { daily: ['d_gacha'], weekly: ['w_gacha10', 'w_gacha20'], season: ['s_gacha50', 's_gacha200'] }
                    };
                    var m = passKeyMap[taskKey];
                    if (m) {
                        m.daily.forEach(function(id) { passUpdateTaskProgress('daily', id, 1); });
                        m.weekly.forEach(function(id) { passUpdateTaskProgress('weekly', id, 1); });
                        m.season.forEach(function(id) { passUpdateTaskProgress('season', id, 1); });
                    }
                } catch (e) {}
                return ret;
            };
            // 兼容非 window 引用的直接全局调用：同步覆盖全局标识符
            if (typeof dailyTaskMarkProgress === 'function' && dailyTaskMarkProgress !== window.dailyTaskMarkProgress) {
                dailyTaskMarkProgress = window.dailyTaskMarkProgress;
            }
        }

        // 2. 仓库打开 → 每日任务
        if (typeof window.openWarehouseModal === 'function' && !window.__passWarehouseHooked) {
            window.__passWarehouseHooked = true;
            var _origOpenWH = window.openWarehouseModal;
            window.openWarehouseModal = function() {
                passUpdateTaskProgress('daily', 'd_warehouse', 1);
                passUpdateTaskProgress('weekly', 'w_browse', 1);
                return _origOpenWH.apply(this, arguments);
            };
        }

        // 3. 商店打开 → 每日任务
        if (typeof window.openShopModal === 'function' && !window.__passShopHooked) {
            window.__passShopHooked = true;
            var _origOpenShop = window.openShopModal;
            window.openShopModal = function() {
                passUpdateTaskProgress('daily', 'd_shop', 1);
                passUpdateTaskProgress('weekly', 'w_browse', 1);
                return _origOpenShop.apply(this, arguments);
            };
        }

        // 4. 每日签到领取 → 推进签到任务
        if (!window.__passClaimHooked) {
            window.__passClaimHooked = true;
            // 尝试 hook 签到领取函数（可能因命名不同而不存在，跳过即可）
            var claimFns = ['claimDailyCheckIn', 'claimCheckIn', 'dailyClaim', 'claimDayReward'];
            claimFns.forEach(function(name) {
                if (typeof window[name] === 'function' && !window[name].__passHooked) {
                    var _origClaim = window[name];
                    window[name].__passHooked = true;
                    window[name] = function() {
                        passUpdateTaskProgress('daily', 'd_claim', 1);
                        passUpdateTaskProgress('weekly', 'w_claim7', 1);
                        passUpdateTaskProgress('season', 's_claim30', 1);
                        passUpdateTaskProgress('season', 's_claim60', 1);
                        return _origClaim.apply(this, arguments);
                    };
                }
            });
        }

        // 5. 经验加成卡使用 → 赛季任务 + 每周事项 boost 任务
        if (typeof window.activateWarehouseExpBuff === 'function' && !window.__passBoostHooked) {
            window.__passBoostHooked = true;
            var _origActivate = window.activateWarehouseExpBuff;
            window.activateWarehouseExpBuff = function() {
                passUpdateTaskProgress('weekly', 'w_premium', 1);
                passUpdateTaskProgress('season', 's_boost10', 1);
                passUpdateTaskProgress('season', 's_boost20', 1);
                passUpdateWeekly12Progress('boost', 1);
                passUpdateBoostProgress('boost', 1);
                return _origActivate.apply(this, arguments);
            };
        }

        // 6. 登录（首次进入） → 每日"登录"任务
        passUpdateTaskProgress('daily', 'd_login', 1);
        passUpdateTaskProgress('weekly', 'w_login3', 1);
        passUpdateTaskProgress('season', 's_first_login', 1);

    } catch(e) {
        console.warn('[Pass] Task hook setup warning:', e.message);
    }
}

// 注入导航栏通行证条目（仅在大厅模式且已登录状态下显示）
function _injectPassNavItem() {
    var centerNav = document.querySelector('#uiMinTopnav .ui-min-topnav-center');
    if (!centerNav) return;

    // 仅大厅模式显示通行证入口；登录页等其他模式一律移除（通行证仅大厅可查看）
    var isGameCenter = !!centerNav.querySelector('[data-menu="gamecenter"]');
    if (!isGameCenter) {
        var existingGc = centerNav.querySelector('[data-nav="battlepass"]');
        if (existingGc) existingGc.remove();
        return;
    }

    // 未登录时不显示通行证入口；若已注入（如退回登录页场景）则移除
    var currentUser = {};
    try { currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}'); } catch (e) {}
    if (!currentUser.username) {
        var existing = centerNav.querySelector('[data-nav="battlepass"]');
        if (existing) existing.remove();
        return;
    }

    // 防止重复注入
    if (centerNav.querySelector('[data-nav="battlepass"]')) return;

    // 通行证条目：放在"游戏中心"dropdown 之后，"仓库"之前
    var warehouse = centerNav.querySelector('[data-nav="warehouse"]');
    var passItem = document.createElement('div');
    passItem.className = 'ui-min-nav-item';
    passItem.setAttribute('data-nav', 'battlepass');
    passItem.id = 'uiMinBattlePass';
    passItem.innerHTML = `
        <i class="fas fa-crown"></i>
        <span>通行证</span>
    `;

    if (warehouse) {
        centerNav.insertBefore(passItem, warehouse);
    } else {
        centerNav.appendChild(passItem);
    }

    passItem.addEventListener('click', function(e) {
        e.stopPropagation();
        openPassUI();
    });
}

