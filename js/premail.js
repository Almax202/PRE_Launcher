// 邮件附件/物品图标统一渲染：优先使用 Lucide（lucide-bridge.js），桥接层缺失时回退 Font Awesome
function _mailItemIconHtml(icon, color) {
    if (typeof preIcon === 'function') return preIcon(icon, color ? { color: color } : {});
    return '<i class="' + icon + '"' + (color ? ' style="color:' + color + ';"' : '') + '></i>';
}

// 邮件系统二次确认：统一使用启动器默认确认弹窗样式，旧弹窗与浏览器原生弹窗作为兜底
function mailConfirm(opts) {
    if (typeof window.showLauncherConfirm === 'function') {
        window.showLauncherConfirm(opts);
        return;
    }
    if (typeof showConfirm === 'function') {
        showConfirm(opts.title, opts.desc, opts.onConfirm);
        return;
    }
    if (window.confirm && window.confirm(opts.desc)) opts.onConfirm();
}

var mailSystem = {
    MAX_MAILS: 200,
    MAX_HISTORY: 200,
    
    MAIL_STORAGE_KEYS: {
        MAILS: 'mails',
        MAIL_HISTORY: 'mailHistory',
        LAST_MAIL_VERSION: 'last_mail_version'
    },
    
    getUserPrefix: function() {
        var currentUser = localStorage.getItem('currentUser');
        if (currentUser) {
            try {
                var user = JSON.parse(currentUser);
                return user.username ? user.username + '_' : '';
            } catch(e) {
                console.error('[MailSystem] Failed to parse currentUser:', e);
                return '';
            }
        }
        return '';
    },
    
    getStorageKey: function(baseKey) {
        return this.getUserPrefix() + baseKey;
    },
    
    getMails: function() {
        var mails = localStorage.getItem(this.getStorageKey(this.MAIL_STORAGE_KEYS.MAILS));
        return mails ? JSON.parse(mails) : [];
    },

    // 获取当前在有效期内的邮件（无 expireTime 或尚未过期）
    getValidMails: function() {
        var now = Date.now();
        return this.getMails().filter(function(m) {
            return !m.expireTime || m.expireTime >= now;
        });
    },

    // 获取在有效期内的邮件数量
    getValidMailCount: function() {
        return this.getValidMails().length;
    },
    
    saveMails: function(mails) {
        localStorage.setItem(this.getStorageKey(this.MAIL_STORAGE_KEYS.MAILS), JSON.stringify(mails));
    },
    
    getMailHistory: function() {
        var history = localStorage.getItem(this.getStorageKey(this.MAIL_STORAGE_KEYS.MAIL_HISTORY));
        return history ? JSON.parse(history) : [];
    },
    
    saveMailHistory: function(history) {
        if (history.length > this.MAX_HISTORY) {
            history = history.slice(0, this.MAX_HISTORY);
        }
        localStorage.setItem(this.getStorageKey(this.MAIL_STORAGE_KEYS.MAIL_HISTORY), JSON.stringify(history));
    },
    
    addMail: function(mail) {
        var mails = this.getMails();
        if (mails.length >= this.MAX_MAILS) {
            mails.pop();
        }
        mails.unshift(mail);
        this.saveMails(mails);
        this.updateMailNotification();
    },
    
    removeMail: function(mailId) {
        var mails = this.getMails();
        mails = mails.filter(function(m) { return m.id !== mailId; });
        this.saveMails(mails);
        this.updateMailNotification();
    },
    
    markAsRead: function(mailId) {
        var mails = this.getMails();
        var noticeToClaim = null;
        mails.forEach(function(m) {
            if (m.id === mailId) {
                // 通知类邮件：首次阅读即视为领取（无可领取内容也要置位）
                if (m.mailType === 'notice' && !m.isClaimed) {
                    m.isClaimed = true;
                    noticeToClaim = m;
                }
                m.isRead = true;
            }
        });

        // 通知类邮件阅读后写入领取记录（rewards 为空数组，以 mailType 标识）
        if (noticeToClaim) {
            var history = this.getMailHistory();
            // 幂等保护：同封邮件已有记录时不重复写入
            var alreadyRecorded = history.some(function(h) { return h.id === noticeToClaim.id; });
            if (!alreadyRecorded) {
                history.unshift({
                    id: noticeToClaim.id,
                    title: noticeToClaim.title,
                    sender: noticeToClaim.sender,
                    content: noticeToClaim.content || '',
                    mailType: 'notice',
                    rewards: [],
                    claimTime: Date.now()
                });
                this.saveMailHistory(history);
            }
        }

        this.saveMails(mails);
        this.updateMailNotification();
    },
    
    claimMail: function(mailId) {
        var mails = this.getMails();
        var mail = mails.find(function(m) { return m.id === mailId; });
        if (!mail || mail.isClaimed) return false;
        // 通知类邮件无附件，不适用奖励领取流程（应走 markAsRead）
        if (mail.mailType === 'notice') return false;
        
        // 发放对象二次校验：若邮件要求注册时间早于指定时间点，
        // 即使邮件已存在于邮箱中，也不允许不符合条件的账户领取。
        // 与 isMailAvailable 保持一致的宽松策略：无法判定注册时间时放行，
        // 仅当能明确判定账户注册时间晚于门槛时才拦截。
        if (mail.requireRegisteredBefore) {
            var deadlineTime = typeof mail.requireRegisteredBefore === 'string' 
                ? this.parseCSTTime(mail.requireRegisteredBefore) 
                : mail.requireRegisteredBefore;
            
            if (deadlineTime !== null) {
                var userRegTime = this.getUserRegisterTime();
                if (userRegTime !== null && userRegTime >= deadlineTime) {
                    console.log('[MailSystem] Mail claim blocked by registration time check:', mailId);
                    return false;
                }
            }
        }
        
        // 应用附件奖励
        // 当前支持类型：
        //   - experience：经验值，领取后立即对账户等级生效
        //   - precoin：PRE Coin，通过 addPreCoin 领取后立即生效到 PRE Coin 系统
        //   - background：背景奖励，仅记录到领取历史中（由用户在历史中预览/应用）
        //   - warehouse：仓库道具，通过 warehouseAddItem 自动发放到仓库（与 WAREHOUSE_ITEMS 联动）
        // 后续新增奖励类型可在此处扩展
        if (mail.attachments && mail.attachments.length > 0) {
            mail.attachments.forEach(function(att) {
                if (att.type === 'experience' && att.count) {
                    if (typeof addCheckinExp === 'function') {
                        addCheckinExp(att.count);
                    } else {
                        console.warn('[MailSystem] addCheckinExp not available, experience reward skipped:', att.count);
                    }
                } else if (att.type === 'precoin' && att.count) {
                    // PRE Coin：领取后立即到账生效到 PRE Coin 系统
                    if (typeof addPreCoin === 'function') {
                        addPreCoin(att.count, '邮件附件');
                    } else {
                        console.warn('[MailSystem] addPreCoin not available, PRE Coin reward skipped:', att.count);
                    }
                } else if (att.type === 'warehouse' && att.itemId) {
                    // 仓库道具：自动调用仓库发放接口，无需邮件系统维护道具列表
                    if (typeof warehouseAddItem === 'function') {
                        warehouseAddItem(att.itemId, att.count || 1, '邮件附件');
                    } else {
                        console.warn('[MailSystem] warehouseAddItem not available, warehouse item skipped:', att.itemId);
                    }
                }
            });
        }
        
        mail.isClaimed = true;
        
        var history = this.getMailHistory();
        history.unshift({
            id: mail.id,
            title: mail.title,
            sender: mail.sender,
            content: mail.content || '',
            rewards: mail.attachments || [],
            claimTime: Date.now()
        });
        this.saveMailHistory(history);
        
        this.saveMails(mails);
        this.updateMailNotification();
        return true;
    },
    
    removeExpiredMails: function() {
        var now = Date.now();
        var mails = this.getMails();
        var expiredCount = 0;
        mails = mails.filter(function(m) {
            if (m.expireTime && m.expireTime < now) {
                expiredCount++;
                return false;
            }
            return true;
        });
        if (expiredCount > 0) {
            this.saveMails(mails);
            this.updateMailNotification();
        }
        return expiredCount;
    },
    
    updateMailNotification: function() {
        var mails = this.getMails();
        var unreadCount = mails.filter(function(m) { return !m.isRead; }).length;
        var dot = document.getElementById('mailNotificationDot');
        if (dot) {
            dot.style.display = unreadCount > 0 ? 'block' : 'none';
        }
        // 即时通知顶部导航气泡刷新（新邮件到达/已读状态变化时立即弹出或隐藏）
        if (typeof notifyUnreadStateChanged === 'function') {
            notifyUnreadStateChanged();
        }
    },
    
    getLastMailVersion: function() {
        var version = localStorage.getItem(this.getStorageKey(this.MAIL_STORAGE_KEYS.LAST_MAIL_VERSION));
        return version ? parseInt(version, 10) : 0;
    },
    
    setLastMailVersion: function(version) {
        localStorage.setItem(this.getStorageKey(this.MAIL_STORAGE_KEYS.LAST_MAIL_VERSION), version.toString());
    },
    
    parseCSTTime: function(timeStr) {
        var match = timeStr.match(/(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})/);
        if (match) {
            var year = parseInt(match[1], 10);
            var month = parseInt(match[2], 10) - 1;
            var day = parseInt(match[3], 10);
            var hour = parseInt(match[4], 10);
            var minute = parseInt(match[5], 10);
            var second = parseInt(match[6], 10);
            
            return Date.UTC(year, month, day, hour, minute, second) - 8 * 60 * 60 * 1000;
        }
        return null;
    },
    
    // ==================== 账户注册时间检查系统 ====================
    // 用于判定邮件发放对象：当邮件模板配置了 requireRegisteredBefore 时，
    // 仅当当前账户的注册时间早于该时间点，邮件才会被发放与显示。
    // 每个邮件模板均可独立配置该字段，便于后续灵活发放邮件。
    getUserRegisterTime: function() {
        var currentUserStr = localStorage.getItem('currentUser');
        if (!currentUserStr) {
            console.warn('[MailSystem] getUserRegisterTime: no currentUser in localStorage');
            return null;
        }
        
        try {
            var currentUser = JSON.parse(currentUserStr);
            if (!currentUser || !currentUser.username) {
                console.warn('[MailSystem] getUserRegisterTime: currentUser has no username');
                return null;
            }
            
            var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
            var foundUser = users.find(function(u) { return u.username === currentUser.username; });
            
            if (!foundUser) {
                console.warn('[MailSystem] getUserRegisterTime: user not found in registeredUsers:', currentUser.username);
                return null;
            }
            
            if (!foundUser.createdAt) {
                console.warn('[MailSystem] getUserRegisterTime: user has no createdAt field:', currentUser.username);
                return null;
            }
            
            var ts = new Date(foundUser.createdAt).getTime();
            if (isNaN(ts)) {
                console.warn('[MailSystem] getUserRegisterTime: createdAt is unparseable:', foundUser.createdAt);
                return null;
            }
            
            return ts;
        } catch(e) {
            console.error('[MailSystem] Failed to get user register time:', e);
            return null;
        }
    },
    
    isMailAvailable: function(mailTemplate) {
        var now = Date.now();
        var mailId = mailTemplate.id || 'unknown';
        
        if (mailTemplate.startTime) {
            var startTime = typeof mailTemplate.startTime === 'string' 
                ? this.parseCSTTime(mailTemplate.startTime) 
                : mailTemplate.startTime;
            
            if (startTime !== null && now < startTime) {
                console.log('[MailSystem] isMailAvailable: BLOCKED by startTime check',
                    'mailId:', mailId,
                    'now:', now, '(' + new Date(now).toLocaleString() + ')',
                    'startTime:', startTime, '(' + new Date(startTime).toLocaleString() + ')',
                    'now < startTime:', now < startTime);
                return false;
            }
        }
        
        if (mailTemplate.endTime) {
            var endTime = typeof mailTemplate.endTime === 'string' 
                ? this.parseCSTTime(mailTemplate.endTime) 
                : mailTemplate.endTime;
            
            if (endTime !== null && now > endTime) {
                console.log('[MailSystem] isMailAvailable: BLOCKED by endTime check',
                    'mailId:', mailId,
                    'now:', now, '(' + new Date(now).toLocaleString() + ')',
                    'endTime:', endTime, '(' + new Date(endTime).toLocaleString() + ')',
                    'now > endTime:', now > endTime);
                return false;
            }
        }
        
        // 发放对象注册时间检查：若邮件模板要求注册时间早于指定时间点，
        // 则校验当前账户注册时间。
        // 注意：当无法确定账户注册时间时（如老账户缺少 createdAt 字段），
        // 默认放行——因为这类账户通常早于该字段引入时间，本身就符合发放条件。
        // 仅当能明确判定账户注册时间晚于门槛时才拦截。
        if (mailTemplate.requireRegisteredBefore) {
            var deadlineTime = typeof mailTemplate.requireRegisteredBefore === 'string' 
                ? this.parseCSTTime(mailTemplate.requireRegisteredBefore) 
                : mailTemplate.requireRegisteredBefore;
            
            if (deadlineTime !== null) {
                var userRegTime = this.getUserRegisterTime();
                console.log('[MailSystem] isMailAvailable: requireRegisteredBefore check',
                    'mailId:', mailId,
                    'deadlineTime:', deadlineTime, '(' + new Date(deadlineTime).toLocaleString() + ')',
                    'userRegTime:', userRegTime, userRegTime !== null ? '(' + new Date(userRegTime).toLocaleString() + ')' : 'null (will pass)');
                
                if (userRegTime !== null && userRegTime >= deadlineTime) {
                    console.log('[MailSystem] isMailAvailable: BLOCKED by registration time check',
                        'userRegTime(' + new Date(userRegTime).toLocaleString() + ') >= deadlineTime(' + new Date(deadlineTime).toLocaleString() + ')');
                    return false;
                }
            }
        }
        
        console.log('[MailSystem] isMailAvailable: PASSED', mailId);
        return true;
    },
    
    // ==================== 增量邮件发放系统 ====================
    // 每次新增邮件或更新邮件内容时，添加新的版本号和邮件数据
    // 新增邮件版本示例：
        // {
        //     version: 2,
        //     date: "2026-07-21",
        //     mails: [
        //         {
        //             id: 'event_mail_001',
        //             title: '限时活动奖励',
        //             sender: 'PRE Launcher',
        //             content: '感谢您参与本次活动！这里是您的专属奖励。',
        //             attachments: [
        //                 { name: '活动限定背景', type: 'background', gradient: '...' },
        //                 { name: '金币', type: 'currency', count: 100 }
        //             ],
        //             startTime: "2026-07-21 10:00:00",
        //             endTime: "2026-07-28 10:00:00"
        //         }
        //     ]
        // }
    mailVersions: [
        
        {
            version: 1,
            date: "2026-07-20",
            mails: [
                {
                    id: 'test_mail_001',
                    title: '欢迎使用邮件系统',
                    sender: 'PRE Launcher',
                    content: '感谢您使用PRE Launcher！这是一封测试奖励邮件，您可以点击 "领取" 按钮以获得测试的「鎏金幻彩」背景奖励。\n\n该邮件的领取有效期已延长至 2026-08-31 23:59:59 (UTC+8)，过期后将无法领取，请注意领取时间。\n\n祝您使用愉快！',
                    attachments: [
                        { name: '鎏金幻彩', type: 'background', gradient: 'radial-gradient(circle at 10% 20%, rgba(255, 223, 0, 0.2) 0%, transparent 35%), radial-gradient(circle at 90% 80%, rgba(139, 92, 246, 0.18) 0%, transparent 40%), radial-gradient(circle at 50% 50%, rgba(251, 146, 60, 0.15) 0%, transparent 50%), radial-gradient(circle at 30% 70%, rgba(236, 72, 153, 0.12) 0%, transparent 45%), radial-gradient(circle at 70% 30%, rgba(59, 130, 246, 0.1) 0%, transparent 40%), linear-gradient(135deg, #0f0f1a 0%, #1a1a2e 20%, #16213e 40%, #0f3460 60%, #533483 80%, #e94560 100%)' }
                    ],
                    startTime: "2026-07-20 09:00:00",
                    endTime: "2026-08-31 23:59:59"
                }
            ]
        },
        {
            version: 2,
            date: "2026-07-21",
            mails: [
                {
                    id: 'monthly_mail_july',
                    title: '七月限定动态背景',
                    sender: 'PRE Launcher',
                    content: '七月限定动态背景「七月流火」已发放！点击"领取"按钮即可获得这一专属背景。\n\n该背景采用暖色调渐变设计，象征着七月的热情与活力，右下角带有年月数字显示和动态星光效果。\n\n同时我们也一并延长了上一封邮件中「鎏金幻彩」背景的领取有效期，现已延长至 2026-08-31 23:59:59 (UTC+8)，以防用户忘记领取。\n\n该动态背景领取有效期截止至 2026-08-31 23:59:59 (UTC+8)，请及时领取！\n\n祝您使用愉快！',
                    attachments: [
                        { 
                            name: '七月流火', 
                            type: 'background', 
                            gradient: 'radial-gradient(circle at 15% 15%, rgba(255, 200, 50, 0.3) 0%, transparent 40%), radial-gradient(circle at 85% 85%, rgba(255, 100, 50, 0.25) 0%, transparent 45%), radial-gradient(circle at 50% 50%, rgba(255, 150, 0, 0.2) 0%, transparent 55%), radial-gradient(circle at 30% 70%, rgba(255, 230, 100, 0.15) 0%, transparent 50%), radial-gradient(circle at 70% 30%, rgba(255, 80, 80, 0.15) 0%, transparent 50%), linear-gradient(135deg, #fff7ed 0%, #ffedd5 15%, #fed7aa 30%, #fdba74 45%, #fb923c 60%, #f97316 75%, #ea580c 90%, #c2410c 100%)',
                            isDynamic: true,
                            backgroundSize: '200% 200%',
                            animation: 'monthlyShift 20s ease infinite',
                            particles: true,
                            showDate: true,
                            dateText: '2026.07'
                        }
                    ],
                    startTime: "2026-07-21 19:20:00",
                    endTime: "2026-08-31 23:59:59"
                }
            ]
        },
        {
            version: 3,
            date: "2026-08-08",
            mails: [
                {
                    id: 'monthly_mail_august',
                    title: '八月限定动态背景',
                    sender: 'PRE Launcher',
                    content: '八月限定动态背景「八月鎏金」已发放！点击"领取"按钮即可获得这一专属背景。\n\n该背景采用深金、琥珀与初秋渐变配色，象征着八月的成熟与华美，右下角带有年月数字显示和动态粒子效果，为您的桌面带来浓郁的秋意氛围。\n\n该动态背景领取有效期截止至 2026-08-31 23:59:59 (UTC+8)，请及时领取！\n\n祝您使用愉快！',
                    attachments: [
                        { 
                            name: '八月鎏金', 
                            type: 'background', 
                            gradient: 'radial-gradient(circle at 12% 18%, rgba(218, 165, 32, 0.35) 0%, transparent 40%), radial-gradient(circle at 88% 82%, rgba(255, 140, 0, 0.25) 0%, transparent 45%), radial-gradient(circle at 50% 50%, rgba(255, 215, 0, 0.2) 0%, transparent 55%), radial-gradient(circle at 28% 72%, rgba(139, 90, 43, 0.18) 0%, transparent 50%), radial-gradient(circle at 72% 28%, rgba(46, 139, 142, 0.12) 0%, transparent 45%), linear-gradient(135deg, #1a0f00 0%, #2d1810 15%, #4a2c1a 30%, #8b6914 45%, #b8860b 55%, #daa520 65%, #cd853f 75%, #6b4423 85%, #2e2e2e 100%)',
                            isDynamic: true,
                            backgroundSize: '300% 300%',
                            animation: 'augustShift 18s ease infinite',
                            particles: true,
                            showDate: true,
                            dateText: '2026.08'
                        }
                    ],
                    startTime: "2026-08-08 09:00:00",
                    endTime: "2026-08-31 23:59:59"
                }
            ]
        },
        {
            version: 4,
            date: "2026-08-27",
            mails: [
                {
                    id: 'compensation_mail_20260827',
                    title: '2026-08-27 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-08-27 推送的 RC 3.0.1.2 (c1) 版本更新中，我们对启动器进行了多项功能优化与问题修复。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上 300 经验值作为版本更新补偿。领取后将立即对您的账户等级生效，助力您在秋季签到等级提速活动中更进一步。\n\n本邮件发放对象为 2026-08-27 09:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-03 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值',
                            type: 'experience',
                            count: 300,
                            icon: 'fa-star'
                        }
                    ],
                    startTime: "2026-08-27 09:00:00",
                    endTime: "2026-09-03 23:59:59",
                    requireRegisteredBefore: "2026-08-27 09:00:00"
                }
            ]
        },
        {
            version: 5,
            date: "2026-08-27",
            mails: [
                {
                    id: 'checkin_fix_compensation_20260827',
                    title: '「秋季签到与等级提速特别活动」错误修复与补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n我们在 2026-08-27 发现「秋季签到与等级提速特别活动」的签到天数计算存在逻辑错误——部分用户在首次进入时即可领取多天的签到奖励，这不符合活动设计预期。\n\n该问题已在 RC 3.0.1.2 (c2) 补丁中修复，签到天数将改为基于您的实际登录记录进行计算，每天登录仅解锁一天。\n\n为感谢您的理解与支持，我们为在 2026-08-27 11:00:00 之前注册的所有账户发放 1000 经验值作为补偿，助力您的账号等级提升。\n\n本邮件领取有效期截至 2026-09-03 23:59:59 (UTC+8)，请及时领取！\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值',
                            type: 'experience',
                            count: 1000,
                            icon: 'fa-star'
                        }
                    ],
                    startTime: "2026-08-27 11:00:00",
                    endTime: "2026-09-03 23:59:59",
                    requireRegisteredBefore: "2026-08-27 11:00:00"
                }
            ]
        },
        {
            version: 6,
            date: "2026-08-28",
            mails: [
                {
                    id: 'half_anniversary_mail_20260828',
                    title: 'PRE Launcher 半周年奖励',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n时光荏苒，PRE Launcher 已悄然走过半个年头。自上线以来，正是有您的陪伴、支持与反馈，启动器才能不断成长与完善。值此半周年之际，向您致以最诚挚的感谢！\n\n为庆祝这一时刻，我们为您准备了半周年专属奖励：\n· 半周年纪念徽章 ×1——半周年庆典限定纪念徽章；\n· 先驱者勋章 ×1——授予一路同行的您，见证启动器的每一步成长；\n· 补签卡 ×2——可在部分签到活动中补领未解锁的奖励；\n· 经验值补给卡 Ⅰ ×1——在仓库中使用后即可获得 1000 点经验值，立即对账户等级生效。\n\n（注：在2026-08-31的平衡性更新调整后该补给卡可给予的经验值已变为 300 点。在2026-08-31之前领取过该邮件并使用该补给卡的账户不受影响，还请谅解。）\n\n点击"领取"按钮即可将上述奖励全部收入囊中。\n\n本次奖励无发放对象限制，凡在领取有效期内的账户均可领取；\n领取有效期截至 2026-09-28 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n愿我们在下一个半年继续同行，祝您使用愉快！',
                    attachments: [
                        { name: '半周年纪念徽章', type: 'warehouse', itemId: 'half_anniv_badge', count: 1 },
                        { name: '先驱者勋章', type: 'warehouse', itemId: 'medal_pioneer', count: 1 },
                        { name: '补签卡', type: 'warehouse', itemId: 'makeup_card', count: 2 },
                        { name: '经验值补给卡 Ⅰ', type: 'warehouse', itemId: 'exp_supply_1', count: 1 }
                    ],
                    startTime: "2026-08-28 12:00:00",
                    endTime: "2026-09-28 23:59:59"
                }
            ]
        },
        {
            version: 7,
            date: "2026-08-29",
            mails: [
                {
                    id: 'compensation_mail_20260829',
                    title: '2026-08-29 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-08-29 推送的版本更新中，我们为启动器新增了 PRE Coin 经济系统、每日/每周任务以及 PRE Launcher 商店等全新功能，并对若干体验细节进行了修复与优化。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上版本更新补偿：300 经验值 + 经验值加成卡 Ⅰ ×1。经验值领取后将立即对您的账户等级生效；经验值加成卡 Ⅰ 将发放至您的仓库，使用后30分钟内经验获取提升5%（可与不同类型加成卡叠加）。\n\n本邮件发放对象为 2026-08-29 15:30:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-05 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值',
                            type: 'experience',
                            count: 300,
                            icon: 'fa-star'
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-08-29 15:30:00",
                    endTime: "2026-09-05 23:59:59",
                    requireRegisteredBefore: "2026-08-29 15:30:00"
                }
            ]
        },
        {
            version: 8,
            date: "2026-08-29",
            mails: [
                {
                    id: 'shop_launch_reward_20260829',
                    title: 'PRE Launcher 商店上线奖励',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\nPRE Launcher 商店已正式上线！您现在可以通过每日任务、每周任务、签到、小游戏以及各类活动等途径获取 PRE Coin，并在商店中兑换仓库道具、每日限购商品与超值组合礼包。\n\n为庆祝商店上线，我们向所有用户发放上线奖励：1000 PRE Coin！点击"领取"按钮后，PRE Coin 将立即到账并对您的账户余额生效，您可随时打开商店进行兑换。\n\n本次奖励无发放对象限制，凡在领取有效期内的账户均可领取；\n领取有效期截至 2026-09-12 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您购物愉快！',
                    attachments: [
                        {
                            name: 'PRE Coin',
                            type: 'precoin',
                            count: 1000,
                            icon: 'fa-coins'
                        }
                    ],
                    startTime: "2026-08-29 15:30:00",
                    endTime: "2026-09-12 23:59:59"
                }
            ]
        },
        {
            version: 9,
            date: "2026-08-31",
            mails: [
                {
                    id: 'compensation_mail_20260831',
                    title: '账户等级及其经验值平衡性调整和商店物品内容的修改及其价格的更新 - 补偿邮件',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-08-31 的更新中，我们对账户等级与经验值系统进行了平衡性调整，并对商店物品内容与价格进行了更新，具体如下：\n\n一、经验值补给卡调整：经验值补给卡 Ⅰ/Ⅱ/Ⅲ 的经验值分别调整为 300/600/1000 点，并全新推出经验值补给卡 Ⅳ（使用后获得 2000 点经验值）。\n\n二、经验值加成卡调整：经验值加成卡 Ⅰ/Ⅱ/Ⅲ 的加成幅度分别调整为 5%/15%/30%，并优化叠加机制——三种不同类型的加成卡可同时叠加生效（最高可叠加至 +50%），同类型加成卡不可叠加，最多同时叠加 3 张。\n\n三、升级公式调整：升级所需经验值调整为分档公式——1-19 级为 50+(等级+1)×30，20-49 级为 80+(等级+2)×50，50 级及以上为 100+(等级+5)×80，账户升级节奏将更加平滑合理。\n\n四、商店更新：商店新增「每月限购」与「累计限购」两个分类，每周限购分类内新增组合包商品；全新上架经验值补给卡 Ⅳ、月度特供系列商品、月度成长补给包与每周轻量补给包，并对部分商品价格进行了调整。\n\n感谢您对本次调整的理解与支持，同时我们也对此次的突然调整感到抱歉，在此之前没有通过公告或邮件来提前告知各位用户，因此我们特为您奉上补偿：自选物品兑换卡 ×1 + 经验值补给卡 Ⅳ ×1。领取邮件后自选物品兑换卡将存放至您的仓库，使用后可任选一个当前版本商店内正在售卖的物品进行兑换获取（可兑换包括之后新加入的物品，不含组合包）；经验值补给卡 Ⅳ 使用后获得 2000 点经验值，将立即对您的账户等级生效。\n\n本邮件发放对象为 2026-08-31 11:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-07 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '自选物品兑换卡',
                            type: 'warehouse',
                            itemId: 'exchange_card',
                            count: 1
                        },
                        {
                            name: '经验值补给卡 Ⅳ',
                            type: 'warehouse',
                            itemId: 'exp_supply_4',
                            count: 1
                        }
                    ],
                    startTime: "2026-08-31 11:00:00",
                    endTime: "2026-09-07 23:59:59",
                    requireRegisteredBefore: "2026-08-31 11:00:00"
                }
            ]
        },
        {
            version: 10,
            date: "2026-09-01",
            mails: [
                {
                    id: 'monthly_mail_september',
                    title: '九月限定动态背景',
                    sender: 'PRE Launcher',
                    content: '九月限定动态背景「九月月华」已发放！点击"领取"按钮即可获得这一专属背景。\n\n该背景以初秋夜空与中秋月色为主题，采用深靛夜幕与月华银蓝渐变配色，缀以温润的月金光晕，右下角带有年月数字显示和动态星粒子效果，为您的桌面带来宁静祥和的九月月夜氛围。\n\n时值九月，暑气渐消，玉露初凉，中秋将至。愿这轮明月为您送去圆满与安宁，祝您在新的一个月里诸事顺遂。\n\n该动态背景领取有效期截止至 2026-09-30 23:59:59 (UTC+8)，请及时领取！\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '九月月华',
                            type: 'background',
                            gradient: 'radial-gradient(circle at 20% 15%, rgba(170, 200, 255, 0.28) 0%, transparent 40%), radial-gradient(circle at 85% 80%, rgba(255, 220, 150, 0.22) 0%, transparent 45%), radial-gradient(circle at 55% 45%, rgba(220, 235, 255, 0.16) 0%, transparent 50%), radial-gradient(circle at 10% 75%, rgba(110, 120, 220, 0.2) 0%, transparent 50%), radial-gradient(circle at 78% 25%, rgba(255, 190, 130, 0.14) 0%, transparent 45%), linear-gradient(135deg, #0a0e23 0%, #131a3a 15%, #1c2750 30%, #2b3a6b 45%, #46588f 60%, #6f81b0 75%, #a5b4d8 88%, #3d4c7d 100%)',
                            isDynamic: true,
                            backgroundSize: '300% 300%',
                            animation: 'septemberShift 22s ease infinite',
                            particles: true,
                            showDate: true,
                            dateText: '2026.09'
                        }
                    ],
                    startTime: "2026-09-01 12:30:00",
                    endTime: "2026-09-30 23:59:59"
                }
            ]
        },
        {
            version: 11,
            date: "2026-09-01",
            mails: [
                {
                    id: 'compensation_mail_20260901',
                    title: '2026-09-01 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上版本更新补偿：经验值补给卡 Ⅰ ×1。经验值补给卡 Ⅰ 领取后将发放至您的仓库，使用后获得300点经验值，将立即对账户等级生效。。\n\n本邮件发放对象为 2026-09-01 12:30:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-08 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        }
                    ],
                    startTime: "2026-09-01 12:30:00",
                    endTime: "2026-09-08 23:59:59",
                    requireRegisteredBefore: "2026-09-01 12:30:00"
                }
            ]
        },
        {
            version: 12,
            date: "2026-09-03",
            mails: [
                {
                    id: 'compensation_mail_20260903',
                    title: '2026-09-03 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n在本次轻量更新中，我们对每日签到功能进行了优化与改善，现在您可以通过每日签到功能来获取更多丰富的每日奖励。\n每日签到除 EXP 和 PRE Coin 外，还可获得限时道具（所有通过签到获得的物品都具有时效性，有效期为14天，过期后该物品将从您的仓库中自动清除）。工作日物品随周数提升等级，周末发放固定简单物品（补签卡 / 幸运币）。\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上版本更新补偿：经验值补给卡 Ⅰ ×1。\n\n同时因为每日签到机制不可补签的原因，我们也考虑到部分用户在本次更新之前就已经完成了本日的签到，鉴于此我们将发放在2026-09-01至2026-09-03中，这三天的每日签到奖励（本次额外补偿发放的签到奖励不视为限时物品，长期有效）。\n\n本邮件发放对象为 2026-09-03 14:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-10 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        },
                        {
                            name: '补签卡',
                            type: 'warehouse',
                            itemId: 'makeup_card',
                            count: 1
                        },
                        {
                            name: '幸运币',
                            type: 'warehouse',
                            itemId: 'luck_coin',
                            count: 1
                        }
                    ],
                    startTime: "2026-09-03 14:00:00",
                    endTime: "2026-09-10 23:59:59",
                    requireRegisteredBefore: "2026-09-03 14:00:00"
                }
            ]
        },
        {
            version: 13,
            date: "2026-09-05",
            mails: [
                {
                    id: 'compensation_mail_20260905',
                    title: '2026-09-05 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n在本次更新中，我们新增了全新重置改版的「音乐播放器」，并对其余功能进行了修复和优化。 \n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上版本更新补偿：经验值补给卡 Ⅰ ×1。 \n\n本邮件发放对象为 2026-09-05 16:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-12 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                    ],
                    startTime: "2026-09-05 16:00:00",
                    endTime: "2026-09-12 23:59:59",
                    requireRegisteredBefore: "2026-09-05 16:00:00"
                }
            ]
        },
        {
            version: 14,
            date: "2026-09-07",
            mails: [
                {
                    id: 'compensation_mail_20260907',
                    title: '2026-09-07 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n在本次更新中，我们为音乐播放器新增了完整的歌词系统（LRC 歌词滚动显示、自定义歌词文件上传）、内置调音器与均衡器面板（9 种预设混音 + 7 段 EQ + 低音/高音/立体声/主音量调节），并新增控制条收起/展开、快速跳转、重置播放器设置等功能，带来十余项体验优化与问题修复。\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上版本更新补偿：经验值补给卡 Ⅰ ×1。经验值补给卡 Ⅰ 领取后将发放至您的仓库，使用后获得 300 点经验值，将立即对您的账户等级生效。\n\n本邮件发放对象为 2026-09-07 14:20:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-14 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        }
                    ],
                    startTime: "2026-09-07 14:20:00",
                    endTime: "2026-09-14 23:59:59",
                    requireRegisteredBefore: "2026-09-07 14:20:00"
                }
            ]
        },
        {
            version: 15,
            date: "2026-09-15",
            mails: [
                {
                    id: 'compensation_mail_20260915',
                    title: '2026-09-15 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上版本更新补偿：经验值补给卡 Ⅰ ×1。经验值补给卡 Ⅰ 领取后将发放至您的仓库，使用后获得 300 点经验值，将立即对您的账户等级生效。\n\n本邮件发放对象为 2026-09-15 10:20:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-22 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        }
                    ],
                    startTime: "2026-09-15 10:20:00",
                    endTime: "2026-09-22 23:59:59",
                    requireRegisteredBefore: "2026-09-15 10:20:00"
                }
            ]
        },
        {
            version: 16,
            date: "2026-09-17",
            mails: [
                {
                    id: 'compensation_mail_20260917',
                    title: '2026-09-17 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上版本更新补偿：经验值补给卡 Ⅰ ×1 和 经验值加成卡 Ⅰ，所有物品领取后将发放至您的仓库。\n\n本邮件发放对象为 2026-09-17 17:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-24 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-09-17 17:00:00",
                    endTime: "2026-09-24 23:59:59",
                    requireRegisteredBefore: "2026-09-17 17:00:00"
                }
            ]
        },
        {
            version: 17,
            date: "2026-09-19",
            mails: [
                {
                    id: 'compensation_mail_20260919',
                    title: '2026-09-19 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n在本次更新中，我们为启动器带来了全新「阶段突破」模式：当成长等级达到 60 级满级状态后，即可开启阶段突破将等级上限提升至全新的 120 级最高等级（启用 60-120 级全新经验值公式，等级徽章左侧显示淡红色「阶段突破」标签）；同时阶段突破模式下每日签到基础经验值提升至 300/500/750、每日基础 PRE 硬币提升至 80/120/150，签到里程碑弹窗新增「标准阶段 / 阶段突破」双阶段切换与全新的 60-120 级独立里程碑奖励（含自选物品兑换卡）；此外还新增了百宝箱「木鱼」攒功德功能（支持 DDos佛祖自动敲击）、每日签到结果弹窗展示、音乐播放器配置导入及导出功能等多项更新与优化。\n\n同时，我们已于本次更新中修复了一个经验值系统的重要问题：在超过 60 级后使用经验值补给卡，会导致页面系统直接卡死的问题。强关页面重新进入后，已使用的补给卡会被算作直接消耗，但账户经验值却没有正确提高。经排查，该 bug 可能在经验值系统更新后就已出现，直至本次更新后才被发现并修复。对于该问题给您带来的不便与损失，我们深表歉意，恳请您谅解。\n\n为弥补该问题可能造成的损失，同时感谢您在本次版本更新前已完成账户注册，我们特为您奉上版本更新补偿：经验值补给卡 Ⅰ ×1、经验值补给卡 Ⅲ ×1 和 自选物品兑换卡 ×1，所有物品领取后将发放至您的仓库。经验值补给卡 Ⅰ 使用后获得 300 点经验值，经验值补给卡 Ⅲ 使用后获得 1000 点经验值，均将立即对您的账户等级生效（现已支持满级状态下正常使用，不再卡死）；自选物品兑换卡可任选一件商店在售物品进行兑换。\n\n本邮件发放对象为 2026-09-19 18:40:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-09-26 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n再次感谢您的理解与支持，祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值补给卡 Ⅲ',
                            type: 'warehouse',
                            itemId: 'exp_supply_3',
                            count: 1
                        },
                        {
                            name: '自选物品兑换卡',
                            type: 'warehouse',
                            itemId: 'exchange_card',
                            count: 1
                        }
                    ],
                    startTime: "2026-09-19 18:40:00",
                    endTime: "2026-09-26 23:59:59",
                    requireRegisteredBefore: "2026-09-19 18:40:00"
                }
            ]
        },
        {
            version: 18,
            date: "2026-09-27",
            mails: [
                {
                    id: 'compensation_mail_20260927',
                    title: '2026-09-27 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n在此，我们需要向各位说明一件事：由于我们的工作疏忽，2026-09-23 版本更新的补偿邮件未能按时发出，直至今日准备本次版本更新补偿时才发现这一遗漏。对此我们深表歉意。\n\n因此，在今日（2026-09-27）的版本更新补偿邮件中，我们将原定的补偿物品再多给一份，连同 2026-09-23 版本更新的补偿一并发给您。本次邮件附件为：经验值补给卡 Ⅰ ×2 和 经验值加成卡 Ⅰ ×2，所有物品领取后将发放至您的仓库。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 4 张）。\n\n本邮件发放对象为 2026-09-27 00:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-04 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n再次为我们的疏忽向您致歉，感谢您的理解与支持，祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 2
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 2
                        }
                    ],
                    startTime: "2026-09-27 00:00:00",
                    endTime: "2026-10-04 23:59:59",
                    requireRegisteredBefore: "2026-09-27 00:00:00"
                }
            ]
        },
        {
            version: 19,
            date: "2026-09-27",
            mails: [
                {
                    id: 'precoin_monthly_supply_202609',
                    title: '2026-09 月度 PRE Coin 补给邮件',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n为了提升各位用户的使用体验，让大家能够更加轻松地体验 PRE Launcher 的各项功能，从本月开始，我们将在每个月的月底期间为每位用户发放 1300 PRE Coin 的月度补给奖励，以便您可以较为快速地购入心仪的商店物品。\n\n本月的 1300 PRE Coin 已随本邮件送达，点击"领取"按钮后将立即到账并对您的账户余额生效，您可随时前往商店兑换仓库道具、每日限购商品与各类组合礼包。\n\n请注意：本邮件有效期仅为 7 天，领取有效期截至 2026-10-04 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n本邮件发放对象为 2026-09-27 00:00:00 (UTC+8) 之前完成注册的账户。\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱，祝您使用愉快！',
                    attachments: [
                        {
                            name: 'PRE Coin',
                            type: 'precoin',
                            count: 1300,
                            icon: 'fa-coins'
                        }
                    ],
                    startTime: "2026-09-27 00:00:00",
                    endTime: "2026-10-04 23:59:59",
                    requireRegisteredBefore: "2026-09-27 00:00:00"
                }
            ]
        },
        {
            version: 20,
            date: "2026-09-30",
            mails: [
                {
                    id: 'compensation_mail_20260930',
                    title: '2026-09-30 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n为表达我们对各位用户的诚意，今日（2026-09-30）版本更新补偿邮件已随本次更新一并送达。本次邮件附件为：经验值补给卡 Ⅰ ×1 和 经验值加成卡 Ⅰ ×1，所有物品领取后将发放至您的仓库。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 4 张）。\n\n本邮件发放对象为 2026-09-30 20:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-07 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n再次感谢您的理解与支持，祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-09-30 20:00:00",
                    endTime: "2026-10-07 23:59:59",
                    requireRegisteredBefore: "2026-09-30 20:00:00"
                }
            ]
        },
        {
            version: 21,
            date: "2026-10-01",
            mails: [
                {
                    id: 'monthly_mail_october',
                    title: '十月限定动态背景',
                    sender: 'PRE Launcher',
                    content: '十月限定动态背景「十月枫华」已发放！点击"领取"按钮即可获得这一专属背景。\n\n该背景以深秋红枫与金秋晚霞为主题，采用绛红、赤金与琥珀交织的渐变配色，缀以温暖流转的枫红光晕，右下角带有年月数字显示和动态星粒子效果，为您的桌面带来层林尽染、温暖浓郁的十月深秋氛围。\n\n金秋十月，霜染层林，漫山红遍。愿这抹炽热的枫色为您积蓄前行的温暖与力量，祝您在这个收获的季节里硕果累累、万事顺意。\n\n该动态背景领取有效期截止至 2026-10-31 23:59:59 (UTC+8)，请及时领取！领取后可前往 系统设置 → 个性化 → 特殊获取 中查看与应用。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '十月枫华',
                            type: 'background',
                            gradient: 'radial-gradient(circle at 18% 18%, rgba(255, 170, 80, 0.28) 0%, transparent 40%), radial-gradient(circle at 82% 78%, rgba(220, 70, 60, 0.26) 0%, transparent 45%), radial-gradient(circle at 55% 40%, rgba(255, 210, 130, 0.18) 0%, transparent 50%), radial-gradient(circle at 12% 78%, rgba(150, 40, 70, 0.22) 0%, transparent 50%), radial-gradient(circle at 75% 22%, rgba(240, 130, 50, 0.16) 0%, transparent 45%), linear-gradient(135deg, #1f0809 0%, #3d1012 15%, #6b1f16 30%, #9c3a1c 45%, #c96a24 60%, #e89a3c 72%, #a64826 88%, #401718 100%)',
                            isDynamic: true,
                            backgroundSize: '300% 300%',
                            animation: 'octoberShift 21s ease infinite',
                            particles: true,
                            showDate: true,
                            dateText: '2026.10'
                        }
                    ],
                    startTime: "2026-10-01 08:00:00",
                    endTime: "2026-10-31 23:59:59"
                },
                {
                    id: 'compensation_mail_20261001',
                    title: '2026-10-01 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n第一赛季已于今日（2026-10-01）正式开启。为答谢各位用户在赛季筹备期间的耐心等待与热情支持，今日版本更新补偿邮件已随本次更新一并送达。本次邮件附件为：经验值补给卡 Ⅰ ×1 和 经验值加成卡 Ⅰ ×1，所有物品领取后将发放至您的仓库。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 4 张）。\n\n赛季开启后，通行证每周事项、等级提速等全新玩法也将陆续与大家见面，祝您在第一赛季中游戏愉快。\n\n本邮件发放对象为 2026-10-01 21:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-08 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n再次感谢您的理解与支持，祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-01 21:00:00",
                    endTime: "2026-10-08 23:59:59",
                    requireRegisteredBefore: "2026-10-01 21:00:00"
                }
            ]
        },
        {
            version: 22,
            date: "2026-10-03",
            mails: [
                {
                    id: 'compensation_mail_20261003',
                    title: '2026-10-03 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n今日（2026-10-03）我们发布了 RC 3.0.3.4 (c3) 重要版本更新：赛季通行证新增「阶段奖励」超长时间轴玩法，0 级至 120 级节点依次排布奖励卡片，80 级专属名片样式与 120 级全新 3D 动态背景「赛季顶点」领取后自动解锁入库；百宝箱「骰子投掷」「抛硬币」也同步升级为带真实物理与动画表现的 3D 互动弹窗。为答谢各位用户对本次更新的理解与支持，版本更新补偿邮件已随本次更新一并送达。本次邮件附件为：经验值补给卡 Ⅰ ×1 和 经验值加成卡 Ⅰ ×1，所有物品领取后将发放至您的仓库。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 4 张）。\n\n本邮件发放对象为 2026-10-03 22:40:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-10 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n再次感谢您的理解与支持，祝您在第一赛季中游戏愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-03 22:40:00",
                    endTime: "2026-10-10 23:59:59",
                    requireRegisteredBefore: "2026-10-03 22:40:00"
                }
            ]
        },
        {
            version: 23,
            date: "2026-10-04",
            mails: [
                {
                    id: 'compensation_mail_20261004',
                    title: '2026-10-04 版本更新补偿及其经验值系统再次调整的补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n今日（2026-10-04）我们发布了 RC 3.0.3.5 (c3) 重要版本更新。本次更新以移动端体验全面优化为核心——登录页、游戏中心页与系统设置页的顶部导航在移动端统一收敛为汉堡抽屉菜单，从屏幕左侧滑出即可访问全部导航条目，含子菜单的条目以手风琴形式展开，系统设置页抽屉额外内置「返回到启动器」按钮；移动端登录页同步精简，仅保留登录卡片；成长等级与每日签到卡片重新排版，标题防竖排换行、统计区改为 2×2 网格、签到按钮全宽化；版本更新记录与开发者公告弹窗的卡片网格在移动端改为 2 列横向长方形布局，不再被挤压成竖条。\n\n与此同时，本次更新还修复了邮件未读气泡需先打开邮件窗口才弹出、通行证需点击两次才能弹出、登录页底部版权信息区域出现空白横条、弹窗卡片在移动端被挤压成竖条等问题。\n\n此外，我们再次对经验值系统进行了调整——全面上调了成长等级升级所需经验值，升级节奏更加平缓；每日签到经验/PRE Coin 奖励按是否开启阶段突破分档上调；签到里程碑领取条件由「连续签到天数」改为「累计签到天数」，断签不再清空里程碑领取进度。由于本次经验值系统的再次调整，我们特为您奉上额外补偿：经验值补给卡 Ⅳ ×1 + 自选物品兑换卡 ×1。所有物品领取后将发放至您的仓库。经验值补给卡 Ⅰ 使用后获得 300 点经验值，经验值补给卡 Ⅳ 使用后获得 2000 点经验值，均立即对账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 4 张）；自选物品兑换卡使用后可任选一个当前版本商店内正在售卖的物品进行兑换获取（可兑换包括之后新加入的物品，不含组合包）。\n\n本邮件发放对象为 2026-10-04 22:30:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-18 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n再次感谢您的理解与支持，祝您在第一赛季中游戏愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        },
                        {
                            name: '经验值补给卡 Ⅳ',
                            type: 'warehouse',
                            itemId: 'exp_supply_4',
                            count: 1
                        },
                        {
                            name: '自选物品兑换卡',
                            type: 'warehouse',
                            itemId: 'exchange_card',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-04 22:30:00",
                    endTime: "2026-10-18 23:59:59",
                    requireRegisteredBefore: "2026-10-04 22:30:00"
                }
            ]
        },
        {
            version: 24,
            date: "2026-10-05",
            mails: [
                {
                    id: 'pass_weekly12_hotfix_notice_20261005',
                    title: '通行证每周事项热更新补丁',
                    sender: 'PRE Launcher',
                    mailType: 'notice',
                    content: '亲爱的用户，您好！\n\n我们已于今日（2026-10-05）通过热更新补丁修复了通行证中的两处问题：\n\n1.「每周事项」进入新的一周后，倒计时标签按自然周一重新计数，与新周按钮按赛季起始每 7 天开放的判定不同步，导致第二周按钮未能及时出现；现已将两者统一为同一时间周期——倒计时归零之时，即新一周按钮开放之时。\n2.「阶段奖励」时间轴布局优化：所有等级的奖励卡片（含 0 级与 120 级）现统一置于时间轴横线之上，由竖线与横线上的圆点连接，端点卡片不再溢出。\n\n本邮件仅作通知用途，不含任何附件，点击本邮件即视为已读，无需领取；邮件有效期截止至 2026-10-12 23:59:59 (UTC+8)，过期后将自动移除。\n\n感谢您的理解与支持，祝您在第一赛季中游戏愉快！',
                    startTime: "2026-10-05 09:50:00",
                    endTime: "2026-10-12 23:59:59"
                }
            ]
        },
        {
            version: 25,
            date: "2026-10-06",
            mails: [
                {
                    id: 'compensation_mail_20261006',
                    title: '2026-10-06 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n今日（2026-10-06）我们发布了 RC 3.0.3.6 (c4) 常规版本更新。本次更新围绕「版本更新体验」与「注册流程」展开——登录页底部栏新增「检查更新」入口，点击后无需刷新页面即可在后台比对远端版本，并以转圈动画展示检测过程：无新版本时提示「当前已是最新版本」，检测到新版本时可一键「立即更新」；每次更新后弹出的「检测到最新版本」弹窗全面改版为启动器统一样式，整体加宽为左右布局，左侧集中展示当前版本与新增的「最新邮件」条目，存在未读邮件时可一键打开邮件箱，右侧竖列排布版本更新记录、开发者公告入口及确定/取消按钮；网络未连接或检测异常时，检测区直接显示红色 ❌ 与「版本检测失败，请检查网络设置」。注册流程方面，移除了「随机名称」「神秘名称」「昨夜圆车」三个用户名生成按钮，修复了密码显示/隐藏切换按钮与手机端协议复选框无法点击的问题，未勾选协议时改为弹出确认弹窗，确认同意后自动勾选并继续注册。\n\n为答谢各位用户对本次更新的理解与支持，版本更新补偿邮件已随本次更新一并送达。本次邮件附件为：经验值补给卡 Ⅰ ×1 和 经验值加成卡 Ⅰ ×1，所有物品领取后将发放至您的仓库。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 4 张）。\n\n本邮件发放对象为 2026-10-06 20:50:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-13 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n再次感谢您的理解与支持，祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-06 20:50:00",
                    endTime: "2026-10-13 23:59:59",
                    requireRegisteredBefore: "2026-10-06 20:50:00"
                }
            ]
        },
        {
            version: 26,
            date: "2026-10-11",
            mails: [
                {
                    id: 'compensation_mail_20261011',
                    title: '2026-10-11 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n今日（2026-10-11）我们发布了新的版本更新。本次更新以「刷新时间统一」与「每日签到体验优化」为核心——全项目刷新时间统一调整为 UTC+8 凌晨 4:00 体系：通行证日常任务、每日任务页日常任务、每日签到与商店每日限购均改为每日凌晨 4:00 刷新；通行证与每日任务页的周常任务、商店每周限购改为每周一凌晨 4:00 刷新；商店每月限购改为每月 1 日凌晨 4:00 刷新；赛季通行证起止时间同步调整为 2026-10-01 04:00 至 2026-12-31 04:00，通行证「每周事项」固定在新一周第一天的凌晨 4:00 扩充。\n\n与此同时，每日签到卡片完成了布局改版：标题右侧新增「还剩 XX 小时 XX 分刷新」倒计时标签（每 30 秒自动更新），「立即签到」按钮移至卡片底部居中显示，签到提示文本移至按钮正下方，开发者模式「自定义签到天数」按钮移至卡片右上角；阶梯奖励说明黄条与「每日奖励」「本月奖励一览」「下一里程碑」三个奖励按钮内的图标与文本全部改为居中对齐，已签到提示文案更新为「明天再来签到吧！每日签到将于 UTC+8 每日 04:00:00 刷新」。\n\n为答谢各位用户对本次更新的理解与支持，版本更新补偿邮件已随本次更新一并送达。本次邮件附件为：经验值补给卡 Ⅰ ×1 和 经验值加成卡 Ⅰ ×1，所有物品领取后将发放至您的仓库。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 4 张）。\n\n本邮件发放对象为 2026-10-11 14:50:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-18 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n再次感谢您的理解与支持，祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-11 14:50:00",
                    endTime: "2026-10-18 23:59:59",
                    requireRegisteredBefore: "2026-10-11 14:50:00"
                },
                {
                    id: 'refresh_time_adjustment_notice_20261011',
                    title: '关于部分功能的刷新时间调整说明',
                    sender: 'PRE Launcher',
                    mailType: 'notice',
                    content: '亲爱的用户，您好！\n\n为了给各位用户带来更加统一、规律的游戏节奏，我们已对全项目的刷新时间进行统一调整，自 2026-10-11 14:50:00 (UTC+8) 起全面生效，具体调整如下：\n\n1. 统一刷新边界：全项目各类刷新时间统一以 UTC+8 凌晨 4:00 为界，原先按 UTC 零点、周一零点等旧规则刷新的功能将全部切换至新边界。\n2. 通行证：日常任务改为每日凌晨 4:00 刷新；周常任务改为每周一凌晨 4:00 刷新；「每周事项」随赛季起始时间锚定，固定在新一周第一天的凌晨 4:00 扩充；赛季通行证起止时间调整为 2026-10-01 04:00 至 2026-12-31 04:00。\n3. 每日任务：日常任务改为每日凌晨 4:00 刷新；周常任务改为每周一凌晨 4:00 刷新，页内刷新倒计时与说明文案已同步更新。\n4. 每日签到：签到刷新时间改为每日凌晨 4:00，凌晨 4:00 前的签到仍计入前一签到日，连续签到判定同步按新分界计算。\n5. 商店：每日限购改为每日凌晨 4:00 刷新；每周限购改为每周一凌晨 4:00 刷新；每月限购改为每月 1 日凌晨 4:00 刷新，商店顶栏库存刷新倒计时已同步指向凌晨 4:00。\n\n调整后各功能的刷新倒计时将自动按新边界重新计算，您无需进行任何操作；已计入的签到记录与限购进度不会丢失，仅刷新边界发生变更。\n\n本邮件仅作通知用途，不含任何附件，点击本邮件即视为已读，无需领取；邮件有效期截止至 2026-10-18 23:59:59 (UTC+8)，过期后将自动移除。\n\n感谢您的理解与支持，祝您使用愉快！',
                    startTime: "2026-10-11 14:50:00",
                    endTime: "2026-10-18 23:59:59"
                }
            ]
        },
        {
            version: 27,
            date: "2026-10-14",
            mails: [
                {
                    id: 'compensation_mail_20261014',
                    title: '2026-10-14 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。\n\n今日（2026-10-14）我们发布了重要版本更新。本次更新的核心是全新「阶段突破 · 极限」模式——当您在阶段突破模式下达到 120 级满级后，可开启极限模式将等级上限提升至 200 级，进入 121 级后不可回退至 120 级以下。极限模式启用全新四档经验值公式：Lv.121-149 为 7000+(等级+12)×200、Lv.150-169 为 8000+(等级+13)×230、Lv.170-189 为 9000+(等级+14)×270、Lv.190-200 为 10000+(等级+15)×300，达到 200 级后等级系统停止运行，此后不再获得等级经验。\n\n极限模式下每日签到经验值也将大幅提升：1-6 天每天 1300 EXP、7 天起每天 1600 EXP、15 天起每天 2000 EXP（断签重置），PRE Coin 奖励与阶段突破模式保持一致，通行证等级每日给予不受影响。\n\n此外，签到里程碑新增「阶段突破 · 极限」切换标签，包含 7 档独立里程碑（7/15/30/60/90/180/365 天），各档奖励经验值补给卡 Ⅳ、经验值加成卡 Ⅳ、PRE Coin 补给包、自选物品兑换卡等，365 天档额外奖励全新「突破者勋章」；阶段突破里程碑 365 天档新增「不懈者勋章」。仓库系统新增「经验值加成卡 V」（+75% 经验加成 30 分钟）与「经验值补给卡 V」（获得 3000 点经验值），两张新卡仅在极限模式 121 级后可用，可通过自选物品兑换卡兑换但暂不上架商店。加成卡叠加上限从 4 张提升至 5 张，最大叠加从 +100% 提升至 +125%。\n\n用户名片「赛季」标签页也迎来了全面优化：阶段奖励物品点击后弹出仓库统一物品详情弹窗，购买状态行点击弹出通行证购买弹窗（购买状态实时同步），第一赛季纪念徽章点击查看详情。签到里程碑时间轴进度条新增三态颜色：标准阶段绿色、阶段突破橙红渐变、阶段突破·极限亮红渐变。成长曲线弹窗与里程碑弹窗尺寸均加大以适配新内容。\n\n为答谢各位用户对本次更新的理解与支持，版本更新补偿邮件已随本次更新一并送达。本次邮件附件为：经验值补给卡 Ⅰ ×1 和 经验值加成卡 Ⅰ ×1，所有物品领取后将发放至您的仓库。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。\n\n本邮件发放对象为 2026-10-14 16:10:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-21 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n再次感谢您的理解与支持，祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-14 16:10:00",
                    endTime: "2026-10-21 23:59:59",
                    requireRegisteredBefore: "2026-10-14 16:10:00"
                },
                {
                    id: 'stage_extreme_announce_20261014',
                    title: '「阶段突破 · 极限」新突破模式系统的更新公告',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n我们很高兴地向您介绍全新推出的「阶段突破 · 极限」模式！这是 PRE Launcher 等级系统的又一次重大突破，为追求极致成长体验的用户提供全新的挑战与奖励。\n\n【什么是阶段突破 · 极限？】\n当您在阶段突破模式下达到 120 级满级后，即可在等级卡片中看到「阶段突破 · 极限」入口，点击后经过两次确认即可开启极限模式。开启后等级上限将从 120 级提升至 200 级，同时启用全新的四档经验值公式：\n• Lv.121-149：7000 + (等级+12) × 200\n• Lv.150-169：8000 + (等级+13) × 230\n• Lv.170-189：9000 + (等级+14) × 270\n• Lv.190-200：10000 + (等级+15) × 300\n达到 200 级后等级系统将停止运行，此后任何获取经验值的操作不再增加等级。进入 121 级后将不可回退到 120 级以下。\n\n【极限模式下的签到奖励】\n极限模式下每日签到经验值大幅提升：1-6 天每天 1300 EXP、7 天起每天 1600 EXP、15 天起每天 2000 EXP（断签重置）。PRE Coin 奖励与阶段突破模式保持一致（100/120/150），通行证等级每日给予不受影响。\n\n【极限里程碑】\n签到里程碑新增「阶段突破 · 极限」切换标签，包含 7 档独立里程碑（7/15/30/60/90/180/365 天），各档奖励经验值补给卡 Ⅳ、经验值加成卡 Ⅳ、PRE Coin 补给包、自选物品兑换卡等。累计签到 365 天档更可获赠全新「突破者勋章」×1——这是专属于极限模式达成者的终极荣誉勋章，可展示在您的用户名片个人荣勋中。领取记录与标准阶段/阶段突破完全独立，终身仅可领取一次。\n\n【新增仓库物品】\n仓库系统同步新增两张传说品质物品：\n• 经验值加成卡 V：使用后 30 分钟内经验获取提升 75%，可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张。当 I+II+III+Ⅳ+V 中任意五张同时激活时，叠加可达 +125%。\n• 经验值补给卡 V：使用后获得 3000 点经验值，将立即对账户等级生效。\n请注意：这两张新卡仅在阶段突破·极限模式（121 级后）才可正常使用，120 级及之前使用时将弹出提示「账户等级未达标，暂不可使用该加成卡/补给卡」。两张新卡暂不上架商店及任何组合包，但可通过自选物品兑换卡兑换。\n\n为让您提前体验这两张全新道具，本邮件附赠自选物品兑换卡 ×1。您可以在仓库中使用该兑换卡，从候选列表中选择兑换「经验值加成卡 V」或「经验值补给卡 V」（也可兑换其他可用物品）。请注意：新卡在未进入极限模式前暂不可使用，请妥善保管，待达到 121 级后再行使用。\n\n本邮件发放对象为 2026-10-14 16:10:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-21 23:59:59 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您在极限模式中突破自我，达成新的巅峰！',
                    attachments: [
                        {
                            name: '自选物品兑换卡',
                            type: 'warehouse',
                            itemId: 'exchange_card',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-14 16:10:00",
                    endTime: "2026-10-21 23:59:59",
                    requireRegisteredBefore: "2026-10-14 16:10:00"
                }
            ]
        },
        {
            version: 28,
            date: "2026-10-19",
            mails: [
                {
                    id: 'compensation_mail_20261019',
                    title: '2026-10-19 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-10-19 推送的 RC 3.0.3.9 (c4) 版本更新中，我们为启动器带来了全新「幸运抽奖机」常驻活动（每日/每周/月度三种抽取、全奖池概率公示、幸运币投币加成与 90 日获奖历史）、幸运币四档拆分与八件开箱型道具，以及经验值补给反馈弹窗、数量步进长按连发、仓库物品卡片布局与商店样式隔离等多项功能优化与问题修复。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库，配合全新的补给反馈弹窗即可查看本次经验值到账与等级变化。\n\n本邮件发放对象为 2026-10-19 23:50:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-10-26 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-19 23:50:00",
                    endTime: "2026-10-26 04:00:00",
                    requireRegisteredBefore: "2026-10-19 23:50:00"
                },
                {
                    id: 'lottery_prelaunch_20261019',
                    title: '「幸运抽奖机」新功能更新及其商店新物品和组合包的上架预通知',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n我们很高兴地向您介绍全新推出的「幸运抽奖机」常驻活动！\n\n【幸运抽奖机】\n在活动中心「每日活动」分类下即可找到幸运抽奖机（也可通过活动公告「当前活动」分类查看完整玩法公告），点击「立即参与」即可直接打开抽奖机：每日抽取 1 次、每周抽取 3 次、月度抽取 5 次，三种机会相互独立，分别于每日 04:00、每周一 04:00、每月 1 日 04:00（UTC+8）刷新。奖池覆盖仓库全部道具（不含勋章、自选物品兑换卡、PRE Coin 补给包系列、一袋/一盒幸运币系列与所有组合包），全部物品概率在「概率详情」中全程公示；机身右下角的投币口可投入幸运币提升指定档位奖品的抽取概率（普通 / 稀有 / 史诗 / 传说四档概率上限分别为 75% / 65% / 40% / 25%，不同档位不可同时投入，同档位单次最多投入 10 枚）；最近 90 日内的获奖历史可随时回查。\n\n【商店上新预告】\n我们将在之后的版本中，把近期版本新增但尚未在商店内贩售的部分物品陆续上架商店；同时为适配近期全新的经验值系统与新上架的物品，我们还准备上架全新的组合包（可能会下架之前的部分组合包以应变修改）。此外，冬季促销也将于近期开始，敬请各位用户留意！\n\n【幸运币配套发放】\n为了让各位用户能够即刻享受幸运抽奖机的玩法，我们为每位用户准备了「一盒幸运币」系列全部四个配套物品：一盒幸运币 · 普通、一盒幸运币 · 稀有、一盒幸运币 · 史诗与一盒幸运币 · 传说各 ×1。每盒可随机开出 10~30 枚对应档位的幸运币，开出的幸运币将直接存入您的仓库，可在抽奖机投币口投入使用。\n\n本邮件发放对象为 2026-10-19 23:50:00 (UTC+8) 之前完成注册的账户，其余无发放对象限制；\n领取有效期截至 2026-10-26 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您在幸运抽奖机中好运连连！',
                    attachments: [
                        {
                            name: '一盒幸运币 · 普通',
                            type: 'warehouse',
                            itemId: 'luck_box_common',
                            count: 1
                        },
                        {
                            name: '一盒幸运币 · 稀有',
                            type: 'warehouse',
                            itemId: 'luck_box_rare',
                            count: 1
                        },
                        {
                            name: '一盒幸运币 · 史诗',
                            type: 'warehouse',
                            itemId: 'luck_box_epic',
                            count: 1
                        },
                        {
                            name: '一盒幸运币 · 传说',
                            type: 'warehouse',
                            itemId: 'luck_box_legend',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-19 23:50:00",
                    endTime: "2026-10-26 04:00:00",
                    requireRegisteredBefore: "2026-10-19 23:50:00"
                }
            ]
        },
        {
            version: 29,
            date: "2026-10-26",
            mails: [
                {
                    id: 'compensation_mail_20261026',
                    title: '2026-10-26 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-10-23 推送的 RC 3.0.3.10 (c4) 版本更新中，我们为启动器带来了全新「UI 编辑」功能（顶部导航栏拖拽排序、三档排版位置切换与四组显隐开关，登录页与大厅双向同步）、商店购买「确认弹窗 + 成功弹窗」二次确认流程、通行证「等级获取计算」功能、仓库按分类分组展示与开箱结果弹窗，以及全站 40+ 处图标体系升级为 Lucide Icons（内置 React 18.3.1 与 Lucide Icons 0.544.0 开源组件离线分发）等多项新功能、优化与问题修复。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库，配合补给反馈弹窗即可查看本次经验值到账与等级变化。\n\n本邮件发放对象为 2026-10-26 14:45:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-11-03 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-26 14:50:00",
                    endTime: "2026-11-03 04:00:00",
                    requireRegisteredBefore: "2026-10-26 14:50:00"
                }
            ]
        },
        {
            version: 30,
            date: "2026-10-30",
            mails: [
                {
                    id: 'compensation_mail_20261030',
                    title: '2026-10-30 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-10-30 推送的 RC 3.0.4.0 (c4) 重大版本更新中，我们为启动器带来了通行证「EX」等级卡片与溢出奖励全面改版（溢出奖励由 PRE Coin 改为随机物品箱）、第一赛季限定机制、仓库随机物品箱系列与「使用结果」弹窗、商店界面全面重构与推荐轮播，以及关于启动器存储空间、更换字体、清理存储三大功能与版本更新记录全屏侧边栏重构等多项新功能、优化与问题修复。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-10-30 23:50:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-11-07 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-30 23:50:00",
                    endTime: "2026-11-07 04:00:00",
                    requireRegisteredBefore: "2026-10-30 23:50:00"
                },
                {
                    id: 'pass_ex_compensation_mail_20261030',
                    title: '通行证EX奖励的调整及补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 RC 3.0.4.0 (c4) 版本更新中，我们对通行证 EX 溢出奖励机制进行了重大调整——溢出等级奖励不再直接发放 PRE Coin，改为发放全新的「随机物品箱」系列物品（免费档位每级 EX 奖励为随机物品箱 · 中级 ×1，付费档位为随机物品箱 · 高级 ×1），同时新增第一赛季限定机制，通行证获取的等级物品赛季结束后将自动过期清空。\n\n为弥补本次机制调整给您带来的影响，我们特为您奉上随机物品箱 · 初级 ×1、随机物品箱 · 中级 ×1 与随机物品箱 · 高级 ×1 作为补偿。随机物品箱使用后必得 PRE Coin 并随机附带多件仓库物品（初级箱必得 10~30 枚 PRE Coin + 2 件随机物品，中级箱必得 20~40 枚 + 3 件，高级箱必得 30~50 枚 + 4 件），开出的物品将自动存入仓库，您可在仓库中使用并通过「使用结果」弹窗查看开箱明细。\n\n本邮件发放对象为 2026-10-30 23:50:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-11-07 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '随机物品箱 · 初级',
                            type: 'warehouse',
                            itemId: 'rand_box_1',
                            count: 1
                        },
                        {
                            name: '随机物品箱 · 中级',
                            type: 'warehouse',
                            itemId: 'rand_box_2',
                            count: 1
                        },
                        {
                            name: '随机物品箱 · 高级',
                            type: 'warehouse',
                            itemId: 'rand_box_3',
                            count: 1
                        }
                    ],
                    startTime: "2026-10-30 23:50:00",
                    endTime: "2026-11-07 04:00:00",
                    requireRegisteredBefore: "2026-10-30 23:50:00"
                }
            ]
        },
        {
            version: 31,
            date: "2026-11-02",
            mails: [
                {
                    id: 'monthly_mail_november',
                    title: '十一月限定动态背景',
                    sender: 'PRE Launcher',
                    content: '十一月限定动态背景「十一月霜宵」已发放！点击"领取"按钮即可获得这一专属背景。\n\n该背景以暮秋霜夜与初冬初寒为主题，采用霜青、暮蓝与枯金交织的渐变配色，缀以清寒流转的霜白光晕，右下角带有年月数字显示和动态星粒子效果，为您的桌面带来霜露初凝、静谧清冷的十一月暮秋氛围。\n\n时维十一月，秋辞冬至，霜露渐重，万物收藏。愿这抹清冽的霜色为您洗去疲惫，带来沉静与安宁，祝您在渐冷的时节里温暖常伴、顺遂安康。\n\n该动态背景领取有效期截止至 2026-12-01 04:00:00 (UTC+8)，请及时领取！领取后可前往 系统设置 → 个性化 → 特殊获取 中查看与应用。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '十一月霜宵',
                            type: 'background',
                            gradient: 'radial-gradient(circle at 22% 18%, rgba(150, 190, 220, 0.28) 0%, transparent 40%), radial-gradient(circle at 80% 76%, rgba(120, 155, 195, 0.24) 0%, transparent 45%), radial-gradient(circle at 50% 42%, rgba(200, 175, 110, 0.14) 0%, transparent 50%), radial-gradient(circle at 12% 72%, rgba(75, 95, 135, 0.22) 0%, transparent 50%), radial-gradient(circle at 76% 24%, rgba(165, 145, 95, 0.12) 0%, transparent 45%), linear-gradient(135deg, #0c1320 0%, #141e2c 15%, #1d2b3a 30%, #2a3d4c 45%, #445566 60%, #687888 72%, #8a8068 88%, #2a2a28 100%)',
                            isDynamic: true,
                            backgroundSize: '300% 300%',
                            animation: 'novemberShift 23s ease infinite',
                            particles: true,
                            showDate: true,
                            dateText: '2026.11'
                        }
                    ],
                    startTime: "2026-11-02 09:00:00",
                    endTime: "2026-12-01 04:00:00"
                }
            ]
        },
        {
            version: 32,
            date: "2026-11-02",
            mails: [
                {
                    id: 'compensation_mail_20261102',
                    title: '2026-11-02 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-11-02 推送的 RC 3.0.4.1 (c4) 重要版本更新中，我们为启动器带来了首款长线肉鸽游戏「深渊回响」（Echoes of the Abyss）正式上线——回合制 Roguelike 玩法横跨腐化地窟、幽影回廊、熔火深渊、虚空王座四大生物群系共 12 层基础深渊，并配套轮回难度（最高 15 级）、灵魂圣所永久成长（9 项魂尘强化）、开局增益、极限模式（深红深渊，探索上限 20 层）、每周加成与通行证经验联动、37 项成就全面打通启动器等一整套长线成长体系；同时对游戏内交互进行了全面升级，并对极限模式冒险期锁定、提示样式统一、存档同步加固等多项体验进行了优化与修复。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-11-02 09:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-11-10 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您在深渊回响中探索愉快，使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-11-02 09:00:00",
                    endTime: "2026-11-10 04:00:00",
                    requireRegisteredBefore: "2026-11-02 09:00:00"
                }
            ]
        },
        {
            version: 33,
            date: "2026-11-07",
            mails: [
                {
                    id: 'compensation_mail_20261107',
                    title: '2026-11-07 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-11-07 推送的 RC 3.0.4.2 (c4) 常规版本更新中，我们对启动器进行了多项功能扩展与体验优化——「深渊回响」成就体系由 36 项扩展至 52 项并新增轮回难度、装备持有量与属性峰值等数值成就；装备系统重构为武器 / 护甲 / 饰品多件并存叠加，灵魂圣所新增武器与技能图鉴、饰品栏新增背包弹窗；商店新增「PRE 月卡」订阅系统与限定动态背景「十月枫华」返场；同时对结算弹窗双栏布局、结算数据持久化、装备对比提示、经验值加成卡每日限购等多项体验进行了优化与修复。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-11-07 22:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-11-15 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您在深渊回响中探索愉快，使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-11-07 22:00:00",
                    endTime: "2026-11-15 04:00:00",
                    requireRegisteredBefore: "2026-11-07 22:00:00"
                }
            ]
        },
        {
            version: 34,
            date: "2026-11-08",
            mails: [
                {
                    id: 'winter_gift_mail_2026',
                    title: '冬季快乐',
                    sender: 'PRE Launcher',
                    content: '有一份冬天的礼物送给你\n是否要收下？',
                    attachments: [
                        {
                            name: '神秘礼物',
                            type: 'warehouse',
                            itemId: 'mystery_gift',
                            count: 1
                        }
                    ],
                    startTime: "2026-11-09 00:00:00",
                    endTime: "2026-11-17 04:00:00"
                }
            ]
        },
        {
            version: 35,
            date: "2026-11-09",
            mails: [
                {
                    id: 'pass_season_end_compensation_20261109',
                    title: '赛季通行证结束时间的调整及补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n我们在此向您说明第一赛季通行证「初始化」的赛季结束时间调整，并附上本次调整的补偿。\n\n【调整说明】\n近期我们发现本赛季的持续周期偏长——玩家在通行证满级之后，至少还需要再等待最多约两个月的时间，才能迎来新的赛季。这段空窗期不仅让赛季后期的成长目标显得稀薄，也在一定程度上削弱了大家对后续新赛季的期待。因此，我们将于近日推送的新版本中调整第一赛季的赛季结束时间：\n• 起始时间：2026-10-01 04:00 (UTC+8)（未变动）\n• 结束时间：2026-12-01 04:00 (UTC+8)（原为 2026-12-31 04:00）\n\n【每周事项与等级提速活动】\n由于赛季结束时间提前，每周事项的周常开放数量与等级提速活动的开启／关闭时间也将同步调整。相关改动会随新版本一同生效，届时我们将通过新的更新公告向各位详细说明，请您留意后续公告。\n\n【补偿内容】\n对于此次突然调整给您带来的不便，我们深表歉意，特为您奉上：\n• 自选物品兑换卡 ×1\n• PRE Coin 补给包 Ⅳ ×1\n使用自选物品兑换卡，可在仓库中从候选列表内任选一件当前版本可兑换的物品；使用 PRE Coin 补给包 Ⅳ 可获得 1500 PRE Coin。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-11-09 22:20:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-11-17 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n感谢您的理解与支持，祝您游戏愉快！',
                    attachments: [
                        {
                            name: '自选物品兑换卡',
                            type: 'warehouse',
                            itemId: 'exchange_card',
                            count: 1
                        },
                        {
                            name: 'PRE Coin 补给包 Ⅳ',
                            type: 'warehouse',
                            itemId: 'precoin_supply_4',
                            count: 1
                        }
                    ],
                    startTime: "2026-11-09 22:20:00",
                    endTime: "2026-11-17 04:00:00",
                    requireRegisteredBefore: "2026-11-09 22:20:00"
                }
            ]
        },
        {
            version: 36,
            date: "2026-11-11",
            mails: [
                {
                    id: 'compensation_mail_20261111',
                    title: '2026-11-11 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-11-11 推送的 RC 3.0.4.3 (c5) 常规版本更新中，我们围绕赛季节奏、商店内容与长线体验进行了多项调整——第一赛季通行证结束时间提前至 2026-12-01 04:00 (UTC+8)，每周事项由 12 周调整为 8 周，等级提速活动时间同步提前而开放逻辑保持不变；赛季轮换引入全新的「赛季物品继承机制」，旧赛季物品不再全部过期清除，而是折算 20% 转换为新赛季同类物品；商店上架经验值加成卡 V、经验值补给卡 V、四档专属幸运币与四个全新组合包，并新增「版本更新购买状态自动重置」机制与底部通栏提示弹窗；活动中心同步开启「冬季促销 #1」全场单品 8 折活动；通行证「切换」入口更名为「回顾」，五子棋棋盘配色与通行证手册公告也一并优化。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-11-11 20:40:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-11-19 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-11-11 20:40:00",
                    endTime: "2026-11-19 04:00:00",
                    requireRegisteredBefore: "2026-11-11 20:40:00"
                },
                {
                    id: 'shop_update_notice_20261111',
                    title: '商店新增商品及组合包、冬季促销#1的开始及其购买记录的重置 - 说明邮件',
                    sender: 'PRE Launcher',
                    mailType: 'notice',
                    content: '亲爱的用户，您好！\n\n本次 RC 3.0.4.3 (c5) 版本更新对商店系统进行了较大幅度的扩充与调整，为避免您因旧限购记录而无法购买更新后的商品，我们将在版本上线后对商店购买状态执行一次自动重置。现将相关情况说明如下：\n\n【商店新增商品】\n• 经验值加成卡 V：2300 PRE Coin，累计限购 3 份 + 每月限购 2 份，经验获取 +75%（仅在阶段突破·极限模式可用）\n• 经验值补给卡 V：2500 PRE Coin，累计限购 3 份 + 每月限购 2 份，立即获得 3000 经验值（仅在阶段突破·极限模式可用）\n• 幸运币 · 普通 / 稀有 / 史诗 / 传说：分别为 100 / 250 / 500 / 800 PRE Coin，可提升抽奖机对应档位奖品概率；旧版通用幸运币已停止售卖\n\n【商店新增组合包】\n• 经验补给包 V、经验加成包 IV、经验加成包 V、月度成长补给包 II；原「月度成长补给包」更名为「月度成长补给包 I」\n• 同时调整豪华组合包、每周轻量补给包与新手专享启航包的物品构成，限购数量亦有部分调整（以商店页面展示为准）\n\n【冬季促销 #1】\n活动时间：2026-11-12 04:00 - 2026-11-26 04:00 (UTC+8)，共两周。活动期间商店全部在售单品统一 20% 折扣（8 折）贩售；组合包、背景与用户名片不参与促销。活动结束后促销状态立即结束，商品恢复原价。\n\n【购买状态重置说明】\n• 版本上线后，商店内所有贩售物品与组合包的购买状态（每日 / 每周 / 每月 / 累计限购次数）将自动重置一次，您可重新购买更新后的商品\n• 每位用户仅自动重置一次，不会重复触发，重新进入商店后不会再次重置\n• PRE 月卡、背景与用户名片不在重置范围内，已购买的权益、剩余天数与解锁记录全部保持不变\n• 重置完成后，商店底部会弹出通栏提示弹窗，逐项列出此前已购买且被重置的商品及数量，便于您核对\n\n本邮件仅作通知用途，不含任何附件，点击阅读即视为已读，无需领取；邮件有效期截止至 2026-11-19 04:00:00 (UTC+8)，过期后将自动移除。\n\n感谢您的理解与支持，祝您购物愉快！',
                    startTime: "2026-11-11 20:40:00",
                    endTime: "2026-11-19 04:00:00"
                },
                {
                    id: 'pass_endtime_notice_20261111',
                    title: '赛季通行证结束时间修改生效的通知',
                    sender: 'PRE Launcher',
                    mailType: 'notice',
                    content: '亲爱的用户，您好！\n\n为优化赛季节奏、减少满级后的空窗等待，本次 RC 3.0.4.3 (c5) 版本更新对第一赛季通行证「初始化」的时间安排进行了调整，相关修改现已正式生效，特此通知：\n\n【赛季结束时间调整】\n• 原结束时间：2026-12-31 04:00:00 (UTC+8)\n• 新结束时间：2026-12-01 04:00:00 (UTC+8)\n• 赛季总时长相应调整为 61 天\n\n【每周事项周期调整】\n• 每周事项开放周期由 12 周调整为 8 周，第八周即为最终更新周期\n• 第九周至第十二周的任务内容将不再提供，已开放周次的任务与奖励不受影响\n\n【等级提速活动时间调整】\n• 等待期：2026-11-17 04:00 - 2026-11-24 04:00 (UTC+8)\n• 启用期：2026-11-24 04:00 - 2026-12-01 04:00 (UTC+8)\n• 活动的开放条件与叠加逻辑保持原有一致，仅时间随赛季结束时间整体提前\n\n【赛季物品继承说明】\n• 赛季轮换后，先前赛季的赛季限定物品不再全部过期删除，而是按「数量 × 20%（扣除 80%，小数向上取整）」折算保留，并自动转换为下一赛季的同类赛季物品\n• 普通限时物品仍按各自有效期清理，请留意物品详情中的到期时间\n\n【温馨提示】\n• 赛季结束时间已提前，请及时领取通行证中尚未领取的等级奖励、阶段奖励与每周事项奖励，赛季结束后未领取的奖励将无法补领\n• 通行证等级与经验均仅归属当前进行中的赛季，请合理安排任务与经验卡的使用节奏\n\n本邮件仅作通知用途，不含任何附件，点击阅读即视为已读，无需领取；邮件有效期截止至 2026-11-19 04:00:00 (UTC+8)，过期后将自动移除。\n\n感谢您的理解与支持，祝您游戏愉快！',
                    startTime: "2026-11-11 21:00:00",
                    endTime: "2026-11-19 04:00:00"
                },
                {
                    id: 'shop_autoreset_hotfix_notice_20261111',
                    title: '商店自动重置功能热修复的通知',
                    sender: 'PRE Launcher',
                    mailType: 'notice',
                    content: '亲爱的用户，您好！\n\n我们注意到，在 RC 3.0.4.3 (c5) 版本更新上线后，「商店购买状态自动重置」功能未能按预期生效，导致部分用户进入商店时未触发购买状态重置，仍受原有每日 / 每周 / 每月 / 累计限购记录限制，无法正常购买更新后的商品。\n\n【问题说明】\n• 现象：版本更新后首次进入商店，未触发自动重置，也未弹出底部通栏提示弹窗\n• 影响范围：所有在本次版本更新前已产生购买记录的用户\n• 影响内容：仅影响商店限购状态的重置，不影响已购物品、仓库内的道具数量、PRE Coin 余额及任何账户权益\n\n【修复说明】\n• 该问题已通过热修复补丁修复完成，重置判定逻辑与生效时间校验已恢复正常\n• 热修复后首次进入商店时，系统将按原定规则执行一次购买状态重置，并弹出底部通栏提示弹窗，逐项列出此前已购买且被重置的商品及数量\n• 每位用户仍仅自动重置一次，不会重复触发；PRE 月卡、背景与用户名片依旧不在重置范围内，已购买权益、剩余天数与解锁记录全部保持不变\n• 若您已在前次进入商店时完成过重置，则本次不会再重复重置，无需任何额外操作\n\n【温馨提示】\n• 如您在热修复后进入商店仍未看到重置提示，可尝试重新登录后再次打开商店\n• 「冬季促销 #1」活动不受本次问题影响，活动期间（2026-11-12 04:00 - 2026-11-26 04:00）商店全部在售单品仍按 20% 折扣贩售\n\n本邮件仅作通知用途，不含任何附件，点击阅读即视为已读，无需领取；邮件有效期截止至 2026-11-19 04:00:00 (UTC+8)，过期后将自动移除。\n\n对本次问题给您带来的不便，我们深表歉意，感谢您的理解与支持！',
                    startTime: "2026-11-11 21:00:00",
                    endTime: "2026-11-19 04:00:00"
                }
            ]
        },
        {
            version: 37,
            date: "2026-11-14",
            mails: [
                {
                    id: 'compensation_mail_20261114',
                    title: '2026-11-14 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-11-14 推送的 RC 3.0.4.4 (c6) 常规版本更新中，我们围绕「深渊回响」进行了多项新增与优化——统计页新增「战绩回顾」，自动保留最近 10 局完整战绩；每周加成与通行证赛季时间绑定，休赛期不再发放经验；每层结束新增「深渊的馈赠与代偿」，在 4 项馈赠与 4 项苦难中任选 2 项；敌人图鉴「难度对比」升级为「数值计算器」，可叠加全部苦难与条约数据；深渊叠加模式新增启用 / 关闭开关。同时优化了重置范围、商店刷新费用、条约减益、馈赠卡片尺寸、金币与魂尘经济以及每周加成结算规则，并修复了成就进度、图标显示与路线卡死等问题。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-11-14 21:20:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-11-22 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-11-14 21:20:00",
                    endTime: "2026-11-22 04:00:00",
                    requireRegisteredBefore: "2026-11-14 21:20:00"
                }
            ]
        },
        {
            version: 38,
            date: "2026-11-22",
            mails: [
                {
                    id: 'compensation_mail_20261122',
                    title: '2026-11-22 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。在 2026-11-22 推送的 RC 3.0.4.5 (c6) 常规版本更新中，我们围绕「深渊回响」带来了多项新增与优化——新增覆盖开始新一局、继续未完成的冒险、进入下一层与通关结算的全屏加载动画；圣所无名者面板新增「轮回难度设置」，设置中新增 10 个存档位的「切换存档」；深渊商店新增支持单件与批量出售的「出售」页；成就新增「条约」分类与 24 条条约成就，成就面板改为内侧边栏分类；元成就「深渊统治者」新增全局 buff 开关，结算弹窗新增「暂不领取，返回圣所」。同时优化了结算与开局增益弹窗布局、战斗记录滚动条与商店卡片结构，并修复了商店数据刷新、继续冒险提示、第 6 / 11 层加载流程与启动器进入游戏时白屏等问题。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-11-22 19:40:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-11-29 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-11-22 19:40:00",
                    endTime: "2026-11-29 04:00:00",
                    requireRegisteredBefore: "2026-11-22 19:40:00"
                }
            ]
        },
        {
            version: 39,
            date: "2026-11-27",
            mails: [
                {
                    id: 'pass_season1_ending_notice_20261127',
                    title: '第一赛季通行证 「初始化」即将结束',
                    sender: 'PRE Launcher',
                    mailType: 'notice',
                    content: '亲爱的用户，您好！\n\n第一赛季通行证「初始化」即将于三天后（2026-12-01 04:00 UTC+8）结束，请各位用户及时领取通行证内尚未领取的所有等级奖励及其通行证经验值。第一赛季结束后，所有未领取的奖励将不可再领取，也无法补发，敬请留意。\n\n同时，在第一赛季结束后，我们将于之后为各位用户提供最新的第二赛季通知。在第二赛季未开启前，您的所有第一赛季物品将不会被按百分比进行扣减，请安心使用，并期待第二赛季活动公告。\n\n【温馨提示】\n• 第一赛季结束时间：2026-12-01 04:00 (UTC+8)\n• 请及时领取通行证内未领取的等级奖励、阶段奖励与每周事项奖励，赛季结束后将无法补领\n• 第二赛季开启前，第一赛季物品不会被按百分比扣减；第二赛季的具体开启时间与继承规则请留意后续公告\n\n本邮件仅作通知用途，不含任何附件，点击阅读即视为已读，无需领取；邮件有效期截止至 2026-12-01 04:00:00 (UTC+8)，过期后将自动移除。\n\n感谢您的理解与支持，祝您游戏愉快！',
                    startTime: "2026-11-27 04:00:00",
                    endTime: "2026-12-01 04:00:00"
                }
            ]
        },
        {
            version: 40,
            date: "2026-12-02",
            mails: [
                {
                    id: 'monthly_mail_december',
                    title: '十二月限定动态背景',
                    sender: 'PRE Launcher',
                    content: '十二月限定动态背景「十二月雪境」已发放！点击"领取"按钮即可获得这一专属背景。\n\n该背景以仲冬雪夜与极光初现为主题，采用深夜靛蓝、冰晶青蓝与雪银白交织的渐变配色，缀以极光般的冷绿光晕与疏落星芒，右下角带有年月数字显示和动态星粒子效果，为您的桌面带来落雪无声、寂光流转的十二月仲冬氛围。\n\n岁末将至，冬深雪重，愿这抹雪夜的清光为您收束这一年的繁忙，也照亮下一段旅程的起点。祝您冬日温暖、岁末安宁。\n\n该动态背景领取有效期截止至 2027-01-01 04:00:00 (UTC+8)，请及时领取！领取后可前往 系统设置 → 个性化 → 特殊获取 中查看与应用。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '十二月雪境',
                            type: 'background',
                            gradient: 'radial-gradient(circle at 20% 16%, rgba(150, 200, 255, 0.30) 0%, transparent 38%), radial-gradient(circle at 82% 78%, rgba(245, 250, 255, 0.22) 0%, transparent 42%), radial-gradient(circle at 58% 38%, rgba(120, 230, 210, 0.18) 0%, transparent 48%), radial-gradient(circle at 12% 74%, rgba(90, 120, 190, 0.24) 0%, transparent 50%), radial-gradient(circle at 74% 22%, rgba(200, 220, 255, 0.16) 0%, transparent 45%), linear-gradient(135deg, #050a18 0%, #0a1428 15%, #12233d 30%, #1b3550 45%, #2b4d6b 60%, #46708f 72%, #7fa8c6 86%, #12213a 100%)',
                            isDynamic: true,
                            backgroundSize: '300% 300%',
                            animation: 'decemberShift 24s ease infinite',
                            particles: true,
                            showDate: true,
                            dateText: '2026.12'
                        }
                    ],
                    startTime: "2026-12-02 04:00:00",
                    endTime: "2027-01-01 04:00:00"
                }
            ]
        },
        {
            version: 41,
            date: "2026-12-02",
            mails: [
                {
                    id: 'compensation_mail_20261202',
                    title: '2026-12-02 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。RC 3.0.4.6 (c6) 重大版本更新现已发布，第二赛季通行证「锚点」也即将于 2026-12-10 04:00 (UTC+8) 正式开启，并持续至 2027-02-11 04:00 (UTC+8)。新赛季将带来明亮淡蓝主题、120 级奖励、免费 / 付费双档位阶段奖励，以及限定名片样式与 3D 动态背景。\n\n随着第二赛季开启，仓库中的第一赛季通行证限定物品将按照既有继承规则，在扣除 80% 后按同类转换为第二赛季物品；PRE Coin 等统一货币不受继承扣除影响。第一赛季通行证已经结束，请及时查看历史赛季完成度，并留意新赛季活动公告与通行证手册。\n\n本次更新还带来了全部曲目快速预载、专辑浏览不中断播放、十二月限定动态背景与多项体验优化，并修复了历史赛季完成度、等级提速完成度、活动公告跳转按钮及播放器侧边栏等问题。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-12-02 22:40:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-12-10 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-12-02 22:40:00",
                    endTime: "2026-12-10 04:00:00",
                    requireRegisteredBefore: "2026-12-02 22:40:00"
                }
            ]
        },
        {
            version: 42,
            date: "2026-12-09",
            mails: [
                {
                    id: 'compensation_mail_20261209',
                    title: '2026-12-09 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。RC 3.0.4.7 (c6) 重要版本更新现已发布：本次更新为「深渊回响」带来第二期周期挑战与三种全新玩法，每日签到新增签到日历并将月卡每日奖励并入签到，音乐播放器同步上线自定义排序、专辑管理与封面、自定义专辑导入歌曲，以及铺满内容区的展开侧边栏与网格排列，幸运抽奖机则移除了全部幸运币奖品。\n\n特别提醒：第二赛季通行证「锚点」将于明日 2026-12-10 04:00 (UTC+8) 正式开启。届时仓库中的第一赛季通行证限定物品将按照既有继承规则，在扣除 80% 后按同类转换为第二赛季物品；PRE Coin 等统一货币不受影响。请提前做好准备，并留意新赛季活动公告与通行证手册。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-12-09 22:30:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-12-17 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-12-09 22:30:00",
                    endTime: "2026-12-17 04:00:00",
                    requireRegisteredBefore: "2026-12-09 22:30:00"
                }
            ]
        },
        {
            version: 43,
            date: "2026-12-14",
            mails: [
                {
                    id: 'compensation_mail_20261214',
                    title: '2026-12-14 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。RC 3.0.5.0 (c6) 重大版本更新现已发布：大厅休闲小游戏区上线全新剧情向 JRPG「星灯小镇（Beta）」，赛季通行证新增独立的「赛季任务」页签与分四阶段开放的「限时任务」玩法，同时成就系统、用户名片与系统设置也迎来一轮体验优化，并集中修复了多项已知问题。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1 与经验值加成卡 Ⅰ ×1 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-12-14 22:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2026-12-22 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-12-14 22:00:00",
                    endTime: "2026-12-22 04:00:00",
                    requireRegisteredBefore: "2026-12-14 22:00:00"
                }
            ]
        },
        {
            version: 44,
            date: "2026-12-27",
            mails: [
                {
                    id: 'compensation_mail_20261227',
                    title: '2026-12-27 版本更新补偿',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。GrainOS 1.0.0.0 重大版本更新现已发布：启动器版本号体系自本版本起全面升级为 GrainOS X.X.X.X，不再以 RC 开头；「关于启动器」「版本更新记录」与「开发者公告」统一为白底标题栏、粉色竖条标题的设置页风格，「关于启动器」内部改为左侧边栏 + 右侧内容区，并新增账户资料管理、密码 + 验证码双重安全验证与「系统更新」条目。\n\n每日任务新增日常 / 周常独立计算的「活跃度」系统与层级奖励侧边栏，每日签到固定获得 10 点日常活跃度并支持补领；同时上线「2027 新年签到」限时活动与「2026 年度回顾」特殊活动，活动中心与活动公告重构为全屏框架并新增「开发者调试」菜单。此外，音乐播放器新增删除歌曲，大厅搜索新增清空最近搜索，仓库新增材料转换弹窗与 lottery 奖池开关，并集中修复了版本更新记录、赛季完成度、活动中心与幸运抽奖机等多项问题。\n\n为感谢您在本次版本更新前已完成账户注册，我们特为您奉上经验值补给卡 Ⅰ ×1、经验值加成卡 Ⅰ ×1 与 300 PRE Coin 作为版本更新补偿。经验值补给卡 Ⅰ 使用后获得 300 点经验值，将立即对您的账户等级生效；经验值加成卡 Ⅰ 使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）；300 PRE Coin 将在领取后直接计入您的 PRE Coin 账户。领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-12-27 15:30:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2027-01-04 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        },
                        {
                            name: 'PRE Coin',
                            type: 'precoin',
                            count: 300
                        }
                    ],
                    startTime: "2026-12-27 15:30:00",
                    endTime: "2027-01-04 04:00:00",
                    requireRegisteredBefore: "2026-12-27 15:30:00"
                }
            ]
        },
        {
            version: 45,
            date: "2026-12-28",
            mails: [
                {
                    id: 'pass_endtime_correction_mail_20261228',
                    title: '赛季通行证结束时间更正及冬季签到特别活动结束时间的调整',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n感谢您一直以来对 PRE Launcher 的支持与厚爱。我们在近期核对赛季与活动的时间配置时发现两处时间设置有误，现已完成更正，特此向您说明：\n\n【第二赛季通行证结束时间更正】\n• 开启时间：2026-12-10 04:00 (UTC+8)（未变动）\n• 更正后结束时间：2027-02-08 04:00 (UTC+8)（原误写为 2027-02-11 04:00）\n• 更正后赛季周期仍为自开启起共 60 天，与赛季公告中「赛季共计 60 天」的说明保持一致\n• 通行证手册、活动中心「第二赛季「锚点」」赛季活动及其公告中的时间已同步更新为正确时间\n• 本赛季的等级奖励、阶段奖励、每周事项、赛季任务与等级提速的内容与开放规则均不受影响，仅结束时间提前 3 天，请及时领取尚未领取的奖励\n\n【冬季签到特别活动 #1 时间调整】\n• 起始时间：2026-10-01 04:00 (UTC+8)（原为 2026-10-01 00:00）\n• 结束时间：2026-12-31 04:00 (UTC+8)（原为 2026-12-31 23:59）\n• 签到日程仍为 30 天，已获得的奖励与签到记录全部保留，不受本次调整影响\n\n【补偿内容】\n对于本次时间更正给您带来的不便，我们深表歉意，特为您奉上：\n• 经验值补给卡 Ⅰ ×1：使用后获得 300 点经验值，将立即对您的账户等级生效\n• 经验值加成卡 Ⅰ ×1：使用后 30 分钟内经验获取提升 5%（可与不同类型加成卡叠加，同类型不可叠加，最多同时 5 张）\n领取后物品将发放至您的仓库。\n\n本邮件发放对象为 2026-12-28 18:00:00 (UTC+8) 之前完成注册的账户；\n领取有效期截至 2027-01-05 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n感谢您的理解与支持，祝您游戏愉快！',
                    attachments: [
                        {
                            name: '经验值补给卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_supply_1',
                            count: 1
                        },
                        {
                            name: '经验值加成卡 Ⅰ',
                            type: 'warehouse',
                            itemId: 'exp_boost_small',
                            count: 1
                        }
                    ],
                    startTime: "2026-12-28 18:00:00",
                    endTime: "2027-01-05 04:00:00",
                    requireRegisteredBefore: "2026-12-28 18:00:00"
                }
            ]
        },
        {
            version: 46,
            date: "2027-01-01",
            mails: [
                {
                    id: 'new_year_2027_mail',
                    title: '2027 新年快乐',
                    sender: 'PRE Launcher',
                    content: '亲爱的用户，您好！\n\n新年的钟声已经敲响，2027 年的第一缕晨光如约而至。回首过去的一年，是您的每一次登录、每一场对局、每一份反馈，陪着 PRE Launcher 一步步走到今天。感谢您始终在这里，与我们一同见证启动器的成长。\n\n值此新年之际，我们为您准备了一份小小的心意：2027 PRE Coin。数字取自新年，愿这份「2027」陪您翻开崭新的一页。点击"领取"按钮后，PRE Coin 将立即计入您的账户余额，您可随时前往商店兑换心仪的道具。\n\n愿新的一年里，所求皆如愿，所行化坦途；愿每一次启程都有好风景，每一次归来都有灯亮着。\n\n本次奖励无发放对象限制，凡在领取有效期内的账户均可领取；\n领取有效期截至 2027-01-22 04:00:00 (UTC+8)，逾期未领取将无法补发，请及时领取。\n\n祝您 2027 新年快乐，万事顺遂！',
                    attachments: [
                        {
                            name: 'PRE Coin',
                            type: 'precoin',
                            count: 2027,
                            icon: 'fa-coins'
                        }
                    ],
                    startTime: "2027-01-01 00:00:00",
                    endTime: "2027-01-22 04:00:00"
                }
            ]
        },
        {
            version: 47,
            date: "2026-12-31",
            mails: [
                {
                    id: 'newyear_draw_notice_2027',
                    title: '幸运抽奖机 - 「2027 新年抽取」即将开启',
                    sender: 'PRE Launcher',
                    mailType: 'notice',
                    content: '亲爱的用户，您好！\n\n新年的钟声即将敲响，幸运抽奖机也为你准备了一份新岁贺礼——全新限定抽取分类「新年抽取」将于 2027-01-01 04:00（UTC+8）正式开启！\n\n【活动时间】\n开启时间：2027年1月1日 04:00（UTC+8）\n结束时间：2027年1月15日 04:00（UTC+8）\n活动共计 14 天\n\n【玩法说明】\n· 每日一次：活动期间每日可进行 1 次新年抽取，每日 04:00（UTC+8）刷新，当日未使用不累积；\n· 必得传说：每次新年抽取必定获得任意一件传说品质物品，从奖池全部传说物品中随机产生；\n· 次数独立：新年抽取次数与每日 / 每周 / 月度抽取相互独立，互不影响；\n· 自动发放：奖励在抽取瞬间自动发放至仓库，可在仓库查看。\n\n【参与方式】\n活动开始后，可在大厅打开幸运抽奖机，在左侧「抽取类型」中点击「新年抽取」；也可在活动中心「特殊活动」中找到本活动，点击「立即参与」直达。\n\n【温馨提示】\n新年抽取为活动限定玩法，活动结束后该类别将关闭，未使用的当日次数不会补偿，请留意活动时间，及时使用每日机会。\n\n本邮件仅作通知用途，不含任何附件，点击阅读即视为已读，无需领取；邮件有效期截止至 2027-01-15 04:00:00 (UTC+8)，过期后将自动移除。\n\n祝您新年好运连连，万事顺遂！',
                    startTime: "2027-01-01 00:00:00",
                    endTime: "2027-01-15 04:00:00"
                }
            ]
        },
        {
            version: 48,
            date: "2026-12-31",
            mails: [
                {
                    id: 'monthly_mail_january_2027',
                    title: '2027-01 限定动态背景',
                    sender: 'PRE Launcher',
                    content: '2027 年 1 月限定动态背景「新岁晨光」已发放！点击"领取"按钮即可获得这一专属背景。\n\n该背景以新年破晓为主题，采用深夜绛紫、暖金与绯红交织的渐变配色，缀以晨曦般的金色光晕与初升暖光，右下角带有年月数字显示和动态光粒子效果，为您的桌面带来新岁启程、万象更新的氛围。\n\n愿这抹新年的晨光为您照亮 2027 的第一段旅程，也愿新的一岁万事顺遂、所愿皆成。\n\n该动态背景领取有效期截至 2027-02-01 04:00:00 (UTC+8)，请及时领取！领取后可前往 系统设置 → 个性化 → 特殊获取 中查看与应用。\n\n祝您使用愉快！',
                    attachments: [
                        {
                            name: '新岁晨光',
                            type: 'background',
                            gradient: 'radial-gradient(circle at 18% 20%, rgba(255, 200, 120, 0.30) 0%, transparent 40%), radial-gradient(circle at 82% 78%, rgba(255, 90, 110, 0.26) 0%, transparent 45%), radial-gradient(circle at 55% 40%, rgba(255, 230, 180, 0.18) 0%, transparent 50%), radial-gradient(circle at 12% 78%, rgba(90, 140, 230, 0.20) 0%, transparent 50%), radial-gradient(circle at 76% 24%, rgba(255, 170, 90, 0.16) 0%, transparent 45%), linear-gradient(135deg, #1a0a12 0%, #2b0f1c 15%, #481a26 30%, #6e2a2b 45%, #a34a32 60%, #d97a45 72%, #f2b566 86%, #7a2f35 100%)',
                            isDynamic: true,
                            backgroundSize: '300% 300%',
                            animation: 'januaryShift 26s ease infinite',
                            particles: true,
                            showDate: true,
                            dateText: '2027.01'
                        }
                    ],
                    startTime: "2027-01-01 00:00:00",
                    endTime: "2027-02-01 04:00:00"
                }
            ]
        },
    ],
    
    applyMailUpdates: function() {
        var currentVersion = this.getLastMailVersion();
        var latestVersion = 0;
        
        this.mailVersions.forEach(function(v) {
            if (v.version > latestVersion) {
                latestVersion = v.version;
            }
        });
        
        console.log('[MailSystem] applyMailUpdates - currentVersion:', currentVersion, ', latestVersion:', latestVersion);
        
        var hasUpdates = false;
        
        this.mailVersions.forEach(function(versionData) {
            versionData.mails.forEach(function(mailTemplate) {
                if (!this.isMailAvailable(mailTemplate)) {
                    console.log('[MailSystem] Mail not available yet:', mailTemplate.id);
                    return;
                }
                
                var existingMail = this.getMails().find(function(m) { return m.id === mailTemplate.id; });
                
                var startTime = typeof mailTemplate.startTime === 'string' 
                    ? this.parseCSTTime(mailTemplate.startTime) 
                    : (mailTemplate.startTime || Date.now());
                var endTime = typeof mailTemplate.endTime === 'string' 
                    ? this.parseCSTTime(mailTemplate.endTime) 
                    : mailTemplate.endTime;
                
                if (existingMail) {
                    var needsUpdate = false;
                    if (mailTemplate.title !== undefined && existingMail.title !== mailTemplate.title) needsUpdate = true;
                    if (mailTemplate.sender !== undefined && existingMail.sender !== mailTemplate.sender) needsUpdate = true;
                    if (mailTemplate.content !== undefined && existingMail.content !== mailTemplate.content) needsUpdate = true;
                    if (mailTemplate.attachments !== undefined && JSON.stringify(existingMail.attachments) !== JSON.stringify(mailTemplate.attachments)) needsUpdate = true;
                    if ((mailTemplate.mailType || 'reward') !== (existingMail.mailType || 'reward')) needsUpdate = true;
                    if (endTime !== undefined && existingMail.expireTime !== endTime) needsUpdate = true;
                    if (mailTemplate.requireRegisteredBefore !== undefined && existingMail.requireRegisteredBefore !== mailTemplate.requireRegisteredBefore) needsUpdate = true;
                    
                    if (needsUpdate) {
                        console.log('[MailSystem] Updating existing mail:', mailTemplate.id);
                        this._updateExistingMail(existingMail.id, mailTemplate);
                        hasUpdates = true;
                    }
                } else {
                    console.log('[MailSystem] Adding new mail:', mailTemplate.id);
                    var newMail = {
                        id: mailTemplate.id,
                        title: mailTemplate.title,
                        sender: mailTemplate.sender,
                        content: mailTemplate.content,
                        attachments: mailTemplate.attachments,
                        mailType: mailTemplate.mailType || 'reward',
                        sendTime: startTime,
                        expireTime: endTime,
                        isRead: false,
                        isClaimed: false
                    };
                    // 持久化发放对象注册时间门槛，便于领取时二次校验
                    if (mailTemplate.requireRegisteredBefore !== undefined) {
                        newMail.requireRegisteredBefore = mailTemplate.requireRegisteredBefore;
                    }
                    
                    var history = this.getMailHistory();
                    var hasClaimed = history.some(function(item) { return item.id === newMail.id; });
                    if (hasClaimed) {
                        newMail.isClaimed = true;
                    }
                    
                    this.addMail(newMail);
                    hasUpdates = true;
                }
            }, this);
        }, this);
        
        this.setLastMailVersion(latestVersion);
        console.log('[MailSystem] Mail updates applied, last version set to:', latestVersion, ', hasUpdates:', hasUpdates);
    },
    
    _updateExistingMail: function(existingMailId, mailTemplate) {
        var mails = this.getMails();
        var mail = mails.find(function(m) { return m.id === existingMailId; });
        if (!mail) return;
        
        if (mailTemplate.title !== undefined) mail.title = mailTemplate.title;
        if (mailTemplate.sender !== undefined) mail.sender = mailTemplate.sender;
        if (mailTemplate.content !== undefined) mail.content = mailTemplate.content;
        if (mailTemplate.attachments !== undefined) mail.attachments = mailTemplate.attachments;
        if (mailTemplate.mailType !== undefined) mail.mailType = mailTemplate.mailType;
        
        if (mailTemplate.startTime !== undefined) {
            var startTime = typeof mailTemplate.startTime === 'string' 
                ? this.parseCSTTime(mailTemplate.startTime) 
                : mailTemplate.startTime;
            if (startTime !== null) mail.sendTime = startTime;
        }
        
        if (mailTemplate.endTime !== undefined) {
            var endTime = typeof mailTemplate.endTime === 'string' 
                ? this.parseCSTTime(mailTemplate.endTime) 
                : mailTemplate.endTime;
            if (endTime !== null) mail.expireTime = endTime;
        }
        
        // 同步发放对象注册时间门槛，便于领取时二次校验
        if (mailTemplate.requireRegisteredBefore !== undefined) {
            mail.requireRegisteredBefore = mailTemplate.requireRegisteredBefore;
        }
        
        // 回填：通知类邮件若在本次规则生效前已读但未记录领取，补登为已领取并写入领取记录
        if (mail.mailType === 'notice' && mail.isRead && !mail.isClaimed) {
            mail.isClaimed = true;
            var history = this.getMailHistory();
            var alreadyRecorded = history.some(function(h) { return h.id === mail.id; });
            if (!alreadyRecorded) {
                history.unshift({
                    id: mail.id,
                    title: mail.title,
                    sender: mail.sender,
                    content: mail.content || '',
                    mailType: 'notice',
                    rewards: [],
                    claimTime: Date.now()
                });
                this.saveMailHistory(history);
            }
        }
        
        this.saveMails(mails);
    }
};

