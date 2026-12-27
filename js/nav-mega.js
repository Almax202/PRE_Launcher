/* ==========================================================
 * PRE Launcher - 顶部导航「下滑功能面板」(nav-mega)
 * ----------------------------------------------------------
 * 适用页面：登录页 / 游戏中心（index.html）、系统设置页
 * 功能：
 *  1. 鼠标悬浮导航条目 → 从导航栏底部下滑出功能面板（不遮挡导航栏）
 *  2. 鼠标移开自动收起；点击条目可固定面板，点击空白处/再次点击条目收起
 *  3. 面板内以块状按钮快速跳转对应功能
 *  4. 「搜索」条目：悬浮显示搜索框，点击直接进入输入，支持联想词与热门搜索
 *  5. 右上角个人卡片：点击整个椭圆框即可展开菜单
 * ========================================================== */
(function () {
    'use strict';

    var NAV_ID = 'uiMinTopnav';
    var SEARCH_HISTORY_KEY = 'nmSearchHistory';
    var HISTORY_MAX = 8;

    /* 热门搜索词 */
    var HOT_WORDS = ['每日签到', '商店', '仓库', '抽卡模拟器', '音乐播放器',
        '系统设置', '活动中心', '邮件', '百宝箱', '小游戏'];

    /* 功能联想词（key 对应 data-nav） */
    var ALIASES = {
        gamecenter: ['小游戏', '游戏', '休闲', '玩游戏', 'game', '大厅'],
        treasure: ['百宝箱', '宝箱', '开箱', '宝箱奖励'],
        'gacha-simulator': ['抽卡', '模拟器', '十连', '祈愿', 'gacha'],
        soundtrack: ['音乐', '播放器', '歌', '背景音乐', 'bgm'],
        checkin: ['签到', '每日签到', '打卡', 'checkin'],
        dailytask: ['每日任务', '任务', '日常', 'task'],
        lottery: ['抽奖', '转盘', '幸运抽奖', 'lottery'],
        battlepass: ['赛季', '通行证', '战令', 'battlepass', 'pass'],
        shop: ['商店', '商城', '购买', '充值', 'shop'],
        warehouse: ['仓库', '背包', '物品', '道具', 'warehouse'],
        'event-center': ['活动', '活动中心', 'event'],
        'event-announcement': ['活动公告', '公告', '通知'],
        version: ['版本', '更新', '版本更新', '更新日志', 'version'],
        announcement: ['开发者公告', '公告', '新闻', 'announcement'],
        mail: ['邮件', '信箱', '消息', 'mail'],
        feedback: ['反馈', '建议', '意见', 'bug', 'feedback'],
        login: ['登录', '登陆', '账号登录', 'signin', 'login'],
        register: ['注册', '创建账号', 'signup', 'register'],
        settings: ['系统设置', '设置', '全局设置', '偏好', 'settings'],
        search: ['搜索', '查找', '检索', 'search'],
        account: ['账户', '账户信息', '账号信息', '基本信息'],
        security: ['安全', '安全设置', '密码', '两步验证', '二次验证', 'pin'],
        privacy: ['隐私', '隐私设置', '可见性'],
        notifications: ['通知', '提醒', '推送'],
        devices: ['设备', '设备管理', '已登录设备'],
        advanced: ['高级', '个性化', '主题', '深色模式'],
        'enhanced-features': ['增强功能', '天气', '时钟', '兑换码'],
        'account-management': ['账户管理', '注销', '删除账号'],
        achievements: ['成就', '徽章', '等级'],
        experimental: ['实验室', '实验性功能', 'beta', '尝鲜'],
        terms: ['用户协议', '条款', '协议'],
        'privacy-policy': ['隐私政策', '政策', '个人信息']
    };

    var topnav = null;
    var centerNav = null;
    var panel = null;
    var panelBody = null;
    var mask = null;

    var state = {
        open: false,
        key: null,
        pinned: false,
        hovered: null,
        group: null,
        entries: [],
        searchEntries: [],
        results: [],
        activeIndex: -1,
        closeTimer: null
    };

    /* ==================== 工具 ==================== */
    function escHtml(s) {
        return (s || '').toString().replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function norm(s) {
        return (s || '').toString().toLowerCase().replace(/\s+/g, '');
    }

    // 子序列模糊匹配：返回命中比例（0~1），-1 表示不匹配
    function fuzzyRatio(term, hay) {
        if (!term) return 0;
        var ti = 0;
        for (var i = 0; i < hay.length && ti < term.length; i++) {
            if (hay.charAt(i) === term.charAt(ti)) ti++;
        }
        if (ti < term.length) return -1;
        return ti / term.length;
    }

    function spanText(el) {
        var s = el && el.querySelector('span');
        return s ? s.textContent.trim() : '';
    }

    function iconOf(el) {
        if (!el) return 'fas fa-circle';
        var i = el.querySelector('i:not(.ui-min-arrow)');
        return i ? i.className : 'fas fa-circle';
    }

    function triggerOf(group) {
        if (!group) return null;
        return group.classList.contains('ui-min-dropdown-menu')
            ? group.querySelector('.ui-min-nav-item')
            : group;
    }

    function groupKey(group) {
        if (!group) return '';
        var t = triggerOf(group);
        return group.getAttribute('data-menu')
            || group.getAttribute('data-nav')
            || (t ? t.getAttribute('data-nav') : '')
            || '';
    }

    // 找到导航栏中心的顶级条目（.ui-min-nav-item 或 .ui-min-dropdown-menu）
    function groupOf(el) {
        var node = el;
        while (node && node.parentElement !== centerNav) {
            node = node.parentElement;
        }
        return node && node.parentElement === centerNav ? node : null;
    }

    function entriesOf(group) {
        var trigger = triggerOf(group);
        var list = [];
        if (!trigger) return list;
        if (group.classList.contains('ui-min-dropdown-menu')) {
            var items = group.querySelectorAll('.ui-min-dropdown-item');
            if (items.length) {
                Array.prototype.forEach.call(items, function (it) {
                    list.push({
                        el: it,
                        label: spanText(it) || it.textContent.trim(),
                        icon: iconOf(it),
                        nav: it.getAttribute('data-nav') || ''
                    });
                });
                return list;
            }
        }
        list.push({
            el: trigger,
            label: spanText(trigger) || trigger.textContent.trim(),
            icon: iconOf(trigger),
            nav: trigger.getAttribute('data-nav') || '',
            single: true
        });
        return list;
    }

    function getHistory() {
        try {
            var raw = localStorage.getItem(SEARCH_HISTORY_KEY);
            var arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr : [];
        } catch (e) {
            return [];
        }
    }

    function pushHistory(word) {
        word = (word || '').trim();
        if (!word) return;
        var arr = getHistory().filter(function (w) { return w !== word; });
        arr.unshift(word);
        if (arr.length > HISTORY_MAX) arr = arr.slice(0, HISTORY_MAX);
        try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(arr)); } catch (e) { /* 忽略存储异常 */ }
    }

    /* 清空最近搜索二次确认弹窗 */
    function openClearHistoryConfirm(onConfirm) {
        var modal = document.getElementById('nmClearHistoryModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.className = 'nm-confirm-mask';
            modal.id = 'nmClearHistoryModal';
            modal.innerHTML =
                '<div class="nm-confirm-box" role="dialog" aria-modal="true" aria-labelledby="nmClearHistoryTitle">' +
                    '<div class="nm-confirm-icon"><i class="fas fa-trash-can"></i></div>' +
                    '<div class="nm-confirm-title" id="nmClearHistoryTitle">清空最近搜索</div>' +
                    '<div class="nm-confirm-text">确定要清空全部最近搜索记录吗？清空后不可恢复。</div>' +
                    '<div class="nm-confirm-actions">' +
                        '<button type="button" class="nm-confirm-btn nm-confirm-cancel">取消</button>' +
                        '<button type="button" class="nm-confirm-btn nm-confirm-ok">确定清空</button>' +
                    '</div>' +
                '</div>';
            document.body.appendChild(modal);

            modal.addEventListener('click', function (e) {
                e.stopPropagation();
                if (e.target === modal) close();
            });
            modal.querySelector('.nm-confirm-cancel').addEventListener('click', close);
            modal.querySelector('.nm-confirm-ok').addEventListener('click', function () {
                try { localStorage.removeItem(SEARCH_HISTORY_KEY); } catch (err) {}
                close();
                if (typeof modal._nmOnConfirm === 'function') modal._nmOnConfirm();
            });
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && modal.classList.contains('nm-show')) {
                    e.stopPropagation();
                    close();
                }
            }, true);
        }

        function close() {
            modal.classList.remove('nm-show');
            setTimeout(function () {
                if (!modal.classList.contains('nm-show')) modal.style.display = 'none';
            }, 220);
        }

        modal.style.display = 'flex';
        modal._nmOnConfirm = onConfirm;
        requestAnimationFrame(function () {
            modal.classList.add('nm-show');
        });
    }

    /* ==================== 全站统一二次确认弹窗 ====================
     * 启动器默认确认弹窗样式（图标方块 + 居中标题 + 描述 + 灰色取消 / 粉色确认），
     * 供活动公告、版本更新记录、开发者公告、邮件系统等二次确认场景复用。
     * 用法：showLauncherConfirm({ icon, title, desc, confirmText, cancelText, onConfirm, onCancel })
     */
    function showLauncherConfirm(opts) {
        opts = opts || {};
        var modal = document.createElement('div');
        modal.className = 'nm-confirm-mask nm-confirm-global';
        modal.innerHTML =
            '<div class="nm-confirm-box" role="dialog" aria-modal="true">' +
                '<div class="nm-confirm-icon"><i class="' + escHtml(opts.icon || 'fas fa-circle-question') + '"></i></div>' +
                '<div class="nm-confirm-title">' + escHtml(opts.title || '确认操作') + '</div>' +
                '<div class="nm-confirm-text">' + escHtml(opts.desc || '') + '</div>' +
                '<div class="nm-confirm-actions">' +
                    '<button type="button" class="nm-confirm-btn nm-confirm-cancel">' + escHtml(opts.cancelText || '取消') + '</button>' +
                    '<button type="button" class="nm-confirm-btn nm-confirm-ok">' + escHtml(opts.confirmText || '确定') + '</button>' +
                '</div>' +
            '</div>';
        document.body.appendChild(modal);

        var closed = false;
        function close() {
            if (closed) return;
            closed = true;
            modal.classList.remove('nm-show');
            document.removeEventListener('keydown', onKey, true);
            setTimeout(function () {
                if (modal.parentNode) modal.parentNode.removeChild(modal);
            }, 220);
        }
        function onKey(e) {
            if (e.key === 'Escape') {
                e.stopPropagation();
                close();
            }
        }

        modal.addEventListener('click', function (e) {
            if (e.target === modal) close();
        });
        modal.querySelector('.nm-confirm-cancel').addEventListener('click', function () {
            close();
            if (typeof opts.onCancel === 'function') opts.onCancel();
        });
        modal.querySelector('.nm-confirm-ok').addEventListener('click', function () {
            close();
            if (typeof opts.onConfirm === 'function') opts.onConfirm();
        });
        document.addEventListener('keydown', onKey, true);

        modal.style.display = 'flex';
        requestAnimationFrame(function () {
            modal.classList.add('nm-show');
        });
        return modal;
    }
    window.showLauncherConfirm = showLauncherConfirm;

    /* ==================== 构建 DOM ==================== */
    function createPanel() {
        panel = document.createElement('div');
        panel.className = 'nm-panel';
        panel.setAttribute('role', 'region');
        panel.setAttribute('aria-label', '导航功能面板');
        panel.innerHTML = '<div class="nm-panel-inner"><div class="nm-body"></div></div>';
        topnav.appendChild(panel);
        panelBody = panel.querySelector('.nm-body');
    }

    function createMask() {
        mask = document.createElement('div');
        mask.className = 'nm-mask';
        document.body.appendChild(mask);
        mask.addEventListener('click', function () {
            closePanel();
        });
    }

    /* ==================== 面板渲染 ==================== */
    function renderGroup(group) {
        var trigger = triggerOf(group);
        var entries = entriesOf(group);
        state.entries = entries;

        var html = '<div class="nm-head">' +
            '<span class="nm-head-icon"><i class="' + escHtml(iconOf(trigger)) + '"></i></span>' +
            '<span class="nm-head-text">' +
                '<b>' + escHtml(spanText(trigger) || groupKey(group)) + '</b>' +
                '<small>' + (entries.length > 1 ? ('共 ' + entries.length + ' 项功能') : '快速进入') + '</small>' +
            '</span>' +
            '<button type="button" class="nm-close" aria-label="关闭面板"><i class="fas fa-times"></i></button>' +
        '</div>';

        html += '<div class="nm-grid' + (entries.length === 1 ? ' nm-single' : '') + '">';
        entries.forEach(function (en, i) {
            html += '<button type="button" class="nm-block" data-i="' + i + '" style="--i:' + i + '">' +
                '<span class="nm-block-icon"><i class="' + escHtml(en.icon) + '"></i></span>' +
                '<span class="nm-block-title">' + escHtml(en.label) + '</span>' +
            '</button>';
        });
        html += '</div>';

        panelBody.innerHTML = html;
    }

    function collectSearchEntries() {
        var out = [];
        if (!centerNav) return out;
        Array.prototype.forEach.call(centerNav.children, function (child) {
            if (!child.classList || (!child.classList.contains('ui-min-nav-item') && !child.classList.contains('ui-min-dropdown-menu'))) return;
            // 搜索条目自身不进入搜索索引
            if (groupKey(child) === 'search') return;
            var trigger = triggerOf(child);
            var groupLabel = spanText(trigger) || groupKey(child);
            entriesOf(child).forEach(function (en) {
                out.push({
                    label: en.label,
                    icon: en.icon,
                    group: groupLabel,
                    groupKey: groupKey(child),
                    key: en.nav || groupKey(child),
                    el: en.el,
                    aliases: ALIASES[en.nav || groupKey(child)] || []
                });
            });
        });
        return out;
    }

    function searchEntries(term) {
        var terms = (term || '').split(/\s+/).filter(Boolean);
        if (!terms.length) return [];
        var results = [];
        state.searchEntries.forEach(function (entry) {
            var total = 0;
            for (var i = 0; i < terms.length; i++) {
                var t = norm(terms[i]);
                if (!t) continue;
                var tokens = [{ text: norm(entry.label), w: 12 }, { text: norm(entry.group), w: 5 }];
                (entry.aliases || []).forEach(function (a) { tokens.push({ text: norm(a), w: 7 }); });
                var best = 0;
                tokens.forEach(function (tk) {
                    if (!tk.text) return;
                    var s = 0;
                    if (tk.text.indexOf(t) !== -1) {
                        s = tk.w * (1 + t.length * 0.1);
                    } else if (t.length >= 2) {
                        var r = fuzzyRatio(t, tk.text);
                        if (r >= 0.85) s = tk.w * r * 0.45;
                    }
                    if (s > best) best = s;
                });
                if (best <= 0) { total = -1; break; }
                total += best;
            }
            if (total > 0) results.push({ entry: entry, score: total });
        });
        results.sort(function (a, b) { return b.score - a.score; });
        return results.slice(0, 10);
    }

    function highlight(text, term) {
        var safe = escHtml(text);
        var t = escHtml((term || '').trim());
        if (!t) return safe;
        try {
            var re = new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '|') + ')', 'gi');
            return safe.replace(re, '<mark>$1</mark>');
        } catch (e) {
            return safe;
        }
    }

    function chipsHtml(words, cls) {
        return words.map(function (w) {
            return '<button type="button" class="nm-chip ' + (cls || '') + '" data-q="' + escHtml(w) + '">' +
                '<i class="fas fa-search"></i>' + escHtml(w) + '</button>';
        }).join('');
    }

    function renderSearch(focus) {
        state.searchEntries = collectSearchEntries();

        panelBody.innerHTML =
            '<div class="nm-search">' +
                '<div class="nm-search-box">' +
                    '<i class="fas fa-search nm-search-icon"></i>' +
                    '<input type="text" class="nm-search-input" placeholder="搜索功能、页面或游戏，如：商店、签到、抽卡…" autocomplete="off" spellcheck="false" maxlength="40">' +
                    '<button type="button" class="nm-search-clear" aria-label="清空关键词" style="display:none;"><i class="fas fa-times-circle"></i></button>' +
                    '<kbd class="nm-kbd">ESC</kbd>' +
                    '<button type="button" class="nm-search-close" aria-label="关闭搜索"><i class="fas fa-times"></i></button>' +
                '</div>' +
                '<div class="nm-search-body"></div>' +
            '</div>';

        var input = panelBody.querySelector('.nm-search-input');
        var clearBtn = panelBody.querySelector('.nm-search-clear');
        var body = panelBody.querySelector('.nm-search-body');

        function renderSuggest() {
            var hist = getHistory();
            var groups = [];
            Array.prototype.forEach.call(centerNav.children, function (child) {
                if (!child.classList) return;
                if (!child.classList.contains('ui-min-nav-item') && !child.classList.contains('ui-min-dropdown-menu')) return;
                var key = groupKey(child);
                if (key === 'search') return;
                groups.push({ key: key, label: spanText(triggerOf(child)) || key });
            });

            var html = '<div class="nm-sg">' +
                '<div class="nm-sg-title"><i class="fas fa-fire"></i>热门搜索</div>' +
                '<div class="nm-chips">' + chipsHtml(HOT_WORDS) + '</div>' +
            '</div>';

            if (hist.length) {
                html += '<div class="nm-sg">' +
                    '<div class="nm-sg-title nm-sg-title-history">' +
                        '<i class="fas fa-clock-rotate-left"></i><span>最近搜索</span>' +
                        '<button type="button" class="nm-clear-history" title="清空最近搜索"><i class="fas fa-trash-can"></i>清空最近搜索</button>' +
                    '</div>' +
                    '<div class="nm-chips">' + chipsHtml(hist, 'nm-chip-history') + '</div>' +
                '</div>';
            }

            html += '<div class="nm-sg">' +
                '<div class="nm-sg-title"><i class="fas fa-th-large"></i>功能分类</div>' +
                '<div class="nm-chips">' +
                    groups.map(function (g) {
                        return '<button type="button" class="nm-chip nm-chip-group" data-group="' + escHtml(g.key) + '">' +
                            '<i class="fas fa-folder"></i>' + escHtml(g.label) + '</button>';
                    }).join('') +
                '</div>' +
            '</div>';

            body.innerHTML = html;
        }

        function renderResults(term) {
            state.results = searchEntries(term);
            state.activeIndex = state.results.length ? 0 : -1;

            if (!state.results.length) {
                body.innerHTML =
                    '<div class="nm-empty">' +
                        '<div class="nm-empty-icon"><i class="fas fa-magnifying-glass"></i></div>' +
                        '<p class="nm-empty-text">没有找到与「<span>' + escHtml(term.trim()) + '</span>」相关的功能</p>' +
                        '<p class="nm-empty-sub">换个关键词试试，或点击下方热门搜索</p>' +
                        '<div class="nm-chips">' + chipsHtml(HOT_WORDS.slice(0, 6)) + '</div>' +
                    '</div>';
                return;
            }

            var suggests = state.results.slice(0, 4).map(function (r) { return r.entry.label; });
            var html = '<div class="nm-sg">' +
                '<div class="nm-sg-title"><i class="fas fa-wand-magic-sparkles"></i>猜你想搜</div>' +
                '<div class="nm-chips">' + chipsHtml(suggests) + '</div>' +
            '</div>';

            html += '<div class="nm-sr-meta">找到 <b>' + state.results.length + '</b> 个相关功能</div>';
            html += '<div class="nm-sr-list">';
            state.results.forEach(function (r, idx) {
                var e = r.entry;
                html += '<button type="button" class="nm-sr-item' + (idx === 0 ? ' active' : '') + '" data-idx="' + idx + '">' +
                    '<span class="nm-sr-icon"><i class="' + escHtml(e.icon) + '"></i></span>' +
                    '<span class="nm-sr-main">' +
                        '<span class="nm-sr-title">' + highlight(e.label, term) + '</span>' +
                        '<span class="nm-sr-desc">' + escHtml(e.group) + '</span>' +
                    '</span>' +
                    '<span class="nm-sr-crumb"><i class="fas fa-folder-open"></i>' + escHtml(e.group) + '</span>' +
                '</button>';
            });
            html += '</div>';
            body.innerHTML = html;
        }

        function updateActive() {
            var items = body.querySelectorAll('.nm-sr-item');
            items.forEach(function (el, i) {
                el.classList.toggle('active', i === state.activeIndex);
            });
            var cur = items[state.activeIndex];
            if (cur) cur.scrollIntoView({ block: 'nearest' });
        }

        function jumpToResult(idx) {
            var r = state.results[idx];
            if (!r) return;
            pushHistory(input.value.trim() || r.entry.label);
            var el = r.entry.el;
            closePanel();
            if (el && typeof el.click === 'function') el.click();
        }

        input.addEventListener('focus', function () {
            // 聚焦搜索框即视为固定面板，避免鼠标移出后输入内容被收起
            if (state.pinned) return;
            state.pinned = true;
            if (panel) panel.classList.add('nm-pinned');
            if (mask) mask.classList.add('nm-strong');
            var tr = triggerOf(state.group);
            if (tr) tr.classList.add('nm-pinned');
        });

        input.addEventListener('input', function () {
            var q = input.value;
            clearBtn.style.display = q.trim() ? 'grid' : 'none';
            if (q.trim()) renderResults(q); else renderSuggest();
        });

        input.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                if (!state.results.length) return;
                e.preventDefault();
                if (e.key === 'ArrowDown') {
                    state.activeIndex = (state.activeIndex + 1) % state.results.length;
                } else {
                    state.activeIndex = state.activeIndex <= 0 ? state.results.length - 1 : state.activeIndex - 1;
                }
                updateActive();
            } else if (e.key === 'Enter') {
                if (state.activeIndex >= 0 && state.results[state.activeIndex]) {
                    e.preventDefault();
                    jumpToResult(state.activeIndex);
                }
            }
        });

        clearBtn.addEventListener('click', function () {
            input.value = '';
            clearBtn.style.display = 'none';
            renderSuggest();
            input.focus();
        });

        var closeBtn = panelBody.querySelector('.nm-search-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', function () {
                closePanel();
            });
        }

        body.addEventListener('click', function (e) {
            // 面板内容会在点击后重绘（快捷跳转 / 搜索结果 / 分类切换），
            // 被点击的节点随即脱离文档，若不在此拦截冒泡，全局空白点击监听会误判为
            // “点击了面板外部”并立刻收起面板，导致快捷跳转看起来没有生效。
            e.stopPropagation();
            var clearHistBtn = e.target.closest('.nm-clear-history');
            if (clearHistBtn) {
                openClearHistoryConfirm(renderSuggest);
                return;
            }
            var resultBtn = e.target.closest('.nm-sr-item');
            if (resultBtn) {
                jumpToResult(parseInt(resultBtn.getAttribute('data-idx'), 10));
                return;
            }
            var groupChip = e.target.closest('.nm-chip-group');
            if (groupChip) {
                var key = groupChip.getAttribute('data-group');
                var target = null;
                Array.prototype.forEach.call(centerNav.children, function (child) {
                    if (groupKey(child) === key) target = child;
                });
                if (target) {
                    // 窄屏不展开下滑面板，直接进入该分类的首个功能
                    if (window.innerWidth <= 900) {
                        var groupEntries = entriesOf(target);
                        closePanel();
                        if (groupEntries.length && groupEntries[0].el) groupEntries[0].el.click();
                    } else {
                        openPanel(target, { pinned: true });
                    }
                }
                return;
            }
            var chip = e.target.closest('.nm-chip');
            if (chip) {
                var q = chip.getAttribute('data-q');
                if (q) {
                    input.value = q;
                    clearBtn.style.display = 'grid';
                    renderResults(q);
                    // 命中结果时直接跳转，作为快捷入口；无结果时保留关键词供继续修改
                    if (state.results.length) {
                        jumpToResult(0);
                    } else {
                        input.focus();
                    }
                }
            }
        });

        renderSuggest();
        if (focus) {
            // 等面板滑出动画开始后再聚焦，避免页面跳动
            setTimeout(function () {
                if (state.open && input) input.focus();
            }, 120);
        }
    }

    /* ==================== 打开 / 关闭 ==================== */
    function clearTriggerMarks() {
        if (!centerNav) return;
        centerNav.querySelectorAll('.nm-active, .nm-pinned').forEach(function (el) {
            el.classList.remove('nm-active', 'nm-pinned');
        });
    }

    function openPanel(group, opts) {
        opts = opts || {};
        if (!group || !centerNav || !centerNav.contains(group)) return;
        if (window.innerWidth <= 900) return;
        if (topnav.classList.contains('ui-edit-mode')) return;

        var key = groupKey(group) || ('idx-' + Array.prototype.indexOf.call(centerNav.children, group));
        cancelClose();

        var wasOpen = state.open;
        state.open = true;
        state.key = key;
        state.pinned = !!opts.pinned;
        state.group = group;

        clearTriggerMarks();
        var trigger = triggerOf(group);
        if (trigger) {
            trigger.classList.add('nm-active');
            if (state.pinned) trigger.classList.add('nm-pinned');
        }

        if (key === 'search') {
            renderSearch(!!opts.focus);
        } else {
            renderGroup(group);
        }

        // 遮罩：悬浮为轻模糊，固定为强模糊并拦截空白处点击
        mask.style.top = topnav.offsetHeight + 'px';
        mask.classList.add('nm-on');
        mask.classList.toggle('nm-strong', state.pinned);

        panel.classList.toggle('nm-pinned', state.pinned);

        // 首次打开：面板滑出 + 块状按钮依次入场
        // 已打开时切换条目：保留展开状态，仅重放内容入场动画，避免整块面板塌陷闪烁
        if (wasOpen) {
            panel.classList.remove('nm-swap');
            void panel.offsetHeight;
            panel.classList.add('nm-swap');
        } else {
            panel.classList.remove('nm-open', 'nm-swap');
            void panel.offsetHeight;
            panel.classList.add('nm-open');
        }

        if (!wasOpen) {
            // 面板高度变化时同步遮罩起点
            requestAnimationFrame(function () {
                mask.style.top = topnav.offsetHeight + 'px';
            });
        }
    }

    function cancelClose() {
        if (state.closeTimer) {
            clearTimeout(state.closeTimer);
            state.closeTimer = null;
        }
    }

    function scheduleClose() {
        cancelClose();
        if (state.pinned) return;
        state.closeTimer = setTimeout(function () {
            state.closeTimer = null;
            if (!state.pinned) closePanel();
        }, 160);
    }

    function closePanel() {
        cancelClose();
        state.open = false;
        state.pinned = false;
        state.key = null;
        state.group = null;
        state.hovered = null;
        state.results = [];
        state.activeIndex = -1;

        if (panel) panel.classList.remove('nm-open', 'nm-pinned', 'nm-swap');
        if (mask) mask.classList.remove('nm-on', 'nm-strong');
        clearTriggerMarks();

        var input = panelBody && panelBody.querySelector('.nm-search-input');
        if (input) input.blur();
    }

    /* ==================== 事件绑定 ==================== */
    function onNavOver(e) {
        if (topnav.classList.contains('ui-edit-mode')) return;
        if (state.pinned) return;
        if (window.innerWidth <= 900) return;

        var target = e.target;
        if (!target || !target.closest) return;
        var trigger = target.closest('.ui-min-nav-item');
        if (!trigger) return;

        var group = groupOf(trigger);
        if (!group) return;
        if (group === state.hovered) return;
        state.hovered = group;
        openPanel(group, { pinned: false });
    }

    function onNavLeave() {
        state.hovered = null;
        if (!state.pinned) scheduleClose();
    }

    function onNavClickCapture(e) {
        if (topnav.classList.contains('ui-edit-mode')) return;
        var target = e.target;
        if (!target || !target.closest) return;

        // 子菜单项由各自原有逻辑处理（程序化 click 也会走到这里）
        if (target.closest('.ui-min-dropdown-item')) return;

        var trigger = target.closest('.ui-min-nav-item');
        if (!trigger) return;
        var group = groupOf(trigger);
        if (!group) return;

        var key = groupKey(group);
        var isGroupTrigger = group.classList.contains('ui-min-dropdown-menu');
        var isSearch = key === 'search';

        // 单条目（赛季 / 商店 / 仓库 / 邮件 / 反馈等）：直接交给原有逻辑跳转
        if (!isGroupTrigger && !isSearch) {
            if (state.open) closePanel();
            return;
        }

        // 多条目 / 搜索条目：拦截原有下拉逻辑，由面板接管
        // 窄屏下滑面板不展开，继续交由页面原有下拉逻辑处理，避免点击无响应
        if (window.innerWidth <= 900) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();

        if (state.open && state.pinned && state.key === key) {
            closePanel();
            return;
        }
        openPanel(group, { pinned: true, focus: isSearch });
    }

    function onPanelClick(e) {
        if (e.target.closest('.nm-close')) {
            closePanel();
            return;
        }
        var block = e.target.closest('.nm-block');
        if (!block) return;
        var idx = parseInt(block.getAttribute('data-i'), 10);
        var entry = state.entries[idx];
        closePanel();
        if (entry && entry.el && typeof entry.el.click === 'function') {
            entry.el.click();
        }
    }

    function bindNav() {
        centerNav.addEventListener('mouseover', onNavOver);
        centerNav.addEventListener('mouseleave', onNavLeave);
        centerNav.addEventListener('click', onNavClickCapture, true);
        centerNav.addEventListener('focusin', function (e) {
            var trigger = e.target.closest && e.target.closest('.ui-min-nav-item');
            if (!trigger) return;
            var group = groupOf(trigger);
            if (group && !state.open) openPanel(group, { pinned: false });
        });

        panel.addEventListener('mouseenter', cancelClose);
        panel.addEventListener('mouseleave', function () {
            if (!state.pinned) scheduleClose();
        });
        panel.addEventListener('click', onPanelClick);
    }

    function bindGlobal() {
        document.addEventListener('click', function (e) {
            if (!state.pinned) return;
            if (topnav.contains(e.target)) return;
            closePanel();
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && state.open) closePanel();
        });

        window.addEventListener('resize', function () {
            if (window.innerWidth <= 900) closePanel();
        });

        // 导航结构被整体重建（如登录 → 大厅）时收起面板
        if (window.MutationObserver) {
            var mo = new MutationObserver(function () {
                if (state.open) closePanel();
            });
            mo.observe(centerNav, { childList: true });
        }
    }

    /* ==================== 个人卡片：整框点击 ==================== */
    function initUserCard() {
        var area = document.getElementById('uiMinUserArea');
        var dropdown = document.getElementById('uiMinUserDropdown');
        var btn = document.getElementById('uiMinUserMenuBtn');
        if (!area || !dropdown) return;

        function syncChevron(open) {
            if (!btn) return;
            var i = btn.querySelector('i');
            if (i) i.className = open ? 'fas fa-chevron-up' : 'fas fa-chevron-down';
        }

        area.addEventListener('click', function (e) {
            // 下三角按钮由原有逻辑处理；菜单内部点击不重复触发
            if (e.target.closest('#uiMinUserMenuBtn')) return;
            if (e.target.closest('#uiMinUserDropdown')) return;
            var willShow = !dropdown.classList.contains('show');
            // 打开前同步下拉卡片中的用户名/ID/等级，确保与下三角入口显示一致
            if (willShow && typeof syncMinimalistUserInfo === 'function') {
                try { syncMinimalistUserInfo(); } catch (err) {}
            }
            dropdown.classList.toggle('show', willShow);
            syncChevron(willShow);
        });
    }

    /* ==================== 初始化 ==================== */
    function init() {
        topnav = document.getElementById(NAV_ID);
        centerNav = topnav && topnav.querySelector('.ui-min-topnav-center');
        if (!topnav || !centerNav) {
            // 导航栏可能延迟渲染，重试一次
            setTimeout(function () {
                topnav = document.getElementById(NAV_ID);
                centerNav = topnav && topnav.querySelector('.ui-min-topnav-center');
                if (!topnav || !centerNav) return;
                createPanel();
                createMask();
                bindNav();
                bindGlobal();
                initUserCard();
            }, 600);
            return;
        }
        createPanel();
        createMask();
        bindNav();
        bindGlobal();
        initUserCard();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
