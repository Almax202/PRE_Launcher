// ==================== 通行证 · 限时任务进度桥接 ====================
// 游戏页面（深渊回响 / 星灯小镇 / 五子连珠 / 光影冲刺）不加载 pass.js，
// 仅通过本文件把限时任务进度写入独立存档，通行证打开后自动合并（取较大值）。
(function () {
    'use strict';
    var KEY_PREFIX = 'pre_pass_limited_progress_v1_';

    function storageKey() {
        var username = 'anonymous';
        try {
            var cur = JSON.parse(localStorage.getItem('currentUser') || '{}');
            if (cur && cur.username) username = cur.username;
        } catch (e) {}
        return KEY_PREFIX + username;
    }

    function readAll() {
        try {
            var raw = localStorage.getItem(storageKey());
            var obj = raw ? JSON.parse(raw) : null;
            return (obj && typeof obj === 'object') ? obj : {};
        } catch (e) { return {}; }
    }

    function writeAll(map) {
        try { localStorage.setItem(storageKey(), JSON.stringify(map)); } catch (e) {}
    }

    // 记录进度的最大值（如单局最高分）
    function set(id, value) {
        value = Math.floor(Number(value) || 0);
        if (!id || value <= 0) return 0;
        var map = readAll();
        var prev = Math.floor(Number(map[id]) || 0);
        if (value <= prev) return prev;
        map[id] = value;
        writeAll(map);
        return value;
    }

    // 累加计数（如完成对局 / 挑战次数）
    function add(id, delta) {
        delta = Math.floor(Number(delta) || 0);
        if (!id || delta <= 0) return 0;
        var map = readAll();
        var next = Math.floor(Number(map[id]) || 0) + delta;
        map[id] = next;
        writeAll(map);
        return next;
    }

    function get(id) {
        return Math.floor(Number(readAll()[id]) || 0);
    }

    // 检查某游戏是否已解锁全部成就（任一游戏满足即可）
    function checkAllAchievements(unlocked, total) {
        unlocked = Math.floor(Number(unlocked) || 0);
        total = Math.floor(Number(total) || 0);
        if (total > 0 && unlocked >= total) return set('lt_all_achv', 1);
        return 0;
    }

    window.PassTaskBridge = { set: set, add: add, get: get, checkAllAchievements: checkAllAchievements };
})();