var currentMailId = null;
var currentHistoryFilter = null; // null = 全部, 'YYYY-MM' = 指定月份

function initMailSystem() {
    console.log('[MailSystem] initMailSystem called');
    
    bindMailEventListeners();
    
    var hasUser = mailSystem.getUserPrefix() !== '';
    if (hasUser) {
        migrateOldMailData();
        
        console.log('[MailSystem] Current mails count:', mailSystem.getMails().length);
        console.log('[MailSystem] Last mail version in localStorage:', localStorage.getItem(mailSystem.getStorageKey(mailSystem.MAIL_STORAGE_KEYS.LAST_MAIL_VERSION)));
        
        mailSystem.applyMailUpdates();
        
        console.log('[MailSystem] Mails count after updates:', mailSystem.getMails().length);
        
        mailSystem.removeExpiredMails();
        mailSystem.updateMailNotification();
    } else {
        console.log('[MailSystem] No user logged in, skipping mail data initialization');
    }

    // 启动月卡每日邮件调度（登录/聚焦/每分钟自动校验当天是否已发放）
    initMonthlyCardDailyMailScheduler();
}

function bindMailEventListeners() {
    var sidebarMail = document.getElementById('sidebarMail');
    if (sidebarMail) {
        sidebarMail.addEventListener('click', function() {
            if (sidebarMail.classList.contains('disabled-mail')) {
                if (typeof showToastInfo === 'function') {
                    showToastInfo('您需要登录后才可使用邮件功能');
                }
                return;
            }
            showMailModal();
        });
    }
    
    // 模态框内的按钮事件现在由事件委托处理
    // 事件委托在 showMailModal 和 showMailHistoryModal 中设置
}

// ==================== PRE 月卡：每日奖励邮件发放 ====================
// 规则：
//   - 月卡生效期间，每日凌晨 04:00（启动器统一刷新时间）发放当日奖励邮件
//   - 启动器在 04:00 时未运行，则下次登录/聚焦时补发当日邮件（只发当天，不回补历史日期）
//   - 邮件有效期 7 天，截至一周后的凌晨 04:00
var _MONTHLY_CARD_MAIL_TITLE = '「PRE 月卡」每日发放';
var _MONTHLY_CARD_MAIL_SENDER = 'PRE Launcher';
var _monthlyCardMailTimer = null;
var _monthlyCardMailResetTimer = null;
var _monthlyCardMailUserTimer = null;
var _monthlyCardMailLastUserPrefix = '';

// 每日刷新分界点：UTC+8 凌晨 04:00
var _MONTHLY_CARD_MAIL_TZ_MS = 8 * 60 * 60 * 1000;
var _MONTHLY_CARD_MAIL_RESET_MS = 4 * 60 * 60 * 1000;

// 当前月卡自然日周期的起点（UTC+8 凌晨 04:00 时间戳）
function _monthlyCardMailCycleStart(ts) {
    var t = (ts || Date.now()) + _MONTHLY_CARD_MAIL_TZ_MS;
    var d = new Date(t);
    var todayReset = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + _MONTHLY_CARD_MAIL_RESET_MS;
    var start = (t >= todayReset) ? todayReset : todayReset - 24 * 60 * 60 * 1000;
    return start - _MONTHLY_CARD_MAIL_TZ_MS;
}

// 下一个 UTC+8 凌晨 04:00（用于准点发放）
function _monthlyCardMailNextResetTime(ts) {
    return _monthlyCardMailCycleStart(ts) + 24 * 60 * 60 * 1000;
}

// 以每日 04:00 为分界线的日期键（YYYY-MM-DD）
function _monthlyCardMailDateKey(ts) {
    var d = new Date(_monthlyCardMailCycleStart(ts) + _MONTHLY_CARD_MAIL_TZ_MS);
    var p2 = function(n) { return (n < 10 ? '0' : '') + n; };
    return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
}

// 邮件有效期：发放周期起点 + 7 天 → 一周后的凌晨 04:00
function _monthlyCardMailExpireTime(ts) {
    return _monthlyCardMailCycleStart(ts) + 7 * 24 * 60 * 60 * 1000;
}

// 由商店月卡配置生成邮件附件（配置缺失时使用固定兜底）
function _monthlyCardMailAttachments() {
    var cfg = (typeof PRE_MONTHLY_CARD !== 'undefined') ? PRE_MONTHLY_CARD : null;
    var rewards = cfg ? cfg.dailyRewards : [
        { type: 'precoin', name: 'PRE Coin', count: 120 },
        { type: 'warehouse', itemId: 'rand_box_1', count: 1 },
        { type: 'warehouse', itemId: 'exp_boost_large', count: 1 },
        { type: 'warehouse', itemId: 'exp_supply_2', count: 1 },
        { type: 'warehouse', itemId: 'exp_supply_3', count: 1 }
    ];
    return rewards.map(function(r) {
        if (r.type === 'precoin') {
            return { name: r.name || 'PRE Coin', type: 'precoin', count: r.count || 0 };
        }
        var it = (typeof WAREHOUSE_ITEMS !== 'undefined' && WAREHOUSE_ITEMS[r.itemId]) ? WAREHOUSE_ITEMS[r.itemId] : null;
        return { name: it ? it.name : r.itemId, type: 'warehouse', itemId: r.itemId, count: r.count || 1 };
    });
}

// 月卡奖励已改为融合进「每日签到」领取（购买当天/签到当天即时发放），不再通过邮件发放。
// 保留此函数以兼容既有调用（如商店购买流程），旧邮件仍可正常领取。
function checkMonthlyCardDailyMail() {
    return false;
}

// 启动器登录后定时校验：
//   - 每日凌晨 04:00 准点发放，并自动安排下一次
//   - 登录/聚焦/可见性变化/邮件面板打开时立即校验
//   - 监听登录用户变化，登录后立即补发当天邮件（避免新邮件提示延迟）
function initMonthlyCardDailyMailScheduler() {
    if (_monthlyCardMailTimer) return;
    var run = function() {
        try { checkMonthlyCardDailyMail(); } catch (e) { console.warn('[MailSystem] Monthly card daily mail check failed:', e); }
    };

    _monthlyCardMailTimer = setInterval(run, 60 * 1000);
    setTimeout(run, 500);

    // 04:00 准点发放（一次性定时器在触发后递归安排下一天）
    var scheduleReset = function() {
        if (_monthlyCardMailResetTimer) clearTimeout(_monthlyCardMailResetTimer);
        var delay = Math.max(1000, _monthlyCardMailNextResetTime() - Date.now() + 500);
        _monthlyCardMailResetTimer = setTimeout(function() {
            run();
            scheduleReset();
        }, delay);
    };
    scheduleReset();

    // 登录用户变化监听：登录成功后立即校验（最长 2 秒内触发）
    try {
        _monthlyCardMailLastUserPrefix = mailSystem.getUserPrefix();
    } catch (e) { _monthlyCardMailLastUserPrefix = ''; }
    _monthlyCardMailUserTimer = setInterval(function() {
        var prefix = '';
        try { prefix = mailSystem.getUserPrefix(); } catch (e) { prefix = ''; }
        if (prefix === _monthlyCardMailLastUserPrefix) return;
        _monthlyCardMailLastUserPrefix = prefix;
        if (prefix) run();
    }, 2 * 1000);

    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', function() { if (!document.hidden) run(); });
        window.addEventListener('focus', run);
    }
}

function migrateOldMailData() {
    var userPrefix = mailSystem.getUserPrefix();
    if (!userPrefix) return;
    
    var keysToMigrate = [
        { old: 'mails', new: 'mails' },
        { old: 'mailHistory', new: 'mailHistory' },
        { old: 'last_mail_version', new: 'last_mail_version' }
    ];
    
    var migrated = false;
    
    keysToMigrate.forEach(function(key) {
        var oldKey = key.old;
        var newKey = userPrefix + key.new;
        
        if (localStorage.getItem(oldKey) && !localStorage.getItem(newKey)) {
            var data = localStorage.getItem(oldKey);
            localStorage.setItem(newKey, data);
            localStorage.removeItem(oldKey);
            console.log('[MailSystem] Migrated data from', oldKey, 'to', newKey);
            migrated = true;
        }
    });
    
    if (migrated) {
        console.log('[MailSystem] Old mail data migration completed');
    }
}

function showMailModal() {
    // 检查登录状态
    var currentUser = localStorage.getItem('currentUser');
    if (!currentUser || currentUser === '未登录' || currentUser === '') {
        showAlert('请先登录账号以使用邮件功能');
        return;
    }
    
    var mailModal = document.getElementById('mailModal');
    if (!mailModal) return;
    
    mailSystem.removeExpiredMails();
    mailSystem.applyMailUpdates();
    if (typeof checkMonthlyCardDailyMail === 'function') {
        try { checkMonthlyCardDailyMail(); } catch (e) {}
    }
    renderMailList();
    clearMailDetail();
    
    mailModal.style.display = 'flex';
    setTimeout(function() {
        mailModal.classList.add('show');
    }, 10);
    
    // 使用事件委托确保按钮事件正确绑定
    setupMailModalEventDelegation();
}

// 使用事件委托确保邮件模态框中的按钮事件正确绑定
function setupMailModalEventDelegation() {
    var mailModal = document.getElementById('mailModal');
    if (!mailModal) return;
    
    // 移除旧的事件委托
    if (mailModal._delegatedHandler) {
        mailModal.removeEventListener('click', mailModal._delegatedHandler);
    }
    
    // 添加新的事件委托
    mailModal._delegatedHandler = function(e) {
        // 点击背景关闭模态框
        if (e.target === mailModal) {
            closeMailModal();
            return;
        }
        
        var target = e.target.closest('button, [role="button"]');
        if (!target || !mailModal.contains(target)) return;
        
        switch (target.id) {
            case 'mailCloseBtn':
                closeMailModal();
                break;
            case 'mailInboxTab':
                switchMailTab('inbox');
                break;
            case 'mailHistoryTab':
                showMailHistoryModal();
                break;
            case 'mailClaimBtn':
                claimSelectedMail();
                break;
            case 'mailRejectBtn':
                showWinterGiftRejectModal();
                break;
            case 'mailDeleteBtn':
                deleteSelectedMail();
                break;
            case 'mailClaimAllBtn':
                claimAllMails();
                break;
        }
    };
    
    mailModal.addEventListener('click', mailModal._delegatedHandler);
}

function closeMailModal() {
    var mailModal = document.getElementById('mailModal');
    if (!mailModal) return;
    
    mailModal.classList.remove('show');
    setTimeout(function() {
        mailModal.style.display = 'none';
    }, 300);
    
    currentMailId = null;
}

function switchMailTab(tab) {
    var inboxTab = document.getElementById('mailInboxTab');
    var historyTab = document.getElementById('mailHistoryTab');
    var mailList = document.getElementById('mailList');
    var mailDetailEmpty = document.getElementById('mailDetailEmpty');
    var mailDetail = document.getElementById('mailDetail');
    var mailDetailFooter = document.getElementById('mailDetailFooter');
    
    if (tab === 'inbox') {
        inboxTab.classList.add('active');
        historyTab.classList.remove('active');
        renderMailList();
    } else {
        historyTab.classList.add('active');
        inboxTab.classList.remove('active');
        renderMailHistory();
    }
    
    clearMailDetail();
    mailDetailEmpty.style.display = 'flex';
    mailDetail.style.display = 'none';
    mailDetailFooter.style.display = 'none';
    currentMailId = null;
}

// 更新邮件弹窗标题的容量标签：共计 当前数/上限 封邮件（仅统计在有效期内的邮件）
function updateMailCountBadge() {
    var badge = document.getElementById('mailCountBadge');
    if (!badge) return;
    var count = mailSystem.getValidMailCount();
    badge.textContent = '共计 ' + count + '/' + mailSystem.MAX_MAILS + ' 封邮件';
}

// 更新领取记录弹窗标题的容量说明标签：显示上限与当前已保留数量
function updateMailHistoryCapBadge() {
    var badge = document.getElementById('mailHistoryCapBadge');
    if (!badge) return;
    var count = mailSystem.getMailHistory().length;
    badge.textContent = '可保留' + mailSystem.MAX_HISTORY + '条领取记录，超过上限的记录将会被删除（已保留' + count + '条）';
}

// 是否为「通知类」邮件（无附件，点击即已读，阅读同时视为领取并写入领取记录）
function _isNoticeMail(mail) {
    return !!(mail && mail.mailType === 'notice');
}

// ==================== 冬季快乐邮件（限定特殊交互） ====================
var WINTER_GIFT_MAIL_ID = 'winter_gift_mail_2026';
var WINTER_GIFT_GIF_SRC = './bgimg/1.gif';
var WINTER_GIFT_AUDIO_SRC = 'https://lf26-music-east.douyinstatic.com/obj/ies-music-hj/7692696905846934329.mp3';

function _isWinterGiftMail(mail) {
    return !!(mail && mail.id === WINTER_GIFT_MAIL_ID);
}

// 全屏礼物弹窗：循环 gif + 循环音乐 + 祝福文案
function ensureWinterGiftModal() {
    var modal = document.getElementById('winterGiftModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.className = 'winter-gift-modal';
    modal.id = 'winterGiftModal';
    modal.style.display = 'none';
    modal.innerHTML =
        '<button class="winter-gift-close" id="winterGiftCloseBtn" title="关闭" type="button"><i class="fas fa-times"></i></button>' +
        '<div class="winter-gift-stage">' +
            '<img class="winter-gift-gif" id="winterGiftGif" src="' + WINTER_GIFT_GIF_SRC + '" alt="冬季礼物">' +
            '<p class="winter-gift-caption">恭喜您获得极品 DJ 奶蛙一只</p>' +
        '</div>' +
        '<audio id="winterGiftAudio" loop preload="auto" src="' + WINTER_GIFT_AUDIO_SRC + '"></audio>';
    document.body.appendChild(modal);

    modal.querySelector('#winterGiftCloseBtn').addEventListener('click', function(e) {
        e.stopPropagation();
        hideWinterGiftModal();
    });
    // 浏览器自动播放限制兜底：任意点击弹窗时再次尝试播放
    modal.addEventListener('click', function() { _winterGiftPlayAudio(); });
    return modal;
}

function _winterGiftPlayAudio() {
    var audio = document.getElementById('winterGiftAudio');
    if (!audio) return;
    try {
        audio.volume = 1;
        var p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(function() {});
    } catch (e) {}
}

function showWinterGiftModal() {
    var modal = ensureWinterGiftModal();
    var audio = document.getElementById('winterGiftAudio');
    if (audio) {
        try { audio.currentTime = 0; } catch (e) {}
    }
    modal.style.display = 'flex';
    setTimeout(function() { modal.classList.add('show'); }, 10);
    _winterGiftPlayAudio();
}

function hideWinterGiftModal() {
    var modal = document.getElementById('winterGiftModal');
    if (!modal) return;
    var audio = document.getElementById('winterGiftAudio');
    if (audio) {
        try { audio.pause(); audio.currentTime = 0; } catch (e) {}
    }
    modal.classList.remove('show');
    setTimeout(function() { modal.style.display = 'none'; }, 300);
}

// 「残忍拒绝」确认弹窗：两个按钮均为「收下」
function ensureWinterGiftRejectModal() {
    var modal = document.getElementById('winterGiftRejectModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.className = 'custom-confirm-modal';
    modal.id = 'winterGiftRejectModal';
    modal.style.display = 'none';
    modal.innerHTML =
        '<div class="confirm-content winter-gift-reject-content">' +
            '<div class="confirm-header"><h3>提示</h3></div>' +
            '<div class="confirm-body"><p>您不可拒绝这份礼物，是否要确认收下吗？</p></div>' +
            '<div class="confirm-footer">' +
                '<button class="confirm-btn confirm-ok" id="winterGiftAcceptA" type="button">收下</button>' +
                '<button class="confirm-btn confirm-ok" id="winterGiftAcceptB" type="button">收下</button>' +
            '</div>' +
        '</div>';
    document.body.appendChild(modal);

    var accept = function() {
        hideWinterGiftRejectModal();
        claimWinterGiftMail(currentMailId);
    };
    modal.querySelector('#winterGiftAcceptA').addEventListener('click', accept);
    modal.querySelector('#winterGiftAcceptB').addEventListener('click', accept);
    return modal;
}

function showWinterGiftRejectModal() {
    var modal = ensureWinterGiftRejectModal();
    modal.style.display = 'flex';
    setTimeout(function() { modal.classList.add('show'); }, 10);
}

function hideWinterGiftRejectModal() {
    var modal = document.getElementById('winterGiftRejectModal');
    if (!modal) return;
    modal.classList.remove('show');
    setTimeout(function() { modal.style.display = 'none'; }, 300);
}

// 收下即领取，并弹出全屏礼物弹窗
function claimWinterGiftMail(mailId) {
    if (!mailId) return;
    var mails = mailSystem.getMails();
    var mail = mails.find(function(m) { return m.id === mailId; });
    if (!mail) return;

    if (mail.expireTime && mail.expireTime < Date.now()) {
        showAlert('该邮件已过期');
        return;
    }

    if (!mail.isClaimed) {
        var ok = mailSystem.claimMail(mailId);
        if (!ok) {
            showAlert('领取失败，请稍后重试');
            return;
        }
    }

    selectMail(mailId);
    renderMailList();
    updateClaimAllButton();
    showWinterGiftModal();
}

function renderMailList() {
    var mailList = document.getElementById('mailList');
    if (!mailList) return;
    updateMailCountBadge();

    var mails = mailSystem.getMails();
    
    if (mails.length === 0) {
        mailList.innerHTML = `
            <div class="mail-empty">
                <i class="fas fa-envelope"></i>
                <p>暂无邮件</p>
            </div>
        `;
        return;
    }
    
    mails.sort(function(a, b) {
        if (a.isRead === b.isRead) {
            return b.sendTime - a.sendTime;
        }
        return a.isRead ? 1 : -1;
    });
    
    var html = '';
    mails.forEach(function(mail) {
        var isUnread = !mail.isRead;
        var isClaimed = mail.isClaimed;
        var isNotice = _isNoticeMail(mail);
        var isMonthlyCard = mail.id && mail.id.indexOf('pre_monthly_card_daily_') === 0;
        var isExpired = mail.expireTime && mail.expireTime < Date.now();
        
        var timeStr = formatMailTime(mail.sendTime);
        var preview = mail.content ? mail.content.substring(0, 50) + (mail.content.length > 50 ? '...' : '') : '';
        
        // 通知类邮件读后状态文本为「已读」，奖励类邮件领取后为「已领取」
        var statusTextHtml = '';
        if (isClaimed || (isNotice && mail.isRead)) {
            statusTextHtml = '<div style="margin-top: 8px; font-size: 12px; color: #52c41a;">' +
                (isNotice ? '已读' : '已领取') + '</div>';
        }
        
        html += `
            <div class="mail-item ${isUnread ? 'unread' : ''} ${isExpired ? 'expired' : ''} ${isMonthlyCard ? 'mail-item-monthly' : ''}" data-mail-id="${mail.id}">
                <div class="mail-item-header">
                    <span class="mail-item-sender">${escapeHtml(mail.sender)}</span>
                    <span class="mail-item-time">${timeStr}</span>
                </div>
                <div class="mail-item-title">${escapeHtml(mail.title)}</div>
                <div class="mail-item-preview">${escapeHtml(preview)}</div>
                ${statusTextHtml}
                ${isExpired ? '<div style="margin-top: 8px; font-size: 12px; color: #999;">已过期</div>' : ''}
            </div>
        `;
    });
    
    mailList.innerHTML = html;
    
    mailList.querySelectorAll('.mail-item').forEach(function(item) {
        item.addEventListener('click', function() {
            selectMail(this.dataset.mailId);
        });
    });
    
    updateClaimAllButton();
}

function renderMailHistory() {
    var mailList = document.getElementById('mailList');
    if (!mailList) return;
    
    var history = mailSystem.getMailHistory();
    
    if (history.length === 0) {
        mailList.innerHTML = `
            <div class="mail-empty">
                <i class="fas fa-history"></i>
                <p>暂无领取记录</p>
            </div>
        `;
        return;
    }
    
    var html = '';
    history.forEach(function(item) {
        var timeStr = formatMailTime(item.claimTime);
        var rewardsStr = item.rewards && item.rewards.length > 0 
            ? item.rewards.map(function(r) { return r.name + ' x' + r.count; }).join(', ')
            : '无附件';
        
        html += `
            <div class="mail-item">
                <div class="mail-item-header">
                    <span class="mail-item-sender">已领取</span>
                    <span class="mail-item-time">${timeStr}</span>
                </div>
                <div class="mail-item-title">${escapeHtml(item.title)}</div>
                <div class="mail-item-preview">奖励: ${escapeHtml(rewardsStr)}</div>
            </div>
        `;
    });
    
    mailList.innerHTML = html;
}

function selectMail(mailId) {
    var mails = mailSystem.getMails();
    var mail = mails.find(function(m) { return m.id === mailId; });
    
    if (!mail) return;
    
    currentMailId = mailId;
    mailSystem.markAsRead(mailId);
    
    var mailDetailEmpty = document.getElementById('mailDetailEmpty');
    var mailDetail = document.getElementById('mailDetail');
    var mailDetailFooter = document.getElementById('mailDetailFooter');
    
    mailDetailEmpty.style.display = 'none';
    mailDetail.style.display = 'block';
    mailDetailFooter.style.display = 'flex';
    
    document.getElementById('mailDetailTitle').textContent = mail.title;
    document.getElementById('mailDetailSender').textContent = mail.sender;
    document.getElementById('mailDetailTime').textContent = formatMailTime(mail.sendTime);
    
    // 移除旧的过期提醒tag
    var oldExpireTag = document.getElementById('mailDetailExpireTag');
    if (oldExpireTag) oldExpireTag.remove();
    
    // 添加过期提醒tag
    if (mail.expireTime) {
        // 通知类邮件无附件，提醒文案为「请及时查看」而非「请及时领取」
        var promptActionText = _isNoticeMail(mail) ? '请及时查看' : '请及时领取';
        var now = new Date();
        var expireDate = new Date(mail.expireTime);
        var diffMs = expireDate - now;
        var remainingDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        
        if (remainingDays > 0) {
            var tagColor = 'green';
            if (remainingDays <= 3) {
                tagColor = 'red';
            } else if (remainingDays <= 7) {
                tagColor = 'yellow';
            }
            
            var expireTag = document.createElement('span');
            expireTag.id = 'mailDetailExpireTag';
            expireTag.className = 'mail-expire-tag ' + tagColor;

            // 有效期不足一天（24 小时）时按"小时 + 分钟"显示，更直观
            if (diffMs < 24 * 60 * 60 * 1000) {
                var remainingHours = Math.floor(diffMs / (1000 * 60 * 60));
                var remainingMinutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
                if (remainingHours <= 0 && remainingMinutes <= 0) {
                    expireTag.textContent = '剩余不足 1 分钟过期，' + promptActionText;
                } else {
                    expireTag.innerHTML = '剩余<span class="expire-days">' + remainingHours + '</span>小时<span class="expire-days">' + remainingMinutes + '</span>分钟过期，' + promptActionText;
                }
            } else {
                expireTag.innerHTML = '剩余<span class="expire-days">' + remainingDays + '</span>天过期，' + promptActionText;
            }
            
            var timeItem = document.getElementById('mailDetailTime');
            if (timeItem && timeItem.parentNode) {
                timeItem.parentNode.appendChild(expireTag);
            }
        } else if (remainingDays <= 0) {
            var expireTag = document.createElement('span');
            expireTag.id = 'mailDetailExpireTag';
            expireTag.className = 'mail-expire-tag red';
            expireTag.textContent = '已过期';
            
            var timeItem = document.getElementById('mailDetailTime');
            if (timeItem && timeItem.parentNode) {
                timeItem.parentNode.appendChild(expireTag);
            }
        }
    }
    
    var expireStr = mail.expireTime 
        ? '有效期至: ' + formatMailExpireTime(mail.expireTime)
        : '无有效期限制';
    document.getElementById('mailDetailExpire').textContent = expireStr;
    
    document.getElementById('mailDetailBody').textContent = mail.content;
    
    var attachments = document.getElementById('mailAttachments');
    var attachmentList = document.getElementById('mailAttachmentList');
    
    if (mail.attachments && mail.attachments.length > 0) {
        attachments.style.display = 'block';
        attachmentList.innerHTML = '';
        mail.attachments.forEach(function(att) {
            if (att.type === 'background') {
                var itemDiv = document.createElement('div');
                itemDiv.className = 'mail-attachment-item mail-attachment-background';
                
                if (att.gradient) {
                    var isDynamic = att.isDynamic || false;
                    var gradientStyle = isDynamic 
                        ? 'background: ' + att.gradient + '; background-size: ' + (att.backgroundSize || '200% 200%') + '; animation: ' + (att.animation || 'monthlyShift 20s ease infinite') + ';' 
                        : 'background: ' + att.gradient + ';';
                    
                    var previewDiv = document.createElement('div');
                    previewDiv.className = 'mail-attachment-preview';
                    previewDiv.style.cssText = gradientStyle;
                    
                    if (att.showDate && att.dateText) {
                        var dateEl = document.createElement('div');
                        dateEl.className = 'mail-attachment-date';
                        dateEl.textContent = att.dateText;
                        previewDiv.appendChild(dateEl);
                    }
                    
                    if (att.particles) {
                        var particlesEl = document.createElement('div');
                        particlesEl.className = 'mail-attachment-particles';
                        particlesEl.innerHTML = '<div class="particle p1"></div><div class="particle p2"></div><div class="particle p3"></div><div class="particle p4"></div><div class="particle p5"></div><div class="particle p6"></div>';
                        previewDiv.appendChild(particlesEl);
                    }
                    
                    if (isDynamic) {
                        var badgeEl = document.createElement('div');
                        badgeEl.className = 'mail-attachment-dynamic';
                        badgeEl.textContent = '动态背景';
                        previewDiv.appendChild(badgeEl);
                    }
                    
                    itemDiv.appendChild(previewDiv);
                } else if (att.preview) {
                    var previewDiv = document.createElement('div');
                    previewDiv.className = 'mail-attachment-preview';
                    previewDiv.innerHTML = '<img src="' + att.preview + '" alt="' + escapeHtml(att.name) + '" onerror="this.style.display=\'none\'; this.parentElement.innerHTML=\'<div class=\\\'preview-placeholder\\\'><i class=\\\'fas fa-image\\\'></i><span>暂无预览图</span></div>\';" />';
                    itemDiv.appendChild(previewDiv);
                } else {
                    var previewDiv = document.createElement('div');
                    previewDiv.className = 'mail-attachment-preview';
                    previewDiv.innerHTML = '<div class="preview-placeholder"><i class="fas fa-image"></i><span>暂无预览图</span></div>';
                    itemDiv.appendChild(previewDiv);
                }
                
                var infoDiv = document.createElement('div');
                infoDiv.className = 'mail-attachment-info';
                
                var nameEl = document.createElement('div');
                nameEl.className = 'mail-attachment-name';
                nameEl.textContent = att.name;
                infoDiv.appendChild(nameEl);
                
                var descEl = document.createElement('div');
                descEl.className = 'mail-attachment-desc';
                descEl.textContent = (att.isDynamic || false) ? '动态背景' : '静态背景';
                infoDiv.appendChild(descEl);
                
                itemDiv.appendChild(infoDiv);
                
                itemDiv.addEventListener('click', function() {
                    openBackgroundPreview(att);
                });
                
                attachmentList.appendChild(itemDiv);
            } else if (att.type === 'warehouse' && att.itemId) {
                // 仓库道具附件：从 WAREHOUSE_ITEMS 读取显示信息
                var whItem = (typeof WAREHOUSE_ITEMS !== 'undefined') ? WAREHOUSE_ITEMS[att.itemId] : null;
                var itemDiv = document.createElement('div');
                itemDiv.className = 'mail-attachment-item';
                
                var iconDiv = document.createElement('div');
                iconDiv.className = 'mail-attachment-icon';
                if (whItem) {
                    iconDiv.style.background = hexToRgba(whItem.color || '#3498db', 0.15);
                    iconDiv.innerHTML = _mailItemIconHtml(whItem.icon || 'fas fa-gift', whItem.color || '#3498db');
                } else {
                    iconDiv.innerHTML = _mailItemIconHtml('fas fa-gift');
                }
                itemDiv.appendChild(iconDiv);
                
                var infoDiv = document.createElement('div');
                infoDiv.className = 'mail-attachment-info';
                
                var nameEl = document.createElement('div');
                nameEl.className = 'mail-attachment-name';
                nameEl.textContent = whItem ? whItem.name : (att.name || att.itemId);
                infoDiv.appendChild(nameEl);
                
                if (att.count !== undefined) {
                    var countEl = document.createElement('div');
                    countEl.className = 'mail-attachment-count';
                    countEl.textContent = 'x' + att.count;
                    infoDiv.appendChild(countEl);
                }
                
                itemDiv.appendChild(infoDiv);

                // 仓库道具附件：点击弹出物品详情弹窗（仅预览，不在邮件内使用）
                if (whItem) {
                    itemDiv.classList.add('mail-attachment-clickable');
                    var isWinterMail = _isWinterGiftMail(mail);
                    itemDiv.addEventListener('click', function() {
                        // 「冬季快乐」邮件：未收下前不可预览附件
                        if (isWinterMail) {
                            if (!mail.isClaimed) {
                                showAlert('您还未领取该邮件呢！请先领取才可查看哦');
                            } else {
                                showWinterGiftModal();
                            }
                            return;
                        }
                        if (typeof showWarehouseItemDetail === 'function') {
                            showWarehouseItemDetail(att.itemId, {
                                previewOnly: true,
                                qty: att.count
                            });
                        }
                    });
                }
                attachmentList.appendChild(itemDiv);
            } else {
                var itemDiv = document.createElement('div');
                itemDiv.className = 'mail-attachment-item';
                
                var iconDiv = document.createElement('div');
                iconDiv.className = 'mail-attachment-icon';
                iconDiv.innerHTML = _mailItemIconHtml('fas ' + (att.icon || 'fa-gift'));
                itemDiv.appendChild(iconDiv);
                
                var infoDiv = document.createElement('div');
                infoDiv.className = 'mail-attachment-info';
                
                var nameEl = document.createElement('div');
                nameEl.className = 'mail-attachment-name';
                nameEl.textContent = att.name;
                infoDiv.appendChild(nameEl);
                
                if (att.count !== undefined) {
                    var countEl = document.createElement('div');
                    countEl.className = 'mail-attachment-count';
                    countEl.textContent = 'x' + att.count;
                    infoDiv.appendChild(countEl);
                }
                
                itemDiv.appendChild(infoDiv);
                attachmentList.appendChild(itemDiv);
            }
        });
    } else {
        attachments.style.display = 'none';
        attachmentList.innerHTML = '';
    }
    
    var claimBtn = document.getElementById('mailClaimBtn');
    var deleteBtn = document.getElementById('mailDeleteBtn');
    var rejectBtn = document.getElementById('mailRejectBtn');
    
    var isExpired = mail.expireTime && mail.expireTime < Date.now();
    var isWinterMail = _isWinterGiftMail(mail);
    
    var isNotice = _isNoticeMail(mail);
    if (isNotice) {
        // 通知类邮件无附件：按钮统一为「已读」，未读时可点击标记，读后禁用
        claimBtn.disabled = !!mail.isRead;
        claimBtn.innerHTML = '<i class="fas fa-envelope-open"></i><span>已读</span>';
    } else if (mail.isClaimed) {
        claimBtn.disabled = true;
        claimBtn.innerHTML = isWinterMail
            ? '<i class="fas fa-check"></i><span>已收下</span>'
            : '<i class="fas fa-check"></i><span>已领取</span>';
    } else if (isExpired) {
        claimBtn.disabled = true;
        claimBtn.innerHTML = '<i class="fas fa-clock"></i><span>已过期</span>';
    } else {
        claimBtn.disabled = false;
        claimBtn.innerHTML = isWinterMail
            ? '<i class="fas fa-gift"></i><span>收下</span>'
            : '<i class="fas fa-gift"></i><span>领取</span>';
    }
    
    // 「残忍拒绝」按钮仅在本封「冬季快乐」邮件未领取时显示
    if (rejectBtn) {
        rejectBtn.style.display = (isWinterMail && !mail.isClaimed && !isExpired) ? '' : 'none';
    }
    
    // 通知类邮件已读即可删除；奖励类邮件须已领取（或已过期）
    if (mail.isClaimed || isExpired || (isNotice && mail.isRead)) {
        deleteBtn.disabled = false;
    } else {
        deleteBtn.disabled = true;
    }
    
    document.querySelectorAll('.mail-item').forEach(function(item) {
        item.classList.remove('active');
    });
    var activeItem = document.querySelector('.mail-item[data-mail-id="' + mailId + '"]');
    if (activeItem) {
        activeItem.classList.add('active');
    }
    
    renderMailList();
}

function claimSelectedMail() {
    if (!currentMailId) {
        showAlert('请先选择一封邮件');
        return;
    }
    
    var mails = mailSystem.getMails();
    var mail = mails.find(function(m) { return m.id === currentMailId; });
    
    if (!mail) {
        showAlert('邮件不存在');
        return;
    }
    
    if (_isNoticeMail(mail)) {
        // 通知类邮件：无附件，阅读即标记已读并视为领取（写入领取记录），无需二次确认
        if (mail.isRead) {
            showAlert('该邮件已读');
            return;
        }
        mailSystem.markAsRead(currentMailId);
        showAlert('已读，并已记入领取记录');
        selectMail(currentMailId);
        renderMailList();
        updateClaimAllButton();
        return;
    }
    
    if (mail.isClaimed) {
        showAlert('该邮件已领取');
        return;
    }
    
    var isExpired = mail.expireTime && mail.expireTime < Date.now();
    if (isExpired) {
        showAlert('该邮件已过期');
        return;
    }
    
    // 「冬季快乐」邮件：点击「收下」即视为领取，并弹出全屏礼物弹窗
    if (_isWinterGiftMail(mail)) {
        claimWinterGiftMail(currentMailId);
        return;
    }
    
    mailConfirm({
        icon: 'fas fa-gift',
        title: '领取邮件奖励',
        desc: '确定要领取这封邮件的奖励吗？领取后将自动存入对应位置。',
        confirmText: '确定领取',
        onConfirm: function() {
            mailSystem.claimMail(currentMailId);
        
            showAlert('领取成功！');
        
            selectMail(currentMailId);
            renderMailList();
            updateClaimAllButton();
        }
    });
}

function deleteSelectedMail() {
    if (!currentMailId) {
        showAlert('请先选择一封邮件');
        return;
    }
    
    var mails = mailSystem.getMails();
    var mail = mails.find(function(m) { return m.id === currentMailId; });
    
    if (!mail) {
        showAlert('邮件不存在');
        return;
    }
    
    var isExpired = mail.expireTime && mail.expireTime < Date.now();
    var isNotice = _isNoticeMail(mail);
    if (isNotice) {
        if (!mail.isRead && !isExpired) {
            showAlert('未读的邮件不能删除');
            return;
        }
    } else if (!mail.isClaimed && !isExpired) {
        showAlert('未领取的邮件不能删除');
        return;
    }
    
    mailConfirm({
        icon: 'fas fa-trash-can',
        title: '删除邮件',
        desc: '确定要删除这封邮件吗？删除后邮件及其附件将无法恢复。',
        confirmText: '确定删除',
        onConfirm: function() {
            mailSystem.removeMail(currentMailId);
        
            clearMailDetail();
            renderMailList();
            updateClaimAllButton();
        }
    });
}

function updateClaimAllButton() {
    var claimAllBtn = document.getElementById('mailClaimAllBtn');
    if (!claimAllBtn) return;
    
    var mails = mailSystem.getMails();
    var now = Date.now();
    // 通知类邮件无附件、不参与一键领取，仅统计未领取的奖励类邮件
    var hasUnclaimed = mails.some(function(m) {
        return !_isNoticeMail(m) && !m.isClaimed && (!m.expireTime || m.expireTime > now);
    });
    
    claimAllBtn.disabled = !hasUnclaimed;
}

function claimAllMails() {
    var mails = mailSystem.getMails();
    var now = Date.now();
    // 通知类邮件不参与一键领取
    var unclaimedMails = mails.filter(function(m) {
        return !_isNoticeMail(m) && !m.isClaimed && (!m.expireTime || m.expireTime > now);
    });
    
    if (unclaimedMails.length === 0) {
        showAlert('没有可领取的邮件');
        return;
    }
    
    mailConfirm({
        icon: 'fas fa-box-open',
        title: '一键领取邮件',
        desc: '确定要领取当前全部可领取邮件吗？领取后奖励将自动发放。',
        confirmText: '全部领取',
        onConfirm: function() {
        var allRewards = [];
        
        unclaimedMails.forEach(function(mail) {
            mailSystem.claimMail(mail.id);
            
            if (mail.attachments && mail.attachments.length > 0) {
                mail.attachments.forEach(function(attachment) {
                    allRewards.push(attachment.name + ' x' + (attachment.count || 1));
                });
            }
        });
        
        renderMailList();
        updateClaimAllButton();
        
        var rewardText = '您已领取所有邮件，领取的附件内容如下：<br><br><span style="color: #1a1a1a; font-weight: 500;">';
        if (allRewards.length > 0) {
            rewardText += allRewards.join('<br>');
        } else {
            rewardText += '无附件';
        }
        rewardText += '</span>';
        
        showAlert(rewardText);
        }
    });
}

function clearMailDetail() {
    document.getElementById('mailDetailTitle').textContent = '';
    document.getElementById('mailDetailSender').textContent = '';
    document.getElementById('mailDetailTime').textContent = '';
    document.getElementById('mailDetailExpire').textContent = '';
    document.getElementById('mailDetailBody').textContent = '';
    document.getElementById('mailAttachmentList').innerHTML = '';
    
    var mailDetailEmpty = document.getElementById('mailDetailEmpty');
    var mailDetail = document.getElementById('mailDetail');
    var mailDetailFooter = document.getElementById('mailDetailFooter');
    
    mailDetailEmpty.style.display = 'flex';
    mailDetail.style.display = 'none';
    mailDetailFooter.style.display = 'none';
    
    currentMailId = null;
}

function showMailHistoryModal() {
    var modal = document.getElementById('mailHistoryModal');
    if (!modal) return;
    
    // 重置筛选状态
    currentHistoryFilter = null;
    updateHistoryFilterBtn();
    
    renderMailHistoryList();
    
    modal.style.display = 'flex';
    setTimeout(function() {
        modal.classList.add('show');
    }, 10);
    
    // 使用事件委托确保邮件历史模态框中的按钮事件正确绑定
    setupMailHistoryModalEventDelegation();
}

// 使用事件委托确保邮件历史模态框中的按钮事件正确绑定
function setupMailHistoryModalEventDelegation() {
    var modal = document.getElementById('mailHistoryModal');
    if (!modal) return;
    
    // 移除旧的事件委托
    if (modal._delegatedHandler) {
        modal.removeEventListener('click', modal._delegatedHandler);
    }
    
    // 添加新的事件委托
    modal._delegatedHandler = function(e) {
        // 点击背景关闭模态框
        if (e.target === modal) {
            closeMailHistoryModal();
            return;
        }
        
        var target = e.target.closest('button, [role="button"]');
        if (!target || !modal.contains(target)) return;
        
        switch (target.id) {
            case 'mailHistoryCloseBtn':
                closeMailHistoryModal();
                break;
            case 'mailHistoryClearBtn':
                clearMailHistory();
                break;
            case 'mailHistoryFilterBtn':
                e.stopPropagation();
                toggleHistoryFilterDropdown();
                break;
        }
    };
    
    modal.addEventListener('click', modal._delegatedHandler);
}

function closeMailHistoryModal() {
    var modal = document.getElementById('mailHistoryModal');
    if (!modal) return;
    
    modal.classList.remove('show');
    setTimeout(function() {
        modal.style.display = 'none';
    }, 300);
}

function clearMailHistory() {
    mailConfirm({
        icon: 'fas fa-broom',
        title: '清空领取记录',
        desc: '确定要清空全部领取记录吗？清空后不可恢复。',
        confirmText: '确定清空',
        onConfirm: function() {
            localStorage.removeItem(mailSystem.getStorageKey(mailSystem.MAIL_STORAGE_KEYS.MAIL_HISTORY));
            // 重置筛选状态
            currentHistoryFilter = null;
            updateHistoryFilterBtn();
            closeHistoryFilterDropdown();
            renderMailHistoryList();
            showAlert('领取记录已清空');
        }
    });
}

// 从领取记录中提取所有可用的月份，返回 [{ key: 'YYYY-MM', label: 'YYYY年M月' }, ...]
function getAvailableHistoryMonths() {
    var history = mailSystem.getMailHistory();
    var monthMap = {};
    history.forEach(function(item) {
        var d = new Date(item.claimTime);
        var key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        if (!monthMap[key]) {
            monthMap[key] = {
                key: key,
                label: d.getFullYear() + '年' + (d.getMonth() + 1) + '月'
            };
        }
    });
    // 按时间倒序排列（最新的月份在前）
    var result = Object.values(monthMap);
    result.sort(function(a, b) {
        return b.key.localeCompare(a.key);
    });
    return result;
}

// 渲染筛选下拉菜单的月份选项
function renderHistoryFilterDropdown() {
    var dropdown = document.getElementById('mailHistoryFilterDropdown');
    if (!dropdown) return;
    
    var months = getAvailableHistoryMonths();
    var html = '<div class="mail-history-filter-option' + (currentHistoryFilter === null ? ' active' : '') + '" data-month="all">全部</div>';
    
    if (months.length === 0) {
        html += '<div class="mail-history-filter-empty">暂无记录</div>';
    } else {
        months.forEach(function(m) {
            html += '<div class="mail-history-filter-option' + (currentHistoryFilter === m.key ? ' active' : '') + '" data-month="' + m.key + '">' + m.label + '</div>';
        });
    }
    
    dropdown.innerHTML = html;
    
    // 绑定选项点击事件
    dropdown.querySelectorAll('.mail-history-filter-option').forEach(function(opt) {
        opt.addEventListener('click', function(e) {
            e.stopPropagation();
            var month = this.dataset.month;
            currentHistoryFilter = (month === 'all') ? null : month;
            renderHistoryFilterDropdown(); // 重新渲染以更新 active 状态
            updateHistoryFilterBtn();
            renderMailHistoryList();
            closeHistoryFilterDropdown();
        });
    });
}

// 更新筛选按钮的 active 状态和文字
function updateHistoryFilterBtn() {
    var btn = document.getElementById('mailHistoryFilterBtn');
    if (!btn) return;
    
    if (currentHistoryFilter) {
        btn.classList.add('active');
        var months = getAvailableHistoryMonths();
        var match = months.find(function(m) { return m.key === currentHistoryFilter; });
        btn.querySelector('span').textContent = match ? match.label : '筛选';
    } else {
        btn.classList.remove('active');
        btn.querySelector('span').textContent = '筛选';
    }
}

// 切换筛选下拉菜单显示
function toggleHistoryFilterDropdown() {
    var dropdown = document.getElementById('mailHistoryFilterDropdown');
    var btn = document.getElementById('mailHistoryFilterBtn');
    if (!dropdown || !btn) return;
    
    if (dropdown.classList.contains('show')) {
        closeHistoryFilterDropdown();
    } else {
        renderHistoryFilterDropdown();
        dropdown.classList.add('show');
        btn.classList.add('open');
        
        // 点击外部关闭
        setTimeout(function() {
            document.addEventListener('click', outsideHistoryFilterClick, { once: true });
        }, 0);
    }
}

// 关闭筛选下拉菜单
function closeHistoryFilterDropdown() {
    var dropdown = document.getElementById('mailHistoryFilterDropdown');
    var btn = document.getElementById('mailHistoryFilterBtn');
    if (dropdown) dropdown.classList.remove('show');
    if (btn) btn.classList.remove('open');
    document.removeEventListener('click', outsideHistoryFilterClick);
}

// 点击外部关闭筛选下拉的处理
function outsideHistoryFilterClick(e) {
    var wrapper = document.querySelector('.mail-history-filter-wrapper');
    if (wrapper && !wrapper.contains(e.target)) {
        closeHistoryFilterDropdown();
    } else {
        // 如果点击在按钮内部（但由按钮自身处理toggle），重新绑定
        document.addEventListener('click', outsideHistoryFilterClick, { once: true });
    }
}

// 获取领取记录对应邮件的全部正文文本：
// 1. 优先读取领取时写入历史记录的 content；
// 2. 旧版本历史记录没有该字段时，尝试从当前邮箱中的邮件按 id 查找；
// 3. 仍找不到时，从内置邮件模板 mailVersions 中按 id 查找；
// 都无法获取时返回空字符串。
function getHistoryItemContent(item) {
    if (item.content) return item.content;

    var currentMail = mailSystem.getMails().find(function(m) { return m.id === item.id; });
    if (currentMail && currentMail.content) return currentMail.content;

    var templateContent = '';
    mailSystem.mailVersions.some(function(versionData) {
        var found = versionData.mails.find(function(m) { return m.id === item.id; });
        if (found) {
            templateContent = found.content || '';
            return true;
        }
        return false;
    });
    return templateContent;
}

function renderMailHistoryList() {
    var list = document.getElementById('mailHistoryList');
    if (!list) return;

    updateMailHistoryCapBadge();

    var history = mailSystem.getMailHistory();
    var currentUser = localStorage.getItem('currentUser');
    var username = currentUser ? JSON.parse(currentUser).username : '未知用户';
    
    // 应用月份筛选
    if (currentHistoryFilter) {
        var filterParts = currentHistoryFilter.split('-');
        var filterYear = parseInt(filterParts[0], 10);
        var filterMonth = parseInt(filterParts[1], 10) - 1; // 0-based
        history = history.filter(function(item) {
            var d = new Date(item.claimTime);
            return d.getFullYear() === filterYear && d.getMonth() === filterMonth;
        });
    }
    
    list.innerHTML = '';
    
    if (history.length === 0) {
        var emptyMsg = currentHistoryFilter
            ? '该月份暂无领取记录'
            : '暂无领取记录';
        list.innerHTML = `
            <div class="mail-history-empty">
                <i class="fas fa-history"></i>
                <p>${emptyMsg}</p>
            </div>
        `;
        return;
    }
    
    history.forEach(function(item) {
        var timeStr = formatMailTime(item.claimTime);
        
        var itemDiv = document.createElement('div');
        itemDiv.className = 'mail-history-item';
        
        var infoDiv = document.createElement('div');
        infoDiv.className = 'mail-history-item-info';
        
        var titleRow = document.createElement('div');
        titleRow.className = 'mail-history-item-title-row';
        
        var titleEl = document.createElement('div');
        titleEl.className = 'mail-history-item-title';
        titleEl.textContent = item.title;
        titleRow.appendChild(titleEl);
        
        // 标题右侧操作区：展开/收起按钮 + 删除按钮
        var actionsDiv = document.createElement('div');
        actionsDiv.className = 'mail-history-item-actions';
        
        var toggleBtn = document.createElement('button');
        toggleBtn.className = 'mail-history-item-toggle';
        toggleBtn.title = '展开';
        toggleBtn.setAttribute('aria-label', '展开领取详情');
        toggleBtn.innerHTML = '<i class="fas fa-chevron-down"></i>';
        actionsDiv.appendChild(toggleBtn);
        
        var deleteBtn = document.createElement('button');
        deleteBtn.className = 'mail-history-item-delete';
        deleteBtn.innerHTML = '<i class="fas fa-trash"></i>';
        deleteBtn.addEventListener('click', function() {
            deleteMailHistoryItem(item.id);
        });
        actionsDiv.appendChild(deleteBtn);
        
        titleRow.appendChild(actionsDiv);
        
        infoDiv.appendChild(titleRow);
        
        itemDiv.appendChild(infoDiv);
        
        // 可展开/收起的详情区域：默认收起，点击展开按钮后显示
        var bodyDiv = document.createElement('div');
        bodyDiv.className = 'mail-history-item-body';
        
        var metaDiv = document.createElement('div');
        metaDiv.className = 'mail-history-item-meta';
        
        var accountEl = document.createElement('div');
        accountEl.className = 'mail-history-item-account';
        accountEl.textContent = '领取账户：' + (item.account || username);
        metaDiv.appendChild(accountEl);
        
        var timeEl = document.createElement('div');
        timeEl.className = 'mail-history-item-time';
        timeEl.textContent = '领取时间：' + timeStr;
        metaDiv.appendChild(timeEl);
        
        bodyDiv.appendChild(metaDiv);
        
        // 邮件正文：展示该对应邮件内的所有文本内容
        var contentDiv = document.createElement('div');
        contentDiv.className = 'mail-history-item-content';
        
        var contentTitle = document.createElement('div');
        contentTitle.className = 'mail-history-item-content-title';
        contentTitle.textContent = '邮件正文：';
        contentDiv.appendChild(contentTitle);
        
        var contentBody = document.createElement('div');
        contentBody.className = 'mail-history-item-content-body';
        var mailContent = getHistoryItemContent(item);
        if (mailContent) {
            contentBody.textContent = mailContent;
        } else {
            contentBody.textContent = '（该邮件正文内容不可用）';
            contentBody.classList.add('is-empty');
        }
        contentDiv.appendChild(contentBody);
        
        bodyDiv.appendChild(contentDiv);
        
        if (item.rewards && item.rewards.length > 0) {
            var rewardsDiv = document.createElement('div');
            rewardsDiv.className = 'mail-history-item-rewards';
            
            var rewardsTitle = document.createElement('div');
            rewardsTitle.className = 'mail-history-item-rewards-title';
            rewardsTitle.textContent = '领取内容：';
            rewardsDiv.appendChild(rewardsTitle);
            
            var rewardsList = document.createElement('div');
            rewardsList.className = 'mail-history-item-rewards-list';
            
            item.rewards.forEach(function(reward, idx) {
                var rewardEl = document.createElement('div');
                rewardEl.className = 'mail-history-item-reward';
                rewardEl.dataset.rewardIndex = idx;
                
                if (reward.type === 'background') {
                    rewardEl.textContent = reward.name + (reward.isDynamic ? ' (动态)' : '');
                    rewardEl.classList.add('mail-history-reward-background');
                    
                    rewardEl.addEventListener('click', function() {
                        openBackgroundPreview(reward);
                    });
                } else {
                    rewardEl.textContent = reward.name + (reward.count !== undefined ? ' x' + reward.count : '');

                    // 仓库道具：点击弹出物品详情弹窗（仅预览）
                    var whItemDef = (reward.type === 'warehouse' && reward.itemId && typeof WAREHOUSE_ITEMS !== 'undefined')
                        ? WAREHOUSE_ITEMS[reward.itemId]
                        : null;
                    if (whItemDef) {
                        (function(itemId, itemCount) {
                            rewardEl.classList.add('mail-history-reward-clickable');
                            rewardEl.style.cursor = 'pointer';
                            rewardEl.addEventListener('click', function(e) {
                                e.stopPropagation();
                                if (typeof showWarehouseItemDetail === 'function') {
                                    showWarehouseItemDetail(itemId, {
                                        previewOnly: true,
                                        qty: itemCount
                                    });
                                }
                            });
                        })(reward.itemId, reward.count);
                    }
                }
                
                rewardsList.appendChild(rewardEl);
            });
            
            rewardsDiv.appendChild(rewardsList);
            bodyDiv.appendChild(rewardsDiv);
        } else {
            var rewardsDiv = document.createElement('div');
            rewardsDiv.className = 'mail-history-item-rewards';
            // 通知类邮件无附件：阅读即视为领取
            rewardsDiv.textContent = item.mailType === 'notice'
                ? '领取内容：无附件（通知类邮件，阅读即视为领取）'
                : '领取内容：无';
            bodyDiv.appendChild(rewardsDiv);
        }
        
        // 展开/收起切换：仅切换卡片样式类，详情区域显隐由 CSS 控制
        toggleBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            var expanded = itemDiv.classList.toggle('expanded');
            toggleBtn.title = expanded ? '收起' : '展开';
            toggleBtn.setAttribute('aria-label', expanded ? '收起领取详情' : '展开领取详情');
        });
        
        itemDiv.appendChild(bodyDiv);
        
        list.appendChild(itemDiv);
    });
}

function deleteMailHistoryItem(itemId) {
    mailConfirm({
        icon: 'fas fa-trash-can',
        title: '删除领取记录',
        desc: '确定要删除该条领取记录吗？删除后不可恢复。',
        confirmText: '确定删除',
        onConfirm: function() {
            var history = mailSystem.getMailHistory();
            history = history.filter(function(item) {
                return item.id !== itemId;
            });
            mailSystem.saveMailHistory(history);
            renderMailHistoryList();
        }
    });
}

function formatMailTime(timestamp) {
    var date = new Date(timestamp);
    var now = new Date();
    var diff = now - date;
    
    if (diff < 60000) {
        return '刚刚';
    } else if (diff < 3600000) {
        return Math.floor(diff / 60000) + '分钟前';
    } else if (diff < 86400000) {
        return Math.floor(diff / 3600000) + '小时前';
    } else if (diff < 604800000) {
        return Math.floor(diff / 86400000) + '天前';
    } else {
        var month = (date.getMonth() + 1).toString().padStart(2, '0');
        var day = date.getDate().toString().padStart(2, '0');
        var hour = date.getHours().toString().padStart(2, '0');
        var minute = date.getMinutes().toString().padStart(2, '0');
        return month + '-' + day + ' ' + hour + ':' + minute;
    }
}

function formatMailExpireTime(timestamp) {
    var date = new Date(timestamp);
    var year = date.getFullYear();
    var month = (date.getMonth() + 1).toString().padStart(2, '0');
    var day = date.getDate().toString().padStart(2, '0');
    var hour = date.getHours().toString().padStart(2, '0');
    var minute = date.getMinutes().toString().padStart(2, '0');
    return year + '-' + month + '-' + day + ' ' + hour + ':' + minute;
}

function escapeHtml(str) {
    if (!str) return '';
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function debugMailSystem() {
    console.log('=== Mail System Debug ===');
    
    var currentUserStr = localStorage.getItem('currentUser');
    var currentUser = currentUserStr ? JSON.parse(currentUserStr) : null;
    console.log('currentUser:', currentUser);
    
    var users = JSON.parse(localStorage.getItem('registeredUsers') || '[]');
    if (currentUser && currentUser.username) {
        var foundUser = users.find(function(u) { return u.username === currentUser.username; });
        console.log('Found user in registeredUsers:', foundUser ? foundUser.username : 'NOT FOUND');
        if (foundUser) {
            console.log('User createdAt:', foundUser.createdAt, 'type:', typeof foundUser.createdAt);
            if (foundUser.createdAt) {
                var ts = new Date(foundUser.createdAt).getTime();
                console.log('Parsed timestamp:', ts, 'isNaN:', isNaN(ts));
                if (!isNaN(ts)) {
                    console.log('Parsed date:', new Date(ts).toLocaleString());
                }
            }
        }
    }
    
    console.log('--- getUserRegisterTime ---');
    var regTime = mailSystem.getUserRegisterTime();
    console.log('getUserRegisterTime result:', regTime, regTime !== null ? '(' + new Date(regTime).toLocaleString() + ')' : 'null');
    
    console.log('--- Mail versions ---');
    mailSystem.mailVersions.forEach(function(v) {
        console.log('Version', v.version, ':', v.mails.map(function(m) { return m.id + ' (start:' + m.startTime + ', end:' + m.endTime + ', reqRegBefore:' + (m.requireRegisteredBefore || 'none') + ')'; }));
    });
    
    console.log('--- isMailAvailable test for compensation mail ---');
    var compMail = mailSystem.mailVersions[3].mails[0];
    console.log('Compensation mail template:', compMail);
    var available = mailSystem.isMailAvailable(compMail);
    console.log('isMailAvailable result:', available);
    
    console.log('--- Parsed times ---');
    console.log('startTime parsed:', mailSystem.parseCSTTime(compMail.startTime));
    console.log('endTime parsed:', mailSystem.parseCSTTime(compMail.endTime));
    console.log('requireRegisteredBefore parsed:', mailSystem.parseCSTTime(compMail.requireRegisteredBefore));
    console.log('now:', Date.now(), '(' + new Date().toLocaleString() + ')');
    
    console.log('--- Current mails ---');
    var mails = mailSystem.getMails();
    console.log('Mail count:', mails.length);
    mails.forEach(function(m) { console.log('  -', m.id, m.title, 'expireTime:', m.expireTime); });
    
    console.log('--- Last version ---');
    console.log('Last mail version:', mailSystem.getLastMailVersion());
    var latestVersion = 0;
    mailSystem.mailVersions.forEach(function(v) { if (v.version > latestVersion) latestVersion = v.version; });
    console.log('Latest version available:', latestVersion);
    console.log('Need updates:', mailSystem.getLastMailVersion() < latestVersion);
    
    console.log('=== Debug complete ===');
}

function openBackgroundPreview(attachment) {
    var imageViewerModal = document.getElementById('imageViewerModal');
    
    if (!imageViewerModal && typeof initImageViewer === 'function') {
        initImageViewer();
        imageViewerModal = document.getElementById('imageViewerModal');
    }
    
    if (!imageViewerModal) {
        imageViewerModal = createMailImageViewer();
    }
    
    var viewerImage = document.getElementById('viewerImage');
    var imageContainer = document.getElementById('imageViewerContainer');
    var viewerTitle = imageViewerModal.querySelector('.image-viewer-title span');
    
    // 隐藏右侧功能栏（仅在邮件背景预览时）
    var viewerControls = document.querySelector('.image-viewer-controls');
    if (viewerControls) {
        viewerControls.style.display = 'none';
        viewerControls.dataset.mailPreview = 'true';
    }
    
    if (!viewerImage || !imageContainer) return;
    
    if (viewerTitle) {
        viewerTitle.textContent = attachment.name || '背景预览';
    }
    
    if (attachment.gradient) {
        var isDynamic = attachment.isDynamic || false;
        var gradientStyle = isDynamic 
            ? 'background: ' + attachment.gradient + '; background-size: ' + (attachment.backgroundSize || '200% 200%') + '; animation: ' + (attachment.animation || 'monthlyShift 20s ease infinite') + ';' 
            : 'background: ' + attachment.gradient + ';';
        
        viewerImage.style.display = 'none';
        
        var bgPreviewDiv = document.getElementById('mailBgPreviewDiv');
        if (!bgPreviewDiv) {
            bgPreviewDiv = document.createElement('div');
            bgPreviewDiv.id = 'mailBgPreviewDiv';
            bgPreviewDiv.style.width = '100%';
            bgPreviewDiv.style.height = '600px';
            bgPreviewDiv.style.borderRadius = '8px';
            bgPreviewDiv.style.position = 'relative';
            bgPreviewDiv.style.overflow = 'hidden';
            imageContainer.appendChild(bgPreviewDiv);
        }
        
        bgPreviewDiv.style.display = 'block';
        bgPreviewDiv.style.cssText = 'width: 100%; height: 600px; border-radius: 8px; position: relative; overflow: hidden; ' + gradientStyle;
        
        if (attachment.showDate && attachment.dateText) {
            var dateEl = document.getElementById('mailBgPreviewDate');
            if (!dateEl) {
                dateEl = document.createElement('div');
                dateEl.id = 'mailBgPreviewDate';
                dateEl.style.position = 'absolute';
                dateEl.style.bottom = '20px';
                dateEl.style.right = '20px';
                dateEl.style.fontSize = '24px';
                dateEl.style.fontWeight = '700';
                dateEl.style.color = 'rgba(255,255,255,0.9)';
                dateEl.style.textShadow = '0 2px 10px rgba(0,0,0,0.3)';
                bgPreviewDiv.appendChild(dateEl);
            }
            dateEl.textContent = attachment.dateText;
        }
        
        if (attachment.particles) {
            var particlesEl = document.getElementById('mailBgPreviewParticles');
            if (!particlesEl) {
                particlesEl = document.createElement('div');
                particlesEl.id = 'mailBgPreviewParticles';
                particlesEl.className = 'mail-attachment-particles';
                particlesEl.innerHTML = '<div class="particle p1"></div><div class="particle p2"></div><div class="particle p3"></div><div class="particle p4"></div><div class="particle p5"></div><div class="particle p6"></div>';
                bgPreviewDiv.appendChild(particlesEl);
            }
            particlesEl.style.display = 'block';
        }
        
        if (attachment.isDynamic) {
            var badgeEl = document.getElementById('mailBgPreviewBadge');
            if (!badgeEl) {
                badgeEl = document.createElement('div');
                badgeEl.id = 'mailBgPreviewBadge';
                badgeEl.textContent = '动态背景';
                badgeEl.style.position = 'absolute';
                badgeEl.style.top = '16px';
                badgeEl.style.right = '16px';
                badgeEl.style.padding = '6px 14px';
                badgeEl.style.borderRadius = '4px';
                badgeEl.style.fontSize = '13px';
                badgeEl.style.fontWeight = '600';
                badgeEl.style.background = 'rgba(0,0,0,0.4)';
                badgeEl.style.color = 'white';
                bgPreviewDiv.appendChild(badgeEl);
            }
            badgeEl.style.display = 'block';
        }
    } else if (attachment.preview) {
        viewerImage.style.display = 'block';
        viewerImage.src = attachment.preview;
        
        var bgPreviewDiv = document.getElementById('mailBgPreviewDiv');
        if (bgPreviewDiv) {
            bgPreviewDiv.style.display = 'none';
            bgPreviewDiv.innerHTML = '';
        }
        
        var dateEl = document.getElementById('mailBgPreviewDate');
        if (dateEl) dateEl.style.display = 'none';
        var particlesEl = document.getElementById('mailBgPreviewParticles');
        if (particlesEl) particlesEl.style.display = 'none';
        var badgeEl = document.getElementById('mailBgPreviewBadge');
        if (badgeEl) badgeEl.style.display = 'none';
    } else {
        viewerImage.style.display = 'none';
        
        var bgPreviewDiv = document.getElementById('mailBgPreviewDiv');
        if (!bgPreviewDiv) {
            bgPreviewDiv = document.createElement('div');
            bgPreviewDiv.id = 'mailBgPreviewDiv';
            bgPreviewDiv.style.width = '100%';
            bgPreviewDiv.style.height = '600px';
            bgPreviewDiv.style.borderRadius = '8px';
            bgPreviewDiv.style.position = 'relative';
            bgPreviewDiv.style.overflow = 'hidden';
            bgPreviewDiv.style.background = '#f0f0f0';
            bgPreviewDiv.style.display = 'flex';
            bgPreviewDiv.style.alignItems = 'center';
            bgPreviewDiv.style.justifyContent = 'center';
            bgPreviewDiv.innerHTML = '<div style="text-align:center"><i class="fas fa-image" style="font-size:48px;color:#ccc;margin-bottom:12px;"></i><div style="color:#999;">暂无预览图</div></div>';
            imageContainer.appendChild(bgPreviewDiv);
        }
        bgPreviewDiv.style.display = 'flex';
    }
    
    imageViewerModal.style.display = 'flex';
    setTimeout(function() {
        imageViewerModal.classList.add('show');
    }, 10);
}

function createMailImageViewer() {
    var imageViewerModal = document.createElement('div');
    imageViewerModal.id = 'imageViewerModal';
    imageViewerModal.className = 'custom-alert';
    imageViewerModal.style.display = 'none';
    imageViewerModal.innerHTML = `
        <div class="image-viewer-fullscreen">
            <div class="image-viewer-header">
                <div class="image-viewer-title">
                    <span>背景预览</span>
                </div>
                <button class="image-viewer-close" id="closeImageViewer">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="image-viewer-main">
                <div class="image-viewer-container" id="imageViewerContainer">
                    <img id="viewerImage" src="" alt="查看图片" draggable="false">
                </div>
                <div class="image-viewer-controls">
                    <button class="viewer-control-btn" id="zoomInBtn">
                        <i class="fas fa-search-plus"></i>
                        <span class="viewer-btn-tooltip">放大</span>
                    </button>
                    <button class="viewer-control-btn" id="zoomOutBtn">
                        <i class="fas fa-search-minus"></i>
                        <span class="viewer-btn-tooltip">缩小</span>
                    </button>
                    <button class="viewer-control-btn" id="resetZoomBtn">
                        <i class="fas fa-sync-alt"></i>
                        <span class="viewer-btn-tooltip">重置</span>
                    </button>
                    <div class="viewer-control-divider"></div>
                    <button class="viewer-control-btn" id="rotateLeftBtn">
                        <i class="fas fa-rotate-left"></i>
                        <span class="viewer-btn-tooltip">向左旋转</span>
                    </button>
                    <button class="viewer-control-btn" id="rotateRightBtn">
                        <i class="fas fa-rotate-right"></i>
                        <span class="viewer-btn-tooltip">向右旋转</span>
                    </button>
                    <div class="viewer-control-divider"></div>
                    <button class="viewer-control-btn" id="flipHorizontalBtn">
                        <i class="fas fa-arrows-h"></i>
                        <span class="viewer-btn-tooltip">水平翻转</span>
                    </button>
                    <button class="viewer-control-btn" id="flipVerticalBtn">
                        <i class="fas fa-arrows-v"></i>
                        <span class="viewer-btn-tooltip">垂直翻转</span>
                    </button>
                </div>
            </div>
            <div class="image-viewer-footer">
                <span id="viewerZoomInfo">100%</span>
            </div>
        </div>
    `;
    document.body.appendChild(imageViewerModal);
    
    var currentZoom = 1;
    var currentX = 0;
    var currentY = 0;
    var currentRotation = 0;
    var flipHorizontal = false;
    var flipVertical = false;
    var isDragging = false;
    var viewerImage = document.getElementById('viewerImage');
    var imageContainer = document.getElementById('imageViewerContainer');
    
    viewerImage.style.position = 'relative';
    viewerImage.style.transformOrigin = 'center center';
    viewerImage.style.cursor = 'grab';
    
    document.getElementById('closeImageViewer').addEventListener('click', function() {
        imageViewerModal.classList.remove('show');
        setTimeout(function() {
            imageViewerModal.style.display = 'none';
            currentZoom = 1;
            currentX = 0;
            currentY = 0;
            currentRotation = 0;
            flipHorizontal = false;
            flipVertical = false;
            if (viewerImage) {
                viewerImage.style.transform = 'scale(1) translate(0, 0) rotate(0deg)';
                viewerImage.src = '';
            }
            document.getElementById('viewerZoomInfo').textContent = '100%';
            
            // 恢复右侧功能栏
            var viewerControls = document.querySelector('.image-viewer-controls');
            if (viewerControls) {
                viewerControls.style.display = 'flex';
                delete viewerControls.dataset.mailPreview;
            }
            
            // 清理邮件背景预览元素
            var bgPreviewDiv = document.getElementById('mailBgPreviewDiv');
            if (bgPreviewDiv) {
                bgPreviewDiv.style.display = 'none';
                bgPreviewDiv.innerHTML = '';
            }
            var dateEl = document.getElementById('mailBgPreviewDate');
            if (dateEl) dateEl.style.display = 'none';
            var particlesEl = document.getElementById('mailBgPreviewParticles');
            if (particlesEl) particlesEl.style.display = 'none';
            var badgeEl = document.getElementById('mailBgPreviewBadge');
            if (badgeEl) badgeEl.style.display = 'none';
        }, 300);
    });
    
    function zoomImage(delta) {
        currentZoom = Math.max(0.1, Math.min(5, currentZoom + delta));
        updateImagePosition();
    }
    
    function updateImagePosition() {
        var scaleX = flipHorizontal ? -1 : 1;
        var scaleY = flipVertical ? -1 : 1;
        var transform = 'scale(' + currentZoom * scaleX + ', ' + currentZoom * scaleY + ') translate(' + currentX + 'px, ' + currentY + 'px) rotate(' + currentRotation + 'deg)';
        if (viewerImage) {
            viewerImage.style.transform = transform;
        }
        var bgPreviewDiv = document.getElementById('mailBgPreviewDiv');
        if (bgPreviewDiv) {
            bgPreviewDiv.style.transform = 'scale(' + currentZoom + ') translate(' + currentX + 'px, ' + currentY + 'px) rotate(' + currentRotation + 'deg)';
            bgPreviewDiv.style.transformOrigin = 'center center';
        }
        document.getElementById('viewerZoomInfo').textContent = Math.round(currentZoom * 100) + '%';
    }
    
    document.getElementById('zoomInBtn').addEventListener('click', function() {
        zoomImage(0.1);
    });
    
    document.getElementById('zoomOutBtn').addEventListener('click', function() {
        zoomImage(-0.1);
    });
    
    document.getElementById('resetZoomBtn').addEventListener('click', function() {
        currentZoom = 1;
        currentX = 0;
        currentY = 0;
        currentRotation = 0;
        flipHorizontal = false;
        flipVertical = false;
        updateImagePosition();
    });
    
    document.getElementById('rotateLeftBtn').addEventListener('click', function() {
        currentRotation -= 90;
        updateImagePosition();
    });
    
    document.getElementById('rotateRightBtn').addEventListener('click', function() {
        currentRotation += 90;
        updateImagePosition();
    });
    
    document.getElementById('flipHorizontalBtn').addEventListener('click', function() {
        flipHorizontal = !flipHorizontal;
        updateImagePosition();
    });
    
    document.getElementById('flipVerticalBtn').addEventListener('click', function() {
        flipVertical = !flipVertical;
        updateImagePosition();
    });
    
    imageContainer.addEventListener('wheel', function(e) {
        e.preventDefault();
        var delta = e.deltaY > 0 ? -0.1 : 0.1;
        zoomImage(delta);
    });
    
    imageContainer.addEventListener('mousedown', function(e) {
        if (e.target.closest('.viewer-control-btn')) return;
        isDragging = true;
        startX = e.clientX - currentX;
        startY = e.clientY - currentY;
        if (viewerImage) viewerImage.style.cursor = 'grabbing';
    });
    
    imageContainer.addEventListener('mousemove', function(e) {
        if (!isDragging) return;
        currentX = e.clientX - startX;
        currentY = e.clientY - startY;
        updateImagePosition();
    });
    
    imageContainer.addEventListener('mouseup', function() {
        isDragging = false;
        if (viewerImage) viewerImage.style.cursor = 'grab';
    });
    
    imageContainer.addEventListener('mouseleave', function() {
        isDragging = false;
        if (viewerImage) viewerImage.style.cursor = 'grab';
    });
    
    return imageViewerModal;
}